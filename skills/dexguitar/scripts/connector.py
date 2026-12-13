"""A transient, single-job result channel. No authentication token or media goes over it."""
from http.server import BaseHTTPRequestHandler, HTTPServer
import hashlib
import hmac
import re
import time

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
                and self.path == '/v1/receive' and self.headers.get('Origin') in ORIGINS)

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
            or self.headers.get_content_type()!='application/octet-stream'
            or not hmac.compare_digest(self.rfile.read(64),self.server.challenge)):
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
    return server


def deliver(pair,payload,seconds=180):
    with channel(pair,payload) as server:
        until=time.monotonic()+seconds
        server.timeout=.5
        while not server.delivered and time.monotonic()<until:
            server.handle_request()
        return server.delivered
