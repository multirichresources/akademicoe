// GET /api/aipembantu/sijil?pid=<CHIP purchase id>
// Jadikan AI Pembantu Peribadi Untuk Urusan Harian: jana Sijil Penyertaan (PDF) untuk pembeli pakej sijil kursus ini yang SAH dibayar.
// Disemak ikut NAMA produk dalam rekod CHIP (bukan harga sahaja) supaya pembeli kursus lain tak dapat sijil kursus ini.
// Nama & tarikh diambil terus dari rekod CHIP (nama yang diisi semasa bayar, tarikh bayaran).
//
// Pilihan admin (pembetulan ejaan nama): &nama=<nama betul>&k=<SIJIL_ADMIN_KEY>
// Hanya aktif jika environment variable SIJIL_ADMIN_KEY ditetapkan di Cloudflare.
import { NAMA_SIJIL, CHIP_API, WA_NO } from '../../../lib/aipembantu.js';
import { buatSijil, tarikhMY, namaSijil } from '../../../lib/sijil-aipembantu.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEMPLATE = '/kursus-ai-pembantu-peribadi/img/sijil-template.jpg';

function page(status, tajuk, mesej) {
  const html = `<!doctype html><html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${tajuk}</title>
<style>body{font-family:system-ui,sans-serif;background:#121E3E;color:#fff;margin:0;display:grid;place-items:center;min-height:100vh;padding:20px}
.c{max-width:440px;background:#1E2F5E;border:2px solid #F2C05C;border-radius:16px;padding:24px;text-align:center}
h1{color:#FFD98A;font-size:22px;margin:0 0 10px}p{line-height:1.6}
a{display:inline-block;margin-top:10px;background:#1F9D55;color:#fff;font-weight:700;text-decoration:none;padding:12px 18px;border-radius:12px}</style></head>
<body><div class="c"><h1>${tajuk}</h1><p>${mesej}</p>
<a href="https://wa.me/${WA_NO}?text=${encodeURIComponent('Saya dah bayar kursus Jadikan AI Pembantu Peribadi Untuk Urusan Harian + Sijil tapi tak dapat muat turun sijil.')}">💬 WhatsApp Kami</a></div></body></html>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const pid = (url.searchParams.get('pid') || '').trim();
  if (!UUID_RE.test(pid)) return page(400, 'Pautan tidak sah', 'Pautan sijil ini tidak lengkap. Sila buka semula dari halaman akses kursus anda.');
  if (!env.CHIP_SECRET_KEY) return page(503, 'Belum sedia', 'Sistem sijil belum dikonfigurasi.');

  let p;
  try {
    const r = await fetch(CHIP_API + '/purchases/' + pid + '/', {
      headers: { Authorization: 'Bearer ' + env.CHIP_SECRET_KEY },
    });
    if (r.status === 404) return page(404, 'Rekod tidak dijumpai', 'Kami tidak menjumpai rekod bayaran untuk pautan ini.');
    if (!r.ok) {
      console.log('sijil_chip_error', pid, r.status);
      return page(502, 'Cuba sebentar lagi', 'Sistem pembayaran sedang sibuk. Sila cuba semula dalam beberapa minit.');
    }
    p = await r.json();
  } catch (e) {
    console.log('sijil_chip_unknown', pid, String(e));
    return page(502, 'Cuba sebentar lagi', 'Sistem pembayaran sedang sibuk. Sila cuba semula dalam beberapa minit.');
  }

  const total = p.purchase && Number(p.purchase.total);
  const currency = (p.purchase && p.purchase.currency) || 'MYR';
  if (p.status !== 'paid' || p.payment == null) {
    console.log('sijil_not_paid', pid, p.status);
    return page(402, 'Bayaran belum disahkan', 'Bayaran untuk pembelian ini belum disahkan. Jika anda baru sahaja membayar, tunggu 1–2 minit dan cuba semula.');
  }
  const namaProduk = ((p.purchase && p.purchase.products) || []).map((x) => x && x.name);
  if (!namaProduk.some((n) => NAMA_SIJIL.includes(n)) || currency !== 'MYR') {
    console.log('sijil_wrong_pkg', pid, total);
    return page(403, 'Pakej tanpa sijil', 'Pembelian ini adalah pakej tanpa sijil. Anda boleh tambah sijil (RM30) dari halaman akses kursus anda.');
  }

  let nama = namaSijil(p.client && p.client.full_name);
  const override = url.searchParams.get('nama');
  if (override && env.SIJIL_ADMIN_KEY && url.searchParams.get('k') === env.SIJIL_ADMIN_KEY) {
    nama = namaSijil(override);
  }
  if (nama.length < 3) return page(422, 'Nama tiada', 'Nama untuk sijil tidak dijumpai dalam rekod bayaran. Sila WhatsApp nama penuh anda kepada kami.');

  const paidOn = Number((p.payment && p.payment.paid_on) || p.updated_on || p.created_on || Date.now() / 1000);

  const tpl = await env.ASSETS.fetch(new URL(TEMPLATE, url.origin));
  if (!tpl.ok) {
    console.log('sijil_template_missing', tpl.status);
    return page(500, 'Ralat sistem', 'Template sijil tidak dijumpai. Sila hubungi kami.');
  }
  const bytes = await buatSijil(new Uint8Array(await tpl.arrayBuffer()), nama, tarikhMY(paidOn));

  const fail = 'Sijil-' + nama.replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) + '.pdf';
  console.log('sijil_ok', pid);
  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': (url.searchParams.get('lihat') ? 'inline' : 'attachment') + '; filename="' + fail + '"',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}
