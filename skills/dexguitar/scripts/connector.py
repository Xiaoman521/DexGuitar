"""A transient, single-job result channel. No authentication token or media goes over it."""
from http.server import BaseHTTPRequestHandler, HTTPServer
import hashlib
import hmac
import re
import secrets
import time
import webbrowser

ORIGINS = {'https://dexguitar-b75da6e13d.web.app', 'https://dexguitar-b75da6e13d.firebaseapp.com',
           *(f'http://127.0.0.1:{p}' for p in (8766,8767,8768))}
PORT = 8769


def key_bytes(pair):
    if not re.fullmatch('[a-f0-9]{32}',pair):
        raise ValueError('Invalid Studio task code.')
    return bytes.fromhex(pair)


class Handler(BaseHTTPRequestHandler):
    def log_message(self,*unused):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(3)

    def authorized(self):
        return (self.headers.get('Host') == f'127.0.0.1:{self.server.server_port}'
                and (self.path == '/v1/receive' or self.path == self.server.wait_path)
                and self.headers.get('Origin') in ORIGINS)

    def reply(self,status,data=b''):
        self.send_response(status)
        if self.authorized():
            self.send_header('Access-Control-Allow-Origin',self.headers['Origin'])
            self.send_header('Vary','Origin')
            self.send_header('Access-Control-Allow-Methods','POST')
            self.send_header('Access-Control-Allow-Headers','Content-Type')
            self.send_header('Access-Control-Allow-Private-Network','true')
            self.send_header('Access-Control-Expose-Headers','X-DexGuitar-Mac')
        if data:
            self.send_header('X-DexGuitar-Mac',self.server.signature)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        if data:self.wfile.write(data)

    def do_OPTIONS(self):
        self.reply(204 if self.authorized() else 403)

    def do_POST(self):
        if (not self.authorized() or self.headers.get('Content-Length')!='64'
            or self.headers.get_content_type()!='application/octet-stream'):
            return self.reply(403)
        body=self.rfile.read(64)
        origin=self.headers['Origin']
        if self.path==self.server.wait_path:
            if not re.fullmatch(b'[a-f0-9]{64}',body):
                return self.reply(403)
            self.server.waiters.add((origin,body.decode('ascii')))
            return self.reply(204)
        if (self.server.receiver and self.server.receiver!=origin
            or not hmac.compare_digest(body,self.server.challenge)):
            return self.reply(403)
        self.reply(200,self.server.payload)
        self.server.delivered=True


def channel(pair,payload,port=PORT):
    key=key_bytes(pair)
    server=HTTPServer(('127.0.0.1',port),Handler)
    server.challenge=hashlib.sha256(key).hexdigest().encode()
    server.signature=hmac.digest(key,payload,'sha256').hex()
    server.payload=payload
    server.delivered=False
    server.wait_path=None
    server.waiters=set()
    server.receiver=None
    return server


def serve_until(server,seconds):
    until=time.monotonic()+seconds
    while not server.delivered and time.monotonic()<until:
        server.timeout=min(.5,max(0,until-time.monotonic()))
        server.handle_request()
    return server.delivered


def deliver(pair,payload,seconds=180):
    with channel(pair,payload) as server:
        return serve_until(server,seconds)


def offer(payload,keywords_only=False):
    """A waiting tab advertises a nonce, never the key for the signed result."""
    pair=secrets.token_hex(16)
    with channel(pair,payload) as server:
        server.wait_path='/v1/wait/tags' if keywords_only else '/v1/wait/lesson'
        serve_until(server,5)
        if len(server.waiters)!=1:
            return False
        origin,nonce=server.waiters.pop()
        server.wait_path=None
        server.receiver=origin
        # Only the original browser profile can forward the key to the waiting
        # same-origin tab. Neither the chat nor the hosting request gets it.
        try:
            if not webbrowser.open_new_tab(f'{origin}/return.html#{nonce}.{pair}'):
                return False
        except (webbrowser.Error,OSError):
            return False
        return serve_until(server,30)
