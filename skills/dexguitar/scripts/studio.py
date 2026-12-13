#!/usr/bin/env python3
"""Build a portable Studio lesson on this device and optionally return it to a waiting tab."""
import argparse
import base64
import json
import os
import subprocess
import sys
from pathlib import Path

SCRIPTS=Path(__file__).resolve().parent
sys.path.insert(0,str(SCRIPTS))
import connector
import dexguitar

CORE=SCRIPTS/'core'
if not (CORE/'service.py').is_file() and len(SCRIPTS.parents)>2:
    CORE=SCRIPTS.parents[2]/'core'
RUNTIME=Path.home()/'.local/share/dexguitar/cpu-v1'
EXECUTABLE=Path('Scripts/python.exe' if os.name=='nt' else 'bin/python')


def tags(raw):
    if not isinstance(raw,list) or len(raw)>10:
        raise ValueError('Supply up to 10 short keywords.')
    out=[]
    for tag in raw:
        if not isinstance(tag,str) or not tag.isprintable() or not 1<=len(tag.strip())<=24 or any(c in tag for c in '@<>/,:，#\n'):
            raise ValueError('Use short, plain keywords without URLs or handles.')
        if tag.strip().casefold() not in [v.casefold() for v in out]:out.append(tag.strip())
    return out


def make_packet(path,only_tags=False):
    if path.suffix.lower()!='.json' or path.stat().st_size>524288:
        raise ValueError('Choose a JSON file up to 512 KiB.')
    raw=json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(raw,dict):raise ValueError('Expected an object.')
    keywords=tags(raw.pop('keywords',[]))
    if only_tags:
        if raw or not keywords:raise ValueError('Return only a keywords array.')
        return {'format':'dexguitar-tags-v1','keywords':keywords}
    observations=raw.pop('inspection',{})
    if not isinstance(observations,dict) or set(observations)-{'input','duration','coverage','uncertain','instrumentSource'}:
        raise ValueError('Invalid inspection details.')
    source=observations.get('instrumentSource')
    if source is not None and source not in ('visual','estimated','manual','fallback'):
        raise ValueError('Invalid guitar identification source.')
    duration=observations.get('duration')
    if duration is not None and not (type(duration) in (int,float) and 0<duration<=30):
        raise ValueError('Expected up to 30 seconds of video.')
    # The same allowlist is applied to local and remote score inputs.
    body=json.loads(dexguitar.encode_score(raw))
    if not (CORE/'service.py').exists():raise ValueError('Install the DexGuitar Engine first.')
    sys.path.insert(0,str(CORE))
    from inspection import audited_sections,resolve_hand
    body,observations=resolve_hand(body,observations,duration or 30)
    result=audited_sections(body,observations=observations,duration=duration,keywords=keywords)
    if result.get('format')==SECTIONS:return result
    return {'format':'dexguitar-lesson-v1','keywords':keywords,'result':result}


SECTIONS='dexguitar-sections-v1'
MAX_BATCH_BYTES=20_000_000


def unit_lengths(total_ms):
    if type(total_ms) is not int or not 200<=total_ms<=300000:
        raise ValueError('Check the selected duration.')
    lengths=[]
    remaining=total_ms
    while remaining:
        # Keep sub-200 ms tails playable, as in studio/lesson-range.js.
        length=29000 if 30000<remaining<30200 else min(remaining,30000)
        lengths.append(length)
        remaining-=length
    return lengths


def validate_sections(parts,total_ms,lengths=None):
    units=unit_lengths(total_ms)
    if lengths is None:lengths=units.copy()
    if (not isinstance(parts,list) or not isinstance(lengths,list) or
            not 2<=len(parts)<=200 or len(parts)!=len(lengths)):
        raise ValueError('Check the number of lesson pieces.')
    guitar=None
    left=0
    for packet,length in zip(parts,lengths):
        if not left and units:left=units.pop(0)
        if type(length) is not int or not 30<=length<=left:
            raise ValueError('Check the selected section boundaries.')
        left-=length
        if packet is None:continue
        if (not isinstance(packet,dict) or packet.get('format')!='dexguitar-lesson-v1' or
                set(packet)!={'format','keywords','result'} or
                len(json.dumps(packet,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode())>400000):
            raise ValueError('Expected an inspected short lesson in each position.')
        tags(packet['keywords'])
        result=packet['result']
        lesson=result['lesson']
        duration=lesson['duration']
        if (result['mode']!='mujoco' or not result['replay'] or
                type(duration) not in (int,float) or not 0<duration<=30 or abs(duration*1000-length)>80 or
                result['sound']['length']!=duration or not 1<=len(lesson['events'])<=360 or
                len(result['score']['notes'])!=len(lesson['events'])):
            raise ValueError('Check the duration, score and simulation of each section.')
        current=lesson.get('instrument','electric')
        if current not in ('electric','acoustic') or guitar and guitar!=current:
            raise ValueError('Use one guitar type throughout a lesson.')
        guitar=current
    if left or units:raise ValueError('Incomplete lesson timeline.')
    if not guitar:raise ValueError('At least one section must contain playable guitar.')


def combine_packets(paths,total_ms):
    units=unit_lengths(total_ms)
    if not 2<=len(paths)==len(units):raise ValueError('Choose 2–10 matching lesson sections.')
    parts=[];lengths=[]
    for path,ms in zip(paths,units):
        if str(path)=='-':
            parts.append(None)
        elif path.suffix.lower()=='.dglesson' and path.stat().st_size<=MAX_BATCH_BYTES:
            packet=json.loads(path.read_bytes())
            if not isinstance(packet,dict):raise ValueError('Choose an inspected lesson.')
            if packet.get('format')==SECTIONS:
                if packet['totalMs']!=ms or set(packet)!={'format','totalMs','parts','lengths'}:
                    raise ValueError('Dense phrase does not match its selected duration.')
                validate_sections(packet['parts'],ms,packet['lengths'])
                parts.extend(packet['parts']);lengths.extend(packet['lengths'])
                continue
            parts.append(packet)
        else:raise ValueError('Choose short .dglesson files in playback order.')
        lengths.append(ms)
    validate_sections(parts,total_ms,lengths)
    out={'format':SECTIONS,'totalMs':total_ms,'parts':parts}
    if lengths!=units:out['lengths']=lengths
    return out


def html_page(result,video=None,lang='zh'):
    assets=SCRIPTS.parent/'assets'
    src=assets/'performance.html'
    if not src.is_file():src=CORE.parent/'dist/player/performance.html'
    if not src.is_file():raise ValueError('Install the packaged Skill or run npm run build from the repository.')
    data=result if result.get('format')==SECTIONS else {k:result[k] for k in ('lesson','sound','review','replay')}
    encoded=base64.b64encode(json.dumps(data,allow_nan=False,separators=(',',':')).encode()).decode()
    ref=''
    if video:
        if video.suffix.lower()!='.mp4' or video.stat().st_size>100*1024**2:
            raise ValueError('Embed an MP4 file up to 100 MiB.')
        ref='data:video/mp4;base64,'+base64.b64encode(video.read_bytes()).decode()
    three=(assets/'three.js').read_text(encoding='utf-8').replace('</script','<\\/script')
    page=src.read_text(encoding='utf-8')
    if lang=='zh':page=page.replace('<html lang="en">','<html lang="zh-CN">')
    return (page.replace('__DG_PROJECT__',encoded)
            .replace('__DG_REFERENCE__',ref).replace('/*__THREE__*/',three)).encode()


def write_new(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('xb') as f:f.write(data)
    print('Local result:',path.resolve(),flush=True)


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('score',type=Path,nargs='?')
    delivery=ap.add_mutually_exclusive_group()
    delivery.add_argument('--offer',action='store_true',help='Offer the final result to one waiting local Studio tab.')
    delivery.add_argument('--pair',help='Single-use task code supplied by the signed-in Studio tab.')
    delivery.add_argument('--connect',help='Receive the selected video from the original Studio tab.')
    delivery.add_argument('--job',help='Report progress and return the final lesson to this connected Studio job.')
    ap.add_argument('--section',type=int,choices=range(1,11),default=1,help='Current 1-based section in a connected job.')
    ap.add_argument('--stage',choices=['transcribing','failed'],help='Begin a section or report a terminal failure.')
    ap.add_argument('--out',type=Path,help='New .dglesson file, or .dgtags for a tags-only task')
    ap.add_argument('--keywords-only',action='store_true')
    ap.add_argument('--deliver',type=Path,help='Return an already inspected .dglesson without rerendering')
    ap.add_argument('--combine',nargs='+',type=Path,help='Ordered short .dglesson files. Use - to preserve a silent section.')
    ap.add_argument('--duration-ms',type=int,help='Total selected duration in milliseconds for --combine')
    ap.add_argument('--html',type=Path,help='New standalone full Studio HTML')
    ap.add_argument('--embed-reference',type=Path,help='Include a matching local MP4 in the HTML only')
    ap.add_argument('--language',choices=['zh','en'],default='zh',help='Language of the practice tips')
    ap.add_argument('--diagnostics',action='store_true',help='Print the technical review to the console for local rechecking')
    ap.add_argument('--doctor',action='store_true')
    args=ap.parse_args()
    if args.pair:connector.key_bytes(args.pair)
    if args.stage and not args.job:ap.error('--stage requires --job.')
    if args.connect is not None or args.job is not None:
        if args.keywords_only or args.doctor:ap.error('Studio video jobs require a lesson.')
        connector.key_bytes(args.connect if args.connect is not None else args.job)
    if not args.keywords_only:
        bundled=(SCRIPTS/'core/service.py').is_file()
        options=[(CORE/'.venv')/EXECUTABLE,RUNTIME/EXECUTABLE]
        if bundled:options.reverse()
        python=next((p for p in options if p.is_file()),None)
        if python and Path(sys.prefix).resolve()!=python.parent.parent.resolve():
            return subprocess.call([str(python),'-I',str(Path(__file__).resolve()),*sys.argv[1:]])
    if args.doctor:
        import mujoco, scipy, handoff
        if not (CORE/'engine/bake.py').exists():raise ValueError('Incomplete engine.')
        print('DexGuitar local CPU ready · MuJoCo',mujoco.__version__,'· SciPy',scipy.__version__)
        return 0
    if args.connect or args.stage:
        if any((args.score,args.out,args.combine,args.deliver,args.html,args.embed_reference,args.duration_ms)):
            ap.error('Run connection and status commands separately from rendering.')
        import handoff
        if args.connect:handoff.connect(args.connect)
        elif not handoff.update(args.job,args.stage,args.section):
            raise ValueError('Studio is no longer connected.')
        return 0
    if args.job:
        import handoff
        stage='combining' if args.combine else 'exporting' if args.deliver else 'simulating'
        if not handoff.update(args.job,stage,args.section):
            print('Studio unavailable. Continuing with local files.',flush=True)
        try:
            return render(args,ap)
        except (Exception,SystemExit):
            handoff.update(args.job,'retry',args.section)
            raise
    return render(args,ap)


def render(args,ap):
    if args.embed_reference and not args.html:ap.error('Embedding requires --html.')
    if args.html and (args.keywords_only or args.html.suffix.lower()!='.html' or args.html.exists()):
        ap.error('Choose a new lesson HTML file.')
    if args.duration_ms is not None and not args.combine:ap.error('Use --duration-ms with --combine.')
    if args.combine:
        if (args.deliver or args.score or args.keywords_only or not args.out or
                args.out.suffix.lower()!='.dglesson' or args.out.exists() or args.duration_ms is None):
            ap.error('Use --combine with --duration-ms and a new --out file ending in .dglesson.')
        packet=combine_packets(args.combine,args.duration_ms)
        payload=json.dumps(packet,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
        if len(payload)>MAX_BATCH_BYTES:raise ValueError('Combined lesson too large.')
        write_new(args.out,payload)
    elif args.deliver:
        if args.keywords_only or args.score or args.out:ap.error('Use --deliver with --html, --offer or --pair.')
        if args.deliver.suffix.lower()!='.dglesson' or args.deliver.stat().st_size>MAX_BATCH_BYTES:
            raise ValueError('Choose an inspected .dglesson.')
        payload=args.deliver.read_bytes()
        packet=json.loads(payload)
        if packet.get('format')==SECTIONS and set(packet)<={'format','totalMs','parts','lengths'}:
            validate_sections(packet['parts'],packet['totalMs'],packet.get('lengths'))
        elif len(payload)>400000 or packet.get('format')!='dexguitar-lesson-v1' or 'result' not in packet:
            raise ValueError('Invalid Studio lesson.')
    else:
        if not args.score:ap.error('Choose a transcription or keywords JSON.')
        suffix='.dgtags' if args.keywords_only else '.dglesson'
        out=args.out or args.score.with_suffix(suffix)
        report=out.with_suffix('.review.md')
        if out.suffix.lower()!=suffix or out.exists() or (not args.keywords_only and report.exists()):
            raise ValueError(f'Choose a new {suffix} and report file.')
        packet=make_packet(args.score,args.keywords_only)
        payload=json.dumps(packet,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
        if len(payload)>(MAX_BATCH_BYTES if packet['format']==SECTIONS else 400000):
            raise ValueError('The exported lesson is too large.')
        if 'result' in packet:
            from inspection import markdown
            write_new(report,markdown(packet['result'],args.language).encode())
        elif packet['format']==SECTIONS:
            from inspection import markdown
            validate_sections(packet['parts'],packet['totalMs'],packet['lengths'])
            lines=[];offset=0
            for part,ms in zip(packet['parts'],packet['lengths']):
                lines.append(f"## +{offset/1000:.3f} s\n\n"+markdown(part['result'],args.language))
                offset+=ms
            write_new(report,'\n'.join(lines).encode())
        write_new(out,payload)
    if 'result' in packet:
        result=packet['result']
        if args.diagnostics:
            sys.path.insert(0,str(CORE))
            from inspection import diagnostic_markdown
            print(diagnostic_markdown(result),flush=True)
        if args.html:write_new(args.html,html_page(result,args.embed_reference,args.language))
    elif packet.get('format')==SECTIONS:
        if args.diagnostics:
            sys.path.insert(0,str(CORE))
            from inspection import diagnostic_markdown
            for part in packet['parts']:
                if part:print(diagnostic_markdown(part['result']),flush=True)
        if args.html:write_new(args.html,html_page(packet,args.embed_reference,args.language))
    if args.job:
        import handoff
        if args.deliver or args.combine:
            sent=handoff.update(args.job,'result',args.section,payload)
            print('Lesson ready for Studio to collect. Confirm saving in the original tab.' if sent else
                  'Saved locally. Studio can import this file.')
        else:
            handoff.update(args.job,'reviewing',args.section)
    elif args.pair or args.offer:
        try:
            if args.pair:
                print('Return to the original DexGuitar tab within 3 minutes.',flush=True)
                sent=connector.deliver(args.pair,payload)
            else:
                sent=connector.offer(payload,args.keywords_only)
        except OSError:
            sent=False
        print('Delivered locally. Check Studio for cloud save status.' if sent else
              'Saved locally. Studio can import this file.')
    return 0


if __name__=='__main__':
    try:sys.exit(main())
    except ImportError:sys.exit('Run the DexGuitar Engine installer or core/ops/setup.sh before rendering.')
    except (OSError,ValueError,KeyError,TypeError,RecursionError,subprocess.SubprocessError) as err:
        sys.exit('DexGuitar · '+str(err))
