import base64
import io
import json
import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
import wave

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"skills/dexguitar/scripts"))
import dexguitar as dg


class Client(unittest.TestCase):
    def test_allowlisted_demo(self):
        demo=json.loads(dg.score_bytes(dg.ASSETS/"demo.json"))
        self.assertEqual(len(demo["notes"]),12)
        self.assertEqual(set(demo),{"title","bpm","tone","notes"})

    def test_no_media(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/"score.json"
            for body in [{"notes":[{"video":"movie.mov"}]},{"notes":[{"duration":"file:///audio.wav"}]},
                         {"notes":[{}],"user":"secret"}]:
                p.write_text(json.dumps(body))
                with self.assertRaises(ValueError):dg.score_bytes(p)

    def test_endpoint(self):
        with patch("subprocess.run") as sub:
            for url in ["http://localhost.evil:8080","https://example.com","https://x.run.app@example.org",
                        "https://example.run.app/foo","http://example.run.app","https://example.run.app.fake.com"]:
                with self.assertRaises(ValueError):dg.request(url)
            sub.assert_not_called()
        self.assertIsNone(dg.NoRedirect().redirect_request(None,None,None,None,None,None))

    def test_html_isolation(self):
        stream=io.BytesIO()
        with wave.open(stream,"wb") as w:
            w.setparams((2,2,32000,0,"NONE","NONE"));w.writeframes(b"\x00"*4)
        result={"audio_wav":base64.b64encode(stream.getvalue()).decode(),
                "lesson":{"events":[{}],"title":"</script><script>alert(99)</script>","duration":1.,"bpm":85,
                          "checks":{"fretted":1,"targets":1,"releases":1,"strokes":1}}}
        with tempfile.TemporaryDirectory() as tmp:
            file=Path(tmp)/"practice.html"
            dg.package(result,file)
            html=file.read_text()
            for v in ("alert(99)","__DG_","/*__THREE__*/","shadow.bin","hands.bin","print-identity-token"):
                self.assertFalse(v in html,v)
            self.assertIn("connect-src 'none'",html)


if __name__=="__main__":unittest.main()
