/* Maison Éclat admin: shows order notifications even when the app is closed.
   This file only handles notifications. It never caches or changes any page. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));

self.addEventListener('push',e=>{
  let d={};
  try{d=e.data?e.data.json():{}}catch(x){d={body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(d.title||'Maison Éclat',{
    body:d.body||'',
    icon:'/assets/icon-192.png',
    badge:'/assets/icon-192.png',
    tag:d.tag||'eclat',
    data:{url:d.url||'/admin.html#orders'}
  }));
});

self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=(e.notification.data&&e.notification.data.url)||'/admin.html#orders';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const c of list){
      if(c.url.includes('/admin.html')&&'focus' in c){
        if('navigate' in c)c.navigate(url).catch(()=>{});
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});
