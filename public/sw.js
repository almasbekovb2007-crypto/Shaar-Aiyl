self.addEventListener('push',event=>{
 const {body,trip}=event.data.json()
 event.waitUntil(self.registration.showNotification('Шаар&Айыл',{body,tag:trip,icon:'/logo.svg',data:trip}))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 event.waitUntil(clients.openWindow('/?trip='+encodeURIComponent(event.notification.data)))
})
