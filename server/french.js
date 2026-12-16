import { createHash, randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { sniffAudio, validateLesson, validateLanguage } from './security.js';

// Called inside Store.initialize's transaction and advisory lock. Studio owns all later edits.
async function installFrenchText(db) {
  const migration = 'french-course-v1';
  if ((await db.query('SELECT name FROM studio_migrations WHERE name=$1', [migration])).rows.length) return;
  const existing = await db.query(`SELECT 1 FROM studio_languages WHERE code='fr'
    UNION ALL SELECT 1 FROM studio_lessons WHERE content->>'language'='fr' OR published->>'language'='fr' LIMIT 1`);
  if (existing.rows.length) {
    console.warn('Existing French material found. Skipping French course import.');
    return;
  }
  const course = JSON.parse(await readFile(new URL('./french.json', import.meta.url), 'utf8'));
  const l = validateLanguage(course.language, {create:true});
  if (l.code !== 'fr' || !l.published || course.lessons.length !== 30) throw new Error('Incomplete French course');
  await db.query(`INSERT INTO studio_languages(code,name_fr,name_en,greeting,cheer,region_fr,region_en,color,position,published)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true)`, [l.code,l.name_fr,l.name_en,l.greeting,l.cheer,l.region_fr,l.region_en,l.color,l.position]);
  for (const [index, {id, ...input}] of course.lessons.entries()) {
    const lesson = validateLesson(input, ['fr']);
    if (lesson.position !== index + 1 || lesson.words.length < 4) throw new Error('Invalid French unit ' + id);
    await db.query('INSERT INTO studio_lessons(id,content,published,published_version,published_at) VALUES($1,$2,$2,1,now())', [id, JSON.stringify(lesson)]);
  }
  await db.query('INSERT INTO studio_migrations(name) VALUES($1)', [migration]);
}

// Only fill empty audio slots. Never copy draft text into a published snapshot.
export async function installFrench(db) {
  await installFrenchText(db);
  const migration = 'french-hugo-audio-v1';
  if ((await db.query('SELECT name FROM studio_migrations WHERE name=$1', [migration])).rows.length) return;
  const {lessons} = JSON.parse(await readFile(new URL('./french.json', import.meta.url), 'utf8'));
  const {rows} = await db.query('SELECT * FROM studio_lessons WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',
    [lessons.map(l => l.id)]);
  if (!rows.length) return;
  const pack = await readFile(new URL('./french-hugo.json.gz', import.meta.url));
  const clips = new Map(Object.entries(JSON.parse(gunzipSync(pack).toString('utf8'))));
  const ids = new Map();
  for (const lesson of lessons) {
    for (const text of [...lesson.words.map(w => w.term), ...lesson.sentences.map(s => s.answer)]) {
      if (!clips.has(text)) throw new Error('Incomplete French audio pack');
    }
  }
  function attach(content) {
    if (content?.language !== 'fr') return false;
    let changed = false;
    function link(item, text, field) {
      if (!text || item[field] || !clips.has(text)) return;
      if (!ids.has(text)) ids.set(text, randomUUID());
      item[field] = ids.get(text);
      changed = true;
    }
    for (const word of content.words) {
      link(word, word.term, 'audio');
      link(word, word.example, 'exampleAudio');
    }
    for (const sentence of content.sentences) link(sentence, sentence.answer, 'audio');
    return changed;
  }
  for (const row of rows) {
    const draft = attach(row.content);
    const live = attach(row.published);
    if (!draft && !live) continue;
    await db.query(`UPDATE studio_lessons SET content=$2, published=$3,
        version=version+1, updated_at=now(),
        published_version=CASE WHEN $4 THEN published_version+1 ELSE published_version END,
        published_at=CASE WHEN $4 THEN now() ELSE published_at END WHERE id=$1`,
      [row.id, JSON.stringify(row.content), row.published ? JSON.stringify(row.published) : null, live]);
  }
  for (const [text, id] of ids) {
    const clip = clips.get(text);
    const data = Buffer.from(clip.mp3, 'base64');
    if (sniffAudio(data) !== 'audio/mpeg' || createHash('sha256').update(data).digest('hex') !== clip.sha256) {
      throw new Error('Invalid French recording');
    }
    await db.query("INSERT INTO studio_audio(id,mime,data,admin_email) VALUES($1,'audio/mpeg',$2,'migration:french-hugo-v1')", [id,data]);
  }
  await db.query('INSERT INTO studio_migrations(name) VALUES($1)', [migration]);
}
