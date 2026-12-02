if (window.top !== window.self) { try { window.top.location = window.self.location.href; } catch (e) { document.body.innerHTML = ''; } }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
