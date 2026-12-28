import { insideWindow, stayNights } from './booking-dates.mjs';

const clean = value => typeof value === 'string' ? value.trim() : '';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const amount = value => Number.isSafeInteger(value) && value >= 0;

// Reusable validation for the guest-details screen and a future server-side checkout.
export function validateGuestDetails(input, bringingPets) {
  const name = clean(input?.name), email = clean(input?.email), phone = clean(input?.phone);
  const petDetails = bringingPets ? clean(input?.petDetails) : '';
  const notes = clean(input?.notes);
  if (!name || name.length > 100 || /[\r\n]/.test(name)) throw new Error('Please enter your full name.');
  if (email.length > 254 || !emailPattern.test(email)) throw new Error('Please enter a valid email address.');
  if (phone.length > 50 || !/^[+0-9() .\-ext#]+$/i.test(phone) || phone.replace(/\D/g,'').length < 7) throw new Error('Please enter a valid phone number.');
  if (bringingPets && (!petDetails || petDetails.length > 200)) throw new Error('Please include the number and type of pets.');
  if (notes.length > 1000) throw new Error('Please keep special requests under 1,000 characters.');
  return {name,email,phone,petDetails,notes};
}

// Validate the read-only server quote against the chosen trip before presenting
// the review. This is not a price lock or reservation confirmation.
export function reviewQuote({trip,quote,today,capacity}) {
  if (!insideWindow(trip.arrival,trip.departure,today) || !Number.isInteger(trip.guests) || trip.guests < 1 || trip.guests > capacity || typeof trip.bringingPets !== 'boolean') {
    throw new Error('Please choose valid dates and a guest count.');
  }
  if (quote?.availability !== 'calendar_open') throw new Error('Availability could not be verified. Try again or contact DefStar.');
  const ownerStay=quote.ownerStay===true && quote.promotionStatus==='owner_stay';
  if (trip.code.trim() && quote.promotionStatus !== 'applied' && !ownerStay) throw new Error('This discount code is unavailable. Try another code or remove it.');
  const nights=stayNights(trip.arrival,trip.departure);
  const {lodgingSubtotal,cleaningFeeCents,petFeeCents,discount,totalBeforeTaxes,lineItems}=quote;
  if (![lodgingSubtotal,cleaningFeeCents,petFeeCents,discount,totalBeforeTaxes].every(amount) ||
      !Array.isArray(lineItems) || lineItems.length !== nights.length ||
      !lineItems.every((item,i)=>item.date===nights[i]&&amount(item.cents)) ||
      lineItems.reduce((sum,item)=>sum+item.cents,0)!==lodgingSubtotal ||
      lodgingSubtotal+cleaningFeeCents+petFeeCents-discount!==totalBeforeTaxes ||
      (ownerStay ? (discount<=0 || totalBeforeTaxes!==0 || !trip.code.trim()) : discount>=lodgingSubtotal) ||
      (quote.ownerStay===true && !ownerStay) ||
      quote.bringingPets!==trip.bringingPets ||
      (!trip.bringingPets && petFeeCents!==0) ||
      (discount>0 && quote.promotionStatus!=='applied' && !ownerStay) ||
      (quote.promotionStatus==='applied' && discount===0) ||
      (!trip.code.trim() && discount!==0)) {
    throw new Error('A complete price is not available for these dates. Please try again.');
  }
  return {lodgingSubtotal,cleaningFeeCents,petFeeCents,discount,totalBeforeTaxes,lineItems,
    ownerStay,securityAuthorizationCents:(ownerStay||quote.promotionStatus==='applied'&&discount>0)?0:25000};
}
