import test from 'node:test'
import assert from 'node:assert/strict'
import {fleet} from './fleet.js'
import {local} from './core.js'
import {dispatch,customer,emailSender} from './alerts.js'
import {pair,receive} from './telegram.js'
function scenario(){
 const driver={role:'driver',state:'approved',id:'driver'}
 const start=local(Date.now()+86400000)
 const trip={id:'trip',from:'A',to:'B',driver:driver.id,stops:[{name:'Station',offset:0}],start,end:local(Date.now()+90000000),close:start,status:'open'}
 const rows=['ok','pending','waiting','offer','rejected','cancelled','ok'].map((status,i)=>({id:String(i),trip:'trip',stop:0,status,email:i+'@example.test'}))
 Object.assign(rows[0],{chat:123,push:{endpoint:'mock'}})
 rows[1].weight=1
 Object.assign(rows[6],{email:'',source:'phone'})
 const d={trips:[trip],bookings:rows}
 return {d,rows,trip,tx:async fn=>fn(d),act:(a,p={})=>fleet(d,a,{trip:'trip',reason:'Snow',...p},driver,{})}
}
test('cancel reaches active bookings and parcels, excludes withdrawn, no duplicate sends',async()=>{
 const {rows,act,tx}=scenario()
 act('abort')
 const mails=[],push=[],tg=[]
 const senders={email:emailSender({sendMail:p=>mails.push(p)},'x@example.test'),push:b=>push.push(b.id),telegram:b=>tg.push(b.id)}
 await Promise.all([dispatch(tx,senders),dispatch(tx,senders)])
 await dispatch(tx,senders)
 assert.equal(mails.length,4)
 assert.ok(mails.every(m=>m.text.includes('Snow')&&m.text.includes('Рейс отменён')))
 assert.deepEqual([push,tg],[['0'],['0']])
 assert.equal(rows[6].called,false)
 assert.ok(!rows[4].alert&&!rows[5].alert)
})
test('retry does not resend accepted channels, expired push is disabled',async()=>{
 const {rows,act,tx}=scenario()
 act('delay')
 const b=rows[0]
 let ok=0
 await dispatch(tx,{email:()=>ok++,telegram:()=>{throw Error()},push:()=>{throw {statusCode:410}}})
 assert.equal(b.alert.jobs.telegram.state,'queued')
 assert.equal(b.push,undefined)
 b.alert.jobs.telegram.next=0
 await dispatch(tx,{email:()=>ok++,telegram:()=>ok++})
 assert.equal(ok,5)
 assert.equal(b.alert.jobs.telegram.state,'sent')
})
test('updated time and stop appear in alerts, cancellation supersedes pending change',()=>{
 const {act,trip,rows}=scenario()
 const start=local(Date.now()+90000000)
 act('reschedule',{start,stop:'0',name:'Platform',lat:42,lng:75})
 assert.equal(trip.start,start)
 assert.match(rows[0].alert.body,/Station → Platform/)
 act('abort')
 assert.match(rows[0].alert.body,/Рейс отменён/)
})
test('only booking owner can link, Telegram token single use and private, stop unlinks',()=>{
 const {d,rows}=scenario()
 assert.throws(()=>customer(d,{tickets:[]},{booking:'0'}))
 const key=pair(customer(d,{tickets:['1']},{booking:'1'}))
 const msg={from:{id:42},chat:{type:'private',id:42},text:'/start '+key}
 receive(d,{...msg,chat:{type:'group',id:42}})
 assert.equal(rows[1].chat,undefined)
 receive(d,msg)
 receive(d,{...msg,from:{id:87},chat:{type:'private',id:87}})
 assert.equal(rows[1].chat,42)
 receive(d,{...msg,text:'/stop'})
 assert.equal(rows[1].chat,undefined)
})
