// POST /api/aipembantu/chip-callback?t=<token>  (Jadikan AI Pembantu Peribadi Untuk Urusan Harian)
// Dipanggil oleh CHIP (success_callback) bila purchase dibayar.
// Sahkan tandatangan CHIP, kemudian hantar Purchase ke Meta Conversions API.
import {
  PRODUCTS, SITE, json, b64urlDecode, dataPengguna, hantarMeta,
  verifyChipSignature, getChipPublicKey,
} from '../../../lib/aipembantu.js';
import { hantarEmelAkses } from '../../../lib/emel-aipembantu.js';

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
  // Data padanan dari checkout: purchase.metadata (baru), atau token URL (pembelian lama).
  const m = (p.purchase && p.purchase.metadata && typeof p.purchase.metadata === 'object') ? p.purchase.metadata : {};
  const pkg = t.p || m.pkg;
  const product = PRODUCTS[pkg];
  const total = p.purchase && Number(p.purchase.total);
  if (!product || total !== product.price || (p.purchase.currency || 'MYR') !== 'MYR') {
    console.log('product_mismatch', pkg, total);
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

  const client = p.client || {};
  const user = await dataPengguna({
    email: client.email,
    phone: client.phone,
    name: client.full_name,
    ip: m.ip || t.i,
    ua: m.ua || t.u,
    fbp: m.fbp || t.b,
    fbc: m.fbc || t.c,
  });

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
      content_ids: [pkg],
      content_name: product.name,
      content_type: 'product',
      num_items: 1,
      order_id: p.id,
    },
  };

  const r = await hantarMeta(env, [event]);
  if (r.skipped) return json({ ok: true, skipped: 'meta_not_configured' }, 200);
  if (!r.ok) {
    console.log('meta_failed', r.status, r.detail);
    return json({ ok: false }, 502); // CHIP akan cuba semula
  }
  return json({ ok: true }, 200);
}
