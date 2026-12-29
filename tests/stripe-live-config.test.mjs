import test from 'node:test';
import assert from 'node:assert/strict';
import {liveStripeConfig,verifyLiveStripeConnection} from '../booking-api/stripe-live-config.mjs';
import {stripeClient} from '../booking-api/stripe.mjs';
const key=['rk','live','SyntheticFixture'].join('_');
const env={STRIPE_LIVE_SECRET_KEY:key,STRIPE_LIVE_ACCOUNT_ID:'acct_Fixture',STRIPE_LIVE_CHECKOUT_ENABLED:'false'};
test('production key preflight is off by default and requires restricted live credentials',async()=>{
 assert.deepEqual(await verifyLiveStripeConnection({}),{configured:false,connected:false,checkoutEnabled:false});
 assert.throws(()=>liveStripeConfig({...env,STRIPE_LIVE_SECRET_KEY:['rk','test','Fixture'].join('_')}));
 assert.throws(()=>liveStripeConfig({...env,STRIPE_LIVE_SECRET_KEY:['sk','live','Fixture'].join('_')}));
 assert.throws(()=>liveStripeConfig({...env,STRIPE_LIVE_CHECKOUT_ENABLED:'true'}));
 assert.throws(()=>stripeClient(key,{mode:'live'}));
});
test('the read-only connection matches the intended account and reports readiness without exposing secrets',async()=>{
 let calls=0;
 const result=await verifyLiveStripeConnection(env,{fetcher:async(url,request)=>{
   calls++;assert.equal(url,'https://api.stripe.com/v1/account');assert.equal(request.method,'GET');assert.equal(request.headers['Stripe-Context'],env.STRIPE_LIVE_ACCOUNT_ID);
   return Response.json({object:'account',id:'acct_Fixture',charges_enabled:true,payouts_enabled:false});
 }});
 assert.deepEqual(result,{configured:true,connected:true,checkoutEnabled:false,directAccountVerified:true,chargesEnabled:true,payoutsEnabled:false,webhookConfigured:false});
 assert.equal(calls,1);assert.ok(!JSON.stringify(result).includes(key));
 await assert.rejects(verifyLiveStripeConnection(env,{fetcher:async()=>Response.json({object:'account',id:'acct_Other'})}),/wrong account/);
});
test('live preflight cannot create, expire, or retrieve a test session',async()=>{
 const stripe=stripeClient(key,{mode:'live',accountContext:'acct_Fixture',readOnly:true,fetcher:async()=>{throw Error('unexpected network call')}});
 await assert.rejects(stripe.create({},'never'),/mutations are disabled/);
 await assert.rejects(stripe.expire('cs_live_Fixture'),/mutations are disabled/);
 assert.throws(()=>stripe.retrieve('cs_test_Fixture'),/Invalid Stripe session mode/);
 assert.throws(()=>stripe.accountV2('acct_Other'),/account context mismatch/);
 assert.throws(()=>stripeClient(key,{mode:'live',readOnly:true}),/account context/);
});

test('Accounts v2 restricted-read fallback verifies the configured target but not direct merchant ownership',async()=>{
 const seen=[];
 const result=await verifyLiveStripeConnection(env,{fetcher:async(url,request)=>{
   seen.push(url);assert.equal(request.method,'GET');assert.equal(request.headers['Stripe-Context'],env.STRIPE_LIVE_ACCOUNT_ID);
   if(url.endsWith('/v1/account'))return new Response(null,{status:403});
   return Response.json({object:'v2.core.account',id:'acct_Fixture',livemode:true,closed:false,configuration:{merchant:{capabilities:{card_payments:{status:'active'},stripe_balance:{payouts:{status:'active'}}}}}});
 }});
 assert.deepEqual(result,{configured:true,connected:true,checkoutEnabled:false,directAccountVerified:false,chargesEnabled:true,payoutsEnabled:true,webhookConfigured:false});
 assert.equal(seen.length,2);assert.match(seen[1],/v2\/core\/accounts\/acct_Fixture/);
});
test('invalid credentials never fall back to v2, nor can a test-mode account pass v2',async()=>{
 let calls=0;
 await assert.rejects(verifyLiveStripeConnection(env,{fetcher:async()=>{calls++;return new Response(null,{status:401});}}),e=>e.stripeStatus===401);assert.equal(calls,1);
 await assert.rejects(verifyLiveStripeConnection(env,{fetcher:async url=>url.endsWith('/v1/account')?new Response(null,{status:403}):Response.json({object:'v2.core.account',id:'acct_Fixture',livemode:false})}),/Unexpected Stripe payment mode/);
});
