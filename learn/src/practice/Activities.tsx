import { useState, useRef, useEffect } from 'react'
import books from './kids-books.json'
import { useT } from '../i18n/useT'
import { playWord } from '../audio/voice'
import { game, actions } from '../game/store'
import { shuffle } from '../game/random'
import { activity } from './league'
import type { Word } from '../content/types'
const images = import.meta.glob('./books/*.jpg', { eager: true, import: 'default' }) as Record<string, string>
const audio = import.meta.glob('./sound/*.mp3', { eager: true, import: 'default' }) as Record<string, string>
function useCopy() {
  const { ui } = useT()
  return (en: string, fr: string) => (ui === 'fr' ? fr : en)
}
export function Books() {
  const t = useCopy()
  const [book, choose] = useState<number | null>(null),
    [page, set] = useState(0),
    [translation, show] = useState(false)
  const x = useRef(0)
  if (book === null)
    return (
      <div className="play-sheet">
        {books.map((b, i) => (
          <button className="book-cover" key={b.id} onClick={() => choose(i)}>
            <img src={images['./books/' + b.pages[0]!.art + '.jpg']} alt="" />
            {b.title}
          </button>
        ))}
      </div>
    )
  const story = books[book]!,
    p = story.pages[page]!,
    last = story.pages.length - 1
  function turn(next: number) {
    if (next < 0 || next > last) return
    if (next === last) activity('book')
    set(next)
    show(false)
  }
  return (
    <article
      className="play-sheet book-page"
      onTouchStart={(e) => (x.current = e.touches[0]!.clientX)}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0]!.clientX - x.current
        if (Math.abs(dx) > 65) turn(page - Math.sign(dx))
      }}
    >
      <button
        onClick={() => {
          choose(null)
          set(0)
          show(false)
        }}
      >
        {t('All stories', 'Tous les livres')}
      </button>
      <h2>{story.title}</h2>
      <img src={images['./books/' + p.art + '.jpg']} alt="" />
      <p lang="ln">{p.ln}</p>
      <details key={page} open={translation} onToggle={(e) => show(e.currentTarget.open)}>
        <summary>{t('Translation', 'Traduction')}</summary>
        {t(p.en, p.fr)}
      </details>
      <div>
        <button disabled={!page} onClick={() => turn(page - 1)}>
          ←
        </button>{' '}
        {page + 1} / {last + 1}{' '}
        <button onClick={() => turn(page === last ? 0 : page + 1)}>{page === last ? '↻' : '→'}</button>
      </div>
    </article>
  )
}

export function Phrasebook({ words, storage }: { words: Word[]; storage: string }) {
  const t = useCopy()
  const [saved, update] = useState<string[]>(() => {
    try {
      const old = JSON.parse(localStorage.getItem(storage) || '[]')
      return Array.isArray(old) ? old : []
    } catch {
      return []
    }
  })
  const [only, filter] = useState(false),
    [search, query] = useState('')
  const list = [...new Map(words.map((w) => [w.term, w])).values()].filter(
    (w) =>
      (!only || saved.includes(w.term)) &&
      (w.term + ' ' + w.fr + ' ' + w.en).toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <div className="play-sheet">
      <input
        type="search"
        aria-label={t('Search', 'Recherche')}
        placeholder={t('Search words or phrases', 'Cherche un mot ou une phrase')}
        value={search}
        onChange={(e) => query(e.target.value)}
      />
      <button aria-pressed={only} onClick={() => filter(!only)}>
        {only ? t('Show all', 'Tout voir') : t('Saved', 'Favoris') + ' (' + saved.length + ')'}
      </button>
      {!list.length && (
        <p>
          {t(
            'No matches. Use the star to save a phrase.',
            'Aucun résultat. Utilise l’étoile pour garder une phrase.',
          )}
        </p>
      )}
      {list.map((w) => (
        <div className="phrase-line" key={w.term}>
          <div>
            <strong>{w.term}</strong>
            <p>{t(w.en, w.fr)}</p>
          </div>
          {w.audio && <button onClick={() => playWord(w)}>{t('Listen', 'Écouter')}</button>}
          <button
            aria-label={t('Save ', 'Garder ') + w.term}
            aria-pressed={saved.includes(w.term)}
            onClick={() => {
              const found = saved.includes(w.term),
                next = found ? saved.filter((v) => v !== w.term) : saved.concat(w.term)
              update(next)
              if (!found) activity('phrase')
              try {
                localStorage.setItem(storage, JSON.stringify(next))
              } catch {
                /* memory only */
              }
            }}
          >
            {saved.includes(w.term) ? '★' : '☆'}
          </button>
        </div>
      ))}
    </div>
  )
}

export function Guess({ words }: { words: Word[] }) {
  const t = useCopy()
  const [deck, deal] = useState<Word[]>([]),
    [score, correct] = useState(0),
    [left, time] = useState(60),
    [seen, count] = useState(0)
  const current = deck[0]
  const running = !!current && left > 0
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => time((n) => Math.max(0, n - 1)), 1000)
    return () => clearInterval(timer)
  }, [running])
  function next(ok: boolean) {
    if (!current || !running) return
    if (ok) correct((n) => n + 1)
    actions.recordWord(game.get().lang, current.term, ok)
    if (deck.length === 1) activity('guess')
    count((n) => n + 1)
    deal(deck.slice(1))
  }
  return (
    <div className="play-sheet guess-game">
      {!running ? (
        <>
          {seen > 0 && (
            <h2>
              {score} / {seen}
            </h2>
          )}
          <h2>{t('Play with a friend', 'Joue à deux')}</h2>
          <p>
            {t(
              'Hold the screen facing your partner. They act out the word. Say it in the language you’re learning. You have one minute.',
              'Montre l’écran à ton partenaire. Il mime le mot. Dis-le dans la langue que tu apprends. Tu as une minute.',
            )}
          </p>
          <button
            className="btn"
            disabled={!words.length}
            onClick={() => {
              deal(shuffle(words).slice(0, 12))
              time(60)
              correct(0)
              count(0)
            }}
          >
            {t('Start', 'Commencer')}
          </button>
        </>
      ) : (
        <>
          <p>
            {left} s · {score} ★
          </p>
          <h2>{current.term}</h2>
          <p>{t(current.en, current.fr)}</p>
          <div>
            <button onClick={() => next(false)}>{t('Pass', 'Passer')}</button>{' '}
            <button className="btn" onClick={() => next(true)}>
              {t('Got it', 'Trouvé')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
const lines = [
  ['mbote', 'Mbote', 'Hello', 'Bonjour'],
  ['sangonini', 'Sango nini?', 'What’s new?', 'Quoi de neuf ?'],
  ['ozalimalamu', 'Ozali malamu?', 'Are you well?', 'Tu vas bien ?'],
  ['nazalimalamu', 'Nazali malamu', 'I’m well', 'Je vais bien'],
  ['matondo', 'Matondo', 'Thank you', 'Merci'],
  ['nayokite', 'Nayoki te', 'I don’t understand', 'Je ne comprends pas'],
  ['lobamalembe', 'Lobá malɛmbɛ', 'Speak slowly', 'Parle lentement'],
  ['tikalamalamu', 'Tikalá malamu', 'Stay well', 'Porte-toi bien'],
  ['kendemalamu', 'Kendé malamu', 'Go well', 'Bon voyage'],
] as const
export function Beats({ radio }: { radio: boolean }) {
  const t = useCopy(),
    [track, set] = useState(0),
    [line, cue] = useState(-1),
    [playing, play] = useState(false)
  const beat = useRef<HTMLAudioElement>(null),
    voice = useRef<HTMLAudioElement>(null)
  const [error, fail] = useState(false)
  function say(i: number) {
    const v = voice.current!
    cue(i)
    v.src = audio['./sound/radio_' + lines[i]![0] + '.mp3']!
    void v.play().catch(() => {
      fail(true)
      play(false)
    })
  }
  function stop() {
    beat.current?.pause()
    voice.current?.pause()
    play(false)
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  useEffect(() => {
    if (!playing || !radio) return
    const timer = setInterval(() => cue((i) => (i + 1) % lines.length), 4400)
    return () => clearInterval(timer)
  }, [playing, radio])
  useEffect(() => {
    if (radio && playing && line >= 0) {
      say(line)
      if (line === lines.length - 1) activity('radio')
    }
  }, [line, playing])
  const w = lines[line]
  return (
    <div className="play-sheet beat-room">
      <audio ref={beat} loop preload="none" />
      <audio ref={voice} />
      <h2>{w ? w[1] : t('Lingala with Kapi', 'Le lingala avec Kapi')}</h2>
      <p>{w ? t(w[2], w[3]) : t('Listen and repeat each line.', 'Écoute et répète chaque phrase.')}</p>
      {!radio && (
        <div>
          {Array.from({ length: 5 }, (_, i) => (
            <button
              key={i}
              aria-pressed={i === track}
              onClick={() => {
                stop()
                set(i)
              }}
            >
              {t('Beat', 'Son')} {i + 1}
            </button>
          ))}
        </div>
      )}
      <button
        className="btn"
        onClick={() => {
          if (playing) return stop()
          fail(false)
          const b = beat.current!
          b.src = audio['./sound/kapi_beat_' + track + '.mp3']!
          b.volume = 0.21
          void b.play().catch(() => {
            fail(true)
            stop()
          })
          if (radio) cue(0)
          play(true)
        }}
      >
        {playing ? t('Stop', 'Arrêter') : t('Play', 'Écouter')}
      </button>
      {error && <p role="alert">{t('Audio unavailable. Try again.', 'Son indisponible. Réessaie.')}</p>}
      {radio ? (
        <button disabled={!w} onClick={() => say(line)}>
          {t('Repeat', 'Répéter')}
        </button>
      ) : (
        <div className="beat-pads">
          {lines.map(([key, label], i) => (
            <button
              key={key}
              aria-pressed={line === i}
              onClick={() => {
                say(i)
                if (playing) activity('beats')
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
