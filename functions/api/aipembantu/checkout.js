// POST /api/aipembantu/checkout
// Jadikan AI Pembantu Peribadi Untuk Urusan Harian: cipta purchase CHIP untuk pakej yang dipilih dan pulangkan checkout_url.
// Salinan checkout Sabun (functions/api/checkout.js) dengan konfigurasi kursus kira kos.
// Badan: { pkg, name, email, phone?, fbp?, fbc?, eid?, aff?, source_url? }
import {
  PRODUCTS, SITE, CHIP_API, UUID_RE, corsHeaders, json, normalizePhone, b64urlEncode, semakPurchase,
  bersihFb, dataPengguna, hantarMeta,
} from '../../../lib/aipembantu.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const isPreview = (request) => /^[a-z0-9-]+\.akademicoe\.pages\.dev$/.test(new URL(request.url).hostname);

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestPost({ request, env, waitUntil }) {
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
    // Semak NAMA produk juga, supaya pembeli RM99 kursus lain (Sabun, E-Kad, Formula Untung) tak boleh naik taraf sijil kursus ini.
    const nama = ((c.p && c.p.purchase && c.p.purchase.products) || []).map((x) => x && x.name);
    if (!c.paid || c.total !== asal.price || c.currency !== 'MYR' || !nama.includes(asal.name)) {
      console.log('ref_not_eligible', ref, c.total, c.paid);
      return json({ error: 'bad_ref' }, 400, cors);
    }
  }

  // Data padanan iklan Meta (fbp, fbc, IP, browser) dibawa ke callback dalam
  // purchase.metadata CHIP. Dulu ia dalam URL callback, tapi CHIP hadkan URL itu
  // 500 aksara: bila ada fbc (klik iklan), URL terlalu panjang dan fbc/fbp tercicir.
  const ua = (request.headers.get('User-Agent') || '').slice(0, 400);
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const fbp = bersihFb(body.fbp, 80);
  const fbc = bersihFb(body.fbc, 600);
  // Kod affiliate dari link ?ref= (SalesMate baca purchase.metadata.aff untuk rekod komisen).
  const aff = typeof body.aff === 'string' && /^[A-Za-z0-9]{3,20}$/.test(body.aff) ? body.aff.toUpperCase() : '';
  const metadata = { pkg: body.pkg, ip, ua, ...(fbp ? { fbp } : {}), ...(fbc ? { fbc } : {}), ...(aff ? { aff } : {}) };
  // Token URL tetap bawa data asas (bawah 500 aksara) sebagai sandaran jika metadata tiada.
  const token = b64urlEncode({ p: body.pkg, i: ip, b: fbp, u: ua.slice(0, 100) });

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
      metadata,
    },
    ...(ref ? { reference: 'naiktaraf:' + ref } : {}),
    success_redirect: SITE + product.akses,
    // Pembeli naik taraf kembali ke halaman akses mereka jika batal/gagal.
    failure_redirect: SITE + (product.balik || ''),
    cancel_redirect: SITE + (product.balik || ''),
    success_callback: self + '/api/aipembantu/chip-callback?t=' + token,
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
      // Cuba sekali lagi tanpa metadata (data asas masih dalam token URL).
      console.log('chip_400_retry', (await r.text()).slice(0, 300));
      // Kod affiliate kecil dan selamat: kekalkan supaya komisen masih direkod.
      if (aff) payload.purchase.metadata = { aff }; else delete payload.purchase.metadata;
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

  // Salinan InitiateCheckout ke Conversions API (event_id sama dengan Pixel browser, Meta dedup).
  // Tidak menghalang pembeli: berjalan selepas respons dihantar.
  const eid = typeof body.eid === 'string' && /^[a-z]{2}-[a-z0-9-]{6,40}$/.test(body.eid) ? body.eid : 'ic-' + purchase.id;
  const kirim = hantarInitiateCheckout(request, env, {
    eid, product, pkg: body.pkg, email, phone: phone ? phone.digits : null, name, ip, ua, fbp, fbc,
  }).catch((e) => console.log('ic_error', String(e)));
  if (typeof waitUntil === 'function') waitUntil(kirim); else await kirim;
  return json({ checkout_url: purchase.checkout_url, id: purchase.id }, 200, cors);
}

async function hantarInitiateCheckout(request, env, d) {
  // Preview: jangan hantar ke Meta kecuali kod Test Events dipasang.
  if (isPreview(request) && !env.META_TEST_EVENT_CODE) return;
  const event = {
    event_name: 'InitiateCheckout',
    event_time: Math.floor(Date.now() / 1000),
    event_id: d.eid,
    action_source: 'website',
    event_source_url: SITE,
    user_data: await dataPengguna(d),
    custom_data: {
      currency: 'MYR',
      value: d.product.price / 100,
      content_ids: [d.pkg],
      content_name: d.product.name,
      content_type: 'product',
      num_items: 1,
    },
  };
  const r = await hantarMeta(env, [event]);
  if (!r.ok) console.log('ic_meta_failed', r.status, r.detail);
}
