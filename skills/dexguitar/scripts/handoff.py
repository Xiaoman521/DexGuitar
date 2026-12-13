"""One temporary, authenticated loopback connection per Studio video job."""
import hashlib
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import time

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

sys.path.insert(0,str(Path(__file__).resolve().parent))
from connector import ORIGINS, key_bytes

CHUNK=2*1024**2
MAX_VIDEO=250*1024**2
MAX_RESULT=20_000_000
LIMITS={'/v2/status':0,'/v2/chunk':CHUNK+128,'/v2/ack':0,'/v2/cancel':0,
        '/v2/stage':128,'/v2/result':MAX_RESULT}
STAGES={'transcribing','simulating','reviewing','combining','exporting','retry','failed'}


def address(key):
    return ('127.0.0.1',17000+int.from_bytes(hashlib.sha256(key).digest()[:2],'big')%10000)


def seal(cipher,body,context):
    nonce=secrets.token_bytes(12)
    return nonce+cipher.encrypt(nonce,body,context)


def unseal(cipher,wire,context):
    return cipher.decrypt(wire[:12],wire[12:],context)


def update(job,stage,section=1,payload=None):
    """The renderer can only report a stage or hand over its final packet."""
    key=key_bytes(job)
    cipher=AESGCM(key)
    path='/v2/result' if payload is not None else '/v2/stage'
    data=payload if payload is not None else json.dumps([stage,section]).encode()
    wire=seal(cipher,data,('request:'+path+':').encode())
    conn=HTTPConnection(*address(key),timeout=10)
    try:
        conn.request('POST',path,body=wire,headers={'Content-Type':'application/octet-stream'})
        reply=conn.getresponse()
        return (reply.status==200 and
                unseal(cipher,reply.read(64),('response:'+path+':').encode()+wire[:12])==b'ok')
    except (HTTPException,OSError,InvalidTag,ValueError):
        return False
    finally:
        conn.close()


class Job:
    def __init__(self,folder):
        self.folder=folder
        self.source=None
        self.total=self.received=0
        self.stage='waiting'
        self.section=1
        self.result=None
        self.done=False
        self.origin=None
        self.expires=time.monotonic()+180
        self.seen=set()

    def chunk(self,data):
        if self.stage not in ('waiting','receiving'):
            raise ValueError()
        meta,content=data.split(b'\n',1)
        offset,total,ext=json.loads(meta)
        if (len(meta)>127 or type(offset)!=int or type(total)!=int or offset!=self.received
                or not 0<total<=MAX_VIDEO or ext not in ('mp4','m4v','mov','webm')
                or not 0<len(content)<=min(CHUNK,total-offset)):
            raise ValueError()
        if not self.source:
            self.source=self.folder/('source.'+ext)
            self.total=total
            self.expires=time.monotonic()+600
        if self.total!=total or self.source.suffix!='.'+ext:
            raise ValueError()
        with self.source.open('ab' if offset else 'xb') as f:
            f.write(content)
        self.received+=len(content)
        self.stage='receiving'
        if self.received==self.total:
            self.stage='transcribing'
            self.expires=time.monotonic()+7200

    def dispatch(self,path,data):
        if path=='/v2/cancel':
            self.done=True
            return b'ok'
        if path=='/v2/ack':
            if self.result is None and self.stage!='failed':
                raise ValueError()
            self.done=True
            return b'ok'
        if path=='/v2/chunk':
            self.chunk(data)
        if path in ('/v2/status','/v2/chunk'):
            if self.result is not None:
                return self.result
            return json.dumps(dict(stage=self.stage,received=self.received,section=self.section)).encode()
        if not self.total or self.received!=self.total or self.result is not None or self.stage=='failed':
            raise ValueError()
        if path=='/v2/stage':
            stage,section=json.loads(data)
            if stage not in STAGES or type(section)!=int or not 1<=section<=10:
                raise ValueError()
            self.stage,self.section=stage,section
        elif path=='/v2/result':
            if json.loads(data).get('format') not in ('dexguitar-lesson-v1','dexguitar-sections-v1'):
                raise ValueError()
            self.result=data
        if self.result is not None or self.stage=='failed':
            self.source.unlink(missing_ok=True)
            self.expires=min(self.expires,time.monotonic()+600)
        return b'ok'


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*unused):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(8)

    def allowed(self):
        if self.headers.get('Host')!=f'127.0.0.1:{self.server.server_port}' or self.path not in LIMITS:
            return False
        origin=self.headers.get('Origin')
        if self.path in ('/v2/result','/v2/stage'):
            return origin is None
        return origin in ORIGINS and self.server.job.origin in (None,origin)

    def reply(self,status,body=b''):
        self.send_response(status)
        if self.allowed() and 'Origin' in self.headers:
            self.send_header('Access-Control-Allow-Origin',self.headers['Origin'])
            self.send_header('Vary','Origin')
            self.send_header('Access-Control-Allow-Methods','POST')
            self.send_header('Access-Control-Allow-Headers','Content-Type')
            self.send_header('Access-Control-Allow-Private-Network','true')
            self.send_header('Access-Control-Max-Age','300')
        self.send_header('Content-Type','application/octet-stream')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        if body:self.wfile.write(body)

    def do_OPTIONS(self):
        self.reply(204 if self.allowed() else 403)

    def do_POST(self):
        if (not self.allowed() or self.headers.get_content_type()!='application/octet-stream'
                or 'Transfer-Encoding' in self.headers):
            return self.reply(403)
        job=self.server.job
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 28<=length<=28+LIMITS[self.path]:raise ValueError()
            wire=self.rfile.read(length)
            nonce=wire[:12]
            if len(wire)!=length or nonce in job.seen:raise ValueError()
            origin=self.headers.get('Origin','')
            context=(self.path+':'+origin).encode()
            data=unseal(self.server.cipher,wire,b'request:'+context)
            job.seen.add(nonce)
            if origin:job.origin=origin
            result=job.dispatch(self.path,data)
            reply=seal(self.server.cipher,result,b'response:'+context+nonce)
        except (ValueError,TypeError,AttributeError,RecursionError,InvalidTag):
            return self.reply(403)
        self.reply(200,reply)


def serve(key,ready):
    with HTTPServer(address(key),Handler) as server, tempfile.TemporaryDirectory(prefix='dexguitar-') as tmp:
        server.cipher=AESGCM(key)
        job=server.job=Job(Path(tmp))
        server.timeout=.5
        announced=False
        while not job.done and time.monotonic()<job.expires:
            server.handle_request()
            if not announced and job.stage=='transcribing':
                ready(job.source)
                announced=True


def connect(job):
    # Wait for the complete clip. Only the time-limited listener stays alive
    # while the same Codex conversation inspects the video and runs MuJoCo.
    key_bytes(job)
    flags=({'creationflags':subprocess.CREATE_NO_WINDOW} if os.name=='nt' else {'start_new_session':True})
    child=subprocess.Popen([sys.executable,'-I',str(Path(__file__).resolve())],
        stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,**flags)
    child.stdin.write((job+'\n').encode())
    child.stdin.close()
    line=child.stdout.readline()
    child.stdout.close()
    if not line:
        child.wait()
        raise ValueError('Studio connection ended. Keep the tab open and allow local network access, then retry.')
    response=json.loads(line)
    if 'error' in response:
        child.wait()
        raise ValueError(response['error'])
    print('Video received:',response['source'],flush=True)
    print('Inspect this temporary source locally. Use --job with the same ID on each render and final export. '
          'Keep all outputs in your workspace. The temporary source expires within two hours.',flush=True)


if __name__=='__main__':
    def ready(source):
        print(json.dumps({'source':str(source)}),flush=True)
        sys.stdout.close()
    try:
        serve(key_bytes(sys.stdin.readline().strip()),ready)
    except OSError:
        if not sys.stdout.closed:
            print(json.dumps({'error':'Cannot open this local task. Close the old connection or start again in Studio.'}),flush=True)
