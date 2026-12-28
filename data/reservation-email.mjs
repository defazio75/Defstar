import { localToday, nightsBetween, validStay } from "./stay-dates.mjs";
import { acknowledgmentMatches, ACCEPTANCE_LABEL } from "./rental-agreement.mjs";

/** A copyable request is only an inquiry: do not transmit or confirm a booking. */
export function buildReservationRequest({ recipient, stay, name, email, phone, arrival, departure, guests, pets, petDetails, notes, estimate, discountCode, agreementAcknowledgment }, today = localToday()) {
  const clean = value => String(value ?? "").trim();
  const fullName = clean(name);
  const phoneNumber = clean(phone);
  const count = Number(guests);
  const details = clean(petDetails);
  if (!fullName || !phoneNumber) throw new Error("Please enter your name and phone number.");
  if (!validStay(arrival, departure, count, stay.guests, today)) {
    throw new Error("Please select valid dates and a guest count within this property's capacity.");
  }
  if (pets !== "no" && pets !== "yes") throw new Error("Please indicate whether you are bringing pets.");
  if (pets === "yes" && !details) throw new Error("Please include the number and type of pets.");

  const nights = nightsBetween(arrival, departure);
  const subject = "Reservation inquiry - " + stay.name;
  const money = cents => new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
  const priceLines = estimate && [estimate.lodgingSubtotal,estimate.cleaningFeeCents,estimate.petFeeCents,estimate.discount,estimate.totalBeforeTaxes].every(x=>Number.isSafeInteger(x)&&x>=0) && estimate.lodgingSubtotal+estimate.cleaningFeeCents+estimate.petFeeCents-estimate.discount===estimate.totalBeforeTaxes ? [
    "", "Calendar estimate (not confirmed, before taxes):",
    "Lodging: " + money(estimate.lodgingSubtotal),
    "Cleaning fee: " + money(estimate.cleaningFeeCents),
    "Pet fee: " + money(estimate.petFeeCents),
    ...(estimate.discount>0?["Discount: "+money(estimate.discount)]:[]),
    "Estimated total before taxes: " + money(estimate.totalBeforeTaxes),
  ] : [];
  const agreementLines = acknowledgmentMatches(agreementAcknowledgment,{stay,arrival,departure,guests,pets,name,email,phone,petDetails})?[
    "", "Rental agreement and house rules acknowledgement:",
    "Agreement version: "+agreementAcknowledgment.version,
    "Acknowledged: "+agreementAcknowledgment.acceptedAt,
    ACCEPTANCE_LABEL,
  ]:[];
  const body = [
    "Hello DefStar,",
    "",
    "I'd like to inquire about reserving " + stay.name + " in " + stay.location + ".",
    "",
    "Full name: " + fullName,
    "Phone number: " + phoneNumber,
    ...(clean(email)?["Email address: " + clean(email)]:[]),
    "Check-in: " + arrival,
    "Check-out: " + departure,
    "Nights: " + nights,
    "Number of guests: " + count,
    "Pets: " + (pets === "yes" ? "Yes - " + details : "No"),
    "Special requests or questions: " + (clean(notes) || "None"),
    ...priceLines,
    ...(priceLines.length && estimate?.discount>0 && /^[A-Z0-9_-]{1,64}$/i.test(clean(discountCode))?["Discount code to verify: "+clean(discountCode)]:[]),
    ...agreementLines,
    "",
    "Please let me know whether these dates are available and the total cost, including fees and taxes.",
    "",
    "Thank you!"
  ].join("\n");

  return { recipient, subject, body };
}

