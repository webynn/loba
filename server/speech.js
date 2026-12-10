import {fail,hashToken} from './security.js';

export function speechLab(env = process.env, request = fetch) {
  const {SPEECH_MODAL_URL:url, SPEECH_MODAL_KEY:key, SPEECH_MODAL_SECRET:secret, SPEECH_ELEVEN_KEY:scribe} = env;
  const available = {
    meta: Boolean(key && secret && /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.modal\.run\/?$/.test(url)),
    scribe: Boolean(scribe)
  };
  async function run(provider, pcm) {
    if (!available[provider] || !['meta','scribe'].includes(provider)) throw fail(503, 'Provider unavailable.');
    const start = performance.now();
    let target = url, headers = {'Modal-Key':key,'Modal-Secret':secret,'Content-Type':'application/octet-stream'}, body = pcm;
    if (provider === 'scribe') {
      target = 'https://api.elevenlabs.io/v1/speech-to-text';
      headers = {'xi-api-key':scribe};
      body = new FormData();
      body.set('file', new Blob([pcm]), 'speech.pcm');
      body.set('file_format','pcm_s16le_16');
      body.set('model_id','scribe_v3');
      body.set('language_code','lin');
    }
    let status;
    try {
      const res = await request(target,{method:'POST',headers,body,redirect:'manual',signal:AbortSignal.timeout(140000)});
      status=res.status;
      if (!res.ok) throw Error();
      const {text} = await res.json();
      if (typeof text !== 'string' || text.length > 4000) throw Error();
      return {text,ms:Math.round(performance.now()-start)};
    } catch (error) {
      const code = error?.cause?.code;
      const detail = status ? 'HTTP ' + status : error?.name === 'TimeoutError' ? 'timeout'
        : ['ECONNRESET','ETIMEDOUT','ENOTFOUND','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT','EAI_AGAIN'].includes(code) ? code : 'network';
      throw fail(502,'Transcription failed. Check the provider connection. (' + detail + ')');
    }
  }
  // Studio can validate a new model before enabling learner uploads.
  const pilot = env.SPEECH_CALL_PILOT_SHA256;
  function pilotAllowed(email) {
    return typeof email === 'string' && email.trim().length > 0 &&
      /^[a-f0-9]{64}$/.test(pilot || '') && hashToken('kapi-call:' + email.trim().toLowerCase()) === pilot;
  }
  return {available,run,learnerEnabled:env.SPEECH_LEARNERS_ENABLED === 'true',pilotAllowed};
}
