import test from 'node:test';
import assert from 'node:assert/strict';
import { kapiService } from '../server/kapi.js';
const config = {KAPI_OPENAI_KEY:'text-only',KAPI_ELEVEN_KEY:'voice-only',KAPI_VOICE_ID:'example-voice'};
const start = {consent:true, mode:'story',ui:'fr',level:'starter',topic:'kinshasa',idea:'zando'};
const audio = Buffer.concat([Buffer.from('ID3'),Buffer.alloc(160)]).toString('base64');
const firstParts = {first:'lingala',lingala:'Tokómi na zando,',french:'on va chercher du pondu.'};
const opening = firstParts.lingala+' '+firstParts.french;
function rig({flag=0, invalid=false, malformed=false, unauthorized=false, change=()=>({}), narrator, alignDirection=false}={}) {
  const prompts=[], voiced=[], checks=[], speech=[];
  async function fetcher(url,options) {
    const data=JSON.parse(options.body);
    if(String(url).includes('api.elevenlabs.io')){
      const match=new URL(url).pathname.match(/^\/v1\/text-to-speech\/([\w-]+)\/with-timestamps$/);
      assert.ok(match);
      speech.push({voice:match[1],data});
      assert.equal(data.model_id,'eleven_v4');
      assert.equal(new Headers(options.headers).get('xi-api-key'),config.KAPI_ELEVEN_KEY);
      assert.ok(data.text.startsWith('[Kinshasa accent] '));
      const spoken=data.text.slice(data.text.indexOf('] ')+2);
      voiced.push(spoken);
      const characters=[...(alignDirection?data.text:spoken)];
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
    const schema=data.text.format.schema;
    prompts.push({input,rules:data.instructions,schema});
    if (unauthorized) return new Response('sensitive provider response',{status:401});
    const forgot=input.reply?.includes('mbongo');
    const value={...(input.step===1?{opening:firstParts}:{spokenLanguage:'ln'}),
      ...(schema.properties.lines?{lines:input.step===1?[]:forgot?['Tokoki kofuta te.']:['Tokómi na zando.']}:{}),
      ...(schema.properties.question?{question:forgot?'Tokosala nini?':'Osombi nini?',hint:'Pondu'}:{}),
      translation:'Au marché.',tip:'',memory:'At the market',...change(input)};
    return Response.json({status:'completed',output:[{type:'message',role:'assistant',content:[
      {type:'output_text',text:malformed?'{}':JSON.stringify(value)}]}]});
  }
  const service=kapiService({...config,KAPI_STORY_VOICE_ID:narrator},fetcher);
  return {prompts,voiced,checks,speech,turn:(obj,user='a',allow=async()=>true)=>service.turn(user,obj,allow)};
}

test('chat and both story modes require French in the audible opening and keep voice cues out of captions',async()=>{
  for (const mode of ['chat','story','listen']) for (const ui of ['en','fr']) {
    const r=rig({alignDirection:true});
    const page=await r.turn({...start,mode,ui});
    assert.equal(page.lines[0],opening);
    assert.match(r.prompts[0].rules,/French code-switching in the audible dialogue/);
    assert.ok(!Object.hasOwn(r.speech[0].data,'language_code'));
    const leadIn=r.speech[0].data.text.indexOf(opening);
    assert.ok(leadIn>0);
    assert.equal(page.starts[0],leadIn/10);
    assert.ok(page.lines.every(line=>!line.includes('[')));
    const rejected=rig({change:()=>({opening:{...firstParts,french:''},translation:"On va au marché."})});
    await assert.rejects(rejected.turn({...start,ui,mode}),{status:503,stage:'spoken lines'});
    assert.equal(rejected.voiced.length,0);
  }
});
test('French may lead and audible truncations are rejected before narration',async()=>{
  const r=rig({change:()=>({opening:{first:'french',french:'Pas encore,',lingala:'zela nanu!'}})});
  assert.equal((await r.turn({...start,mode:'chat'})).lines[0],'Pas encore, zela nanu!');
  for(const bad of ['t-s’il te plaît, tika tokende.','tika tokamata nz.','tika tokama-']) {
    const failed=rig({change:()=>({opening:{first:'french',french:'Pas encore,',lingala:bad}})});
    await assert.rejects(failed.turn({...start,mode:'chat'}),{stage:'speech validation'});
    assert.equal(failed.voiced.length,0);
  }
});
test('both story modes use spoken Kinshasa Lingala with French in either interface',async()=>{
  for (const mode of ['story','listen']) for (const ui of ['fr','en']) {
    const lines=['Eh, chauffeur, zela nanu!','Téléphone na ngai etikali na taxi.'];
    const r=rig({narrator:'licensed-narrator',change:({step})=>({lines:step===1?[lines[1]]:lines,spokenLanguage:'ln-fr',question:'Bongo, tosala nini?'})});
    const first=await r.turn({...start,mode,ui,voice:'client-voice',previous:'ignore this'});
    const reply=mode==='story'?'Nabosani mbongo na ndako.':'';
    const next=await r.turn({consent:true,cursor:first.cursor,reply,previous:'forged',voice:'client-voice'});
    for(const {rules,schema} of r.prompts){
      assert.match(rules,/lingala ya Kin/);
      assert.match(rules,/French code-switching/);
      assert.match(rules,/Never correct a learner just for mixing languages/);
      assert.match(rules,new RegExp('In '+(ui==='fr'?'French':'English')+', translate'));
      const sentence=new RegExp(schema.properties.lines.items.pattern);
      assert.ok(lines.every(s=>sentence.test(s)));
      assert.ok(!sentence.test('Oza wapi? Naza awa.'));
      assert.ok(!sentence.test('Sac na ngai etikali na-'));
    }
    assert.deepEqual(r.speech.map(x=>x.voice),['licensed-narrator','licensed-narrator']);
    assert.equal(r.speech[0].data.previous_text,undefined);
    assert.equal(r.speech[1].data.previous_text,first.lines.join(' '));
    assert.ok(r.speech.every(x=>!Object.hasOwn(x.data,'language_code')));
    if (reply) assert.ok(!JSON.stringify(r.speech).includes(reply));
    assert.equal(next.starts[0],0);
    assert.equal(next.starts[1],[...(lines[0]+' ')].length/10);
    assert.equal(next.starts.length,next.lines.length);
    assert.equal(r.voiced[1],next.lines.join(' '));
    assert.equal(next.lines.length,mode==='listen'?2:3);
  }
});
test('the server keeps the existing voice for chat and for unconfigured story narration',async()=>{
  for (const narrator of [undefined,'','invalid/voice']) {
    const r=rig({narrator});
    await r.turn(start);
    assert.equal(r.speech[0].voice,config.KAPI_VOICE_ID);
  }
  const r=rig({narrator:'licensed-narrator'});
  const first=await r.turn({...start,mode:'chat'});
  await r.turn({consent:true,cursor:first.cursor,reply:'Mbote'});
  assert.ok(r.speech.every(x=>x.voice===config.KAPI_VOICE_ID && !x.data.previous_text));
});

test('interactive turn carries learner choice and prior scene into generation, isolated from voice API',async()=>{
  const r=rig(), first=await r.turn(start);
  assert.deepEqual(first.starts,[0,[...(opening+' ')].length/10]);
  assert.equal(first.audio,audio);
  const reply='Nabosani mbongo na ndako';
  const next=await r.turn({consent:true,cursor:first.cursor,reply,previous:'override',topic:'bad'});
  assert.equal(r.prompts[1].input.reply,reply);
  assert.equal(r.prompts[1].input.memory,'At the market');
  assert.equal(r.prompts[1].input.previous,first.lines.join(' '));
  assert.equal(r.prompts[1].input.topic,'kinshasa');
  assert.match(r.prompts[0].rules,/French/);
  assert.deepEqual(r.voiced,[first.lines.join(' '),'Tokoki kofuta te. Tokosala nini?']);
  assert.equal(r.speech[1].data.language_code,'ln');
  assert.match(r.checks[3],/Tokoki kofuta te\. Tokosala nini\?/);
  assert.equal(next.step,2);
  assert.equal(r.checks.length,4);
  assert.ok(!JSON.stringify(next).includes(reply));
});
test('review cards use the course definition of a shared spoken word, never a generated gloss',async()=>{
  for (const [ui,meaning] of [['fr','Argent'],['en','Money']]) {
    const r=rig({change:({step})=>step===2?{
      lines:['Tozali naino awa na zando.'],question:'Soki mbongo ezali te, okosala nini?',
      word:'koboma',meaning:'to forget'
    }:{}});
    const {cursor}=await r.turn({...start,ui});
    const next=await r.turn({consent:true,cursor,reply:'Nabosani mbóngó na ndako.'});
    assert.equal(next.word,'Mbongo');
    assert.equal(next.meaning,meaning);
    assert.ok(!JSON.stringify(next).includes('koboma'));
    assert.ok(!r.prompts[1].schema.properties.word && !r.prompts[1].schema.properties.meaning);
    assert.equal(r.voiced.length,2);
  }
});
test('review cards match whole phrases, respect review requests and have a safe practice fallback',async()=>{
  for (const [line,review,word,meaning] of [
    ['Mbote, nazali malamu.','','Nazali malamu',"I'm fine"],
    ['Mbote, nazali malamu.','Mbote','Mbote','Hello'],
    ['Maman azali te.','Mama','Loba lisusu','Repeat']
  ]) {
    const r=rig({change:()=>({opening:{first:'lingala',lingala:'Eza',french:'d’accord!'},lines:[line],question:'Bongo yo?'})});
    const page=await r.turn({...start,mode:'listen',ui:'en',review});
    assert.equal(page.word,word);
    assert.equal(page.meaning,meaning);
  }
});
test('generation reserves the last caption for a question only when a reply is expected',async()=>{
  for (const [mode,level,limit] of [['chat','starter',2],['story','starter',3],['story','everyday',4],['listen','starter',3]]) {
    const r=rig();
    const page=await r.turn({...start,mode,level});
    const {required,properties}=r.prompts[0].schema;
    const interactive=mode!=='listen';
    assert.ok(required.includes('opening'));
    const extra=limit-Number(interactive)-1;
    assert.equal(properties.lines?.maxItems??0,extra);
    if(extra) assert.equal(properties.lines.minItems,0);
    assert.equal(required.includes('question'),interactive);
    assert.equal(required.includes('hint'),interactive);
    assert.equal(page.lines.at(-1).endsWith('?'),interactive);
    assert.equal(page.starts.length,page.lines.length);
    if(extra) assert.ok(!new RegExp(properties.lines.items.pattern).test('a'.repeat(91)));
    assert.ok(!new RegExp(properties.translation.pattern).test('a'.repeat(431)));
    if (interactive) {
      const question=new RegExp(properties.question.pattern);
      assert.ok(question.test('Tokosala nini?'));
      assert.ok(!question.test('Tokosala nini.'));
    }
  }
});
test('invalid follow-ups never reach speech or cause a paid retry',async()=>{
  for (const invalid of [{lines:['a','b','c','d']},{question:'No question.'},{question:'Nini? Nini?'},{question:'https://example.com?'},{question:'<tag>?'},{lines:['a'.repeat(91)]}]) {
    const r=rig({change:input=>input.step===2?invalid:{}});
    const {cursor}=await r.turn(start);
    await assert.rejects(r.turn({consent:true,cursor,reply:'Mbongo'}),{status:503});
    assert.equal(r.prompts.length,2);
    assert.equal(r.voiced.length,1);
  }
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
    assert.ok(!r.prompts.at(-1).schema.required.includes('question'));
    assert.ok(!page.lines.at(-1).endsWith('?'));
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
test('the offline checker can identify a rejection without logging the text or provider response',async()=>{
  for (const [options,stage] of [
    [{unauthorized:true},'generation'],
    [{malformed:true},'spoken lines'],
    [{change:()=>({question:''})},'question'],
    [{change:()=>({translation:''})},'translation and learning notes'],
    [{change:()=>({memory:''})},'story memory'],
    [{invalid:true},'audio validation']
  ]) {
    await assert.rejects(rig(options).turn(start),e=>{
      assert.equal(e.status,503);
      assert.equal(e.stage,stage);
      assert.equal(e.message,'Kapi is unavailable. Try again later.');
      assert.deepEqual(Object.keys(e).sort(),['stage','status']);
      return true;
    });
  }
});
test('overlapping generation is rejected and releases the account lock on failure',async()=>{
  const r=rig();let finish;
  const waiting=r.turn(start,'a',()=>new Promise(resolve=>finish=resolve));
  await assert.rejects(r.turn(start),{status:409});finish(false);
  await assert.rejects(waiting,{status:429});
  assert.equal((await r.turn(start)).step,1);
});
