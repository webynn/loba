import { createFileRoute, useRouter, useLocation, Navigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { requireLearner } from '../account/guard'
import { catalogQuery, languageOrFirst } from '../content/curriculum'
import { game, actions } from '../game/store'
import { SpeakingPage } from '../components/KapiSpeak'
import { usePractice } from '../practice/usePractice'
import { Arcade } from '../practice/Arcade'
import { Typing } from '../practice/Typing'
import { embedded } from '../practice/deck'
import { Beats, Books, Guess, Phrasebook } from '../practice/Activities'
import { LeagueView } from '../practice/LeagueView'
import { KapiChat } from '../practice/KapiChat'
import { digest } from '../practice/league'
import '../practice/practice.css'

declare module '@tanstack/react-router' {
  interface HistoryState {
    fromPractice?: boolean
  }
}
export const Route = createFileRoute('/play/$activity')({
  beforeLoad: async ({ context }) => {
    await requireLearner(context.queryClient)
    const code = languageOrFirst(await context.queryClient.ensureQueryData(catalogQuery), game.get().lang)
    if (code !== game.get().lang) actions.setLang(code)
  },
  component: Play,
})
function Play() {
  const { activity: id } = Route.useParams()
  const { t, tr, s, pool, sentences, email, pilot, activities } = usePractice()
  const router = useRouter()
  const fromPractice = useLocation({ select: (l) => l.state.fromPractice })
  const current = activities.find((x) => x.id === id)
  const arcade = embedded.includes(id)
  const owner = useQuery({
    queryKey: ['practice-id', email],
    queryFn: () => digest(email || 'offline'),
    enabled: arcade || id === 'phrase' || id === 'typing',
    retry: false,
  })
  const storage = 'cl.play.' + owner.data + '.' + s.lang + '.' + id
  function back() {
    if (fromPractice) router.history.back()
    else void router.navigate({ to: '/practice', replace: true })
  }
  useEffect(() => {
    const before = document.title
    if (current) document.title = current.name + ' · CongoLingo'
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) back()
    }
    window.addEventListener('keydown', handler)
    return () => {
      document.title = before
      window.removeEventListener('keydown', handler)
    }
  }, [current?.name, fromPractice])
  if (id === 'chat' && pilot.isLoading)
    return (
      <main className="center-screen" role="status">
        <span className="spinner" />
      </main>
    )
  if (!current || ['review', 'listen', 'hunt', 'story', 'map'].includes(id))
    return <Navigate to="/practice" replace />
  const standalone = arcade || id === 'speak'
  return (
    <main key={id} aria-label={current.name} className={'practice-screen' + (standalone ? ' immersive' : '')}>
      {!standalone && (
        <header>
          <button onClick={back}>‹ {t('practiceTitle')}</button>
          <h1>{current.name}</h1>
          <span>{s.xp} XP</span>
        </header>
      )}
      {(arcade || id === 'phrase' || id === 'typing') && !owner.data && (
        <div className="center-screen">
          {owner.isError ? (
            <p role="alert">
              {tr('Open the site over HTTPS to play.', 'Ouvre le site en HTTPS pour jouer.')}
            </p>
          ) : (
            <span role="status" className="spinner" />
          )}
          <button className="btn" onClick={back}>
            {t('practiceTitle')}
          </button>
        </div>
      )}
      {arcade && owner.data && <Arcade id={id} title={current.name} storage={storage} close={back} />}
      {id === 'speak' && <SpeakingPage words={pool} title={current.name} close={back} />}
      {id === 'league' && <LeagueView />}
      {id === 'chat' && <KapiChat />}
      {id === 'guess' && <Guess words={pool} />}
      {id === 'phrase' && owner.data && <Phrasebook words={[...pool, ...sentences]} storage={storage} />}
      {id === 'typing' && owner.data && <Typing key={storage} storage={storage} />}
      {id === 'books' && <Books />}
      {(id === 'beats' || id === 'radio') && <Beats radio={id === 'radio'} />}
    </main>
  )
}
