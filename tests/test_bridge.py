import hashlib
import hmac
import json
import sys
import tempfile
import threading
import unittest
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'skills/dexguitar/scripts'))
import connector
import studio


class StudioReturn(unittest.TestCase):
    def test_combine_sections_keeps_rests_and_checks_timing(self):
        with tempfile.TemporaryDirectory() as home:
            def section(name,duration,guitar='electric'):
                path=Path(home)/(name+'.dglesson')
                result={'mode':'mujoco','replay':'encoded','score':{'notes':[{}]},
                        'lesson':{'events':[{}],'duration':duration,'instrument':guitar},
                        'sound':{'length':duration}}
                path.write_text(json.dumps({'format':'dexguitar-lesson-v1','keywords':[],'result':result}))
                return path
            first=section('a',30)
            tail=section('b',2.391)
            gap=Path('-')
            batch=studio.combine_packets([first,gap,tail],62391)
            self.assertEqual(batch['format'],'dexguitar-sections-v1')
            self.assertIsNone(batch['parts'][1])
            studio.validate_sections(batch['parts'],batch['totalMs'])
            two=Path(home)/'split.dglesson'
            halves=[json.loads(section('half',15).read_text())]*2
            two.write_text(json.dumps(dict(format=studio.SECTIONS,totalMs=30000,lengths=[15000]*2,parts=halves)))
            combined=studio.combine_packets([first,two,tail],62391)
            self.assertEqual(combined['lengths'],[30000,15000,15000,2391])
            self.assertEqual(len(combined['parts']),4)
            with self.assertRaises(ValueError):studio.validate_sections(halves,30000,[15001,15000])
            studio.combine_packets([section('c',29),section('d',1.1)],30100)
            for paths,ms in [([first,tail],60000),([first]*11,330000),([gap,gap],60000),
                             ([first,section('e',30,'acoustic')],60000),([first,gap],30000)]:
                with self.assertRaises(ValueError):studio.combine_packets(paths,ms)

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

    def test_offer_skips_missing_or_ambiguous_tabs(self):
        origin='https://dexguitar-b75da6e13d.web.app'
        for waiters in [set(),{(origin,'ab'*32),(origin,'cd'*32)}]:
            with connector.channel('ab'*16,b'lesson',port=0) as server:
                def discover(listener,seconds):
                    self.assertEqual(listener.wait_path,'/v1/wait/lesson')
                    listener.waiters.update(waiters)
                with patch.object(connector,'channel',return_value=server), \
                     patch.object(connector,'serve_until',side_effect=discover), \
                     patch.object(connector.webbrowser,'open_new_tab') as launch:
                    self.assertFalse(connector.offer(b'lesson'))
                    launch.assert_not_called()

    def test_offer_picks_one_origin_for_the_right_kind_of_result(self):
        origin='https://dexguitar-b75da6e13d.web.app'
        nonce='cd'*32
        with connector.channel('ab'*16,b'tags',port=0) as server:
            def serve(listener,seconds):
                if listener.wait_path:
                    self.assertEqual(listener.wait_path,'/v1/wait/tags')
                    listener.waiters.update([(origin,nonce)]*2)
                    return False
                self.assertEqual(listener.receiver,origin)
                return True
            with patch.object(connector,'channel',return_value=server), \
                 patch.object(connector,'serve_until',side_effect=serve), \
                 patch.object(connector.webbrowser,'open_new_tab',return_value=True) as launch:
                self.assertTrue(connector.offer(b'tags',True))
                url=launch.call_args.args[0]
                self.assertEqual(url.split('#')[0],origin+'/return.html')
                self.assertRegex(url.split('#')[1],'^'+nonce+r'\.[a-f0-9]{32}$')

    def test_single_result(self):
        pair='ab'*16
        key=bytes.fromhex(pair)
        challenge=hashlib.sha256(key).hexdigest()
        with connector.channel(pair,b'lesson',port=0) as server:
            server.timeout=2
            def request(origin,body,path='/v1/receive'):
                task=threading.Thread(target=server.handle_request)
                task.start()
                client=HTTPConnection(*server.server_address,timeout=3)
                try:
                    client.request('POST',path,body,{'Origin':origin,'Content-Type':'application/octet-stream'})
                    r=client.getresponse()
                    return r.status,r.read(),r.getheader('X-DexGuitar-Mac')
                finally:
                    client.close()
                    task.join(timeout=3)
            good='https://dexguitar-b75da6e13d.web.app'
            self.assertEqual(request('https://example.com',challenge),(403,b'',None))
            self.assertEqual(request(good,'0'*64),(403,b'',None))
            server.wait_path='/v1/wait/lesson'
            self.assertEqual(request(good,'c'*64,'/v1/wait/tags'),(403,b'',None))
            self.assertEqual(request(good,'?'*64,server.wait_path),(403,b'',None))
            self.assertEqual(request('https://example.com','c'*64,server.wait_path),(403,b'',None))
            self.assertEqual(request(good,'c'*64,server.wait_path),(204,b'',None))
            self.assertEqual(server.waiters,{(good,'c'*64)})
            server.receiver=good
            server.wait_path=None
            self.assertEqual(request('http://127.0.0.1:8767',challenge),(403,b'',None))
            self.assertFalse(server.delivered)
            self.assertEqual(request(good,challenge),(200,b'lesson',hmac.digest(key,b'lesson','sha256').hex()))
            self.assertTrue(server.delivered)
