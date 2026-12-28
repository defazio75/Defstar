import { nightsBetween, validStay } from "./stay-dates.mjs";

/** Build an editable email draft, never a confirmed booking or a sent message. */
export function reservationMailto({ recipient, stay, arrival, departure, guests }) {
  const count = Number(guests);
  const acceptedGuests = Number.isInteger(count) && count >= 1 && count <= stay.guests;
  const hasDates = validStay(arrival, departure, acceptedGuests ? count : 1, stay.guests);
  const nights = hasDates ? nightsBetween(arrival, departure) : 0;

  const subject = "Reservation inquiry - " + stay.name;
  const body = [
    "Hello DefStar,",
    "",
    "I'd like to inquire about reserving " + stay.name + " in " + stay.location + ".",
    "",
    "Full name: [Your name]",
    "Phone number: [Your phone number]",
    "Check-in: " + (hasDates ? arrival : "[Preferred check-in date]"),
    "Check-out: " + (hasDates ? departure : "[Preferred check-out date]"),
    ...(nights ? ["Nights: " + nights] : []),
    "Number of guests: " + (acceptedGuests ? count : "[Total guests]"),
    "Pets: [No / Yes - number and type of pets]",
    "Special requests or questions: [Optional]",
    "",
    "Please let me know whether these dates are available and the total cost, including fees and taxes.",
    "",
    "Thank you!"
  ].join("\r\n");

  return "mailto:" + recipient + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
}
