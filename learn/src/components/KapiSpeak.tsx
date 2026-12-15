import { useEffect, useRef, useState } from 'react'
import type { Word } from '../content/types'
import { useT } from '../i18n/useT'
import { normalize } from '../game/grading'
import { musicVoice } from '../audio/music'
import kapi from '../kapi/kapi-speaks.png'
import { Link } from '@tanstack/react-router'
import './kapi-speak.css'

function Wavelength() {
  return <span className="ks-wave" aria-hidden>{[8,14,25,17,31,14,22,10,6].map((height,i)=><i key={i} style={{height,animationDelay:i*-.12+'s'}}/>)}</span>
}

export function KapiSpeak({words}:{words:Word[]}) {
  const {ui}=useT()

  const title=ui==='en'?'Speak with Kapi':'Parle avec Kapi'
  const voiced=words.filter(w=>w.audio)
  if(!voiced.length) return null
  return <Link className="ks-card" to="/play/$activity" params={{activity:'speak'}} state={{fromPractice:true}}>
      <img alt="" src={kapi}/>
      <span><small>LINGALA <Wavelength/></small><strong>{title}</strong>
      {ui==='en'?'Listen, record and compare':'Écoute, enregistre et compare'}</span>
      <b aria-hidden>›</b>
    </Link>
}
export function SpeakingPage({words,title,close}:{words:Word[],title:string,close:()=>void}){
  const [round]=useState(()=>{
    const pool=[...new Map(words.filter(w=>w.audio).map(w=>[normalize(w.term),w])).values()]
    const offset=Math.floor(Math.random()*pool.length)
    return pool.slice(offset).concat(pool.slice(0,offset)).slice(0,3)
  })
  return <SpeakingRound words={round} title={title} close={close}/>
}

export async function toPCM(blob:Blob) {
  const data=await new OfflineAudioContext(1,1,16000).decodeAudioData(await blob.arrayBuffer())
  const channel=data.getChannelData(0).subarray(0,128000)
  const pcm=new DataView(new ArrayBuffer(channel.length*2))
  channel.forEach((v,i)=>pcm.setInt16(i*2,Math.min(32767,Math.max(-32768,v*32768)),true))
  return pcm.buffer
}

type Step='ready'|'request'|'recording'|'preview'|'waiting'|'result'
function SpeakingRound({words,title,close}:{words:Word[],title:string,close:()=>void}) {
  const {ui}=useT()
  const tr=(fr:string,en:string)=>ui==='en'?en:fr
  const [step,setStep]=useState<Step>('ready')
  const [index,setIndex]=useState(0)
  const [heard,setHeard]=useState('')
  const [note,setNote]=useState('')
  const [seconds,setSeconds]=useState(8)
  const [matches,setMatches]=useState(0)
  const [attempts,setAttempts]=useState(0)
  const [online,setOnline]=useState<boolean|null>(null)
  const [clip,setClip]=useState<Blob>()
  const mic=useRef<MediaRecorder|null>(null)
  const player=useRef<HTMLAudioElement|null>(null)
  const url=useRef('')
  const timer=useRef(0)
  const generation=useRef(0)
  const abort=useRef<AbortController|null>(null)
  const word=words[index]
  const correct=step==='result' && !!heard && normalize(heard)===normalize(word?.term??'')
  function stop() {
    clearInterval(timer.current)
    const device=mic.current
    mic.current=null
    if(device?.state==='recording') device.stop()
    device?.stream.getTracks().forEach(t=>t.stop())
  }
  function clear() {
    generation.current++
    stop()
    abort.current?.abort()
    player.current?.pause()
    URL.revokeObjectURL(url.current)
  }
  function reset() {
    clear(); setNote('');setHeard('');setClip(undefined);setStep('ready')
  }
  useEffect(()=>{
    musicVoice(true)
    const status=new AbortController()
    const timeout=window.setTimeout(()=>{status.abort();setOnline(false)},5000)
    fetch('/api/learn/speech',{signal:status.signal,cache:'no-store'})
      .then(res=>res.ok?res.json():null)
      .then(result=>{if(!status.signal.aborted)setOnline(current=>current??(result?.available===true))})
      .catch(()=>{if(!status.signal.aborted)setOnline(false)})
      .finally(()=>window.clearTimeout(timeout))
    const hidden=()=>{if(document.hidden) {player.current?.pause();stop();generation.current++ ;abort.current?.abort();setStep(old=>old==='waiting'?'preview':old==='recording'||old==='request'?'ready':old)}}
    document.addEventListener('visibilitychange',hidden)
    return ()=>{window.clearTimeout(timeout);status.abort();clear();musicVoice(false); document.removeEventListener('visibilitychange',hidden)}
  },[])
  async function play(src:string) {
    player.current?.pause()
    setNote('')
    const audio=player.current=new Audio(src)
    try { await audio.play() } catch { if(player.current===audio) setNote(tr('Lecture indisponible.','Audio unavailable.')) }
  }
  async function record() {
    reset()
    const id=generation.current
    setStep('request')
    let stream: MediaStream|undefined
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true}})
      if(id!==generation.current){ stream.getTracks().forEach(t=>t.stop());return }
      const rec=mic.current=new MediaRecorder(stream)
      const chunks:Blob[]=[]
      rec.ondataavailable=e=>chunks.push(e.data)
      rec.onstop=()=>{
        if(id!==generation.current)return
        stop()
        const blob=new Blob(chunks,{type:rec.mimeType})
        if(!blob.size){ setStep('ready');setNote(tr('Réessaie.','Please try again.'));return }
        url.current=URL.createObjectURL(blob)
        setClip(blob);setStep('preview')
      }
      rec.start();setSeconds(8);setStep('recording')
      const end=Date.now()+7900
      timer.current=window.setInterval(()=>{
        const left=end-Date.now()
        if(left<=0) stop()
        else setSeconds(Math.ceil(left/1000))
      },100)
    } catch {
      stream?.getTracks().forEach(t=>t.stop())
      if(id===generation.current){setStep('ready');setNote(tr('Autorise le micro dans ton navigateur pour enregistrer.','Allow microphone access in your browser to record.'))}
    }
  }
  async function check() {
    if(!clip||!online)return
    const id=generation.current
    const controller=abort.current=new AbortController()
    player.current?.pause()
    setStep('waiting'); setNote('')
    try {
      const pcm=await toPCM(clip)
      if(id!==generation.current)return
      if(pcm.byteLength<8000){setStep('preview');setNote(tr('Enregistre une phrase plus longue.','Record a longer clip.'));return}
      const response=await fetch('/api/learn/speech',{method:'POST',body:pcm,headers:{'Content-Type':'application/octet-stream'},signal:controller.signal})
      if(!response.ok)throw response.status
      const result=await response.json()
      if(id!==generation.current)return
      setHeard(result.text.trim());setStep('result')
    } catch(e) {
      if(id!==generation.current)return
      setStep('preview')

      setNote(e===429?tr('Reviens dans 15 minutes.','Try again in 15 minutes.'):e===401?tr('Reconnecte-toi pour continuer.','Sign in again to continue.'):tr('Kapi est indisponible. Réessaie dans un instant.','Kapi is unavailable. Try again in a moment.'))
    }
  }
  return <section className="ks-panel">
    <div className="ks-top"><span id="ks-heading">{title}</span><button aria-label={tr('Fermer','Close')} onClick={close}>×</button></div>
    <div className="ks-stage">
      <div className="ks-track">{words.map((_,i)=><i key={i} data-on={i<index || i===index&&correct}/>)}</div>
      <img src={kapi} alt=""/>
      <span className="ks-spark" aria-hidden>✦</span>
      <span className="ks-count">{word?Math.min(index+1,words.length)+' / '+words.length:'★'}</span>
    </div>
    {word?<div className="ks-body">
      <button className="ks-word" disabled={step==='recording'||step==='request'||step==='waiting'} onClick={()=>play('/api/v1/audio/'+word.audio)}>
        <strong>{word.term}</strong><span>{word[ui] || word.fr}</span>
        <small>▶  {tr('Écouter','Listen')}</small>
      </button>
      <div aria-live="polite">
        {step==='result'&&<div className="ks-result" data-ok={correct}>
          <b>{correct?tr('Malamu ! Même phrase.','Malamu! Your words matched.'):heard?tr('Kapi a entendu','Kapi heard'):tr('Je n’ai pas bien entendu.','I couldn’t hear you clearly.')}</b>
          {heard&&<div>“{heard}”</div>}
        </div>}
        {note&&<p>{note}</p>}
      </div>
      {step==='recording'?<button className="ks-go ks-hot" onClick={stop}>■ <Wavelength/> {tr('Arrêter','Stop')} · {seconds}s</button>
        :step==='request'||step==='waiting'?<p role="status"><Wavelength/> {step==='request'?tr('Micro…','Microphone…'):tr('Kapi écoute…','Kapi is listening…')}</p>
        :step==='ready'?<button className="ks-go" onClick={()=>{if(online===null)setOnline(false);void record()}}>{tr('À toi de parler','Tap to speak')} <Wavelength/></button>
        :<>
          <div className="ks-actions"><button onClick={()=>play(url.current)}>▶ {tr('Ma voix','My voice')}</button><button onClick={record}>↻ {tr('Réessayer','Try again')}</button></div>
          {step==='preview'&&online&&!note?<button className="ks-go" onClick={check}>{tr('Envoyer à Kapi','Send to Kapi')}</button>
            :<button className="ks-go" onClick={()=>{if(step==='result')setAttempts(attempts+1); if(correct)setMatches(matches+1); reset();setIndex(index+1)}}>{index+1===words.length?tr('Terminer','Finish'):tr('Phrase suivante','Next phrase')} ›</button>}
        </>}
      <p className="ks-help">{online===null?tr('Écoute la phrase puis répète-la.','Listen to the phrase, then say it back.') : !online?tr('8 s maximum. Compare ta voix au modèle. Ton enregistrement reste sur cet appareil.','Up to 8 seconds. Compare your voice with the example. Your recording stays on this device.'):step==='result'?tr('Kapi compare les mots entendus. La reconnaissance peut se tromper.','Kapi compares the words it heard. Recognition can make mistakes.'):tr('8 s maximum. Tu peux réécouter avant d’envoyer ton extrait pour transcription.','Up to 8 seconds. Replay before sending your clip for transcription.')}</p>
    </div>:<div className="ks-body">
      <h2>{tr('Défi terminé !','Round complete!')}</h2>
      <p>{attempts?tr('Phrases reconnues','Matched phrases'):tr('Phrases travaillées','Phrases practised')} · {attempts?matches:words.length} / {attempts||words.length}</p>
      <button className="ks-go" onClick={close}>{tr('Terminer','Done')}</button>
    </div>}
  </section>
}
