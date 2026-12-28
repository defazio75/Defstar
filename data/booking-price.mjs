// Shared integer-cent arithmetic so the preview and server quote agree.
// Fees apply once per stay; promotions reduce lodging only. Taxes not calculated.
const validAmount = n => Number.isSafeInteger(n) && n>=0;
export function stayPrice({nightlyCents, cleaningFeeCents, petFeeCents, bringingPets=false, discount=0}) {
  const lodgingSubtotal=Array.isArray(nightlyCents)&&nightlyCents.length>0&&nightlyCents.every(validAmount)?nightlyCents.reduce((a,b)=>a+b,0):null;
  const cleaning=validAmount(cleaningFeeCents)?cleaningFeeCents:null;
  const petFee=bringingPets?(validAmount(petFeeCents)?petFeeCents:null):0;
  const applied=lodgingSubtotal!==null&&validAmount(discount)&&discount<=lodgingSubtotal?discount:0;
  const lodgingAfterDiscount=lodgingSubtotal===null?null:lodgingSubtotal-applied;
  const totalBeforeTaxes=lodgingAfterDiscount!==null&&cleaning!==null&&petFee!==null?lodgingAfterDiscount+cleaning+petFee:null;
  return {lodgingSubtotal,cleaningFeeCents:cleaning,petFeeCents:petFee,discount:applied,lodgingAfterDiscount,totalBeforeTaxes};
}
