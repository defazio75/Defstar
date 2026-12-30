// Browser helper. Never put Stripe or operator credentials in the build.
export const liveAttemptStorage='defstar-stripe-live-attempt';
export const liveConfirmationStorage='defstar-stripe-live-confirmation';
export function liveCheckoutInput({stay,trip,guestDetails,version,tax,securityConsent,attemptKey}){
  if(!tax||!Number.isSafeInteger(tax.taxCents)||tax.taxCents<0)throw Error('Full tax-inclusive price is required.');
  if(trip.estimate.securityAuthorizationCents===25000&&!securityConsent?.accepted)throw Error('Please accept the separate security authorization terms.');
  return {slug:stay.slug,start:trip.arrival,end:trip.departure,guests:trip.guests,bringingPets:trip.bringingPets,
    code:trip.code||'',expectedPrice:trip.estimate,expectedTaxCents:tax.taxCents,guestDetails,
    agreement:{accepted:true,version},securityConsent:trip.estimate.securityAuthorizationCents===25000?securityConsent:null,attemptKey};
}
export function secureCheckoutUrl(value){
  const url=new URL(value);
  if(url.protocol!=='https:'||url.hostname!=='checkout.stripe.com'||url.username||url.password||url.port)throw Error('Invalid checkout destination.');
  return url.href;
}
export function newAttempt(){
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
}
