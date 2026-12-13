/* ===== Meta Pixel: Kursus Sabun Online =====
   KONFIGURASI: Pixel ID (Dataset ID) dari Meta Events Manager. Bukan rahsia.
   Kosongkan nilai ini untuk mematikan Pixel sepenuhnya. */
window.META_PIXEL_ID = '5132946876948108';

/* KONFIGURASI: alamat server checkout (Cloudflare Pages Function).
   Kosongkan untuk guna payment link CHIP terus (jualan tidak direkod sebagai Purchase). */
window.SABUN_CHECKOUT_API = 'https://akademicoe.pages.dev/api/checkout';
// Di preview Cloudflare (*.akademicoe.pages.dev), guna server preview yang sama
// supaya boleh diuji sebelum merge.
if (/\.akademicoe\.pages\.dev$/.test(location.hostname)) {
  window.SABUN_CHECKOUT_API = location.origin + '/api/checkout';
}

/* Purchase TIDAK dihantar dari browser. Purchase hanya dihantar oleh server
   (/api/chip-callback) selepas CHIP mengesahkan bayaran dengan tandatangan. */
(function () {
  var id = String(window.META_PIXEL_ID || '').trim();
  var ok = /^\d{6,20}$/.test(id);

  if (ok && !window.__sabunPixelInit) {
    window.__sabunPixelInit = true;
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
    document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', id);
    fbq('track', 'PageView');
  }

  function track(name, data) { if (typeof window.fbq === 'function') { try { fbq('track', name, data); } catch (e) {} } }

  // Buang tanda lama dari versi sebelum ini (jika ada dalam browser pelawat).
  try { localStorage.removeItem('sabun_checkout'); } catch (e) {}

  window.sabunPixel = {
    enabled: ok,
    viewContent: function () {
      track('ViewContent', { content_name: 'Kursus Pemprosesan Sabun Komersial Online', content_ids: ['sabun-online-rm99'], content_type: 'product', value: 99, currency: 'MYR' });
    },
    // Dipanggil sebelum pengguna dihantar ke page bayaran CHIP.
    initiateCheckout: function (pkg, value, name) {
      track('InitiateCheckout', { content_ids: [pkg], content_name: name, content_type: 'product', num_items: 1, value: value, currency: 'MYR' });
    }
  };
})();
