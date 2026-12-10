import test from 'node:test';
import assert from 'node:assert/strict';
import { kapiService } from '../server/kapi.js';
const config = {KAPI_OPENAI_KEY:'text-only',KAPI_ELEVEN_KEY:'voice-only',KAPI_VOICE_ID:'example-voice'};
const start = {consent:true, mode:'story',ui:'fr',level:'starter',topic:'kinshasa',idea:'zando'};
const audio = Buffer.concat([Buffer.from('ID3'),Buffer.alloc(160)]).toString('base64');
function rig({flag=0, invalid=false, malformed=false, unauthorized=false}={}) {
  const prompts=[], voiced=[], checks=[];
  async function fetcher(url,options) {
    const data=JSON.parse(options.body);
    if(String(url).includes('api.elevenlabs.io')){
      assert.match(String(url),/example-voice\/with-timestamps/);
      assert.equal(data.model_id,'eleven_v4');
      assert.equal(data.language_code,'ln');
      assert.equal(new Headers(options.headers).get('xi-api-key'),config.KAPI_ELEVEN_KEY);
      voiced.push(data.text);
      const characters=[...data.text];
      return Response.json({audio_base64:invalid?'broken':audio,alignment:{characters,
        character_start_times_seconds:characters.map((_,i)=>i/10),character_end_times_seconds:characters.map((_,i)=>(i+1)/10)}});
    }
    assert.equal(options.headers.Authorization,'Bearer text-only');
    if (url.endsWith('moderations')) {
      checks.push(data.input);
      return Response.json({results:[{flagged:checks.length===flag}]});
    }
    assert.equal(data.store,false);
    assert.equal(data.text.format.strict,true);
    const input=JSON.parse(data.input);
    prompts.push({input,rules:data.instructions});
    if (unauthorized) return new Response('sensitive provider response',{status:401});
    const value={lines:input.reply?.includes('mbongo')?['Mbongo ezali wapi?']:['Tokómi na zando.','Osombi nini?'],
      translation:'Au marché.',hint:'Pondu',tip:'',word:'zando',meaning:'marché',memory:'At the market'};
    return Response.json({status:'completed',output:[{type:'message',role:'assistant',content:[
      {type:'output_text',text:malformed?'{}':JSON.stringify(value)}]}]});
  }
  const service=kapiService(config,fetcher);
  return {prompts,voiced,checks,turn:(obj,user='a',allow=async()=>true)=>service.turn(user,obj,allow)};
}

test('interactive turn carries learner choice and prior scene into generation, isolated from voice API',async()=>{
  const r=rig(), first=await r.turn(start);
  assert.deepEqual(first.starts,[0,[...'Tokómi na zando. '].length/10]);
  assert.equal(first.audio,audio);
  const reply='Nabosani mbongo na ndako';
  const next=await r.turn({consent:true,cursor:first.cursor,reply,previous:'override',topic:'bad'});
  assert.equal(r.prompts[1].input.reply,reply);
  assert.equal(r.prompts[1].input.memory,'At the market');
  assert.equal(r.prompts[1].input.previous,first.lines.join(' '));
  assert.equal(r.prompts[1].input.topic,'kinshasa');
  assert.match(r.prompts[0].rules,/French/);
  assert.deepEqual(r.voiced,[first.lines.join(' '),'Mbongo ezali wapi?']);
  assert.equal(next.step,2);
  assert.equal(r.checks.length,4);
  assert.ok(!JSON.stringify(next).includes(reply));
});
test('listen-only stories and free conversations finish at their bounds',async()=>{
  for(const [mode,total] of [['listen',5],['chat',7],['story',5]]){
    const r=rig();
    let page=await r.turn({...start,mode});
    for(let i=1;i<total;i++){
      assert.equal(page.step,i);
      if(mode==='listen')assert.equal(page.hint,'');
      page=await r.turn({consent:true,cursor:page.cursor,reply:mode==='listen'?'':'pondu'});
    }
    assert.equal(page.cursor,null);assert.equal(page.hint,'');
    assert.match(r.prompts.at(-1).rules,/Finish naturally/);
    assert.equal(r.voiced.length,total);
  }
});
test('no access on missing configuration, invalid input, cross-user, tampered or expired bookmark or rate limit',async()=>{
  assert.equal(kapiService({}).available,false);
  const r=rig();
  for (const change of [{consent:false},{topic:'other'},{idea:'x'.repeat(101)},{mode:'constructor'},{ui:null},{reply:'spoof'}])
    await assert.rejects(r.turn({...start,...change}),{status:400});
  await assert.rejects(r.turn(start,'a',async()=>false),{status:429});
  assert.equal(r.checks.length,0);
  const {cursor}=await r.turn(start);
  await assert.rejects(r.turn({cursor,reply:'ok',consent:true},'b'),{status:410});
  await assert.rejects(r.turn({cursor:'01'+cursor,reply:'ok',consent:true}),{status:410});
  await assert.rejects(r.turn({cursor,reply:'   ',consent:true}),{status:400});
  const now=Date.now;
  try {Date.now=()=>now()+8*86400000; await assert.rejects(r.turn({cursor,reply:'ok',consent:true}),{status:410});} finally {Date.now=now;}
  assert.equal(r.voiced.length,1);
});
test('unsafe material and invalid or refused output never reach narration',async()=>{
  for (const options of [{flag:1},{flag:2},{malformed:true},{unauthorized:true}]){
    const r=rig(options);
    await assert.rejects(r.turn(start),{status:options.flag?422:503});
    assert.equal(r.voiced.length,0);
  }
  await assert.rejects(rig({invalid:true}).turn(start),{status:503});
});
test('overlapping generation is rejected and releases the account lock on failure',async()=>{
  const r=rig();let finish;
  const waiting=r.turn(start,'a',()=>new Promise(resolve=>finish=resolve));
  await assert.rejects(r.turn(start),{status:409});finish(false);
  await assert.rejects(waiting,{status:429});
  assert.equal((await r.turn(start)).step,1);
});
