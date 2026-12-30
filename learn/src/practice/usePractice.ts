import { useQuery } from '@tanstack/react-query'
import { useSelector } from '@tanstack/react-store'
import { reviewWords, unitUnlocked, unlockedWords } from '../game/rules'
import { game } from '../game/store'
import { useNow, useUnits } from '../hooks'
import { useT } from '../i18n/useT'
import { meQuery } from '../account/api'
export type Tile = {
  id: string
  name: string
  image: string
  tone: string
  hint?: string
  disabled?: boolean
}
export function usePractice() {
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
  const email = useQuery(meQuery).data?.learner?.email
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
  const speak = tile('speak', tr('Speak with Kapi', 'Parle avec Kapi'))
  const shelves = [
    [
      tile('gems', 'Gem Quest', 'gemquest', 'gold'),
      tile('runner', 'Kapi Run'),
      tile('heritage', tr('History & culture', 'Histoire et cultures'), 'books', 'lilac'),
      tile('academy', tr('Mandombe Academy', 'Académie Mandombe'), 'mandombe', 'blue'),
      tile('river', tr('Congo River', 'Fleuve Congo'), 'river', 'blue'),
      tile('typing', tr('Quick Fingers', 'Doigts rapides'), 'typing', 'lilac'),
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

  const canJoin = !!email && ['ln', 'sw'].includes(s.lang)
  const activities = [
    ...shelves.flat(),
    ...(canJoin ? [league] : []),
    ...(lingala ? [radio] : []),
    ...(lingala && pool.some((w) => w.audio) ? [speak] : []),
  ]
  return { t, tr, s, pool, sentences, email, lingala, pilot, league, radio, shelves, canJoin, activities }
}
