import { useEffect, useRef, useState } from 'react'
import { useCatalog } from '../hooks'
import { game, actions } from '../game/store'
import { buzz, sfx } from '../audio/sfx'
import { makeDeck } from './deck'
import { activity } from './league'

function encode(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(raw)
}

export function Arcade({
  id,
  title,
  storage,
  close,
}: {
  id: string
  title: string
  storage: string
  close: () => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const catalog = useCatalog()
  const [reply, setReply] = useState('')
  const [status, setStatus] = useState('loading')
  const [attempt, retry] = useState(0)
  const [card, setCard] = useState('')
  const fr = game.get().ui === 'fr'
  const exit = useRef(close)
  exit.current = close
  useEffect(() => {
    const el = frame.current!
    const state = game.get()
    let saved = {}
    try {
      saved = JSON.parse(localStorage.getItem(storage) || '{}') || {}
    } catch {}
    const { deck, cards, market } = makeDeck(
      id,
      state,
      catalog,
      saved,
      matchMedia('(prefers-reduced-motion: reduce)').matches,
    )
    const data = encode(deck),
      progress = encode(saved)
    const init = {
      DECK: data,
      CONGOLINGO_GEM_QUEST_DECK: data,
      FR: deck.fr,
      STILL: deck.still,
      QUIET: deck.quiet,
      SAVE: progress,
      PROGRESS: progress,
      DATA: encode(market.map((m) => ({ ...m, audio: !!m.audio }))),
    }
    let audio: HTMLAudioElement | undefined
    let wins = 0,
      misses = 0
    function save(value: unknown) {
      try {
        const text = JSON.stringify(value)
        if (text.length <= 512000) localStorage.setItem(storage, text)
      } catch {
        setStatus('storage')
      }
    }
    function play(uuid: string | undefined, automatic: boolean, token?: number) {
      audio?.pause()
      const done = (heard: boolean) => {
        if (token != null) el.contentWindow?.postMessage({ voice: [token, heard] }, '*')
      }
      if (!uuid || (automatic && !state.voice)) return done(false)
      audio = new Audio('/api/v1/audio/' + encodeURIComponent(uuid))
      audio.onended = () => done(true)
      audio.onerror = () => done(false)
      void audio.play().catch(() => done(false))
    }
    function receive(e: MessageEvent) {
      if (!el.contentWindow || e.source !== el.contentWindow || e.origin !== 'null') return
      const raw = e.data?.activity
      if (typeof raw !== 'string' || raw.length > 4000000) return
      if (raw === 'init') {
        el.contentWindow.postMessage({ init }, '*')
        return
      }
      let cue = raw
      if (id === 'gems' && raw.startsWith('{')) {
        let msg
        try {
          msg = JSON.parse(raw)
        } catch {
          return
        }
        if (msg?.game !== 'gem-quest' || msg.code !== state.lang) return
        cue = msg.type
        if (typeof cue !== 'string') return
        const w = cards[msg.id]
        if (cue === 'save') return save(msg.state)
        if (cue === 'review' && w && typeof msg.correct === 'boolean') {
          actions.recordWord(state.lang, w.term, msg.correct)
          return
        }
        if (cue === 'word' || cue === 'listen') {
          if (msg.audible) play(w?.audio, cue === 'word', msg.token)
          return
        }
        if (cue === 'haptic') {
          buzz(12)
          return
        }
      }
      if (cue === 'ready' || cue === 'error') {
        setStatus(cue)
        clearTimeout(timeout)
        return
      }
      if (cue === 'close') {
        exit.current()
        return
      }
      if (id === 'river' && cue.startsWith('reply')) {
        setReply(cue.slice(5, 65))
        return
      }
      if (cue === 'paddle' || cue === 'rapids') buzz(cue === 'paddle' ? 7 : 25)
      if (cue === 'stop') {
        audio?.pause()
        return
      }
      const prefix: Record<string, string> = {
        river: 'save',
        academy: 'academy',
        heritage: 'heritage',
        runner: 'run',
        market: 'market',
      }
      const key = prefix[id]
      if (key && cue.startsWith(key + '{')) {
        try {
          const next = JSON.parse(cue.slice(key.length))
          if (id === 'runner' && Array.isArray(next.learned)) {
            const previous = (saved as { learned?: string[] }).learned || []
            for (const term of next.learned)
              if (typeof term === 'string' && !previous.includes(term) && cards.some((w) => w.term === term))
                actions.recordWord(state.lang, term, true)
            saved = next
          }
          save(next)
        } catch {}
        return
      }
      if (id === 'academy' && /^card:iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(cue)) {
        setCard('data:image/png;base64,' + cue.slice(5))
        return
      }
      const voice = /^(say|hear|listen:|prompt:|earned:)(\d+)$/.exec(cue)
      if (voice) {
        const n = Number(voice[2]),
          word = cards[n]
        if (voice[1] === 'earned:') {
          if (word && word.code === state.lang) actions.recordWord(word.code, word.term, true)
          return
        }
        return play(
          id === 'market' ? market[n - 1]?.audio : word?.audio,
          voice[1] === 'hear' || voice[1] === 'prompt:',
        )
      }
      if (cue === 'miss') {
        misses++
        sfx('wrong')
      }
      if (cue.startsWith('tile')) sfx('tile', Number(cue.slice(4)) || 1)
      if (cue === 'win' || cue === 'complete') {
        wins++
        buzz(20)
        activity(id)
        if (id !== 'gems' && id !== 'runner') sfx('correct')
      }
      if (
        (cue === 'end' && wins > 0) ||
        cue === 'complete' ||
        (cue === 'win' && ['runner', 'academy'].includes(id))
      ) {
        actions.completeSession({ kind: 'practice', mistakes: misses, bestCombo: wins })
        wins = misses = 0
      }
    }
    const timeout = setTimeout(() => setStatus((old) => (old === 'loading' ? 'error' : old)), 90000)
    window.addEventListener('message', receive)
    el.src = '/learn/arcade/' + id
    return () => {
      window.removeEventListener('message', receive)
      clearTimeout(timeout)
      audio?.pause()
    }
  }, [id, storage, attempt])
  return (
    <div className="arcade-host">
      {status === 'loading' && (
        <div role="status" className="arcade-loading">
          <span className="spinner" />
          {fr ? 'Chargement…' : 'Loading…'}
          <button className="btn" onClick={close}>
            {fr ? 'Retour' : 'Back'}
          </button>
        </div>
      )}
      {status === 'error' && (
        <div className="arcade-loading" role="alert">
          {fr ? 'Impossible de lancer le jeu.' : 'The game couldn’t start.'}
          <button
            className="btn"
            onClick={() => {
              setStatus('loading')
              retry((n) => n + 1)
            }}
          >
            {fr ? 'Réessayer' : 'Retry'}
          </button>
          <button className="btn" onClick={close}>
            {fr ? 'Retour' : 'Back'}
          </button>
        </div>
      )}
      {status === 'storage' && (
        <div role="alert">{fr ? 'Sauvegarde indisponible' : 'Device storage unavailable'}</div>
      )}
      {card && (
        <a
          className="btn"
          href={card}
          download="Mandombe.png"
          onClick={() => setTimeout(() => setCard(''), 500)}
        >
          {fr ? 'Télécharger la carte' : 'Download card'}
        </a>
      )}
      {reply && <Reply word={reply} fr={fr} close={() => setReply('')} />}
      <iframe
        inert={!!reply || status === 'loading' || status === 'error'}
        key={attempt}
        ref={frame}
        title={title}
        sandbox="allow-scripts"
        allow="autoplay; fullscreen"
      />
    </div>
  )
}

function Reply({ word, fr, close }: { word: string; fr: boolean; close: () => void }) {
  const [state, set] = useState('idle'),
    [url, show] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const alive = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      recorder.current?.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  async function start() {
    set('waiting')
    show('')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const mic = (recorder.current = new MediaRecorder(stream))
      const chunks: Blob[] = []
      mic.ondataavailable = (e) => chunks.push(e.data)
      mic.onstop = () => {
        clearTimeout(timer)
        mic.stream.getTracks().forEach((t) => t.stop())
        if (!alive.current) return
        const blob = new Blob(chunks, { type: mic.mimeType })
        if (!blob.size) {
          set('error')
          return
        }
        show(URL.createObjectURL(blob))
        set('idle')
      }
      mic.start()
      const timer = setTimeout(() => {
        if (mic.state === 'recording') mic.stop()
      }, 8000)
      set('recording')
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      set('error')
    }
  }
  return (
    <div className="arcade-loading play-sheet">
      <h2>{word}</h2>
      <p>
        {fr
          ? 'Écoute ta voix. Les 8 secondes restent sur cet appareil.'
          : 'Listen to yourself. Your 8-second recording stays on this device.'}
      </p>
      {state === 'error' && <p role="alert">{fr ? 'Micro indisponible' : 'Microphone unavailable'}</p>}
      {url && <audio controls src={url} />}
      <button
        disabled={state === 'waiting'}
        onClick={() => (state === 'recording' ? recorder.current?.stop() : start())}
      >
        {state === 'recording' ? (fr ? 'Arrêter' : 'Stop') : fr ? 'Enregistrer' : 'Record'}
      </button>
      <button onClick={close}>{fr ? 'Retour au fleuve' : 'Back to the river'}</button>
    </div>
  )
}
