import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateLodgingTax} from '../data/lodging-tax.mjs';

const params={slug:'nickel-plate-beach-house',start:'2027-01-01',end:'2027-01-05',price:{lodgingSubtotal:50000,discount:5000,cleaningFeeCents:16500,petFeeCents:10000,totalBeforeTaxes:71500,securityAuthorizationCents:25000}};
test('payment review itemizes the two estimated lodging taxes, with no hold added to total',()=>{
 assert.deepEqual(estimateLodgingTax(params),{items:[
  {name:'Erie County Lodging Tax',percentage:4,cents:1800},
  {name:'Huron Lodging Tax',percentage:3,cents:1350}
 ],taxCents:3150,totalCents:74650});
});
test('both properties calculate tax on lodging, and fees change the total but not the tax',()=>{
 const cottage={...params,slug:'nickel-plate-beach-cottage',price:{...params.price,cleaningFeeCents:13500,petFeeCents:0,totalBeforeTaxes:58500,securityAuthorizationCents:0}};
 assert.equal(estimateLodgingTax(cottage).taxCents,3150);
 assert.equal(estimateLodgingTax(cottage).totalCents,61650);
});
test('the preview refuses unsupported properties, dates, long stays and inconsistent prices',()=>{
 for(const invalid of [{slug:'unknown'},{end:'2027-01-31'},{end:'invalid'},{price:{...params.price,totalBeforeTaxes:0}}])
  assert.throws(()=>estimateLodgingTax({...params,...invalid}));
});
