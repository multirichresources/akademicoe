// POST /api/checkout
// Cipta purchase CHIP untuk pakej yang dipilih dan pulangkan checkout_url.
// Badan: { pkg, name, email, phone?, fbp?, fbc?, source_url? }
import {
  PRODUCTS, SITE, CHIP_API, UUID_RE, corsHeaders, json, normalizePhone, b64urlEncode, semakPurchase,
} from '../../lib/sabun.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const isPreview = (request) => /^[a-z0-9-]+\.akademicoe\.pages\.dev$/.test(new URL(request.url).hostname);

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestPost({ request, env }) {
  const cors = corsHeaders(request);
  if (!env.CHIP_SECRET_KEY || !env.CHIP_BRAND_ID) {
    console.log('not_configured', !!env.CHIP_SECRET_KEY, !!env.CHIP_BRAND_ID);
    return json(isPreview(request) ? { error: 'not_configured', has_key: !!env.CHIP_SECRET_KEY, has_brand: !!env.CHIP_BRAND_ID } : { error: 'not_configured' }, 503, cors);
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return json({ error: 'bad_json' }, 400, cors);
  }

  const product = PRODUCTS[body.pkg];
  const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
  const phone = body.phone ? normalizePhone(body.phone) : null;

  if (!product) return json({ error: 'bad_pkg' }, 400, cors);
  if (name.length < 3) return json({ error: 'bad_name' }, 400, cors);
  if (!EMAIL_RE.test(email)) return json({ error: 'bad_email' }, 400, cors);
  if (body.phone && !phone) return json({ error: 'bad_phone' }, 400, cors);

  // Naik taraf (cth. sijil RM30): mesti ada pembelian asal yang SAH dibayar.
  let ref = null;
  if (product.naikTarafDari) {
    ref = String(body.ref || '').trim();
    if (!UUID_RE.test(ref)) return json({ error: 'bad_ref' }, 400, cors);
    const asal = PRODUCTS[product.naikTarafDari];
    const c = await semakPurchase(env, ref);
    if (!c.ok && c.sebab === 'tiada') return json({ error: 'bad_ref' }, 400, cors);
    if (!c.ok) {
      console.log('ref_check_error', ref, c.status);
      return json({ error: 'chip_unknown' }, 504, cors);
    }
    if (!c.paid || c.total !== asal.price || c.currency !== 'MYR') {
      console.log('ref_not_eligible', ref, c.total, c.paid);
      return json({ error: 'bad_ref' }, 400, cors);
    }
  }

  // Data padanan iklan Meta, dibawa ke callback. Tiada data peribadi di sini.
  const ua = (request.headers.get('User-Agent') || '').slice(0, 160);
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const clean = (v, n) => (typeof v === 'string' && /^fb\.\d\.\d+\./.test(v) ? v.slice(0, n) : undefined);
  const token = b64urlEncode({ p: body.pkg, u: ua, i: ip, b: clean(body.fbp, 60), c: clean(body.fbc, 200) });

  const self = new URL(request.url).origin;
  const payload = {
    brand_id: env.CHIP_BRAND_ID,
    client: {
      email,
      full_name: name,
      ...(phone ? { phone: phone.chip } : {}),
    },
    purchase: {
      currency: 'MYR',
      products: [{ name: product.name, price: product.price, quantity: 1 }],
    },
    ...(ref ? { reference: 'naiktaraf:' + ref } : {}),
    success_redirect: SITE + product.akses,
    // Pembeli naik taraf kembali ke halaman akses mereka jika batal/gagal.
    failure_redirect: SITE + (product.balik || ''),
    cancel_redirect: SITE + (product.balik || ''),
    success_callback: self + '/api/chip-callback?t=' + token,
    send_receipt: true,
    platform: 'web',
  };

  const create = () =>
    fetch(CHIP_API + '/purchases/', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.CHIP_SECRET_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  let r;
  try {
    r = await create();
    if (r.status === 400) {
      // Jika CHIP tolak (cth. URL callback terlalu panjang), cuba lagi dengan token minimum.
      console.log('chip_400_retry', (await r.text()).slice(0, 300));
      payload.success_callback = self + '/api/chip-callback?t=' + b64urlEncode({ p: body.pkg, i: ip, u: ua.slice(0, 100) });
      r = await create();
    }
  } catch (e) {
    // Status tidak diketahui (rangkaian/timeout). Jangan benarkan sandaran payment link.
    console.log('chip_unknown', String(e));
    return json({ error: 'chip_unknown' }, 504, cors);
  }
  if (r.status >= 400 && r.status < 500) {
    // CHIP menolak permintaan: pasti tiada purchase dicipta. Sandaran payment link dibenarkan.
    const detail = (await r.text()).slice(0, 500);
    console.log('chip_rejected', r.status, detail);
    // Di preview sahaja, pulangkan butiran ralat CHIP untuk diagnosis (tiada rahsia).
    return json(isPreview(request) ? { error: 'chip_rejected', chip_status: r.status, detail } : { error: 'chip_rejected' }, 502, cors);
  }
  if (!r.ok) {
    console.log('chip_unknown', r.status, (await r.text()).slice(0, 500));
    return json({ error: 'chip_unknown' }, 504, cors);
  }
  const purchase = await r.json();
  if (!purchase.checkout_url) return json({ error: 'chip_unknown' }, 504, cors);
  return json({ checkout_url: purchase.checkout_url, id: purchase.id }, 200, cors);
}
