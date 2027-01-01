import test from 'node:test';
import assert from 'node:assert/strict';
import {liveCheckoutInput,secureCheckoutUrl} from '../data/stripe-live-checkout.mjs';
import {liveStripeConfig} from '../booking-api/stripe-live-config.mjs';
import {liveRoutes} from '../booking-api/stripe-live-routes.mjs';
import {createServer} from '../booking-api/server.mjs';
const input={stay:{slug:'nickel-plate-beach-house'},trip:{arrival:'2027-01-01',departure:'2027-01-02',guests:2,bringingPets:false,estimate:{securityAuthorizationCents:25000}},guestDetails:{name:'Fixture'},version:'version',tax:{taxCents:700},attemptKey:'fixture',securityConsent:{accepted:true,version:'v1'}};
test('button passes reviewed tax, agreement and consent to server and enforces secure destination',()=>{
 const value=liveCheckoutInput(input);
 assert.equal(value.expectedTaxCents,700);assert.equal(value.agreement.accepted,true);assert.equal(value.securityConsent.accepted,true);
 assert.throws(()=>liveCheckoutInput({...input,securityConsent:{accepted:false}}),/authorization/);
 assert.throws(()=>liveCheckoutInput({...input,tax:null}),/tax/);
 assert.equal(secureCheckoutUrl('https://checkout.stripe.com/c/pay/fixture'),'https://checkout.stripe.com/c/pay/fixture');
 for(const url of ['http://checkout.stripe.com/','https://checkout.stripe.com.evil.invalid/','https://user@checkout.stripe.com/'])assert.throws(()=>secureCheckoutUrl(url));
});
test('pilot is off unless all explicit approvals and secrets are supplied; public flag still forbidden',()=>{
 const base={STRIPE_LIVE_SECRET_KEY:['rk','live','Fixture'].join('_'),STRIPE_LIVE_ACCOUNT_ID:'acct_Fixture',STRIPE_LIVE_WEBHOOK_SECRET:'whsec_Fixture'};
 assert.equal(liveStripeConfig(base).privateCheckoutEnabled,false);
 assert.throws(()=>liveStripeConfig({...base,STRIPE_LIVE_PRIVATE_CHECKOUT_ENABLED:'true'}),/Private checkout/);
 const enabled={...base,STRIPE_LIVE_PRIVATE_CHECKOUT_ENABLED:'true',STRIPE_LIVE_SECURITY_ENABLED:'true',STRIPE_LIVE_PRIVATE_RELEASE_APPROVED:'true',STRIPE_LIVE_SECURITY_RELEASE_APPROVED:'true',STRIPE_LIVE_SCHEDULER_VERIFIED:'true',DEFSTAR_LODGING_TAX_POLICY_VERIFIED:'true',STRIPE_LIVE_PAYMENT_CONFIGURATION_VERIFIED:'true',STRIPE_LIVE_PAYMENT_CONFIGURATION:'pmc_Fixture',STRIPE_LIVE_OPERATOR_TOKEN:'x'.repeat(32),CHECKOUT_DIGEST_SECRET:'y'.repeat(32)};
 assert.equal(liveStripeConfig(enabled).privateCheckoutEnabled,true);
 assert.throws(()=>liveStripeConfig({...enabled,STRIPE_LIVE_CHECKOUT_ENABLED:'true'}),/blocked/);
});
test('only authenticated private operator can invoke checkout; readiness exposes no secret',async()=>{
 let starts=0;const token='x'.repeat(32);
 const routes=liveRoutes({checkout:{start:async()=>{starts++;return {mode:'live',amountCents:123};}},security:{},webhookSecret:'whsec_Fixture',startsEnabled:true,operatorToken:token});
 const server=createServer({getLiveRoutes:()=>routes});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const api='http://127.0.0.1:'+server.address().port+'/v1/stripe-live/';
  assert.deepEqual(await (await fetch(api+'availability')).json(),{mode:'private'});
  const post=authorization=>fetch(api+'start',{method:'POST',headers:{Authorization:authorization},body:'{}'});
  assert.equal((await post('Bearer wrong')).status,401);assert.equal(starts,0);
  assert.equal((await post('Bearer '+token)).status,200);assert.equal(starts,1);
 }finally{await new Promise(r=>server.close(r));}
});
test('public activation is gated independently of owner and operator modes',()=>{
 const base={STRIPE_LIVE_SECRET_KEY:['rk','live','Fixture'].join('_'),STRIPE_LIVE_ACCOUNT_ID:'acct_Fixture',STRIPE_LIVE_WEBHOOK_SECRET:'whsec_Fixture',
  STRIPE_LIVE_CHECKOUT_ENABLED:'true',STRIPE_LIVE_SECURITY_ENABLED:'true',STRIPE_LIVE_PUBLIC_RELEASE_APPROVED:'true',STRIPE_LIVE_SECURITY_RELEASE_APPROVED:'true',
  STRIPE_LIVE_SCHEDULER_VERIFIED:'true',DEFSTAR_LODGING_TAX_POLICY_VERIFIED:'true',STRIPE_LIVE_PAYMENT_CONFIGURATION_VERIFIED:'true',STRIPE_LIVE_PAYMENT_CONFIGURATION:'pmc_Fixture',CHECKOUT_DIGEST_SECRET:'y'.repeat(32),DEFSTAR_CONFIRMATION_EMAIL_ENABLED:'true',DEFSTAR_SCHEDULED_EMAIL_ENABLED:'true'};
 assert.equal(liveStripeConfig(base).publicCheckoutEnabled,true);
 assert.throws(()=>liveStripeConfig({...base,DEFSTAR_CONFIRMATION_EMAIL_ENABLED:'false'}),/blocked/);
 assert.throws(()=>liveStripeConfig({...base,STRIPE_LIVE_SCHEDULER_VERIFIED:'false'}),/scheduling/);
 assert.throws(()=>liveStripeConfig({...base,STRIPE_LIVE_PRIVATE_CHECKOUT_ENABLED:'true'}));
});
test('public checkout does not ask for a discount or owner code, but requires email verification before holding inventory',async()=>{
 let starts=0,issued=0;
 const routes=liveRoutes({checkout:{start:async()=>{starts++;return {mode:'live',amountCents:123};}},security:{},webhookSecret:'whsec_Fixture',startsEnabled:true,
 guestVerification:{issue:async()=>{issued++;return{mode:'live',verificationSent:true}},authorize:async(input)=>{if(input.verificationCode!=='12345678')throw new Error('invalid');}}});
 const server=createServer({getLiveRoutes:()=>routes});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const api='http://127.0.0.1:'+server.address().port+'/v1/stripe-live/';
  const post=(action,input)=>fetch(api+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  assert.deepEqual(await (await fetch(api+'availability')).json(),{mode:'public'});
  assert.equal((await post('start',{})).status,503);assert.equal(starts,0);
  assert.equal((await post('verify-email',{})).status,200);assert.equal(issued,1);assert.equal(starts,0);
  assert.equal((await post('start',{verificationCode:'12345678'})).status,200);assert.equal(starts,1);
 }finally{await new Promise(r=>server.close(r));}
});
