"""Video evidence routing, attack planning and actual Shadow hand contacts."""
import base64
from importlib.util import find_spec
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
import zlib

ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'core'),str(ROOT/'skills/dexguitar/scripts'),str(ROOT/'tools')]
import astra
from inspection import resolve_hand
from lesson import portable_lesson, browser_render
from planner import Invalid,plan


def note(t,s,**kwargs):
    return dict(time=t,duration=.32,string=s,fret=0,**kwargs)


def window(start,end,cue,visibility='both'):
    return dict(start=start,end=end,visibility=visibility,handCue=cue)


class RightHand(unittest.TestCase):
    def test_video_schema_and_transcription(self):
        schema=astra.schema['properties']
        self.assertIn('handCue',schema['coverage']['items']['required'])
        attack=schema['attacks']['items']
        self.assertIn('motion',attack['required'])
        self.assertIn('pluck',attack['properties']['grip']['items']['required'])
        def onset(t,strings,motion='single'):
            grip=[dict(string=s,fret=0,finger=0,pluck=p) for s,p in strings]
            return dict(time=t,duration=.32,grip=grip,technique='pick',motion=motion,
                        stroke='down',vibrato=False,slide_to=0,uncertain=False)
        raw=dict(input='frames_features',title='Switch',bpm=84,keywords=[],
                 coverage=[window(0,1,'free_fingers'),window(1,2,'pick_edge'),
                           window(2,3,'pick_and_fingers'),window(3,4,'thumb_pick')],
                 attacks=[onset(.1,[(5,'unknown')]),onset(.32,[(3,'m')]),onset(1.2,[(1,'pick')]),
                          onset(2.1,[(6,'pick'),(2,'m'),(1,'a')],'pinch'),
                          onset(3.3,[(5,'pick'),(3,'i')],'pinch')])
        for instrument in ('acoustic','electric'):
            score,r,_=astra.transcription(dict(choice=instrument,observations=raw,duration=4,wave=[]))
            result=portable_lesson(score)
            events=result['lesson']['events']
            self.assertEqual([e['rightHand'] for e in events],['fingerstyle']*2+['pick']+['hybrid']*5)
            self.assertEqual([e['pluck'] for e in events],['p','m','pick','pick','m','a','pick','i'])
            self.assertEqual([e['pick'] for e in result['sound']['events']],[False,False,True,True,False,False,True,False])
            self.assertEqual([e['time'] for e in events[3:6]],[2.1]*3)
            self.assertTrue(events[-1]['thumbPick'])
            self.assertIn('pluck',r['observations']['coverage'][0]['estimated'])

    def test_occlusion_never_counts_as_a_sighting(self):
        src=dict(input='audio_video',coverage=[window(0,1,'free_fingers'),
            window(1,2,'pick_edge','fret'),window(2,3,'free_fingers')])
        score=dict(notes=[note(1.45,2),note(4.5,3)])
        body,obs=resolve_hand(score,src,5)
        self.assertEqual(body['notes'][0]['rightHand'],'fingerstyle')
        self.assertNotIn('rightHand',score['notes'][0])
        for k in (1,3):
            self.assertEqual(obs['coverage'][k]['handCue'],'unclear')
            self.assertIn('rightHand',obs['coverage'][k]['unresolved'])
        self.assertNotIn('pluck',plan(score)['events'][0])

    def test_patterns_and_sustains(self):
        notes=[note(i*.12,s,rightHand='fingerstyle') for i,s in enumerate([6,3,2,1,2,3,5,3,3,3])]
        notes.extend(note(1.4,s,motion='roll',stroke='up',rightHand='fingerstyle') for s in [6,3,2,1])
        notes.extend(note(2,s,motion='strum',pluck='p',stroke='up') for s in range(1,7))
        notes.extend(note(2.2,s,motion='strum',pluck='i',technique='mute') for s in [1,2,3,4])
        events=plan(dict(notes=notes))['events']
        self.assertEqual(''.join(e['pluck'] for e in events[:10]),'pimamipimi')
        self.assertGreater(events[0]['end'],events[2]['time'])
        self.assertEqual([e['string'] for e in events[10:14]],[1,2,3,6])
        self.assertEqual([e['rakeOffset'] for e in events[10:14]],[0,.026,.052,.078])
        self.assertEqual([e['string'] for e in events[14:20]],list(range(1,7)))
        self.assertTrue(all(e['muted'] and e['pluck']=='i' for e in events[20:]))
        self.assertEqual([e['string'] for e in events[20:]],[4,3,2,1])

    def test_measured_sweep_duration_is_bounded_by_the_next_attack(self):
        notes=[note(.1,s,motion='strum',rightHand='fingerstyle',spread=.12) for s in [6,5,4,3,2,1]]
        self.assertAlmostEqual(plan(dict(notes=notes))['events'][5]['rakeOffset'],.12)
        events=plan(dict(notes=notes+[note(.16,3,pluck='p')]))['events']
        self.assertAlmostEqual(events[5]['rakeOffset'],.05)

    def test_keep_tremolo_and_legato_separate(self):
        notes=[note(t/10,s,pluck=p) for t,(s,p) in enumerate(zip([6,1,1,1],'pami'))]
        notes.append(dict(note(.4,1),fret=2,technique='hammer'))
        result=portable_lesson(dict(notes=notes))
        self.assertEqual([e.get('pluck') for e in result['sound']['events']],['p','a','m','i',None])
        self.assertEqual(result['sound']['events'][-1]['stroke'],0)

    def test_invalid_actions(self):
        for bad in [dict(pluck='x'),dict(thumbPick=1),dict(motion='pinch'),
                    dict(rightHand='hybrid',pluck='i'),dict(rightHand='fingerstyle',pluck='pick')]:
            with self.subTest(bad=bad),self.assertRaises(Invalid):
                plan(dict(notes=[note(.1,1,**bad)]))
        with self.assertRaises(Invalid):
            plan(dict(notes=[note(.1,s,motion='pinch',pluck='i') for s in [2,1]]))

    def test_dense_chords(self):
        notes=[note(round(j*.18,3),s,motion='pinch',rightHand='fingerstyle')
               for j in range(95) for s in (5,3,2,1)]
        parts=browser_render(dict(notes=notes))['parts']
        self.assertEqual(sum(len(p['result']['lesson']['events']) for p in parts),380)
        for part in parts:
            self.assertEqual([e['pluck'] for e in part['result']['lesson']['events'][:4]],list('pima'))

    @unittest.skipUnless(find_spec('mujoco') and find_spec('scipy'),'requires MuJoCo')
    def test_skill_to_simulated_contacts_and_moving_joints(self):
        from studio import make_packet
        import numpy as np
        notes=[note(.1+i*.15,s) for i,s in enumerate([6,3,2,1])]
        notes.extend(note(.83,s,motion='roll') for s in [5,3,2,1])
        notes.extend(note(1.25,s,motion='strum',pluck='i') for s in range(1,7))
        notes.extend(note(1.65,s,motion='pinch',pluck=p) for s,p in [(6,'pick'),(3,'m'),(2,'a')])
        notes.extend(note(2.1,s,motion='pinch',pluck=p) for s,p in [(5,'pick'),(3,'i')])
        raw=dict(notes=notes,inspection=dict(input='audio_video',duration=2.5,coverage=[
            window(0,1.5,'free_fingers'),window(1.5,2,'pick_and_fingers'),window(2,2.5,'thumb_pick')]))
        with TemporaryDirectory() as folder:
            path=Path(folder)/'notes.json'
            path.write_text(json.dumps(raw))
            r=make_packet(path)['result']
        self.assertEqual(r['lesson']['checks']['releases'],len(notes))
        self.assertTrue(all(e['deflection']>0 for e in r['sound']['events']))
        delta=np.frombuffer(zlib.decompress(base64.b64decode(r['replay'])),dtype='<i2').reshape(74,-1)
        joints=delta.cumsum(axis=1)/5000
        for i in [26,30,34,43]:
            self.assertGreater(np.ptp(joints[i:i+4,:95],axis=1).max(),.1)


if __name__=='__main__':unittest.main()
