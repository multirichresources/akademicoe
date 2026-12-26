// Konfigurasi Kursus Bisnes E-Kad Dari Rumah (Cloudflare Pages Functions di /api/ekad/*).
// Fail Kursus Sabun Online (lib/sabun.js, functions/api/*.js) TIDAK diubah: e-kad guna fail sendiri.
// Pembantu umum (CHIP, hash, tandatangan) diambil dari lib/sabun.js.
// Rahsia (sama dengan Sabun, sudah ada dalam Cloudflare): CHIP_SECRET_KEY, CHIP_BRAND_ID,
// RESEND_API_KEY. Pilihan: EKAD_META_CAPI_TOKEN (atau META_CAPI_TOKEN), EKAD_EMAIL_FROM.
export {
  CHIP_API, UUID_RE, corsHeaders, json, normalizePhone, b64urlEncode, b64urlDecode, semakPurchase,
  bersihFb, dataPengguna, verifyChipSignature, getChipPublicKey,
} from './sabun.js';

// Pixel / Dataset Meta khas e-kad: 'Kursus Bisnes E-Kad Online' (Mate Online Biz). Token server: secret EKAD_META_CAPI_TOKEN. Kosong = Pixel dan Conversions API dimatikan.
export const EKAD_PIXEL_ID = '2142217420500204';
export const SITE = 'https://akademicoe.info/kursus-ekad-online/';
export const META_API = 'https://graph.facebook.com/v21.0';
export const WA_NO = '60103115982';
export const WA_PAPAR = '010-311 5982';
export const BRAND = 'Cara Mudah Bisnes Dari Rumah';

// Harga ditetapkan di server sahaja (sen). Nama produk unik supaya SalesMate boleh padankan.
export const PRODUCTS = {
  'ekad-online-rm99': {
    price: 9900,
    name: 'Kursus Bisnes E-Kad Dari Rumah',
    akses: 'akses-80e6a77c.html',
  },
  'ekad-sijil-rm129': {
    price: 12900,
    name: 'Kursus Bisnes E-Kad Dari Rumah + Sijil Digital',
    akses: 'akses-sijil-8eee96b2.html',
    sijil: true,
  },
  // Naik taraf untuk pembeli RM99 sahaja (dari halaman akses RM99). Server sahkan pembelian asal dengan CHIP.
  'ekad-sijil-naiktaraf-rm30': {
    price: 3000,
    name: 'Naik Taraf Sijil Digital Kursus Bisnes E-Kad',
    akses: 'akses-sijil-8eee96b2.html',
    sijil: true,
    naikTarafDari: 'ekad-online-rm99',
    balik: 'akses-80e6a77c.html',
  },
};

// Nama produk yang layak sijil (semak NAMA, bukan harga sahaja, supaya sijil kursus lain tak boleh dijana di sini).
export const NAMA_SIJIL = Object.values(PRODUCTS).filter((p) => p.sijil).map((p) => p.name);
export const NAMA_ASAL = (pkg) => PRODUCTS[pkg] && PRODUCTS[pkg].name;

export const isPreviewHost = (request) => /^[a-z0-9-]+\.akademicoe\.pages\.dev$/.test(new URL(request.url).hostname);

// Hantar event ke Meta Conversions API (dataset e-kad). Pulangkan { ok, status, detail }.
export async function hantarMeta(env, events) {
  const token = env.EKAD_META_CAPI_TOKEN || env.META_CAPI_TOKEN;
  if (!EKAD_PIXEL_ID || !token) return { ok: true, status: 0, skipped: true };
  const body = { data: events };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  const r = await fetch(
    META_API + '/' + EKAD_PIXEL_ID + '/events?access_token=' + encodeURIComponent(token),
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  );
  if (r.ok) return { ok: true, status: r.status };
  return { ok: false, status: r.status, detail: (await r.text()).slice(0, 500) };
}
