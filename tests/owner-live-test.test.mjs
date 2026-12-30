import test from 'node:test';
import assert from 'node:assert/strict';
import {buildQuote} from '../booking-api/quote.mjs';
import {properties} from '../booking-api/rates.mjs';
import {estimateLodgingTax} from '../data/lodging-tax.mjs';
import {reviewQuote} from '../data/reservation-review.mjs';
import {propertyToday} from '../data/booking-dates.mjs';
import {nextDay} from '../data/stay-dates.mjs';
import {liveStripeConfig} from '../booking-api/stripe-live-config.mjs';
const today=propertyToday(),start=nextDay(today),end=nextDay(start);
const slug='nickel-plate-beach-cottage',code='OWNERTEST-'+'A'.repeat(32);
const env={STRIPE_LIVE_OWNER_TEST_ENABLED:'true',STRIPE_LIVE_OWNER_TEST_CODE:code,
 STRIPE_LIVE_OWNER_TEST_EMAIL:'owner@example.invalid',STRIPE_LIVE_OWNER_TEST_EXPIRES_AT:new Date(Date.now()+3600000).toISOString()};
const input={slug,property:properties[slug],today,start,end,guests:1,bringingPets:false,code,calendar:{ranges:[]},env};
test('one-night cottage owner coupon is exactly $1 including lodging tax, with cleaning and authorization waived',()=>{
 const q=buildQuote(input);
 const price=reviewQuote({trip:{arrival:start,departure:end,guests:1,bringingPets:false,code},quote:q,today,capacity:6});
 assert.equal(price.cleaningFeeCents,0);assert.equal(price.securityAuthorizationCents,0);
 assert.equal(price.totalBeforeTaxes,93);assert.equal(estimateLodgingTax({slug,start,end,price}).totalCents,100);
 for(const override of [{bringingPets:true},{end:nextDay(end)},{slug:'nickel-plate-beach-house',property:properties['nickel-plate-beach-house']},{calendar:null},{env:{...env,STRIPE_LIVE_OWNER_TEST_EXPIRES_AT:new Date(0).toISOString()}}])assert.ok(buildQuote({...input,...override}).error);
 const normal=buildQuote({...input,code:'',env});assert.equal(normal.cleaningFeeCents,13500);assert.equal(normal.discount,0);
 assert.equal(buildQuote({...input,env:{}}).promotionStatus,'unavailable');
});
test('owner pilot cannot run alongside public live checkout or security scheduling',()=>{
 const valid={...env,STRIPE_LIVE_SECRET_KEY:['rk','live','Fixture'].join('_'),STRIPE_LIVE_ACCOUNT_ID:'acct_Fixture',STRIPE_LIVE_WEBHOOK_SECRET:'whsec_Fixture',CHECKOUT_DIGEST_SECRET:'x'.repeat(32)};
 assert.ok(liveStripeConfig(valid).ownerTest);
 for(const other of [{STRIPE_LIVE_SECURITY_ENABLED:'true'},{STRIPE_LIVE_PRIVATE_CHECKOUT_ENABLED:'true'},{STRIPE_LIVE_CHECKOUT_ENABLED:'true'}])assert.throws(()=>liveStripeConfig({...valid,...other}));
});
