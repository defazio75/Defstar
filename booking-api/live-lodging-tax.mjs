// DefStar's proposed direct-booking lodging-tax policy, awaiting verification
// of fee exclusions with the tax authority. No zero-tax fallback or public
// payment activation. Two separate Stripe rates preserve the tax split.
import {estimateLodgingTax,LODGING_TAX_RATES} from '../data/lodging-tax.mjs';
const specs=LODGING_TAX_RATES.map((rate,i)=>({...rate,key:[
  'STRIPE_LIVE_ERIE_LODGING_TAX_RATE_ID','STRIPE_LIVE_HURON_LODGING_TAX_RATE_ID'
][i]}));
const idPattern=/^txr_[A-Za-z0-9]+$/;
function buildTaxQuote(ids){
  return input=>{
    const {taxCents}=estimateLodgingTax(input);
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
