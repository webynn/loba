import { readFile } from 'node:fs/promises';
import { validateLesson, validateLanguage } from './security.js';

// Called inside Store.initialize's transaction and advisory lock. Studio owns all later edits.
export async function installFrench(db) {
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
