import { insideWindow, stayNights } from '../data/booking-dates.mjs';
import { nightlyRate, propertyFees } from './rates.mjs';
import { stayPrice } from '../data/booking-price.mjs';
import { isBlocked } from './ical.mjs';
import { ownerTestConfig,ownerTestEligible,ownerTestCodeMatches,OWNER_TEST_LODGING_CENTS } from './owner-live-test.mjs';
// All promo validation is server-only; configure ordinary codes in PROMO_CODES_JSON.
// Owner stays are a distinct reservation type and must never be authorized by a
// reusable public coupon. OWNER_STAY_CODE is reserved until identity, durable
// booking locks and the zero-payment reservation workflow are implemented.
export function promotion(subtotal, raw, slug, nights, today, env=process.env) {
  const code=typeof raw==='string'?raw.trim().toUpperCase():'';
  if(!code) return {discount:0,status:'none'};
  const invalid={discount:0,status:'unavailable'};
  if(code.length>64 || !/^[A-Z0-9_-]+$/.test(code)) return invalid;
  if(env.OWNER_STAY_CODE && code===env.OWNER_STAY_CODE.trim().toUpperCase()) return invalid;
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
  const {lodgingSubtotal}=stayPrice(pricingInputs);
  let ownerTest=null;
  try{ownerTest=ownerTestConfig(env);}catch{/* Invalid pilot config must not change ordinary quotes. */}
  if(ownerTestCodeMatches(ownerTest,code)){
    if(ownerTestEligible(ownerTest,{slug,start,end,bringingPets,code})&&lodgingSubtotal>OWNER_TEST_LODGING_CENTS&&calendar){
      return {lineItems,...stayPrice({...pricingInputs,cleaningFeeCents:0,petFeeCents:0,discount:lodgingSubtotal-OWNER_TEST_LODGING_CENTS}),
        promotionStatus:'applied',ownerTest:true,bringingPets,taxesIncluded:false,availability:'calendar_open',canBook:false};
    }
    return {error:'This owner test code is only valid for one available cottage night without pets.'};
  }
  const promo=lodgingSubtotal===null?{discount:0,status:code?'pricing_pending':'none'}:promotion(lodgingSubtotal,code,slug,dates.length,today,env);
  return {lineItems,...stayPrice({...pricingInputs,discount:promo.discount}),promotionStatus:promo.status,bringingPets,taxesIncluded:false,availability:calendar?'calendar_open':'unverified',canBook:false};
}
