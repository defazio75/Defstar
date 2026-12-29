// A future, verified location-specific tax provider must calculate the amount
// AND supply the Stripe exclusive tax-rate IDs for each charge component.
// No default zero-tax provider exists. The production start gate stays closed.
export function validateLiveTax(value,preTax){
  if(!Number.isSafeInteger(value?.taxCents)||value.taxCents<0||!Number.isSafeInteger(preTax+value.taxCents)||
      value.taxCents>preTax||!value.rates||typeof value.rates!=='object')throw Error('Verified tax calculation required');
  const rates={};
  for(const name of ['lodging','cleaning','pet']){
    const ids=value.rates[name];
    if(!Array.isArray(ids)||ids.length>5||!ids.every(id=>typeof id==='string'&&/^txr_[A-Za-z0-9]+$/.test(id))||new Set(ids).size!==ids.length)throw Error('Verified Stripe tax-rate IDs required');
    rates[name]=ids;
  }
  if(value.taxCents>0&&!Object.values(rates).some(ids=>ids.length))throw Error('Missing Stripe tax rates');
  return {taxCents:value.taxCents,rates};
}
