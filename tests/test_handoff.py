"""Protocol checks for Studio's temporary loopback video transfer."""
from http.client import HTTPConnection
from http.server import HTTPServer
import json
from pathlib import Path
import secrets
import sys
import tempfile
import threading
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'skills/dexguitar/scripts'))
import handoff as h

ORIGIN='https://dexguitar-b75da6e13d.web.app'


class HandoffTest(unittest.TestCase):
    def setUp(self):
        work=tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.folder=Path(work.name)
        self.key=secrets.token_bytes(16)
        self.server=HTTPServer(('127.0.0.1',0),h.Handler)
        self.addCleanup(self.server.server_close)
        self.server.timeout=2
        self.server.cipher=h.AESGCM(self.key)
        self.server.job=h.Job(self.folder)

    def call(self,action,content=b'',origin=ORIGIN,*,key=None,wire=None,host=None):
        path='/v2/'+action
        context=(path+':'+(origin or '')).encode()
        cipher=h.AESGCM(key or self.key)
        wire=wire or h.seal(cipher,content,b'request:'+context)
        self.wire=wire
        headers={'Content-Type':'application/octet-stream'}
        if origin:headers['Origin']=origin
        if host:headers['Host']=host
        worker=threading.Thread(target=self.server.handle_request)
        worker.start()
        conn=HTTPConnection(*self.server.server_address,timeout=3)
        try:
            conn.request('POST',path,wire,headers)
            reply=conn.getresponse()
            raw=reply.read()
            if reply.status==403:
                self.assertEqual(raw,b'')
                return None
            self.assertEqual(reply.status,200)
            self.assertEqual(reply.getheader('Access-Control-Allow-Origin'),origin)
            self.assertNotIn(b'source.',raw)
            return h.unseal(cipher,raw,b'response:'+context+wire[:12])
        finally:
            conn.close()
            worker.join(timeout=3)

    def test_reject_wrong_sender_and_tampering_before_writing(self):
        video=b'[0,4,"mov"]\nfilm'
        for origin in ('null','https://example.com',None):
            self.assertIsNone(self.call('chunk',video,origin))
        self.assertIsNone(self.call('chunk',video,host='example.com'))
        self.assertIsNone(self.call('chunk',video,key=secrets.token_bytes(16)))
        self.assertIsNone(self.call('result',b'{}'))
        self.assertIsNone(self.call('status',wire=b'a'*28))
        self.assertFalse(list(self.folder.iterdir()))
        self.assertIsNone(self.server.job.origin)
        self.assertEqual(json.loads(self.call('status'))['stage'],'waiting')
        self.assertIsNone(self.call('status',wire=self.wire))
        self.assertIsNone(self.call('chunk',video,'http://127.0.0.1:8767'))

    def test_incomplete_retries_order_limits_and_cancel(self):
        for data in (b'[1,2,"webm"]\nx',b'[0,1,"../x"]\nx',b'[0,1,"mp4"]\nxx',
                     b'[0,262144001,"mp4"]\nx',b'[0,1,"mov"]\n'):
            self.assertIsNone(self.call('chunk',data))
        self.assertFalse(list(self.folder.iterdir()))
        chunk=b'[0,6,"mov"]\nabc'
        self.assertEqual(json.loads(self.call('chunk',chunk))['received'],3)
        self.assertIsNone(self.call('chunk',chunk))
        self.assertIsNone(self.call('chunk',b'[3,5,"mov"]\nde'))
        self.assertIsNone(self.call('chunk',b'[3,6,"mp4"]\ndef'))
        self.assertIsNone(self.call('stage',b'["simulating",1]',None))
        self.assertEqual(json.loads(self.call('status'))['received'],3)
        self.assertEqual(self.call('cancel'),b'ok')
        self.assertTrue(self.server.job.done)

    def test_complete_clip_section_progress_and_confirm_return(self):
        self.call('chunk',b'[0,6,"mp4"]\nabc')
        self.assertEqual(json.loads(self.call('chunk',b'[3,6,"mp4"]\ndef'))['stage'],'transcribing')
        self.assertEqual((self.folder/'source.mp4').read_bytes(),b'abcdef')
        self.assertIsNone(self.call('chunk',b'[0,6,"mp4"]\nabcdef'))
        self.assertIsNone(self.call('stage',b'["simulating",2]'))
        self.assertIsNone(self.call('stage',b'["simulating",11]',None))
        self.assertEqual(self.call('stage',b'["simulating",2]',None),b'ok')
        self.assertEqual(json.loads(self.call('status')),dict(stage='simulating',received=6,section=2))
        self.assertIsNone(self.call('ack'))
        self.assertIsNone(self.call('result',b'{"format":"dexguitar-tags-v1"}',None))
        result=b'{"format":"dexguitar-sections-v1"}'
        self.assertEqual(self.call('result',result,None),b'ok')
        self.assertFalse(list(self.folder.iterdir()))
        self.assertIsNone(self.call('result',result,None))
        self.assertEqual(self.call('status'),result)
        self.assertEqual(self.call('status'),result)
        self.assertEqual(self.call('ack'),b'ok')
        self.assertTrue(self.server.job.done)

    def test_failed_lesson_cleans_clip(self):
        self.call('chunk',b'[0,4,"mov"]\nfilm')
        self.assertEqual(self.call('stage',b'["failed",1]',None),b'ok')
        self.assertFalse(list(self.folder.iterdir()))
        self.assertEqual(json.loads(self.call('status'))['stage'],'failed')
        self.assertEqual(self.call('ack'),b'ok')
