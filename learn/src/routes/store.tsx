import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { actions } from '../game/store'
import { useT } from '../i18n/useT'
import { FamilyContact } from '../landing/FamilyContact'
import kapi from '../kapi/kapi-wave.webp'
import { useCatalog, type Catalog, type Product } from '../shop/catalog'
import { Photo } from '../shop/Photo'
import hero from '../shop/storytime.webp'
import '../styles/landing.css'
import '../styles/family.css'
import '../shop/shop.css'

export const Route = createFileRoute('/store')({ component: Shop })
const icons = {
  heart:
    'M20.8 4.9c-2.4-2.4-6.3-2.3-8.8.6C9.5 2.6 5.6 2.5 3.2 4.9c-2.4 2.4-2.3 6.2.2 8.7L12 22l8.6-8.4c2.5-2.5 2.6-6.3.2-8.7Z',
  bag: 'M4 7h16l1 14H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-2 6 6 6',
  plus: 'M5 12h14M12 5v14',
  close: 'M5 5l14 14M19 5 5 19',
  arrow: 'M2 12h19m-7-7 7 7-7 7',
}
function I({ name, fill = false }: { name: keyof typeof icons; fill?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={fill ? 'currentColor' : 'none'}
    >
      <path d={icons[name]} />
    </svg>
  )
}
type Bag = Record<string, number>
function saved(key: string, products: Product[]): Bag {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}')
    return Object.fromEntries(
      products
        .filter((p) => Number.isInteger(value[p.id]) && value[p.id] > 0 && value[p.id] <= 10)
        .map((p) => [p.id, value[p.id]]),
    )
  } catch {
    return {}
  }
}
const query = () => new URLSearchParams(location.search)
async function submit(data: unknown) {
  const res = await fetch('/api/shop/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) throw Error()
  return res.json()
}
function Shop() {
  const catalog = useCatalog()
  const { ui } = useT()
  const fr = ui === 'fr'
  if (catalog.isPending) return <main className="ks ks-empty" role="status">{fr ? 'Chargement de la boutique…' : 'Loading the shop…'}</main>
  if (!catalog.data) return (
    <main className="home family ks">
      <div className="ks-empty">
        <h2>{fr ? 'Boutique indisponible' : 'Shop unavailable'}</h2>
        {query().has('session') && <p>{fr ? 'Vérifiez votre paiement avant de réessayer.' : 'Check your payment before trying again.'}</p>}
        <button className="ks-action" onClick={() => catalog.refetch()}>{fr ? 'Réessayer' : 'Try again'}</button>
        <p><Link to="/home">← CongoLingo</Link></p>
      </div>
    </main>
  )
  return <Collection catalog={catalog.data} />
}

function Collection({ catalog }: { catalog: Catalog }) {
  const { products, mode } = catalog
  const countries = catalog.countries?.join(', ') || ''
  const book = products.find(p => p.id === 'book')
  const { ui } = useT()
  const lang = ui === 'fr' ? 'fr' : 'en'
  const t = (en: string, fr: string) => (lang === 'fr' ? fr : en)
  const money = (n: number) =>
    new Intl.NumberFormat(lang === 'fr' ? 'fr-CA' : 'en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(n / 100)
  const [bag, setBag] = useState(() => saved('kapi.bag', products))
  const [likes, setLikes] = useState(() => saved('kapi.likes', products))
  const [panel, open] = useState(() =>
    query().get('session')
      ? 'verify'
      : query().has('cancel')
        ? 'bag'
        : products.find((p) => p.id === query().get('item'))?.id || (query().has('item') ? 'missing' : ''),
  )
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [paid, setPaid] = useState(0)
  const [category, cat] = useState('all')
  const [who, audience] = useState('all')
  const [sort, order] = useState('')
  const [term, search] = useState('')
  const [favorites, fav] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const item = products.find((p) => p.id === panel)
  const rows = products.filter((p) => bag[p.id])
  const count = rows.reduce((n, p) => n + bag[p.id]!, 0)
  const total = rows.reduce((n, p) => n + p.price * bag[p.id]!, 0)
  const preview = mode === 'preview'
  const categories: Record<string, string> = {
    all: t('Shop all', 'Tout'),
    play: t('Toys & games', 'Jeux et jouets'),
    read: t('Books & journals', 'Livres et carnets'),
    home: t('Everyday', 'Au quotidien'),
    gifts: t('Gift sets', 'Coffrets'),
  }
  const groups: Record<string, string> = {
    all: t('All ages', 'Tous les âges'),
    kids: t('Kids', 'Enfants'),
    adults: t('Adults', 'Adultes'),
    family: t('Family', 'Famille'),
  }
  const clean = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  const list = products.filter(
    (p) =>
      (!favorites || likes[p.id]) &&
      (category === 'all' || category === p.category) &&
      (who === 'all' || who === p.audience || p.audience === 'family') &&
      clean([...p[lang], categories[p.category]].join(' ')).includes(clean(term.trim())),
  )
  if (sort) list.sort((a, b) => (a.price - b.price) * (sort === 'asc' ? 1 : -1))
  function reset(group = 'all') {
    cat('all')
    audience(group)
    fav(false)
    search('')
    order('')
  }
  function change(id: string, d: number) {
    setBag((prev) => ({
      ...prev,
      [id]: Math.min(10, Math.max(0, (prev[id] || 0) + d)),
    }))
  }
  function toggle(id: string) {
    setLikes((prev) => ({ ...prev, [id]: prev[id] ? 0 : 1 }))
  }
  function close() {
    open('')
    setError(false)
    if (query().has('item') || query().has('session') || query().has('cancel'))
      history.replaceState(history.state, '', location.pathname)
  }
  useEffect(() => {
    document.documentElement.lang = lang
    const initial = document.title
    document.title = t('CongoLingo shop | Books and gifts', 'Boutique CongoLingo | Livres et cadeaux')
    return () => {
      document.title = initial
    }
  }, [lang])
  useEffect(() => {
    try {
      localStorage.setItem('kapi.bag', JSON.stringify(bag))
      localStorage.setItem('kapi.likes', JSON.stringify(likes))
    } catch {}
  }, [bag, likes])
  useEffect(() => {
    let ignore = false
    const session = query().get('session')
    if (!session) return
    submit({ session, mode })
      .then((result) => {
        if (ignore) return
        setPaid(result.total)
        const key = 'kapi.lastPaid'
        if (localStorage.getItem(key) !== session) {
          const next = saved('kapi.bag', products)
          for (const [id, qty] of result.items) next[id] = Math.max(0, (next[id] || 0) - qty)
          localStorage.setItem('kapi.bag', JSON.stringify(next))
          localStorage.setItem(key, session)
          setBag(next)
        }
        open('success')
      })
      .catch(() => { if (!ignore) open('unknown') })
    return () => {
      ignore = true
    }
  }, [])
  useEffect(() => {
    const el = dialog.current
    if (panel && el) {
      el.showModal()
      el.scrollTop = 0
      return () => el.close()
    }
  }, [panel])
  async function checkout() {
    setBusy(true)
    setError(false)
    try {
      const r = await submit({
        mode,
        lang,
        items: rows.map(({ id, price }) => ({ id, price, quantity: bag[id] })),
      })
      if (!r.url) throw Error()
      location.assign(r.url)
    } catch {
      setBusy(false)
      setError(true)
    }
  }
  const savedLabel = t('Favourites', 'Favoris')
  const bagLabel = t('Bag', 'Panier')
  const browse = t('Continue shopping', 'Continuer mes achats')
  const title =
    item?.[lang][0] ||
    (
      {
        bag: t('Your bag', 'Votre panier'),
        review: t('Review your bag', 'Récapitulatif'),
        missing: t('Gift not found', 'Article introuvable'),
        verify: t('Checking payment…', 'Vérification…'),
        success: t('Payment received', 'Paiement reçu'),
        unknown: t('Payment unconfirmed', 'Paiement à vérifier'),
      } as Record<string, string>
    )[panel]
  function like(id: string, name: string) {
    return (
      <button
        className="ks-heart"
        aria-pressed={!!likes[id]}
        aria-label={savedLabel + ', ' + name}
        onClick={() => toggle(id)}
      >
        <I name="heart" fill={!!likes[id]} />
      </button>
    )
  }
  function add(id: string, name: string, full = false) {
    return (
      <button
        className={full ? 'ks-action' : 'ks-add'}
        aria-label={
          ((bag[id] || 0) >= 10 ? t('View bag', 'Voir le panier') : t('Add to bag', 'Ajouter au panier')) +
          ', ' +
          name
        }
        onClick={() => {
          if ((bag[id] || 0) < 10) change(id, 1)
          open('bag')
        }}
      >
        {full
          ? (bag[id] || 0) >= 10
            ? t('View bag', 'Voir le panier')
            : t('Add to bag', 'Ajouter au panier')
          : null}
        <I name={full ? 'bag' : 'plus'} />
      </button>
    )
  }
  return (
    <div className="home family ks">
      <header className="ks-row ks-wrap ks-bar">
        <Link to="/home" className="fc-logo">
          <span>
            <img width="49" height="51" src={kapi} alt="" />
          </span>
          CongoLingo
        </Link>
        <nav aria-label={t('Shop by age', 'Choisir par âge')}>
          {Object.entries(groups)
            .slice(1)
            .map(([id, label]) => (
              <a
                key={id}
                aria-current={who === id ? 'true' : undefined}
                href="#collection"
                onClick={() => reset(id)}
              >
                {label}
              </a>
            ))}
        </nav>
        <button
          onClick={() => actions.setUi(lang === 'en' ? 'fr' : 'en')}
          aria-label={t('Switch to French', 'Passer en anglais')}
        >
          {t('FR', 'EN')}
        </button>
        <a
          className="ks-saved"
          aria-current={favorites ? 'true' : undefined}
          aria-label={savedLabel}
          href="#collection"
          onClick={() => {
            reset()
            fav(!favorites)
          }}
        >
          <I name="heart" fill={favorites} />
          {Object.values(likes).some(Boolean) && <i />}
        </a>
        <button className="ks-bag" aria-label={bagLabel + ' ' + count} onClick={() => open('bag')}>
          <I name="bag" />
          <span>{bagLabel}</span> {count}
        </button>
      </header>
      <main>
        <section className="ks-hero">
          <div className="ks-wrap">
            <div>
              <h1>{book && /^Mbote, Kapi ?!$/.test(book[lang][0]) ? <>
                Mbote, <span>{book[lang][0].slice(7)}
                  <svg aria-hidden="true" viewBox="0 0 240 24" preserveAspectRatio="none">
                    <path d="M4 17Q109 -3 235 10Q137 8 64 21" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round"/>
                  </svg>
                </span>
              </> : book ? book[lang][0] : t('The Kapi shop', 'La boutique Kapi')}</h1>
              {book && <>
                <p>{book[lang][2]}</p>
                <button className="ks-action" onClick={() => open(book.id)}>
                  {t('View product', 'Voir le produit')} <I name="arrow" />
                </button>
              </>}
            </div>
            <img
              width="1774"
              height="887"
              src={hero}
              alt={t(
                'Kapi reading Mbote, Kapi! with picture cards beside him',
                'Kapi lit Mbote, Kapi ! à côté de ses cartes illustrées',
              )}
            />
          </div>
        </section>
        <section className="ks-wrap ks-list" id="collection">
          <div className="ks-row ks-title">
            <div>
              <h2>{favorites ? savedLabel : t('The Kapi shop', 'La boutique Kapi')}</h2>
              <p className="ks-note">
                {preview
                  ? t(
                      'Prices are estimates in USD. Request a launch reminder from your bag.',
                      'Prix estimés en USD. Demandez un rappel depuis votre panier.',
                    )
                  : mode === 'test'
                    ? t('Test checkout. No real payments', 'Mode test. Aucun paiement réel')
                    : 'USD'}
              </p>
            </div>
            <label>
              <span>{t('Search', 'Recherche')}</span>
              <div>
                <I name="search" />
                <input
                  type="search"
                  placeholder={t('Book, mug…', 'Livre, tasse…')}
                  aria-label={t('Search the shop', 'Rechercher')}
                  value={term}
                  onChange={(e) => search(e.target.value)}
                />
              </div>
            </label>
          </div>
          <div className="ks-row ks-tools">
            <div>
              {Object.entries(categories).map(([id, label]) => (
                <button
                  key={id}
                  aria-pressed={category === id}
                  onClick={() => {
                    cat(id)
                    if (id === 'all' && favorites) reset()
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <label>
              {t('For', 'Pour')}
              <select
                aria-label={t('Audience', 'Public')}
                value={who}
                onChange={(e) => audience(e.target.value)}
              >
                {Object.entries(groups).map(([id, label]) => (
                  <option value={id} key={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('Sort by', 'Trier par')}
              <select aria-label={t('Sort', 'Trier')} value={sort} onChange={(e) => order(e.target.value)}>
                <option value="">{t('Featured', 'Sélection')}</option>
                <option value="asc">{t('Price ↑', 'Prix ↑')}</option>
                <option value="desc">{t('Price ↓', 'Prix ↓')}</option>
              </select>
            </label>
          </div>
          {(who !== 'all' || category !== 'all' || term || favorites) && (
            <button className="ks-reset" onClick={() => reset()}>
              {t('Clear filters', 'Effacer les filtres')} <I name="close" />
            </button>
          )}
          <div className="ks-grid">
            {list.map((p) => {
              const [name, kind] = p[lang]
              return (
                <article key={p.id}>
                  <button className="ks-product" onClick={() => open(p.id)}>
                    <Photo tile={p.tile} image={p.image} />
                    <strong>{name}</strong>
                    <em>{kind}</em>
                    <b>{money(p.price)}</b>
                  </button>
                  {like(p.id, name!)}
                  {add(p.id, name!)}
                </article>
              )
            })}
          </div>
          {!products.length && <p className="ks-empty">{t('No products are available yet.', 'Aucun produit disponible pour le moment.')}</p>}
          {products.length > 0 && !list.length && (
            <div className="ks-empty">
              <h3>
                {favorites
                  ? t('No favourites in this selection.', 'Aucun favori dans cette sélection.')
                  : t('No matching products.', 'Aucun résultat.')}
              </h3>
              <p>
                {favorites
                  ? t(
                      'Use the heart to save a gift for later.',
                      'Utilisez le cœur pour garder une idée de cadeau.',
                    )
                  : t(
                      'Try another word or clear your filters.',
                      'Essayez un autre mot ou effacez les filtres.',
                    )}
              </p>
              <button className="ks-action" onClick={() => reset()}>
                {categories.all}
              </button>
            </div>
          )}
        </section>
      </main>
      <footer className="ks-wrap ks-row">
        <Link to="/home">← CongoLingo</Link>
        <a href="/feedback">{t('Contact us', 'Contact')}</a>
        <a href="/privacy.html">{t('Privacy', 'Confidentialité')}</a>
      </footer>
      {panel && (
        <dialog
          ref={dialog}
          aria-label={title}
          onCancel={close}
          onClick={(e) => {
            if (e.target === dialog.current) close()
          }}
        >
          <div className="ks-sheet">
            <button className="ks-close" aria-label={t('Close', 'Fermer')} onClick={close}>
              <I name="close" />
            </button>
            {item && (
              <>
                <Photo tile={item.tile} image={item.image} />
              </>
            )}
            <h2>{title}</h2>
            {panel === 'missing' && (
              <>
                <p>
                  {t(
                    'This link doesn’t match a gift in the current collection.',
                    'Cet article ne figure pas dans la collection actuelle.',
                  )}
                </p>
                <button className="ks-action" onClick={close}>
                  {browse}
                </button>
              </>
            )}
            {item && (
              <p>
                {item[lang][1]}, {groups[item.audience]}
              </p>
            )}
            {item && (
              <>
                <p>
                  {money(item.price)}
                  {lang === 'en' ? ' USD' : ''} {preview ? t('(estimated)', '(estimation)') : ''}
                </p>
                <p>{item[lang][2]}</p>
                <div className="ks-row">
                  {add(item.id, item[lang][0]!, true)}
                  {like(item.id, item[lang][0]!)}
                </div>
              </>
            )}
            {(panel === 'bag' || panel === 'review') && (
              <>
                {!count ? (
                  <p>
                    {t(
                      'Your bag is empty. Use the plus sign to add a gift.',
                      'Votre panier est vide. Utilisez le signe plus pour ajouter un cadeau.',
                    )}
                  </p>
                ) : (
                  <>
                    {rows.map((p) => (
                      <div className="ks-line" key={p.id}>
                        <Photo tile={p.tile} image={p.image} />
                        <div>
                          <strong>{p[lang][0]}</strong>
                          {panel === 'bag' ? (
                            <div className="ks-row">
                              <button aria-label={'− ' + p[lang][0]} onClick={() => change(p.id, -1)}>
                                −
                              </button>
                              {bag[p.id]}
                              <button
                                aria-label={'+ ' + p[lang][0]}
                                disabled={bag[p.id] === 10}
                                onClick={() => change(p.id, 1)}
                              >
                                +
                              </button>
                              <button onClick={() => change(p.id, -10)}>{t('Remove', 'Retirer')}</button>
                            </div>
                          ) : (
                            <p>× {bag[p.id]}</p>
                          )}
                        </div>
                        <b>{money(p.price * bag[p.id]!)}</b>
                      </div>
                    ))}
                    <div className="ks-row ks-total">
                      <strong>
                        {preview ? t('Estimated subtotal', 'Sous-total estimé') : t('Subtotal', 'Sous-total')}
                      </strong>
                      {money(total)}
                      {lang === 'en' ? ' USD' : ''}
                    </div>
                    {preview ? (
                      <p>
                        {t(
                          'These are product concepts. Join the launch list to hear when they’re available. No order or payment today.',
                          'Ces produits sont en préparation. Inscrivez-vous pour connaître leur sortie. Aucune commande ni paiement aujourd’hui.',
                        )}
                      </p>
                    ) : (
                      <p>
                        {mode === 'test' ? t('Test only. ', 'Mode test. ') : ''}
                        {t(
                          'Shipping and tax at checkout. Delivery to',
                          'Livraison et taxes au paiement. Destination',
                        )}{' '}
                        {countries}
                      </p>
                    )}
                    {panel === 'bag' ? (
                      <button
                        className="ks-action"
                        onClick={() => open('review')}
                      >
                        {preview
                          ? t('Request a launch reminder', 'Demander un rappel')
                          : t('Review order', 'Vérifier la commande')}
                        <I name="arrow" />
                      </button>
                    ) : preview ? (
                      <div className="fc-details">
                        <FamilyContact product={rows.map((p) => bag[p.id] + ' × ' + p.id).join(', ')} />
                      </div>
                    ) : (
                      <button className="ks-action" disabled={busy} onClick={checkout}>
                        {busy ? '…' : t('Checkout with Stripe', 'Payer avec Stripe')}
                      </button>
                    )}
                    {error && (
                      <p role="alert">
                        {t(
                          'Checkout unavailable. Refresh and try again.',
                          'Paiement indisponible. Actualisez la page.',
                        )}
                      </p>
                    )}
                  </>
                )}
                <button className="ks-back" onClick={() => (panel === 'review' ? open('bag') : close())}>
                  {panel === 'review' ? t('Edit bag', 'Modifier le panier') : browse}
                </button>
              </>
            )}
            {panel === 'success' && (
              <p>
                {money(paid)}
                {lang === 'en' ? ' USD' : ''}, {t('Thank you!', 'Merci !')}
              </p>
            )}
            {panel === 'unknown' && (
              <p>
                {t(
                  'Check your payment with support before trying again.',
                  'Contactez le support avant de réessayer.',
                )}{' '}
                <a href="/feedback">{t('Contact us', 'Contact')}</a>
              </p>
            )}
          </div>
        </dialog>
      )}
    </div>
  )
}
