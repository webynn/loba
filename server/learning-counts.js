// Shared by the static guides and the React demo. Only pass coarse channel labels.
(() => {
  if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return;
  const channels = new Map([['chatgpt.com','ChatGPT'],['chat.openai.com','ChatGPT'],
    ['perplexity.ai','Perplexity'],['gemini.google.com','Gemini'],
    ['claude.ai','Claude'],['copilot.microsoft.com','Copilot']]);
  const from = document.referrer ? new URL(document.referrer) : null;
  const internal = from?.origin === location.origin;
  const source = channels.get(from?.hostname.replace(/^www\./,'')) ||
    (internal && [...channels.values()].includes(new URLSearchParams(location.search).get('via'))
      ? new URLSearchParams(location.search).get('via') : 'Other');
  function count(action) {
    fetch('/api/public/learning-count',{method:'POST',headers:{'Content-Type':'application/json'},
      credentials:'omit',referrerPolicy:'origin',keepalive:true,
      body:JSON.stringify({source,action})}).catch(()=>{});
  }
  function links() {
    if (source === 'Other') return;
    for (const a of document.querySelectorAll('a[href^="/"]')) {
      const url = new URL(a.href);
      if (url.origin !== location.origin || (url.pathname.startsWith('/learn/') && url.pathname !== '/learn/home')) continue;
      if (url.pathname.startsWith('/api/')) continue;
      url.searchParams.set('via',source);
      a.href=url.href;
    }
  }
  if (!internal) count('visit');
  links();
  document.addEventListener('click',event=>{
    const a=event.target.closest?.('a');
    if (!a) return;
    if (a.hostname==='apps.apple.com') count('ios');
    if (a.hostname==='play.google.com') count('android');
  });
  for (const key of ['start','finish']) document.addEventListener('quiz:'+key,()=>count(key));
})();
