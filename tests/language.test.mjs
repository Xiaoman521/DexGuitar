import {test} from 'node:test';
import assert from 'node:assert/strict';

test('the chosen language applies to authentication, error states and the player',async()=>{
  // Only the stored language is needed for testing the translation function.
  for(const lang of ['en','zh']){
    const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
    try{
      Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>lang}});
      const {t}=await import('../studio/i18n.js?locale='+lang);
      for(const source of ['Continue with Google','Continue with GitHub','Create account','Sign in','Download','Mac · Coming soon',
        'From performance to practice','Learning guitar,','redefined.',
        'Start with a performance video you love.','Slow it down and follow both hands with synced TAB.',
        'Select GPT-6.3-Astra in Codex. We recommend a reasoning effort of xhigh or higher.',
        'In Codex, select GPT-6.3-Astra and attach your video. We recommend a reasoning effort of xhigh or higher.',
        'Check your email and password.','Include original video and sound','Replace video',
        'Only the lesson will be shared. No video, original audio or cover.',
        'The video is unavailable here. Select it again or uncheck the box to share just the lesson.',
        'Submitting uploads a compressed clip of up to 30 seconds and its cover for review. After approval, members can watch and save them.',
        'Review submissions','Submit for review','Pending review · Hidden from the community.',
        'Approve and publish','Withdraw submission','Return for changes',
        'Library · The cloud service is offline. Please retry.','Save failed. Your session expired. Sign in again. Export your lesson before leaving.',
        'Edit note 3','12 notes','MuJoCo · 4/5 fretted contacts · 3/4 pick releases','Saved to cloud']){
        assert.equal(/[\u4e00-\u9fff]/.test(t(source)),lang==='zh',source);
      }
    }finally{
      if(previous)Object.defineProperty(globalThis,'localStorage',previous);
      else delete globalThis.localStorage;
    }
  }
});
