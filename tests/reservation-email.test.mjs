import test from "node:test";
import assert from "node:assert/strict";
import { reservationMailto } from "../data/reservation-email.mjs";

const recipient = "test@example.com";
const stay = { name: "Test Beach House", location: "Huron, Ohio", guests: 6 };
function draft(details = {}) {
  const href = reservationMailto({ recipient, stay, ...details });
  const [address, query] = href.split("?");
  const params = new URLSearchParams(query);
  return { address, subject: params.get("subject"), body: params.get("body") };
}
test("property-specific editable draft includes guest information fields", () => {
  const email = draft();
  assert.equal(email.address, "mailto:test@example.com");
  assert.equal(email.subject, "Reservation inquiry - Test Beach House");
  assert.match(email.body, /Full name: \[Your name\]/);
  assert.match(email.body, /Phone number: \[Your phone number\]/);
  assert.match(email.body, /Check-in: \[Preferred check-in date\]/);
  assert.match(email.body, /Check-out: \[Preferred check-out date\]/);
  assert.match(email.body, /Number of guests: \[Total guests\]/);
  assert.match(email.body, /Pets: \[No \/ Yes - number and type of pets\]/);
  assert.match(email.body, /Special requests or questions: \[Optional\]/);
});
test("selected dates and guest count carry over", () => {
  const email = draft({ arrival: "2099-07-03", departure: "2099-07-07", guests: 4 });
  assert.match(email.body, /Check-in: 2099-07-03/);
  assert.match(email.body, /Check-out: 2099-07-07/);
  assert.match(email.body, /Nights: 4/);
  assert.match(email.body, /Number of guests: 4/);
});
test("invalid dates and guest capacity use editable placeholders", () => {
  const email = draft({ arrival: "2020-03-01", departure: "2020-03-01", guests: 7 });
  assert.match(email.body, /Check-in: \[Preferred check-in date\]/);
  assert.match(email.body, /Number of guests: \[Total guests\]/);
  assert.doesNotMatch(email.body, /Nights:/);
});
test("encoded mailto does not split special characters into extra headers", () => {
  const email = draft({ stay: { ...stay, name: "Lake & Garden" } });
  assert.equal(email.subject, "Reservation inquiry - Lake & Garden");
  assert.match(email.body, /Lake & Garden/);
});
