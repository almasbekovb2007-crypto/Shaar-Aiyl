function preferences(b){
 if(!['pending','offer','ok','waiting'].includes(b.status))return ''
 const supported=window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window
 const push=b.pushOn?btn(tr('Отключить Push','Push өчүрүү'),'pushOff','outline',b.id,'bell-off'):supported&&D.pushKey?btn(tr('Включить Push','Push күйгүзүү'),'pushOn','soft',b.id,'bell'):tr('Push недоступен. На iPhone добавьте сайт на экран «Домой».','iPhone үчүн сайтты башкы экранга кошуңуз.')
 const telegram=D.bot?btn(b.telegramOn?tr('Отключить Telegram','Telegram өчүрүү'):tr('Подключить Telegram','Telegram кошуу'),'telegram','outline',b.id,'send'):''
 return '<div class="stack note"><b>'+tr('Изменения рейса','Каттам өзгөрүүлөрү')+'</b>' +push+telegram+'</div>'
}
async function setPush(booking,subscription){
 await api('push',{booking,subscription});await load();ticket(booking)
}
actions.telegram=async booking=>{
 const off=D.bookings.find(x=>x.id===booking).telegramOn
 const {key}=await api('telegram',{booking,off})
 if(off){await load();ticket(booking);return}
 location.href='https://t.me/'+D.bot+'?start='+key
}
actions.pushOff=id=>setPush(id,null)
actions.pushOn=async id=>{
 if(await Notification.requestPermission()!=='granted')throw Error(tr('Разрешите уведомления в настройках браузера','Билдирүүлөргө уруксат бериңиз'))
 await navigator.serviceWorker.register('/sw.js')
 const reg=await navigator.serviceWorker.ready
 const subscription=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:D.pushKey})
 await setPush(id,subscription)
}
