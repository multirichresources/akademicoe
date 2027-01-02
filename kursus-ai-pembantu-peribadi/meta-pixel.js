/* ===== Meta Pixel: Jadikan AI Pembantu Peribadi Untuk Urusan Harian =====
   KONFIGURASI: Pixel ID (Dataset ID) dari Meta Events Manager. Bukan rahsia.
   Kosongkan nilai ini untuk mematikan Pixel sepenuhnya. */
window.META_PIXEL_ID = ''; /* Dataset kursus ini BELUM dicipta. Isi ID di sini (dan lib/aipembantu.js) bila ada. */

/* KONFIGURASI: alamat server checkout (Cloudflare Pages Function).
   Kosongkan untuk guna payment link CHIP terus (jualan tidak direkod sebagai Purchase). */
window.AIPEMBANTU_CHECKOUT_API = 'https://akademicoe.pages.dev/api/aipembantu/checkout';
// Di preview Cloudflare (*.akademicoe.pages.dev), guna server preview yang sama
// supaya boleh diuji sebelum merge.
if (/\.akademicoe\.pages\.dev$/.test(location.hostname)) {
  window.AIPEMBANTU_CHECKOUT_API = location.origin + '/api/aipembantu/checkout';
}

/* Purchase TIDAK dihantar dari browser. Purchase hanya dihantar oleh server
   (/api/chip-callback) selepas CHIP mengesahkan bayaran dengan tandatangan.
   ViewContent dan InitiateCheckout dihantar dari browser DAN server (Conversions API)
   dengan event_id yang sama, supaya Meta gabungkan (dedup) dan dapat lebih data padanan. */
(function () {
  var id = String(window.META_PIXEL_ID || '').trim();
  var ok = /^\d{6,20}$/.test(id);

  function cookie(n) { var m = document.cookie.match('(?:^|; )' + n + '=([^;]*)'); return m ? decodeURIComponent(m[1]) : ''; }

  /* Click ID (fbc): simpan fbclid dari link iklan sebaik pelawat masuk, supaya
     tidak hilang bila pelawat beli kemudian (link tanpa fbclid). Sah 90 hari. */
  var FBC_TTL = 90 * 864e5;
  (function simpanFbc() {
    try {
      var clid = new URLSearchParams(location.search).get('fbclid');
      if (!clid || !/^[\w\-.]{10,500}$/.test(clid)) return;
      var lama = cookie('_fbc');
      if (lama && lama.split('.').slice(3).join('.') === clid) { localStorage.setItem('aipembantu_fbc', JSON.stringify({ v: lama, t: Date.now() })); return; }
      var v = 'fb.1.' + Date.now() + '.' + clid;
      localStorage.setItem('aipembantu_fbc', JSON.stringify({ v: v, t: Date.now() }));
      document.cookie = '_fbc=' + encodeURIComponent(v) + '; path=/; max-age=7776000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    } catch (e) {}
  })();

  function fbc() {
    var c = cookie('_fbc');
    if (c) return c;
    try {
      var s = JSON.parse(localStorage.getItem('aipembantu_fbc') || 'null');
      if (s && s.v && Date.now() - s.t < FBC_TTL) return s.v;
    } catch (e) {}
    return '';
  }

  function eventId(prefix) {
    return (prefix || 'ev') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  if (ok && !window.__aipembantuPixelInit) {
    window.__aipembantuPixelInit = true;
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
    document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', id);
    fbq('track', 'PageView');
  }

  function track(name, data, eid) { if (typeof window.fbq === 'function') { try { fbq('track', name, data, eid ? { eventID: eid } : undefined); } catch (e) {} } }

  /* Hantar salinan event ke server (Conversions API). text/plain supaya tiada preflight CORS. */
  function keServer(data) {
    var api = window.AIPEMBANTU_CHECKOUT_API;
    if (!ok || !api) return;
    var url = api.replace(/\/api\/aipembantu\/checkout$/, '/api/aipembantu/event');
    var body = JSON.stringify(data);
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' }))) return;
    } catch (e) {}
    try { fetch(url, { method: 'POST', body: body, keepalive: true, mode: 'no-cors', headers: { 'Content-Type': 'text/plain' } }); } catch (e) {}
  }


  window.apPixel = {
    enabled: ok,
    fbc: fbc,
    fbp: function () { return cookie('_fbp'); },
    eventId: eventId,
    viewContent: function () {
      var eid = eventId('vc');
      track('ViewContent', { content_name: 'Jadikan AI Pembantu Peribadi Untuk Urusan Harian', content_ids: ['aipembantu-online-rm99'], content_type: 'product', value: 99, currency: 'MYR' }, eid);
      /* Tunggu sekejap supaya Pixel sempat cipta cookie _fbp, kemudian hantar ke server.
         Jika pelawat keluar lebih awal, hantar terus masa itu. */
      var sent = false;
      function send() {
        if (sent) return; sent = true;
        keServer({ e: 'ViewContent', id: eid, fbp: cookie('_fbp'), fbc: fbc(), url: location.href.split('#')[0] });
      }
      setTimeout(send, 2500);
      window.addEventListener('pagehide', send);
    },
    // Dipanggil sebelum pengguna dihantar ke page bayaran CHIP.
    // eid mesti sama dengan yang dihantar ke /api/aipembantu/checkout (server hantar salinan InitiateCheckout).
    initiateCheckout: function (pkg, value, name, eid) {
      track('InitiateCheckout', { content_ids: [pkg], content_name: name, content_type: 'product', num_items: 1, value: value, currency: 'MYR' }, eid);
    }
  };
})();
