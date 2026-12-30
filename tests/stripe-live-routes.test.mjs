import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {liveRoutes} from '../booking-api/stripe-live-routes.mjs';
import {createServer} from '../booking-api/server.mjs';
import {stripeClient} from '../booking-api/stripe.mjs';
import {liveStripeConfig} from '../booking-api/stripe-live-config.mjs';
const secret='whsec_Fixture',key=['rk','live','Fixture'].join('_');
const signature=raw=>{const t=Math.floor(Date.now()/1000);return 't='+t+',v1='+createHmac('sha256',secret).update(t+'.').update(raw).digest('hex');};
test('live webhook verifies live signature, rejects test events and never starts a public checkout',async()=>{
  let events=0,starts=0;
  const routes=liveRoutes({webhookSecret:secret,checkout:{webhook:async()=>events++,start:async()=>starts++},security:{webhook:async()=>events++}});
  const server=createServer({getLiveRoutes:()=>routes});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const req=(action,raw,sig)=>fetch('http://127.0.0.1:'+server.address().port+'/v1/stripe-live/'+action,{method:'POST',headers:{'stripe-signature':sig||''},body:raw});
  try{
    const live=JSON.stringify({type:'checkout.session.completed',livemode:true});
    const sandbox=JSON.stringify({type:'checkout.session.completed',livemode:false});
    assert.equal((await req('webhook',live)).status,400);
    assert.equal((await req('webhook',sandbox,signature(sandbox))).status,400);
    assert.equal((await req('webhook',live,signature(live))).status,200);assert.equal(events,2);
    assert.equal((await req('start','{}')).status,503);assert.equal(starts,0);
  }finally{await new Promise(r=>server.close(r));}
});
test('live mutation is explicitly gated and cannot expose a capture operation',async()=>{
 assert.throws(()=>liveStripeConfig({STRIPE_LIVE_SECRET_KEY:key,STRIPE_LIVE_ACCOUNT_ID:'acct_Fixture',STRIPE_LIVE_SECURITY_ENABLED:'true'}),/scheduler|scheduling|approval/i);
 const calls=[];
 const stripe=stripeClient(key,{mode:'live',accountContext:'acct_Fixture',allowLiveMutations:true,fetcher:async(url,req)=>{calls.push({url,req});return Response.json({livemode:true,id:'pi_Fixture'});}});
 await stripe.createIntent({amount:'25000',capture_method:'manual'},'fixture');await stripe.cancelIntent('pi_Fixture','cancel');
 assert.ok(calls.every(call=>call.req.headers['Stripe-Context']==='acct_Fixture'));
 assert.equal(calls[0].req.body.get('capture_method'),'manual');assert.match(calls[1].url,/\/cancel$/);
 assert.equal(stripe.captureIntent,undefined);
});

test('guest result uses only a high-entropy attempt key even when new checkout is disabled',async()=>{
 const key='a'.repeat(64);let count=0,starts=0;
 const routes=liveRoutes({webhookSecret:secret,checkout:{guestResult:async(value,options)=>{count++;assert.equal(value,key);return {mode:'live',confirmed:true,cancelRequested:options.cancel};},start:async()=>starts++},security:{}});
 const server=createServer({getLiveRoutes:()=>routes});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const api='http://127.0.0.1:'+server.address().port+'/v1/stripe-live/';
 const request=(action,attemptKey)=>fetch(api+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({attemptKey})});
 try{
  assert.equal((await request('guest-result','DS-BOOKING-REFERENCE')).status,404);assert.equal(count,0);
  assert.equal((await request('guest-result',key)).status,200);assert.equal(count,1);
  const cancel=await request('guest-cancel',key);assert.equal((await cancel.json()).cancelRequested,true);
  assert.equal((await request('start',key)).status,503);assert.equal(starts,0);
 }finally{await new Promise(r=>server.close(r));}
});
