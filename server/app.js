import {homeDiscovery} from './home-discovery.js';
import {countLearning,referralTotals} from './referrals.js';
import { discovery } from './discovery.js';
import {arcade} from './arcade.js';
import * as phoneLib from 'libphonenumber-js/min';
import {testerNumber} from '../testers/number.js';
import {growth} from './growth.js';
import {canManageShop, listProducts, productImage, changeProduct} from './products.js';
import {shopConfig,shopCheckout} from './shop.js';
import {release,register,overview,broadcast} from './updates.js';
import { league } from './league.js';
import {speechLab} from './speech.js';
import {kapiService} from './kapi.js';
import { dailyDownloads } from './apple-downloads.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { hashToken, verifyPassword, validateLesson, validateLanguage, validateLearner, LEARNER_PASSWORD_MIN, sniffAudio, AUDIO_MAX_BYTES, LANGUAGE_CODE, fail } from './security.js';

async function body(req, max = 200_000) {
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += Buffer.byteLength(chunk); if (size > max) throw fail(413, 'Request too large.'); chunks.push(Buffer.from(chunk)); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw fail(400, 'Invalid JSON request.'); }
}
const LEARN_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://api.mapbox.com; font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
const LEARN_MIME = {mp3:'audio/mpeg',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',woff2:'font/woff2',woff:'font/woff',jpg:'image/jpeg',webp:'image/webp',png:'image/png',svg:'image/svg+xml',webmanifest:'application/manifest+json; charset=utf-8'};

// The learner app (learn/) is a built single-page app. Only hashed files in its assets
// folder and its manifest are served; every other extension-less /learn path gets index.html.
async function serveLearn(req, res, path, method, learnDir) {
  res.setHeader('Content-Security-Policy', LEARN_CSP);
  const asset = path.match(/^\/learn\/assets\/([A-Za-z0-9_-][A-Za-z0-9._-]{0,200})$/)?.[1];
  const ext = (asset || path).split('/').at(-1).includes('.') ? (asset || path).split('.').at(-1) : '';
  let file;
  if (asset && LEARN_MIME[ext]) file = 'assets/' + asset;
  else if (path === '/learn/manifest.webmanifest') file = 'manifest.webmanifest';
  else if (!ext) file = 'index.html';
  else throw fail(404, 'Page not found.');
  let data;
  try { data = await readFile(new URL(file, learnDir)); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw file === 'index.html' ? fail(503, 'The learner app has not been built. Run npm run build:learn.') : fail(404, 'Page not found.');
  }
  if (file === 'index.html' && ['/learn','/learn/','/learn/home','/learn/home/'].includes(path)) {
    data = Buffer.from(homeDiscovery(data.toString()).replace('</head>','<script defer src="/learning-counts.js"></script></head>'));
  }
  // Hashed asset names change with their content, so they can be cached forever.
  if (ext === 'mp3') return sendAudio(req,res,{mime:'audio/mpeg',data});
  if (asset) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.writeHead(200, {'Content-Type': file === 'index.html' ? 'text/html; charset=utf-8' : LEARN_MIME[file.split('.').at(-1)]});
  res.end(method === 'HEAD' ? undefined : data);
}

async function bytes(req, max) {
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > max) throw fail(413, `File too large. Maximum ${Math.round(max / 1024 / 1024 * 10) / 10} MB.`); chunks.push(Buffer.from(chunk)); }
  return Buffer.concat(chunks);
}
// Safari only plays media served with byte-range support.
function sendAudio(req, res, {mime, data}, cache = 'public, max-age=31536000, immutable') {
  const headers = {'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': cache};
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
    if (start > end || start >= data.length) { res.writeHead(416, {'Content-Range': `bytes */${data.length}`}); return res.end(); }
    res.writeHead(206, {...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1});
    return res.end(req.method === 'HEAD' ? undefined : data.subarray(start, end + 1));
  }
  res.writeHead(200, {...headers, 'Content-Length': data.length});
  res.end(req.method === 'HEAD' ? undefined : data);
}

const PROGRESS_MAX_BYTES = 600_000;
const readCookie = (req, name) => String(req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(name + '='))?.slice(name.length + 1) || '';
const publicLearner = l => ({ name: l.name, email: l.email, googleLinked: !!l.google_sub, passwordLogin: l.password_login ?? (l.password_hash !== undefined ? !!l.password_hash : true) });
const count = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };
/** What editors see about a learner: account details and a summary of their saved progress. */
function learnerSummary(row) {
  const progress = {};
  for (const [unit, n] of Object.entries(row.progress || {}).slice(0, 500)) if (count(n)) progress[String(unit).slice(0, 80)] = Math.min(4, count(n));
  const day = /^\d{4}-\d{2}-\d{2}$/.test(row.last_active_day || '') ? row.last_active_day : null;
  // A streak only counts if the learner practised today or yesterday (allowing for time zones).
  const current = day && Date.now() - Date.parse(day + 'T00:00:00Z') < 3 * 86400000 ? count(row.streak) : 0;
  return {
    id: row.id, name: row.name, email: row.email, googleLinked: !!row.google_linked, passwordLogin: !!row.password_login, joined: row.created_at, lastSync: row.updated_at || null,
    language: /^[a-z]{2,3}$/.test(row.lang || '') ? row.lang : null, xp: count(row.xp), streak: current, bestStreak: count(row.best_streak),
    lessonsDone: count(row.lessons_done), lastActiveDay: day, goal: count(row.goal), wordsLearned: count(row.words), progress,
  };
}
/** Progress is the learner app's own save format; the server only checks it is a plain object. */
function progressState(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail(400, 'Invalid progress.');
  return value;
}

export function createApp(store, {origin, production = false, speech = speechLab(), kapi = kapiService(), google = null, sendReset = null, learnDir = new URL('../learn/dist/', import.meta.url)}) {
  // Explicit production domains; never trust arbitrary Host or forwarded headers.
  const allowedOrigins = new Set([origin, ...(production ? ['https://congolingo.com', 'https://www.congolingo.com', 'https://studio.congolingo.com'] : [])]);
  const cookieName = production ? '__Host-loba_session' : 'loba_session';
  const cookie = (token, age) => `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${production ? '; Secure' : ''}`;
  // Learners have their own session cookie; it never grants access to Studio.
  const learnerCookieName = production ? '__Host-loba_learner' : 'loba_learner';
  const learnerCookie = (token, age) => `${learnerCookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${production ? '; Secure' : ''}`;
  const googleCookieName = production ? '__Host-loba_google' : 'loba_google';
  const googleCookie = (token, age) => `${googleCookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${production ? '; Secure' : ''}`;
  const clientAddress = req => production ? (String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim() || req.socket.remoteAddress) : req.socket.remoteAddress;
  const startLearnerSession = async (res, learnerId, viaGoogle = false) => {
    const token = randomBytes(32).toString('hex');
    await store.createLearnerSession(hashToken(token), learnerId, viaGoogle);
    res.setHeader('Set-Cookie', viaGoogle ? [googleCookie('', 0), learnerCookie(token, 60 * 24 * 3600)] : learnerCookie(token, 60 * 24 * 3600));
  };
  return async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const json = (status, data) => { res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(data)); };
    try {
      const path = new URL(req.url, origin).pathname;
      const method = req.method;
      if (method === 'POST' && path === '/api/feedback') {
        if (!allowedOrigins.has(req.headers.origin)) throw fail(403, 'Request origin is not allowed.');
        if (!(await store.loginAllowed(hashToken('feedback:' + clientAddress(req))))) throw fail(429, 'Please try again later.');
        const input = await body(req, 9 * 1024 * 1024);
        const attachments = input?.images ?? [];
        if (!Array.isArray(attachments) || attachments.length > 3) throw fail(400, 'Maximum 3 images.');
        const images = attachments.map(value => {
          if (typeof value !== 'string' || value.length > 2800000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw fail(400, 'Invalid image.');
          const data = Buffer.from(value, 'base64');
          if (data.length > 2 * 1024 * 1024) throw fail(400, 'Image is too large.');
          const mime = data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png' : data[0] === 255 && data[1] === 216 && data[2] === 255 ? 'image/jpeg' : data.toString('ascii',0,4) === 'RIFF' && data.toString('ascii',8,12) === 'WEBP' ? 'image/webp' : null;
          if (!mime) throw fail(400, 'Use JPEG, PNG or WebP images.');
          return {data,mime};
        });
        const clean = (key, max, required = true) => {
          const value = typeof input?.[key] === 'string' ? input[key].trim() : '';
          if ((required && !value) || value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)) throw fail(400, 'Please check your feedback details.');
          return value;
        };
        const data = {name:clean('name',80),email:clean('email',254).toLowerCase(),title:clean('title',120),details:clean('details',5000),device:clean('device',160,false),platform:input?.platform,kind:input?.kind};
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email) || !['ios','android','web'].includes(data.platform) || !['bug','idea','other'].includes(data.kind) || input?.consent !== true) throw fail(400, 'Please check your email, platform and consent.');
        const id = await store.addFeedback(data, images);
        return json(201, {id});
      }
      if (method === 'POST' && path === '/api/testers') {
        if (!allowedOrigins.has(req.headers.origin)) throw fail(403, 'Request origin is not allowed.');
        if (!(await store.loginAllowed(hashToken('testers:' + clientAddress(req))))) throw fail(429, 'Please try again later.');
        const input = await body(req, 4096);
        const name = typeof input?.name === 'string' ? input.name.trim() : '';
        const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
        if (!name || name.length > 80 || /[<>\x00-\x1f]/.test(name) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !['ios','android'].includes(input?.platform) || input?.consent !== true) throw fail(400, 'Please enter your name, a valid email, your platform and consent.');
        const phone = testerNumber(phoneLib, input.country, input.phone);
        if (!phone || input.channelConsent !== true) throw fail(400, 'Check your mobile number and testing channel consent.');
        await store.joinTesters(name, email, input.platform, phone);
        return json(200, {ok:true});
      }
      if (method === 'GET' && path === '/health') { await store.healthy(); return json(200, {status:'ok'}); }
      // Native clients need no cookies to read published content. Drafts are never returned here.
      // The map game's content: one file shared by the website, this API and the iOS app.
      if (method === 'GET' && path === '/api/v1/map') {
        const data = await readFile(new URL('../data/drc-map.json', import.meta.url));
        res.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=300'});
        return res.end(data);
      }
      if (method === 'GET' && path === '/api/v1/lessons') return json(200, {schemaVersion:1, languages:await store.publishedLanguages(), lessons:await store.published()});
      // Teacher recordings are public once referenced by a lesson; ids are unguessable.
      if (path === '/api/v1/music' && method === 'GET') return json(200,{tracks:await store.music(true)});
      const musicStream = path.match(/^\/api\/v1\/music\/([0-9a-f-]{36})$/);
      if (musicStream && ['GET','HEAD'].includes(method)) {
        const song = await store.musicAudio(musicStream[1]);
        if (!song) throw fail(404,'Song not found.');
        return sendAudio(req,res,song,'private, no-store');
      }
      const recording = path.match(/^\/api\/v1\/audio\/([0-9a-f-]{36})$/);
      if (recording && ['GET','HEAD'].includes(method)) {
        const audio = await store.audio(recording[1]);
        if (!audio) throw fail(404, 'Recording not found.');
        return sendAudio(req, res, audio);
      }
      if (path.startsWith('/api/')) {
        if (!['GET','HEAD'].includes(method)) {
          if (!allowedOrigins.has(req.headers.origin)) throw fail(403, 'Request origin is not allowed.');
          if (path !== '/api/learn/speech' && path !== '/api/admin/speech' && path !== '/api/admin/ios-downloads' && path !== '/api/admin/audio' && path !== '/api/admin/music/upload' && !(req.headers['content-type'] || '').startsWith('application/json')) throw fail(415, 'Use application/json.');
        }
        if (method === 'POST' && path === '/api/public/learning-count') {
          if (!await countLearning(store.pool,await body(req,128))) throw fail(400,'Invalid counter.');
          res.writeHead(204); return res.end();
        }
        const productPhoto = path.match(/^\/api\/(shop|admin)\/products\/([a-z0-9-]{1,40})\/image$/);
        const sendPhoto = async (studio) => {
          const photo = await productImage(store.pool, productPhoto[2], studio);
          res.writeHead(200, {'Content-Type':'image/jpeg','Content-Length':photo.length,
            'Content-Security-Policy':"default-src 'none'; sandbox"});
          res.end(method==='HEAD'?undefined:photo);
        };
        if (productPhoto?.[1]==='shop' && ['GET','HEAD'].includes(method)) return await sendPhoto(false);
        if(path==='/api/shop' && method==='GET'){
          const {mode,countries}=shopConfig();
          return json(200,{mode,countries,products:await listProducts(store.pool)});
        }
        if(path==='/api/shop/checkout' && method==='POST'){
          if(!await store.loginAllowed(hashToken('shop:'+clientAddress(req)))) throw fail(429,'Try later.');
          const input=await body(req,8192);
          const products=input?.session ? [] : await listProducts(store.pool);
          return json(200,await shopCheckout(input,req.headers.origin,shopConfig(),fetch,products));
        }
        if(path==='/api/ios/release' && method==='GET')return json(200,{version:await release()});
        if(path==='/api/ios/device' && method==='POST'){
          const input=await body(req,2048);
          if(input?.token!=='' && !await store.loginAllowed(hashToken('push:'+clientAddress(req))))throw fail(429,'Try later.');
          return json(200,await register(store.pool,input));
        }
        if (path.startsWith('/api/learn/')) {
          if (path === '/api/learn/auth-options' && method === 'GET') return json(200, {google:!!google, googleOrigin:google?.origin || null, app:!!google, appProtocol:google ? 2 : null});
          if (path === '/api/learn/google/start' && method === 'GET') {
            if (!google) throw fail(404, 'Google sign-in is not configured.');
            const query = new URL(req.url, origin).searchParams;
            const link = query.get('link') === '1';
            const appChallenge = query.get('app') === '1' ? query.get('challenge') || '' : null;
            const appState = appChallenge !== null ? query.get('app_state') || '' : null;
            if (appChallenge !== null && (link || !/^[A-Za-z0-9_-]{43}$/.test(appChallenge) || !/^[A-Za-z0-9_-]{43}$/.test(appState))) throw fail(400, 'Invalid app sign-in request.');
            // Always use the registered host, including a host-only state cookie.
            if (req.headers.host !== new URL(google.origin).host) {
              res.writeHead(302, {Location:google.origin + '/api/learn/google/start' + (appChallenge ? `?app=1&challenge=${appChallenge}&app_state=${appState}` : link ? '?link=1' : '')}); return res.end();
            }
            if (!(await store.loginAllowed(hashToken(`google:${clientAddress(req)}`)))) throw fail(429, 'Too many sign-in attempts. Try again in 15 minutes.');
            let sessionHash = null;
            if (link) {
              sessionHash = hashToken(readCookie(req, learnerCookieName));
              if (!(await store.learnerSession(sessionHash))) throw fail(401, 'Sign in before connecting Google.');
            }
            const state = randomBytes(32).toString('base64url'), binding = randomBytes(32).toString('base64url');
            const verifier = randomBytes(32).toString('base64url'), nonce = randomBytes(32).toString('base64url');
            await store.saveGoogleAttempt({stateHash:hashToken(state), bindingHash:hashToken(binding), verifier, nonce, sessionHash, appChallenge, appState});
            res.setHeader('Set-Cookie', googleCookie(binding, 600));
            res.writeHead(302, {Location:google.authorizationUrl({state, nonce, challenge:createHash('sha256').update(verifier).digest('base64url')})}); return res.end();
          }
          if (path === '/api/learn/google/callback' && method === 'GET') {
            if (!google) throw fail(404, 'Google sign-in is not configured.');
            res.setHeader('Referrer-Policy', 'no-referrer');
            res.setHeader('Set-Cookie', googleCookie('', 0));
            let appReturn = null;
            try {
              const params = new URL(req.url, origin).searchParams;
              const state = params.get('state'), binding = readCookie(req, googleCookieName);
              if (req.headers.host !== new URL(google.origin).host || !state || state.length > 128 || !binding) throw new Error('Invalid state');
              const attempt = await store.consumeGoogleAttempt(hashToken(state), hashToken(binding));
              if (!attempt) throw new Error('Expired or reused state');
              // The app destination and proof are bound to this exact OAuth attempt, not a separate cookie.
              if (attempt.app_challenge && attempt.app_state) appReturn = {challenge:attempt.app_challenge, state:attempt.app_state};
              if (params.has('error')) throw fail(400, 'google_cancelled');
              const code = params.get('code');
              if (!code || code.length > 4096) throw new Error('Missing code');
              let linkId = null;
              if (attempt.session_hash) {
                const sessionHash = hashToken(readCookie(req, learnerCookieName));
                if (sessionHash !== attempt.session_hash) throw new Error('Session changed');
                const current = await store.learnerSession(sessionHash);
                if (!current) throw new Error('Session expired');
                linkId = current.id;
              }
              const identity = await google.exchange(code, attempt.verifier, attempt.nonce);
              const account = await store.googleLearner(identity, linkId);
              if (appReturn) {
                const handoff = randomBytes(32).toString('base64url');
                await store.saveAppHandoff(hashToken(handoff), account.id, appReturn.challenge);
                res.writeHead(302, {Location:`loba://auth?code=${handoff}&state=${appReturn.state}`}); return res.end();
              }
              await startLearnerSession(res, account.id, true);
              res.writeHead(302, {Location:google.origin + '/learn/auth-complete'}); return res.end();
            } catch (error) {
              const reason = ['google_cancelled','google_existing','google_link'].includes(error.message) ? error.message : 'google_failed';
              if (appReturn) { res.writeHead(302, {Location:`loba://auth?error=${reason}&state=${appReturn.state}`}); return res.end(); }
              res.writeHead(302, {Location:google.origin + '/learn/account?mode=login&authError=' + reason}); return res.end();
            }
          }
          if (path === '/api/learn/google/redeem' && method === 'POST') {
            if (!google) throw fail(404, 'Google sign-in is not configured.');
            if (!(await store.loginAllowed(hashToken(`google-redeem:${clientAddress(req)}`)))) throw fail(429, 'Too many sign-in attempts. Try again in 15 minutes.');
            const input = await body(req);
            const code = typeof input?.code === 'string' ? input.code : '';
            const verifier = typeof input?.verifier === 'string' ? input.verifier : '';
            if (!/^[A-Za-z0-9_-]{43}$/.test(code) || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) throw fail(401, 'Google sign-in failed or expired. Please try again.');
            const challenge = createHash('sha256').update(verifier).digest('base64url');
            // Atomic consumption with the proof: replay fails, and a wrong proof cannot spend a valid code.
            const handoff = await store.consumeAppHandoff(hashToken(code), challenge);
            if (!handoff) throw fail(401, 'Google sign-in failed or expired. Please try again.');
            const account = await store.learnerById(handoff.learner_id);
            if (!account) throw fail(401, 'Google sign-in failed or expired. Please try again.');
            await startLearnerSession(res, account.id, true);
            return json(200, {learner:publicLearner(account), progress:await store.progress(account.id)});
          }
          if (path === '/api/learn/forgot-password' && method === 'POST') {
            if (!sendReset) throw fail(503, 'Password recovery is temporarily unavailable.');
            const input = await body(req, 4096);
            const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
            if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email.');
            if (!await store.loginAllowed(hashToken('reset-ip:' + clientAddress(req)))) throw fail(429, 'Try again in 15 minutes.');
            if (await store.loginAllowed(hashToken('reset-email:' + email))) {
              const mobile = input.delivery === 'code';
              const secret = randomBytes(mobile ? 8 : 32).toString('hex');
              const token = mobile ? 'mobile-reset:' + email + ':' + secret : secret;
              if (await store.issuePasswordReset(email, hashToken(token))) {
                const french = input.lang === 'fr';
                const credential = mobile ? secret : origin + '/reset-password?lang=' + (french ? 'fr' : 'en') + '#' + secret;
                // Respond independently of mail delivery so account existence is private.
                void sendReset(email, credential, french, mobile).catch(() => console.error('Password reset email delivery failed'));
              }
            }
            return json(202, {ok:true});
          }
          if (path === '/api/learn/reset-password' && method === 'POST') {
            const input = await body(req, 4096);
            let token = input?.token;
            if (typeof input?.code === 'string') {
              const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
              const code = input.code.trim().toLowerCase();
              if (!email || !/^[a-f0-9]{16}$/.test(code)) throw fail(400, 'Check your email and reset code.');
              if (!await store.loginAllowed(hashToken('reset-code-ip:' + clientAddress(req)))) throw fail(429, 'Try again in 15 minutes.');
              token = 'mobile-reset:' + email + ':' + code;
            } else if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
              throw fail(400, 'Check your reset link.');
            }
            if (typeof input.password !== 'string' || input.password.length < LEARNER_PASSWORD_MIN || input.password.length > 256)
              throw fail(400, 'Check your reset link and password.');
            await store.resetPassword(hashToken(token), input.password);
            return json(200, {ok:true});
          }
          if (path === '/api/learn/signup' && method === 'POST') {
            const input = await body(req, PROGRESS_MAX_BYTES);
            const {email, password, name} = validateLearner(input, {signup:true});
            const allowed = await store.loginAllowed(hashToken(`learner-signup:${clientAddress(req)}`));
            if (!allowed) { res.setHeader('Retry-After','900'); throw fail(429, 'Too many accounts created from this connection. Try again in 15 minutes.'); }
            const state = input.state === undefined ? undefined : progressState(input.state);
            const learner = await store.createLearner({email, name, password, state});
            await startLearnerSession(res, learner.id);
            return json(201, {learner:publicLearner(learner), progress:await store.progress(learner.id)});
          }
          if (path === '/api/learn/login' && method === 'POST') {
            const {email, password} = validateLearner(await body(req), {signup:false});
            const allowed = await store.loginAllowed(hashToken(`learner-email:${email}`));
            const ipAllowed = await store.loginAllowed(hashToken(`learner-address:${clientAddress(req)}`));
            if (!allowed || !ipAllowed) { res.setHeader('Retry-After','900'); throw fail(429, 'Too many sign-in attempts. Try again in 15 minutes.'); }
            const learner = await store.learner(email);
            const valid = await verifyPassword(password, learner?.password_hash);
            if (!learner || !valid) throw fail(401, 'Email or password is incorrect.');
            await startLearnerSession(res, learner.id);
            return json(200, {learner:publicLearner(learner), progress:await store.progress(learner.id)});
          }
          const token = readCookie(req, learnerCookieName);
          const learner = token ? await store.learnerSession(hashToken(token)) : null;
          if (path === '/api/learn/me' && method === 'GET') return json(200, learner ? {learner:publicLearner(learner), progress:await store.progress(learner.id)} : {learner:null});
          if (!learner) throw fail(401, 'Sign in to continue.');
          if (path === '/api/learn/league' && method === 'POST') {
            const request = await body(req,160000);
            if (request?.action === 'accept' && !(await store.loginAllowed(hashToken('league-code:' + learner.id)))) {
              throw fail(429,'Too many invite attempts. Please try again later.');
            }
            return json(200,await league(store.pool,learner,request));
          }
          if (path === '/api/learn/kapi') {
            // The general transcription switch does not grant paid AI access.
            const available = kapi.available && speech.available.meta && speech.pilotAllowed?.(learner.email) === true;
            if (method === 'GET') return json(200,{available});
            if (method !== 'POST') throw fail(405,'Method not allowed.');
            if (!available) throw fail(503,'Kapi is unavailable.');
            const input = await body(req, 9000);
            const controller = new AbortController();
            const abort = () => controller.abort();
            res.once?.('close', abort);
            try {
              const page = await kapi.turn(learner.id,input,
                () => store.loginAllowed(hashToken('kapi-generation:'+learner.id)),controller.signal);
              return json(200,page);
            } finally { res.off?.('close',abort); }
          }
          if (path === '/api/learn/speech') {
            // Authorize the pilot only against the server-side learner session.
            // Client parameters never identify the account.
            const call = new URL(req.url,origin).searchParams.get('mode') === 'call';
            const available = speech.available.meta && (speech.learnerEnabled === true || (call && speech.pilotAllowed?.(learner.email) === true));
            if (method === 'GET') return json(200,{available});
            if (method !== 'POST') throw fail(405,'Method not allowed.');
            if (!available) throw fail(503,'Speaking practice is unavailable.');
            if (req.headers['content-type'] !== 'application/octet-stream') throw fail(415,'Expected PCM audio.');
            // 8 seconds of signed little-endian mono audio at 16 kHz. Never persist a learner clip.
            const pcm = await bytes(req,256000);
            if (pcm.length < 8000 || pcm.length % 2) throw fail(400,'Invalid audio.');
            let peak=0;
            for (let i=0;i<pcm.length;i+=2) peak=Math.max(peak,Math.abs(pcm.readInt16LE(i)));
            if (peak < 100) return json(200,{text:''});
            if (!await store.loginAllowed(hashToken('learner-speech:'+learner.id))) throw fail(429,'Try again in 15 minutes.');
            const {text,ms} = await speech.run('meta',pcm);
            return json(200,call ? {text,ms,provider:'meta'} : {text});
          }
          if (path === '/api/learn/progress' && method === 'PUT') {
            const input = await body(req, PROGRESS_MAX_BYTES);
            return json(200, await store.saveProgress(learner.id, progressState(input?.state)));
          }
          if (path === '/api/learn/profile' && method === 'PUT') {
            const input = await body(req);
            const name = typeof input?.name === 'string' ? input.name.replace(/[\u0000-\u001f<>]/g, '').trim() : '';
            if (!name || name.length > 40) throw fail(400, 'Enter your name (40 characters at most).');
            await store.renameLearner(learner.id, name);
            return json(200, {learner:{...publicLearner(learner), name}});
          }
          if (path === '/api/learn/logout' && method === 'POST') {
            await store.learnerLogout(hashToken(token));
            res.setHeader('Set-Cookie', learnerCookie('', 0));
            return json(200, {ok:true});
          }
          if (path === '/api/learn/account' && method === 'DELETE') {
            const input = await body(req);
            const full = await store.learnerById(learner.id);
            if (full?.password_hash) {
              if (typeof input?.password !== 'string' || !(await verifyPassword(input.password, full.password_hash))) throw fail(401, 'This password is incorrect.');
            } else if (!full?.google_sub || input?.confirm !== true || !learner.google_auth_at || Date.now() - new Date(learner.google_auth_at).getTime() > 10 * 60 * 1000) {
              throw fail(401, 'Reconnectez-vous avec Google, puis confirmez la suppression. / Sign in with Google again, then confirm deletion.');
            }
            await store.deleteLearner(learner.id);
            res.setHeader('Set-Cookie', learnerCookie('', 0));
            return json(200, {ok:true});
          }
          throw fail(404, 'Endpoint not found.');
        }
        if (path === '/api/auth/signup' && method === 'POST') {
          const input=await body(req);
          if (!input || typeof input.email !== 'string' || input.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim()) || typeof input.password !== 'string' || input.password.length < 14 || input.password.length > 256) throw fail(400,'Enter a valid email and a password of 14–256 characters.');
          const email=input.email.trim().toLowerCase();
          const allowed=await store.loginAllowed(hashToken(`signup-address:${clientAddress(req)}`));
          const emailAllowed=await store.loginAllowed(hashToken(`signup-email:${email}`));
          if(!allowed || !emailAllowed) { res.setHeader('Retry-After','900'); throw fail(429,'Too many sign-up attempts. Try again in 15 minutes.'); }
          await store.register(email,input.password);
          return json(201,{message:'Account created. An administrator must approve your access before you can manage lessons.'});
        }
        if (path === '/api/auth/login' && method === 'POST') {
          const input = await body(req);
          if (!input || typeof input.email !== 'string' || input.email.length > 254 || typeof input.password !== 'string' || input.password.length > 256) throw fail(400, 'Enter your email and password.');
          const email = input.email.toLowerCase().trim();
          // Railway's last forwarded address is the trusted ingress address; never trust the first.
          const allowed = await store.loginAllowed(hashToken(`email:${email}`));
          const ipAllowed = await store.loginAllowed(hashToken(`address:${clientAddress(req)}`));
          if (!allowed || !ipAllowed) { res.setHeader('Retry-After','900'); throw fail(429, 'Too many sign-in attempts. Try again in 15 minutes.'); }
          const admin = await store.admin(email);
          const valid = await verifyPassword(input.password, admin?.password_hash);
          if (!admin || !valid) throw fail(401, 'Email or password is incorrect.');
          if (admin.approved === false) throw fail(403, 'Your account is awaiting administrator approval.');
          const token = randomBytes(32).toString('hex');
          await store.createSession(hashToken(token), admin.id);
          res.setHeader('Set-Cookie',cookie(token,43200));
          return json(200,{user:{email:admin.email}});
        }
        const token = readCookie(req, cookieName);
        const tokenHash = hashToken(token);
        const user = token ? await store.session(tokenHash) : null;
        if (!user) throw fail(401, 'Sign in to continue.');
        if (path === '/api/auth/me' && method === 'GET') return json(200,{user});
        if (path === '/api/auth/logout' && method === 'POST') { await store.logout(tokenHash); res.setHeader('Set-Cookie',cookie('',0)); return json(200,{ok:true}); }
        if (path==='/api/admin/growth' && method==='GET') {
          const days=Number(new URL(req.url,origin).searchParams.get('days') ?? 30);
          const report=await growth(store.pool,days);
          return json(200,{...report,referrals:await referralTotals(store.pool,days)});
        }
        if (productPhoto?.[1]==='admin' && ['GET','HEAD'].includes(method)) return await sendPhoto(true);
        const productsRoute=path.match(/^\/api\/admin\/products(?:\/([a-z0-9-]{1,40})(\/restore)?)?$/);
        if (productsRoute) {
          const [,id,restore]=productsRoute;
          const canEdit=canManageShop(user.email);
          if (method==='GET' && !id)
            return json(200,{canEdit,mode:shopConfig().mode,products:await listProducts(store.pool,true)});
          if (!canEdit) throw fail(403,'Only shop managers can change products.');
          const action=!id ? (method==='POST'?'create':null)
            : restore ? (method==='POST'?'restore':null)
            : method==='PUT'?'edit':method==='DELETE'?'delete':null;
          if (!action) throw fail(405,'Method not allowed.');
          const input=await body(req,action==='delete'||action==='restore'?1024:2900000);
          const product=await changeProduct(store.pool,user.email,action,id,input);
          return json(action==='create'?201:200,{product});
        }
        if(path==='/api/admin/ios-updates'){
          const owner=!!user.email && user.email.toLowerCase()===process.env.ADMIN_EMAIL?.trim().toLowerCase();
          if(method==='GET')return json(200,await overview(store.pool,await release(),owner));
          if(!owner)throw fail(403,'Only the Studio owner can send update alerts.');
          if(method!=='POST')throw fail(405,'Method not allowed.');
          return json(200,await broadcast(store.pool,await release(),await body(req,512)));
        }
        if (path === '/api/admin/speech') {
          if (method === 'GET') return json(200,speech.available);
          if (method !== 'POST') throw fail(405,'Method not allowed.');
          const provider = new URL(req.url,origin).searchParams.get('provider');
          if (!['meta','scribe'].includes(provider)) throw fail(400,'Unknown provider.');
          if (req.headers['content-type'] !== 'application/octet-stream') throw fail(415,'Expected PCM audio.');
          const pcm = await bytes(req, 20 * 16000 * 2);
          if (pcm.length < 3200 || pcm.length % 2) throw fail(400,'Invalid audio.');
          if (!await store.loginAllowed(hashToken('speech:' + provider + ':' + user.email))) throw fail(429,'Try again in 15 minutes.');
          return json(200,await speech.run(provider,pcm));
        }
        if (path === '/api/admin/feedback' && method === 'GET') {
          const raw = new URL(req.url, origin).searchParams.get('page') || '1';
          if (!/^[1-9]\d{0,6}$/.test(raw)) throw fail(400, 'Invalid page.');
          return json(200, await store.feedbackPage(Number(raw)));
        }
        const imageMatch = path.match(/^\/api\/admin\/feedback-images\/([0-9a-f-]{36})$/i);
        if (imageMatch && method === 'GET') {
          const image = await store.feedbackImage(imageMatch[1]);
          if (!image) throw fail(404, 'Image not found.');
          res.writeHead(200, {'Content-Type':image.mime,'Content-Length':image.data.length,'Content-Disposition':'inline','Content-Security-Policy':"default-src 'none'; sandbox"});
          return res.end(image.data);
        }
        const feedbackMatch = path.match(/^\/api\/admin\/feedback\/([0-9a-f-]{36})$/i);
        if (feedbackMatch && method === 'PATCH') {
          const input = await body(req, 1024);
          if (!['new','reviewing','resolved'].includes(input?.status)) throw fail(400, 'Invalid status.');
          await store.updateFeedback(feedbackMatch[1], input.status);
          return json(200, {ok:true});
        }
        if (path === '/api/admin/testers'  && method === 'GET') return json(200, {testers:await store.testers()});
        if (path === '/api/admin/activity' && method === 'GET') {
          const raw = new URL(req.url, origin).searchParams.get('page') || '1';
          if (!/^[1-9]\d{0,6}$/.test(raw)) throw fail(400, 'Invalid activity page.');
          return json(200, await store.activityPage(Number(raw), 20));
        }
        if (path === '/api/admin/ios-downloads') {
          if (method === 'POST') {
            const report = dailyDownloads(await bytes(req, 8 * 1024 * 1024));
            await store.saveDownloadDay(report);
            return json(200, {day: report.day});
          }
          if (method === 'GET') return json(200, {days: await store.downloadDays()});
        }
        if (path === '/api/admin/learners' && method === 'GET') return json(200,{learners:(await store.learnerList()).map(learnerSummary)});
        if (path === '/api/admin/accounts' && method === 'GET') return json(200,{accounts:await store.pendingAccounts()});
        const approval=path.match(/^\/api\/admin\/accounts\/([0-9a-f-]{36})\/approve$/i);
        if (approval && method === 'POST') { await store.approveAccount(approval[1],user.email); return json(200,{ok:true}); }
        if (path === '/api/admin/music' && method === 'GET') return json(200,{tracks:await store.music()});
        if (path === '/api/admin/music/upload' && method === 'POST') {
          const data = await bytes(req,15 * 1024 * 1024), mime = sniffAudio(data);
          if (!mime) throw fail(415,'Upload an audio file.');
          const id = randomUUID();
          await store.addMusic({id,title:'New song',mime,data});
          return json(201,{id});
        }
        const musicEdit = path.match(/^\/api\/admin\/music\/([0-9a-f-]{36})(\/audio)?$/);
        if (musicEdit && musicEdit[2] && ['GET','HEAD'].includes(method)) {
          const song = await store.musicAudio(musicEdit[1],true);
          if (!song) throw fail(404,'Song not found.');
          return sendAudio(req,res,song,'private, no-store');
        }
        if (musicEdit && !musicEdit[2] && method === 'PUT') {
          const input = await body(req,4096);
          if (!input || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 100 || typeof input.credit !== 'string' || input.credit.length > 500 || typeof input.enabled !== 'boolean' || !Number.isInteger(input.position) || input.position < 0 || input.position > 999) throw fail(400,'Check the song title, credit, status and order.');
          await store.updateMusic(musicEdit[1],{...input,title:input.title.trim()});
          return json(200,{ok:true});
        }
        if (path === '/api/admin/audio' && method === 'POST') {
          const data = await bytes(req, AUDIO_MAX_BYTES);
          const mime = sniffAudio(data);
          if (!mime) throw fail(415, 'Upload an audio recording (MP3, M4A, WAV, OGG or WebM).');
          const id = randomUUID();
          await store.saveAudio({id, mime, data, email: user.email});
          return json(201, {id});
        }
        if (path === '/api/admin/lessons' && method === 'GET') return json(200,{lessons:await store.lessons(),languages:await store.languages(),activity:await store.activity(),learners:await store.learnerCount()});
        if (path === '/api/admin/lessons' && method === 'POST') {
          const input = await body(req);
          return json(201,{lesson:await store.mutate({id:randomUUID(),content:validateLesson(input, await store.languageCodes()),action:'created',email:user.email})});
        }
        if (path === '/api/admin/languages' && method === 'POST') {
          return json(201,{language:await store.saveLanguage({language:validateLanguage(await body(req),{create:true}),email:user.email})});
        }
        const languagePath = path.match(/^\/api\/admin\/languages\/([a-z]{2,3})$/);
        if (languagePath && LANGUAGE_CODE.test(languagePath[1]) && method === 'PUT') {
          return json(200,{language:await store.saveLanguage({language:validateLanguage(await body(req),{create:false}),code:languagePath[1],email:user.email})});
        }
        if (languagePath && method === 'DELETE') { await store.deleteLanguage({code:languagePath[1],email:user.email}); return json(200,{ok:true}); }
        const match = path.match(/^\/api\/admin\/lessons\/([a-zA-Z0-9-]+)(?:\/(publish|unpublish))?$/);
        if (match && (method==='PUT' && !match[2] || method==='DELETE' && !match[2] || method==='POST' && match[2])) {
          const input = await body(req);
          const action = method==='PUT'?'saved':method==='DELETE'?'deleted':match[2]==='publish'?'published':'unpublished';
          if (!input || typeof input !== 'object') throw fail(400, 'Invalid lesson request.');
          const content = action==='saved'?validateLesson(input, await store.languageCodes()):undefined;
          return json(200,{lesson:await store.mutate({id:match[1],content,version:input.version,action,email:user.email})});
        }
        throw fail(404, 'Endpoint not found.');
      }
      if (method !== 'GET' && method !== 'HEAD') throw fail(405, 'Method not allowed.');
      const studio = String(req.headers.host || '').split(':')[0].toLowerCase() === 'studio.congolingo.com';
      if (studio || path === '/studio' || path === '/learn/account') res.setHeader('X-Robots-Tag','noindex');
      if (!studio && await discovery(path, res, store, method)) return;
      if (path === '/') {
        const studioHost = String(req.headers.host || '').toLowerCase() === 'studio.congolingo.com';
        res.writeHead(302, {Location: studioHost ? '/studio' : '/learn/'}); return res.end();
      }
      if (path.startsWith('/learn/arcade/')) return await arcade(req,res,path.slice('/learn/arcade/'.length));
      if (path === '/learn' || path.startsWith('/learn/')) return await serveLearn(req, res, path, method, learnDir);
      const files = {
        '/learning-counts.js':'./learning-counts.js',
        '/discovery.css':'./discovery.css',
        '/discovery.js':'./discovery-client.js',
        '/admin/growth.js':'../admin/growth.js',
        '/admin/products.js':'../admin/products.js',
        '/admin/goods.webp':'../learn/src/shop/goods.webp',
        '/admin/play.webp':'../learn/src/shop/play.webp',
        '/testers/phone.js':'../node_modules/libphonenumber-js/bundle/libphonenumber-min.js',
        '/testers/number.js':'../testers/number.js',
        '/community/forms.js':'../community/forms.js',
        '/community/dela.woff2':'../learn/src/landing/family/dela-gothic-one-latin-400-normal.woff2',
        '/community/figtree.woff2':'../learn/src/landing/family/figtree-latin-wght-normal.woff2',
        '/community/wave.webp':'../learn/src/kapi/kapi-wave.webp',
        '/community/kapi-0.webp':'../learn/src/landing/family/kapi-0.webp',
        '/community/kapi-1.webp':'../learn/src/landing/family/kapi-1.webp',
        '/community/kapi-2.webp':'../learn/src/landing/family/kapi-2.webp',
        '/reset-password':'../recovery/index.html','/reset-password/':'../recovery/index.html','/recovery/form.js':'../recovery/form.js','/recovery/style.css':'../recovery/style.css','/support':'../mobile/support.html','/support/':'../mobile/support.html','/privacy':'../mobile/privacy.html','/privacy/':'../mobile/privacy.html','/feedback':'../feedback/index.html','/feedback/':'../feedback/index.html','/feedback/app.js':'../feedback/app.js','/feedback/style.css':'../feedback/style.css','/creators':'../creators/index.html','/creators/':'../creators/index.html','/creators/app.js':'../creators/app.js','/creators/style.css':'../creators/style.css','/testers':'../testers/index.html','/testers/':'../testers/index.html','/testers/app.js':'../testers/app.js','/testers/style.css':'../testers/style.css','/studio':'../admin/index.html','/studio/':'../admin/index.html','/admin':'../admin/index.html','/admin/':'../admin/index.html','/admin/i18n.js':'../admin/i18n.js','/admin/audio-cleanup.js':'../admin/audio-cleanup.js','/admin/speech.js':'../admin/speech.js','/admin/app.js':'../admin/app.js','/admin/style.css':'../admin/style.css','/privacy.html':'../privacy.html','/manifest.webmanifest':'../manifest.webmanifest','/icons/icon-192.png':'../icons/icon-192.png','/icons/icon-512.png':'../icons/icon-512.png','/icons/icon-maskable-512.png':'../icons/icon-maskable-512.png','/icons/apple-touch-icon.png':'../icons/apple-touch-icon.png'};
      const file = path === '/signup' || path === '/signup/' ? '../admin/index.html' : files[path]; if (!file) throw fail(404,'Page not found.');
      res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      const ext = file.split('.').at(-1);
      const mime = {webp:'image/webp',woff2:'font/woff2',json:'application/json',html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',webmanifest:'application/manifest+json'}[ext];
      const data = await readFile(new URL(file,import.meta.url));
      res.writeHead(200,{'Content-Type':mime + (['webp','woff2','png'].includes(ext)?'':'; charset=utf-8')}); res.end(method==='HEAD'?undefined:data);
    } catch(error) {
      if (!error.status) console.error('Request failed:',error.code || error.name);
      json(error.status || 500,{error:error.status?error.message:'Something went wrong. Please try again.'});
    }
  };
}
