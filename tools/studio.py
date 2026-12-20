"""Loopback Studio host. The portable browser app can also run on static hosting."""
from pathlib import Path
import argparse, functools, json, os, sys, threading, webbrowser
import importlib.util, shutil, subprocess, tempfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen
from urllib.parse import quote, urlsplit
from urllib.error import HTTPError

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'
sys.path.insert(0,str(ROOT/'core'))
sys.path.insert(0,str(ROOT/'tools'))
from planner import Invalid
from service import render_studio
from lesson import render_sections
import astra
if sys.platform=='win32':
    INSPECT=ROOT/"inspect.exe" if (ROOT/"inspect.exe").is_file() else ROOT/"out"/"inspect.exe"
else:
    INSPECT=ROOT/"out"/"inspect"

gate=threading.BoundedSemaphore(1)
preview_gate=threading.BoundedSemaphore(1)
BACKING_FORMATS=('mp4','m4v','mov','webm','wav','mp3','m4a','aac','flac','aiff','aif')


def config(emulate, path):
    if emulate:
        return {'projectId':'demo-dexguitar','apiKey':'demo-key','appId':'1:123:web:demo',
                'authDomain':'localhost','emulators':True}
    if path.is_file():
        data=json.loads(path.read_bytes())
    else:
        with urlopen("https://dexguitar-b75da6e13d.web.app/__/firebase/init.json",timeout=15) as res:
            data=json.load(res)
    cfg={k:data[k] for k in ('projectId','apiKey','appId','authDomain')}
    if path.is_file() and data.get('localOAuth') is True:cfg['localOAuth']=True
    return cfg


def verify(token, cfg):
    if not token or len(token)>8192: return False
    base=('http://127.0.0.1:9099/identitytoolkit.googleapis.com' if cfg.get('emulators')
          else 'https://identitytoolkit.googleapis.com')
    url=base+'/v1/accounts:lookup?key='+quote(cfg['apiKey'],safe='')
    req=Request(url,data=json.dumps({'idToken':token}).encode(),headers={'Content-Type':'application/json'})
    try:
        with urlopen(req,timeout=12) as res:
            users=json.load(res).get('users',[])
            return len(users)==1 and bool(users[0].get('localId')) and not users[0].get('disabled')
    except HTTPError:
        return False


class Studio(SimpleHTTPRequestHandler):
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.mjs':'text/javascript','.wasm':'application/wasm'}
    def log_message(self,*args):pass
    def list_directory(self,path):self.send_error(404)
    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Frame-Options','SAMEORIGIN')
        super().end_headers()
    def local(self):
        return self.headers.get('Host')==self.server.host and self.headers.get('Origin','http://'+self.server.host)=='http://'+self.server.host
    def reply(self,n,obj):
        data=json.dumps(obj,allow_nan=False).encode()
        self.send_response(n)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def do_GET(self):
        if not self.local():return self.send_error(403)
        if urlsplit(self.path).path=='/config.json':
            return self.reply(200,self.server.cfg)
        return super().do_GET()
    def backing(self,n):
        suffix=self.headers.get('X-Media-Format')
        if suffix not in BACKING_FORMATS:
            return self.reply(415,{'error':'Choose a supported audio file or video.'})
        with tempfile.TemporaryDirectory(prefix='dg-backing-') as name:
            work=Path(name).resolve()
            try:
                clip=astra.save_media(self.rfile,n,suffix,work,BACKING_FORMATS)
                def run(cmd,timeout):
                    return subprocess.run(cmd,cwd=work,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,
                                          stderr=subprocess.DEVNULL,timeout=timeout).returncode
                if run([INSPECT,clip,work,'--backing'],60):
                    return self.reply(422,{'error':'Cannot decode audio. Try MP4 or WAV up to 5 minutes.'})
                # Isolate MLX and release GPU memory even on failure.
                code=run([sys.executable,'-I','-B',ROOT/'core/backing.py'],360)
                if code==2:return self.reply(422,{'error':'The audio track is silent.'})
                if code==3:return self.reply(503,{'error':'Cannot load the separation model. Check your connection and retry.'})
                if code:raise RuntimeError()
                meta=json.loads((work/'beats.json').read_bytes())
                track=work/'backing.wav'
                size=track.stat().st_size
            except subprocess.TimeoutExpired:
                return self.reply(504,{'error':'Separation timed out. Try a shorter clip.'})
            except (OSError,RuntimeError,ValueError):
                return self.reply(500,{'error':'Could not separate the guitar. Try another recording.'})
            self.send_response(200)
            self.send_header('Content-Type','audio/wav')
            self.send_header('Content-Length',str(size))
            self.send_header('X-DexGuitar-Beats',json.dumps(meta,allow_nan=False))
            self.end_headers()
            with track.open('rb') as f:
                shutil.copyfileobj(f,self.wfile)
    def do_POST(self):
        if not self.local():return self.send_error(403)
        if self.path not in ('/api/render','/api/astra','/api/backing','/api/instrument','/api/excerpt','/api/reference'):return self.send_error(404)
        preview=self.path=='/api/instrument'
        reference=self.path=='/api/reference'
        excerpt=reference or self.path=='/api/excerpt'
        backing=self.path=='/api/backing'
        media=self.path!='/api/render'
        engine='backingEngine' if backing else 'videoEngine'
        submit='astra-6.3' if self.path=='/api/astra' else self.path.removeprefix('/api/')
        if media and (not self.server.cfg.get(engine) or self.headers.get('X-DexGuitar-Submit')!=submit
                      or self.headers.get('Origin')!='http://'+self.server.host):return self.send_error(403)
        auth=self.headers.get('Authorization','')
        if not auth.startswith('Bearer '):return self.reply(401,{'error':'Sign in to render.'})
        if not self.server.cfg.get('localEngine'):return self.send_error(404)
        if not media and self.headers.get_content_type()!='application/json':return self.send_error(415)
        try:n=int(self.headers.get('Content-Length','0'))
        except ValueError:n=0
        if media and not 0<n<=astra.MAX_BYTES:return self.reply(413,{'error':'Choose media up to 250 MiB.'})
        if not media and not 0<n<=524288:return self.reply(413,{'error':'Score must be under 512 KiB.'})
        try:
            if not verify(auth[7:],self.server.cfg):return self.reply(401,{'error':'Your session expired. Sign in again.'})
        except Exception:return self.reply(503,{'error':'Account verification unavailable.'})
        lock=preview_gate if preview else gate
        if not lock.acquire(blocking=False):return self.reply(429,{'error':'Another render is running. Try again shortly.'})
        try:
            if backing:return self.backing(n)
            if media:
                try:
                    start,end=self.headers.get('X-Start-Ms'),self.headers.get('X-End-Ms')
                    interval=()
                    if excerpt or start is not None or end is not None:
                        if not (preview or excerpt):raise ValueError('Submit only the selected video section.')
                        interval=astra.lesson_interval(start,end,reference=reference)
                    if excerpt:
                        with tempfile.TemporaryDirectory(prefix='dg-excerpt-') as folder:
                            path=astra.export_excerpt(self.rfile,n,self.headers.get('X-Video-Format'),
                                                      INSPECT,Path(folder).resolve(),interval,reference=reference)
                            self.send_response(200)
                            self.send_header('Content-Type','video/mp4')
                            self.send_header('Content-Length',str(path.stat().st_size))
                            self.end_headers()
                            with path.open('rb') as f:shutil.copyfileobj(f,self.wfile)
                        return
                    if preview:
                        kind=astra.identify_movie(self.rfile,n,self.headers.get('X-Video-Format'),INSPECT,interval)
                        return self.reply(200,{'instrument':kind})
                    result=astra.from_movie(self.rfile,n,self.headers.get('X-Video-Format'),INSPECT,
                                            self.headers.get('X-Guitar-Type','auto'))
                    return self.reply(200,result)
                except astra.NoGuitar as exc:
                    if self.path=='/api/astra' and self.headers.get('X-Lesson-Section')=='1':
                        return self.reply(200,{'empty':True})
                    return self.reply(422,{'error':str(exc)[:200]})
                except ValueError as exc:
                    return self.reply(422,{'error':str(exc)[:200]})
                except Exception:
                    return self.reply(500,{'error':'Video reconstruction failed. Check Codex and the video format.'})
            body=json.loads(self.rfile.read(n).decode('utf8'))
            self.reply(200,render_sections(body,lambda piece,start,stop,duration:render_studio(piece,duration)))
        except Invalid as exc:self.reply(422,{'error':str(exc)})
        except (UnicodeError,json.JSONDecodeError,RecursionError):self.reply(400,{'error':'Invalid score.'})
        except Exception:self.reply(500,{'error':'Render failed. Check the score and try a shorter phrase.'})
        finally:lock.release()


if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('--emulators',action='store_true')
    ap.add_argument('--browser-only',action='store_true')
    ap.add_argument('--open',action='store_true')
    ap.add_argument('--config',type=Path,default=ROOT/'.state'/'firebase.json')
    ap.add_argument('--port',type=int,default=8766)
    a=ap.parse_args()
    if not (DIST/'app.js').exists():sys.exit('Run npm ci and npm run build first.')
    try:cfg=config(a.emulators,a.config)
    except Exception:sys.exit('Firebase web config unavailable. See the setup guide or use --emulators with the local Firebase suite.')
    cfg['localEngine']=not a.browser_only
    cfg['videoEngine']=bool(not a.browser_only and INSPECT.is_file())
    cfg['backingEngine']=bool(cfg['videoEngine'] and importlib.util.find_spec('demucs_mlx'))
    cfg['astraAvailable']=bool(cfg['videoEngine'] and astra.binary())
    host='127.0.0.1'
    http=ThreadingHTTPServer((host,a.port),functools.partial(Studio,directory=str(DIST)))
    http.cfg=cfg
    http.host=f'{host}:{http.server_port}'
    print('Studio at http://'+http.host,flush=True)
    if a.open:webbrowser.open('http://'+http.host)
    http.serve_forever()
