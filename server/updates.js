import {connect} from 'node:http2';
import {createPrivateKey,sign} from 'node:crypto';
import {fail,hashToken} from './security.js';

const bundle='com.congolingo.loba';
const valid=v=>typeof v==='string' && /^\d{1,6}(\.\d{1,6}){0,2}$/.test(v);
let cache,lookup;
export async function release(){
  if(cache?.until>Date.now())return cache.version;
  if(!lookup)lookup=(async()=>{
    try{
      const res=await fetch('https://itunes.apple.com/lookup?id=6836552772&country=us',{signal:AbortSignal.timeout(7000)});
      const app=(await res.json()).results.find(item=>item.bundleId===bundle && item.trackId===6836552772);
      if(!res.ok || !valid(app?.version))throw Error();
      cache={version:app.version,until:Date.now()+900000};
      return app.version;
    }catch{throw fail(503,'App Store lookup unavailable.');}
    finally{lookup=null;}
  })();
  return lookup;
}

export async function register(pool,data){
  const {installation,token,version,build,locale,environment}=data||{};
  if(typeof installation!=='string'||!/^\w{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(installation))throw fail(400,'Invalid installation.');
  const key=hashToken(installation);
  if(token===''){
    await pool.query('DELETE FROM ios_update_devices WHERE installation=$1',[key]);
    return {ok:true};
  }
  if(typeof token!=='string'||!/^([0-9a-f]{2}){32,128}$/.test(token)||!valid(version)||!valid(build)
     ||!['en','fr'].includes(locale)||!['sandbox','production'].includes(environment))throw fail(400,'Invalid registration.');
  await pool.query('DELETE FROM ios_update_devices WHERE token=$1 AND installation<>$2',[token,key]);
  await pool.query(`INSERT INTO ios_update_devices(installation,token,version,build,locale,environment) VALUES($1,$2,$3,$4,$5,$6)
    ON CONFLICT(installation) DO UPDATE SET token=$2,version=$3,build=$4,locale=$5,environment=$6,seen=now()`,
    [key,token,version,build,locale,environment]);
  return {ok:true};
}

function credentials(){
  const id=process.env.APNS_KEY_ID;
  try{
    if(!/^[A-Z0-9]{10}$/.test(id||''))return null;
    const key=createPrivateKey(process.env.APNS_PRIVATE_KEY.replace(/\\n/g,'\n'));
    if(key.asymmetricKeyDetails?.namedCurve!=='prime256v1')return null;
    const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
    const content=encode({alg:'ES256',kid:id})+'.'+encode({iss:'BR3M97LSTW',iat:Math.floor(Date.now()/1000)});
    return content+'.'+sign('sha256',Buffer.from(content),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
  }catch{return null;}
}

function provider(auth,version){
  const client=connect('https://api.push.apple.com');
  client.on('error',()=>client.destroy());
  const send=({token,locale})=>new Promise(resolve=>{
    const req=client.request({':method':'POST',':path':'/3/device/'+token,authorization:'bearer '+auth,
      'apns-topic':bundle,'apns-push-type':'alert','apns-collapse-id':'ios-update','apns-expiration':'0'});
    const timer=setTimeout(()=>req.destroy(),8000);
    let status=0;
    req.on('response',h=>{status=h[':status'];});
    req.on('error',()=>resolve(0));
    req.on('close',()=>{clearTimeout(timer);resolve(status);});
    req.resume();
    const body=locale==='fr'?`La version ${version} est disponible. Ouvre l’App Store pour mettre à jour Congolingo.`:
      `Version ${version} is available. Tap to update Congolingo in the App Store.`;
    req.end(JSON.stringify({aps:{alert:{title:'Congolingo',body},sound:'default'},iosUpdate:version}));
  });
  return {send,close:()=>client.destroy()};
}

// Compare numeric components, including 1.10 vs 1.9. Never target debug builds.
const parts=v=>`(string_to_array(${v},'.')::int[] || ARRAY[0,0,0])[1:3]`;
const eligible=`environment='production' AND seen>now()-interval '90 days'
  AND ${parts('version')} < ${parts('$1')} AND notified IS DISTINCT FROM $1
  AND (sending_until IS NULL OR sending_until<now())`;
export async function overview(pool,version,owner){
  await pool.query("DELETE FROM ios_update_devices WHERE seen<now()-interval '90 days'");
  const {rows}=await pool.query(`SELECT version,build,environment,count(*)::int AS devices,
    count(*) FILTER (WHERE ${eligible})::int AS eligible FROM ios_update_devices
    GROUP BY version,build,environment ORDER BY devices DESC`,[version]);
  return {version,rows,owner,configured:!!credentials()};
}

export async function broadcast(pool,version,input,open=provider,auth=credentials()){
  if(!auth)throw fail(503,'Apple push signing is not configured.');
  if(input?.version!==version || input?.confirm!==true)throw fail(409,'Refresh the release before sending.');
  // Atomically reserve one bounded batch. A retry never re-sends an accepted alert.
  const {rows}=await pool.query(`UPDATE ios_update_devices SET sending_until=now()+interval '5 minutes'
    WHERE installation IN (SELECT installation FROM ios_update_devices WHERE ${eligible}
      ORDER BY seen DESC LIMIT 50 FOR UPDATE SKIP LOCKED) RETURNING installation,token,locale`,[version]);
  const result={accepted:0,failed:0,expired:0};
  if(!rows.length)return result;
  const client=open(auth,version);
  try{
    await Promise.all(rows.map(async device=>{
      const params=[device.installation,device.token];
      const status=await client.send(device).catch(()=>0);
      if(status===200){
        await pool.query('UPDATE ios_update_devices SET notified=$3,sending_until=NULL WHERE installation=$1 AND token=$2',[...params,version]);
        result.accepted++;
      }else if(status===410){
        await pool.query('DELETE FROM ios_update_devices WHERE installation=$1 AND token=$2',params);
        result.expired++;
      }else{
        await pool.query('UPDATE ios_update_devices SET sending_until=NULL WHERE installation=$1 AND token=$2',params);
        result.failed++;
      }
    }));
  }finally{client.close();}
  return result;
}
