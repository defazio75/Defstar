// Shared estimate for the two Huron properties. The calculation is a preview
// until DefStar verifies the applicable tax policy and fee treatment.
import {nightsBetween} from './stay-dates.mjs';
export const LODGING_TAX_RATES=Object.freeze([
  Object.freeze({name:'Erie County Lodging Tax',percentage:4}),
  Object.freeze({name:'Huron Lodging Tax',percentage:3}),
]);
const properties=new Set(['nickel-plate-beach-house','nickel-plate-beach-cottage']);
const cents=n=>Number.isSafeInteger(n)&&n>=0;
export function estimateLodgingTax({slug,start,end,price}){
  const nights=nightsBetween(start,end);
  if(!properties.has(slug)||!nights||nights>=30)throw Error('Lodging tax requires manual review');
  const {lodgingSubtotal,discount,cleaningFeeCents,petFeeCents,totalBeforeTaxes}=price||{};
  if(![lodgingSubtotal,discount,cleaningFeeCents,petFeeCents,totalBeforeTaxes].every(cents)||
      discount>lodgingSubtotal||!Number.isSafeInteger(lodgingSubtotal-discount+cleaningFeeCents+petFeeCents)||
      lodgingSubtotal-discount+cleaningFeeCents+petFeeCents!==totalBeforeTaxes)
    throw Error('Invalid lodging tax base');
  const taxable=lodgingSubtotal-discount;
  if(!Number.isSafeInteger(taxable*4+50))throw Error('Taxable amount out of range');
  const items=LODGING_TAX_RATES.map(rate=>({...rate,cents:Math.floor((taxable*rate.percentage+50)/100)}));
  const taxCents=items.reduce((sum,item)=>sum+item.cents,0);
  if(!Number.isSafeInteger(totalBeforeTaxes+taxCents))throw Error('Tax-inclusive total out of range');
  return {items,taxCents,totalCents:totalBeforeTaxes+taxCents};
}
