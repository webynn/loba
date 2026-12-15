import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { createApp } from '../server/app.js';
import { hashPassword, verifyPassword, hashToken, validateLesson, sniffAudio, fail } from '../server/security.js';

const lesson={language:'ln',position:1,title:'Mbote !',titleEn:'Greetings',icon:'👋',tip:'Welcome',words:[{term:'Mbote',fr:'Bonjour',en:'Hello'}],sentences:[{fr:'Je vais bien',en:'I am well',answer:'Nazali malamu',distractors:['yo']}]};
const origin='https://studio.example.com';
async function invoke(app,{url='/',method='GET',headers={},data,raw}={}) {
  const payload=raw ?? (data===undefined?'':JSON.stringify(data));
  const req=Readable.from(payload?[Buffer.from(payload)]:[]);
  Object.assign(req,{url,method,headers,socket:{remoteAddress:'127.0.0.1'}});
  const result={headers:{},status:200};
  const res={setHeader(k,v){result.headers[k.toLowerCase()]=v},writeHead(status,values){result.status=status;for(const [k,v] of Object.entries(values||{}))this.setHeader(k,v)},end(value){result.raw=String(value??'');try{result.data=JSON.parse(result.raw)}catch{}}};
  await app(req,res); return result;
}
function fakeStore() {
  const lessons=new Map();const sessions=new Map();const activity=[];
  return {
    lessonsMap:lessons,sessions,allowed:true,
    languageRows:[{code:'ln',name_fr:'Lingala',name_en:'Lingala',color:'#1c9bef',position:1,published:true},{code:'sw',name_fr:'Swahili',name_en:'Swahili',color:'#2bb673',position:2,published:true}],
    async languages(){return this.languageRows},async publishedLanguages(){return this.languageRows.filter(l=>l.published)},async languageCodes(){return this.languageRows.map(l=>l.code)},async learnerCount(){return this.learnersMap.size},
    async saveLanguage({language,code}){if(!code){if(this.languageRows.some(l=>l.code===language.code))throw fail(409,'exists');this.languageRows.push(language);return language}const row=this.languageRows.find(l=>l.code===code);if(!row)throw fail(404,'Language not found.');Object.assign(row,language);return row},
    async deleteLanguage({code}){if([...lessons.values()].some(l=>l.content.language===code))throw fail(409,'in use');this.languageRows=this.languageRows.filter(l=>l.code!==code)},
    learnersMap:new Map(),learnerSessions:new Map(),progressMap:new Map(),
    async createLearner({email,name,password,state}){if([...this.learnersMap.values()].some(l=>l.email===email))throw fail(409,'An account already exists for this email. Sign in instead.');const id=`learner-${this.learnersMap.size+1}`;this.learnersMap.set(id,{id,email,name,password_hash:await hashPassword(password)});if(state)this.progressMap.set(id,{state,updated_at:'now'});return{id,email,name}},
    async learner(email){return [...this.learnersMap.values()].find(l=>l.email===email)},async learnerById(id){return this.learnersMap.get(id)},
    async createLearnerSession(hash,id){this.learnerSessions.set(hash,id)},async learnerSession(hash){const id=this.learnerSessions.get(hash);const l=id&&this.learnersMap.get(id);return l&&{id:l.id,email:l.email,name:l.name}},
    async learnerLogout(hash){this.learnerSessions.delete(hash)},async progress(id){return this.progressMap.get(id)||null},async saveProgress(id,state){this.progressMap.set(id,{state,updated_at:'later'});return{updated_at:'later'}},
    async learnerList(){return [...this.learnersMap.values()].map(l=>{const st=this.progressMap.get(l.id)?.state||{};return{id:l.id,name:l.name,email:l.email,created_at:'2026-11-01T00:00:00Z',updated_at:null,lang:st.lang??null,xp:st.xp==null?null:String(st.xp),streak:st.streak==null?null:String(st.streak),best_streak:null,lessons_done:st.lessonsDone==null?null:String(st.lessonsDone),last_active_day:st.lastActiveDay??null,goal:null,progress:st.progress||{},words:Object.values(st.words||{}).filter(w=>w.level>=1).length}})},
    async renameLearner(id,name){this.learnersMap.get(id).name=name},async deleteLearner(id){this.learnersMap.delete(id);this.progressMap.delete(id)},
    async healthy(){},async loginAllowed(){return this.allowed},async admin(){return this.user},
    async createSession(hash,id){sessions.set(hash,{id,email:this.user.email})},async session(hash){return sessions.get(hash)},async logout(hash){sessions.delete(hash)},
    audioMap:new Map(),async saveAudio({id,mime,data}){this.audioMap.set(id,{mime,data})},async audio(id){return this.audioMap.get(id)},
    async lessons(){return [...lessons.values()]},async activity(){return activity},
    async published(){return [...lessons.values()].filter(r=>r.published).map(r=>({id:r.id,content:r.published,version:r.published_version}))},
    async mutate({id,content,action,version}){
      let row=lessons.get(id);
      if(action==='created'){row={id,content,version:1,published:null};lessons.set(id,row)}
      else{if(!row)throw fail(404,'Lesson not found.');if(version!==row.version)throw fail(409,'Conflict');
        if(action==='saved'){row.content=content;row.version++}
        if(action==='published'){if(!row.content.words.length)throw fail(400,'Add vocabulary');row.published=structuredClone(row.content);row.published_version=++row.version}
        if(action==='unpublished'){row.published=null;row.published_version=null;row.version++}
        if(action==='deleted'){if(row.published)throw fail(409,'Unpublish first');lessons.delete(id)}
      }return structuredClone(row);
    }
  };
}
function authenticated(){const store=fakeStore();store.sessions.set(hashToken('test-session'),{id:'editor',email:'editor@example.com'});return{store,app:createApp(store,{origin,production:true}),headers:{origin,'content-type':'application/json',cookie:'__Host-loba_session=test-session'}}}

test('public signup validates input, limits attempts and cannot grant access',async()=>{
  const {store,app,headers}=authenticated();
  let registered;
  store.register=async(email,password)=>{registered={email,password}};
  const data={email:' New@Example.com ',password:'temporary-test-password',approved:true};
  const signup={url:'/api/auth/signup',method:'POST',headers:{origin,'content-type':'application/json'}};
  assert.equal((await invoke(app,{...signup,data:{...data,password:'short'}})).status,400);
  assert.equal((await invoke(app,{...signup,data:{...data,email:'bad'}})).status,400);
  assert.equal((await invoke(app,{...signup,headers:{...signup.headers,origin:'https://attacker.example'},data})).status,403);
  const result=await invoke(app,{...signup,data});
  assert.equal(result.status,201); assert.equal(result.headers['set-cookie'],undefined);
  assert.deepEqual(registered,{email:'new@example.com',password:data.password});
  store.allowed=false; assert.equal((await invoke(app,{...signup,data})).status,429); store.allowed=true;
  store.user={id:'pending',email:'new@example.com',approved:false,password_hash:await hashPassword(data.password)};
  const login=await invoke(app,{url:'/api/auth/login',method:'POST',headers:signup.headers,data:{email:'new@example.com',password:data.password}});
  assert.equal(login.status,403); assert.equal(login.headers['set-cookie'],undefined);
  assert.equal((await invoke(app,{url:'/api/admin/accounts'})).status,401);
  assert.equal((await invoke(app,{url:'/api/admin/accounts/12345678-1234-1234-1234-123456789012/approve',method:'POST',headers:signup.headers,data:{}})).status,401);
  store.pendingAccounts=async()=>[{id:'pending',email:'new@example.com'}];
  assert.equal((await invoke(app,{url:'/api/admin/accounts',headers})).data.accounts.length,1);
  let approved=false;store.approveAccount=async()=>{approved=true};
  assert.equal((await invoke(app,{url:'/api/admin/accounts/12345678-1234-1234-1234-123456789012/approve',method:'POST',headers,data:{}})).status,200);
  assert.equal(approved,true);
  assert.equal((await invoke(app,{url:'/signup'})).status,200);
});

test('password hashing is salted and rejects incorrect credentials',async()=>{
  const password='a-unique-long-test-password';const first=await hashPassword(password),second=await hashPassword(password);
  assert.notEqual(first,second);assert.ok(await verifyPassword(password,first));assert.equal(await verifyPassword('wrong',first),false);assert.equal(await verifyPassword(password,undefined),false);
});
test('the map game content is public and complete',async()=>{
  const app=createApp(fakeStore(),{origin});
  const map=await invoke(app,{url:'/api/v1/map'});
  assert.equal(map.status,200);assert.equal(map.data.schemaVersion,1);assert.equal(map.data.provinces.length,26);
  const ids=map.data.regions.flatMap(r=>r.provinces);
  assert.deepEqual([...ids].sort(),map.data.provinces.map(p=>p.id).sort());
  for(const p of map.data.provinces){assert.ok(p.name&&p.capital&&p.fact.fr&&p.fact.en&&p.hint.fr&&p.d.startsWith('M')&&p.c.length===2&&p.box.length===4)}
  assert.ok(map.data.history.length>=10&&map.data.culture.length>=10);
});
test('all 24 imported units validate, retain their original identity and have vocabulary',async()=>{
  const data=JSON.parse(await readFile(new URL('../data/lessons.json',import.meta.url)));
  assert.equal(data.length,24);assert.equal(new Set(data.map(l=>l.id)).size,24);
  for(const code of ['ln','sw'])assert.equal(data.filter(l=>l.language===code).length,12);
  for(const item of data){assert.ok(validateLesson(item).words.length);assert.ok(item.id.startsWith(item.language+'-'))}
});
test('content validation rejects malformed fields and excessive sizes',()=>{
  assert.throws(()=>validateLesson({...lesson,language:'xx'}),{status:400});
  assert.throws(()=>validateLesson({...lesson,title:' '}),{status:400});
  assert.throws(()=>validateLesson({...lesson,position:0}),{status:400});
  assert.throws(()=>validateLesson({...lesson,words:[null]}),{status:400});
  // Example sentences for the word puzzle are optional; translations without a sentence are dropped.
  const withExample=validateLesson({...lesson,words:[{term:'Mbote',fr:'Bonjour',example:' Mbote na yo ! ',exampleFr:'Bonjour à toi !',exampleEn:''},{term:'Te',fr:'Non',exampleFr:'orphan'}]}).words;
  assert.deepEqual(withExample[0],{term:'Mbote',fr:'Bonjour',en:'',example:'Mbote na yo !',exampleFr:'Bonjour à toi !'});
  assert.deepEqual(withExample[1],{term:'Te',fr:'Non',en:''});
  assert.throws(()=>validateLesson({...lesson,words:[{term:'Mbote',fr:'Bonjour',example:'x'.repeat(301)}]}),{status:400});
  assert.throws(()=>validateLesson({...lesson,words:Array(101).fill(lesson.words[0])}),{status:400});
  assert.throws(()=>validateLesson({...lesson,sentences:[{...lesson.sentences[0],distractors:'bad'}]}),{status:400});
  assert.equal(validateLesson({...lesson,privilege:'admin'}).privilege,undefined);
});
test('admin endpoints require authentication and reject cross-origin writes',async()=>{
  const {app,headers}=authenticated();
  assert.equal((await invoke(app,{url:'/api/admin/lessons'})).status,401);
  assert.equal((await invoke(app,{url:'/api/admin/lessons',method:'POST',headers:{...headers,origin:'https://attacker.example'},data:lesson})).status,403);
  assert.equal((await invoke(app,{url:'/api/admin/lessons',method:'POST',headers:{...headers,'content-type':'text/plain'},data:lesson})).status,415);
});
test('login creates a secure opaque session, and logout revokes it',async()=>{
  const store=fakeStore();store.user={id:'admin-1',email:'editor@example.com',password_hash:await hashPassword('correct-test-password')};
  const app=createApp(store,{origin,production:true});const headers={origin,'content-type':'application/json'};
  const wrong=await invoke(app,{url:'/api/auth/login',method:'POST',headers,data:{email:store.user.email,password:'wrong'}});assert.equal(wrong.status,401);
  const result=await invoke(app,{url:'/api/auth/login',method:'POST',headers,data:{email:store.user.email,password:'correct-test-password'}});
  assert.equal(result.status,200);assert.match(result.headers['set-cookie'],/HttpOnly; SameSite=Strict; Max-Age=43200; Secure/);
  const cookie=result.headers['set-cookie'].split(';')[0];const token=cookie.split('=')[1];assert.equal(token.length,64);assert.ok(store.sessions.has(hashToken(token)));assert.ok(!store.sessions.has(token));
  assert.equal((await invoke(app,{url:'/api/auth/me',headers:{cookie}})).status,200);
  assert.equal((await invoke(app,{url:'/api/auth/logout',method:'POST',headers:{...headers,cookie},data:{}})).status,200);
  assert.equal((await invoke(app,{url:'/api/auth/me',headers:{cookie}})).status,401);
});
test('login is rate-limited before credential checks and validates null input',async()=>{
  const store=fakeStore();store.allowed=false;const app=createApp(store,{origin});const options={url:'/api/auth/login',method:'POST',headers:{origin,'content-type':'application/json'}};
  const limited=await invoke(app,{...options,data:{email:'test@example.com',password:'test'}});assert.equal(limited.status,429);assert.equal(limited.headers['retry-after'],'900');
  assert.equal((await invoke(app,{...options,data:null})).status,400);
});
test('draft/create/edit/publish/unpublish/delete API workflow preserves public snapshots',async()=>{
  const {app,headers}=authenticated();const request=(url,method,data)=>invoke(app,{url,method,headers,data});
  let result=await request('/api/admin/lessons','POST',lesson);assert.equal(result.status,201);const id=result.data.lesson.id;
  let current=result.data.lesson;
  assert.equal((await invoke(app,{url:'/api/v1/lessons'})).data.lessons.length,0);
  result=await request(`/api/admin/lessons/${id}/publish`,'POST',{version:current.version});current=result.data.lesson;assert.equal(result.status,200);
  const published=(await invoke(app,{url:'/api/v1/lessons'})).data.lessons[0];assert.equal(published.content.title,lesson.title);assert.equal(published.published,undefined);
  result=await request(`/api/admin/lessons/${id}`,'PUT',{...lesson,title:'Changed privately',version:current.version});current=result.data.lesson;
  assert.equal((await invoke(app,{url:'/api/v1/lessons'})).data.lessons[0].content.title,lesson.title);
  assert.equal((await request(`/api/admin/lessons/${id}`,'PUT',{...lesson,version:1})).status,409);
  assert.equal((await request(`/api/admin/lessons/${id}`,'DELETE',{version:current.version})).status,409);
  result=await request(`/api/admin/lessons/${id}/unpublish`,'POST',{version:current.version});current=result.data.lesson;
  assert.equal((await invoke(app,{url:'/api/v1/lessons'})).data.lessons.length,0);
  assert.equal((await request(`/api/admin/lessons/${id}`,'DELETE',{version:current.version})).status,200);
  assert.equal((await request('/api/admin/lessons','GET')).data.lessons.length,0);
});
test('invalid and oversized JSON requests are rejected',async()=>{
  const {app,headers}=authenticated();const options={url:'/api/admin/lessons',method:'POST',headers};
  assert.equal((await invoke(app,{...options,raw:'not json'})).status,400);
  assert.equal((await invoke(app,{...options,raw:' '.repeat(200001)})).status,413);
});
test('static serving exposes only allowlisted assets and includes restrictive headers',async()=>{
  const {app}=authenticated();const index=await invoke(app,{url:'/studio'});assert.equal(index.status,200);assert.match(index.raw,/CongoLingo Studio/);assert.match(index.headers['content-security-policy'],/script-src 'self'/);
  for(const path of ['/.env','/server/store.js','/data/lessons.json','/../.env','/sw.js'])assert.equal((await invoke(app,{url:path})).status,404,path);
  assert.equal((await invoke(app,{url:'/admin/app.js'})).status,200);
  assert.equal((await invoke(app,{url:'/admin/style.css'})).status,200);
});
test('dashboard element references match the HTML',async()=>{
  const html=await readFile(new URL('../admin/index.html',import.meta.url),'utf8');const js=await readFile(new URL('../admin/app.js',import.meta.url),'utf8');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,'Duplicate IDs');
  for(const match of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(match[1]),`Missing #${match[1]}`);
});

test('learner app is served as a single-page app from /learn without exposing other files',async()=>{
  const {mkdtemp,mkdir,writeFile}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {pathToFileURL}=await import('node:url');
  const dir=await mkdtemp(join(tmpdir(),'loba-learn-'));await mkdir(join(dir,'assets'));
  await writeFile(join(dir,'index.html'),'<!doctype html><div id="root"></div>');await writeFile(join(dir,'assets','index-AbC123.js'),'console.log(1)');
  await writeFile(join(dir,'assets','font-x.woff2'),'woff');await writeFile(join(dir,'manifest.webmanifest'),'{}');await writeFile(join(dir,'secret.txt'),'no');
  const app=createApp(fakeStore(),{origin,production:true,learnDir:pathToFileURL(dir+'/')});
  for(const url of ['/learn','/learn/','/learn/practice','/learn/lesson/ln-mbote?n=2']){
    const r=await invoke(app,{url});assert.equal(r.status,200,url);assert.ok(r.headers['content-type'].startsWith('text/html'));assert.match(r.raw,/id="root"/);
    assert.match(r.headers['content-security-policy'],/script-src 'self';/);assert.equal(r.headers['cache-control'],'no-store');
  }
  const js=await invoke(app,{url:'/learn/assets/index-AbC123.js'});assert.equal(js.status,200);assert.ok(js.headers['content-type'].startsWith('text/javascript'));assert.match(js.headers['cache-control'],/immutable/);
  assert.equal((await invoke(app,{url:'/learn/assets/font-x.woff2'})).headers['content-type'],'font/woff2');
  assert.equal((await invoke(app,{url:'/learn/manifest.webmanifest'})).status,200);
  for(const url of ['/learn/secret.txt','/learn/assets/missing.js','/learn/assets/.hidden.js','/learn/assets/x.txt','/learn/assets/%2e%2e%2fsecret.txt','/learn/../server/store.js','/learn/server/store.js','/learn/.env','/learn/package.json','/learner.js','/lottie-parrot.json'])
    assert.equal((await invoke(app,{url})).status,404,url);
  const unbuilt=createApp(fakeStore(),{origin,production:true,learnDir:pathToFileURL(join(dir,'missing')+'/')});
  assert.equal((await invoke(unbuilt,{url:'/learn'})).status,503);
});

test('learner scripts parse and animations need no remote images',async()=>{
  const {Script}=await import('node:vm');
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>new Script(m[1]));
  for(const file of ['lottie-parrot.json','lottie-celebrate.json']){
    const animation=JSON.parse(await readFile(new URL('../'+file,import.meta.url)));
    assert.ok(animation.layers.length>0);assert.ok(animation.fr>0);
    assert.ok(animation.assets.every(a=>!a.p));
  }
});

test('teachers upload recordings that learners can stream; other content is refused',async()=>{
  const {app,headers}=authenticated();
  const webm=Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.alloc(60,7)]);
  const upload=(raw,extra={})=>invoke(app,{url:'/api/admin/audio',method:'POST',headers:{...headers,'content-type':'audio/webm',...extra},raw});
  const made=await upload(webm);assert.equal(made.status,201);assert.match(made.data.id,/^[0-9a-f-]{36}$/);
  assert.equal((await upload(Buffer.from('<script>alert(1)</script> not audio'))).status,415);
  assert.equal((await upload(Buffer.alloc(1_600_000,1))).status,413);
  assert.equal((await upload(webm,{cookie:''})).status,401);
  assert.equal((await upload(webm,{origin:'https://evil.example'})).status,403);
  const full=await invoke(app,{url:`/api/v1/audio/${made.data.id}`});
  assert.equal(full.status,200);assert.equal(full.headers['content-type'],'audio/webm');assert.match(full.headers['cache-control'],/immutable/);assert.equal(full.headers['x-content-type-options'],'nosniff');
  const part=await invoke(app,{url:`/api/v1/audio/${made.data.id}`,headers:{range:'bytes=0-9'}});
  assert.equal(part.status,206);assert.equal(part.headers['content-range'],'bytes 0-9/64');assert.equal(part.headers['content-length'],10);
  assert.equal((await invoke(app,{url:`/api/v1/audio/${made.data.id}`,headers:{range:'bytes=900-'}})).status,416);
  assert.equal((await invoke(app,{url:'/api/v1/audio/00000000-0000-4000-8000-000000000000'})).status,404);
  const saved=validateLesson({...lesson,words:[{term:'Mbote',fr:'Bonjour',audio:made.data.id},{term:'Te',fr:'Non',audio:''}]});
  assert.equal(saved.words[0].audio,made.data.id);assert.ok(!('audio' in saved.words[1]));
  assert.throws(()=>validateLesson({...lesson,words:[{term:'Mbote',fr:'Bonjour',audio:'../../etc/passwd'}]}),{status:400});
  assert.equal(sniffAudio(Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00\x00\x00')),'audio/mpeg');
  assert.equal(sniffAudio(Buffer.from('\x00\x00\x00\x20ftypM4A \x00\x00')),'audio/mp4');
});

test('CongoLingo production origins work while untrusted origins remain blocked',async()=>{
  const {app,headers}=authenticated();
  for(const origin of ['https://congolingo.com','https://www.congolingo.com','https://studio.congolingo.com']){
    const result=await invoke(app,{url:'/api/auth/login',method:'POST',headers:{...headers,origin},data:null});
    assert.equal(result.status,400);
    assert.equal(result.data.error,'Enter your email and password.');
  }
  for(const origin of [undefined,'null','http://congolingo.com','https://congolingo.com.evil.example','https://evil.example']){
    assert.equal((await invoke(app,{url:'/api/auth/login',method:'POST',headers:{...headers,origin,host:'congolingo.com','x-forwarded-host':'congolingo.com'},data:null})).status,403);
  }
});
test('homepage opens learning and Studio routes stay available',async()=>{
  const {app}=authenticated();
  for(const method of ['GET','HEAD']){
    const result=await invoke(app,{url:'/',method});
    assert.equal(result.status,302);assert.equal(result.headers.location,'/learn/');assert.equal(result.raw,'');
  }
  for(const url of ['/studio','/studio/','/admin','/admin/','/signup']){
    const result=await invoke(app,{url});assert.equal(result.status,200);assert.match(result.raw,/CongoLingo Studio/);
  }
});
test('languages are managed in Studio and lessons must use one of them',async()=>{
  const {store,app,headers}=authenticated();
  assert.equal((await invoke(app,{url:'/api/admin/languages',method:'POST',headers:{origin,'content-type':'application/json'},data:{code:'kg',name_fr:'Kikongo',name_en:'Kikongo'}})).status,401);
  assert.equal((await invoke(app,{url:'/api/admin/lessons',method:'POST',headers,data:{...lesson,language:'kg'}})).status,400);
  for(const code of ['k','kgxx','K1',' '])assert.equal((await invoke(app,{url:'/api/admin/languages',method:'POST',headers,data:{code,name_fr:'X',name_en:'X'}})).status,400,code);
  const created=await invoke(app,{url:'/api/admin/languages',method:'POST',headers,data:{code:'KG',name_fr:'Kikongo',name_en:'Kikongo',color:'not-a-colour',published:'yes'}});
  assert.equal(created.status,201);assert.equal(created.data.language.code,'kg');assert.equal(created.data.language.color,'#1c9bef');assert.equal(created.data.language.published,false);
  assert.equal((await invoke(app,{url:'/api/admin/lessons',method:'POST',headers,data:{...lesson,language:'kg'}})).status,201);
  const updated=await invoke(app,{url:'/api/admin/languages/kg',method:'PUT',headers,data:{name_fr:'Kikongo',name_en:'Kikongo',greeting:'Mbote',published:true}});
  assert.equal(updated.status,200);assert.equal(updated.data.language.published,true);
  assert.equal((await invoke(app,{url:'/api/admin/languages/kg',method:'DELETE',headers,data:{}})).status,409);
  const feed=await invoke(app,{url:'/api/v1/lessons'});
  assert.deepEqual(feed.data.languages.map(l=>l.code),['ln','sw','kg']);
  const admin=await invoke(app,{url:'/api/admin/lessons',headers});assert.equal(admin.data.languages.length,3);assert.equal(admin.data.learners,0);
});

test('learners sign up with name, email and password and keep progress on their account',async()=>{
  const {store,app}=authenticated();
  const h={origin,'content-type':'application/json'};
  const signup=data=>invoke(app,{url:'/api/learn/signup',method:'POST',headers:h,data});
  assert.equal((await signup({name:'Nadia',email:'nadia@example.com',password:'short'})).status,400);
  assert.equal((await signup({name:'',email:'nadia@example.com',password:'kinshasa2026'})).status,400);
  assert.equal((await signup({name:'Nadia',email:'nope',password:'kinshasa2026'})).status,400);
  assert.equal((await signup({name:'Nadia',email:'nadia@example.com',password:'kinshasa2026',state:[1,2]})).status,400);
  assert.equal((await invoke(app,{url:'/api/learn/signup',method:'POST',headers:{...h,origin:'https://attacker.example'},data:{name:'N',email:'n@example.com',password:'kinshasa2026'}})).status,403);
  const created=await signup({name:' Nadia ',email:' Nadia@Example.com ',password:'kinshasa2026',state:{v:1,xp:40}});
  assert.equal(created.status,201);assert.deepEqual(created.data.learner,{name:'Nadia',email:'nadia@example.com',googleLinked:false,passwordLogin:true});assert.deepEqual(created.data.progress.state,{v:1,xp:40});
  const cookie=created.headers['set-cookie'];assert.match(cookie,/^__Host-loba_learner=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure$/);
  const learnerCookie=cookie.split(';')[0];
  assert.equal((await signup({name:'Nadia',email:'nadia@example.com',password:'kinshasa2026'})).status,409);
  // A learner session never opens Studio.
  assert.equal((await invoke(app,{url:'/api/admin/lessons',headers:{cookie:learnerCookie.replace('__Host-loba_learner','__Host-loba_session')}})).status,401);
  assert.equal((await invoke(app,{url:'/api/admin/lessons',headers:{cookie:learnerCookie}})).status,401);
  const me=await invoke(app,{url:'/api/learn/me',headers:{cookie:learnerCookie}});assert.equal(me.data.learner.name,'Nadia');
  assert.equal((await invoke(app,{url:'/api/learn/progress',method:'PUT',headers:{...h,cookie:learnerCookie},data:{state:{v:1,xp:99}}})).status,200);
  assert.deepEqual((await store.progress('learner-1')).state,{v:1,xp:99});
  assert.equal((await invoke(app,{url:'/api/learn/progress',method:'PUT',headers:h,data:{state:{}}})).status,401);
  assert.equal((await invoke(app,{url:'/api/learn/me'})).data.learner,null);
  assert.equal((await invoke(app,{url:'/api/learn/login',method:'POST',headers:h,data:{email:'nadia@example.com',password:'wrong-password'}})).status,401);
  const login=await invoke(app,{url:'/api/learn/login',method:'POST',headers:h,data:{email:'NADIA@example.com',password:'kinshasa2026'}});
  assert.equal(login.status,200);assert.deepEqual(login.data.progress.state,{v:1,xp:99});
  store.allowed=false;assert.equal((await invoke(app,{url:'/api/learn/login',method:'POST',headers:h,data:{email:'nadia@example.com',password:'kinshasa2026'}})).status,429);store.allowed=true;
  assert.equal((await invoke(app,{url:'/api/learn/account',method:'DELETE',headers:{...h,cookie:learnerCookie},data:{password:'wrong-password'}})).status,401);
  const removed=await invoke(app,{url:'/api/learn/account',method:'DELETE',headers:{...h,cookie:learnerCookie},data:{password:'kinshasa2026'}});
  assert.equal(removed.status,200);assert.match(removed.headers['set-cookie'],/Max-Age=0/);assert.equal(store.learnersMap.size,0);assert.equal(store.progressMap.size,0);
});

test('Studio hostname opens the dashboard without changing the learner homepage',async()=>{
  const {app}=authenticated();
  for(const method of ['GET','HEAD']){
    for(const host of ['studio.congolingo.com','STUDIO.CONGOLINGO.COM']){
      const r=await invoke(app,{url:'/',method,headers:{host}});
      assert.equal(r.status,302);assert.equal(r.headers.location,'/studio');
    }
    const r=await invoke(app,{url:'/',method,headers:{host:'congolingo.com','x-forwarded-host':'studio.congolingo.com'}});
    assert.equal(r.headers.location,'/learn/');
  }
});

test('editors see every learner and a safe summary of their progress',async()=>{
  const {store,app,headers}=authenticated();
  const h={origin,'content-type':'application/json'};
  assert.equal((await invoke(app,{url:'/api/admin/learners'})).status,401);
  const today=new Date().toISOString().slice(0,10);
  await invoke(app,{url:'/api/learn/signup',method:'POST',headers:h,data:{name:'Nadia',email:'nadia@example.com',password:'kinshasa2026',state:{v:1,lang:'ln',xp:640,streak:12,lessonsDone:26,lastActiveDay:today,progress:{'ln-mbote':4,'ln-survie':9,'ln-x':'lots'},words:{'ln:Mbote':{level:2},'ln:Te':{level:0}}}}});
  await invoke(app,{url:'/api/learn/signup',method:'POST',headers:h,data:{name:'Joël',email:'joel@example.com',password:'kinshasa2026',state:{v:1,lang:'<script>',xp:'abc',streak:5,lastActiveDay:'2020-01-01'}}});
  const {data}=await invoke(app,{url:'/api/admin/learners',headers});
  const nadia=data.learners.find(l=>l.name==='Nadia'), joel=data.learners.find(l=>l.name==='Joël');
  assert.deepEqual({language:nadia.language,xp:nadia.xp,streak:nadia.streak,lessonsDone:nadia.lessonsDone,wordsLearned:nadia.wordsLearned},{language:'ln',xp:640,streak:12,lessonsDone:26,wordsLearned:1});
  assert.deepEqual(nadia.progress,{'ln-mbote':4,'ln-survie':4},'Unit progress is clamped and junk dropped');
  assert.equal(nadia.password_hash,undefined);
  assert.equal(joel.language,null);assert.equal(joel.xp,0);assert.equal(joel.streak,0,'An old streak no longer counts');
});

test('tester signups validate consent and platform and keep the roster private', async () => {
  const {store, app, headers} = authenticated();
  const rows = [];
  store.joinTesters = async (name,email,platform,phone) => { rows.push({name,email,platform,phone}); };
  store.testers = async () => rows;
  const request = {url:'/api/testers',method:'POST',headers:{origin},data:{name:' Tester ',email:' TEST@example.com ',platform:'ios',consent:true,country:'CD',phone:'081 234 56 78',channelConsent:true}};
  assert.equal((await invoke(app,request)).status,200);
  assert.deepEqual(rows,[{name:'Tester',email:'test@example.com',platform:'ios',phone:'+243812345678'}]);
  for (const [country,phone,normalized] of [['US','(202) 555-0123','+12025550123'],['FR','06 12 34 56 78','+33612345678'],['CA','+1 416 555 0123','+14165550123']]) {
    assert.equal((await invoke(app,{...request,data:{...request.data,platform:'android',country,phone}})).status,200);
    assert.equal(rows.at(-1).phone,normalized);
  }
  for (const override of [{phone:''},{country:'XX'},{phone:'123'},{phone:'+12025550123'},{phone:'0812345678 ext 12'},
    {channelConsent:undefined},{channelConsent:false},{consent:false},{platform:'other'},{email:'bad'},{name:''}]) {
    assert.equal((await invoke(app,{...request,data:{...request.data,...override}})).status,400);
  }
  assert.equal((await invoke(app,{...request,headers:{origin:'https://other.example'}})).status,403);
  assert.equal((await invoke(app,{url:'/api/admin/testers'})).status,401);
  assert.deepEqual((await invoke(app,{url:'/api/admin/testers',headers})).data.testers,rows);
  store.allowed=false;
  assert.equal((await invoke(app,request)).status,429);
});

test('music catalog and streaming hide disabled songs, including byte ranges',async()=>{
  const {store,app,headers}=authenticated();
  const id='12345678-1234-1234-1234-123456789abc';
  let enabled=false;
  store.music=async publicOnly=>publicOnly&&!enabled?[]:[{id,title:'Amawolé',enabled}];
  store.musicAudio=async (key,preview)=>key===id&&(preview||enabled)?{mime:'audio/mp4',data:Buffer.from('0123456789')}:null;
  assert.deepEqual((await invoke(app,{url:'/api/v1/music'})).data.tracks,[]);
  assert.equal((await invoke(app,{url:'/api/v1/music/'+id})).status,404);
  assert.equal((await invoke(app,{url:'/api/admin/music/'+id+'/audio'})).status,401);
  assert.equal((await invoke(app,{url:'/api/admin/music/'+id+'/audio',headers})).status,200);
  enabled=true;
  assert.equal((await invoke(app,{url:'/api/v1/music'})).data.tracks.length,1);
  const stream=await invoke(app,{url:'/api/v1/music/'+id,headers:{range:'bytes=2-5'}});
  assert.equal(stream.status,206);assert.equal(stream.raw,'2345');assert.equal(stream.headers['cache-control'],'private, no-store');
});
test('music edits require a session, valid metadata and same-origin writes',async()=>{
  const {store,app,headers}=authenticated();
  let saved;store.updateMusic=async (id,input)=>{saved=input};
  const url='/api/admin/music/12345678-1234-1234-1234-123456789abc';
  const data={title:'Amawolé',credit:'Family song',enabled:true,position:2};
  assert.equal((await invoke(app,{url,method:'PUT',data})).status,403);
  assert.equal((await invoke(app,{url,method:'PUT',headers:{...headers,origin:'https://evil.example'},data})).status,403);
  assert.equal((await invoke(app,{url,method:'PUT',headers,data:{...data,enabled:'yes'}})).status,400);
  assert.equal((await invoke(app,{url,method:'PUT',headers,data:{...data,position:-1}})).status,400);
  assert.equal((await invoke(app,{url,method:'PUT',headers,data})).status,200);assert.deepEqual(saved,data);
  assert.equal((await invoke(app,{url:'/api/admin/music/upload',method:'POST',headers:{...headers,'content-type':'audio/mpeg'},raw:'not audio'})).status,415);
});

test('phrase and example recordings retain original audio references through validation',()=>{
  const id='12345678-1234-4234-8234-123456789abc', original='22345678-1234-4234-8234-123456789abc';
  const input={...lesson, words:[{...lesson.words[0],audio:id,audioOriginal:original,example:'Mbote na yo',exampleAudio:id,exampleAudioOriginal:original}],sentences:[{...lesson.sentences[0],audio:id,audioOriginal:original}]};
  const result=validateLesson(input);
  assert.equal(result.words[0].exampleAudio,id);
  assert.equal(result.words[0].exampleAudioOriginal,original);
  assert.equal(result.words[0].audioOriginal,original);
  assert.equal(result.sentences[0].audio,id);
  assert.equal(result.sentences[0].audioOriginal,original);
  assert.throws(()=>validateLesson({...input,sentences:[{...input.sentences[0],audio:'https://bad.example/audio'}]}),{status:400});
  const empty=validateLesson({...input,words:[{...input.words[0],example:''}]});
  assert.equal(empty.words[0].exampleAudio,undefined);
});

test('learner roster identifies Google-only and linked accounts without exposing credentials',async()=>{
  const {store,app,headers}=authenticated();
  store.learnerList=async()=>[
    {id:'g',name:'Google learner',email:'g@example.com',google_linked:true,password_login:false,google_sub:'private-google-id'},
    {id:'both',name:'Linked learner',email:'both@example.com',google_linked:true,password_login:true,password_hash:'private-hash'},
    {id:'e',name:'Email learner',email:'e@example.com',google_linked:false,password_login:true}
  ];
  const {data,status}=await invoke(app,{url:'/api/admin/learners',headers});
  assert.equal(status,200);assert.equal(data.learners.length,3);
  assert.deepEqual(data.learners.map(l=>[l.googleLinked,l.passwordLogin]),[[true,false],[true,true],[false,true]]);
  assert.ok(data.learners.every(l=>l.google_sub===undefined&&l.password_hash===undefined));
});

test('activity paging requires an editor and validates page inputs',async()=>{
  const {store,app,headers}=authenticated();
  store.activityPage=async(page,pageSize)=>({items:[],page,pageSize,total:50,pages:3});
  assert.equal((await invoke(app,{url:'/api/admin/activity'})).status,401);
  for(const page of ['0','-1','1.5','abc','10000000'])assert.equal((await invoke(app,{url:'/api/admin/activity?page='+page,headers})).status,400);
  const {data}=await invoke(app,{url:'/api/admin/activity?page=2',headers});
  assert.equal(data.page,2);assert.equal(data.pageSize,20);
});

test('activity storage clamps out-of-range pages and uses bounded offsets',async()=>{
  const {Store}=await import('../server/store.js');
  const calls=[];
  const store=new Store({query:async(sql,args)=>{calls.push({sql,args});return sql.includes('count(*)')?{rows:[{n:45}]}:{rows:[{id:5}]};}});
  assert.deepEqual(await store.activityPage(99,20),{items:[{id:5}],total:45,page:3,pages:3,pageSize:20});
  assert.deepEqual(calls[1].args,[20,40]);
  assert.match(calls[1].sql,/ORDER BY id DESC LIMIT \$1 OFFSET \$2/);
});

test('feedback validates input, limits submissions and keeps review private', async () => {
 const {store,app,headers}=authenticated(); const rows=[];
 const id='11111111-1111-4111-8111-111111111111';
 store.addFeedback=async data=>{rows.push(data);return id;};
 store.feedbackPage=async page=>({items:rows,page,pages:1,total:rows.length});
 store.updateFeedback=async (key,status)=>{assert.equal(key,id);rows[0].status=status;};
 const request={url:'/api/feedback',method:'POST',headers:{origin},data:{name:' Tester ',email:' TEST@example.com ',platform:'ios',kind:'bug',title:'Audio stopped',details:'Open the lesson, then tap play.',device:'iPhone',consent:true}};
 assert.equal((await invoke(app,request)).status,201);
 assert.equal(rows[0].email,'test@example.com');
 for(const change of [{email:'bad'},{kind:'invalid'},{platform:'other'},{consent:false},{details:''},{title:'x'.repeat(121)},{details:'x'.repeat(5001)}]) assert.equal((await invoke(app,{...request,data:{...request.data,...change}})).status,400);
 assert.equal((await invoke(app,{...request,headers:{origin:'https://other.example'}})).status,403);
 assert.equal((await invoke(app,{url:'/api/admin/feedback'})).status,401);
 assert.equal((await invoke(app,{url:'/api/admin/feedback',headers})).data.total,1);
 assert.equal((await invoke(app,{url:'/api/admin/feedback?page=bad',headers})).status,400);
 assert.equal((await invoke(app,{url:'/api/admin/feedback/'+id,method:'PATCH',headers,data:{status:'reviewing'}})).status,200);
 assert.equal(rows[0].status,'reviewing');
 assert.equal((await invoke(app,{url:'/api/admin/feedback/'+id,method:'PATCH',headers,data:{status:'oops'}})).status,400);
 assert.equal((await invoke(app,{url:'/api/admin/feedback/'+id,method:'PATCH',headers:{origin,'content-type':'application/json'},data:{status:'resolved'}})).status,401);
 store.allowed=false;assert.equal((await invoke(app,request)).status,429);
});

test('feedback attachments enforce type/count/size limits and require Studio access to view', async () => {
 const {store,app,headers}=authenticated();
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 let attachments;
 store.addFeedback=async (data,images)=>{attachments=images;return '11111111-1111-4111-8111-111111111111';};
 const request={url:'/api/feedback',method:'POST',headers:{origin},data:{name:'Tester',email:'test@example.com',platform:'web',kind:'bug',title:'Screenshot',details:'See screenshot',consent:true,images:[png.toString('base64')]}};
 assert.equal((await invoke(app,request)).status,201);assert.equal(attachments[0].mime,'image/png');assert.deepEqual(attachments[0].data,png);
 for(const images of ['bad',Array(4).fill(png.toString('base64')),['not base64!'],[Buffer.from('<svg/>').toString('base64')],['A'.repeat(2800004)]]) assert.equal((await invoke(app,{...request,data:{...request.data,images}})).status,400);
 const url='/api/admin/feedback-images/11111111-1111-4111-8111-111111111111';
 store.feedbackImage=async()=>({mime:'image/png',data:png});
 assert.equal((await invoke(app,{url})).status,401);
 const response=await invoke(app,{url,headers});assert.equal(response.status,200);assert.equal(response.headers['content-type'],'image/png');assert.equal(response.headers['cache-control'],'no-store');
 store.feedbackImage=async()=>null;assert.equal((await invoke(app,{url,headers})).status,404);
});

test('feedback and images save atomically and roll back when an attachment fails', async () => {
 const {Store}=await import('../server/store.js');
 for(const rejectImage of [false,true]){
  const queries=[];let released=false;
  const db={query:async(sql,args)=>{queries.push(sql);if(rejectImage&&sql.startsWith('INSERT INTO tester_feedback_images'))throw new Error('storage failed');return {rows:[]};},release:()=>{released=true;}};
  const store=new Store({connect:async()=>db});
  const save=()=>store.addFeedback({name:'Tester',email:'test@example.com',platform:'web',kind:'bug',title:'Test',details:'Details',device:''},[{mime:'image/png',data:Buffer.from('image')}]);
  if(rejectImage)await assert.rejects(save,/storage failed/);else await save();
  assert.equal(queries.at(-1),rejectImage?'ROLLBACK':'COMMIT');assert.equal(released,true);
 }
});

test('learner recovery returns the same acknowledgement and delivers a single-use email secret outside the response', async () => {
  const store = fakeStore();
  let currentHash;
  const inbox = [];
  store.issuePasswordReset = async (email, hash) => {
    if (email !== 'learner@example.com') return false;
    currentHash = hash;
    return true;
  };
  store.resetPassword = async hash => {
    if (hash !== currentHash) throw fail(400, 'Invalid link');
    currentHash = null;
  };
  const app = createApp(store, {origin, sendReset: async (email, link) => inbox.push({email, link})});
  const post = (path, data) => invoke(app, {url:'/api/learn/' + path, method:'POST', headers:{origin, 'content-type':'application/json'}, data});
  const known = await post('forgot-password', {email:' Learner@example.com ', lang:'fr'});
  const unknown = await post('forgot-password', {email:'other@example.com'});
  assert.equal(known.status, 202);
  assert.equal(unknown.raw, known.raw);
  assert.equal(inbox.length, 1);
  const url = new URL(inbox[0].link);
  const token = url.hash.slice(1);
  assert.equal(url.origin, origin);
  assert.equal(url.searchParams.get('lang'), 'fr');
  assert.equal(hashToken(token), currentHash);
  assert.equal((await post('reset-password', {token, password:'short'})).status, 400);
  assert.equal((await post('reset-password', {token, password:'replacement-password'})).status, 200);
  assert.equal((await post('reset-password', {token, password:'another-password'})).status, 400);
  const mobile = {email:'learner@example.com', lang:'fr', delivery:'code'};
  assert.equal((await post('forgot-password', mobile)).raw, known.raw);
  const code = inbox.at(-1).link;
  assert.match(code, /^[a-f0-9]{16}$/);
  const reset = {email:mobile.email, code:code.toUpperCase(), password:'new-password-for-app'};
  assert.equal((await post('reset-password', {...reset, email:'other@example.com'})).status, 400);
  assert.equal((await post('reset-password', reset)).status, 200);
  assert.equal((await post('reset-password', reset)).status, 400);
  store.allowed = false;
  assert.equal((await post('reset-password', reset)).status, 429);
  assert.equal((await post('forgot-password', {email:'learner@example.com'})).status, 429);
});

test('public password reset links load the recovery form and both assets', async () => {
  const app = createApp(fakeStore(), {origin});
  for (const url of ['/reset-password', '/reset-password?lang=fr', '/reset-password/']) {
    const page = await invoke(app, {url});
    assert.equal(page.status, 200);
    assert.match(page.raw, /src="\/recovery\/form.js"/);
  }
  for (const url of ['/recovery/form.js', '/recovery/style.css']) {
    assert.equal((await invoke(app, {url})).status, 200);
  }
});

test('Speech Lab requires a Studio session, origin, bounded PCM and rate allowance', async()=>{
  const store=fakeStore(), token='a'.repeat(64);
  store.sessions.set(hashToken(token),{email:'private@example.com'});
  let calls=0;
  const speech={available:{meta:true,scribe:false}, async run(provider,pcm){
    calls++; assert.equal(provider,'meta'); assert.equal(pcm.length,32000); return {text:'Mbote'};
  }};
  const app=createApp(store,{origin,speech});
  const url='/api/admin/speech', headers={origin,cookie:'loba_session='+token,'content-type':'application/octet-stream'};
  const send=opts=>invoke(app,{url:url+'?provider=meta',method:'POST',headers,raw:Buffer.alloc(32000),...opts});
  assert.equal((await invoke(app,{url})).status,401);
  assert.deepEqual((await invoke(app,{url,headers})).data,speech.available);
  assert.equal((await send({headers:{...headers,cookie:''}})).status,401);
  assert.equal((await send({headers:{...headers,origin:'https://evil.example'}})).status,403);
  assert.equal((await send({raw:Buffer.alloc(3201)})).status,400);
  assert.equal((await send({raw:Buffer.alloc(640002)})).status,413);
  assert.equal((await send({url:url+'?provider=other'})).status,400);
  store.allowed=false;
  assert.equal((await send()).status,429);
  store.allowed=true;
  assert.equal((await send()).data.text,'Mbote');
  assert.equal(calls,1);
});

test('Speech Lab isolates keys and never exposes upstream error bodies',async()=>{
  const {speechLab}=await import('../server/speech.js');
  const env={SPEECH_MODAL_URL:'https://test--lab.modal.run',SPEECH_MODAL_KEY:'key',SPEECH_MODAL_SECRET:'secret',SPEECH_ELEVEN_KEY:'other'};
  const seen=[];
  const lab=speechLab(env,async(url,opts)=>{
    seen.push({url,...opts});
    return new Response(JSON.stringify({text:'Mbote'}));
  });
  assert.deepEqual(speechLab({}).available,{meta:false,scribe:false});
  assert.equal(speechLab({...env,SPEECH_MODAL_URL:'https://test.modal.run.fake.com'}).available.meta,false);
  assert.equal(speechLab({...env,SPEECH_MODAL_URL:'https://test--lab.us-east.modal.run'}).available.meta,true);
  assert.equal(speechLab({...env,SPEECH_MODAL_URL:'https://test--lab.us-east.modal.run@fake.com'}).available.meta,false);
  const pcm=Buffer.alloc(32000);
  assert.equal((await lab.run('meta',pcm)).text,'Mbote');
  await lab.run('scribe',pcm);
  assert.equal(seen[0].body,pcm);
  assert.equal(seen[0].headers['Modal-Secret'],'secret');
  assert.equal(seen[0].headers['xi-api-key'],undefined);
  assert.equal(seen[1].headers['Modal-Secret'],undefined);
  assert.equal(seen[1].body.get('language_code'),'lin');
  assert.equal(seen[1].body.get('file').size,pcm.length);
  await assert.rejects(speechLab(env,async()=>new Response('private',{status:500})).run('meta',pcm),/Transcription failed/);
});

test('Speech Lab counts substitutions, insertions and omissions with Lingala orthography',async()=>{
  const {runInNewContext}=await import('node:vm');
  const wer=runInNewContext((await readFile(new URL('../admin/speech.js',import.meta.url),'utf8'))+'\nwordError');
  assert.equal(wer('Mbote, sango nini?', 'mbote sango nini'),0);
  assert.equal(wer('Sango nini','Sango'),50);
  assert.equal(wer('Sango nini','Sango nini lelo'),50);
  assert.equal(wer('ɛ','e'),100);
  assert.equal(wer('',''),null);
});

test('Speech practice restricts recordings to authenticated learners and the Lingala service',async()=>{
  const store=fakeStore(), token='d'.repeat(64), url='/api/learn/speech';
  store.learnersMap.set('speaker',{id:'speaker',email:'student@example.com',name:'Student'});
  store.learnerSessions.set(hashToken(token),'speaker');
  const headers={origin,cookie:'loba_learner='+token,'content-type':'application/octet-stream'};
  const calls=[];
  const speech={available:{meta:true},run:async(p,pcm)=>{calls.push(p);return {text:'Sango nini?',ms:510}}};
  const app=createApp(store,{origin,speech});
  const send=(opts={})=>invoke(app,{url,method:'POST',headers,raw:Buffer.alloc(32000,10),...opts});
  assert.equal((await send({headers:{...headers,cookie:''}})).status,401);
  assert.equal((await send({headers:{...headers,origin:'https://fake.example'}})).status,403);
  assert.deepEqual((await invoke(app,{url,headers})).data,{available:false});
  assert.equal((await send()).status,503);
  assert.deepEqual(calls,[]);
  speech.learnerEnabled=true;
  assert.deepEqual((await invoke(app,{url,headers})).data,{available:true});
  assert.equal((await send({raw:Buffer.alloc(256002)})).status,413);
  assert.equal((await send({raw:Buffer.alloc(32001)})).status,400);
  assert.deepEqual((await send({raw:Buffer.alloc(32000)})).data,{text:''});
  assert.deepEqual((await send({url:url+'?provider=scribe'})).data,{text:'Sango nini?'});
  store.allowed=false;
  assert.equal((await send()).status,429);
  speech.available.meta=false;
  assert.equal((await send()).status,503);
  assert.deepEqual(calls,['meta']);
  assert.equal(store.audioMap.size,0);
});

test('Call Kapi scopes Meta availability, limits all signed-in turns, and keeps other speaking screens unchanged',async()=>{
  const store=fakeStore(), token='b'.repeat(64), url='/api/learn/speech', endpoint=url+'?mode=call';
  store.learnersMap.set('caller',{id:'caller',email:'caller@example.com',name:'Caller'});
  store.learnerSessions.set(hashToken(token),'caller');
  const headers={origin,cookie:'loba_learner='+token,'content-type':'application/octet-stream'};
  const pcm=Buffer.alloc(32000,9);
  let uploads=0;
  const {speechLab}=await import('../server/speech.js');
  const lab=speechLab({SPEECH_MODAL_URL:'https://test--lab.us-east.modal.run',SPEECH_MODAL_KEY:'dummy',
    SPEECH_MODAL_SECRET:'dummy',SPEECH_CALL_PILOT_SHA256:hashToken('kapi-call:caller@example.com')},async (url,opts)=>{
    assert.equal(url,'https://test--lab.us-east.modal.run');
    assert.deepEqual(opts.body,pcm);
    uploads++;
    return Response.json({text:'Nalingi kosomba mbisi'});
  });
  const app=createApp(store,{origin,speech:lab});
  const send=(opts={})=>invoke(app,{url:endpoint,method:'POST',headers,raw:pcm,...opts});
  assert.equal((await invoke(app,{url:endpoint})).status,401);
  assert.equal(lab.pilotAllowed(' Caller@Example.com '),true);
  assert.equal(speechLab({}).pilotAllowed('caller@example.com'),false);
  assert.equal(speechLab({SPEECH_CALL_PILOT_SHA256:'invalid'}).pilotAllowed('caller@example.com'),false);
  const other='a'.repeat(64);
  store.learnersMap.set('other',{id:'other',email:'other@example.com',name:'Other'});
  store.learnerSessions.set(hashToken(other),'other');
  const stranger={...headers,cookie:'loba_learner='+other};
  const spoofed=endpoint+'&email=caller@example.com';
  assert.deepEqual((await invoke(app,{url:spoofed,headers:stranger})).data,{available:false});
  assert.equal((await send({url:spoofed,headers:stranger})).status,503);
  assert.equal(uploads,0);
  assert.equal((await send({headers:{...headers,origin:'https://bad.example'}})).status,403);
  assert.deepEqual((await invoke(app,{url,headers})).data,{available:false});
  assert.deepEqual((await invoke(app,{url:endpoint,headers})).data,{available:true});
  assert.equal((await send({url})).status,503);
  assert.equal((await send({raw:Buffer.alloc(256002)})).status,413);
  assert.deepEqual((await send({raw:Buffer.alloc(8000)})).data,{text:''});
  const result=await send({url:endpoint+'&provider=scribe'});
  assert.equal(result.status,200);
  assert.equal(result.data.text,'Nalingi kosomba mbisi');
  assert.equal(result.data.provider,'meta');
  assert.ok(result.data.ms>=0);
  store.allowed=false;
  assert.equal((await send()).status,429);
  assert.equal(uploads,1);
  assert.equal(store.audioMap.size,0);
});

test('Kapi Live is isolated from general speech access and trusts only the pilot session',async()=>{
  const store=fakeStore(), id='p', token='f'.repeat(64), url='/api/learn/kapi';
  store.learnersMap.set(id,{id,email:'pilot@example.com'});
  store.learnerSessions.set(hashToken(token),id);
  let calls=0;
  const speech={available:{meta:true},learnerEnabled:true,pilotAllowed:()=>false};
  const kapi={available:true,turn:async(account,input,allowed)=>{
    assert.equal(account,id);assert.equal(input.consent,true);assert.ok(await allowed());calls++;
    return {step:1};
  }};
  const app=createApp(store,{origin,speech,kapi}),headers={'content-type':'application/json',origin,cookie:'loba_learner='+token};
  const send=(changes={})=>invoke(app,{url,method:'POST',headers,data:{consent:true,email:'pilot@example.com'},...changes});
  assert.equal((await invoke(app,{url})).status,401);
  assert.deepEqual((await invoke(app,{url,headers})).data,{available:false});
  assert.equal((await send()).status,503);
  speech.pilotAllowed=email=>email==='pilot@example.com';
  assert.equal((await send({headers:{...headers,origin:'https://other.example'}})).status,403);
  assert.equal((await send({data:{idea:'x'.repeat(9100)}})).status,413);
  assert.equal(calls,0);
  const result=await send();
  assert.equal(result.headers['cache-control'],'no-store');
  assert.equal(result.data.step,1);assert.equal(calls,1);
  kapi.available=false;
  assert.equal((await send()).status,503);
});

test('Practice games are isolated and served with their mobile assets', async () => {
  const app=createApp(fakeStore(),{origin,production:true});
  for (const id of ['gems','runner','river','wires','academy','market','heritage']) {
    const result=await invoke(app,{url:'/learn/arcade/'+id});
    assert.equal(result.status,200,id);
    assert.match(result.headers['content-security-policy'],/sandbox allow-scripts; frame-ancestors 'self'/);
    assert.ok(result.raw.includes("tell('init')"),id);
    assert.ok(result.raw.includes('application/x-game'),id);
    assert.ok(!/__(FONT|ART|ACTOR|MEDIA|MAP)__/.test(result.raw),id);
  }
  assert.equal((await invoke(app,{url:'/learn/arcade/constructor'})).status,404);
});
