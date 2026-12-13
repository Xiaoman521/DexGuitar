"""Exercise the local repair decisions without submitting media to an account."""
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/'core'),str(ROOT/'tools')]
import inspection
import astra
import service


class ReviewTests(unittest.TestCase):
    def test_dense_transcription_stays_in_one_model_request(self):
        # 68 open acoustic chords in 30 seconds. Every chord must remain intact.
        times=[round(.09+i*.43,3) for i in range(68)]
        attacks=[dict(time=t,duration=.34,stroke='down',technique='pick',slide_to=0,
                      uncertain=True,vibrato=False,grip=[dict(string=s,fret=0,finger=0) for s in range(1,7)])
                 for t in times]
        marks=[dict(time=t,x=.4,y=.5) for t in times]
        raw=dict(title='Open',bpm=140,attacks=attacks,keywords=[],markers=marks,input='audio_video',
                 coverage=[dict(start=0,end=30,visibility='both')])
        data=dict(observations=raw,choice='acoustic',duration=30,wave=[.3]*420,onsets=times)
        from lesson import browser_render
        def stub(piece,**options):
            return dict(browser_render(piece),review={})
        with patch.object(inspection,'audited_render',side_effect=stub) as render:
            batch=astra.reconstruct(data)
        self.assertEqual(len(batch['parts']),2)
        self.assertEqual(sum(batch['lengths']),30000)
        offset=0;seen=[]
        for call,ms in zip(render.call_args_list,batch['lengths']):
            notes=call.args[0]['notes']
            self.assertLessEqual(len(notes),360)
            self.assertEqual(len(notes),6*len(call.kwargs['markers']))
            self.assertEqual([m['time'] for m in call.kwargs['markers']],call.kwargs['onsets'])
            self.assertEqual(call.kwargs['observations']['coverage'][0]['end'],ms/1000)
            self.assertEqual(len(call.kwargs['wave']),420)
            seen.extend((round(n['time']+offset/1000,3),n['string']) for n in notes)
            offset+=ms
        self.assertEqual(seen,[(t,s) for t in times for s in range(1,7)])

    def test_many_individual_attacks_and_chord_tones_are_not_truncated(self):
        from lesson import browser_render
        for count in (181,194,197,360,361):
            notes=[dict(time=round(i*.08,3),duration=.07,string=1,fret=0) for i in range(count)]
            result=browser_render(dict(notes=notes))
            if count<=360:self.assertEqual(len(result['lesson']['events']),count)
            else:self.assertEqual(sum(len(p['result']['lesson']['events']) for p in result['parts']),count)

    def test_gaps_and_occlusion(self):
        rows=inspection.coverage([dict(start=.2,end=.6,visibility='pick'),
                                  dict(start=.6,end=.8,visibility='neither',estimated=['vibrato'])],1)
        self.assertEqual([r['visibility'] for r in rows],['unknown','pick','neither','unknown'])
        self.assertEqual(set(rows[1]['estimated']),{'finger','fret','string'})
        self.assertTrue({'finger','stroke','vibrato'}<=set(rows[2]['estimated']))
        self.assertEqual(rows[-1]['end'],1)
        with self.assertRaises(ValueError):inspection.coverage([dict(start=0,end=float('nan'))],1)

    def test_no_media_evidence_and_missing_notes(self):
        self.assertEqual(inspection.coverage([],2)[0]['visibility'],'unknown')
        with self.assertRaises(ValueError):
            astra.transcription(dict(observations=dict(title='Empty',bpm=85,attacks=[]),duration=3))
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/'a.pcm'
            f.write_bytes(bytes(4096))
            with self.assertRaisesRegex(ValueError,'audible'):astra.analyze(f)

    def test_relaxed_techniques_are_disclosed(self):
        a=dict(time=.2,duration=.4,grip=[dict(string=1,fret=0,finger=0)],stroke='down',
               technique='hammer',vibrato=True,slide_to=3,uncertain=False)
        score,r,tags=astra.transcription(dict(observations=dict(title='Demo',bpm=85,attacks=[a],
                                           keywords=[]),wave=[.01]*420,duration=1))
        self.assertEqual(score['notes'][0]['technique'],'pick')
        self.assertEqual(r['removed'],{(.2,'technique'),(.2,'slide'),(.2,'vibrato')})
        self.assertEqual(r['uncertain'],[.2])

    def test_grip_change_requires_a_gain_with_the_same_music(self):
        score=dict(notes=[dict(time=.2,string=s,fret=7,finger=k) for s,k in [(1,2),(2,1)]])
        def attempt(fretted=1,picked=2,finger=2,pitch=71):
            counts=dict(fretted=fretted,targets=2,releases=picked,strokes=2)
            events=[dict(onset=.2,finger=finger,string=1,midi=pitch,technique='pick'),
                    dict(onset=.2,finger=1,string=2,midi=66,technique='pick')]
            return dict(lesson=dict(duration=1,events=events,checks=counts),
                        review=inspection.diagnostic(dict(summary=counts,attacks={})))
        for alternative,accepted in [(attempt(2,2,1),True),(attempt(1,2,1),False),
                                     (attempt(2,1,1),False),(attempt(2,2,1,72),False)]:
            with patch.object(service,'render_studio',side_effect=[attempt(),alternative]) as run:
                result=inspection.audited_render(score)
                self.assertEqual(run.call_count,2)
                self.assertEqual(result['review']['changed'],[.2] if accepted else [])
        visible=dict(coverage=[dict(start=0,end=1,visibility='both',estimated=[])])
        with patch.object(service,'render_studio',return_value=attempt()) as run:
            inspection.audited_render(score,observations=visible)
            self.assertEqual(run.call_count,1)

    def test_weak_audio_is_a_question_not_a_pitch_rewrite(self):
        score=dict(notes=[dict(time=.20,string=1,fret=3,duration=.25)])
        planned=dict(lesson=dict(duration=1,bpm=80,events=[dict(onset=.20,midi=67,technique='pick')],
                                checks=dict(fretted=1,targets=1,strokes=1,releases=1)),
                     review=dict(before=1,missed=[],noPick=[]))
        with patch.object(service,'render_studio',return_value=planned):
            output=inspection.audited_render(score,peaks=[[.2,88,61]],onsets=[.7])
        self.assertEqual(output['review']['pitchCheck'],[.2])
        self.assertEqual(output['review']['offbeat'],[.2])
        self.assertEqual(output['lesson']['events'][0]['midi'],67)
        self.assertIn('00:00.20',inspection.markdown(output))
        self.assertIn('手部细节未核实',inspection.markdown(output))
        self.assertIn('可见性未确认',inspection.diagnostic_markdown(output))

    def test_brief_tips_preserve_material_limits_and_diagnostics(self):
        notes=[dict(onset=t,technique='pick',vibrato=t in (1.2,4)) for t in (0,1.2,2,2,4)]
        notes[0]['slide_to']=7
        checks=dict(fretted=3,targets=4,releases=5,strokes=5)
        result=dict(lesson=dict(events=notes,checks=checks,bpm=80,duration=5),
                    review=dict(input='audio_video',coverage=inspection.coverage([
                        dict(start=0,end=3,visibility='pick'),
                        dict(start=3,end=5,visibility='both',unresolved=['vibrato'])],5),
                        missed=[[2,1,3,7]],before=2,noPick=[],changed=[],offbeat=[],
                        uncertain=[i*.03 for i in range(150)],removed=[],pitchCheck=[]))
        short=inspection.markdown(result)
        self.assertEqual(short.count('- **'),3)
        self.assertIn('00:04.00',short)
        self.assertIn('推测',short)
        self.assertIn('未完整呈现',short)
        self.assertIn('3 弦 7 品',short)
        self.assertLess(len(short),210)
        self.assertNotIn('3/4',short)
        self.assertNotIn('150',short)
        full=inspection.diagnostic_markdown(result)
        self.assertIn('3/4',full)
        self.assertIn('150',full)
        english=inspection.markdown(result,'en')
        self.assertIn('Practice tips',english)
        self.assertIn('string 3, fret 7',english)
        self.assertIn('incomplete',english)


if __name__=='__main__':unittest.main()
