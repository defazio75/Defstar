import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareLodgingTax} from '../booking-api/live-lodging-tax.mjs';
import {stripeClient} from '../booking-api/stripe.mjs';
const env={STRIPE_LIVE_ERIE_LODGING_TAX_RATE_ID:'txr_ErieFixture',STRIPE_LIVE_HURON_LODGING_TAX_RATE_ID:'txr_HuronFixture',DEFSTAR_LODGING_TAX_POLICY_VERIFIED:'true'};
const rate=(id)=>({object:'tax_rate',id,livemode:true,active:true,inclusive:false,percentage:id===env.STRIPE_LIVE_ERIE_LODGING_TAX_RATE_ID?4:3,display_name:id===env.STRIPE_LIVE_ERIE_LODGING_TAX_RATE_ID?'Erie County Lodging Tax':'Huron Lodging Tax',country:'US',state:'OH',rate_type:'percentage'});
const stripe={retrieveTaxRate:async id=>rate(id)};
const input={slug:'nickel-plate-beach-house',start:'2027-01-01',end:'2027-01-05',price:{lodgingSubtotal:50000,discount:5000,cleaningFeeCents:16500,petFeeCents:10000,totalBeforeTaxes:71500,securityAuthorizationCents:25000}};
test('confirmed tax policy only taxes discounted lodging, not cleaning, pets or security authorization',async()=>{
 const {status,taxQuote}=await prepareLodgingTax({env,stripe});
 assert.deepEqual(status,{configured:true,ratesVerified:true,policyVerified:true});
 const result=taxQuote(input);
 assert.deepEqual(result,{taxCents:3150,rates:{lodging:['txr_ErieFixture','txr_HuronFixture'],cleaning:[],pet:[]}});
 assert.equal(taxQuote({...input,slug:'nickel-plate-beach-cottage'}).taxCents,3150);
 assert.equal(input.price.totalBeforeTaxes+result.taxCents,74650);
});
test('rounds each jurisdiction once on combined nightly lodging after discounts',async()=>{
 const {taxQuote}=await prepareLodgingTax({env,stripe});
 assert.equal(taxQuote({...input,price:{...input.price,lodgingSubtotal:10050,discount:25,totalBeforeTaxes:36525}}).taxCents,702);
});
test('unapproved fee policy, missing or invalid IDs, or duplicate rates never enable tax quotes',async()=>{
 assert.equal((await prepareLodgingTax({env:{},stripe})).taxQuote,null);
 const unverified=await prepareLodgingTax({env:{...env,DEFSTAR_LODGING_TAX_POLICY_VERIFIED:'false'},stripe});
 assert.equal(unverified.status.ratesVerified,true);assert.equal(unverified.taxQuote,null);
 const dup=await prepareLodgingTax({env:{...env,STRIPE_LIVE_HURON_LODGING_TAX_RATE_ID:env.STRIPE_LIVE_ERIE_LODGING_TAX_RATE_ID},stripe});
 assert.equal(dup.status.issue,'invalid_rate_ids');assert.equal(dup.taxQuote,null);
});
test('refuses wrong or inactive, test-mode, inclusive, and incorrectly named rates; preserves diagnostic status on denied read',async()=>{
 for(const patch of [{percentage:7},{active:false},{livemode:false},{inclusive:true},{country:'CA'},{state:'FL'},{display_name:'Incorrect'},{flat_amount:{amount:500}},{rate_type:'flat_amount'}]){
   const result=await prepareLodgingTax({env,stripe:{retrieveTaxRate:async id=>({...rate(id),...patch})}});
   assert.equal(result.taxQuote,null);assert.equal(result.status.issue,'unexpected_rate');
 }
 const denied=await prepareLodgingTax({env,stripe:{retrieveTaxRate:async()=>{const error=new Error('denied');error.stripeStatus=403;throw error;}}});
 assert.equal(denied.status.httpStatus,403);assert.equal(denied.taxQuote,null);
});
test('unsupported locations and long stays fail closed, as do corrupt price totals',async()=>{
 const {taxQuote}=await prepareLodgingTax({env,stripe});
 assert.throws(()=>taxQuote({...input,slug:'elsewhere'}),/manual review/);
 assert.throws(()=>taxQuote({...input,end:'2027-01-31'}),/manual review/);
 assert.throws(()=>taxQuote({...input,end:'not-a-date'}),/manual review/);
 assert.throws(()=>taxQuote({...input,price:{...input.price,totalBeforeTaxes:0}}),/Invalid lodging tax base/);
});
test('live Stripe tax rates can only be fetched read-only in the configured account',async()=>{
 const key=['rk','live','Fixture'].join('_');
 const client=stripeClient(key,{mode:'live',accountContext:'acct_Fixture',readOnly:true,fetcher:async(url,request)=>{
   assert.equal(url,'https://api.stripe.com/v1/tax_rates/txr_ErieFixture');
   assert.equal(request.method,'GET');assert.equal(request.headers['Stripe-Context'],'acct_Fixture');
   return Response.json(rate('txr_ErieFixture'));
 }});
 assert.equal((await client.retrieveTaxRate('txr_ErieFixture')).percentage,4);
 assert.throws(()=>client.retrieveTaxRate('../account'),/Invalid Stripe tax-rate ID/);
 await assert.rejects(client.create({},'never'),/mutations are disabled/);
});
