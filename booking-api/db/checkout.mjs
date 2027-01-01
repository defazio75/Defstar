import {createHmac} from 'node:crypto';
import { properties } from '../rates.mjs';
import { buildQuote } from '../quote.mjs';
import { propertyToday,insideWindow } from '../../data/booking-dates.mjs';
import { reviewQuote,validateGuestDetails } from '../../data/reservation-review.mjs';
import { AGREEMENT_VERSION,ACCEPTANCE_LABEL,rentalAgreement } from '../../data/rental-agreement.mjs';
import { validateLiveTax } from '../live-tax-contract.mjs';
import { SECURITY_CONSENT_VERSION,SECURITY_CONSENT_TEXT } from '../security-consent.mjs';
import { localAvailability,expireHolds } from './inventory.mjs';
import {managedEnv,lockPropertySettings} from '../property-settings.mjs';
import {ownerTestConfig,ownerTestEligible,ownerTestCodeMatches,OWNER_TEST_CONFIGURATION} from '../owner-live-test.mjs';

export const CHECKOUT_HOLD_MINUTES=15;
export const STRIPE_HOLD_MINUTES=45;
const MAX_FRESH_FEED_AGE_MS=30000;
export class CheckoutError extends Error {
  constructor(code,message){super(message);this.name='CheckoutError';this.code=code;}
}
const fail=(code,message)=>{throw new CheckoutError(code,message);};
const digest=(secret,scope,value)=>createHmac('sha256',secret).update(scope+'\0'+value).digest('hex');
const iso=value=>new Date(value).toISOString();
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Compare all amounts and nightly prices, not just the total. The input is a
// guest's reviewed expectation; only the server-calculated result is persisted.
function priceSnapshot(price) {
  if(!price || !Array.isArray(price.lineItems) || price.lineItems.length>184)return null;
  return {lodgingSubtotal:price.lodgingSubtotal,cleaningFeeCents:price.cleaningFeeCents,
    petFeeCents:price.petFeeCents,discount:price.discount,totalBeforeTaxes:price.totalBeforeTaxes,
    securityAuthorizationCents:price.securityAuthorizationCents,
    lineItems:price.lineItems.map(item=>({date:item?.date,cents:item?.cents}))};
}
function normalize(input) {
  if(!input||typeof input!=='object')fail('INVALID','Invalid checkout details.');
  const {slug,start,end,guests,bringingPets,code='',guestDetails,agreement,attemptKey,expectedPrice}=input;
  const property=Object.hasOwn(properties,slug)?properties[slug]:null;
  if(!property||!Number.isInteger(guests)||guests<1||guests>property.capacity||typeof bringingPets!=='boolean'||
    typeof start!=='string'||typeof end!=='string'||typeof code!=='string'||code.length>64||
    typeof attemptKey!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(attemptKey))fail('INVALID','Please review your reservation details.');
  if(agreement?.accepted!==true||agreement.version!==AGREEMENT_VERSION)fail('AGREEMENT_REQUIRED','Please accept the current rental agreement.');
  let details;
  try{details=validateGuestDetails(guestDetails,bringingPets);}catch(e){fail('INVALID',e.message);}
  const expected=priceSnapshot(expectedPrice);
  if(!expected)fail('INVALID','Please review the current price.');
  return {property,slug,start,end,guests,bringingPets,code:code.trim().toUpperCase(),details,expected,attemptKey};
}
function holdResponse(row,price) {
  return {reference:row.reference,state:'held',expiresAt:iso(row.hold_expires_at),
    totalBeforeTaxes:price.totalBeforeTaxes,securityAuthorizationCents:price.securityAuthorizationCents,
    agreementVersion:AGREEMENT_VERSION,confirmed:false,canPay:false};
}

// Internal engine only. No public mutation route, email, payment, or confirmation
// is exposed in phase 3. Future caller must verify guest/session and abuse controls
// before it can invoke this function; never accept a client-chosen source or price.
export function createCheckoutEngine({pool,load,env=process.env,stripePreview=false,stripeMode=null,taxQuote=null,paymentConfiguration=null,ownerTestOnly=false,ownerTestAllowed=false,publicCheckout=false}={}) {
  const mode=stripeMode||(stripePreview?'test':null);
  if(mode!==null&&!['test','live'].includes(mode))throw Error('Invalid checkout mode');
  const live=mode==='live';
  if(live&&(typeof taxQuote!=='function'||!(ownerTestOnly?paymentConfiguration===OWNER_TEST_CONFIGURATION:/^pmc_[A-Za-z0-9]+$/.test(paymentConfiguration||''))))throw Error('Live tax and payment configuration required');
  const holdMinutes=mode?STRIPE_HOLD_MINUTES:CHECKOUT_HOLD_MINUTES;
  if(!pool||typeof load!=='function')throw Error('Checkout engine requires a database and calendar loader');
  const secret=env.CHECKOUT_DIGEST_SECRET;
  async function createHold(input) {
    if(typeof secret!=='string'||secret.length<32)fail('NOT_CONFIGURED','Checkout is not available yet.');
    const n=normalize(input);
    const {property,slug,start,end,guests,bringingPets,code,details,expected,attemptKey}=n;
    const expectedTax=live?input.expectedTaxCents:null;
    const consent=live&&expected.securityAuthorizationCents===25000;
    if(live&&(!Number.isSafeInteger(expectedTax)||expectedTax<0))fail('PRICE_CHANGED','Review the complete tax-inclusive total.');
    if(consent&&(input.securityConsent?.accepted!==true||input.securityConsent.version!==SECURITY_CONSENT_VERSION))fail('AGREEMENT_REQUIRED','Please accept the separate security authorization terms.');
    const key=digest(secret,'attempt',attemptKey);
    const fingerprint=digest(secret,'request',JSON.stringify({slug,start,end,guests,bringingPets,code,details,expected,version:AGREEMENT_VERSION,...(live?{mode,expectedTax,consentVersion:consent?SECURITY_CONSENT_VERSION:null}:{})}));
    // Bypass normal five-minute calendar cache before acquiring a booking lock.
    // A failed sync never becomes an open calendar.
    const calendar=await load(property,{fresh:true});
    if(!calendar||!Array.isArray(calendar.ranges)||!Number.isFinite(calendar.time))fail('AVAILABILITY_UNKNOWN','Availability could not be verified. Please try again.');
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize inventory mutations per property; unique night keys remain the
      // independent database defense against conflicting writes.
      const {rows:[dbProperty]}=await client.query(
        'SELECT slug,name,capacity,active FROM defstar.properties WHERE slug=$1 FOR UPDATE',[slug]);
      await lockPropertySettings(client);
      const currentEnv=await managedEnv(client,env);
      const owner=ownerTestConfig(currentEnv);
      const ownerCode=ownerTestCodeMatches(owner,code);
      const isOwnerTest=ownerTestOnly||(ownerTestAllowed&&ownerCode);
      if(isOwnerTest&&(!ownerCode||details.email.toLowerCase()!==owner.email))fail('DISCOUNT_UNAVAILABLE','Owner test code and owner email are required.');
      if(!isOwnerTest&&ownerCode)fail('DISCOUNT_UNAVAILABLE','Owner test checkout is not available here.');
      if(!dbProperty?.active||dbProperty.capacity!==property.capacity)fail('AVAILABILITY_UNKNOWN','Availability could not be verified.');
      const {rows:[clock]}=await client.query('SELECT clock_timestamp() AS now');
      const now=new Date(clock.now),today=propertyToday(now),age=now.getTime()-calendar.time;
      if(!Number.isFinite(age)||age>MAX_FRESH_FEED_AGE_MS||age< -5000)fail('AVAILABILITY_UNKNOWN','Availability could not be verified. Please try again.');
      if(!insideWindow(start,end,today))fail('INVALID','Choose dates within the six-month booking window.');
      await expireHolds(client,slug);

      const {rows:[retry]}=await client.query(`
        SELECT a.request_digest,r.reference,r.state,r.hold_expires_at,
          r.pre_tax_total_cents,r.security_required_cents,
          (SELECT s.provider_mode FROM defstar.stripe_checkouts s WHERE s.reservation_id=r.id) AS stripe_mode,
          (r.hold_expires_at>clock_timestamp()) AS unexpired
        FROM defstar.checkout_attempts a JOIN defstar.reservations r ON r.id=a.reservation_id
        WHERE a.attempt_digest=$1
      `,[key]);
      if(retry){
        if(retry.request_digest!==fingerprint)fail('ATTEMPT_CONFLICT','Start a new checkout for changed reservation details.');
        if(retry.stripe_mode!==mode)fail('ATTEMPT_CONFLICT','Start a new checkout attempt.');
        if(retry.state!=='held'||(!retry.unexpired&&!mode))fail('HOLD_EXPIRED','This checkout has expired. Please choose dates again.');
        // A retry returns the same pending record, not another hold or extension.
        if(retry.pre_tax_total_cents!==expected.totalBeforeTaxes||retry.security_required_cents!==expected.securityAuthorizationCents)fail('PRICE_CHANGED','Please review the current price.');
        await client.query('COMMIT');return holdResponse(retry,expected);
      }
      // A single-use promotion is locked by the cottage property row. Retry
      // of the original attempt above is permitted, a distinct attempt is not.
      if(isOwnerTest&&!ownerTestEligible(owner,{slug,start,end,bringingPets,code},now.getTime()))fail('DISCOUNT_UNAVAILABLE','Owner test code is expired or not valid for these dates.');
      if(publicCheckout){
        // Under the same global settings lock as reservation creation, permit
        // only one unresolved inventory hold per verified email and at most
        // three per network. A fresh checkout cannot bypass the limits.
        const {rows:[verification]}=await client.query('SELECT email_digest,network_digest FROM defstar.guest_checkout_verifications WHERE attempt_digest=$1 AND verified_at IS NOT NULL AND expires_at>clock_timestamp()',[key]);
        if(!verification)fail('VERIFICATION_REQUIRED','Verify the guest email before starting payment.');
        const {rows:[limits]}=await client.query(`SELECT count(*) FILTER (WHERE v.email_digest=$1)::int AS emails,
          count(*) FILTER (WHERE v.network_digest=$2)::int AS networks
          FROM defstar.guest_checkout_verifications v JOIN defstar.checkout_attempts a ON a.attempt_digest=v.attempt_digest
          JOIN defstar.reservations r ON r.id=a.reservation_id WHERE r.state='held'
          AND (r.hold_expires_at>clock_timestamp() OR EXISTS(SELECT 1 FROM defstar.stripe_checkouts s WHERE s.reservation_id=r.id AND s.state IN ('creating','open','review')))`,[verification.email_digest,verification.network_digest]);
        if(limits.emails>=1||limits.networks>=3)fail('RATE_LIMITED','Another checkout is still pending. Complete or cancel it before trying again.');
      }
      const blocks=await localAvailability(client,slug,start,end);
      const quote=buildQuote({slug,property,start,end,guests,bringingPets,code,today,
        calendar:{ranges:[...calendar.ranges,...blocks]},env:currentEnv});
      if(quote.error)fail('UNAVAILABLE',quote.error);
      if(code&&quote.promotionStatus!=='applied')fail('DISCOUNT_UNAVAILABLE','This discount code is unavailable. Please review your price.');
      let price;
      try{price=reviewQuote({trip:{arrival:start,departure:end,guests,bringingPets,code},quote,today,capacity:dbProperty.capacity});}
      catch{fail('PRICE_CHANGED','A complete current price could not be verified. Please review your reservation.');}
      if(!same(priceSnapshot(price),expected))fail('PRICE_CHANGED','Pricing has changed. Please review your reservation again.');
      let tax=null;
      if(live){try{tax=validateLiveTax(await taxQuote({slug,start,end,price}),{slug,start,end,price});}catch{fail('TAX_UNAVAILABLE','The full tax-inclusive price could not be verified.');}
        if(tax.taxCents!==expectedTax)fail('PRICE_CHANGED','Taxes have changed. Please review the full price.');
      }

      if(isOwnerTest&&(!quote.ownerTest||price.securityAuthorizationCents!==0||price.cleaningFeeCents!==0||price.petFeeCents!==0||
          price.totalBeforeTaxes!==93||tax?.taxCents!==7))fail('PRICE_CHANGED','Owner test must total exactly $1.00 with no card authorization.');
      let promotionId=null;
      if(isOwnerTest){
        const rule=digest(secret,'owner-live-test',owner.code);
        const {rows:[promo]}=await client.query(`INSERT INTO defstar.promotions(code_digest,label,kind,value,active,max_uses)
          VALUES($1,'Private one-use live payment test','fixed',100,true,1)
          ON CONFLICT(code_digest) DO UPDATE SET active=true RETURNING id`,[rule]);
        const {rows:[used]}=await client.query('SELECT id FROM defstar.reservations WHERE promotion_id=$1 LIMIT 1',[promo.id]);
        if(used)fail('DISCOUNT_UNAVAILABLE','This one-use owner test code has already been used.');
        promotionId=promo.id;
      }else if(price.discount>0){
        const promo=JSON.parse(currentEnv.PROMO_CODES_JSON||'{}')[code];
        // Store a keyed digest of the validated code and rule, not a plaintext
        // code. Revised rules create historical promotion identities.
        const rule=digest(secret,'promotion',JSON.stringify([code,promo.type,promo.value]));
        const {rows:[promotion]}=await client.query(`
          INSERT INTO defstar.promotions(code_digest,label,kind,value,active)
          VALUES($1,'Validated direct promotion',$2,$3,true)
          ON CONFLICT(code_digest) DO UPDATE SET active=true
          RETURNING id
        `,[rule,promo.type,promo.value]);
        promotionId=promotion.id;
      }

      const {rows:[guest]}=await client.query(
        'INSERT INTO defstar.guests(full_name,email,phone) VALUES($1,$2,$3) RETURNING id',
        [details.name,details.email,details.phone]);
      const {rows:[createClock]}=await client.query('SELECT clock_timestamp() AS now');
      if(new Date(createClock.now).getTime()-calendar.time>MAX_FRESH_FEED_AGE_MS)fail('AVAILABILITY_UNKNOWN','Availability could not be verified. Please try again.');
      const {rows:[reservation]}=await client.query(`
        INSERT INTO defstar.reservations(property_slug,guest_id,source,state,check_in,check_out,guests,
          bringing_pets,pet_details,guest_request,lodging_cents,cleaning_cents,pet_fee_cents,
          discount_cents,promotion_id,tax_cents,hold_expires_at)
        VALUES($1,$2,'direct','held',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
          clock_timestamp()+($15::int*interval '1 minute'))
        RETURNING id,reference,hold_expires_at,security_required_cents,pre_tax_total_cents
      `,[slug,guest.id,start,end,guests,bringingPets,details.petDetails||null,details.notes||null,
          price.lodgingSubtotal,price.cleaningFeeCents,price.petFeeCents,price.discount,promotionId,tax?.taxCents??null,holdMinutes]);
      if(reservation.security_required_cents!==price.securityAuthorizationCents||
        reservation.pre_tax_total_cents!==price.totalBeforeTaxes)fail('PRICE_CHANGED','Price could not be verified.');
      if(mode)await client.query(
        'INSERT INTO defstar.stripe_checkouts(reservation_id,amount_cents,expires_at,provider_mode,security_consent_at,tax_snapshot,payment_configuration) VALUES($1,$2,$3,$4,CASE WHEN $5::boolean THEN clock_timestamp() ELSE NULL END,$6::jsonb,$7)',
        [reservation.id,price.totalBeforeTaxes+(tax?.taxCents??0),reservation.hold_expires_at,mode,consent,tax?JSON.stringify(tax):null,live?(isOwnerTest?OWNER_TEST_CONFIGURATION:paymentConfiguration):null]);
      for(const {date,cents} of price.lineItems)await client.query(
        'INSERT INTO defstar.reservation_rates(reservation_id,night,rate_cents) VALUES($1,$2,$3)',[reservation.id,date,cents]);
      const terms=rentalAgreement({slug,name:dbProperty.name,location:'Huron, Ohio',guests:dbProperty.capacity});
      await client.query(`
        INSERT INTO defstar.reservation_agreements(reservation_id,version,terms,acceptance_text,guest_snapshot)
        VALUES($1,$2,$3::jsonb,$4,$5::jsonb)
      `,[reservation.id,AGREEMENT_VERSION,JSON.stringify(terms),ACCEPTANCE_LABEL,
         JSON.stringify({name:details.name,email:details.email,phone:details.phone,property:slug,start,end,guests,bringingPets,petDetails:details.petDetails,...(consent?{securityConsent:{version:SECURITY_CONSENT_VERSION,text:SECURITY_CONSENT_TEXT,accepted:true}}:{})})]);
      await client.query('INSERT INTO defstar.checkout_attempts(attempt_digest,request_digest,reservation_id) VALUES($1,$2,$3)',[key,fingerprint,reservation.id]);
      await client.query("INSERT INTO defstar.reservation_events(reservation_id,event_type,actor,details) VALUES($1,'checkout_hold_created','checkout',$2::jsonb)",
        [reservation.id,JSON.stringify({agreementVersion:AGREEMENT_VERSION,holdMinutes,calendarSyncedAt:iso(calendar.time),...(isOwnerTest?{ownerLiveTest:true}: {})})]);
      await client.query('COMMIT');
      return holdResponse(reservation,price);
    }catch(e){
      await client.query('ROLLBACK').catch(()=>{});
      if(e?.code==='23505')fail('UNAVAILABLE','The dates or checkout attempt are no longer available. Please review and try again.');
      throw e;
    }finally{client.release();}
  }
  return {createHold};
}
