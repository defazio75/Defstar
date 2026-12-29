// DefStar's proposed direct-booking lodging-tax policy, awaiting verification
// of fee exclusions with the tax authority. No zero-tax fallback or public
// payment activation. Two separate Stripe rates preserve the tax split.
import {nightsBetween} from '../data/stay-dates.mjs';
const propertySlugs=new Set(['nickel-plate-beach-house','nickel-plate-beach-cottage']);
const specs=[
  {key:'STRIPE_LIVE_ERIE_LODGING_TAX_RATE_ID',name:'Erie County Lodging Tax',percentage:4},
  {key:'STRIPE_LIVE_HURON_LODGING_TAX_RATE_ID',name:'Huron Lodging Tax',percentage:3},
];
const idPattern=/^txr_[A-Za-z0-9]+$/;
const cents=n=>Number.isSafeInteger(n)&&n>=0;

function buildTaxQuote(ids){
  return ({slug,start,end,price})=>{
    const nights=nightsBetween(start,end);
    // The ordinary short-stay tax policy does not establish the correct
    // treatment for stays lasting 30 days or longer; manual review required.
    if(!propertySlugs.has(slug)||!nights||nights>=30)throw Error('Lodging tax requires manual review');
    const {lodgingSubtotal,discount,cleaningFeeCents,petFeeCents,totalBeforeTaxes}=price||{};
    if(![lodgingSubtotal,discount,cleaningFeeCents,petFeeCents,totalBeforeTaxes].every(cents)||
        discount>lodgingSubtotal||lodgingSubtotal-discount+cleaningFeeCents+petFeeCents!==totalBeforeTaxes)
      throw Error('Invalid lodging tax base');
    const taxable=lodgingSubtotal-discount;
    // One lodging line in Checkout, with each jurisdiction rounded to cents
    // independently. Cleaning, pets and the separate authorization excluded.
    if(!Number.isSafeInteger(taxable*4+50))throw Error('Taxable amount out of range');
    const taxCents=specs.reduce((sum,spec)=>sum+Math.floor((taxable*spec.percentage+50)/100),0);
    if(!Number.isSafeInteger(totalBeforeTaxes+taxCents))throw Error('Tax-inclusive total out of range');
    return {taxCents,rates:{lodging:[...ids],cleaning:[],pet:[]}};
  };
}

export async function prepareLodgingTax({stripe,env=process.env}={}){
  const ids=specs.map(spec=>env[spec.key]);
  const status={configured:ids.some(Boolean),ratesVerified:false,policyVerified:env.DEFSTAR_LODGING_TAX_POLICY_VERIFIED==='true'};
  if(!status.configured)return {status,taxQuote:null};
  if(!ids.every(id=>typeof id==='string'&&idPattern.test(id))||new Set(ids).size!==ids.length)
    return {status:{...status,issue:'invalid_rate_ids'},taxQuote:null};
  try{
    const rates=await Promise.all(ids.map(id=>stripe.retrieveTaxRate(id)));
    if(!rates.every((rate,i)=>rate?.object==='tax_rate'&&rate.id===ids[i]&&rate.livemode===true&&
      rate.active===true&&rate.inclusive===false&&rate.percentage===specs[i].percentage&&
      rate.display_name===specs[i].name&&(!rate.country||rate.country==='US')&&
      (!rate.state||rate.state==='OH')&&(!rate.rate_type||rate.rate_type==='percentage')&&rate.flat_amount==null))
      return {status:{...status,issue:'unexpected_rate'},taxQuote:null};
    return {status:{...status,ratesVerified:true},taxQuote:status.policyVerified?buildTaxQuote(ids):null};
  }catch(error){
    return {status:{...status,issue:'stripe_rate_lookup_failed',...(Number.isInteger(error?.stripeStatus)?{httpStatus:error.stripeStatus}:{})},taxQuote:null};
  }
}
