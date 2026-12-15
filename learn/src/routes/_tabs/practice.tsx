import { createFileRoute, Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-store'
import { useState, useEffect, useRef } from 'react'
import { KapiSpeak } from '../../components/KapiSpeak'
import { Rail } from '../../components/Rail'
import { reviewWords, unitUnlocked, unlockedWords } from '../../game/rules'
import { game } from '../../game/store'
import { useNow, useUnits } from '../../hooks'
import { useT } from '../../i18n/useT'
import { meQuery } from '../../account/api'
import { musicVoice } from '../../audio/music'
import { Arcade } from '../../practice/Arcade'
import { embedded } from '../../practice/deck'
import { Beats, Books, Guess, Phrasebook } from '../../practice/Activities'
import { LeagueView } from '../../practice/LeagueView'
import { KapiChat } from '../../practice/KapiChat'
import { digest } from '../../practice/league'
import '../../practice/practice.css'

export const Route = createFileRoute('/_tabs/practice')({ component: PracticePage })
const icons = import.meta.glob('../../practice/art/*.webp', { eager: true, import: 'default' }) as Record<
  string,
  string
>
const art = (name: string) => icons['../../practice/art/' + name + '.webp']
type Tile = { id: string; name: string; image: string; tone: string; hint?: string; disabled?: boolean }
function PracticePage() {
  const { ui, t } = useT(),
    tr = (a: string, b: string) => (ui === 'fr' ? b : a)
  const units = useUnits(),
    now = useNow(),
    s = useSelector(game, (s) => s)
  const pool = unlockedWords(s, units)
  const sentences = units
    .filter((_, i) => unitUnlocked(s, units, i))
    .flatMap((u) => u.sentences.map((w) => ({ ...w, term: w.answer })))
  const due = reviewWords(s, s.lang, pool, now).length
  const seen = Object.keys(s.words).some((k) => k.startsWith(s.lang + ':'))
  const listen = s.voice && pool.filter((w) => w.audio).length >= 4
  const [shelf, setShelf] = useState(0),
    [current, open] = useState<Tile | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const email = useQuery(meQuery).data?.learner?.email
  const owner = useQuery({ queryKey: ['practice-id', email], queryFn: () => digest(email || 'offline') }).data
  const lingala = s.lang === 'ln'
  const pilot = useQuery({
    queryKey: ['kapi-available', email],
    enabled: lingala && !!email,
    queryFn: async () => {
      const r = await fetch('/api/learn/kapi')
      return r.ok && (await r.json()).available === true
    },
  })
  const tile = (
    id: string,
    name: string,
    image = id,
    tone = 'mint',
    hint?: string,
    disabled = false,
  ): Tile => ({ id, name, image, tone, hint, disabled })
  const league = tile('league', tr('League', 'Ligue'), 'cup', 'gold')
  const radio = tile('radio', 'Kapi Radio')
  const shelves = [
    [
      tile('gems', 'Gem Quest', 'gemquest', 'gold'),
      tile('runner', 'Kapi Run'),
      tile('heritage', tr('History & culture', 'Histoire et cultures'), 'books', 'lilac'),
      tile('academy', tr('Mandombe Academy', 'Académie Mandombe'), 'mandombe', 'blue'),
      tile('river', tr('Congo River', 'Fleuve Congo'), 'river', 'blue'),
      tile('wires', tr('Word Wires', 'Mots reliés'), 'wires', 'peach'),
      tile('hunt', tr('Word hunt', 'Mots mêlés')),
      tile('map', tr('Congo map', 'Carte du Congo'), 'map', 'blue'),
      ...(lingala ? [tile('market', tr('Count & colour', 'Chiffres et couleurs'), 'numbers', 'gold')] : []),
      tile('guess', tr('Guess the word', 'Devine le mot'), 'guess', 'lilac'),
    ],
    [
      ...(lingala
        ? [
            ...(pilot.data ? [tile('chat', tr('Talk with Kapi', 'Parle avec Kapi'), 'call', 'mint')] : []),
            tile('beats', 'Kapi Beats', 'radio', 'gold'),
          ]
        : []),
      tile(
        'listen',
        t('listening'),
        'listen',
        'lilac',
        listen ? t('listeningText') : t('listeningUnavailable'),
        !listen,
      ),
      ...(lingala ? [tile('books', tr('Storybooks', 'Livres illustrés'), 'books', 'peach')] : []),
      tile('story', t('storyGame'), 'books', 'blue', t('storyGameText')),
    ],
    [
      tile(
        'review',
        t('smartReview'),
        'review',
        'mint',
        seen ? t('smartReviewText', { n: due }) : t('smartReviewNone'),
        !seen,
      ),
      tile(
        'phrase',
        tr('My phrasebook', 'Mon carnet'),
        'phrase',
        'blue',
        tr('Save words and sentences from your lessons.', 'Garde les mots et phrases de tes leçons.'),
      ),
    ],
  ]
  useEffect(() => {
    if (!current) return
    const el = dialog.current!
    el.showModal()
    musicVoice(true)
    return () => {
      el.close()
      musicVoice(false)
    }
  }, [current])
  const id = current?.id || '',
    storage = 'cl.play.' + owner + '.' + s.lang + '.' + id
  const back = () => open(null)
  function item(x: Tile) {
    const inner = (
      <>
        <img alt="" src={art(x.image)} />
        <span>
          {x.name}
          {x.hint && <small>{x.hint}</small>}
        </span>
      </>
    )
    const cls = 'practice-tile ' + x.tone
    if (x.id === 'hunt' || x.id === 'story' || x.id === 'map')
      return (
        <Link
          key={x.id}
          className={cls}
          to={x.id === 'hunt' ? '/practice/puzzle' : x.id === 'story' ? '/story' : '/map'}
        >
          {inner}
        </Link>
      )
    if (x.id === 'review' || x.id === 'listen')
      return (
        <Link key={x.id} className={cls} to="/session" search={{ mode: x.id }} disabled={x.disabled}>
          {inner}
        </Link>
      )
    return (
      <button className={cls} key={x.id} onClick={() => open(x)}>
        {inner}
      </button>
    )
  }
  return (
    <div className="page">
      <div className="practice-room">
        <header>
          <h1>{t('practiceTitle')}</h1>
          {email && ['ln', 'sw'].includes(s.lang) && (
            <button className="practice-league" onClick={() => open(league)}>
              <img src={art('cup')} alt="" />
              {league.name}
            </button>
          )}
        </header>
        {lingala && (
          <button className="radio-banner" onClick={() => open(radio)}>
            <img src={art('kinshasa')} alt="" />
            <span>
              Kapi Radio<small>{tr('Listen in Lingala', 'Écoute en lingala')}</small>
            </span>
            <b aria-hidden="true">▶</b>
          </button>
        )}
        <div className="practice-tabs">
          {[tr('Games', 'Jeux'), tr('Listen & speak', 'Écouter et parler'), tr('My words', 'Mes mots')].map(
            (name, i) => (
              <button key={i} aria-pressed={shelf === i} onClick={() => setShelf(i)}>
                {name}
              </button>
            ),
          )}
        </div>
        {shelf === 1 && lingala && <KapiSpeak words={pool} />}
        <div className={'practice-grid ' + (shelf ? 'detailed' : '')}>{shelves[shelf]!.map(item)}</div>
        {current && (
          <dialog className="practice-dialog" aria-label={current.name} ref={dialog} onCancel={back}>
            <header>
              <button onClick={back} aria-label={t('practiceTitle')}>
                ‹ {t('practiceTitle')}
              </button>
              <strong>{current.name}</strong>
              <span>{s.xp} XP</span>
            </header>
            {embedded.includes(id) && owner && (
              <Arcade id={id} title={current.name} storage={storage} close={back} />
            )}
            {id === 'league' && <LeagueView />}
            {id === 'chat' && <KapiChat />}
            {id === 'guess' && <Guess words={pool} />}
            {id === 'phrase' && owner && <Phrasebook words={[...pool, ...sentences]} storage={storage} />}
            {id === 'books' && <Books />}
            {(id === 'beats' || id === 'radio') && <Beats radio={id === 'radio'} />}
          </dialog>
        )}
      </div>
      <Rail />
    </div>
  )
}
