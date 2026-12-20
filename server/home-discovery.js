const site = 'https://congolingo.com';
const android = 'https://play.google.com/store/apps/details?id=com.congolingo.loba';
const ios = 'https://apps.apple.com/app/congolingo/id6836552772';
const schema = {
  '@context':'https://schema.org',
  '@type':'SoftwareApplication', name:'CongoLingo',
  applicationCategory:'EducationalApplication',
  operatingSystem:'Android, iOS, Web',
  url:site+'/learn/home', installUrl:[android,ios],
  publisher:{'@type':'Organization',name:'Webynn LLC'},
  offers:{'@type':'Offer',price:'0',priceCurrency:'USD'},
  description:'Free Lingala and Swahili practice with short lessons, stories and games for families.'
};
export function homeDiscovery(html) {
  const head = `<meta name="msvalidate.01" content="8517D07A7BA13FFA119660CE5538C71F" />
    <link rel="canonical" href="${schema.url}">
    <script type="application/ld+json">${JSON.stringify(schema)}</script>`;
  const content = `<main lang="en" style="max-width:55rem;margin:3em auto;padding:1.3em;font:18px/1.6 system-ui;color:#192044">
    <h1>CongoLingo</h1>
    <p>Learn Lingala and Swahili with your family. Try three questions without an account. Listen to greetings, practise everyday expressions and explore Congolese stories and geography.</p>
    <p>When Grandma asks <b lang="ln">Sango nini?</b> (How are things?), try answering <b lang="ln">Nazali malamu</b> (I’m well).</p>
    <nav><a href="/learn-lingala">Learn Lingala</a> · <a href="/learn-swahili">Learn Swahili</a> · <a href="/lingala-for-kids">Lingala for kids</a> · <a href="/lingala-dictionary">Lingala dictionary with audio</a></nav>
    <section lang="fr"><h2>Apprendre en famille</h2>
    <p>Avec CongoLingo, découvrez le lingala et le swahili. Essayez trois questions sans inscription ou écoutez des exemples dans le dictionnaire.</p>
    <nav><a href="/fr/apprendre-le-lingala">Apprendre le lingala</a> · <a href="/fr/apprendre-le-swahili">Apprendre le swahili</a> · <a href="/fr/lingala-pour-enfants">Pour les enfants</a> · <a href="/fr/dictionnaire-lingala">Dictionnaire lingala</a></nav></section>
    <h2>Free download · Téléchargement gratuit</h2>
    <p><a href="${android}">Android on Google Play</a> · <a href="${ios}">iPhone and iPad on the App Store</a></p>
    <small>Published by Webynn LLC</small></main>`;
  return html.replace('<html lang="fr">','<html lang="en">').replace('</head>',head+'</head>')
    .replace('<div id="root"></div>', '<div id="root">'+content+'</div>');
}
