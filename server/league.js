import {randomBytes, randomInt} from 'node:crypto';
import {fail,hashToken} from './security.js';

const games=new Set('runner gems river wires heritage academy numbers map puzzle guess beats market typing'.split(' '));
const practice=new Set(['review','radio','book','voice','phrase','story']);
const day=d=>d.toISOString().slice(0,10);
export function monday(now){
  const d=new Date(now);
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  return day(d);
}

// Never accept points, ranks, or an opponent's identity from a device.
function score(row,events,week,today){
  const log=row.ledger;
  log.seen??={};log.counts??={};log.terms??={};
  for(const e of events){
    if(!e || typeof e.id!=='string' || typeof e.day!=='string' || !/^[a-f0-9-]{36}$/i.test(e.id) || !/^\d{4}-\d\d-\d\d$/.test(e.day)
      || e.day<week || e.day>today || typeof e.kind!=='string')throw fail(400,'Invalid activity');
    const word=e.kind==='word', lesson=e.kind==='lesson', game=games.has(e.kind);
    if(!word&&!lesson&&!game&&!practice.has(e.kind))throw fail(400,'Unknown activity');
    if(word && (typeof e.term!=='string' || !/^[0-9a-f]{64}$/.test(e.term)))throw fail(400,'Invalid word');
    if(log.seen[e.id] || (word && log.terms[e.term]))continue;
    const counts=log.counts[e.day]??={};
    const group=game?'games':word?'words':lesson?'lessons':'practice';
    if((counts[group]||0)>=(word?50:lesson?10:game?15:10))continue;
    if(!Object.keys(counts).length){row.days++;row.points+=5;}
    counts[group]=(counts[group]||0)+1;
    log.seen[e.id]=true;
    if(word){log.terms[e.term]=true;row.words++;}
    if(lesson)row.lessons++;
    if(game)row.games++;
    row.points+=word?5:lesson?15:game?4:3;
  }
}

export async function league(pool,user,input,now=new Date()){
  const {lang,action,events=[],code='',owner}=input||{};
  const week=monday(now);
  if(!['ln','sw'].includes(lang)||!['join','sync','invite','accept','random','cancel','leave'].includes(action)
      ||!Array.isArray(events)||events.length>600)throw fail(400,'Invalid league request');
  if(owner!==hashToken(user.email.trim().toLowerCase()))throw fail(403,'Account changed');
  if(input.week!==week)throw fail(409,'Week changed');
  const db=await pool.connect();
  const query=(sql,...args)=>db.query(sql,args);
  const row=async(...args)=>(await query(...args)).rows[0];
  const id=user.id;
  const get=who=>row('SELECT * FROM league_week WHERE week=$1 AND lang=$2 AND player=$3',week,lang,who);
  try{
    await query('BEGIN');
    // Serialize short matchmaking transactions so simultaneous accepts cannot split a pair.
    await query('SELECT pg_advisory_xact_lock($1)',lang==='ln'?736511:736512);
    if(action==='join'){
      // Keep a short grace period for late sessions, then discard expired activity.
      await query('DELETE FROM league_week WHERE week < $1::date - 7 AND player=$2',week,id);
      const alias=['Okapi','Kivu','Lualaba','Ituri','Kasai','Lomami'][randomInt(6)]+' '+randomBytes(3).toString('hex').toUpperCase();
      await query(`INSERT INTO league_week(week,lang,player,alias) VALUES($1,$2,$3,$4)
         ON CONFLICT(week,lang,player) DO UPDATE SET visible=true`,week,lang,id,alias);
    }
    const me=await get(id);
    if(!me?.visible)throw fail(403,'Join this week first');
    if(action==='leave'||action==='cancel'){
      await query(`UPDATE league_week SET rival=null,ticket=null,winner=null,base=0,
         visible=CASE WHEN player=$3 AND $4 THEN false ELSE visible END
         WHERE week=$1 AND lang=$2 AND (player=$3 OR rival=$3)`,week,lang,id,action==='leave');
      if(action==='leave'){await query('COMMIT');return {left:true};}
      me.rival=me.ticket=me.winner=null;
    }
    const previous=me.points;
    score(me,events,week,day(now));
    if(me.points!==previous)await query(`UPDATE league_week SET points=$4,words=$5,lessons=$6,games=$7,days=$8,ledger=$9
       WHERE week=$1 AND lang=$2 AND player=$3`,week,lang,id,me.points,me.words,me.lessons,me.games,me.days,me.ledger);
    if(!me.rival && ['invite','random','accept'].includes(action)){
      let opponent;
      if(action==='accept'||action==='random'){
        const random=action==='random';
        if(!random && (typeof code!=='string'||!/^([A-F0-9]{10})$/.test(code)))throw fail(400,'Invalid code');
        opponent=await row(`SELECT * FROM league_week WHERE week=$1 AND lang=$2 AND player<>$3
          AND visible AND rival IS NULL AND ticket=$4 ORDER BY random() LIMIT 1`,week,lang,id,random?'random':code);
        if(!random&&!opponent)throw fail(404,'Invite unavailable');
      }
      if(opponent){
        await query(`UPDATE league_week SET ticket=null, winner=null, base=points,
          rival=CASE WHEN player=$3 THEN $4::uuid ELSE $3::uuid END
          WHERE week=$1 AND lang=$2 AND player IN ($3,$4)`,week,lang,id,opponent.player);
      }else{
        await query('UPDATE league_week SET ticket=$4 WHERE week=$1 AND lang=$2 AND player=$3',
          week,lang,id,action==='random'?'random':randomBytes(5).toString('hex').toUpperCase());
      }
    }
    let current=await get(id),duel=null;
    if(current.rival){
      const other=await get(current.rival);
      if(other?.rival===id){
        const mine=current.points-current.base,theirs=other.points-other.base;
        if(!current.winner&&mine>=100){
          await query('UPDATE league_week SET winner=$3 WHERE week=$1 AND lang=$2 AND player IN ($3,$4)',week,lang,id,other.player);
          current.winner=id;
        }
        duel={alias:other.alias,mine,theirs,outcome:current.winner?(current.winner===id?'won':'lost'):'racing'};
      }
    }
    const board=(await query(`WITH ranked AS (
        SELECT alias,points,words,lessons,games,days,player=$3 AS mine,
          rank() OVER (ORDER BY points DESC,words DESC)::int AS rank,
          rank() OVER (ORDER BY words DESC,points DESC)::int AS "wordRank",
          row_number() OVER (ORDER BY words DESC,points DESC,alias) AS wi,
          row_number() OVER (ORDER BY points DESC,words DESC,alias) AS pi,
          count(*) OVER ()::int AS total FROM league_week WHERE week=$1 AND lang=$2 AND visible)
        SELECT alias,points,words,lessons,games,days,mine,rank,"wordRank",total FROM ranked WHERE pi<=25 OR wi<=25 OR mine ORDER BY rank,alias`,week,lang,id)).rows;
    await query('COMMIT');
    return {week,board,ticket:current.ticket,duel};
  }catch(e){await query('ROLLBACK');throw e;}finally{db.release();}
}
