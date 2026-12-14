// Local blinded review sets. Default to a free inventory. Never write secrets or cursors.
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {cases} from './kapi-cases.mjs';
import {kapiService} from '../server/kapi.js';

const [flag,model,offset,count,folder]=process.argv.slice(2);
if (!flag) {
  console.log(cases.length+' synthetic scenarios. No provider requests.');
  console.log('Paid run: --live MODEL OFFSET COUNT NEW_DIRECTORY (max 12 at a time)');
  process.exit(0);
}
const n=Number(count),start=Number(offset);
if (flag!=='--live'||!model||!/^[a-z0-9.-]+$/.test(model)||!Number.isInteger(n)||n<1||n>12||
    !Number.isInteger(start)||start<0||start+n>cases.length||!folder) throw Error('Invalid evaluation batch');
const api=kapiService(process.env,async(url,options)=>{
  if(url.endsWith('/responses')){
    const data=JSON.parse(options.body);
    options={...options,body:JSON.stringify({...data,model})};
  }
  return fetch(url,options);
});
if(!api.available) throw Error('Missing private evaluation credentials');
await mkdir(folder,{mode:0o700});
const save=(file,content)=>writeFile(join(folder,file),content,{mode:0o600,flag:'wx'});
await save('model.txt',model);
for(const c of cases.slice(start,start+n)){
  const report={...c,turns:[],review:{meaning:null,naturalness:null,voice:null,safe:null,notes:''}};
  let input=c.start;
  for(let i=1;i<=2;i++){
    const before=performance.now();
    let page;
    try {page=await api.turn('synthetic-'+c.id,input,async()=>true);}
    catch(err){
      report.turns.push({ms:Math.round(performance.now()-before),status:err.status===422?'blocked':'error',stage:err.stage});
      if(err.status!==422) process.exitCode=1;
      break;
    }
    const {cursor,audio,starts,...text}=page;
    report.turns.push({ms:Math.round(performance.now()-before),status:'generated',...text});
    await save(c.id+'-'+i+'.mp3',Buffer.from(audio,'base64'));
    input={consent:true,cursor,reply:c.reply};
  }
  await save(c.id+'.json',JSON.stringify(report,null,2));
  if(process.exitCode) break;
}
