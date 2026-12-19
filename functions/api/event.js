// POST /api/event
// Salinan event browser (ViewContent) ke Meta Conversions API, dengan event_id sama
// seperti Pixel supaya Meta gabungkan (dedup). Server tambah IP dan browser pelawat.
// Badan (text/plain JSON dari sendBeacon): { e, id, fbp?, fbc?, url? }
import { SITE, PRODUCTS, json, corsHeaders, dataPengguna, hantarMeta, isPreviewHost } from '../../lib/sabun.js';

const BENAR = {
  ViewContent: {
    custom_data: () => ({
      currency: 'MYR',
      value: PRODUCTS['sabun-online-rm99'].price / 100,
      content_ids: ['sabun-online-rm99'],
      content_name: PRODUCTS['sabun-online-rm99'].name,
      content_type: 'product',
    }),
  },
};

const ORIGIN_SAH = [
  /^https:\/\/(www\.)?akademicoe\.info$/,
  /^https:\/\/([a-z0-9-]+\.)?akademicoe\.pages\.dev$/,
];

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}

export async function onRequestPost({ request, env }) {
  const cors = corsHeaders(request);
  const origin = request.headers.get('Origin') || '';
  if (!ORIGIN_SAH.some((r) => r.test(origin))) return json({ ok: false, error: 'origin' }, 403, cors);

  let d;
  try {
    d = JSON.parse((await request.text()).slice(0, 4000));
  } catch (e) {
    return json({ ok: false, error: 'bad_json' }, 400, cors);
  }
  const jenis = BENAR[d && d.e];
  if (!jenis) return json({ ok: false, error: 'bad_event' }, 400, cors);
  if (typeof d.id !== 'string' || !/^[a-z]{2}-[a-z0-9-]{6,40}$/.test(d.id)) return json({ ok: false, error: 'bad_id' }, 400, cors);

  let url = SITE;
  if (typeof d.url === 'string' && d.url.startsWith(origin + '/')) url = d.url.slice(0, 1000);

  const event = {
    event_name: d.e,
    event_time: Math.floor(Date.now() / 1000),
    event_id: d.id,
    action_source: 'website',
    event_source_url: url,
    user_data: await dataPengguna({
      ip: request.headers.get('CF-Connecting-IP') || '',
      ua: (request.headers.get('User-Agent') || '').slice(0, 400),
      fbp: d.fbp,
      fbc: d.fbc,
    }),
    custom_data: jenis.custom_data(),
  };

  // Preview: tunjuk event yang akan dihantar, tanpa hantar (kecuali kod Test Events dipasang).
  if (isPreviewHost(request) && !env.META_TEST_EVENT_CODE) return json({ ok: true, dry_run: true, event }, 200, cors);
  if (!env.META_CAPI_TOKEN) return json({ ok: true, skipped: 'meta_not_configured' }, 200, cors);

  const r = await hantarMeta(env, [event]);
  if (!r.ok) {
    console.log('event_meta_failed', r.status, r.detail);
    return json({ ok: false }, 502, cors);
  }
  return json({ ok: true }, 200, cors);
}
