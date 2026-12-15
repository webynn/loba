import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useSelector } from '@tanstack/react-store'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { meQuery } from '../account/api'
import { actions, game } from '../game/store'
import { useT } from '../i18n/useT'
import { useLanguages } from '../hooks'
import { useStartLink } from '../landing/useStart'
import appStoreEn from '../landing/badges/app-store-en.svg'
import appStoreFr from '../landing/badges/app-store-fr.svg'
import { MiniLesson } from '../landing/MiniLesson'
import { ChatPhone, RumbaDrum, StreakDemo } from '../landing/Showcase'
import { FamilyContact } from '../landing/FamilyContact'
import { MAP_VIEW, SHAPES } from '../map/data'
import reader from '../landing/family/print-1.webp'
import app from '../landing/family/kapi-2.webp'
import teacher from '../landing/family/kapi-1.webp'
import { CROCODILE_AND_HEN } from '../story/tale'
import { Flyers } from '../landing/Flyers'
import book from '../landing/family/shop-0.webp'
import cards from '../landing/family/shop-1.webp'
import gift from '../landing/family/shop-2.webp'
import kapi from '../kapi/kapi-wave.webp'

import '../styles/landing.css'

import '../styles/family.css'

export const Route = createFileRoute('/home')({ component: Home })

const paths = {
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  bag: 'M5 7h14l1.3 13a1 1 0 0 1-1 1H4.7a1 1 0 0 1-1-1zM9 9V6a3 3 0 0 1 6 0v3',
  globe: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18',
  down: 'm6 9 6 6 6-6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M5 5l14 14M5 19 19 5',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
}
function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
function Brand() {
  return (
    <a className="fc-logo" href="#top" aria-label="CongoLingo">
      <span>
        <img src={kapi} alt="" />
      </span>
      Congo<b>Lingo</b>
    </a>
  )
}
function Modal({ close, children, title }: { close: () => void; children: ReactNode; title: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="fc-modal"
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="fc-modal-body">
        <button className="fc-close" onClick={close} aria-label={useT().ui === 'fr' ? 'Fermer' : 'Close'}>
          <Icon name="close" />
        </button>
        {children}
      </div>
    </dialog>
  )
}
function Home() {
  const { ui } = useT()
  const tr = (en: string, fr: string) => (ui === 'fr' ? fr : en)
  const [menu, setMenu] = useState(false)
  const [open, setOpen] = useState<number | 'schools' | null>(null)
  const [tab, setTab] = useState(0)
  const me = useQuery(meQuery).data
  const onboarded = useSelector(game, (s) => s.onboarded)
  const start = useStartLink()
  const languages = useLanguages()
  const [choice, setChoice] = useState('ln')
  const taste = languages.find((l) => l.code === choice)?.code ?? languages[0]!.code
  const nav = [
    ['play', tr('Learn', 'Apprendre')],
    ['stories', tr('Explore', 'Découvrir')],
    ['shop', tr('Shop', 'Boutique')],
    ['schools', tr('For schools', 'Écoles')],
    ['about', tr('Get the app', 'L’appli')],
  ]
  const products = [
    {
      name: 'Mbote, Kapi!',
      kind: tr('Illustrated board book', 'Livre cartonné illustré'),
      price: '14.99',
      image: book,
      description: tr(
        'Follow Kapi through the forest and say hello to the animals in Lingala. Point to each picture and practise the greeting together.',
        'Suis Kapi dans la forêt et dis bonjour aux animaux en lingala. Montrez chaque image et répétez la salutation ensemble.',
      ),
    },
    {
      name: tr('My first Lingala words', 'Mes premiers mots en lingala'),
      kind: tr('Picture flashcards', 'Cartes illustrées'),
      price: '19.99',
      image: cards,
      description: tr(
        'Turn a few spare minutes into a guessing game. Pick a card, name the picture in Lingala, then look for the same thing around you.',
        'Transformez quelques minutes en devinettes. Piochez une carte, nommez son image en lingala, puis retrouvez cet objet autour de vous.',
      ),
    },
    {
      name: tr('Kapi Discovery Box', 'Coffret découverte Kapi'),
      kind: tr('Plush, book & activity set', 'Peluche, livre et activités'),
      price: '79.99',
      image: gift,
      description: tr(
        'A little piece of Congo to unwrap. Meet a cuddly Kapi, share a story and practise new words through family activities.',
        'Un petit bout du Congo à déballer. Adoptez Kapi en peluche, lisez une histoire et pratiquez de nouveaux mots en famille.',
      ),
    },
  ]
  const selected = typeof open === 'number' ? products[open] : undefined
  const schools = tr('CongoLingo for schools', 'CongoLingo pour les écoles')
  const tabs = [
    tr('First words', 'Premiers mots'),
    tr('Conversation', 'Dialogue'),
    tr('Rhythm', 'Rythme'),
    tr('Daily practice', 'Routine'),
  ]
  useEffect(() => {
    document.documentElement.lang = ui
  }, [ui])
  const closeMenu = () => setMenu(false)
  const account =
    (onboarded && (me?.learner || me?.offline)) || me?.learner ? (
      <Link {...start} className="fc-button">
        {tr('Continue', 'Continuer')}
        <Icon name="arrow" />
      </Link>
    ) : (
      <Link to="/account" search={{ mode: 'login' }} className="fc-button">
        {tr('Sign in', 'Connexion')}
        <Icon name="arrow" />
      </Link>
    )
  return (
    <div
      className="home family"
      id="top"
      onKeyDown={(e) => {
        if (e.key === 'Escape') closeMenu()
      }}
    >
      <header className="fc-head">
        <div className="fc-wrap">
          <Brand />
          <nav
            id="family-nav"
            className={menu ? 'fc-show' : ''}
            aria-label={tr('Main menu', 'Menu principal')}
          >
            {nav.map(([id, label]) => (
              <a href={'#' + id} key={id} onClick={closeMenu}>
                {label}
              </a>
            ))}
          </nav>
          <div className="fc-tools">
            <label className="fc-lang">
              <Icon name="globe" />
              {ui.toUpperCase()}
              <Icon name="down" />
              <select
                aria-label={tr('Website language', 'Langue du site')}
                value={ui}
                onChange={(e) => actions.setUi(e.target.value === 'fr' ? 'fr' : 'en')}
              >
                <option value="en">English</option>
                <option value="fr">Français</option>
              </select>
            </label>
            {account}
            <button
              className="fc-menu"
              aria-expanded={menu}
              aria-controls="family-nav"
              onClick={() => setMenu(!menu)}
              aria-label="Menu"
            >
              <Icon name={menu ? 'close' : 'menu'} />
            </button>
          </div>
        </div>
      </header>
      <main onClick={closeMenu}>
        <Flyers
          fr={ui === 'fr'}
          practice={(lang) => {
            setChoice(lang)
            setTab(0)
          }}
        />
        <section className="fc-learn" data-activity={tab} id="play">
          <div className="fc-wrap fc-pair">
            <div className="fc-text">
              <h2>{tr('Five minutes with Kapi', 'Cinq minutes avec Kapi')}</h2>
              <p>
                {
                  [
                    tr(
                      'Choose a language and try three questions together. No account needed.',
                      'Choisissez une langue et répondez à trois questions ensemble, sans inscription.',
                    ),
                    tr(
                      'Tap a message from Mum to reveal the translation.',
                      'Touchez un message de maman pour lire la traduction.',
                    ),
                    tr(
                      'Tap the drum and make your own beat.',
                      'Tape sur le tambour pour créer ton propre rythme.',
                    ),
                    tr(
                      'See how a little practice each day builds a streak.',
                      'Découvre comment chaque jour de pratique allonge ta série.',
                    ),
                  ][tab]
                }
              </p>
              <div className="fc-tabs" role="group" aria-label={tr('Activities', 'Activités')}>
                {tabs.map((title, i) => (
                  <button key={i} aria-pressed={tab === i} onClick={() => setTab(i)}>
                    {title}
                  </button>
                ))}
              </div>
              <Link {...start} className="fc-button course-link">
                {onboarded
                  ? tr('Continue learning', 'Reprendre le cours')
                  : tr('Open the full course', 'Accéder au cours')}{' '}
                <Icon name="arrow" />
              </Link>
            </div>
            <div className="fc-demo">
              <div hidden={tab !== 0}>
                <MiniLesson key={ui + taste} taste={taste} setTaste={setChoice} />
              </div>
              {tab === 1 && <ChatPhone taste={taste} />}
              {tab === 2 && <RumbaDrum />}
              {tab === 3 && <StreakDemo />}
            </div>
          </div>
        </section>

        <section id="stories" className="discover">
          <div className="fc-wrap features">
            <Link to="/story" className="feature">
              <img src={reader} alt="" width="627" height="627" loading="lazy" />
              <h2>{CROCODILE_AND_HEN.title[ui]}</h2>
              <p>
                {tr(
                  'Read this Kongo folktale aloud. Tap a word to find its meaning.',
                  'Lisez ce conte kongo à voix haute. Touchez un mot pour en découvrir le sens.',
                )}
              </p>
              <span>
                {tr('Read together', 'Lire ensemble')} <Icon name="arrow" />
              </span>
            </Link>
            <Link to="/map" className="feature">
              <svg
                className="country"
                viewBox={`0 0 ${MAP_VIEW.width} ${MAP_VIEW.height}`}
                aria-hidden="true"
              >
                {Object.entries(SHAPES).map(([id, shape]) => (
                  <path key={id} d={shape.d} />
                ))}
              </svg>
              <h2>{tr('Can you find Kinshasa?', 'Où se trouve Kinshasa ?')}</h2>
              <p>
                {tr(
                  'Put the 26 provinces of the DRC back on the map, one region at a time.',
                  'Replacez les 26 provinces de la RDC sur la carte, région par région.',
                )}
              </p>
              <span>
                {tr('Play the map game', 'Jouer avec la carte')} <Icon name="arrow" />
              </span>
            </Link>
          </div>
        </section>
        <section className="fc-wrap fc-shop" id="shop">
          <h2>{tr('The Kapi collection', 'La collection Kapi')}</h2>
          <p>
            {tr(
              'Coming soon. Pick a favourite to hear when it’s ready.',
              'Bientôt en boutique. Choisissez votre article pour être prévenu de sa sortie.',
            )}
          </p>
          <div className="fc-products">
            {products.map((p, i) => (
              <button key={i} onClick={() => setOpen(i)}>
                <span className="fc-photo">
                  <img src={p.image} alt="" loading="lazy" />
                </span>
                <span className="fc-product">
                  <span>
                    <strong>{p.name}</strong>
                    {p.kind}
                  </span>
                  <Icon name="arrow" />
                </span>
              </button>
            ))}
          </div>
        </section>
        <section id="schools" className="fc-schools">
          <div className="fc-wrap fc-pair">
            <div className="fc-text">
              <h2>{schools}</h2>
              <p>
                {tr(
                  'Planning a Saturday language class or a cultural workshop? Tell us about your group and the languages you teach.',
                  'Vous préparez un cours du samedi ou un atelier culturel ? Parlez-nous de votre groupe et des langues que vous enseignez.',
                )}
              </p>
              <button onClick={() => setOpen('schools')} className="fc-button">
                {tr('Get in touch', 'Nous contacter')}
                <Icon name="arrow" />
              </button>
            </div>
            <img className="fc-kapi" src={teacher} width="627" alt="Kapi" loading="lazy" />
          </div>
        </section>
        <section className="fc-about" id="about">
          <div className="fc-wrap fc-pair">
            <img className="app-kapi" width="627" height="627" loading="lazy" src={app} alt="" />
            <div className="fc-text">
              <h2>{tr('Take Kapi with you', 'Emportez Kapi partout')}</h2>
              <p>
                {tr(
                  'CongoLingo began with a question. How can a child growing up far from Congo join in when Grandma calls? Practise a few words on your iPhone before the next call.',
                  'CongoLingo est né d’une question. Comment un enfant qui grandit loin du Congo peut-il participer à la conversation quand mamie appelle ? Avant le prochain appel, révisez quelques mots sur iPhone.',
                )}
              </p>
              <a href="https://apps.apple.com/app/congolingo/id6836552772">
                <img
                  src={ui === 'fr' ? appStoreFr : appStoreEn}
                  alt={tr('Download on the App Store', 'Télécharger dans l’App Store')}
                />
              </a>
            </div>
          </div>
        </section>
      </main>
      <footer className="fc-footer">
        <div className="fc-wrap">
          <Brand />
          <a href="/creators">{tr('Teach with us', 'Enseigner')}</a>
          <a href="/testers">{tr('Test the app', 'Tester l’appli')}</a>
          <a href="/feedback">{tr('Feedback', 'Votre avis')}</a>
          <a href="/privacy.html">{tr('Privacy', 'Confidentialité')}</a>
          <a href="#top">{tr('Back to top', 'Haut de page')} ↑</a>
        </div>
        <div className="fc-wrap credits">
          <small>© CongoLingo</small>
          <small>
            {tr('Map outlines', 'Contours de la carte')}{' '}
            <a href="https://www.geoboundaries.org/">geoBoundaries</a>, ©{' '}
            <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> (ODbL)
          </small>
        </div>
      </footer>
      {open !== null && (
        <Modal close={() => setOpen(null)} title={selected?.name ?? schools}>
          {selected && <img src={selected.image} alt="" />}
          <div className="fc-details">
            <h2>{selected?.name ?? schools}</h2>
            {selected && (
              <strong>
                {tr('Estimated price', 'Prix estimé')}{' '}
                {new Intl.NumberFormat(ui === 'fr' ? 'fr-CA' : 'en-US', {
                  style: 'currency',
                  currency: 'USD',
                }).format(Number(selected.price))}{' '}
                {ui === 'en' ? 'USD' : ''}
              </strong>
            )}
            <p>
              {selected?.description ??
                tr(
                  'Tell us about your class or community programme. Please leave out any children’s personal details.',
                  'Décrivez votre classe ou votre projet sans fournir de données personnelles sur les enfants.',
                )}
            </p>
            <FamilyContact product={selected?.name} />
          </div>
        </Modal>
      )}
    </div>
  )
}
