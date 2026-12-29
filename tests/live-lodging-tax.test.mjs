import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareLodgingTax,MANUAL_LODGING_TAX_MODE,manualLodgingTaxQuote} from '../booking-api/live-lodging-tax.mjs';
import {validateLiveTax} from '../booking-api/live-tax-contract.mjs';
const env={DEFSTAR_LODGING_TAX_POLICY_VERIFIED:'true'};
const input={slug:'nickel-plate-beach-house',start:'2027-01-01',end:'2027-01-05',price:{lodgingSubtotal:50000,discount:5000,cleaningFeeCents:16500,petFeeCents:10000,totalBeforeTaxes:71500,securityAuthorizationCents:25000}};
test('manual tax policy calculates and itemizes discounted lodging, not cleaning, pets or security',async()=>{
 const {status,taxQuote}=await prepareLodgingTax({env});
 assert.deepEqual(status,{configured:true,mode:MANUAL_LODGING_TAX_MODE,policyVerified:true});
 const result=taxQuote(input);
 assert.deepEqual(result,{mode:MANUAL_LODGING_TAX_MODE,taxCents:3150,items:[{name:'Erie County Lodging Tax',percentage:4,cents:1800},{name:'Huron Lodging Tax',percentage:3,cents:1350}]});
 assert.deepEqual(validateLiveTax(result,input),result);
 assert.equal(taxQuote({...input,slug:'nickel-plate-beach-cottage'}).taxCents,3150);
 assert.equal(input.price.totalBeforeTaxes+result.taxCents,74650);
});
test('rounds each jurisdiction once on combined nightly lodging after discounts',async()=>{
 const {taxQuote}=await prepareLodgingTax({env});
 assert.equal(taxQuote({...input,price:{...input.price,lodgingSubtotal:10050,discount:25,totalBeforeTaxes:36525}}).taxCents,702);
});
test('unverified tax policy never enables quotations; obsolete Stripe tax IDs are unnecessary',async()=>{
 assert.equal((await prepareLodgingTax({env:{}})).taxQuote,null);
 const unverified=await prepareLodgingTax({env:{DEFSTAR_LODGING_TAX_POLICY_VERIFIED:'false'}});
 assert.equal(unverified.status.policyVerified,false);assert.equal(unverified.taxQuote,null);
 const noStripe=await prepareLodgingTax({env:{...env,STRIPE_LIVE_ERIE_LODGING_TAX_RATE_ID:'invalid'},stripe:{retrieveTaxRate:()=>{throw Error('Unexpected Stripe tax access');}}});
 assert.equal(noStripe.taxQuote(input).taxCents,3150);
});
test('rejects totals, missing breakdowns, changed jurisdictions and wrong allocations before any payment',()=>{
 const q=manualLodgingTaxQuote(input);
 for(const bad of [{...q,taxCents:0},{...q,mode:'unknown'},{...q,items:[]},{...q,items:q.items.map(i=>({...i,cents:0}))},{...q,items:[q.items[1],q.items[0]]},{...q,items:[{...q.items[0],name:'Wrong jurisdiction'},q.items[1]]}, {taxCents:3150,rates:{lodging:['txr_fixture']}}])assert.throws(()=>validateLiveTax(bad,input),/Verified DefStar lodging tax breakdown/);
});
test('unsupported locations and long stays fail closed, as do corrupt price totals',async()=>{
 const {taxQuote}=await prepareLodgingTax({env});
 assert.throws(()=>taxQuote({...input,slug:'elsewhere'}),/manual review/);
 assert.throws(()=>taxQuote({...input,end:'2027-01-31'}),/manual review/);
 assert.throws(()=>taxQuote({...input,end:'not-a-date'}),/manual review/);
 assert.throws(()=>taxQuote({...input,price:{...input.price,totalBeforeTaxes:0}}),/Invalid lodging tax base/);
});
test('fully discounted lodging has zero tax while paid fees remain',()=>{
 const q=manualLodgingTaxQuote({...input,price:{...input.price,discount:50000,totalBeforeTaxes:26500}});
 assert.equal(q.taxCents,0);assert.ok(q.items.every(i=>i.cents===0));
});
