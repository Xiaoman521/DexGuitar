import hashlib
import hmac
import json
import sys
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'skills/dexguitar/scripts'))
import connector
import studio


class StudioReturn(unittest.TestCase):
    def test_tags_only(self):
        with tempfile.TemporaryDirectory() as home:
            path=Path(home)/'tags.json'
            path.write_text(json.dumps({'keywords':['滑音','Slide','SLIDE']}))
            self.assertEqual(studio.make_packet(path,True),
                             {'format':'dexguitar-tags-v1','keywords':['滑音','Slide']})
            for invalid in ({'keywords':['Slide'],'notes':[]},{'keywords':[]},{'keywords':['@name']}):
                path.write_text(json.dumps(invalid))
                with self.assertRaises(ValueError):
                    studio.make_packet(path,True)

    def test_single_result(self):
        pair='ab'*16
        key=bytes.fromhex(pair)
        challenge=hashlib.sha256(key).hexdigest()
        with connector.channel(pair,b'lesson',port=0) as server:
            server.timeout=2
            def request(origin,body):
                task=threading.Thread(target=server.handle_request)
                task.start()
                client=HTTPConnection(*server.server_address,timeout=3)
                try:
                    client.request('POST','/v1/receive',body,{'Origin':origin,'Content-Type':'application/octet-stream'})
                    r=client.getresponse()
                    return r.status,r.read(),r.getheader('X-DexGuitar-Mac')
                finally:
                    client.close()
                    task.join(timeout=3)
            good='https://dexguitar-b75da6e13d.web.app'
            self.assertEqual(request('https://example.com',challenge),(403,b'',None))
            self.assertEqual(request(good,'0'*64),(403,b'',None))
            self.assertFalse(server.delivered)
            self.assertEqual(request(good,challenge),(200,b'lesson',hmac.digest(key,b'lesson','sha256').hex()))
            self.assertTrue(server.delivered)
