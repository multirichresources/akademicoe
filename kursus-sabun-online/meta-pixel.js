/* ===== Meta Pixel: Kursus Sabun Online =====
   KONFIGURASI: Pixel ID (Dataset ID) dari Meta Events Manager. Bukan rahsia.
   Kosongkan nilai ini untuk mematikan Pixel sepenuhnya. */
window.META_PIXEL_ID = '5132946876948108';

/* KONFIGURASI: alamat server checkout (Cloudflare Pages Function).
   Kosongkan untuk guna payment link CHIP terus (tanpa Purchase dari server). */
window.SABUN_CHECKOUT_API = 'https://akademicoe.pages.dev/api/checkout';

(function () {
  var id = String(window.META_PIXEL_ID || '').trim();
  var ok = /^\d{6,20}$/.test(id);
  var KEY = 'sabun_checkout';      // tanda pengguna klik bayar dari page jualan
  var DONE = 'sabun_purchase_';    // tanda Purchase sudah dihantar (elak berganda)
  var MAX_AGE = 3 * 60 * 60 * 1000; // tanda checkout sah 3 jam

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

  function store(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function track(name, data, opts) { if (typeof window.fbq === 'function') { try { fbq('track', name, data, opts || {}); } catch (e) {} } }

  window.sabunPixel = {
    enabled: ok,
    // Dipanggil di page jualan: buang tanda checkout lama (cth. selepas bayaran gagal).
    clearCheckout: function () { store(KEY, null); },
    viewContent: function () {
      track('ViewContent', { content_name: 'Kursus Pemprosesan Sabun Komersial Online', content_ids: ['sabun-online-rm99'], content_type: 'product', value: 99, currency: 'MYR' });
    },
    // Dipanggil sebelum pengguna dihantar ke CHIP.
    // fallback=true: guna payment link (tiada Purchase dari server), jadi page akses
    // akan hantar Purchase dari browser. fallback=false: server yang hantar Purchase.
    startCheckout: function (pkg, value, name, fallback) {
      if (fallback) {
        var eid = 'sab-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
        store(KEY, JSON.stringify({ pkg: pkg, eid: eid, ts: Date.now() }));
      } else {
        store(KEY, null);
      }
      track('InitiateCheckout', { content_ids: [pkg], content_name: name, content_type: 'product', num_items: 1, value: value, currency: 'MYR' });
    },
    // Dipanggil di page akses (success redirect CHIP). Hanya untuk laluan sandaran
    // (payment link): hantar Purchase jika browser ini baru klik bayar, sekali sahaja.
    purchase: function (pkg, value, name) {
      if (typeof window.fbq !== 'function') return false;
      var raw = read(KEY), c = null;
      try { c = raw ? JSON.parse(raw) : null; } catch (e) {}
      if (!c || !c.eid || !c.ts || Date.now() - c.ts > MAX_AGE) return false;
      if (read(DONE + c.eid)) return false;
      track('Purchase', { content_ids: [pkg], content_name: name, content_type: 'product', num_items: 1, value: value, currency: 'MYR' }, { eventID: c.eid });
      store(DONE + c.eid, '1');
      store(KEY, null);
      return true;
    }
  };
})();
