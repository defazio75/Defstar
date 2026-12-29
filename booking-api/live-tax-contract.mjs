// Accept only the exact server-calculated manual tax breakdown. This snapshot
// preserves county/city amounts independently of Stripe's own tax fields.
import {manualLodgingTaxQuote,MANUAL_LODGING_TAX_MODE} from './live-lodging-tax.mjs';
export function validateLiveTax(value,input){
  const expected=manualLodgingTaxQuote(input);
  if(value?.mode!==MANUAL_LODGING_TAX_MODE||value.taxCents!==expected.taxCents||
    !Array.isArray(value.items)||value.items.length!==expected.items.length||
    !expected.items.every((item,i)=>value.items[i]?.name===item.name&&value.items[i]?.percentage===item.percentage&&value.items[i]?.cents===item.cents))
      throw Error('Verified DefStar lodging tax breakdown required');
  return expected;
}
// Validate persisted checkout snapshots against the original reservation's
// price, not current rates or untrusted Checkout/browser input. Keep the
// old snapshot format readable for reconciliation of any historical sessions.
export function isManualTaxSnapshot(snapshot){return snapshot?.mode===MANUAL_LODGING_TAX_MODE;}
