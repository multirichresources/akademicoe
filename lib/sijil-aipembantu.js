// Bina PDF Sijil Penyertaan (A4 landskap) daripada template + nama + tarikh.
// Salinan lib/sijil-kirakos.js untuk Jadikan AI Pembantu Peribadi. Template: kursus-ai-pembantu-peribadi/img/sijil-template.jpg (1536 x 1024 px, kedudukan nama & tarikh sama).
import { PDFDocument, StandardFonts, rgb } from './vendor/pdf-lib.esm.min.js';

const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];

// Tarikh dalam waktu Malaysia (UTC+8), cth. "14 Disember 2026".
export function tarikhMY(unixSeconds) {
  const d = new Date((unixSeconds + 8 * 3600) * 1000);
  return d.getUTCDate() + ' ' + BULAN[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}

// Nama untuk sijil: huruf besar, ruang tunggal, hanya aksara yang font PDF boleh papar.
export function namaSijil(raw) {
  return String(raw || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/[^A-Za-z0-9 '.,@\/()\-]/g, ' ')
    .replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 80);
}

const IMG_W = 1536, IMG_H = 1024;
const PAGE_W = 842, PAGE_H = 595;
const S = PAGE_W / IMG_W;                    // skala piksel → point
const OFF_Y = (PAGE_H - IMG_H * S) / 2;      // jalur putih atas & bawah (ikut sijil asal)
const px = (x) => x * S;
const py = (y) => OFF_Y + (IMG_H - y) * S;   // koordinat imej (atas=0) → PDF (bawah=0)

export async function buatSijil(templateBytes, nama, tarikh) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Sijil Penyertaan - ' + nama);
  pdf.setAuthor('MULTIRICH RESOURCES');
  pdf.setProducer('MULTIRICH RESOURCES');
  pdf.setCreator('akademicoe.info');

  const page = pdf.addPage([PAGE_W, PAGE_H]);
  const img = await pdf.embedJpg(templateBytes);
  page.drawImage(img, { x: 0, y: OFF_Y, width: PAGE_W, height: IMG_H * S });

  // Nama: serif tebal, tengah. Nama panjang dikecilkan, dan jika masih panjang dipecah 2 baris.
  const serif = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const ink = rgb(0.06, 0.06, 0.08);
  const maxW = px(820);                       // jauhi pingat di kanan
  const fit = (t, from, min) => {
    let s = from;
    while (s > min && serif.widthOfTextAtSize(t, s) > maxW) s -= 0.5;
    return s;
  };
  const draw = (t, s, yPx) =>
    page.drawText(t, { x: px(726) - serif.widthOfTextAtSize(t, s) / 2, y: py(yPx), size: s, font: serif, color: ink });

  let size = fit(nama, 37, 24);
  if (serif.widthOfTextAtSize(nama, size) <= maxW) {
    draw(nama, size, 442);
  } else {
    // Pecah pada ruang paling hampir tengah.
    const w = nama.split(' ');
    let best = 1, diff = Infinity;
    for (let i = 1; i < w.length; i++) {
      const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length);
      if (d < diff) { diff = d; best = i; }
    }
    const l1 = w.slice(0, best).join(' '), l2 = w.slice(best).join(' ');
    size = Math.min(fit(l1, 28, 14), fit(l2, 28, 14));
    draw(l1, size, 420);
    draw(l2, size, 420 + size / S * 1.15);
  }

  // Tarikh dikeluarkan: dalam kotak krim (x 887–1169, y 876–915 px).
  const sans = await pdf.embedFont(StandardFonts.HelveticaBold);
  let ts = 14.5;
  while (ts > 8 && sans.widthOfTextAtSize(tarikh, ts) > px(262)) ts -= 0.5;
  const wT = sans.widthOfTextAtSize(tarikh, ts);
  page.drawText(tarikh, { x: px(1028) - wT / 2, y: py(904), size: ts, font: sans, color: rgb(0.07, 0.07, 0.09) });

  return pdf.save();
}
