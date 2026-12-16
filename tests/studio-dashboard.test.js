import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const script=await readFile(new URL('../admin/app.js',import.meta.url),'utf8');
const translation=await readFile(new URL('../admin/i18n.js',import.meta.url),'utf8');

// Run the same handlers as /studio with no browser dependency or network access.
function studio() {
  const nodes=new Map();
  const get=id=>{
    if(!nodes.has(id)) nodes.set(id,{
      hidden:false, classList:{contains:()=>false,toggle(){}},
      elements:{position:{addEventListener(){}}}, focus(){}, addEventListener(){},
      querySelectorAll:()=>[],querySelector:get,setAttribute(){}
    });
    return nodes.get(id);
  };
  const handlers={};
  const context=vm.createContext({
    location:{pathname:'/signup'},
    document:{documentElement:{},getElementById:get,querySelector:get,querySelectorAll:()=>[],
      addEventListener(name,fn){handlers[name]=fn}},
    window:{addEventListener(){},matchMedia:()=>({matches:false,addEventListener(){}}),scrollTo(){}},
    createSpeechLab:()=>({clear(){}})
  });
  vm.runInContext(translation,context);
  vm.runInContext(script,context);
  const run=source=>vm.runInContext(source,context);
  const state=run('state');
  state.loaded=true;
  state.languages=[{code:'ln',name_fr:'Lingala',name_en:'Lingala',published:true,position:1}];
  state.lessons=[['draft',null,1],['published',1,1],['changes',1,2]].map(([id,published_version,version],i)=>({
    id,published_version,version,published:published_version?{language:'ln'}:null,
    content:{language:'ln',position:i+1,title:'Leçon '+i,words:[{term:'Mbote',audio:i?'recording':null}],sentences:[]}
  }));
  const click=dataset=>handlers.click({target:{closest:()=>({dataset,classList:{contains:()=>false}})}});
  return {get,state,run,click};
}

test('Studio review includes both drafts and changed versions without hiding their publication',()=>{
  const {run,get,click,state}=studio();
  run('render()');
  const stats=get('stats').innerHTML;
  assert.match(stats,/data-filter-lessons="published"[^]*?<b>2<\/b>/);
  assert.match(stats,/data-filter-lessons="review"[^]*?<b>2<\/b>/);
  state.search='previous query';
  state.language='sw';
  state.audio='missing';
  click({filterLessons:'review'});
  const table=get('lessons-table').innerHTML;
  assert.match(table,/data-edit="draft"/);
  assert.match(table,/data-edit="changes"/);
  assert.doesNotMatch(table,/data-edit="published"/);
  click({filterLessons:'published'});
  assert.match(get('lessons-table').innerHTML,/data-edit="changes"/);
  assert.doesNotMatch(get('lessons-table').innerHTML,/data-edit="draft"/);
});

test('Word audio counts editable terms, excludes example clips and drills into missing lessons',()=>{
  const {get,click,state}=studio();
  state.lessons[0].content.words[0].exampleAudio='example';
  state.lessons[0].content.title='<img src=x>';
  state.languages.push({code:'sw',name_fr:'Swahili',published:false});
  click({coverage:'audio'});
  const summary=get('language-summary').innerHTML;
  assert.match(summary,/data-filter-language="ln" data-audio="missing"/);
  assert.match(summary,/2 mots enregistrés sur 3/);
  assert.match(summary,/data-filter-language="sw" data-audio="all"/);
  assert.doesNotMatch(summary,/NaN/);
  click({filterLanguage:'ln',audio:'missing'});
  const table=get('lessons-table').innerHTML;
  assert.match(table,/data-word-audio="draft"/);
  assert.match(table,/&lt;img src=x&gt;/);
  assert.doesNotMatch(table,/<img|data-edit="published"|data-edit="changes"/);
  click({filterLessons:'all'});
  assert.equal(get('lessons-table').innerHTML.match(/data-word-audio=/g).length,3);
});

test('Recent lessons follow edit time without reordering the curriculum',()=>{
  const {get,state,run}=studio();
  state.lessons.forEach((l,i)=>l.updated_at=new Date(1000*(i+1)).toISOString());
  run('render()');
  const recent=get('recent-table').innerHTML;
  assert.ok(recent.indexOf('data-edit="changes"')<recent.indexOf('data-edit="draft"'));
  assert.equal(state.lessons[0].id,'draft');
  state.lessons=[];
  state.languages=[];
  run('render()');
  assert.match(get('overview-note').textContent,/Ajoutez une langue/);
  assert.doesNotMatch(get('language-summary').innerHTML,/NaN/);
});

test('Studio uses the shared landing fonts and artwork served by the application',async()=>{
  const {createApp}=await import('../server/app.js');
  const origin='https://studio.example.org';
  const app=createApp({}, {origin});
  const html=await readFile(new URL('../admin/index.html',import.meta.url),'utf8');
  const css=await readFile(new URL('../admin/style.css',import.meta.url),'utf8');
  for(const asset of ['dela.woff2','figtree.woff2','wave.webp','kapi-1.webp']){
    const url='/community/'+asset;
    assert.ok((html+css).includes(url));
    const result={};
    await app({method:'GET',url,headers:{},socket:{remoteAddress:'127.0.0.1'}},{
      setHeader(){},writeHead(status,headers){Object.assign(result,{status,headers});},end(body){result.body=body;}
    });
    assert.equal(result.status,200,url);
    assert.equal(result.headers['Content-Type'],asset.endsWith('woff2')?'font/woff2':'image/webp');
    assert.ok(result.body.length>0,url);
  }
});
