// Versioned, readable rental terms. Change VERSION when any guest-facing term
// changes. The booking API must eventually persist a server-side version and
// immutable terms snapshot at confirmation; a browser checkbox isn't a booking.
export const AGREEMENT_VERSION='DS-2026-12-28-v2';
export const CHECK_IN_TIME='4:00 PM';
export const CHECK_OUT_TIME='10:00 AM';
export const QUIET_HOURS='10:00 PM–8:00 AM';
export const PROPERTY_TIMEZONE='Eastern Time';
export const ACCEPTANCE_LABEL='I have read and agree to the rental agreement and house rules for my requested stay. I agree to use electronic records and understand that this request is not a confirmed reservation.';

const trim=value=>String(value??'').trim();

export function rentalAgreement(stay) {
  return {
    version:AGREEMENT_VERSION,
    arrival:CHECK_IN_TIME,departure:CHECK_OUT_TIME,quietHours:QUIET_HOURS,timezone:PROPERTY_TIMEZONE,
    sections:[
      {title:'Your reservation',items:[
        `This agreement is between the primary guest and DefStar Management, acting on behalf of the property owner, for a short-term vacation stay at ${stay.name} in ${stay.location}.`,
        'The primary guest is responsible for the conduct of their group, visitors and pets. Only the booked property and confirmed dates are included. No subletting or transfer of the reservation without written permission.',
        'A request, quote or completed agreement is not a confirmed reservation. DefStar will confirm availability, final pricing and any applicable taxes before confirming the stay.'
      ]},
      {title:'Check-in and checkout',items:[
        `Check-in begins at ${CHECK_IN_TIME}; checkout is by ${CHECK_OUT_TIME} (${PROPERTY_TIMEZONE}). Early arrival or late departure requires prior approval. An unapproved late departure may result in reasonable documented additional costs incurred because of the delay.`,
        'Check-in instructions will be provided once the reservation is confirmed. Keep keys and access codes private, return keys as instructed and secure doors and windows when leaving.',
        'At checkout, remove personal belongings, dispose of trash in the designated bins, wash or load used dishes, and leave the property in reasonable condition. Routine turnover cleaning and laundry are included in the cleaning fee.'
      ]},
      {title:'House rules and occupancy',items:[
        `Maximum occupancy listed for this property: ${stay.guests} guests (or any lower limit required by the property certificate or applicable law). Only registered overnight guests are allowed. Contact us before inviting additional visitors; never exceed the applicable occupancy limit.`,
        'No parties, events, disruptive gatherings, illegal activity or unauthorized commercial use. Respect the neighbors and other guests.',
        `Quiet hours are ${QUIET_HOURS} (${PROPERTY_TIMEZONE}); avoid excessive noise at all times, including outdoors.`,
        'No smoking or vaping inside the property. Properly dispose of smoking waste outdoors where permitted; no smoking near openings or where it creates a fire hazard.',
        'Use designated parking only. The driveway is shared: keep access clear for the other property and emergency vehicles. Ask in advance about boat, trailer or additional vehicle parking.'
      ]},
      {title:'Pets',items:[
        'Pets are welcome with the $100 per-stay pet fee. Disclose the number and type of pets when booking. Supervise them, clean up waste, prevent disturbance, and protect the property from damage.',
        'Do not allow pets to roam unattended. Report any pet-related damage promptly.',
        'Service animals are not pets; applicable accommodation and fee requirements are respected. Contact us if you have accessibility questions. Normal pet fees do not apply to a qualifying service animal where prohibited by law.'
      ]},
      {title:'Care of the home, cleaning and damage',items:[
        'Treat furnishings, appliances, bedding, towels and equipment with care. Report damage, missing items, spills or maintenance concerns promptly so that problems can be addressed.',
        'The cleaning fee covers normal turnover, including ordinary laundry, routine kitchen and bathroom cleaning and reasonable use. Ordinary wear and normal dirty dishes are not treated as damage.',
        'The primary guest is financially responsible for reasonable, documented additional costs beyond normal turnover resulting from damage, missing property, excessive cleaning, or violations of this agreement attributable to the guest, their group, visitors or pets. Examples include excessive trash, significant grease or baked-on food requiring extraordinary labor, exceptional staining, smoke remediation, missing items or damaged furnishings or linens. Costs may include actual additional cleaner labor, repair or reasonable replacement where warranted, not an automatic penalty.',
        'Guests shall not be held financially responsible for ordinary wear and tear, pre-existing damage, weather-related damage, natural disasters, or other circumstances beyond their reasonable control, except to the extent that their actions, negligence, or misconduct caused or contributed to the damage.',
        'The $250 security authorization does not constitute a maximum limit of liability. A discounted stay or a waived or released security authorization does not eliminate responsibility for documented damage or extraordinary cleaning.',
        'Where recoverable costs exceed the security authorization, or where no authorization applies, DefStar Management and/or the property owner reserve the right to pursue reimbursement of the outstanding balance through direct invoicing, applicable insurance claims, lawful collection procedures, or civil legal proceedings, as permitted by applicable law. An insurer may exercise applicable recovery rights under its policy. Payments and insurance recoveries will be accounted for as required by law to avoid duplicate recovery.',
        'DefStar will provide notice and an itemized statement of the reasonable, documented costs, with available supporting evidence of guest responsibility, before seeking additional payment. Guests may respond or dispute the claim.'
      ]},
      {title:'Payment and security authorization',items:[
        'Full payment is required for a standard confirmed direct reservation when online checkout becomes available; partial payments are not offered. All final charges, discounts, fees and applicable taxes will be disclosed before payment.',
        'Standard direct reservations without a valid applied discount will require a separate $250 temporary credit or debit card authorization, rather than a $250 charge. Reservations with a valid applied discount are exempt from this authorization.',
        'If no outstanding documented claim requires review, DefStar intends to release the authorization 48 hours after checkout. Card issuer and processor timing or authorization limits can affect when funds become available. No authorization is placed on this request screen.',
        'Any eligible capture or separate damage charge must be supported by the agreed terms, applicable law, card network and payment rules; DefStar will not automatically capture the entire hold merely because a concern was reported.'
      ]},
      {title:'Cancellation and refunds',items:[
        'Cancellation deadlines are measured from the scheduled 4:00 PM Eastern check-in time. Contact DefStar promptly by email or phone to request and document a cancellation.',
        'At least 14 full days before check-in: 100% refund of the amount paid for the reservation.',
        'At least 7 but less than 14 full days before check-in: 50% refund of the lodging amount actually paid after discounts.',
        'Less than 7 full days before check-in: the lodging amount is non-refundable.',
        'Cleaning and pet fees actually paid are fully refundable for cancellations made before check-in, including cancellations within 7 days. Applicable tax refunds will be handled as required by law. After check-in, early departure does not automatically entitle a guest to a refund; applicable law or an agreed exception may require one.',
        'If DefStar cannot provide the reserved property and cancels before arrival, amounts paid for the reservation will be refunded, unless the guest agrees to an alternative arrangement. No cancellation policy overrides mandatory consumer rights.'
      ]},
      {title:'Safety, maintenance and assistance',items:[
        'Follow posted safety instructions, local rules and equipment instructions. Supervise children and pets around stairs, shared areas, fires, water and outdoor equipment. Use only permitted fire features safely; do not leave fires or cooking appliances unattended.',
        'Do not disable smoke or carbon monoxide alarms or obstruct exits. Notify DefStar immediately of safety issues, damage, water leaks, lost keys or urgent maintenance needs. Call 911 in an emergency.',
        'DefStar or authorized personnel may access the property for necessary maintenance or emergency response as permitted by applicable law; reasonable notice will be provided when practicable.',
        'Material violations may be addressed by DefStar as permitted by the agreement and applicable law. Nothing in this agreement waives rights or remedies that cannot lawfully be waived.'
      ]}
    ]
  };
}

// A copy-and-paste email can include a guest's acknowledgement. It is not a
// verified electronic signature or a durable consent audit record.
export function createAgreementAcknowledgment({stay,trip,guestDetails,accepted,now=new Date()}) {
  if(accepted!==true)throw new Error('Please read and accept the rental agreement and house rules.');
  if(!trim(stay?.slug)||!trim(trip?.arrival)||!trim(trip?.departure)||!Number.isInteger(trip?.guests)||!trim(guestDetails?.name)||!trim(guestDetails?.email))throw new Error('Please complete your reservation information.');
  return {version:AGREEMENT_VERSION,acceptedAt:now.toISOString(),propertySlug:stay.slug,arrival:trip.arrival,departure:trip.departure,guests:trip.guests,pets:trip.bringingPets?'yes':'no',name:trim(guestDetails.name),email:trim(guestDetails.email),phone:trim(guestDetails.phone),petDetails:trim(guestDetails.petDetails)};
}

export function acknowledgmentMatches(ack,{stay,arrival,departure,guests,pets,name,email,phone,petDetails}) {
  return ack?.version===AGREEMENT_VERSION&&ack.propertySlug===stay?.slug&&ack.arrival===arrival&&ack.departure===departure&&ack.guests===Number(guests)&&ack.pets===pets&&ack.name===trim(name)&&ack.email===trim(email)&&ack.phone===trim(phone)&&ack.petDetails===trim(petDetails)&&typeof ack.acceptedAt==='string'&&Number.isFinite(Date.parse(ack.acceptedAt));
}
