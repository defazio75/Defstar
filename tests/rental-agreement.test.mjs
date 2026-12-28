import test from 'node:test';
import assert from 'node:assert/strict';
import {rentalAgreement,createAgreementAcknowledgment,acknowledgmentMatches,AGREEMENT_VERSION,ACCEPTANCE_LABEL} from '../data/rental-agreement.mjs';
import {buildReservationRequest} from '../data/reservation-email.mjs';

const stay={slug:'nickel-plate-beach-house',name:'Beach House',location:'Huron, Ohio',guests:10};
const trip={arrival:'2027-05-10',departure:'2027-05-14',guests:4,bringingPets:true};
const guestDetails={name:'Test Guest',email:'guest@example.invalid',phone:'555-555-0100',petDetails:'1 dog'};
const request={stay,arrival:trip.arrival,departure:trip.departure,guests:trip.guests,pets:'yes',...guestDetails};
const makeAck=overrides=>createAgreementAcknowledgment({stay,trip,guestDetails,accepted:true,now:new Date('2027-01-01T12:00:00Z'),...overrides});

test('terms contain confirmed policy, occupancy, times, fee refunds and documented damage costs',()=>{
 for(const capacity of [10,6]){
  const agreement=rentalAgreement({...stay,guests:capacity});
  const text=agreement.sections.flatMap(s=>s.items).join('\n');
  assert.equal(agreement.version,AGREEMENT_VERSION);
  assert.equal(agreement.arrival,'4:00 PM');assert.equal(agreement.departure,'10:00 AM');
  assert.equal(agreement.quietHours,'10:00 PM–8:00 AM');
  assert.match(text,new RegExp('Maximum occupancy listed for this property: '+capacity));
  assert.match(text,/No parties, events/);assert.match(text,/No smoking or vaping inside/);
  assert.match(text,/Cleaning and pet fees actually paid are fully refundable/);
  assert.match(text,/At least 14 full days/);assert.match(text,/50% refund of the lodging amount/);assert.match(text,/lodging amount is non-refundable/);
  assert.match(text,/reasonable, documented additional costs/);assert.match(text,/Ordinary wear and normal dirty dishes are not treated as damage/);
  assert.match(text,/Standard direct reservations will require a \$250 temporary credit or debit card authorization to protect from immediate but repairable damages\./);assert.match(text,/48 hours after checkout/);
 }
});
test('agreement acknowledgement requires affirmative consent and complete guest inputs',()=>{
 assert.throws(()=>makeAck({accepted:false}));assert.throws(()=>makeAck({guestDetails:{name:'',email:''}}));
 const ack=makeAck();assert.ok(acknowledgmentMatches(ack,request));assert.equal(ack.acceptedAt,'2027-01-01T12:00:00.000Z');
 for(const change of [{arrival:'2027-05-11'},{guests:5},{pets:'no'},{name:'Different Guest'},{email:'different@example.invalid'},{phone:'555-555-0101'},{petDetails:'2 dogs'},{stay:{...stay,slug:'nickel-plate-beach-cottage'}}])assert.equal(acknowledgmentMatches(ack,{...request,...change}),false);
 assert.equal(acknowledgmentMatches({...ack,version:'obsolete'},request),false);
 assert.equal(acknowledgmentMatches({...ack,version:'DS-2026-12-28-v1'},request),false);
 assert.equal(acknowledgmentMatches({...ack,version:'DS-2026-12-28-v2'},request),false);
});
test('copyable request includes an acknowledgement only for matching reservation data',()=>{
 const ack=makeAck();
 const draft=buildReservationRequest({...request,recipient:'owner@example.invalid',agreementAcknowledgment:ack},'2027-01-01');
 assert.ok(draft.body.includes(ACCEPTANCE_LABEL));assert.ok(draft.body.includes(AGREEMENT_VERSION));assert.match(draft.body,/Rental agreement and house rules acknowledgement/);assert.match(draft.body,/not a confirmed reservation/);
 const edited=buildReservationRequest({...request,guests:5,recipient:'owner@example.invalid',agreementAcknowledgment:ack},'2027-01-01');
 assert.doesNotMatch(edited.body,/Rental agreement and house rules acknowledgement/);
});

test('v3 limits responsibility to attributable documented losses without capping liability at the hold',()=>{
 for(const capacity of [10,6]){
  const agreement=rentalAgreement({...stay,guests:capacity});
  assert.equal(agreement.version,'DS-2026-12-28-v3');
  const damage=agreement.sections.find(s=>s.title==='Care of the home, cleaning and damage').items.join(' ');
  assert.match(damage,/reasonable, documented additional costs beyond normal turnover/);
  assert.match(damage,/attributable to the guest, their group, visitors or pets/);
  assert.match(damage,/ordinary wear and tear, pre-existing damage, weather-related damage, natural disasters, or other circumstances beyond their reasonable control/);
  assert.match(damage,/except to the extent that their actions, negligence, or misconduct caused or contributed/);
  assert.doesNotMatch(damage,/appliance failure|equipment failure/i);
  assert.match(damage,/\$250 security authorization does not constitute a maximum limit of liability/);
  assert.match(damage,/Guest responsibility for documented damage or extraordinary cleaning continues regardless of whether a security authorization is held or released/);
  assert.match(damage,/direct invoicing, applicable insurance claims, lawful collection procedures, or civil legal proceedings/);
  assert.match(damage,/avoid duplicate recovery/);
  assert.match(damage,/itemized statement/);
  assert.match(damage,/evidence of guest responsibility/);
  assert.match(damage,/Guests may respond or dispute the claim/);
 }
});

test('guest agreement does not disclose the security authorization discount exemption',()=>{
 const agreement=rentalAgreement(stay);
 const payment=agreement.sections.find(s=>s.title==='Payment and security authorization');
 assert.equal(payment.items[1],'Standard direct reservations will require a $250 temporary credit or debit card authorization to protect from immediate but repairable damages.');
 assert.doesNotMatch(payment.items.slice(1).join(' '),/discount|promo|exempt/i);
 const damage=agreement.sections.find(s=>s.title==='Care of the home, cleaning and damage');
 assert.doesNotMatch(damage.items.join(' '),/discount|promo/i);
});
