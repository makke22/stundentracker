'use strict';

const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
document.getElementById('mode').textContent = standalone ? 'als App installiert' : 'im Browser';

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(async () => {
    const reg = await navigator.serviceWorker.ready;
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.version) document.getElementById('version').textContent = e.data.version;
    });
    reg.active && reg.active.postMessage('version');
  });
}
