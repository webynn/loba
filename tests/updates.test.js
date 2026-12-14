import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {register,overview,broadcast} from '../server/updates.js';

test('Reject invalid device and unconfirmed releases',async()=>{
  await assert.rejects(register(null,{}),{status:400});
  await assert.rejects(broadcast(null,'1.2',{version:'1.1',confirm:true},null,'mock'),{status:409});
  await assert.rejects(broadcast(null,'1.2',{},null,null),{status:503});
});
test('Older production installs only, one alert per release, expiry and opt out',{skip:!process.env.PGLITE},async()=>{
  const {PGlite}=await import(process.env.PGLITE);
  const db=new PGlite();
  try{
    await db.exec(await readFile(new URL('../server/schema.sql',import.meta.url),'utf8'));
    const devices=[];
    for(const version of ['1.9','1.10.0','1.11','1.8','1.9.1','1.2','1.7']){
      const d={installation:randomUUID(),token:randomBytes(32).toString('hex'),locale:'fr',build:'42',version,
        environment:version==='1.8'?'sandbox':'production'};
      await register(db,d);await register(db,d);devices.push(d);
    }
    await register(db,{...devices[5],token:''});
    const info=await overview(db,'1.10',true);
    assert.equal(info.rows.reduce((n,r)=>n+r.eligible,0),3);
    assert.equal(JSON.stringify(info).includes(devices[0].token),false);
    const calls=[];
    const fake=()=>({send:async d=>{
      calls.push(d.token);
      return d.token===devices[4].token?410:d.token===devices[6].token?503:200;
    },close(){}});
    const send=()=>broadcast(db,'1.10',{version:'1.10',confirm:true},fake,'mock');
    assert.deepEqual(await send(),{accepted:1,failed:1,expired:1});
    assert.deepEqual(new Set(calls),new Set([0,4,6].map(i=>devices[i].token)));
    await register(db,{...devices[6],version:'1.10'});
    assert.deepEqual(await send(),{accepted:0,failed:0,expired:0});
    assert.equal(calls.length,3);
  }finally{await db.close();}
});
