// POST /api/chip-callback?t=<token>
// Dipanggil oleh CHIP (success_callback) bila purchase dibayar.
// Sahkan tandatangan CHIP, kemudian hantar Purchase ke Meta Conversions API.
import {
  PRODUCTS, SITE, META_API, META_PIXEL_ID, json, sha256, b64urlDecode,
  verifyChipSignature, getChipPublicKey,
} from '../../lib/sabun.js';
import { hantarEmelAkses } from '../../lib/emel.js';

export async function onRequestPost({ request, env }) {
  const raw = await request.arrayBuffer();
  const sig = request.headers.get('X-Signature') || '';

  let publicKey;
  try {
    publicKey = await getChipPublicKey(env);
  } catch (e) {
    console.log('public_key_error', String(e));
    return json({ ok: false }, 500); // CHIP akan cuba semula
  }
  if (!sig || !(await verifyChipSignature(raw, sig, publicKey))) {
    console.log('bad_signature');
    return json({ ok: false }, 401);
  }

  let p;
  try {
    p = JSON.parse(new TextDecoder().decode(raw));
  } catch (e) {
    return json({ ok: false }, 400);
  }

  // Sahkan bayaran secara ketat (skema CHIP: success_callback = snapshot Purchase + event_type).
  //  - event_type mesti 'purchase.paid'
  //  - status mesti 'paid' (status lain termasuk tiada status = ditolak)
  //  - payment mesti ada (CHIP: null untuk purchase yang belum dibayar)
  // Jika mana-mana tidak sepadan (termasuk nilai bercanggah), tiada Purchase dihantar.
  const paid = p.event_type === 'purchase.paid' && p.status === 'paid' && p.payment != null;
  console.log('callback', p.id, 'event_type=' + p.event_type, 'status=' + p.status, 'payment=' + (p.payment != null));
  if (!paid) {
    return json({ ok: true, skipped: 'not_paid' }, 200);
  }

  const t = b64urlDecode(new URL(request.url).searchParams.get('t') || '') || {};
  const product = PRODUCTS[t.p];
  const total = p.purchase && Number(p.purchase.total);
  if (!product || total !== product.price || (p.purchase.currency || 'MYR') !== 'MYR') {
    console.log('product_mismatch', t.p, total);
    return json({ ok: true, skipped: 'mismatch' }, 200);
  }

  // Emel link akses (dan sijil untuk RM129 / naik taraf RM30) kepada pembeli. Gagal emel tidak menghalang Meta.
  const c0 = p.client || {};
  if (c0.email) {
    await hantarEmelAkses(env, {
      email: String(c0.email).trim(),
      nama: c0.full_name || 'Peserta',
      akses: product.akses,
      pid: p.id,
      sijil: !!product.sijil,
      naikTaraf: !!product.naikTarafDari,
    });
  }

  if (p.is_test && !env.META_TEST_EVENT_CODE) {
    return json({ ok: true, skipped: 'test_purchase' }, 200);
  }
  if (!env.META_CAPI_TOKEN) {
    console.log('meta_not_configured');
    return json({ ok: true, skipped: 'meta_not_configured' }, 200);
  }

  const client = p.client || {};
  const user = {};
  if (client.email) user.em = [await sha256(String(client.email).trim().toLowerCase())];
  const phoneDigits = String(client.phone || '').replace(/\D/g, '');
  if (phoneDigits) user.ph = [await sha256(phoneDigits)];
  if (t.i) user.client_ip_address = t.i;
  if (t.u) user.client_user_agent = t.u;
  if (t.b) user.fbp = t.b;
  if (t.c) user.fbc = t.c;

  const event = {
    event_name: 'Purchase',
    event_time: Math.floor(Date.now() / 1000),
    event_id: 'chip-' + p.id, // stabil: CHIP hantar semula pun tak jadi berganda
    action_source: 'website',
    event_source_url: SITE,
    user_data: user,
    custom_data: {
      currency: 'MYR',
      value: product.price / 100,
      content_ids: [t.p],
      content_name: product.name,
      content_type: 'product',
      num_items: 1,
      order_id: p.id,
    },
  };

  const body = { data: [event] };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;

  const r = await fetch(
    META_API + '/' + META_PIXEL_ID + '/events?access_token=' + encodeURIComponent(env.META_CAPI_TOKEN),
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  );
  if (!r.ok) {
    console.log('meta_failed', r.status, (await r.text()).slice(0, 500));
    return json({ ok: false }, 502); // CHIP akan cuba semula
  }
  return json({ ok: true }, 200);
}
