import {fail} from './security.js';

// Active days are calendar keys produced on-device when a learning session is
// completed. A sync, login, or change of settings alone is not practice.
export async function growth(pool, days) {
  if (![7, 14, 30].includes(days)) throw fail(400, 'Invalid date range.');
  const {rows} = await pool.query(`
    WITH bounds AS (
      SELECT (now() AT TIME ZONE 'UTC')::date AS today
    ), calendar AS (
      SELECT today - i AS day, to_char(today - i, 'YYYY-MM-DD') AS label
      FROM bounds CROSS JOIN generate_series(0, $1::int - 1) AS i
    ), accounts AS (
      SELECT id, (created_at AT TIME ZONE 'UTC')::date AS joined FROM learners
    ), signups AS (
      SELECT joined, count(*)::int AS n FROM accounts GROUP BY joined
    ), practice AS (
      SELECT DISTINCT c.day, a.id
      FROM accounts a JOIN learner_progress p ON p.learner_id = a.id
      CROSS JOIN LATERAL jsonb_array_elements_text(
        (CASE WHEN jsonb_typeof(p.state->'activeDays') = 'array'
          THEN p.state->'activeDays' ELSE '[]'::jsonb END)
        || jsonb_build_array(p.state->>'lastActiveDay')
      ) AS d(value)
      JOIN calendar c ON c.label = d.value
      WHERE c.day >= a.joined
    ), daily AS (
      SELECT day, count(*)::int AS n FROM practice GROUP BY day
    )
    SELECT c.label AS day, coalesce(s.n,0) AS created,
      (SELECT count(*)::int FROM accounts WHERE joined <= c.day) AS total,
      coalesce(d.n,0) AS active,
      (SELECT count(DISTINCT id)::int FROM practice) AS unique_learners
    FROM calendar c LEFT JOIN signups s ON s.joined = c.day
    LEFT JOIN daily d ON d.day = c.day ORDER BY c.day
  `, [days]);
  return {
    active: rows[0]?.unique_learners ?? 0,
    days: rows.map(({day, created, total, active}) => ({day, created, total, active})),
  };
}
