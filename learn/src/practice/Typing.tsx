import { useEffect, useReducer, useRef, useState } from 'react'
import { useUnits } from '../hooks'
import { actions, game } from '../game/store'
import type { Word } from '../content/types'
import { normalize } from '../game/grading'
import { sample, shuffle } from '../game/random'
import { unitUnlocked } from '../game/rules'
import {
  accuracy,
  average,
  hintKey,
  isClean,
  layoutFrom,
  letterAt,
  lettersIn,
  newRound,
  nudge,
  ROWS,
  speedNow,
  starsOf,
  typeKey,
  typingLevels,
  type Layout,
  type Round,
} from '../game/typing'
import { buzz, sfx } from '../audio/sfx'
import { hasVoice, playWord } from '../audio/voice'
import { activity } from './league'
import okapi from './okapi-jump.webp'
import './typing.css'

/** Kept on this device, for each learner and language. */
interface Saved {
  level: number
  stars: Record<string, number>
  best: number
  helps: number
}
interface Quiz {
  word: Word
  options: string[]
  right: string
  picked?: string
}
interface Table {
  phase: 'ready' | 'play' | 'pause' | 'won' | 'lost'
  round: Round
  words: Word[]
  level: number
  /** Seconds of play so far, and seconds given by helps. */
  used: number
  extra: number
  speed: number
  counted: number
  cleans: number
  bestCleans: number
  keys: Record<string, 'good' | 'bad'>
  shake: number
  cheer: { text: string; id: number }
  quiz?: Quiz
  record?: boolean
}
const LAYOUT = 'cl.keyboard'

function load(key: string): Saved {
  const fresh = { level: 1, stars: {}, best: 0, helps: 2 }
  try {
    const v = JSON.parse(localStorage.getItem(key) || '{}')
    const n = (x: unknown, or: number, max: number) => (Number.isInteger(x) && (x as number) >= 0 ? Math.min(max, x as number) : or)
    return { level: Math.max(1, n(v.level, 1, 9999)), stars: v.stars && typeof v.stars === 'object' ? v.stars : {}, best: n(v.best, 0, 400), helps: n(v.helps, 2, 9) }
  } catch {
    return fresh
  }
}

export function Typing({ storage }: { storage: string }) {
  const units = useUnits()
  const { ui, lang } = game.get()
  const tr = (en: string, fr: string) => (ui === 'fr' ? fr : en)
  // Someone learning English in English reads the French, and the other way round.
  const sense = (w: Word) => (lang === ui ? (ui === 'en' ? w.fr : w.en) : ui === 'en' && w.en ? w.en : w.fr)
  const [, draw] = useReducer((n: number) => n + 1, 0)
  const [saved, setSaved] = useState(() => load(storage))
  const [touch] = useState(() => matchMedia('(pointer: coarse)').matches)
  const [layout, setLayout] = useState<Layout>(() => {
    let kept: string | null = null
    try {
      kept = localStorage.getItem(LAYOUT)
    } catch {
      /* Storage is blocked. Guess from the language. */
    }
    return kept === 'azerty' || kept === 'qwertz' || kept === 'qwerty' ? kept : /^fr(-(FR|BE))?$/.test(navigator.language) ? 'azerty' : /^de/.test(navigator.language) ? 'qwertz' : 'qwerty'
  })
  // Levels are cut once per visit, so finishing a lesson elsewhere never moves the words under a round.
  const [levels] = useState(() => typingLevels(units.filter((_, i) => unitUnlocked(game.get(), units, i)), sense))
  const deal = (level: number): Table | null => {
    const words = levels[(level - 1) % levels.length]
    return words ? { phase: 'ready', round: newRound(words, level, touch), words, level, used: 0, extra: 0, speed: 0, counted: -1, cleans: 0, bestCleans: 0, keys: {}, shake: 0, cheer: { text: '', id: 0 } } : null
  }
  const table = useRef<Table | null>(null)
  table.current ??= deal(saved.level)
  const t = table.current
  const primary = useRef<HTMLButtonElement>(null)

  function keep(next: Partial<Saved>) {
    setSaved((old) => {
      const now = { ...old, ...next }
      try {
        localStorage.setItem(storage, JSON.stringify(now))
      } catch {
        /* Private windows may refuse. The round still counts for this visit. */
      }
      return now
    })
  }
  const shout = (g: Table, text: string) => (g.cheer = { text, id: g.cheer.id + 1 })
  function begin(level: number) {
    table.current = deal(level)
    draw()
  }
  function start() {
    const g = table.current
    if (!g || (g.phase !== 'ready' && g.phase !== 'pause')) return
    const first = g.phase === 'ready'
    g.phase = 'play'
    sfx('pop')
    const item = g.round.items[g.round.index]
    if (first && item) playWord(item.word, false, true)
    draw()
  }
  function pause() {
    const g = table.current
    if (g?.phase !== 'play') return
    g.phase = 'pause'
    g.keys = {}
    draw()
  }
  function press(code: string, char: string) {
    const g = table.current
    if (g?.phase !== 'play') return
    const before = g.round.items[g.round.index]!
    const [round, outcome] = typeKey(g.round, char, g.used)
    g.round = round
    g.keys = { ...g.keys, [code]: outcome === 'wrong' ? 'bad' : 'good' }
    if (outcome === 'wrong') {
      g.cleans = 0
      g.shake++
      sfx('heart')
      buzz(25)
    } else if (outcome === 'right') {
      sfx('tap')
      if (round.row % 25 === 0) {
        shout(g, tr(`${round.row} in a row!`, `${round.row} à la suite !`))
        sfx('correct', round.row / 25)
      }
    } else if (outcome === 'word' || outcome === 'won') {
      const clean = isClean(before)
      g.cleans = clean ? g.cleans + 1 : 0
      g.bestCleans = Math.max(g.bestCleans, g.cleans)
      sfx('correct', Math.max(1, g.cleans))
      // Only typing a word from memory says something about knowing it. A first miss on a word never met is not held against anyone.
      if (before.hidden) {
        if (clean) actions.recordWord(lang, before.word.term, true)
        else if (before.opened.length > 1 && game.get().words[`${lang}:${before.word.term}`]) actions.recordWord(lang, before.word.term, false)
      }
      // Copied words are heard as they come up; remembered ones once they are typed.
      const next = round.items[round.index]
      if (before.hidden) {
        if (clean) shout(g, tr('By heart!', 'De mémoire !'))
        playWord(before.word, false, true)
      } else if (next?.hidden) shout(g, tr('Now from memory', 'Maintenant, de mémoire'))
      else if (next) playWord(next.word, false, true)
      if (outcome === 'won') finish(true)
    }
    draw()
  }
  function release(code: string) {
    const g = table.current
    if (!g?.keys[code]) return
    const { [code]: _, ...rest } = g.keys
    g.keys = rest
    draw()
  }
  function finish(won: boolean) {
    const g = table.current!
    g.phase = won ? 'won' : 'lost'
    g.keys = {}
    if (won) {
      const speed = average(g.round, g.used), stars = starsOf(g.round, g.used)
      g.record = saved.best > 0 && speed > saved.best
      keep({
        level: Math.max(saved.level, g.level + 1),
        best: Math.max(saved.best, speed),
        stars: { ...saved.stars, [g.level]: Math.max(saved.stars[g.level] ?? 0, stars) },
      })
      activity('typing')
      actions.completeSession({ kind: 'practice', mistakes: g.round.misses, bestCombo: g.bestCleans })
      sfx('complete')
      buzz([20, 40, 20])
    } else sfx('wrong')
    // Ask about a word that did not come easily, when there is one.
    const hard = g.round.items.filter((i) => i.hidden && i.opened.length).map((i) => i.word)
    const word = sample(hard.length ? hard : g.words, 1)[0]!
    const right = sense(word), others = new Map(levels.flat().map((w) => [normalize(sense(w)), sense(w)]))
    others.delete(normalize(right))
    if (others.size >= 2) g.quiz = { word, right, options: shuffle([right, ...sample([...others.values()], 2)]) }
  }
  function answer(option: string) {
    const g = table.current
    if (!g?.quiz || g.quiz.picked) return
    const ok = option === g.quiz.right
    g.quiz = { ...g.quiz, picked: option }
    actions.recordWord(lang, g.quiz.word.term, ok)
    if (ok) keep({ helps: Math.min(9, saved.helps + 1) })
    sfx(ok ? 'coin' : 'wrong')
    playWord(g.quiz.word, false, true)
    draw()
  }
  function help() {
    const g = table.current
    if (g?.phase !== 'play' || saved.helps < 1) return
    keep({ helps: saved.helps - 1 })
    g.extra += 8
    shout(g, tr('+8 seconds', '+8 secondes'))
    sfx('coin')
    draw()
  }

  // The keyboard is heard on the window, so there is no field to click and nothing to lose focus.
  const act = { press, release, start, pause, answer, begin, setLayout, layout }
  const latest = useRef(act)
  latest.current = act
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const g = table.current, a = latest.current
      if (!g || e.ctrlKey || e.metaKey || e.isComposing) return
      if (e.key === 'Escape' && g.phase === 'play') {
        e.preventDefault()
        return a.pause()
      }
      if (g.phase === 'won' || g.phase === 'lost') {
        const n = Number(e.key)
        if (g.quiz && !g.quiz.picked && n >= 1 && n <= g.quiz.options.length) a.answer(g.quiz.options[n - 1]!)
        return
      }
      if (g.phase !== 'play') {
        if (e.key === 'Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault()
          a.start()
        }
        return
      }
      if (e.key.length !== 1) {
        // Enter on a button left in focus must not press it in the middle of a word.
        if (e.key === 'Enter') e.preventDefault()
        return
      }
      e.preventDefault()
      if (e.repeat) return
      if (!e.altKey) {
        const found = layoutFrom(e.code, e.key, a.layout)
        if (found !== a.layout) {
          a.setLayout(found)
          try {
            localStorage.setItem(LAYOUT, found)
          } catch {
            /* Found again next time. */
          }
        }
      }
      a.press(e.code, e.key)
    }
    const up = (e: KeyboardEvent) => latest.current.release(e.code)
    const away = () => latest.current.pause()
    const hidden = () => document.hidden && away()
    // Ahead of the page's own listener, where Escape leaves the game.
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', away)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', away)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])

  // The clock starts with the first letter.
  const running = t?.phase === 'play' && t.round.hits + t.round.misses > 0
  const finishing = useRef(finish)
  finishing.current = finish
  useEffect(() => {
    if (!running) return
    let last = performance.now()
    const timer = setInterval(() => {
      const g = table.current!, now = performance.now()
      if (g.phase !== 'play') return
      g.used += Math.min(0.5, (now - last) / 1000)
      last = now
      g.speed += (speedNow(g.round, g.used) - g.speed) * 0.4
      const opened = nudge(g.round, g.used)
      if (opened !== g.round) {
        g.round = opened
        sfx('tick')
      }
      const left = g.round.limit + g.extra - g.used
      if (left <= 0) finishing.current(false)
      else if (left < 5 && g.counted !== Math.floor(left)) {
        g.counted = Math.floor(left)
        sfx('tick')
      }
      draw()
    }, 100)
    return () => clearInterval(timer)
  }, [running])
  const phase = t?.phase, answered = !!t?.quiz?.picked
  useEffect(() => {
    primary.current?.focus({ preventScroll: true })
  }, [phase, answered, t?.level])

  if (!t)
    return (
      <div className="play-sheet guess-game">
        <h2>{tr('Learn a few words first', 'Apprends d’abord quelques mots')}</h2>
        <p>{tr('This game opens with your first lesson words.', 'Ce jeu s’ouvre avec les mots de tes premières leçons.')}</p>
      </div>
    )

  const r = t.round, item = r.items[r.index], limit = r.limit + t.extra, left = Math.max(0, limit - t.used)
  const done = r.hits / lettersIn(r), time = Math.min(1, t.used / limit), seconds = Math.ceil(left)
  const hint = t.phase === 'play' ? hintKey(r) : null
  const top = Math.max(50, Math.ceil((r.star * 2) / 10) * 10), over = t.phase === 'won' || t.phase === 'lost'
  let passed = 0
  const stops = r.items.map((i) => (passed += i.cells.filter((c) => c.key).length) / lettersIn(r))
  const speed = Math.round(t.speed), stars = t.phase === 'won' ? starsOf(r, t.used) : 0

  return (
    <div className="typing" data-phase={t.phase}>
      <div className="ty-stats">
        <div className={'ty-dial' + (t.speed >= r.star ? ' quick' : '')} role="group" aria-label={tr(`Speed ${speed} words a minute, goal ${r.star}`, `Vitesse ${speed} mots par minute, but ${r.star}`)}>
          <Dial value={t.speed} top={top} star={r.star} />
          <span aria-hidden="true">
            <b>{speed}</b>
            <small>{tr('words/min', 'mots/min')}</small>
          </span>
        </div>
        <Stat label={tr('Time', 'Temps')} alarm={seconds <= 10} value={`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`} />
        <Stat label={tr('Accuracy', 'Justesse')} value={accuracy(r) + (ui === 'fr' ? ' %' : '%')} />
        <Stat label={tr('In a row', 'À la suite')} value={String(r.row)} extra />
        <div className="ty-tools">
          <button onClick={help} disabled={t.phase !== 'play' || !saved.helps} aria-label={tr(`Add 8 seconds, ${saved.helps} left`, `Ajouter 8 secondes, encore ${saved.helps}`)}>
            +8 s <i>{saved.helps}</i>
          </button>
          <button onClick={pause} disabled={t.phase !== 'play'} aria-label="Pause">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M6 4v12M14 4v12" />
            </svg>
          </button>
        </div>
      </div>

      <div className="ty-race" role="img" aria-label={tr(`${Math.round(done * 100)}% typed`, `${Math.round(done * 100)} % tapé`)}>
        <div className="ty-track">
          <i style={{ width: `${done * 100}%` }} />
          {stops.map((s, i) => (
            <u key={i} className={s <= done + 0.0001 ? 'on' : ''} style={{ left: `${s * 100}%` }} />
          ))}
          <span className={'ty-glass' + (time > done ? ' late' : '')} style={{ left: `${time * 100}%` }}>
            <svg viewBox="0 0 20 20">
              <path d="M5 3h10M5 17h10M6 3c0 4 3 5 4 7-1 2-4 3-4 7M14 3c0 4-3 5-4 7 1 2 4 3 4 7" />
            </svg>
          </span>
          <span
            className="ty-okapi"
            style={{ left: `${done * 100}%`, backgroundImage: `url(${okapi})`, backgroundPosition: t.speed < 1 ? '0 0' : `${((1 + (r.hits % 7)) % 4) * 33.333}% ${Math.floor((1 + (r.hits % 7)) / 4) * 50}%` }}
          />
        </div>
      </div>

      <div className="ty-card">
        {item && (
          <div key={r.index} className="ty-word">
            <p className={item.hidden ? 'memory' : ''}>{item.hidden ? tr('From memory', 'De mémoire') : tr('Type the word', 'Tape le mot')}</p>
            <h2>{sense(item.word)}</h2>
            <div key={t.shake} className={'ty-letters' + (t.shake ? ' shake' : '')} style={{ '--n': Math.max(5, item.cells.length) } as React.CSSProperties} aria-hidden="true">
              {item.cells.map((c, i) => (
                <span key={i} className={(i < r.at ? 'done' : i === r.at ? 'here' : '') + (c.key === ' ' ? ' space' : '') + (item.hidden && i >= r.at && c.key && c.key !== ' ' && !item.opened.includes(i) ? ' blank' : '')}>
                  {c.shown}
                </span>
              ))}
            </div>
          </div>
        )}
        <p className="ty-coming" aria-hidden="true">
          {r.items.slice(r.index + 1, r.index + 4).map((i, n) => (
            <span key={r.index + n}>{i.hidden ? sense(i.word) : i.word.term}</span>
          ))}
        </p>
        {t.cheer.text && t.phase === 'play' && (
          <b key={t.cheer.id} className="ty-cheer">
            {t.cheer.text}
          </b>
        )}
        <span className="ty-said" aria-live="polite">
          {t.phase === 'play' && item ? (item.hidden ? tr('From memory: ', 'De mémoire : ') + sense(item.word) : `${item.word.term}. ${sense(item.word)}`) : ''}
        </span>
      </div>

      <Keys layout={layout} next={hint} down={t.keys} space={tr('space', 'espace')} press={press} release={release} />

      {t.phase !== 'play' && (
        <div className="ty-cover">
          {t.phase === 'ready' && (
            <section className="ty-sheet" aria-labelledby="ty-title">
              <div className="ty-level">
                <button aria-label={tr('Previous level', 'Niveau précédent')} disabled={t.level < 2} onClick={() => begin(t.level - 1)}>
                  ‹
                </button>
                <span>
                  {tr('Level', 'Niveau')} {t.level}
                  <Stars n={saved.stars[t.level] ?? 0} />
                </span>
                <button aria-label={tr('Next level', 'Niveau suivant')} disabled={t.level >= saved.level} onClick={() => begin(t.level + 1)}>
                  ›
                </button>
              </div>
              <h2 id="ty-title">{tr('Ready to type?', 'Prêt à taper ?')}</h2>
              <p>
                {tr(
                  'Type each word while you read what it means. Then type them again from memory. The clock starts with your first letter.',
                  'Tape chaque mot en lisant son sens. Puis tape-les encore, de mémoire. Le chrono part à ta première lettre.',
                )}
              </p>
              <ul className="ty-words">
                {t.words.map((w) => (
                  <li key={w.term}>
                    {hasVoice(w) ? (
                      <button onClick={() => playWord(w)} aria-label={tr(`Hear ${w.term}: ${sense(w)}`, `Écouter ${w.term} : ${sense(w)}`)}>
                        <b>{w.term}</b> {sense(w)}
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                          <path d="M3 8v4h3l4 3V5L6 8zM13 7.5c1.3 1.5 1.3 3.500 0 5M15.5 5c2.6 3 2.6 7 0 10" />
                        </svg>
                      </button>
                    ) : (
                      <span>
                        <b>{w.term}</b> {sense(w)}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="ty-goals">
                {[tr('Finish in time', 'Finir à temps'), tr('92% accuracy', '92 % de justesse'), tr(`${r.star} words/min`, `${r.star} mots/min`)].map((g) => (
                  <span key={g}>★ {g}</span>
                ))}
              </p>
              <button ref={primary} className="btn" onClick={start}>
                {tr('Play', 'Jouer')}
              </button>
            </section>
          )}
          {t.phase === 'pause' && (
            <section className="ty-sheet" aria-labelledby="ty-title">
              <h2 id="ty-title">Pause</h2>
              <button ref={primary} className="btn" onClick={start}>
                {tr('Carry on', 'Reprendre')}
              </button>
              <button className="ty-plain" onClick={() => begin(t.level)}>
                {tr('Start again', 'Recommencer')}
              </button>
            </section>
          )}
          {over && (
            <section className="ty-sheet" aria-labelledby="ty-title">
              {t.phase === 'won' && <Stars n={stars} big />}
              <h2 id="ty-title">{t.phase === 'lost' ? tr('Time’s up', 'Le temps est écoulé') : stars === 3 ? tr('Perfect round!', 'Manche parfaite !') : tr('Well typed!', 'Bien tapé !')}</h2>
              <p>
                {tr(`${average(r, t.used)} words/min · ${accuracy(r)}% right`, `${average(r, t.used)} mots/min · ${accuracy(r)} % juste`)}
                {t.record ? tr(' · New record!', ' · Record !') : saved.best ? tr(` · Best ${saved.best}`, ` · Record ${saved.best}`) : ''}
              </p>
              {t.quiz && (
                <fieldset className="ty-quiz">
                  <legend>
                    {tr('What does this mean?', 'Que veut dire ce mot ?')} <b>{t.quiz.word.term}</b>
                  </legend>
                  {t.quiz.options.map((o, i) => (
                    <button key={o} disabled={!!t.quiz!.picked} className={t.quiz!.picked ? (o === t.quiz!.right ? 'right' : o === t.quiz!.picked ? 'miss' : '') : ''} onClick={() => answer(o)}>
                      {!touch && <kbd>{i + 1}</kbd>} {o}
                    </button>
                  ))}
                  <p role="status">
                    {t.quiz.picked
                      ? t.quiz.picked === t.quiz.right
                        ? tr('Right! You earned a +8 seconds.', 'Bravo ! Tu gagnes un +8 secondes.')
                        : tr(`${t.quiz.word.term} means “${t.quiz.right}”.`, `${t.quiz.word.term} veut dire « ${t.quiz.right} ».`)
                      : ''}
                  </p>
                </fieldset>
              )}
              {(!t.quiz || t.quiz.picked) && (
                <button ref={primary} className="btn" onClick={() => begin(t.phase === 'won' ? t.level + 1 : t.level)}>
                  {t.phase === 'won' ? tr('Next level', 'Niveau suivant') : tr('Try again', 'Réessayer')}
                </button>
              )}
              {t.phase === 'won' && (!t.quiz || t.quiz.picked) && (
                <button className="ty-plain" onClick={() => begin(t.level)}>
                  {tr('Play this level again', 'Rejouer ce niveau')}
                </button>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, alarm, extra }: { label: string; value: string; alarm?: boolean; extra?: boolean }) {
  return (
    <div className={'ty-stat' + (alarm ? ' alarm' : '') + (extra ? ' extra' : '')}>
      <small>{label}</small>
      <b>{value}</b>
    </div>
  )
}
function Stars({ n, big }: { n: number; big?: boolean }) {
  return (
    <span className={'ty-stars' + (big ? ' big' : '')} role="img" aria-label={`${n}/3`}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= n ? 'on' : ''}>
          ★
        </i>
      ))}
    </span>
  )
}
/** The needle reads the last few seconds; the star is the speed to reach. */
function Dial({ value, top, star }: { value: number; top: number; star: number }) {
  const part = Math.min(1, value / top), a = Math.PI * (1 + star / top)
  return (
    <svg viewBox="0 0 120 68" aria-hidden="true">
      <path className="ground" pathLength="100" d="M12 60a48 48 0 0 1 96 0" />
      <path className="fill" pathLength="100" strokeDasharray={`${part * 100} 200`} d="M12 60a48 48 0 0 1 96 0" />
      <text x={60 + Math.cos(a) * 48} y={60 + Math.sin(a) * 48 + 5}>
        ★
      </text>
      <path className="needle" style={{ transform: `rotate(${part * 180}deg)` }} d="M60 56 24 60l36 4z" />
      <circle cx="60" cy="60" r="6" />
    </svg>
  )
}
/** Carries the letters of the learner's own keyboard, sinks with it and lights the next key. On a phone, it is the keyboard. */
function Keys({ layout, next, down, space, press, release }: { layout: Layout; next: string | null; down: Table['keys']; space: string; press: (code: string, char: string) => void; release: (code: string) => void }) {
  const cap = (code: string, char: string) => (
    <button
      key={code}
      tabIndex={-1}
      aria-label={char === ' ' ? space : char}
      className={(down[code] ?? (next === char ? 'next' : '')) + (char === ' ' ? ' space' : '') + (code === 'KeyF' || code === 'KeyJ' ? ' bump' : '')}
      onPointerDown={(e) => {
        e.preventDefault()
        // A finger that slides off still lets the key up.
        e.currentTarget.setPointerCapture?.(e.pointerId)
        press(code, char)
      }}
      onPointerUp={() => release(code)}
      onPointerCancel={() => release(code)}
      onClick={(e) => {
        // Screen readers click without a pointer.
        if (e.detail) return
        press(code, char)
        setTimeout(() => release(code), 120)
      }}
    >
      <span>{char === ' ' ? space : char.toUpperCase()}</span>
    </button>
  )
  return (
    <div className="ty-keys" role="group" aria-label={space === 'space' ? 'Keyboard' : 'Clavier'}>
      {ROWS.map((row, i) => (
        <div key={i}>
          {row.map((code) => {
            const char = letterAt(layout, code)
            return char && cap(code, char)
          })}
        </div>
      ))}
      <div>{cap('Space', ' ')}</div>
    </div>
  )
}
