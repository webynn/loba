import { useState, useEffect, useRef } from 'react'
import { toPCM } from '../components/KapiSpeak'
import { useT } from '../i18n/useT'
import { activity } from './league'
type Turn = {
  lines: string[]
  cursor: string | null
  audio: string
  hint: string
  translation: string
  tip: string
}
export function KapiChat() {
  const { ui } = useT(),
    t = (a: string, b: string) => (ui === 'fr' ? b : a)
  const [mode, choose] = useState('chat'),
    [topic, setTopic] = useState('kinshasa'),
    [level, setLevel] = useState('starter')
  const [page, set] = useState<Turn>(),
    [reply, type] = useState(''),
    [busy, wait] = useState(false),
    [error, note] = useState(false),
    [recording, record] = useState(false)
  const abort = useRef(new AbortController()),
    mic = useRef<MediaRecorder | null>(null),
    audio = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    abort.current = new AbortController()
    return () => {
      abort.current.abort()
      mic.current?.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])
  useEffect(() => {
    if (!page?.audio || !audio.current) return
    const bytes = Uint8Array.from(atob(page.audio), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
    audio.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [page])
  async function send() {
    wait(true)
    note(false)
    audio.current?.pause()
    try {
      const res = await fetch('/api/learn/kapi', {
        method: 'POST',
        signal: abort.current.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, level, topic, ui, consent: true, cursor: page?.cursor, reply }),
      })
      if (!res.ok) throw Error()
      const turn: Turn = await res.json()
      set(turn)
      type('')
      if (!turn.cursor) activity('voice')
    } catch {
      note(true)
    } finally {
      wait(false)
    }
  }
  async function speak() {
    note(false)
    wait(true)
    audio.current?.pause()
    const { signal } = abort.current
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (signal.aborted) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      try {
        const device = (mic.current = new MediaRecorder(stream))
        const parts: Blob[] = []
        device.ondataavailable = (e) => parts.push(e.data)
        device.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop())
          record(false)
          if (signal.aborted) return
          try {
            const res = await fetch('/api/learn/speech?mode=call', {
              method: 'POST',
              signal,
              headers: { 'Content-Type': 'application/octet-stream' },
              body: await toPCM(new Blob(parts)),
            })
            if (!res.ok) throw Error()
            const { text } = await res.json()
            if (!text) throw Error()
            type(text.slice(0, 320))
          } catch {
            note(true)
          } finally {
            wait(false)
          }
        }
        device.start()
        record(true)
        setTimeout(() => {
          if (device.state === 'recording') device.stop()
        }, 8000)
      } catch {
        stream.getTracks().forEach((t) => t.stop())
        throw Error()
      }
    } catch {
      note(true)
      wait(false)
    }
  }
  return (
    <div className="play-sheet">
      {!page ? (
        <>
          <h2>{t('Lingala with Kapi', 'Le lingala avec Kapi')}</h2>
          <select aria-label="Mode" value={mode} onChange={(e) => choose(e.target.value)}>
            <option value="chat">Chat</option>
            <option value="story">{t('Make a story', 'Créer un conte')}</option>
            <option value="listen">{t('Listen', 'Écouter')}</option>
          </select>
          <select aria-label={t('Topic', 'Sujet')} value={topic} onChange={(e) => setTopic(e.target.value)}>
            {['kinshasa', 'adventure', 'friendship', 'folktale', 'culture', 'bedtime'].map((v, i) => (
              <option key={v} value={v}>
                {t(v, ['Kinshasa', 'Aventure', 'Amitié', 'Conte', 'Culture', 'Bonne nuit'][i]!)}
              </option>
            ))}
          </select>
          <select aria-label={t('Level', 'Niveau')} value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="starter">{t('Beginner', 'Débutant')}</option>
            <option value="everyday">{t('Everyday', 'Courant')}</option>
            <option value="challenge">{t('Challenge', 'Défi')}</option>
          </select>
          <p>
            {t(
              'Kapi uses AI and can make mistakes. Starting sends your choices and replies to AI services. Keep personal details private.',
              'Kapi utilise une IA et peut se tromper. Tes choix et réponses sont transmis aux services d’IA. Ne donne pas de renseignements personnels.',
            )}
          </p>
        </>
      ) : (
        <>
          <h2>{page.lines.join(' ')}</h2>
          <audio ref={audio} controls />
          <details key={page.cursor}>
            <summary>{t('Meaning', 'Traduction')}</summary>
            {page.translation} {page.tip}
          </details>
          {page.cursor && mode !== 'listen' && (
            <>
              <p>{page.hint}</p>
              <textarea
                aria-label={t('Your reply', 'Ta réponse')}
                maxLength={320}
                value={reply}
                onChange={(e) => type(e.target.value)}
              />
              <p>
                {t(
                  'Recording sends up to 8 seconds for transcription. Edit the text before replying.',
                  'L’enregistrement envoie 8 secondes maximum pour transcription. Corrige le texte avant de répondre.',
                )}
              </p>
              <button
                disabled={busy && !recording}
                onClick={() => (recording ? mic.current?.stop() : speak())}
              >
                {recording ? t('Stop', 'Arrêter') : t('Record and transcribe', 'Enregistrer et transcrire')}
              </button>
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert">
          {t('Couldn’t complete that turn. Try again.', 'Impossible de continuer. Réessaie.')}
        </p>
      )}
      <button
        className="btn"
        disabled={busy || (!!page?.cursor && mode !== 'listen' && !reply.trim())}
        onClick={() => (page && !page.cursor ? set(undefined) : send())}
      >
        {busy
          ? '…'
          : !page
            ? t('Agree and start', 'Accepter et commencer')
            : !page.cursor
              ? t('Start over', 'Recommencer')
              : t('Continue', 'Continuer')}
      </button>
    </div>
  )
}
