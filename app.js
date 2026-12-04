if (window.top !== window.self) { try { window.top.location = window.self.location.href; } catch (e) { document.body.innerHTML = ''; } }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});

/* Leitor de códigos QR. O Google não deixa usar a câmara dentro das suas molduras, por isso é esta página
   (a app instalada) que abre a câmara quando a plataforma pede. Durante uma ronda a câmara fica aberta:
   cada código lido segue pelo canal que a plataforma abriu, a plataforma regista o ponto e responde com o
   resultado e o ponto seguinte. Só aceita códigos da própria plataforma. */
(function () {
  var fr = document.getElementById('app'), EXEC = fr.getAttribute('src').split('?')[0], ORIG = new URL(EXEC).origin, ID = (EXEC.match(/\/s\/([^\/]+)\/exec$/) || [])[1] || '';
  var box = document.getElementById('ler'), area = box.querySelector('.box'), vid = document.getElementById('ler_v'), st = document.getElementById('ler_s'),
      res = document.getElementById('ler_r'), prog = document.getElementById('ler_p'), inp = document.getElementById('ler_f');
  var stream = null, timer = 0, det = null, maxDim = 0, port = null, busy = false, ultimo = '', ultimoT = 0, fechoT = 0, audio = null;
  var JSQR = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', JSQR_SRI = 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx';
  function ok(o) { return o === ORIG || /^https:\/\/script\.google\.com$/.test(o) || /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(o); }
  function msg(t) { st.textContent = t; }
  function progresso(d) { prog.textContent = d && d.total ? d.feitos + ' de ' + d.total + (d.prox ? ' · próximo: ' + d.prox : ' · ronda completa') : ''; }
  function sinal(bom) {
    area.className = 'box ' + (bom ? 'ok' : 'dn'); setTimeout(function () { area.className = 'box'; }, 900);
    try { if (navigator.vibrate) navigator.vibrate(bom ? 120 : [80, 60, 80]); } catch (e) {}
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume();
      var o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = bom ? 1320 : 330; g.gain.value = 0.15;
      o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + (bom ? 0.12 : 0.3));
    } catch (e) {}
  }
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
  function close() {
    clearTimeout(fechoT); stop(); box.hidden = true; busy = false;
    if (port) { try { port.postMessage({ fechou: true }); port.close(); } catch (e) {} port = null; }
  }
  function valido(txt) {
    var u; try { u = new URL(String(txt).trim()); } catch (e) { return null; }
    if (!(ID ? (u.hostname === 'script.google.com' && u.pathname.indexOf('/s/' + ID + '/exec') >= 0) : u.origin + u.pathname === EXEC) || !u.searchParams.get('l')) return null;
    return u;
  }
  function mostra(d) {
    res.hidden = false; res.className = d.ok ? '' : 'dn'; res.textContent = d.ok ? '✓ ' + (d.ja ? 'Já estava verificado: ' : '') + d.ponto : '✗ ' + (d.erro || 'Código não registado');
    if (d.ok) progresso(d); sinal(!!d.ok);
    if (d.fim) { msg('Ronda completa. A fechar a câmara…'); fechoT = setTimeout(close, 2200); } else msg('Aponte para o código seguinte.');
  }
  /* devolve true se o leitor deve parar de procurar */
  function found(txt) {
    var u = valido(txt); if (!u) { if (txt !== ultimo) { ultimo = txt; ultimoT = Date.now(); mostra({ erro: 'Este código não é da plataforma Colinas 21.' }); } return false; }
    var t = Date.now(); if (txt === ultimo && t - ultimoT < 4000) return false; ultimo = txt; ultimoT = t;
    if (port) {
      busy = true; msg('A registar…');
      var p = port, espera = setTimeout(function () { p.onmessage = null; busy = false; mostra({ erro: 'A plataforma não respondeu. Leia o código de novo.' }); ultimo = ''; }, 20000);
      p.onmessage = function (e) { clearTimeout(espera); p.onmessage = null; busy = false; mostra(e.data || {}); };
      p.postMessage({ qr: u.href });
      return false;
    }
    /* sem canal (versão antiga da plataforma): abre o endereço do código dentro da app */
    close(); document.getElementById('load').hidden = false;
    fr.src = EXEC + '?l=' + encodeURIComponent(u.searchParams.get('l')) + (u.searchParams.get('k') ? '&k=' + encodeURIComponent(u.searchParams.get('k')) : '');
    return true;
  }
  function open(d) {
    clearTimeout(fechoT); box.hidden = false; res.hidden = true; busy = false; ultimo = ''; progresso(d); msg('A abrir a câmara…');
    if (stream) { msg('Aponte para o código.'); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg('Este telemóvel não deixa usar a câmara aqui. Use a fotografia.'); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }).then(function (s) {
      if (box.hidden) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s; vid.srcObject = s; return vid.play().then(function () { msg('Aponte para o código. A leitura é automática.'); return getDet(); }).then(function (dt) {
        (function tick() {
          if (!stream) return;
          if (busy) { timer = setTimeout(tick, 200); return; }
          dt(vid).then(function (v) { if (v && found(v)) return; timer = setTimeout(tick, 200); }, function () { timer = setTimeout(tick, 250); });
        })();
      });
    }).catch(function (e) {
      msg(e && e.name === 'NotAllowedError' ? 'Sem autorização para usar a câmara. Autorize a câmara para esta app ou use a fotografia.' : 'Não foi possível abrir a câmara. Use a fotografia.');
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
          maxDim = sizes[i++]; d(img).then(function (v) { if (v) { maxDim = 0; URL.revokeObjectURL(url); ultimo = ''; found(v); } else next(); }, next);
        })();
      }, function () { msg('Leitor indisponível sem internet.'); });
    };
    img.onerror = function () { msg('Não foi possível abrir a fotografia.'); };
    img.src = url;
  });
  document.getElementById('ler_x').addEventListener('click', close);
  fr.addEventListener('load', function () { document.getElementById('load').hidden = true; });
  document.addEventListener('visibilitychange', function () { if (document.hidden && !box.hidden) close(); });
  window.addEventListener('message', function (e) {
    if (!ok(e.origin) || !e.data || e.data.c21 !== 'ler') return;
    if (e.ports && e.ports[0]) { if (port && port !== e.ports[0]) { try { port.close(); } catch (x) {} } port = e.ports[0]; port.start && port.start(); }
    open(e.data);
  });
})();
