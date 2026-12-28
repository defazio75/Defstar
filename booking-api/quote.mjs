import { insideWindow, stayNights } from '../data/booking-dates.mjs';
import { nightlyRate, propertyFees } from './rates.mjs';
import { stayPrice } from '../data/booking-price.mjs';
import { isBlocked } from './ical.mjs';
// All promo validation is server-only; configure ordinary codes in PROMO_CODES_JSON.
// Owner stays are a distinct reservation type. The owner approved use of the
// configured shared code without a second identity check. This endpoint only
// returns estimates; it never confirms a booking or reserves inventory.
export function isOwnerStayCode(raw,env=process.env) {
  const code=typeof raw==='string'?raw.trim().toUpperCase():'';
  const configured=typeof env?.OWNER_STAY_CODE==='string'?env.OWNER_STAY_CODE.trim().toUpperCase():'';
  return /^[A-Z0-9_-]{1,64}$/.test(code) && code===configured;
}
export function promotion(subtotal, raw, slug, nights, today, env=process.env) {
  const code=typeof raw==='string'?raw.trim().toUpperCase():'';
  if(!code) return {discount:0,status:'none'};
  const invalid={discount:0,status:'unavailable'};
  if(code.length>64 || !/^[A-Z0-9_-]+$/.test(code)) return invalid;
  if(isOwnerStayCode(code,env)) return invalid;
  let codes; try {codes=JSON.parse(env.PROMO_CODES_JSON || '{}');}catch{return invalid;}
  if(!codes || typeof codes!=='object' || !Object.hasOwn(codes,code)) return invalid;
  const item=codes[code];
  if(!item || item.active!==true || (item.expires && today>item.expires) || (item.properties && !item.properties.includes(slug)) || (item.minNights && nights<item.minNights)) return invalid;
  let amount;
  if(item.type==='percent' && Number.isInteger(item.value) && item.value>0 && item.value<100) amount=Math.round(subtotal*item.value/100);
  else if(item.type==='fixed' && Number.isInteger(item.value) && item.value>0) amount=item.value;
  else return invalid;
  // Regular discounts cannot create a zero-pay booking. Usage limits require a database.
  if(amount>=subtotal || item.maxUses!==undefined) return invalid;
  return {discount:amount,status:'applied'};
}
export function buildQuote({slug,property,start,end,guests,bringingPets=false,code,today,calendar,env}) {
  if(typeof bringingPets!=="boolean") return {error:"Please indicate whether you are bringing pets."};
  if(!insideWindow(start,end,today) || !Number.isInteger(guests) || guests<1 || guests>property.capacity) return {error:'Choose valid dates and guest count.'};
  const dates=stayNights(start,end);
  if(calendar && dates.some(d=>isBlocked(calendar.ranges,d))) return {error:'One or more nights are unavailable.'};
  const lineItems=dates.map(date=>({date,cents:nightlyRate(property,date)}));
  const pricingInputs={nightlyCents:lineItems.map(x=>x.cents),...propertyFees(property),bringingPets};
  const original=stayPrice(pricingInputs);
  const {lodgingSubtotal}=original;
  const metadata={lineItems,bringingPets,taxesIncluded:false,availability:calendar?'calendar_open':'unverified',canBook:false};
  if(isOwnerStayCode(code,env) && Number.isSafeInteger(original.totalBeforeTaxes) && original.totalBeforeTaxes>0) {
    // Keep all original line items for a transparent waiver, including both
    // per-stay fees. Ordinary promotions remain lodging-only.
    return {...metadata,...original,discount:original.totalBeforeTaxes,lodgingAfterDiscount:0,totalBeforeTaxes:0,promotionStatus:'owner_stay',ownerStay:true};
  }
  const promo=lodgingSubtotal===null?{discount:0,status:code?'pricing_pending':'none'}:promotion(lodgingSubtotal,code,slug,dates.length,today,env);
  return {...metadata,...stayPrice({...pricingInputs,discount:promo.discount}),promotionStatus:promo.status};
}
