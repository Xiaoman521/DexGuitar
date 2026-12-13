"""Loopback Studio host. The portable browser app can also run on static hosting."""
from pathlib import Path
import argparse, functools, json, os, sys, threading, webbrowser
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
import astra
INSPECT=ROOT/"out"/"inspect"

gate=threading.BoundedSemaphore(1)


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
    def do_POST(self):
        if not self.local():return self.send_error(403)
        if self.path not in ('/api/render','/api/astra'):return self.send_error(404)
        video=self.path=='/api/astra'
        if video and (not self.server.cfg.get('videoEngine') or self.headers.get('X-DexGuitar-Submit')!='astra-6.3'
                      or self.headers.get('Origin')!='http://'+self.server.host):return self.send_error(403)
        auth=self.headers.get('Authorization','')
        if not auth.startswith('Bearer '):return self.reply(401,{'error':'Sign in to render.'})
        if not self.server.cfg.get('localEngine'):return self.send_error(404)
        if not video and self.headers.get_content_type()!='application/json':return self.send_error(415)
        try:n=int(self.headers.get('Content-Length','0'))
        except ValueError:n=0
        if video and not 0<n<=astra.MAX_BYTES:return self.reply(413,{'error':'Choose a video under 250 MiB.'})
        if not video and not 0<n<=65536:return self.reply(413,{'error':'Score must be under 64 KiB.'})
        try:
            if not verify(auth[7:],self.server.cfg):return self.reply(401,{'error':'Your session expired. Sign in again.'})
        except Exception:return self.reply(503,{'error':'Account verification unavailable.'})
        if not gate.acquire(blocking=False):return self.reply(429,{'error':'Another render is running. Try again shortly.'})
        try:
            if video:
                try:
                    result=astra.from_movie(self.rfile,n,self.headers.get('X-Video-Format'),INSPECT)
                    return self.reply(200,result)
                except ValueError as exc:
                    return self.reply(422,{'error':str(exc)[:200]})
                except Exception:
                    return self.reply(500,{'error':'Video reconstruction failed. Check Codex and the video format.'})
            body=json.loads(self.rfile.read(n).decode('utf8'))
            self.reply(200,render_studio(body))
        except Invalid as exc:self.reply(422,{'error':str(exc)})
        except (UnicodeError,json.JSONDecodeError,RecursionError):self.reply(400,{'error':'Invalid score.'})
        except Exception:self.reply(500,{'error':'Render failed. Check the score and try a shorter phrase.'})
        finally:gate.release()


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
    cfg['astraAvailable']=bool(cfg['videoEngine'] and astra.binary())
    host='127.0.0.1'
    http=ThreadingHTTPServer((host,a.port),functools.partial(Studio,directory=str(DIST)))
    http.cfg=cfg
    http.host=f'{host}:{http.server_port}'
    print('Studio at http://'+http.host,flush=True)
    if a.open:webbrowser.open('http://'+http.host)
    http.serve_forever()
