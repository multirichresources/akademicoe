// Kongsi antara /api/checkout dan /api/chip-callback (Cloudflare Pages Functions).
// Tiada rahsia dalam fail ini. Rahsia disimpan sebagai environment variable Cloudflare:
//   CHIP_SECRET_KEY, CHIP_BRAND_ID, META_CAPI_TOKEN (wajib)
//   META_TEST_EVENT_CODE (pilihan, untuk Test Events. Jangan biar terpasang selepas uji:
//   event yang ada kod ini hanya masuk Test Events, bukan data iklan)

export const META_PIXEL_ID = '5132946876948108';
export const SITE = 'https://akademicoe.info/kursus-sabun-online/';
export const CHIP_API = 'https://gate.chip-in.asia/api/v1';
export const META_API = 'https://graph.facebook.com/v21.0';

// Harga ditetapkan di server sahaja (sen). Pelanggan tidak boleh ubah harga.
export const PRODUCTS = {
  'sabun-online-rm99': {
    price: 9900,
    name: 'Kursus Pemprosesan Sabun Komersial Online',
    akses: 'akses-k7m4q9x2.html',
  },
  'sabun-sijil-rm129': {
    price: 12900,
    name: 'Kursus Sabun Komersial Online + Sijil Digital',
    akses: 'akses-sijil-r8t3w6.html',
    sijil: true,
  },
  // Naik taraf untuk pembeli RM99 sahaja (dibeli dari halaman akses RM99).
  // Server sahkan ID pembelian RM99 (ref) dengan CHIP sebelum cipta bayaran.
  'sabun-sijil-naiktaraf-rm30': {
    price: 3000,
    name: 'Naik Taraf Sijil Digital Kursus Sabun Online',
    akses: 'akses-sijil-r8t3w6.html',
    sijil: true,
    naikTarafDari: 'sabun-online-rm99',
    balik: 'akses-k7m4q9x2.html',
  },
};

// Harga pakej yang layak dapat sijil (untuk /api/sijil).
export const HARGA_SIJIL = Object.values(PRODUCTS).filter((p) => p.sijil).map((p) => p.price);

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Semak satu purchase CHIP. Pulangkan { ok, status, total, currency } atau { ok:false, sebab }.
export async function semakPurchase(env, pid) {
  try {
    const r = await fetch(CHIP_API + '/purchases/' + pid + '/', {
      headers: { Authorization: 'Bearer ' + env.CHIP_SECRET_KEY },
    });
    if (r.status === 404) return { ok: false, sebab: 'tiada' };
    if (!r.ok) return { ok: false, sebab: 'ralat', status: r.status };
    const p = await r.json();
    return {
      ok: true,
      paid: p.status === 'paid' && p.payment != null,
      total: p.purchase && Number(p.purchase.total),
      currency: (p.purchase && p.purchase.currency) || 'MYR',
      p,
    };
  } catch (e) {
    return { ok: false, sebab: 'ralat', status: String(e) };
  }
}

const ORIGIN_OK = [
  /^https:\/\/(www\.)?akademicoe\.info$/,
  /^https:\/\/[a-z0-9-]+\.akademicoe\.pages\.dev$/,
  /^https:\/\/akademicoe\.pages\.dev$/,
  /^https:\/\/deploy-preview-\d+--akademicoe\.netlify\.app$/,
];

export function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const ok = ORIGIN_OK.some((r) => r.test(origin));
  return ok
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      }
    : { Vary: 'Origin' };
}

export function json(body, status, extra) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(extra || {}) },
  });
}

// Nombor telefon Malaysia ke format CHIP "+60 123456789". Pulangkan null jika tak sah.
export function normalizePhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('0')) d = '60' + d.slice(1);
  if (!d.startsWith('60')) d = '60' + d;
  const local = d.slice(2);
  if (local.length < 8 || local.length > 11) return null;
  return { chip: '+60 ' + local, digits: d };
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ===== Meta Conversions API =====
// Nilai _fbp / _fbc dari browser. Tolak apa-apa yang bukan format Meta.
export function bersihFb(v, n) {
  return typeof v === 'string' && /^fb\.\d\.\d+\.[\w\-.]+$/.test(v) ? v.slice(0, n) : undefined;
}

export const isPreviewHost = (request) => /^[a-z0-9-]+\.akademicoe\.pages\.dev$/.test(new URL(request.url).hostname);

// Bina user_data CAPI. Emel, telefon dan nama di-hash SHA-256 (ikut format Meta).
export async function dataPengguna({ email, phone, name, ip, ua, fbp, fbc }) {
  const u = {};
  const em = String(email || '').trim().toLowerCase();
  if (em) {
    u.em = [await sha256(em)];
    u.external_id = [await sha256(em)];
  }
  const ph = phone ? normalizePhone(phone) : null;
  if (ph) u.ph = [await sha256(ph.digits)];
  const words = String(name || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length) u.fn = [await sha256(words[0])];
  if (words.length > 1) u.ln = [await sha256(words[words.length - 1])];
  if (em || ph) u.country = [await sha256('my')];
  if (ip) u.client_ip_address = ip;
  if (ua) u.client_user_agent = ua;
  const b = bersihFb(fbp, 80);
  const c = bersihFb(fbc, 600);
  if (b) u.fbp = b;
  if (c) u.fbc = c;
  return u;
}

// Hantar event ke Meta. Pulangkan { ok, status, detail }.
export async function hantarMeta(env, events) {
  const body = { data: events };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  const r = await fetch(
    META_API + '/' + META_PIXEL_ID + '/events?access_token=' + encodeURIComponent(env.META_CAPI_TOKEN),
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  );
  if (r.ok) return { ok: true, status: r.status };
  return { ok: false, status: r.status, detail: (await r.text()).slice(0, 500) };
}

// Token kecil dalam URL success_callback untuk bawa data padanan iklan ke callback.
export function b64urlEncode(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(str) {
  try {
    const s = atob(String(str).replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(s, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    return null;
  }
}

function pemToDer(pem) {
  const b64 = String(pem).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

// Sahkan X-Signature CHIP: base64 RSA PKCS#1 v1.5 atas SHA-256 badan permintaan.
export async function verifyChipSignature(rawBody, signatureB64, publicKeyPem) {
  try {
    const key = await crypto.subtle.importKey(
      'spki',
      pemToDer(publicKeyPem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sig = Uint8Array.from(atob(signatureB64), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, rawBody);
  } catch (e) {
    return false;
  }
}

let cachedPublicKey = null;
export async function getChipPublicKey(env) {
  if (cachedPublicKey) return cachedPublicKey;
  const r = await fetch(CHIP_API + '/public_key/', {
    headers: { Authorization: 'Bearer ' + env.CHIP_SECRET_KEY },
  });
  if (!r.ok) throw new Error('public_key ' + r.status);
  cachedPublicKey = await r.json(); // CHIP pulangkan PEM sebagai string JSON
  return cachedPublicKey;
}
