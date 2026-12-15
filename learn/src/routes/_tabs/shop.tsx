import { createFileRoute, Link } from '@tanstack/react-router'
import { useSelector } from '@tanstack/react-store'
import { buzz, sfx } from '../../audio/sfx'
import { Rail } from '../../components/Rail'
import { Num } from '../../components/Stats'
import { Badge, RewardScene } from '../../rewards/Rewards'
import refill from '../../rewards/art/practice_refill.png'
import ice from '../../rewards/art/practice_ice.png'
import boost from '../../rewards/art/practice_boost.png'
import { MAX_FREEZES, MAX_HEARTS, PRICES } from '../../game/state'
import { canBuy, syncHearts, type ShopItem } from '../../game/rules'
import { actions, game } from '../../game/store'
import { useNow } from '../../hooks'
import { useT } from '../../i18n/useT'

export const Route = createFileRoute('/_tabs/shop')({ component: ShopPage })
function ShopPage() {
  const { t, ui } = useT()
  const fr = ui === 'fr'
  useNow(15000)
  const now = Date.now()
  const s = syncHearts(
    useSelector(game, (s) => s),
    now,
  )
  const boostMin = Math.ceil((s.doubleXpUntil - now) / 60000)
  const heartMin = s.heartsRefillAt ? Math.max(1, Math.ceil((s.heartsRefillAt - now) / 60000)) : 0
  const full = s.hearts >= MAX_HEARTS
  const items: { id: ShopItem; art: string; tone: string; title: string; text: string; full: boolean }[] = [
    {
      id: 'refill',
      art: refill,
      tone: 'peach',
      title: t('refillHearts'),
      text: full ? t('heartsFull') : t('refillHeartsText') + ' ' + t('nextHeartIn', { min: heartMin }),
      full,
    },
    {
      id: 'freeze',
      art: ice,
      tone: 'blue',
      title: t('streakFreeze'),
      text: t('streakFreezeText', { n: s.freezes, max: MAX_FREEZES }),
      full: s.freezes >= MAX_FREEZES,
    },
    {
      id: 'doubleXp',
      art: boost,
      tone: 'gold',
      title: t('doubleXp'),
      text: boostMin > 0 ? t('doubleXpActive', { min: boostMin }) : t('doubleXpText'),
      full: boostMin > 0,
    },
  ]
  return (
    <div className="page">
      <div className="app-pane">
        <header>
          <h1>{t('shopTitle')}</h1>
        </header>
        <RewardScene
          kind="shop"
          title={
            <>
              <Num value={s.gems} /> {fr ? 'gemmes' : 'gems'}
            </>
          }
        >
          <Link to="/quests">{fr ? 'Gagne des gemmes avec les quêtes.' : 'Earn gems from quests.'}</Link>
        </RewardScene>
        {items.map(({ id, art, tone, title, text, full }) => {
          const owned = id === 'doubleXp' ? (fr ? 'Actif' : 'Active') : t('owned')
          const price = PRICES[id],
            missing = price - s.gems
          return (
            <section key={id} className={'app-tile reward-row power-up ' + tone}>
              <img src={art} alt="" />
              <div>
                <h2>{title}</h2>
                <p>{text}</p>
                {!full && missing > 0 && (
                  <small>{fr ? 'Il manque ' + missing + ' gemmes' : missing + ' more gems needed'}</small>
                )}
              </div>
              <button
                className="gem-action"
                disabled={!canBuy(s, id, now)}
                aria-label={
                  full
                    ? title + ' · ' + owned
                    : fr
                      ? 'Acheter ' + title + ' pour ' + price + ' gemmes'
                      : 'Buy ' + title + ' for ' + price + ' gems'
                }
                onClick={() => {
                  actions.buy(id)
                  sfx(id === 'refill' ? 'heart' : 'coin')
                  buzz(20)
                }}
              >
                {full ? (
                  owned
                ) : (
                  <>
                    <Badge name="gem" size={20} />
                    {price}
                  </>
                )}
              </button>
            </section>
          )
        })}
      </div>
      <Rail />
    </div>
  )
}
