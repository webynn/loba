import { useEffect, useState } from 'react'
import { syncLeague, type Board } from './league'
import { useT } from '../i18n/useT'
export function LeagueView() {
  const { ui } = useT(),
    t = (a: string, b: string) => (ui === 'fr' ? b : a)
  const [board, set] = useState<Board>(),
    [code, input] = useState(''),
    [busy, wait] = useState(true),
    [error, note] = useState('')
  async function send(action = 'sync') {
    wait(true)
    note('')
    try {
      const b = await syncLeague(action, code)
      set(b.left ? undefined : b)
    } catch (e) {
      if (e instanceof Error && e.message === '403') set(undefined)
      else
        note(
          t(
            'Couldn’t update the league. Check your connection or invitation code.',
            'Vérifie ta connexion ou ton code d’invitation.',
          ),
        )
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void send()
  }, [])
  const duel = board?.duel
  return (
    <div className="play-sheet">
      <h2>{t('This week’s league', 'Ligue de la semaine')}</h2>
      <p>
        {t(
          'Earn 5 points per new word, 15 per lesson and 4 per game. Daily limits apply. Your nickname and scores are visible to other players.',
          'Gagne 5 points par nouveau mot, 15 par leçon et 4 par jeu. Limites quotidiennes. Les autres joueurs voient ton pseudo et tes scores.',
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy}>
        {!board ? (
          <button className="btn" onClick={() => send('join')}>
            {busy ? '…' : t('Join this week', 'Participer cette semaine')}
          </button>
        ) : (
          <>
            {duel ? (
              <p>
                {t('You', 'Toi')} {duel.mine} / {duel.theirs} {duel.alias} —{' '}
                {duel.outcome === 'racing'
                  ? t('First to 100', 'Objectif 100')
                  : duel.outcome === 'won'
                    ? t('You won!', 'Victoire !')
                    : t('Your rival won', 'Ton adversaire a gagné')}
              </p>
            ) : board.ticket ? (
              <p>
                {board.ticket === 'random'
                  ? t('Waiting for a player. Refresh to check.', 'En attente. Actualise pour vérifier.')
                  : t('Invitation code', 'Code d’invitation') + ' ' + board.ticket}
              </p>
            ) : (
              <>
                <button onClick={() => send('invite')}>{t('Invite a friend', 'Inviter un ami')}</button>
                <button onClick={() => send('random')}>
                  {t('Find an opponent', 'Trouver un adversaire')}
                </button>
                <input
                  value={code}
                  maxLength={10}
                  aria-label={t('Invitation code', 'Code d’invitation')}
                  placeholder={t('Invitation code', 'Code d’invitation')}
                  onChange={(e) => input(e.target.value)}
                />
                <button disabled={!/^[a-f0-9]{10}$/i.test(code)} onClick={() => send('accept')}>
                  {t('Accept', 'Accepter')}
                </button>
              </>
            )}
            {(duel || board.ticket) && (
              <button onClick={() => send('cancel')}>{t('End pairing', 'Annuler le duel')}</button>
            )}
            <button onClick={() => send()}>{t('Refresh', 'Actualiser')}</button>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t('Player', 'Joueur')}</th>
                  <th>{t('Words', 'Mots')}</th>
                  <th>{t('Games', 'Jeux')}</th>
                  <th>Points</th>
                </tr>
              </thead>
              <tbody>
                {board.board.map((p) => (
                  <tr key={p.alias} className={p.mine ? 'mine' : ''}>
                    <td>{p.rank}</td>
                    <td>
                      {p.alias}
                      {p.mine ? ' ★' : ''}
                    </td>
                    <td>{p.words}</td>
                    <td>{p.games}</td>
                    <td>{p.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button onClick={() => send('leave')}>{t('Leave league', 'Quitter la ligue')}</button>
          </>
        )}
      </fieldset>
    </div>
  )
}
