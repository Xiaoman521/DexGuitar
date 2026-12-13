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
    if path.suffix.lower()!='.json' or path.stat().st_size>65536:
        raise ValueError('Choose a JSON file up to 64 KiB.')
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
    from inspection import audited_render
    result=audited_render(body,observations=observations,duration=duration)
    if source:result['review']['instrumentSource']=source
    return {'format':'dexguitar-lesson-v1','keywords':keywords,'result':result}


def html_page(result,video=None,lang='zh'):
    assets=SCRIPTS.parent/'assets'
    src=assets/'performance.html'
    if not src.is_file():src=CORE.parent/'dist/player/performance.html'
    if not src.is_file():raise ValueError('Install the packaged Skill or run npm run build from the repository.')
    data={k:result[k] for k in ('lesson','sound','review','replay')}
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
    ap.add_argument('--out',type=Path,help='New .dglesson file, or .dgtags for a tags-only task')
    ap.add_argument('--keywords-only',action='store_true')
    ap.add_argument('--deliver',type=Path,help='Return an already inspected .dglesson without rerendering')
    ap.add_argument('--html',type=Path,help='New standalone full Studio HTML')
    ap.add_argument('--embed-reference',type=Path,help='Include a matching local MP4 in the HTML only')
    ap.add_argument('--language',choices=['zh','en'],default='zh',help='Language of the practice tips')
    ap.add_argument('--diagnostics',action='store_true',help='Print the technical review to the console for local rechecking')
    ap.add_argument('--doctor',action='store_true')
    args=ap.parse_args()
    if args.pair:connector.key_bytes(args.pair)
    if not args.keywords_only:
        bundled=(SCRIPTS/'core/service.py').is_file()
        options=[(CORE/'.venv')/EXECUTABLE,RUNTIME/EXECUTABLE]
        if bundled:options.reverse()
        python=next((p for p in options if p.is_file()),None)
        if python and Path(sys.prefix).resolve()!=python.parent.parent.resolve():
            return subprocess.call([str(python),'-I',str(Path(__file__).resolve()),*sys.argv[1:]])
    if args.doctor:
        import mujoco, scipy
        if not (CORE/'engine/bake.py').exists():raise ValueError('Incomplete engine.')
        print('DexGuitar local CPU ready · MuJoCo',mujoco.__version__,'· SciPy',scipy.__version__)
        return 0
    if args.embed_reference and not args.html:ap.error('Embedding requires --html.')
    if args.html and (args.keywords_only or args.html.suffix.lower()!='.html' or args.html.exists()):
        ap.error('Choose a new lesson HTML file.')
    if args.deliver:
        if args.keywords_only or args.score or args.out:ap.error('Use --deliver with --html, --offer or --pair.')
        if args.deliver.suffix.lower()!='.dglesson' or args.deliver.stat().st_size>400000:
            raise ValueError('Choose an inspected .dglesson.')
        payload=args.deliver.read_bytes()
        packet=json.loads(payload)
        if packet.get('format')!='dexguitar-lesson-v1' or 'result' not in packet:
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
        if len(payload)>400000:raise ValueError('Split the phrase and retry.')
        if 'result' in packet:
            from inspection import markdown
            write_new(report,markdown(packet['result'],args.language).encode())
        write_new(out,payload)
    if 'result' in packet:
        result=packet['result']
        if args.diagnostics:
            sys.path.insert(0,str(CORE))
            from inspection import diagnostic_markdown
            print(diagnostic_markdown(result),flush=True)
        if args.html:write_new(args.html,html_page(result,args.embed_reference,args.language))
    if args.pair or args.offer:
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
