import catalog from '../data/shop.json' with { type: 'json' }
import test from 'node:test'
import assert from 'node:assert/strict'
import { shopConfig, cartLines, shopCheckout } from '../server/shop.js'

const env = {
  SHOP_MODE: 'test',
  SHOP_COUNTRIES: 'US, CA',
  SHOP_SHIPPING_RATE: 'shr_demo',
  SHOP_STRIPE_KEY: 'sk_test_demo',
}
const config = shopConfig(env)
const line = { id: 'book', quantity: 2, price: 749 }
const origin = 'https://congolingo.com'
test('shop defaults to preview and rejects incomplete or mixed configuration', async () => {
  for (const e of [
    {},
    { ...env, SHOP_MODE: 'live' },
    { ...env, SHOP_COUNTRIES: '' },
    { ...env, SHOP_SHIPPING_RATE: '' },
  ]) {
    const cfg = shopConfig(e)
    assert.deepEqual(cfg, { mode: 'preview' })
    await assert.rejects(shopCheckout({ mode: 'preview' }, origin, cfg), { status: 409 })
  }
})
test('cart validates products, unique quantities and server prices', () => {
  for (const items of [
    [],
    [line, line],
    [null],
    [{ ...line, id: 'other' }],
    ...[0, -1, 11, 1.5, '2'].map((quantity) => [{ ...line, quantity }]),
  ])
    assert.throws(() => cartLines(items, catalog), { status: 400 })
  assert.throws(() => cartLines([{ ...line, price: 1 }], catalog), { status: 409 })
  assert.equal(cartLines([line], catalog)[0].quantity, 2)
})
test('hosted checkout uses server pricing, localised name, shipping and tax', async () => {
  const url = 'https://checkout.stripe.com/c/pay/test'
  const result = await shopCheckout(
    { mode: 'test', lang: 'fr', items: [line] },
    origin,
    config,
    async (_, opts) => {
      const b = opts.body
      assert.equal(b.get('line_items[0][price_data][unit_amount]'), '749')
      assert.equal(b.get('line_items[0][quantity]'), '2')
      assert.equal(b.get('line_items[0][price_data][product_data][name]'), 'Mbote, Kapi !')
      assert.equal(b.get('shipping_address_collection[allowed_countries][1]'), 'CA')
      assert.equal(b.get('automatic_tax[enabled]'), 'true')
      assert.equal(b.get('success_url'), origin + '/learn/store?session={CHECKOUT_SESSION_ID}')
      return Response.json({ url })
    },
    catalog,
  )
  assert.equal(result.url, url)
})
test('receipt requires a completed paid shop session and omits customer data', async () => {
  const lookup = (payment_status, store) =>
    shopCheckout({ mode: 'test', session: 'cs_test_12345678901' }, origin, config, async () =>
      Response.json({
        payment_status,
        status: 'complete',
        amount_total: 1498,
        metadata: { store, cart: '[["book",2]]' },
        customer_email: 'test@example.com',
      }),
    )
  await assert.rejects(lookup('unpaid', 'congolingo'), { status: 409 })
  await assert.rejects(lookup('paid', 'other'), { status: 409 })
  assert.deepEqual(await lookup('paid', 'congolingo'), { total: 1498, items: [['book', 2]] })
})
