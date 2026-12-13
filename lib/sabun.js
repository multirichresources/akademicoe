// Kongsi antara /api/checkout dan /api/chip-callback (Cloudflare Pages Functions).
// Tiada rahsia dalam fail ini. Rahsia disimpan sebagai environment variable Cloudflare:
//   CHIP_SECRET_KEY, CHIP_BRAND_ID, META_CAPI_TOKEN (wajib)
//   META_TEST_EVENT_CODE (pilihan, untuk Test Events)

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
  },
};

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
