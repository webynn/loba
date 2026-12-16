import { fail } from './security.js'

export function shopConfig(env = process.env) {
  const {
    SHOP_STRIPE_KEY: key,
    SHOP_SHIPPING_RATE: rate,
    SHOP_MODE: mode,
    SHOP_COUNTRIES: regions = '',
  } = env
  const countries = regions.split(',').map((s) => s.trim())
  if (
    !['test', 'live'].includes(mode) ||
    !key?.startsWith('sk_' + mode + '_') ||
    !rate?.startsWith('shr_') ||
    !countries.every((c) => /^[A-Z]{2}$/.test(c))
  )
    return { mode: 'preview' }
  return { mode, key, rate, countries }
}
export function cartLines(items, products = []) {
  if (!Array.isArray(items) || !items.length || items.length > Math.min(products.length, 100)) throw fail(400, 'Invalid bag')
  const seen = new Set()
  return items.map((row) => {
    const p = products.find((x) => x.id === row?.id)
    if (!p || seen.has(p.id) || !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 10)
      throw fail(400, 'Invalid item')
    seen.add(p.id)
    if (row.price !== p.price) throw fail(409, 'Refresh prices')
    return { ...p, quantity: row.quantity }
  })
}
export async function shopCheckout(input, origin, config = shopConfig(), request = fetch, products = []) {
  if (config.mode === 'preview' || config.mode !== input?.mode) throw fail(409, 'Checkout unavailable')
  const { key, rate, countries } = config
  const stripe = async (path, options = {}) => {
    const res = await request('https://api.stripe.com/v1/checkout/sessions' + path, {
      ...options,
      signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + key },
    })
    if (!res.ok) throw fail(502, 'Checkout unavailable')
    return res.json()
  }
  if (input.session) {
    if (!/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(input.session)) throw fail(400, 'Invalid session')
    const s = await stripe('/' + input.session)
    if (s.metadata?.store !== 'congolingo' || s.status !== 'complete' || s.payment_status !== 'paid')
      throw fail(409, 'Payment not confirmed')
    return { total: s.amount_total, items: JSON.parse(s.metadata.cart) }
  }
  const rows = cartLines(input.items, products)
  const cart = JSON.stringify(rows.map((p) => [p.id, p.quantity]))
  if (cart.length > 500) throw fail(400, 'Please split this bag into smaller orders.')
  const lang = input.lang === 'fr' ? 'fr' : 'en'
  const url = origin + '/learn/store'
  const body = new URLSearchParams({
    mode: 'payment',
    locale: lang,
    success_url: url + '?session={CHECKOUT_SESSION_ID}',
    cancel_url: url + '?cancel=1',
    'metadata[store]': 'congolingo',
    'metadata[cart]': cart,
    'shipping_options[0][shipping_rate]': rate,
    'automatic_tax[enabled]': 'true',
    'payment_method_types[0]': 'card',
  })
  countries.forEach((c, i) => body.set('shipping_address_collection[allowed_countries][' + i + ']', c))
  rows.forEach((p, i) => {
    const base = 'line_items[' + i + ']'
    body.set(base + '[quantity]', String(p.quantity))
    body.set(base + '[price_data][currency]', 'usd')
    body.set(base + '[price_data][unit_amount]', String(p.price))
    body.set(base + '[price_data][product_data][name]', p[lang][0])
    body.set(base + '[price_data][product_data][metadata][sku]', p.id)
  })
  const session = await stripe('', { method: 'POST', body })
  if (!session.url?.startsWith('https://checkout.stripe.com/')) throw fail(502, 'Invalid checkout')
  return { url: session.url }
}
