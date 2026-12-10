// Word-level Levenshtein distance. Keep Lingala vowels and tone marks distinct.
function wordError(reference, transcript) {
  const words = s => s.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const expected = words(reference), heard = words(transcript);
  if (!expected.length) return null;
  let row = expected.map((_,i)=>i+1);
  row.unshift(0);
  for (const word of heard) {
    const next = [row[0]+1];
    expected.forEach((w,i)=>next.push(Math.min(row[i]+Number(w!==word),row[i+1]+1,next[i]+1)));
    row = next;
  }
  return Math.round(row.at(-1)*100/expected.length);
}

async function speechSamples(blob) {
  if (blob.size > 5*1024*1024) throw Error();
  const buffer = await new OfflineAudioContext(1,1,16000).decodeAudioData(await blob.arrayBuffer());
  if (buffer.length < 1600 || buffer.length > 320000) throw Error();
  const pcm = new DataView(new ArrayBuffer(buffer.length*2));
  for(let i=0;i<buffer.length;i++) {
    let sample = 0;
    for(let ch=0;ch<buffer.numberOfChannels;ch++) sample += buffer.getChannelData(ch)[i];
    pcm.setInt16(i*2,Math.max(-32768,Math.min(32767,sample/buffer.numberOfChannels*32768)),true);
  }
  return pcm.buffer;
}

function createSpeechLab($,t,api) {
  const el = name=>$('speech-'+name);
  const play=el('play'), record=el('record'), file=el('file'), ref=el('reference'), run=el('run');
  const names={meta:'Meta · OmniASR 7B v2',scribe:'ElevenLabs · Scribe v3'};
  const providers=Object.keys(names);
  let available={}, audio, recorder, timer, busy=false, generation=0, connection=0;
  const status = message=>el('status').textContent=message;
  const selected = ()=>providers.filter(p=>available[p] && el(p).checked);
  function refresh() {
    run.disabled=busy || !audio || !selected().length || wordError(ref.value,'')===null;
    el('sample').disabled=file.disabled=ref.disabled=busy;
    record.disabled=(busy && !recorder) || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder;
    record.textContent=t(recorder?'Stop recording':'Record');
    providers.forEach(p=>el(p).disabled=busy || !available[p]);
  }
  async function connect() {
    const id=++connection;
    try {
      const info=await api('/api/admin/speech');
      if(id!==connection) return;
      available=info;
      el('meta').checked=info.meta;
      el('scribe').checked=false;
      if(!info.meta && !info.scribe) status(t('No speech service connected.'));
      refresh();
    } catch(e) { if(id===connection) status(e.message); }
  }
  function stop() {
    clearTimeout(timer);
    if(recorder?.state==='recording') recorder.stop();
    recorder?.stream.getTracks().forEach(track=>track.stop());
    recorder=null;
  }
  function resetClip() {
    generation++;
    stop();
    play.pause();
    if(play.src) URL.revokeObjectURL(play.src);
    play.removeAttribute('src');
    play.hidden=true;
    audio=null;
    file.value='';
    el('output').replaceChildren();
    status('');
    busy=false;
    refresh();
  }
  function clear() { connection++; ref.value=''; resetClip(); }
  async function preview(blob,id) {
    try {
      const samples=await speechSamples(blob);
      if(id!==generation) return;
      audio=samples;
      play.src=URL.createObjectURL(blob);
      play.hidden=false;
      status((audio.byteLength/32000).toFixed(1)+' s');
    } catch { if(id===generation) status(t('Choose a valid audio clip up to 20 seconds and 5 MB.')); }
    if(id===generation) { busy=false; refresh(); }
  }
  el('sample').onclick=async()=>{
    resetClip(); busy=true; refresh();
    const id=generation;
    try {
      const {lessons}=await api('/api/v1/lessons');
      const words=lessons.filter(l=>l.content.language==='ln').flatMap(l=>l.content.words).filter(w=>w.audio);
      const word=words.find(w=>w.term==='Sango nini?') || words[0];
      const response=await fetch('/api/v1/audio/'+encodeURIComponent(word.audio));
      if(!response.ok) throw Error();
      const blob=await response.blob();
      if(id!==generation) return;
      ref.value=word.term;
      await preview(blob,id);
    } catch {
      if(id===generation) { busy=false; status(t('Lesson audio unavailable.')); refresh(); }
    }
  };
  file.onchange=()=>{
    const clip=file.files[0];
    if(!clip) return;
    resetClip(); busy=true; refresh(); preview(clip,generation);
  };
  record.onclick=async()=>{
    if(recorder) { stop(); refresh(); return; }
    resetClip();
    const id=generation, chunks=[];
    busy=true; refresh();
    let stream;
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(id!==generation) return stream.getTracks().forEach(track=>track.stop());
      const mic=recorder=new MediaRecorder(stream);
      mic.ondataavailable=e=>chunks.push(e.data);
      mic.onstop=()=>{
        if(id!==generation) return;
        stop();
        preview(new Blob(chunks,{type:mic.mimeType}),id);
      };
      mic.start();
      timer=setTimeout(stop,19500);
      refresh();
    } catch {
      stream?.getTracks().forEach(track=>track.stop());
      if(id===generation) { stop(); busy=false; status(t('Microphone unavailable.')); refresh(); }
    }
  };
  ref.oninput=()=>{ el('output').replaceChildren(); refresh(); };
  providers.forEach(p=>el(p).onchange=refresh);
  el('clear').onclick=clear;
  run.onclick=async()=>{
    const id=generation;
    busy=true; refresh();
    el('output').replaceChildren();
    status(t('Transcribing…'));
    await Promise.all(selected().map(async provider=>{
      const box=document.createElement('article'), heading=document.createElement('strong');
      heading.textContent=names[provider];
      box.append(heading);
      el('output').append(box);
      const line=document.createElement('p'), score=document.createElement('small');
      box.append(line,score);
      try {
        const result=await api('/api/admin/speech?provider='+provider,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:audio});
        if(id!==generation) return;
        line.textContent=result.text || t('No speech recognized.');
        score.textContent=t('Word error rate')+' · '+wordError(ref.value,result.text)+'% · '+(result.ms/1000).toFixed(2)+' s';
      } catch(e) { line.textContent=e.message; }
    }));
    if(id===generation) { busy=false; status(''); refresh(); }
  };
  window.addEventListener('pagehide',clear);
  refresh();
  return {connect,clear};
}
