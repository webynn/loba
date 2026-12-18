const sources = ['ChatGPT','Perplexity','Claude','Gemini','Copilot','Other'];
const actions = ['visit','start','finish','ios','android'];
export async function countLearning(pool, input) {
  if (!sources.includes(input?.source) || !actions.includes(input?.action)) return false;
  await pool.query(`INSERT INTO public_learning_counts(day,source,action,total)
    VALUES ((now() AT TIME ZONE 'UTC')::date,$1,$2,1)
    ON CONFLICT(day,source,action) DO UPDATE SET total=public_learning_counts.total+1`,
    [input.source,input.action]);
  return true;
}
export async function referralTotals(pool, days) {
  const {rows} = await pool.query(`SELECT source,action,sum(total)::bigint AS n
    FROM public_learning_counts WHERE day > (now() AT TIME ZONE 'UTC')::date - $1::int
    GROUP BY source,action`,[days]);
  return sources.map(source=>({source, ...Object.fromEntries(actions.map(action=>
    [action,Number(rows.find(r=>r.action===action && r.source===source)?.n || 0)]))}));
}
