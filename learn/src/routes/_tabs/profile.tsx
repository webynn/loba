import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { AccountError, deleteAccount, logout, meQuery, rename, type Me } from '../../account/api'
import { GoogleSignIn } from '../../account/GoogleSignIn'
import { forgetDevice } from '../../account/sync'
import { useLanguages } from '../../hooks'
import { useSelector } from '@tanstack/react-store'
import { useState, useSyncExternalStore } from 'react'
import { musicEnabled, subscribeMusic, toggleMusic } from '../../audio/music'
import { Badge, type BadgeName } from '../../rewards/Rewards'
import { Week } from '../../components/Week'
import { Modal } from '../../components/Modal'
import { Loba } from '../../components/Loba'
import { DailyGoalCard, QuestsPreview } from '../../components/Rail'
import { Stats } from '../../components/Stats'
import { AVATARS, dayKey, GOALS } from '../../game/state'
import { visibleStreak, wordsLearned } from '../../game/rules'
import { actions, game } from '../../game/store'
import { useT } from '../../i18n/useT'

export const Route = createFileRoute('/_tabs/profile')({ component: ProfilePage })

function Toggle({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <div className="setting">
      <span>{label}</span>
      <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={onToggle} />
    </div>
  )
}

function ProfilePage() {
  const music = useSyncExternalStore(subscribeMusic, musicEnabled)
  const { t, ui, langName } = useT()
  const navigate = useNavigate()
  const s = useSelector(game, (s) => s)
  const [settings, showSettings] = useState(false)
  const fr = ui === 'fr'
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(s.name)
  const [avatar, setAvatar] = useState(s.avatar)
  const [confirmReset, setConfirmReset] = useState(false)
  const qc = useQueryClient()
  const me = useQuery(meQuery).data
  const languages = useLanguages()
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [password, setPassword] = useState('')
  const [accountError, setAccountError] = useState('')

  const leave = () => {
    forgetDevice()
    qc.setQueryData<Me>(meQuery.queryKey, { learner: null, progress: null, offline: false })
    navigate({ to: '/home' })
  }
  const signOut = async () => {
    try {
      await logout()
    } catch {
      /* the cookie expires on its own */
    }
    leave()
  }
  const removeAccount = async () => {
    setAccountError('')
    try {
      await deleteAccount(password)
      leave()
    } catch (err) {
      setAccountError(err instanceof AccountError && err.status ? err.message : t('accountOffline'))
    }
  }

  const stats = [
    ['flame', visibleStreak(s, dayKey()), fr ? 'Jours de série' : 'Day streak', 'peach'],
    ['bolt', s.xp, 'XP', 'gold'],
    ['word', wordsLearned(s, s.lang), t('wordsLearned'), 'mint'],
    ['trophy', s.bestStreak, t('bestStreak'), 'lilac'],
  ] satisfies [BadgeName, number, string, string][]

  return (
    <div className="page">
      <div className="app-pane">
        <header>
          <h1>{t('profile')}</h1>
        </header>
        {editing ? (
          <section className="app-tile settings">
            <h2 id="edit-title">{fr ? 'Modifier le profil' : 'Edit profile'}</h2>
            <div style={{ display: 'grid', gap: 16, textAlign: 'left' }}>
              <label style={{ display: 'grid', gap: 6, fontWeight: 800 }}>
                {t('yourName')}
                <input
                  className="text-input"
                  value={name}
                  maxLength={20}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <div className="avatars" role="group" aria-label="Avatar">
                {AVATARS.map((a) => (
                  <button
                    key={a}
                    aria-label={a === '🦜' ? 'Kapi' : a}
                    aria-pressed={avatar === a}
                    onClick={() => setAvatar(a)}
                  >
                    {a === '🦜' ? <Badge name="nav_profile" size={36} /> : a}
                  </button>
                ))}
              </div>
              <button
                className="btn block"
                onClick={() => {
                  actions.setProfile(name, avatar)
                  setEditing(false)
                  if (me?.learner && name.trim() && name.trim() !== me.learner.name) {
                    rename(name.trim())
                      .then(({ learner }) =>
                        qc.setQueryData<Me>(meQuery.queryKey, (m) => m && { ...m, learner }),
                      )
                      .catch(() => {})
                  }
                }}
              >
                {t('continue')}
              </button>
            </div>
            <button className="btn outline" onClick={() => setEditing(false)}>
              {fr ? 'Annuler' : 'Cancel'}
            </button>
          </section>
        ) : (
          <>
            <button
              className="app-scene app-identity"
              onClick={() => {
                setName(s.name || me?.learner?.name || '')
                setAvatar(s.avatar)
                setEditing(true)
              }}
            >
              <span className="app-avatar">
                {s.avatar === '🦜' ? <Badge name="nav_profile" size={62} /> : s.avatar}
              </span>
              <span>
                <strong>{s.name || me?.learner?.name || t('learner')}</strong>
                <b>{fr ? 'Modifier le profil' : 'Edit profile'}</b>
              </span>
            </button>
            <div className="app-switch">
              <button aria-pressed={!settings} onClick={() => showSettings(false)}>
                {fr ? 'Progrès' : 'Progress'}
              </button>
              <button aria-pressed={settings} onClick={() => showSettings(true)}>
                {t('settings')}
              </button>
            </div>
            {!settings ? (
              <>
                <div className="app-stats">
                  {stats.map(([art, value, label, tone]) => (
                    <div key={art} className={'app-tile ' + tone}>
                      <Badge name={art} size={34} />
                      <div>
                        <strong>{value}</strong>
                        <span>{label}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <h2>{fr ? 'Cette semaine' : 'This week'}</h2>
                <section className="app-tile app-week">
                  <Week />
                </section>
                <div className="app-summary">
                  <span>
                    <Badge name="book" size={23} />
                    {t('lessonsDone')} · {s.lessonsDone}
                  </span>
                  <span>
                    <Badge name="freeze" size={23} />
                    {t('streakFreeze')} · {s.freezes}
                  </span>
                </div>
                <p className="reward-note">{t('joined', { lang: langName(s.lang) })}</p>
              </>
            ) : (
              <>
                <section className="app-tile settings">
                  <h2>{fr ? 'Apprentissage' : 'Learning'}</h2>
                  <label className="setting">
                    <span>{t('learning')}</span>
                    <select value={s.lang} onChange={(e) => actions.setLang(e.target.value)}>
                      {languages.map(({ code }) => (
                        <option key={code} value={code}>
                          {langName(code)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="setting">
                    <span>{t('interfaceLang')}</span>
                    <div className="segmented" role="group" aria-label={t('interfaceLang')}>
                      {(['fr', 'en'] as const).map((c) => (
                        <button key={c} aria-pressed={ui === c} onClick={() => actions.setUi(c)}>
                          {c === 'fr' ? 'Français' : 'English'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="setting">
                    <span>{t('dailyGoalSetting')}</span>
                    <select value={s.goal} onChange={(e) => actions.setGoal(Number(e.target.value))}>
                      {GOALS.map((g) => (
                        <option key={g} value={g}>
                          {g} XP
                        </option>
                      ))}
                    </select>
                  </label>
                </section>
                <section className="app-tile settings">
                  <h2>Audio</h2>
                  <Toggle on={s.sound} label={t('sound')} onToggle={() => actions.toggle('sound')} />
                  <Toggle
                    on={music}
                    label={ui === 'fr' ? 'Musique de fond' : 'Background music'}
                    onToggle={toggleMusic}
                  />
                  <Toggle on={s.voice} label={t('voice')} onToggle={() => actions.toggle('voice')} />
                </section>
                <section className="app-tile settings">
                  {me?.learner && (
                    <>
                      <h2>{t('account')}</h2>
                      {!me.learner.googleLinked && <GoogleSignIn link />}
                      <div className="settings">
                        <div className="setting account-row">
                          <span>
                            <b>{me.learner.name}</b>
                            <small>{me.learner.email}</small>
                          </span>
                          <button className="btn small outline" onClick={() => setConfirmSignOut(true)}>
                            {t('signOut')}
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  <a href="/feedback" target="_blank" rel="noopener noreferrer">
                    {fr ? 'Donne ton avis ↗' : 'Share feedback ↗'}
                  </a>
                  <p className="reward-note">
                    {me?.learner ? t('savedToAccount') : t('savedOnDevice')} ·{' '}
                    <a href="/privacy.html">{t('privacy')}</a>
                  </p>
                  <button className="danger-link" onClick={() => setConfirmReset(true)}>
                    {t('resetProgress')}
                  </button>
                  {me?.learner && (
                    <button
                      className="danger-link"
                      style={{ display: 'block' }}
                      onClick={() => {
                        setPassword('')
                        setAccountError('')
                        setConfirmDelete(true)
                      }}
                    >
                      {t('deleteAccount')}
                    </button>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
      <aside className="rail">
        <Stats />
        <DailyGoalCard />
        <QuestsPreview />
      </aside>

      <Modal open={confirmSignOut} onClose={() => setConfirmSignOut(false)} labelledBy="signout-title">
        <div className="modal-art">
          <Loba mood="wave" />
        </div>
        <h2 id="signout-title">{t('signOut')}</h2>
        <p>{t('signOutText')}</p>
        <div className="modal-actions">
          <button className="btn" onClick={() => setConfirmSignOut(false)}>
            {t('noThanks')}
          </button>
          <button className="btn outline" onClick={signOut}>
            {t('signOut')}
          </button>
        </div>
      </Modal>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} labelledBy="delete-title">
        <div className="modal-art">
          <Loba mood="sad" />
        </div>
        <h2 id="delete-title">{t('deleteAccount')}</h2>
        <p>
          {me?.learner?.passwordLogin === false
            ? ui === 'fr'
              ? 'Cette action supprime définitivement votre compte et votre progression. Une connexion Google datant de moins de 10 minutes est nécessaire.'
              : 'This permanently deletes your account and progress. You must have signed in with Google within the last 10 minutes.'
            : t('deleteAccountText')}
        </p>
        {me?.learner?.passwordLogin === false && <GoogleSignIn />}
        <form
          className="auth"
          onSubmit={(e) => {
            e.preventDefault()
            void removeAccount()
          }}
        >
          {me?.learner?.passwordLogin !== false && (
            <input
              className="text-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('fieldPassword')}
              aria-label={t('fieldPassword')}
              autoComplete="current-password"
              required
            />
          )}
          {accountError && (
            <p className="auth-error" role="alert">
              {accountError}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setConfirmDelete(false)}>
              {t('noThanks')}
            </button>
            <button
              type="submit"
              className="btn red"
              disabled={me?.learner?.passwordLogin !== false && !password}
            >
              {t('deleteAccount')}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} labelledBy="reset-title">
        <div className="modal-art">
          <Loba mood="sad" />
        </div>
        <h2 id="reset-title">{t('resetProgress')}</h2>
        <p>{t('resetConfirm')}</p>
        <div className="modal-actions">
          <button className="btn" onClick={() => setConfirmReset(false)}>
            {t('noThanks')}
          </button>
          <button
            className="btn red"
            onClick={() => {
              actions.reset()
              navigate({ to: '/welcome' })
            }}
          >
            {t('resetProgress')}
          </button>
        </div>
      </Modal>
    </div>
  )
}
