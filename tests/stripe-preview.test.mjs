import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {stripeClient,verifyStripeEvent} from '../booking-api/stripe.mjs';
import {previewRoutes} from '../booking-api/stripe-preview-routes.mjs';
import {createServer} from '../booking-api/server.mjs';
const secret='whsec_fixture-only',stamp=Math.floor(Date.now()/1000),raw=Buffer.from(JSON.stringify({type:'checkout.session.completed',livemode:false,data:{object:{id:'cs_test_Fixture'}}}));
const signature=(payload=raw,t=stamp)=>'t='+t+',v1='+createHmac('sha256',secret).update(t+'.').update(payload).digest('hex');
test('webhook verifies the exact raw body, test mode and timestamp',()=>{
 assert.equal(verifyStripeEvent(raw,signature(),secret).type,'checkout.session.completed');
 assert.throws(()=>verifyStripeEvent(Buffer.concat([raw,Buffer.from(' ')]),signature(),secret));
 assert.throws(()=>verifyStripeEvent(raw,signature(raw,stamp-301),secret));
 assert.throws(()=>verifyStripeEvent(raw,'t='+stamp+',v1=bad',secret));
 const live=Buffer.from(JSON.stringify({type:'checkout.session.completed',livemode:true}));
 assert.throws(()=>verifyStripeEvent(live,signature(live),secret));
});
test('test client rejects live secrets and prevents non-test Stripe sessions',async()=>{
 assert.throws(()=>stripeClient('sk_live_fixture'));
 let seen;
 const stripe=stripeClient('sk_test_fixture',{fetcher:async(url,request)=>{seen={url,request};return new Response(JSON.stringify({livemode:false,id:'cs_test_Fixture'}),{status:200});}});
 await stripe.create({mode:'payment'},'stable-id-key');
 assert.equal(seen.url,'https://api.stripe.com/v1/checkout/sessions');
 assert.equal(seen.request.headers['Stripe-Context'],undefined);
 assert.equal(seen.request.headers['Idempotency-Key'],'stable-id-key');assert.equal(seen.request.body.get('mode'),'payment');
 assert.throws(()=>stripe.retrieve('cs_live_fixture'));
 const unexpected=stripeClient('sk_test_fixture',{fetcher:async()=>new Response(JSON.stringify({livemode:true}),{status:200})});
 await assert.rejects(unexpected.retrieve('cs_test_Fixture'));
});
test('preview rejects unauthorized requests, real guest emails, wrong origins and unsigned webhooks',async()=>{
 const access='12345678901234567890123456789012',origin='https://preview.example.invalid';
 let calls=0,events=0;
 const preview=previewRoutes({origin,accessToken:access,webhookSecret:secret,checkout:{start:async()=>{calls++;return {mode:'test'};},webhook:async()=>{events++;}}});
 const server=createServer({preview});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port+'/v1/stripe-test/';
 const request=(action,body,headers={})=>fetch(base+action,{method:'POST',headers:{'Content-Type':'application/json',...headers},body});
 try{
   assert.equal((await request('start','{}')).status,401);
   const headers={Authorization:'Bearer '+access,Origin:origin};
   assert.equal((await request('start',JSON.stringify({guestDetails:{email:'actual@example.com'}}),headers)).status,400);
   assert.equal((await request('start',JSON.stringify({guestDetails:{email:'test@example.invalid'}}),{...headers,Origin:'https://defstarmanagement.com'})).status,403);
   assert.equal((await request('start',JSON.stringify({guestDetails:{email:'test@example.invalid'}}),headers)).status,200);
   assert.equal(calls,1);
   assert.equal((await request('webhook',raw)).status,400);
   assert.equal((await request('webhook',raw,{'Stripe-Signature':signature()})).status,200);assert.equal(events,1);
 }finally{await new Promise(r=>server.close(r));}
});
