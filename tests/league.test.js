import test from 'node:test';
import {Readable} from 'node:stream';
import {createApp} from '../server/app.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {league,monday} from '../server/league.js';
import {hashToken} from '../server/security.js';

test('League week boundary',()=>{
  assert.equal(monday(new Date('2027-01-03T23:59Z')),'2026-12-28');
  assert.equal(monday(new Date('2027-01-04T00:00Z')),'2027-01-04');
});
test('Opt in, weekly scoring, matchmaking and privacy',{skip:!process.env.PGLITE},async()=>{
  const {PGlite}=await import(process.env.PGLITE);
  const db=new PGlite();
  const pool={connect:async()=>({query:(q,p)=>db.query(q,p),release(){}})};
  try{
    const schema=await readFile(new URL('../server/schema.sql',import.meta.url),'utf8');
    await db.exec(schema);
    await db.exec(schema);
    const users=[1,2,3].map(n=>({id:randomUUID(),email:n+'@example.test'}));
    for(const u of users)await db.query("INSERT INTO learners(id,email,name,password_hash) VALUES($1,$2,'Hidden','test')",[u.id,u.email]);
    const origin='https://congolingo.com';
    const app=createApp({pool,learnerSession:async()=>users[0]},{origin});
    const post=async(cookie,site=origin)=>{
      const payload={action:'join',owner:hashToken(users[0].email),lang:'ln',week:monday(new Date())};
      const request=Object.assign(Readable.from([Buffer.from(JSON.stringify(payload))]),{
        url:'/api/learn/league',method:'POST',headers:{origin:site,cookie,'content-type':'application/json'}});
      const result={};
      await app(request,{setHeader(){},writeHead(status){result.status=status},end(body){result.data=JSON.parse(body)}});
      return result;
    };
    assert.equal((await post('')).status,401);
    assert.equal((await post('loba_learner=sample','https://other.test')).status,403);
    assert.equal((await post('loba_learner=sample')).data.board[0].wordRank,1);
    const week='2026-12-14';
    const call=(i,action,extra={})=>league(pool,users[i],{action,lang:'sw',week,owner:hashToken(users[i].email),...extra},new Date(week));
    const ev=(kind,term)=>({kind,term,id:randomUUID(),day:week});
    await assert.rejects(call(0,'sync'));
    await assert.rejects(call(0,'join',{owner:hashToken(users[1].email)}));
    const events=[ev('word',hashToken('maji')),ev('word',hashToken('maji')),ev('lesson'),ev('runner'),ev('radio')];
    let s=await call(0,'join',{events});
    assert.equal(s.board[0].points,32);
    assert.equal((await call(0,'sync',{events})).board[0].points,32);
    await assert.rejects(call(0,'sync',{events:[ev('cheat')]}));
    await assert.rejects(call(0,'sync',{week:'2026-12-07'}));
    const code=(await call(0,'invite')).ticket;
    await assert.rejects(call(0,'accept',{code}));
    await call(1,'join',{lang:'ln'});
    await assert.rejects(call(1,'accept',{lang:'ln',code}));
    await call(1,'join');
    s=await call(1,'accept',{code});
    assert.equal(s.duel.theirs,0);
    assert.equal(s.board[0].rank,1);
    assert(!JSON.stringify(s).includes('Hidden')&&!JSON.stringify(s).includes('@')&&!JSON.stringify(s).includes(users[0].id));
    await call(2,'join');
    await assert.rejects(call(2,'accept',{code}));
    s=await call(1,'sync',{events:Array.from({length:15},()=>ev('lesson'))});
    assert.equal(s.duel.outcome,'won');assert.equal(s.duel.mine,155);
    assert.equal((await call(0,'sync')).duel.outcome,'lost');
    await call(0,'cancel');
    assert.equal((await call(1,'random')).ticket,'random');
    assert.equal((await call(2,'random')).duel.outcome,'racing');
    await call(2,'leave');
    s=await call(1,'sync');assert.equal(s.duel,null);assert.equal(s.board.length,2);
    await db.query('DELETE FROM learners WHERE id=$1',[users[0].id]);
    assert.equal((await call(1,'sync')).board.length,1);
  }finally{await db.close();}
});
