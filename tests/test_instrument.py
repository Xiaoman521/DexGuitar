"""Instrument routing and voicing with no network access or model quota."""
from pathlib import Path
from importlib.util import find_spec
import json
import io
import sys
import tempfile
import unittest
from unittest.mock import patch
from types import SimpleNamespace

ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'core'),str(ROOT/'tools')]
import astra
from lesson import portable_lesson
from planner import Invalid, plan


class Classification(unittest.TestCase):
    def test_local_section_does_not_fall_back_to_full_source(self):
        bounds=astra.lesson_interval('6940','36940')
        self.assertEqual(bounds,('6940','36940'))
        for a,b in [(None,None),('0',None),('0','30001'),('-1','5000'),('300','300'),
                    ('0','150'),('299000','301000'),('0.1','25000'),('NaN','1000')]:
            with self.assertRaises(ValueError):astra.lesson_interval(a,b)
        with tempfile.TemporaryDirectory() as folder,patch.object(astra.subprocess,'run') as run, \
             patch.object(astra,'infer') as infer:
            run.return_value.returncode=2
            with self.assertRaisesRegex(ValueError,'Cannot prepare'):
                astra.export_excerpt(io.BytesIO(b'video'),5,'mp4','inspect',Path(folder),bounds)
            self.assertEqual(run.call_args.args[0][-3:],['--excerpt',*bounds])
            infer.assert_not_called()

    def test_preview_uses_selected_interval_without_submission(self):
        bounds=astra.lesson_interval('0','20000')
        with patch.object(astra,'classifier_file',return_value='weights'), \
             patch.object(astra.subprocess,'run',return_value=SimpleNamespace(
                 returncode=0,stdout=json.dumps(dict(guitarScores=[[.92,0]]*4)))) as run:
            self.assertEqual(astra.identify_movie(io.BytesIO(b'video'),5,'mp4','inspect',bounds),'acoustic')
            run.assert_called_once()
            self.assertEqual(run.call_args.args[0][-4:],['--identify','weights',*bounds])

    def test_consistent_views_are_required(self):
        electric=[.03,.62]
        wood=[.78,.01]
        for pair,kind in [(wood,'acoustic'),(electric,'electric')]:
            self.assertEqual(astra.visual_instrument([pair,pair,[.002,.003]]),kind)
        for frames in [[],[wood],[[.02,.001]]*12,[wood,electric]*4,[wood,wood]+[[0,0]]*12,[[.42,.39]]*6]:
            self.assertEqual(astra.visual_instrument(frames),'unknown')

    def test_observation_and_override_priority(self):
        data={'observations':{'instrument':'electric','instrumentCue':'body'},'visual':'acoustic'}
        self.assertEqual(astra.select_instrument(data),('electric','estimated'))
        self.assertEqual(astra.select_instrument(dict(data,choice='acoustic')),('acoustic','manual'))
        data['observations']['instrumentCue']='audio'
        self.assertEqual(astra.select_instrument(data),('acoustic','visual'))
        data['visual']='unknown'
        self.assertEqual(astra.select_instrument(data),('electric','fallback'))
        data['observations']['input']='audio_video'
        self.assertEqual(astra.select_instrument(data),('electric','estimated'))
        with self.assertRaises(ValueError):astra.select_instrument(dict(data,choice='invalid'))

    def test_model_integrity_and_cache(self):
        with tempfile.TemporaryDirectory() as home, patch.object(astra.Path,'home',return_value=Path(home)), \
             patch.object(astra,'urlopen') as download:
            download.return_value.__enter__.return_value.read.return_value=b'corrupt'
            self.assertIsNone(astra.classifier_file())
            self.assertFalse(list(Path(home).rglob('*.mlmodel')))
            download.side_effect=TimeoutError()
            self.assertIsNone(astra.classifier_file())

    def test_preflight_then_single_transcription_request(self):
        with tempfile.TemporaryDirectory() as tmp:
            work=Path(tmp)
            def run(cmd,**opts):
                if cmd[0]=='inspect':
                    self.assertIn('--classify',cmd)
                    return SimpleNamespace(returncode=0,stdout=json.dumps(dict(
                        frames=[.1,.4,.8],duration=1,guitarScores=[[.95,.01]]*3)))
                self.assertEqual(cmd[0],'codex')
                self.assertIn('local multi-frame estimate is acoustic',opts['input'].decode())
                self.assertIn('instrument',json.loads((work/'schema.json').read_text())['required'])
                (work/'transcription.json').write_text(json.dumps({'attacks':[{}]}))
                return SimpleNamespace(returncode=0)
            with patch.object(astra,'binary',return_value='codex'), \
                 patch.object(astra,'classifier_file',return_value='weights'), \
                 patch.object(astra,'analyze',return_value=([],[])),patch.object(astra.subprocess,'run',side_effect=run) as calls:
                result=astra.infer('take.mov',work,'inspect')
            self.assertEqual(calls.call_count,2)
            self.assertEqual(astra.select_instrument(result),('acoustic','visual'))


class AcousticScore(unittest.TestCase):
    @unittest.skipUnless(find_spec('mujoco') and find_spec('scipy'), 'requires the local simulation engine')
    def test_video_with_trailing_silence(self):
        from service import render_studio
        result=render_studio(dict(instrument='electric',notes=[
            dict(time=.15,duration=.5,string=1,fret=0,stroke='down')]),duration=12.)
        self.assertEqual(result['lesson']['duration'],12.)
        self.assertTrue(result['replay'])

    def test_six_string_strum_and_bounded_sweep(self):
        notes=[dict(time=t,duration=.1,string=s,fret=f,stroke=direction)
               for t,direction in [(0,'down'),(.06,'up')]
               for s,f in enumerate([0,0,0,2,2,0],1)]
        result=portable_lesson(dict(instrument='acoustic',notes=notes))
        self.assertEqual(result['lesson']['instrument'],'acoustic')
        self.assertEqual(result['sound']['instrument'],'acoustic')
        self.assertTrue(result['sound']['fx']['off'])
        events=result['lesson']['events']
        self.assertEqual([n['string'] for n in events],[6,5,4,3,2,1,1,2,3,4,5,6])
        self.assertLess(events[5]['time'],events[6]['time'])
        with self.assertRaises(Invalid):plan(dict(notes=notes))
        with self.assertRaises(Invalid):plan(dict(instrument='acoustic',notes=[dict(time=0,duration=.3,midi=60)]*6))

    def test_strum_from_transcription(self):
        grip=[dict(string=s,fret=f,finger=0) for s,f in enumerate([0,0,0,2,2,0],1)]
        attack=dict(time=.1,duration=.6,stroke='down',technique='pick',grip=grip,
                    vibrato=False,slide_to=0,uncertain=False)
        rows=dict(title='Test',bpm=90,attacks=[attack],keywords=[],instrument='acoustic',instrumentCue='body')
        score,_,_=astra.transcription(dict(observations=rows,duration=1,wave=[]))
        self.assertEqual((score['tone'],score['instrument'],len(score['notes'])),('dry','acoustic',6))

    def test_positions_and_old_scores(self):
        note=dict(time=.1,duration=.4,string=2,fret=5,finger=1)
        for kind in ['electric','acoustic']:
            events=plan(dict(instrument=kind,notes=[note]))['events']
            self.assertEqual((events[0]['string'],events[0]['fret']),(2,5))
        with self.assertRaises(Invalid):plan(dict(instrument='auto',notes=[note]))
        old=portable_lesson(dict(notes=[note]))
        self.assertNotIn('instrument',old['lesson'])
        self.assertEqual(old['lesson']['tone'],'glass')
