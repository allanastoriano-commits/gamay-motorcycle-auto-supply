const CACHE='gamay-sales-notify-test-v1';
const SHELL=['./','./index.html','./inquiry-notifications.js','./manifest.json','./gamay-sales-services-logo.webp','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))));self.clients.claim();});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(fetch(e.request).then(r=>{let c=r.clone();caches.open(CACHE).then(x=>x.put(e.request,c)).catch(()=>{});return r;}).catch(()=>caches.match(e.request).then(r=>r||caches.match('./index.html'))));});

self.addEventListener('push',e=>{e.waitUntil(self.registration.showNotification('Gamay Sales & Services',{body:'New customer inquiry. Tap to open the private admin inbox.',icon:'./icon-192.png',tag:'mas-inquiry',renotify:true,data:{type:'mas-inquiry'}}));});
self.addEventListener('notificationclick',e=>{if(e.notification.data?.type!=='mas-inquiry')return;e.notification.close();e.waitUntil(clients.openWindow(new URL('./index.html?inquiry-alert=1',self.registration.scope).href));});
