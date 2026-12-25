import {sendNotification} from 'web-push'
import {ensure} from './core.js'
const {VAPID_SUBJECT:subject,VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:privateKey}=process.env
export const pushKey=subject&&privateKey&&publicKey
export const pushSender=pushKey?b=>sendNotification(b.push,JSON.stringify({body:b.alert.body,trip:b.trip}),{vapidDetails:{subject,privateKey,publicKey},TTL:3600,timeout:12000}):null
export function subscribe(b,sub){
 if(!sub){delete b.push;if(b.alert)delete b.alert.jobs.push;return}
 const url=new URL(sub.endpoint)
 const trusted=['fcm.googleapis.com','updates.push.services.mozilla.com','push.services.mozilla.com','web.push.apple.com','notify.windows.com']
 ensure(pushKey&&url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&trusted.some(h=>url.hostname===h||url.hostname.endsWith('.'+h)),'Провайдер уведомлений не поддерживается')
 const {auth,p256dh}=sub.keys
 ensure(Buffer.from(auth,'base64url').length===16&&Buffer.from(p256dh,'base64url').length===65)
 b.push={endpoint:url.href,keys:{auth,p256dh}}
}
