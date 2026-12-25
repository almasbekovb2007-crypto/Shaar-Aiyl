import {id,ensure} from './core.js'
const token=process.env.TELEGRAM_BOT_TOKEN, username=process.env.TELEGRAM_BOT_USERNAME
export const bot=token&&username&&/^[a-zA-Z0-9_]+$/.test(username)?username:null
async function request(method,body){
 const response=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)})
 const result=await response.json()
 if(!result.ok)throw Error('Telegram API')
 return result.result
}
export const telegramSender=bot?b=>request('sendMessage',{chat_id:b.chat,text:'Шаар&Айыл\n'+b.alert.body}):null
export function pair(b){
 const key=id();b.pair={key,until:Date.now()+600000};return key
}
export function disconnect(b){
 delete b.chat;delete b.pair;if(b.alert)delete b.alert.jobs.telegram
}
export function receive(d,msg){
 if(!msg||msg.chat.type!=='private'||msg.from?.id!==msg.chat.id)return
 if(msg.text==='/stop'){
 for(const b of d.bookings)if(b.chat===msg.chat.id)disconnect(b)
 return 'Уведомления отключены · Билдирүүлөр өчүрүлдү'
 }
 const key=msg.text?.match(/^\/start ([a-f0-9]{40})$/)?.[1]
 if(!key)return
 const b=d.bookings.find(x=>x.pair?.key===key&&x.pair.until>Date.now())
 if(!b||!['pending','offer','waiting','ok'].includes(b.status))return 'Ссылка устарела · Шилтеме жараксыз'
 b.chat=msg.chat.id;delete b.pair
 return 'Уведомления подключены · Билдирүүлөр кошулду. /stop — отключить все'
}
export function pollBot(tx){
 if(!bot)return
 let offset=0
 async function tick(){
 try{
 const updates=await request('getUpdates',{timeout:25,offset,allowed_updates:['message']})
 for(const update of updates){
 const msg=update.message
 const text=await tx(d=>receive(d,msg))
 offset=update.update_id+1
 if(text)await request('sendMessage',{chat_id:msg.chat.id,text})
 }
 setTimeout(tick,500)
 }catch{console.error('Telegram polling unavailable');setTimeout(tick,15000)}
 }
 tick()
}
