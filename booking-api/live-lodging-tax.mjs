// DefStar calculates and records the two local lodging taxes itself. Stripe
// collects the resulting total as ordinary, separately labelled line items;
// DefStar, not Stripe Tax, handles reporting and remittance. No Stripe tax API
// or tax-rate IDs are required. The fee-treatment policy remains a release gate.
import {estimateLodgingTax} from '../data/lodging-tax.mjs';
export const MANUAL_LODGING_TAX_MODE='defstar_manual_lodging_v1';
export function manualLodgingTaxQuote(input){
  const {items,taxCents}=estimateLodgingTax(input);
  return {mode:MANUAL_LODGING_TAX_MODE,taxCents,items};
}
export async function prepareLodgingTax({env=process.env}={}){
  const policyVerified=env.DEFSTAR_LODGING_TAX_POLICY_VERIFIED==='true';
  return {status:{configured:true,mode:MANUAL_LODGING_TAX_MODE,policyVerified},taxQuote:policyVerified?manualLodgingTaxQuote:null};
}
