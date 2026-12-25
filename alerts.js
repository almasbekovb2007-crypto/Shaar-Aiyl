import {id,local,time,ensure} from './core.js'
export const recipients=['pending','ok','offer','waiting']
export const channels={email:b=>!!b.email,push:b=>!!b.push,telegram:b=>!!b.chat}
export function enqueue(b,t,event,ru,ky){
 const stop=t.stops[b.stop]
 const body=[t.from+' → '+t.to,local(time(t.start)+stop.offset*60000).replace('T',' '),stop.name,b.lang==='ky'?ky:ru].join('\n')
 const jobs={}
 for(const [key,available] of Object.entries(channels))if(available(b))jobs[key]={state:'queued',tries:0}
 b.alert={event,body,at:Date.now(),jobs}
 if(b.source==='phone')b.called=false
}
export function emailSender(mail,from){
 if(!mail)return null
 return (b)=>mail.sendMail({from,to:b.email,subject:'Шаар&Айыл · '+b.alert.body.split('\n')[0],text:b.alert.body})
}
export function customer(d,s,p){
 const b=d.bookings.find(b=>b.id===p.booking)
 ensure(b&&!s.user&&(s.tickets.includes(b.id)||(s.email&&s.email===b.email))&&recipients.includes(b.status))
 return b
}
export function claim(d,senders,now){
 const batch=[]
 for(const b of d.bookings){
 if(!b.alert)continue
 for(const [channel,job] of Object.entries(b.alert.jobs)){
 if(!senders[channel]||job.next>now||!['queued','sending'].includes(job.state))continue
 if(now-b.alert.at>86400000||job.tries>=5){job.state='failed';continue}
 job.state='sending';job.lease=id();job.next=now+120000;job.tries++
 batch.push({b:structuredClone(b),channel,lease:job.lease})
 if(batch.length===8)return batch
 }
 }
 return batch
}
export async function dispatch(tx,senders){
 const batch=await tx(d=>claim(d,senders,Date.now()))
 await Promise.all(batch.map(async({b,channel,lease})=>{
 let state='sent',expired=false
 try{await senders[channel](b)}
 catch(err){expired=channel==='push'&&[404,410].includes(err.statusCode);state=expired||b.alert.jobs[channel].tries>=5?'failed':'queued'}
 await tx(d=>{
 const row=d.bookings.find(x=>x.id===b.id)
 const job=row?.alert?.jobs[channel]
 if(job?.lease!==lease)return
 job.state=state;job.next=Date.now()+30000*job.tries
 if(expired&&row.push?.endpoint===b.push?.endpoint)delete row.push
 })
 }))
}
export function runWorker(tx,senders){
 let busy=false
 setInterval(async()=>{
 if(busy)return
 busy=true
 try{await dispatch(tx,senders)}catch{console.error('Trip notification worker failed')}finally{busy=false}
 },4000).unref()
}
