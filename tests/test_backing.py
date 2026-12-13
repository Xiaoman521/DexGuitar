"""No model downloads or account access in the default test suite."""
from http.client import HTTPConnection
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools import studio as host
from core import backing


class BackingTests(unittest.TestCase):
    def test_grid_preserves_lead_in_and_fractional_tempo(self):
        for bpm in (85, 113.7, 120, 134):
            with self.subTest(bpm=bpm):
                x = np.zeros((2, 18*backing.RATE), dtype=np.float32)
                for t in np.arange(.125, 17.9, 60/bpm):
                    start = round(t*backing.RATE)
                    x[0,start:start+400] = .6
                x[1] = -x[0]  # channel cancellation must not erase percussion
                grid = backing.beat_grid(x)
                self.assertAlmostEqual(grid['bpm'], bpm, delta=.08)
                self.assertAlmostEqual(grid['offsetMs'], 125, delta=8)

    def test_no_fabricated_tempo_or_stems(self):
        x = np.ones((2, backing.RATE*3), dtype=np.float32)*.3
        self.assertIsNone(backing.beat_grid(x))
        self.assertIsNone(backing.beat_grid(x[:, :1000]))
        stems = {name: np.zeros_like(x) for name in backing.STEMS}
        stems['guitar'] = x
        mix, meta = backing.mix_backing(x, stems)
        self.assertFalse(mix.any())
        self.assertEqual(meta, {'grid': None, 'warning': 'quiet'})
        with tempfile.TemporaryDirectory() as d:
            work = Path(d)
            (work/'audio.pcm').write_bytes(bytes(backing.RATE*4))
            self.assertEqual(backing.render(work), 2)
            self.assertFalse((work/'backing.wav').exists())

    def test_no_accumulated_drift_on_five_minute_track(self):
        x = np.zeros(300*backing.RATE, dtype=np.float32)
        beats = np.arange(.215, 299.9, 60/128)
        x[np.rint(beats*backing.RATE).astype(int)] = 1
        grid = backing.beat_grid(np.broadcast_to(x, (2,len(x))))
        last = grid['offsetMs']/1000 + (len(beats)-1)*60/grid['bpm']
        self.assertAlmostEqual(last, beats[-1], delta=.02)

    def test_sum_non_guitar_stems_in_stereo_and_limit_without_clipping(self):
        stems = {name: np.zeros((2,500)) for name in backing.STEMS}
        for i, name in enumerate(backing.STEMS):
            stems[name][i%2, i] = .25
        stems['guitar'] = np.ones((2,500))*.4
        mix, _ = backing.mix_backing(sum(stems.values()), stems)
        self.assertEqual(mix.shape, (2,500))
        np.testing.assert_allclose(mix, sum(stems.values())-stems['guitar'])
        stems['other'] *= 8
        stems['guitar'] *= 0
        mix, meta = backing.mix_backing(sum(stems.values()), stems)
        self.assertAlmostEqual(float(mix.max()), .98)
        self.assertEqual(meta['warning'], 'weak')
        stems['bass'][0,0] = np.nan
        with self.assertRaises(ValueError):
            backing.mix_backing(mix, stems)


class BackingAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = host.ThreadingHTTPServer(('127.0.0.1', 0), host.Studio)
        cls.http.host = '127.0.0.1:'+str(cls.http.server_port)
        cls.http.cfg = {'localEngine': True, 'backingEngine': True, 'videoEngine': False}
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.thread.join()
        cls.http.server_close()

    def post(self, **headers):
        conn = HTTPConnection(self.http.host, timeout=5)
        try:
            defaults = {'Origin': 'http://'+self.http.host, 'X-DexGuitar-Submit': 'backing',
                        'Authorization':'Bearer test', 'X-Media-Format':'wav'}
            conn.request('POST', '/api/backing', b'clip', defaults | headers)
            res = conn.getresponse()
            body = res.read()
            # The client may receive the final byte before the server exits
            # its temporary directory and releases the render slot.
            self.assertTrue(host.gate.acquire(timeout=3))
            host.gate.release()
            return res.status, res.headers, body
        finally:
            conn.close()

    @patch.object(host, 'verify', return_value=True)
    def test_loopback_auth_limits_and_format(self, verify):
        self.assertEqual(self.post(Origin='https://example.com')[0], 403)
        self.assertEqual(self.post(**{'X-DexGuitar-Submit':'astra-6.3'})[0], 403)
        self.assertEqual(self.post(Authorization='')[0], 401)
        self.assertEqual(self.post(**{'Content-Length':str(host.astra.MAX_BYTES+1)})[0], 413)
        verify.assert_not_called()
        self.assertEqual(self.post(**{'X-Media-Format':'../clip'})[0], 415)
        verify.return_value = False
        self.assertEqual(self.post()[0], 401)

    @patch.object(host, 'verify', return_value=True)
    def test_binary_response_failure_cleanup_and_retry(self, _):
        tmp = []
        audio = io.BytesIO()
        with wave.open(audio,'wb') as wav:
            wav.setparams((2,2,44100,0,'NONE',''))
            wav.writeframes(bytes(512))
        meta = {'grid':{'bpm':120, 'offsetMs':125}, 'warning':''}

        def worker(cmd, *, cwd, **options):
            tmp.append(cwd)
            if cmd[0] == host.INSPECT:
                self.assertEqual(Path(cmd[1]).read_bytes(), b'clip')
                self.assertEqual(cmd[-1], '--backing')
            else:
                (cwd/'beats.json').write_text(json.dumps(meta))
                (cwd/'backing.wav').write_bytes(audio.getvalue())
            return subprocess.CompletedProcess(cmd,0)

        with patch.object(host.subprocess,'run', side_effect=subprocess.TimeoutExpired(['private'],60)):
            status, _, body = self.post()
            self.assertEqual(status, 504)
            self.assertNotIn(b'private', body)
        with patch.object(host.subprocess,'run', side_effect=worker):
            status, headers, body = self.post()
            self.assertEqual(status, 200)
            self.assertEqual(headers['Content-Type'], 'audio/wav')
            self.assertEqual(headers['Cache-Control'], 'no-store')
            self.assertEqual(json.loads(headers['X-DexGuitar-Beats']), meta)
            self.assertEqual(body, audio.getvalue())
        self.assertEqual(len(tmp), 2)
        self.assertFalse(any(p.exists() for p in tmp))


if __name__ == '__main__':
    unittest.main()
