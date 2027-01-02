// Konfigurasi Jadikan AI Pembantu Peribadi Untuk Urusan Harian (Cloudflare Pages Functions di /api/aipembantu/*).
// Fail Sabun, E-Kad dan Formula Untung TIDAK diubah: kursus ini guna fail sendiri.
// Pembantu umum (CHIP, hash, tandatangan) diambil dari lib/sabun.js.
// Rahsia (sama dengan Sabun, sudah ada dalam Cloudflare): CHIP_SECRET_KEY, CHIP_BRAND_ID,
// RESEND_API_KEY. Pilihan: AIPEMBANTU_META_CAPI_TOKEN (token dataset kursus ini SAHAJA), AIPEMBANTU_EMAIL_FROM.
export {
  CHIP_API, UUID_RE, corsHeaders, json, normalizePhone, b64urlEncode, b64urlDecode, semakPurchase,
  bersihFb, dataPengguna, verifyChipSignature, getChipPublicKey,
} from './sabun.js';

// Pixel / Dataset Meta khas kursus ini: BELUM DICIPTA. Kosong = Conversions API dilangkau.
// Bila dataset dicipta, isi ID di sini DAN dalam kursus-ai-pembantu-peribadi/meta-pixel.js.
// Token server: secret AIPEMBANTU_META_CAPI_TOKEN.
export const AIPEMBANTU_PIXEL_ID = '1866115817926431';
export const SITE = 'https://akademicoe.info/kursus-ai-pembantu-peribadi/';
export const META_API = 'https://graph.facebook.com/v21.0';
export const WA_NO = '60103115982';
export const WA_PAPAR = '010-311 5982';
export const BRAND = 'MULTIRICH RESOURCES';

// Harga ditetapkan di server sahaja (sen). Nama produk unik supaya SalesMate boleh padankan.
export const PRODUCTS = {
  'aipembantu-online-rm99': {
    price: 9900,
    name: 'Jadikan AI Pembantu Peribadi Untuk Urusan Harian',
    akses: 'akses-a9b2dff5.html',
  },
  'aipembantu-sijil-rm129': {
    price: 12900,
    name: 'Jadikan AI Pembantu Peribadi Untuk Urusan Harian + Sijil Digital',
    akses: 'akses-sijil-df3a101a.html',
    sijil: true,
  },
  // Naik taraf untuk pembeli RM99 sahaja (dari halaman akses RM99). Server sahkan pembelian asal dengan CHIP
  // (harga DAN nama produk, supaya pembeli RM99 kursus lain tak boleh naik taraf di sini).
  'aipembantu-sijil-naiktaraf-rm30': {
    price: 3000,
    name: 'Naik Taraf Sijil Digital Jadikan AI Pembantu Peribadi',
    akses: 'akses-sijil-df3a101a.html',
    sijil: true,
    naikTarafDari: 'aipembantu-online-rm99',
    balik: 'akses-a9b2dff5.html',
  },
};

// Nama produk yang layak sijil (semak NAMA, bukan harga sahaja, supaya sijil kursus lain tak boleh dijana di sini).
export const NAMA_SIJIL = Object.values(PRODUCTS).filter((p) => p.sijil).map((p) => p.name);
export const NAMA_ASAL = (pkg) => PRODUCTS[pkg] && PRODUCTS[pkg].name;

export const isPreviewHost = (request) => /^[a-z0-9-]+\.akademicoe\.pages\.dev$/.test(new URL(request.url).hostname);

// Hantar event ke Meta Conversions API (dataset kursus ini). Pulangkan { ok, status, detail }.
// Tiada sandaran ke token Sabun/E-Kad: event hanya dihantar ke dataset kursus ini dengan tokennya sendiri.
export async function hantarMeta(env, events) {
  const token = env.AIPEMBANTU_META_CAPI_TOKEN;
  if (!AIPEMBANTU_PIXEL_ID || !token) return { ok: true, status: 0, skipped: true };
  const body = { data: events };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  const r = await fetch(
    META_API + '/' + AIPEMBANTU_PIXEL_ID + '/events?access_token=' + encodeURIComponent(token),
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  );
  if (r.ok) return { ok: true, status: r.status };
  return { ok: false, status: r.status, detail: (await r.text()).slice(0, 500) };
}
