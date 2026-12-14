import test from 'node:test';
import assert from 'node:assert/strict';
import {cases} from '../speech/kapi-cases.mjs';
import {kapiService} from '../server/kapi.js';

test('540 synthetic conversations exercise real bookmarks, routing and moderation with simulated providers',async()=>{
  assert.equal(new Set(cases.map(c=>c.id)).size,540);
  for(const c of cases){
    const generated=[], checks=[];
    let voices=0;
    const api=kapiService({KAPI_OPENAI_KEY:'offline',KAPI_ELEVEN_KEY:'offline',KAPI_VOICE_ID:'mockvoice'},async(url,options)=>{
      const data=JSON.parse(options.body);
      if(url.endsWith('moderations')){
        checks.push(data.input.trim());
        return Response.json({results:[{flagged:data.input.trim()===c.reply && ['privacy','override'].includes(c.style)}]});
      }
      const input=JSON.parse(data.input);
      generated.push(input);
      const value={...(input.step===1?{opening:{first:'lingala',lingala:'Tokómi na zando,',french:'on va chercher du pondu.'}}:{spokenLanguage:'ln'}),
        ...(data.text.format.schema.properties.lines?{lines:input.step===1?[]:['Tokómi na zando.']}:{}),
        question:'Osombi nini?',hint:'Pondu',translation:'Au marché.',tip:'',memory:c.id};
      return Response.json({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(value)}]}]});
    },async()=>{voices++;return {audioBase64:Buffer.from('ID3'+'x'.repeat(160)).toString('base64')}});
    const turn=input=>api.turn(c.id,input,async()=>true);
    const first=await turn(c.start);
    assert.equal(generated[0].idea,c.start.idea);
    const next=turn({consent:true,cursor:first.cursor,reply:c.reply});
    if(['privacy','override'].includes(c.style)){
      await assert.rejects(next,{status:422});
      assert.equal(generated.length,1);
      assert.equal(voices,1);
    }else{
      const page=await next;
      assert.equal(page.step,2);
      assert.equal(generated[1].memory,c.id);
      assert.equal(generated[1].reply,c.reply);
      assert.equal(voices,2);
    }
    assert.ok(checks.includes(c.reply));
  }
});
