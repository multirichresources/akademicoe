// Emel akses kursus selepas bayaran (melalui Resend).
// Environment variable Cloudflare:
//   RESEND_API_KEY  (wajib untuk hantar; jika tiada, emel dilangkau)
//   EMAIL_FROM      (pilihan, lalai: BR Online Academy <kursus@akademicoe.info>)
//   EMAIL_REPLY_TO  (pilihan)
import { SITE } from './sabun.js';

const SIJIL_API = 'https://akademicoe.pages.dev/api/sijil?pid=';
const WA = 'https://wa.me/60103115982';

const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function butang(href, teks, warna) {
  return `<tr><td align="center" style="padding:8px 0"><a href="${href}" style="display:inline-block;background:${warna};color:#ffffff;font-weight:700;font-size:16px;text-decoration:none;padding:14px 24px;border-radius:10px;font-family:Arial,sans-serif">${teks}</a></td></tr>`;
}

export function binaEmel({ nama, akses, pid, sijil, naikTaraf }) {
  // pid dalam link: halaman sijil guna untuk muat turun; halaman RM99 guna untuk naik taraf sijil.
  const link = SITE + akses + '?pid=' + encodeURIComponent(pid);
  const subject = naikTaraf
    ? 'Sijil Digital Kursus Sabun Online Anda'
    : sijil
    ? 'Akses Kursus Sabun Online + Sijil Digital Anda'
    : 'Akses Kursus Sabun Online Anda';
  const produk = naikTaraf
    ? 'naik taraf Sijil Penyertaan Digital (Kursus Pemprosesan Sabun Komersial Online)'
    : 'Kursus Pemprosesan Sabun Komersial Online' + (sijil ? ' + Sijil Digital' : '');

  const html = `<!doctype html><html lang="ms"><body style="margin:0;background:#EEF1F6;padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;font-family:Arial,sans-serif;color:#1B2433">
<tr><td style="background:#0B1B3F;padding:22px 24px;text-align:center;border-bottom:4px solid #D4A93A">
<div style="color:#F2C94C;font-weight:800;font-size:20px">BR Online Academy</div>
<div style="color:#C9D3E6;font-size:12px;letter-spacing:.08em">PLATFORM PEMBELAJARAN ONLINE</div></td></tr>
<tr><td style="padding:24px">
<p style="font-size:17px;margin:0 0 12px">Assalamualaikum &amp; salam sejahtera <b>${esc(nama)}</b>,</p>
<p style="line-height:1.6;margin:0 0 12px">Terima kasih! Pembayaran anda untuk <b>${produk}</b> telah berjaya. ✅</p>
<p style="line-height:1.6;margin:0 0 8px">Semua video, nota, senarai pembekal dan eBook ada dalam halaman akses anda:</p>
<table role="presentation" width="100%">${butang(link, '📚 Buka Halaman Akses Kursus', '#D9480F')}${sijil ? butang(SIJIL_API + encodeURIComponent(pid), '🎓 Muat Turun Sijil (PDF)', '#0B1B3F') : ''}</table>
<p style="background:#FFF6D6;border:2px solid #F2C94C;border-radius:10px;padding:12px 14px;line-height:1.5;font-weight:700;margin:16px 0">📌 Simpan emel ini. Link di atas ialah akses kursus anda dan boleh dibuka bila-bila masa.</p>
<p style="font-size:13px;color:#5B6578;line-height:1.5;margin:0">Jika butang tidak berfungsi, salin link ini ke pelayar anda:<br><a href="${link}" style="color:#1D5FA8;word-break:break-all">${link}</a></p>
<p style="line-height:1.6;margin:16px 0 0">Ada pertanyaan? <a href="${WA}" style="color:#1F9D55;font-weight:700">WhatsApp kami di 010-311 5982</a>.</p>
<p style="line-height:1.6;margin:16px 0 0">Selamat belajar!<br><b>BR Online Academy</b></p>
</td></tr></table></body></html>`;

  const text = [
    `Assalamualaikum & salam sejahtera ${nama},`,
    '',
    `Terima kasih! Pembayaran anda untuk ${produk} telah berjaya.`,
    '',
    'Halaman akses kursus anda:',
    link,
    ...(sijil ? ['', 'Muat turun sijil (PDF):', SIJIL_API + pid] : []),
    '',
    'Simpan emel ini. Link di atas ialah akses kursus anda.',
    'Ada pertanyaan? WhatsApp 010-311 5982.',
    '',
    'Selamat belajar!',
    'BR Online Academy',
  ].join('\n');

  return { subject, html, text };
}

// Hantar sekali sahaja bagi setiap purchase (Idempotency-Key: CHIP boleh hantar callback berulang).
export async function hantarEmelAkses(env, { email, nama, akses, pid, sijil, naikTaraf }) {
  if (!env.RESEND_API_KEY) {
    console.log('email_not_configured');
    return false;
  }
  const m = binaEmel({ nama, akses, pid, sijil, naikTaraf });
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'akses-' + pid,
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM || 'BR Online Academy <kursus@akademicoe.info>',
        to: [email],
        ...(env.EMAIL_REPLY_TO ? { reply_to: env.EMAIL_REPLY_TO } : {}),
        subject: m.subject,
        html: m.html,
        text: m.text,
      }),
    });
    if (!r.ok) {
      console.log('email_failed', r.status, (await r.text()).slice(0, 300));
      return false;
    }
    console.log('email_sent', pid);
    return true;
  } catch (e) {
    console.log('email_error', String(e));
    return false;
  }
}
