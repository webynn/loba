import {spawnSync} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {kapiService} from '../server/kapi.js';

const dir = await mkdtemp(join(tmpdir(),'kapi-voice-'));
try {
  let stage = 'configuration';
  const service = kapiService(process.env,async (url,options)=>{
    stage = String(url).includes('elevenlabs.io') ? 'ElevenLabs voice' :
      String(url).includes('moderations') ? 'OpenAI moderation' : 'OpenAI generation';
    const response = await fetch(url,options);
    if (!response.ok) console.error(stage + ' returned HTTP ' + response.status);
    return response;
  });
  if (!service.available) throw Error();
  let input = {mode:'story',ui:'en',level:'starter',topic:'kinshasa',idea:'A market visit to buy pondu',consent:true};
  for (let i=0;i<2;i++) {
    let page;
    try { page = await service.turn('local-test',input,async()=>true); }
    catch (e) {
      console.error('Kapi stopped on turn ' + (i+1) + ' during ' + (e.stage || stage) + '.');
      throw Error();
    }
    console.log('Kapi •',page.lines.join(' '),'\n',page.translation);
    const file=join(dir,'preview.mp3');
    await writeFile(file,Buffer.from(page.audio,'base64'),{mode:0o600});
    const played=spawnSync('/usr/bin/afplay',[file],{env:{PATH:'/usr/bin:/bin'},timeout:60000});
    if (played.status !== 0) { console.error('The generated clip could not be played.'); throw Error(); }
    const reply='Nabosani mbongo na ndako.';
    if (!i) console.log('Learner •',reply);
    input={cursor:page.cursor,reply,consent:true};
  }
  console.log('Listen for a natural reaction to leaving the money at home. Check pronunciation before enabling.');
} catch { process.exitCode=1; }
finally { await rm(dir,{recursive:true,force:true}); }
