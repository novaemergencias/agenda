// TCR Agenda — service worker mínimo (permite instalar como app; não guarda nada em cache)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
