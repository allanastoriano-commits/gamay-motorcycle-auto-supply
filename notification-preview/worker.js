self.addEventListener('install',e=>{self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(self.clients.claim())});
self.addEventListener('push',e=>{e.waitUntil(self.registration.showNotification('Gamay Sales & Services — TEST',{body:'New sample inquiry. Tap to open the test inbox.',icon:new URL('../icon-192.png',self.registration.scope).href,tag:'mas-notification-test',renotify:true,data:{type:'mas-test'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.openWindow(new URL('./index.html',self.registration.scope).href))});