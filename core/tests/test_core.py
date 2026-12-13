import base64
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave

from ops.cloud import stage
from planner import Invalid, plan
from service import app

SINGLE = {"time":.1,"duration":.38,"midi":67}


def call(body=None, method="POST", url="/v1/lessons", **extra):
    raw = body if isinstance(body,bytes) else json.dumps(body).encode()
    env = {"PATH_INFO":url,"REQUEST_METHOD":method,"wsgi.input":io.BytesIO(raw),
           "CONTENT_LENGTH":str(len(raw)),"CONTENT_TYPE":"application/json",**extra}
    result = []
    output = b"".join(app(env,lambda s,h:result.extend([int(s[:3]),dict(h)])))
    return *result,json.loads(output)


class Core(unittest.TestCase):
    def test_preserve_observations(self):
        notes = [dict(SINGLE,string=2,fret=8,finger=3),dict(SINGLE,time=.6)]
        score=plan({"notes":notes})
        for e in score["events"]:
            self.assertEqual([64,59,55,50,45,40][e["string"]-1]+e["fret"],67)
        self.assertEqual(score["events"][0]["finger"],3)

    def test_chord_partial_and_mute(self):
        chord=[dict(time=.1,duration=.34,string=s,fret=8,finger=1) for s in [1,3,2]]
        events=plan({"notes":chord+[dict(time=.6,duration=.08,string=4,fret=8,technique="mute")]})
        self.assertEqual([e["string"] for e in events["events"]],[3,2,1,4])
        self.assertTrue(events["events"][-1]["muted"])
        self.assertEqual(events["poses"][0]["anchors"][0],[8,3,0,2])

    def test_multi_slide(self):
        n=dict(string=1,fret=7,time=.1,duration=.3,finger=2)
        row=plan({"notes":[n,dict(n,fret=9,time=.4,technique="slide"),
                          dict(n,fret=12,time=.7,technique="slide")]})
        self.assertEqual([e["stroke"] for e in row["events"]],[-1,0,0])
        self.assertEqual(row["events"][2]["slide"][0][1],9)

    def test_invalid_hints(self):
        for bad in [[],[dict(SINGLE,string=1,fret=11)],[dict(SINGLE,finger=True)],
                    [dict(SINGLE,technique="hammer")],[dict(SINGLE,fret=-1)],
                    [dict(SINGLE,duration=9)],[dict(SINGLE,time=30)],[SINGLE]*5,
                    [dict(SINGLE,slide_to=10)],[dict(SINGLE,stroke="foo")]]:
            with self.subTest(bad=bad),self.assertRaises(Invalid):plan({"notes":bad})

    def test_http_limits(self):
        self.assertTrue(call(None,"GET","/healthz")[2]["ok"])
        self.assertEqual(call(b"{'")[0],400)
        self.assertEqual(call({},HTTP_ORIGIN="http://local.test")[0],403)
        self.assertEqual(call({},"GET","/engine/model.py")[0],404)
        self.assertEqual(call({},CONTENT_LENGTH="65537")[0],413)
        self.assertEqual(call({},CONTENT_TYPE="audio/wav")[0],415)
        self.assertEqual(call({"notes":[SINGLE],"file":"private.mov"})[0],422)
        self.assertEqual(call({"notes":[dict(SINGLE,midi=float("nan"))]})[0],422)

    def test_sanitized_errors(self):
        with patch("service.simulate",side_effect=RuntimeError("sensitive path")):
            status,headers,body=call({"notes":[SINGLE]})
            self.assertEqual(status,500)
            self.assertNotIn("sensitive",str(body))

    def test_build_context(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest=Path(tmp)
            stage(dest)
            paths={str(f.relative_to(dest)) for f in dest.rglob("*") if f.is_file()}
            self.assertTrue({"Dockerfile","engine/model.py","engine/shadow_hand/LICENSE"}<=paths)
            self.assertFalse(any(".state" in f or ".git" in f or "out/" in f or f.endswith((".json",".mp4",".bin")) for f in paths))

    def test_real_worker(self):
        status,headers,r=call({"notes":[SINGLE]})
        self.assertEqual(status,200)
        self.assertEqual(headers["Cache-Control"],"no-store")
        self.assertEqual(set(r),{"version","lesson","audio_wav"})
        self.assertEqual(set(r["lesson"]),{"duration","title","tone","bpm","events","checks"})
        self.assertEqual(r["lesson"]["checks"]["releases"],1)
        self.assertFalse({"poses","anchors","control","mesh","forces"} & set(r["lesson"]["events"][0]))
        with wave.open(io.BytesIO(base64.b64decode(r["audio_wav"]))) as stream:
            self.assertEqual((stream.getframerate(),stream.getnchannels(),stream.getsampwidth()),(32000,2,2))
            self.assertTrue(any(stream.readframes(stream.getnframes())))


if __name__=="__main__":unittest.main()
