import { createFileRoute } from '@tanstack/react-router'
import { useSelector } from '@tanstack/react-store'
import { buzz, sfx } from '../../audio/sfx'
import { flyGems } from '../../components/fx'
import { DailyGoalCard, QUEST_ART, QUEST_LABEL as LABEL, StreakCard } from '../../components/Rail'
import { Stats } from '../../components/Stats'
import { Badge, RewardScene } from '../../rewards/Rewards'
import { dayKey } from '../../game/state'
import { dailyQuests } from '../../game/rules'
import { actions, game } from '../../game/store'
import { useT } from '../../i18n/useT'
import { useNow } from '../../hooks'

export const Route = createFileRoute('/_tabs/quests')({ component: QuestsPage })

function QuestsPage() {
  const { t, ui } = useT()
  const fr = ui === 'fr'
  const s = useSelector(game, (s) => s)
  const today = dayKey(new Date(useNow()))
  const claimed = s.daily.day === today ? s.daily.claimed : []
  const quests = dailyQuests(s, today)
  const done = quests.filter((q) => q.value >= q.goal)
  const ready = done.reduce((sum, q) => sum + (claimed.includes(q.id) ? 0 : q.reward), 0)
  const remaining = quests.length - done.length
  return (
    <div className="page">
      <div className="app-pane">
        <header>
          <h1>{t('quests')}</h1>
          <span>{fr ? 'Aujourd’hui' : 'Today'}</span>
        </header>
        <RewardScene
          kind="quests"
          title={fr ? done.length + ' sur ' + quests.length : done.length + ' of ' + quests.length}
        >
          {ready
            ? fr
              ? ready + ' gemmes à récupérer'
              : ready + ' gems to claim'
            : done.length === quests.length
              ? fr
                ? 'À demain !'
                : 'All done for today!'
              : fr
                ? remaining === 1
                  ? 'Encore une quête'
                  : remaining + ' quêtes restantes'
                : remaining === 1
                  ? 'One quest left'
                  : remaining + ' quests left'}
        </RewardScene>
        {quests.map((q) => {
          const complete = q.value >= q.goal,
            paid = claimed.includes(q.id)
          const title = t(LABEL[q.id], { n: q.goal }),
            value = Math.min(q.value, q.goal)
          const reward = (
            <>
              <Badge name="gem" size={20} />+{q.reward}
            </>
          )
          return (
            <section key={q.id} className={'reward-row app-tile ' + (paid ? 'mint' : complete ? 'gold' : '')}>
              <Badge name={QUEST_ART[q.id]} size={39} />
              <div>
                <h2>{title}</h2>
                <div className="meter-row">
                  <div
                    className="meter"
                    role="progressbar"
                    aria-label={title}
                    aria-valuemin={0}
                    aria-valuemax={q.goal}
                    aria-valuenow={value}
                  >
                    <span
                      style={{
                        width: (value / q.goal) * 100 + '%',
                        backgroundColor: complete ? '#199966' : '#7546ba',
                      }}
                    />
                  </div>
                  <span>
                    {value}/{q.goal}
                  </span>
                </div>
              </div>
              {paid ? (
                <span role="img" aria-label={t('claimed')} className="paid">
                  ✓
                </span>
              ) : complete ? (
                <button
                  className="gem-action claim"
                  aria-label={fr ? 'Récupérer ' + q.reward + ' gemmes' : 'Claim ' + q.reward + ' gems'}
                  onClick={(e) => {
                    actions.claimQuest(q.id)
                    sfx('coin')
                    buzz(20)
                    flyGems(e.currentTarget, 6)
                  }}
                >
                  {reward}
                </button>
              ) : (
                <span className="gem-value">{reward}</span>
              )}
            </section>
          )
        })}
        <p className="reward-note">{t('questsReset')}</p>
      </div>
      <aside className="rail">
        <Stats />
        <StreakCard />
        <DailyGoalCard />
      </aside>
    </div>
  )
}
