if (window.top !== window.self) { try { window.top.location = window.self.location.href; } catch (e) { document.body.innerHTML = ''; } }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});

/* Leitor de códigos QR. O Google não deixa usar a câmara dentro das suas molduras, por isso é esta página
   (a app instalada) que abre a câmara quando a plataforma pede. Só aceita códigos da própria plataforma:
   depois de ler, abre o endereço do código dentro da app, que regista o ponto da ronda ou o local. */
(function () {
  var fr = document.getElementById('app'), EXEC = fr.getAttribute('src').split('?')[0], ORIG = new URL(EXEC).origin, ID = (EXEC.match(/\/s\/([^\/]+)\/exec$/) || [])[1] || '';
  var box = document.getElementById('ler'), vid = document.getElementById('ler_v'), st = document.getElementById('ler_s'), inp = document.getElementById('ler_f');
  var stream = null, timer = 0, det = null, maxDim = 0;
  var JSQR = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', JSQR_SRI = 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx';
  function ok(o) { return o === ORIG || /^https:\/\/script\.google\.com$/.test(o) || /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(o); }
  function msg(t) { st.textContent = t; }
  function loadJsQR() {
    return window.jsQR ? Promise.resolve() : new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = JSQR; s.integrity = JSQR_SRI; s.crossOrigin = 'anonymous'; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  function getDet() {
    if (det) return Promise.resolve(det);
    var tryNative = Promise.resolve(null);
    if ('BarcodeDetector' in window) tryNative = BarcodeDetector.getSupportedFormats().then(function (f) {
      if (f.indexOf('qr_code') < 0) return null; var d = new BarcodeDetector({ formats: ['qr_code'] });
      return function (src) { return d.detect(src).then(function (r) { return r[0] ? r[0].rawValue : ''; }); };
    }).catch(function () { return null; });
    return tryNative.then(function (n) {
      if (n) return (det = n);
      return loadJsQR().then(function () {
        var cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
        det = function (src) {
          var w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height; if (!w || !h) return Promise.resolve('');
          var k = Math.min(1, (src.videoWidth ? 1000 : (maxDim || 1600)) / Math.max(w, h)); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
          cx.drawImage(src, 0, 0, cv.width, cv.height); var im = cx.getImageData(0, 0, cv.width, cv.height);
          var r = window.jsQR(im.data, cv.width, cv.height, { inversionAttempts: src.videoWidth ? 'dontInvert' : 'attemptBoth' }); return Promise.resolve(r ? r.data : '');
        };
        return det;
      });
    });
  }
  function stop() { clearTimeout(timer); timer = 0; if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; } vid.srcObject = null; }
  function close() { stop(); box.hidden = true; }
  function found(txt) {
    var u; try { u = new URL(String(txt).trim()); } catch (e) { msg('Este código não é da plataforma Colinas 21.'); return false; }
    if (!(ID ? (u.hostname === 'script.google.com' && u.pathname.indexOf('/s/' + ID + '/exec') >= 0) : u.origin + u.pathname === EXEC) || !u.searchParams.get('l')) { msg('Este código não é da plataforma Colinas 21.'); return false; }
    close(); document.getElementById('load').hidden = false; fr.src = EXEC + '?l=' + encodeURIComponent(u.searchParams.get('l')) + (u.searchParams.get('k') ? '&k=' + encodeURIComponent(u.searchParams.get('k')) : '');
    return true;
  }
  function open() {
    box.hidden = false; msg('A abrir a câmara…');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg('Este telemóvel não deixa usar a câmara aqui. Use «Tirar fotografia ao código».'); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }).then(function (s) {
      if (box.hidden) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s; vid.srcObject = s; return vid.play().then(function () { msg('Aponte para o código. A leitura é automática.'); return getDet(); }).then(function (d) {
        (function tick() { if (!stream) return; d(vid).then(function (v) { if (v && found(v)) return; timer = setTimeout(tick, 250); }, function () { timer = setTimeout(tick, 250); }); })();
      });
    }).catch(function (e) {
      msg(e && e.name === 'NotAllowedError' ? 'Sem autorização para usar a câmara. Autorize a câmara para esta app (no iPhone: Definições › Safari › Câmara) ou use «Tirar fotografia ao código».' : 'Não foi possível abrir a câmara. Use «Tirar fotografia ao código».');
    });
  }
  inp.addEventListener('change', function () {
    var f = inp.files && inp.files[0]; inp.value = ''; if (!f) return; msg('A ler a fotografia…');
    var img = new Image(), url = URL.createObjectURL(f);
    img.onload = function () {
      getDet().then(function (d) {
        var sizes = [1600, 900, 2400], i = 0;
        (function next() {
          if (i >= sizes.length) { maxDim = 0; URL.revokeObjectURL(url); msg('Não encontrei o código na fotografia. Tire outra mais perto, com o código inteiro e com luz.'); return; }
          maxDim = sizes[i++]; d(img).then(function (v) { if (v) { maxDim = 0; URL.revokeObjectURL(url); if (!found(v)) return; } else next(); }, next);
        })();
      }, function () { msg('Leitor indisponível sem internet.'); });
    };
    img.onerror = function () { msg('Não foi possível abrir a fotografia.'); };
    img.src = url;
  });
  document.getElementById('ler_x').addEventListener('click', close);
  fr.addEventListener('load', function () { document.getElementById('load').hidden = true; });
  window.addEventListener('message', function (e) { if (!ok(e.origin) || !e.data || e.data.c21 !== 'ler') return; open(); });
})();
