import { createFileRoute, Link } from '@tanstack/react-router'
import { KapiSpeak } from '../../components/KapiSpeak'
import { Rail } from '../../components/Rail'
import { usePractice, type Tile } from '../../practice/usePractice'
import '../../practice/practice.css'

export const Route = createFileRoute('/_tabs/practice')({
  validateSearch: (search): { shelf?: number } =>
    search.shelf === 1 || search.shelf === 2 ? { shelf: search.shelf } : {},
  component: PracticePage,
})
const icons = import.meta.glob('../../practice/art/*.{webp,svg}', { eager: true, import: 'default' }) as Record<
  string,
  string
>
const art = (name: string) => icons['../../practice/art/' + name + '.webp'] ?? icons['../../practice/art/' + name + '.svg']
function PracticePage() {
  const { t, tr, pool, lingala, league, radio, shelves, canJoin } = usePractice()
  const { shelf = 0 } = Route.useSearch()
  const navigate = Route.useNavigate()
  const setShelf = (i: number) =>
    navigate({ search: i ? { shelf: i } : {}, replace: true, resetScroll: false })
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
      <Link
        className={cls}
        key={x.id}
        to="/play/$activity"
        params={{ activity: x.id }}
        state={{ fromPractice: true }}
      >
        {inner}
      </Link>
    )
  }
  return (
    <div className="page">
      <div className="practice-room">
        <header>
          <h1>{t('practiceTitle')}</h1>
          {canJoin && (
            <Link
              className="practice-league"
              to="/play/$activity"
              params={{ activity: league.id }}
              state={{ fromPractice: true }}
            >
              <img src={art('cup')} alt="" />
              {league.name}
            </Link>
          )}
        </header>
        {lingala && (
          <Link
            className="radio-banner"
            to="/play/$activity"
            params={{ activity: radio.id }}
            state={{ fromPractice: true }}
          >
            <img src={art('kinshasa')} alt="" />
            <span>
              Kapi Radio<small>{tr('Listen in Lingala', 'Écoute en lingala')}</small>
            </span>
            <b aria-hidden="true">▶</b>
          </Link>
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
      </div>
      <Rail />
    </div>
  )
}
