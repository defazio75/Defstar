import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGuestDetails,reviewQuote } from '../data/reservation-review.mjs';
import { buildQuote } from '../booking-api/quote.mjs';
import { properties } from '../booking-api/rates.mjs';
import { buildReservationRequest } from '../data/reservation-email.mjs';

const slug='nickel-plate-beach-house',property=properties[slug];
const today='2027-01-01',trip={arrival:'2027-01-10',departure:'2027-01-12',guests:2,bringingPets:false,code:''};
const env={OWNER_STAY_CODE:'OWNERSTAY',PROMO_CODES_JSON:JSON.stringify({SAVE10:{active:true,type:'percent',value:10}})};
function quoteFor(t,overrides={}){return buildQuote({slug,property,start:t.arrival,end:t.departure,guests:t.guests,bringingPets:t.bringingPets,code:t.code,today,calendar:{ranges:[]},env,...overrides});}
const review=(t=trip,q=quoteFor(t))=>reviewQuote({trip:t,quote:q,today,capacity:property.capacity});
test('guest details require contact information, validate pets, and normalize strings',()=>{
 const base={name:' Test Guest ',email:'test@example.com ',phone:'+1 (555) 555-0100',petDetails:'1 small dog',notes:'  Late arrival '};
 assert.deepEqual(validateGuestDetails(base,true),{name:'Test Guest',email:'test@example.com',phone:'+1 (555) 555-0100',petDetails:'1 small dog',notes:'Late arrival'});
 assert.equal(validateGuestDetails(base,false).petDetails,'');
 for(const invalid of [{name:' '},{email:'bad-email'},{phone:'abc'},{petDetails:''},{notes:'x'.repeat(1001)}])assert.throws(()=>validateGuestDetails({...base,...invalid},true));
});
test('review calculates a separate authorization and only waives it for a valid discount',()=>{
 const normal=review(); assert.equal(normal.totalBeforeTaxes,36300);assert.equal(normal.securityAuthorizationCents,25000);
 const discounted={...trip,bringingPets:true,code:'SAVE10'};
 const result=review(discounted);assert.equal(result.totalBeforeTaxes,44320);assert.equal(result.discount,1980);assert.equal(result.securityAuthorizationCents,0);
 for(const code of ['INVALID','OWNERSTAY-TYPO'])assert.throws(()=>review({...trip,code}),/discount code is unavailable/);
});
test('review fails closed for stale or unverified availability, mismatched quotes, invalid stays',()=>{
 assert.throws(()=>review(trip,quoteFor(trip,{calendar:null})),/Availability could not be verified/);
 const valid=quoteFor(trip);
 for(const bad of [{totalBeforeTaxes:1},{lineItems:[{date:'2027-01-10',cents:19800}]},{bringingPets:true},{discount:100,promotionStatus:'none'},{lodgingSubtotal:null}])assert.throws(()=>review(trip,{...valid,...bad}));
 for(const t of [{...trip,departure:'2028-01-01'},{...trip,guests:11},{...trip,arrival:'2026-12-31'}])assert.throws(()=>review(t,valid));
});
test('reviewed trip passes email contact and discount into the copyable draft without sending or confirming',()=>{
 const t={...trip,code:'SAVE10'},estimate=review(t);
 const result=buildReservationRequest({...t,stay:{name:'House',location:'Huron',guests:10},recipient:'test@example.com',name:'Test Guest',email:'guest@example.com',phone:'555-555-0100',pets:'no',estimate,discountCode:t.code},today);
 assert.match(result.body,/Email address: guest@example.com/);assert.match(result.body,/Discount code to verify: SAVE10/);assert.match(result.body,/not confirmed/);assert.doesNotMatch(result.body,/Reservation confirmed/);
});

test('owner stay shared code waives lodging, cleaning, pets and security deposit, without booking',()=>{
 const owner={...trip,bringingPets:true,code:' ownerstay '};
 const q=quoteFor(owner);assert.equal(q.promotionStatus,'owner_stay');assert.equal(q.ownerStay,true);
 assert.equal(q.discount,q.lodgingSubtotal+q.cleaningFeeCents+q.petFeeCents);
 assert.equal(q.totalBeforeTaxes,0);assert.equal(q.canBook,false);
 const estimate=review(owner,q);assert.equal(estimate.securityAuthorizationCents,0);assert.equal(estimate.ownerStay,true);
 assert.throws(()=>review(owner,{...q,ownerStay:false}));assert.throws(()=>review(owner,{...q,discount:q.discount-1,totalBeforeTaxes:1}));assert.throws(()=>review({...owner,code:''},q));
 const draft=buildReservationRequest({...owner,stay:{name:'House',location:'Huron',guests:10},recipient:'test@example.com',name:'Test Guest',email:'guest@example.com',phone:'555-555-0100',pets:'yes',petDetails:'1 dog',estimate,discountCode:owner.code},today);
 assert.match(draft.subject,/Owner stay inquiry/);assert.match(draft.body,/Owner stay waiver/);assert.match(draft.body,/Estimated total before taxes: \$0\.00/);assert.match(draft.body,/not confirmed/);
});
