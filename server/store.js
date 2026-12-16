import { installProducts } from './products.js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { hashPassword, fail } from './security.js';

const SEED_LANGUAGES = [
  {code:'ln',name_fr:'Lingala',name_en:'Lingala',greeting:'Mbote',cheer:'Malamu mingi !',region_fr:'Kinshasa, Brazzaville, l’Équateur',region_en:'Kinshasa, Brazzaville, Équateur',color:'#1c9bef',position:1},
  {code:'sw',name_fr:'Swahili',name_en:'Swahili',greeting:'Jambo',cheer:'Vizuri sana !',region_fr:'Lubumbashi, Goma, Bukavu, Kisangani',region_en:'Lubumbashi, Goma, Bukavu, Kisangani',color:'#2bb673',position:2},
];
const LANGUAGE_COLUMNS = 'code,name_fr,name_en,greeting,cheer,region_fr,region_en,color,position,published,updated_at';

export class Store {
  constructor(pool) { this.pool = pool; }
  async initialize({ email, password, courses = [] }) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('SELECT pg_advisory_xact_lock(742109)');
      await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
      const { rows } = await db.query('SELECT id FROM studio_admins LIMIT 1');
      if (!rows.length) {
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 14 || password.length > 256) throw new Error('First startup requires ADMIN_EMAIL and a unique ADMIN_PASSWORD (14–256 characters).');
        await db.query('INSERT INTO studio_admins(id,email,password_hash) VALUES($1,$2,$3)', [randomUUID(), email.toLowerCase().trim(), await hashPassword(password)]);
      }
      const imported = await db.query("SELECT name FROM studio_migrations WHERE name='initial-curriculum'");
      if (!imported.rows.length) {
        const lessons = JSON.parse(await readFile(new URL('../data/lessons.json', import.meta.url), 'utf8'));
        for (const {id, ...content} of lessons) await db.query('INSERT INTO studio_lessons(id,content,published,published_version,published_at) VALUES($1,$2,$2,1,now()) ON CONFLICT(id) DO NOTHING', [id, JSON.stringify(content)]);
        await db.query("INSERT INTO studio_migrations(name) VALUES('initial-curriculum')");
      }
      const seeded = await db.query("SELECT name FROM studio_migrations WHERE name='languages-v1'");
      if (!seeded.rows.length) {
        for (const l of SEED_LANGUAGES) await db.query(`INSERT INTO studio_languages(code,name_fr,name_en,greeting,cheer,region_fr,region_en,color,position,published)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE) ON CONFLICT(code) DO NOTHING`, [l.code,l.name_fr,l.name_en,l.greeting,l.cheer,l.region_fr,l.region_en,l.color,l.position]);
        await db.query("INSERT INTO studio_migrations(name) VALUES('languages-v1')");
      }
      await installProducts(db);
      for (const install of courses) await install(db);
      // Recordings that no draft or published lesson references after a week were abandoned uploads.
      await db.query(`DELETE FROM studio_audio a WHERE a.created_at < now()-interval '7 days' AND NOT EXISTS
        (SELECT 1 FROM studio_lessons l WHERE l.content::text LIKE '%'||a.id::text||'%' OR l.published::text LIKE '%'||a.id::text||'%')`);
      await db.query('DELETE FROM studio_sessions WHERE expires_at < now()');
      await db.query('DELETE FROM studio_login_attempts WHERE resets_at < now()');
      await db.query('DELETE FROM learner_sessions WHERE expires_at < now()');
      await db.query('DELETE FROM learner_oauth_attempts WHERE expires_at < now()');
      const musicSeed = await db.query("SELECT name FROM studio_migrations WHERE name='background-music-v1'");
      if (!musicSeed.rows.length) {
        const songs = JSON.parse(await readFile(new URL('../data/music/catalog.json', import.meta.url), 'utf8'));
        for (const [position, song] of songs.entries()) {
          const data = await readFile(new URL('../data/music/' + song.file, import.meta.url));
          await db.query('INSERT INTO studio_music(id,title,credit,position,enabled,mime,data) VALUES($1,$2,$3,$4,true,$5,$6) ON CONFLICT(id) DO NOTHING', [song.id,song.title,song.credit,position,'audio/mp4',data]);
        }
        await db.query("INSERT INTO studio_migrations(name) VALUES('background-music-v1')");
      }
      await db.query('COMMIT');
    } catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  async music(publicOnly = false) {
    return (await this.pool.query(`SELECT id,title,credit,enabled,position FROM studio_music ${publicOnly ? 'WHERE enabled=true' : ''} ORDER BY position,created_at`)).rows;
  }
  async musicAudio(id, preview = false) {
    return (await this.pool.query('SELECT mime,data FROM studio_music WHERE id=$1 AND (enabled=true OR $2)', [id,preview])).rows[0];
  }
  async addMusic({id,title,mime,data}) {
    await this.pool.query('INSERT INTO studio_music(id,title,mime,data) VALUES($1,$2,$3,$4)', [id,title,mime,data]);
  }
  async updateMusic(id,{title,credit,enabled,position}) {
    const result = await this.pool.query('UPDATE studio_music SET title=$2,credit=$3,enabled=$4,position=$5 WHERE id=$1', [id,title,credit,enabled,position]);
    if (!result.rowCount) throw fail(404,'Song not found.');
  }
  async addFeedback(data, images = []) {
    const id = randomUUID(), db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query('INSERT INTO tester_feedback(id,name,email,platform,kind,title,details,device) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id,data.name,data.email,data.platform,data.kind,data.title,data.details,data.device]);
      for (const [position,image] of images.entries()) await db.query('INSERT INTO tester_feedback_images(id,feedback_id,mime,data,position) VALUES($1,$2,$3,$4,$5)', [randomUUID(),id,image.mime,image.data,position]);
      await db.query('COMMIT'); return id;
    } catch(error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  async feedbackImage(id) {
    return (await this.pool.query('SELECT mime,data FROM tester_feedback_images WHERE id=$1',[id])).rows[0];
  }
  async feedbackPage(page) {
    const total = Number((await this.pool.query('SELECT count(*) FROM tester_feedback')).rows[0].count);
    const pages = Math.max(1, Math.ceil(total / 20)); page = Math.min(page,pages);
    const {rows} = await this.pool.query(`SELECT f.*, COALESCE((SELECT json_agg(i.id ORDER BY i.position) FROM tester_feedback_images i WHERE i.feedback_id=f.id),'[]'::json) AS images FROM tester_feedback f ORDER BY created_at DESC,id LIMIT 20 OFFSET $1`, [(page-1)*20]);
    return {items:rows,page,pages,total};
  }
  async updateFeedback(id,status) {
    const result = await this.pool.query('UPDATE tester_feedback SET status=$2 WHERE id=$1',[id,status]);
    if (!result.rowCount) throw fail(404,'Feedback not found.');
  }
  async joinTesters(name, email, platform, phone) {
    // Allow legacy testers to opt in once. Public submissions cannot replace a saved number.
    await this.pool.query(`INSERT INTO beta_testers(id,name,email,platform,phone,channel_consent_at)
      VALUES($1,$2,$3,$4,$5,now())
      ON CONFLICT(email,platform) DO UPDATE SET phone=excluded.phone,channel_consent_at=excluded.channel_consent_at
      WHERE beta_testers.phone IS NULL AND beta_testers.channel_consent_at IS NULL`,
      [randomUUID(),name,email,platform,phone]);
  }
  async testers() {
    return (await this.pool.query('SELECT name,email,platform,phone,channel_consent_at,created_at FROM beta_testers ORDER BY created_at DESC')).rows;
  }
  async healthy() { await this.pool.query('SELECT 1'); }
  async loginAllowed(key) {
    const {rows} = await this.pool.query(`INSERT INTO studio_login_attempts(key,attempts,resets_at) VALUES($1,1,now()+interval '15 minutes')
      ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN studio_login_attempts.resets_at < now() THEN 1 ELSE studio_login_attempts.attempts+1 END,
      resets_at=CASE WHEN studio_login_attempts.resets_at < now() THEN now()+interval '15 minutes' ELSE studio_login_attempts.resets_at END RETURNING attempts`, [key]);
    return rows[0].attempts <= 10;
  }
  async admin(email) { return (await this.pool.query('SELECT * FROM studio_admins WHERE email=$1', [email])).rows[0]; }
  async register(email, password) {
    const {rows}=await this.pool.query('INSERT INTO studio_admins(id,email,password_hash,approved) VALUES($1,$2,$3,FALSE) ON CONFLICT(email) DO NOTHING RETURNING id', [randomUUID(),email,await hashPassword(password)]);
    if(!rows.length) throw fail(409, 'An account already exists for this email. Sign in or contact your administrator.');
  }
  async pendingAccounts() { return (await this.pool.query('SELECT id,email,created_at FROM studio_admins WHERE approved=FALSE ORDER BY created_at')).rows; }
  async approveAccount(id,email) {
    const db=await this.pool.connect();
    try {
      await db.query('BEGIN');
      const {rows}=await db.query('UPDATE studio_admins SET approved=TRUE WHERE id=$1 AND approved=FALSE RETURNING email',[id]);
      if(!rows.length) throw fail(404,'Pending account not found.');
      await db.query('INSERT INTO studio_activity(admin_email,action,lesson_title) VALUES($1,$2,$3)',[email,'account approved',rows[0].email]);
      await db.query('COMMIT');
    } catch(error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  async createSession(tokenHash, adminId) { await this.pool.query("INSERT INTO studio_sessions(token_hash,admin_id,expires_at) VALUES($1,$2,now()+interval '12 hours')", [tokenHash, adminId]); }
  async session(tokenHash) { return (await this.pool.query('SELECT a.id,a.email FROM studio_sessions s JOIN studio_admins a ON a.id=s.admin_id WHERE s.token_hash=$1 AND s.expires_at>now() AND a.approved=TRUE', [tokenHash])).rows[0]; }
  async logout(tokenHash) { await this.pool.query('DELETE FROM studio_sessions WHERE token_hash=$1', [tokenHash]); }
  async lessons() { return (await this.pool.query("SELECT * FROM studio_lessons ORDER BY content->>'language', (content->>'position')::int, id")).rows; }
  // Learners only receive lessons whose language is visible.
  async published() { return (await this.pool.query("SELECT id,published AS content,published_version AS version,published_at FROM studio_lessons WHERE published IS NOT NULL AND published->>'language' IN (SELECT code FROM studio_languages WHERE published) ORDER BY published->>'language', (published->>'position')::int, id")).rows; }
  async languages() { return (await this.pool.query(`SELECT ${LANGUAGE_COLUMNS} FROM studio_languages ORDER BY position, code`)).rows; }
  async publishedLanguages() { return (await this.pool.query(`SELECT code,name_fr,name_en,greeting,cheer,region_fr,region_en,color,position FROM studio_languages WHERE published ORDER BY position, code`)).rows; }
  async languageCodes() { return (await this.pool.query('SELECT code FROM studio_languages')).rows.map(r => r.code); }
  async saveLanguage({ language, code, email }) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      let row;
      if (!code) {
        row = (await db.query(`INSERT INTO studio_languages(code,name_fr,name_en,greeting,cheer,region_fr,region_en,color,position,published)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(code) DO NOTHING RETURNING ${LANGUAGE_COLUMNS}`,
          [language.code,language.name_fr,language.name_en,language.greeting,language.cheer,language.region_fr,language.region_en,language.color,language.position,language.published])).rows[0];
        if (!row) throw fail(409, `A language with the code “${language.code}” already exists.`);
      } else {
        row = (await db.query(`UPDATE studio_languages SET name_fr=$2,name_en=$3,greeting=$4,cheer=$5,region_fr=$6,region_en=$7,color=$8,position=$9,published=$10,updated_at=now()
          WHERE code=$1 RETURNING ${LANGUAGE_COLUMNS}`, [code,language.name_fr,language.name_en,language.greeting,language.cheer,language.region_fr,language.region_en,language.color,language.position,language.published])).rows[0];
        if (!row) throw fail(404, 'Language not found.');
      }
      await db.query('INSERT INTO studio_activity(admin_email,action,lesson_title) VALUES($1,$2,$3)', [email, code ? 'language updated' : 'language added', row.name_en]);
      await db.query('COMMIT');
      return row;
    } catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  async deleteLanguage({ code, email }) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      const used = await db.query("SELECT 1 FROM studio_lessons WHERE content->>'language'=$1 OR published->>'language'=$1 LIMIT 1", [code]);
      if (used.rows.length) throw fail(409, 'Delete or move this language’s lessons before deleting it.');
      const { rows } = await db.query('DELETE FROM studio_languages WHERE code=$1 RETURNING name_en', [code]);
      if (!rows.length) throw fail(404, 'Language not found.');
      await db.query('INSERT INTO studio_activity(admin_email,action,lesson_title) VALUES($1,$2,$3)', [email, 'language deleted', rows[0].name_en]);
      await db.query('COMMIT');
    } catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }

  // Learner accounts
  async createLearner({ email, name, password, state }) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      const id = randomUUID();
      const { rows } = await db.query('INSERT INTO learners(id,email,name,password_hash) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING RETURNING id', [id, email, name, await hashPassword(password)]);
      if (!rows.length) throw fail(409, 'An account already exists for this email. Sign in instead.');
      if (state) await db.query('INSERT INTO learner_progress(learner_id,state) VALUES($1,$2)', [id, JSON.stringify(state)]);
      await db.query('COMMIT');
      return { id, email, name };
    } catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  async saveGoogleAttempt({stateHash, bindingHash, verifier, nonce, sessionHash, appChallenge = null, appState = null}) {
    await this.pool.query('DELETE FROM learner_oauth_attempts WHERE expires_at < now()');
    await this.pool.query('INSERT INTO learner_oauth_attempts(state_hash,binding_hash,verifier,nonce,session_hash,app_challenge,app_state) VALUES($1,$2,$3,$4,$5,$6,$7)', [stateHash,bindingHash,verifier,nonce,sessionHash,appChallenge,appState]);
  }
  async consumeGoogleAttempt(stateHash, bindingHash) {
    return (await this.pool.query('DELETE FROM learner_oauth_attempts WHERE state_hash=$1 AND binding_hash=$2 AND expires_at>now() RETURNING *', [stateHash,bindingHash])).rows[0];
  }
  async saveAppHandoff(codeHash, learnerId, challenge) {
    await this.pool.query('DELETE FROM learner_app_handoffs WHERE expires_at < now()');
    await this.pool.query('INSERT INTO learner_app_handoffs(code_hash,learner_id,challenge) VALUES($1,$2,$3)', [codeHash,learnerId,challenge]);
  }
  async consumeAppHandoff(codeHash, challenge) {
    return (await this.pool.query('DELETE FROM learner_app_handoffs WHERE code_hash=$1 AND challenge=$2 AND expires_at>now() RETURNING learner_id', [codeHash,challenge])).rows[0];
  }
  async googleLearner({sub, email, name}, linkId = null) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      // Serialize identity creation/linking to handle simultaneous first logins safely.
      await db.query('SELECT pg_advisory_xact_lock(742110)');
      let row = (await db.query('SELECT * FROM learners WHERE google_sub=$1', [sub])).rows[0];
      if (linkId) {
        const target = (await db.query('SELECT * FROM learners WHERE id=$1 FOR UPDATE', [linkId])).rows[0];
        if (!target || target.email !== email || row && row.id !== linkId || target.google_sub && target.google_sub !== sub) throw fail(409, 'google_link');
        row = (await db.query('UPDATE learners SET google_sub=$2 WHERE id=$1 RETURNING *', [linkId,sub])).rows[0];
      } else if (!row) {
        const existing = (await db.query('SELECT id FROM learners WHERE email=$1', [email])).rows[0];
        // Email alone is not proof of ownership of an existing password account.
        if (existing) throw fail(409, 'google_existing');
        row = (await db.query('INSERT INTO learners(id,email,name,google_sub) VALUES($1,$2,$3,$4) RETURNING *', [randomUUID(),email,name,sub])).rows[0];
      }
      await db.query('COMMIT');
      return row;
    } catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
  async issuePasswordReset(email, tokenHash) {
    const result = await this.pool.query(`UPDATE learners SET reset_token_hash=$2, reset_expires_at=now()+interval '30 minutes'
      WHERE email=$1 AND password_hash IS NOT NULL`, [email, tokenHash]);
    return result.rowCount === 1;
  }
  async resetPassword(tokenHash, password) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      const {rows} = await db.query('SELECT id FROM learners WHERE reset_token_hash=$1 AND reset_expires_at>now() FOR UPDATE', [tokenHash]);
      if (!rows.length) throw fail(400, 'This reset link is invalid or expired.');
      const id = rows[0].id;
      await db.query('UPDATE learners SET password_hash=$2,reset_token_hash=NULL,reset_expires_at=NULL WHERE id=$1', [id, await hashPassword(password)]);
      await db.query('DELETE FROM learner_sessions WHERE learner_id=$1', [id]);
      await db.query('DELETE FROM learner_app_handoffs WHERE learner_id=$1', [id]);
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally { db.release(); }
  }
  async learner(email) { return (await this.pool.query('SELECT * FROM learners WHERE email=$1', [email])).rows[0]; }
  async learnerById(id) { return (await this.pool.query('SELECT * FROM learners WHERE id=$1', [id])).rows[0]; }
  async createLearnerSession(tokenHash, learnerId, google = false) { await this.pool.query("INSERT INTO learner_sessions(token_hash,learner_id,expires_at,google_auth_at) VALUES($1,$2,now()+interval '60 days',CASE WHEN $3 THEN now() ELSE NULL END)", [tokenHash, learnerId, google]); }
  async learnerSession(tokenHash) { return (await this.pool.query('SELECT l.id,l.email,l.name,l.google_sub,(l.password_hash IS NOT NULL) AS password_login,s.google_auth_at FROM learner_sessions s JOIN learners l ON l.id=s.learner_id WHERE s.token_hash=$1 AND s.expires_at>now()', [tokenHash])).rows[0]; }
  async learnerLogout(tokenHash) { await this.pool.query('DELETE FROM learner_sessions WHERE token_hash=$1', [tokenHash]); }
  async progress(learnerId) { return (await this.pool.query('SELECT state,updated_at FROM learner_progress WHERE learner_id=$1', [learnerId])).rows[0] || null; }
  async saveProgress(learnerId, state) {
    return (await this.pool.query(`INSERT INTO learner_progress(learner_id,state,updated_at) VALUES($1,$2,now())
      ON CONFLICT(learner_id) DO UPDATE SET state=EXCLUDED.state,updated_at=now() RETURNING updated_at`, [learnerId, JSON.stringify(state)])).rows[0];
  }
  async renameLearner(learnerId, name) { await this.pool.query('UPDATE learners SET name=$2 WHERE id=$1', [learnerId, name]); }
  async deleteLearner(learnerId) { await this.pool.query('DELETE FROM learners WHERE id=$1', [learnerId]); }
  /**
   * Every learner with a summary of their saved progress. Progress is the learner app's own JSON,
   * so values are read as text here and checked in JavaScript rather than cast in SQL.
   */
  async saveDownloadDay({day,countries}) {
    await this.pool.query('INSERT INTO studio_ios_download_days(day,countries) VALUES($1,$2) ON CONFLICT(day) DO UPDATE SET countries=EXCLUDED.countries', [day,countries]);
  }
  async downloadDays() {
    return (await this.pool.query("SELECT to_char(day,'YYYY-MM-DD') AS day,countries FROM studio_ios_download_days ORDER BY day")).rows;
  }
  async learnerList() {
    return (await this.pool.query(`SELECT l.id,l.name,l.email,l.created_at,p.updated_at,(l.google_sub IS NOT NULL) AS google_linked,(l.password_hash IS NOT NULL) AS password_login,
        p.state->>'lang' AS lang,p.state->>'xp' AS xp,p.state->>'streak' AS streak,p.state->>'bestStreak' AS best_streak,
        p.state->>'lessonsDone' AS lessons_done,p.state->>'lastActiveDay' AS last_active_day,p.state->>'goal' AS goal,
        CASE WHEN jsonb_typeof(p.state->'progress')='object' THEN p.state->'progress' ELSE '{}'::jsonb END AS progress,
        (SELECT count(*)::int FROM jsonb_each(CASE WHEN jsonb_typeof(p.state->'words')='object' THEN p.state->'words' ELSE '{}'::jsonb END) w
          WHERE jsonb_typeof(w.value)='object' AND w.value->>'level' IN ('1','2','3','4','5')) AS words
      FROM learners l LEFT JOIN learner_progress p ON p.learner_id=l.id
      ORDER BY COALESCE(p.updated_at,l.created_at) DESC LIMIT 5000`)).rows;
  }
  async learnerCount() { return Number((await this.pool.query('SELECT count(*)::int AS n FROM learners')).rows[0].n); }
  async saveAudio({ id, mime, data, email }) { await this.pool.query('INSERT INTO studio_audio(id,mime,data,admin_email) VALUES($1,$2,$3,$4)', [id, mime, data, email]); }
  async audio(id) { return (await this.pool.query('SELECT mime,data FROM studio_audio WHERE id=$1', [id])).rows[0]; }
  async activityPage(page = 1, pageSize = 20) {
    const total = Number((await this.pool.query('SELECT count(*)::int AS n FROM studio_activity')).rows[0].n);
    const pages = Math.max(1, Math.ceil(total / pageSize));
    page = Math.min(page, pages);
    const items = (await this.pool.query('SELECT id,admin_email,action,lesson_title,created_at FROM studio_activity ORDER BY id DESC LIMIT $1 OFFSET $2', [pageSize, (page - 1) * pageSize])).rows;
    return {items,total,page,pages,pageSize};
  }
  async activity() { return (await this.pool.query('SELECT * FROM studio_activity ORDER BY id DESC LIMIT 15')).rows; }
  async mutate({ id, content, version, action, email }) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      let row;
      if (action === 'created') {
        row = (await db.query('INSERT INTO studio_lessons(id,content) VALUES($1,$2) RETURNING *', [id, JSON.stringify(content)])).rows[0];
      } else {
        row = (await db.query('SELECT * FROM studio_lessons WHERE id=$1 FOR UPDATE', [id])).rows[0];
        if (!row) throw fail(404, 'Lesson not found.');
        if (!Number.isInteger(version) || row.version !== version) throw fail(409, 'This lesson changed in another window. Reload it before saving.');
        if (action === 'saved') row = (await db.query('UPDATE studio_lessons SET content=$2,version=version+1,updated_at=now() WHERE id=$1 RETURNING *', [id, JSON.stringify(content)])).rows[0];
        if (action === 'published') {
          if (!row.content.words.length) throw fail(400, 'Add at least one vocabulary entry before publishing.');
          row = (await db.query('UPDATE studio_lessons SET published=content,version=version+1,published_version=version+1,published_at=now(),updated_at=now() WHERE id=$1 RETURNING *', [id])).rows[0];
        }
        if (action === 'unpublished') row = (await db.query('UPDATE studio_lessons SET published=NULL,published_version=NULL,published_at=NULL,version=version+1,updated_at=now() WHERE id=$1 RETURNING *', [id])).rows[0];
        if (action === 'deleted') {
          if (row.published) throw fail(409, 'Unpublish this lesson before deleting it.');
          await db.query('DELETE FROM studio_lessons WHERE id=$1', [id]);
        }
      }
      await db.query('INSERT INTO studio_activity(admin_email,action,lesson_title) VALUES($1,$2,$3)', [email, action, row.content.title]);
      await db.query('COMMIT');
      return row;
    } catch (error) { await db.query('ROLLBACK'); throw error; }
    finally { db.release(); }
  }
}
