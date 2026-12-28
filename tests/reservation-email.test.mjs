import test from "node:test";
import assert from "node:assert/strict";
import { buildReservationRequest } from "../data/reservation-email.mjs";

const recipient = "test@example.com";
const stay = { name: "Test Beach House", location: "Huron, Ohio", guests: 6 };
const details = { recipient, stay, name: "Test Guest", phone: "555-012-3456", arrival: "2099-07-03", departure: "2099-07-07", guests: 4, pets: "yes", petDetails: "1 small dog", notes: "Late arrival" };
const today = "2099-01-01";
const draft = overrides => buildReservationRequest({...details,...overrides},today);

test("generates a property-specific copyable email without a mailto link", () => {
  const email = draft();
  assert.equal(email.recipient, recipient);
  assert.equal(email.subject, "Reservation inquiry - Test Beach House");
  assert.match(email.body, /Full name: Test Guest/);
  assert.match(email.body, /Phone number: 555-012-3456/);
  assert.match(email.body, /Check-in: 2099-07-03/);
  assert.match(email.body, /Check-out: 2099-07-07/);
  assert.match(email.body, /Nights: 4/);
  assert.match(email.body, /Number of guests: 4/);
  assert.match(email.body, /Pets: Yes - 1 small dog/);
  assert.match(email.body, /Special requests or questions: Late arrival/);
  assert.doesNotMatch(email.body, /mailto:/);
});
test("no pets and no additional notes format cleanly", () => {
  const email = draft({pets:"no",petDetails:"",notes:""});
  assert.match(email.body,/Pets: No/);
  assert.match(email.body,/Special requests or questions: None/);
});
test("rejects missing guest details and invalid dates and guest capacity", () => {
  for (const overrides of [{name:"  "},{phone:""},{arrival:"2098-01-01"},{departure:"2099-07-03"},{guests:7},{guests:0},{pets:""},{petDetails:""}]) {
    assert.throws(()=>draft(overrides));
  }
});
test("special characters are preserved as plain editable text", () => {
  const email = draft({stay:{...stay,name:"Lake & Garden"},name:"Pat O’Neil"});
  assert.equal(email.subject,"Reservation inquiry - Lake & Garden");
  assert.match(email.body,/Pat O’Neil/);
});


test('a calendar estimate itemizes stay fees and is labeled unconfirmed',()=>{
 const result=buildReservationRequest({recipient:'test@example.com',stay:{name:'Beach house',location:'Huron',guests:10},name:'Test Guest',phone:'555-0100',arrival:'2027-06-01',departure:'2027-06-03',guests:2,pets:'yes',petDetails:'1 dog',estimate:{lodgingSubtotal:69800,cleaningFeeCents:16500,petFeeCents:10000,discount:0,totalBeforeTaxes:96300}},'2027-01-01');
 assert.match(result.body,/Calendar estimate \(not confirmed, before taxes\)/);assert.match(result.body,/Lodging: \$698\.00/);assert.match(result.body,/Cleaning fee: \$165\.00/);assert.match(result.body,/Pet fee: \$100\.00/);assert.match(result.body,/Estimated total before taxes: \$963\.00/);
});
