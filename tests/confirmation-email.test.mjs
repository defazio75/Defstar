import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmationConfig,confirmationMessage,arrivalConfig,arrivalMessage,checkoutMessage,checkoutSecurityMessage,resendSender} from '../booking-api/confirmation-email.mjs';

const arrival={
  'nickel-plate-beach-cottage':{address:'Fixture address one',parking:'Fixture parking one',entry:'Fixture entry one'},
  'nickel-plate-beach-house':{address:'Fixture address two',parking:'Fixture parking two',entry:'Fixture entry two'},
};
const env={DEFSTAR_CONFIRMATION_EMAIL_ENABLED:'true',RESEND_API_KEY:'fixture-key',DEFSTAR_CONFIRMATION_FROM:'info@example.invalid',DEFSTAR_CONFIRMATION_REPLY_TO:'reply@example.invalid',DEFSTAR_ARRIVAL_INSTRUCTIONS_JSON:JSON.stringify(arrival)};
test('email disabled unless explicitly approved and both properties have complete arrival instructions',()=>{
  assert.equal(confirmationConfig({}),null);
  assert.equal(confirmationConfig({...env,DEFSTAR_CONFIRMATION_EMAIL_ENABLED:'false'}),null);
  assert.equal(confirmationConfig({...env,DEFSTAR_ARRIVAL_INSTRUCTIONS_JSON:JSON.stringify({'nickel-plate-beach-cottage':arrival['nickel-plate-beach-cottage']})}),null);
  assert.equal(confirmationConfig({...env,DEFSTAR_CONFIRMATION_FROM:'not-an-email'}),null);
  assert.equal(confirmationConfig(env).from,'info@example.invalid');
});
test('confirmation uses only the booked property and server-authoritative payment details',()=>{
  const payload=confirmationMessage({recipient:'guest@example.invalid',property_slug:'nickel-plate-beach-house',name:'Fixture House',reference:'DS-FIXTURE',check_in:'2027-01-01',check_out:'2027-01-02',guests:2,bringing_pets:false,lodging_cents:10000,discount_cents:0,cleaning_cents:16500,pet_fee_cents:0,tax_cents:700,amount_cents:27200,security_required_cents:25000,terms:{arrival:'4:00 PM',departure:'10:00 AM'}},confirmationConfig(env));
  assert.deepEqual(payload.to,['guest@example.invalid']);assert.equal(payload.reply_to,'reply@example.invalid');
  assert.ok(payload.text.includes('day before check-in'));assert.ok(payload.html.includes('day before check-in'));assert.ok(!payload.text.includes('Fixture address'));assert.equal(payload.attachments,undefined);
  assert.ok(payload.text.includes('Total paid: $272.00'));assert.ok(payload.text.includes('$250.00 separate temporary authorization'));
  assert.ok(payload.html.includes('4:00 PM Eastern'));assert.ok(payload.html.includes('10:00 AM Eastern'));
});
test('Resend uses its HTTPS endpoint and stable idempotency header, reports acceptance only on success',async()=>{
  const payload={to:['guest@example.invalid'],subject:'Fixture'};
  const config=confirmationConfig(env);
  const sender=resendSender(config,async(url,options)=>{
    assert.equal(url,'https://api.resend.com/emails');assert.equal(options.headers.Authorization,'Bearer fixture-key');assert.equal(options.headers['Idempotency-Key'],'fixture-dedupe');assert.deepEqual(JSON.parse(options.body),payload);
    return {ok:true,json:async()=>({id:'fixture-message'})};
  });
  assert.equal(await sender(payload,'fixture-dedupe'),'fixture-message');
  await assert.rejects(resendSender(config,async()=>({ok:false}))(payload,'fixture-dedupe'),/did not accept/);
  await assert.rejects(resendSender(config,async()=>({ok:true,json:async()=>({})}))(payload,'fixture-dedupe'),/could not be verified/);
});

test('arrival guide includes only the booked address, directions, parking diagram, shared manual and Wi-Fi',()=>{
  const jpeg=Buffer.from([255,216,255,217]).toString('base64');
  const cfg=arrivalConfig({...env,
    DEFSTAR_COTTAGE_DOOR_CODE:'1234',DEFSTAR_BACK_HOUSE_DOOR_CODE:'5678',
    DEFSTAR_ARRIVAL_INSTRUCTIONS_JSON:JSON.stringify({...arrival,'nickel-plate-beach-cottage':{...arrival['nickel-plate-beach-cottage'],directions:'Fixture directions',parking:'Fixture blue parking'}}),
    DEFSTAR_HOUSE_MANUAL_JSON:JSON.stringify([{title:'Heating',body:'Close windows & doors.'}]),
    DEFSTAR_WIFI_NETWORK:'Fixture Network',DEFSTAR_WIFI_PASSWORD:'fixture-wifi',
    DEFSTAR_PARKING_IMAGE_PARTS:'2',DEFSTAR_PARKING_IMAGE_01:jpeg.slice(0,4),DEFSTAR_PARKING_IMAGE_02:jpeg.slice(4),
  });
  assert.ok(cfg);
  const payload=arrivalMessage({recipient:'guest@example.invalid',property_slug:'nickel-plate-beach-cottage',name:'Fixture Cottage',reference:'DS-FIXTURE',check_in:'2027-01-01',check_out:'2027-01-02',guests:2,bringing_pets:false,lodging_cents:10000,discount_cents:0,cleaning_cents:13500,pet_fee_cents:0,tax_cents:700,amount_cents:24200,security_required_cents:25000,terms:{}},cfg);
  assert.ok(payload.text.includes('1234'));assert.ok(!payload.text.includes('5678'));assert.ok(payload.text.includes('press the lock button'));
  assert.ok(payload.text.includes('Fixture directions'));assert.ok(payload.text.includes('Fixture blue parking'));
  assert.ok(!payload.text.includes('Fixture address two'));assert.ok(payload.html.includes('cid:defstar-parking'));assert.equal(payload.attachments[0].content,jpeg);
  assert.ok(payload.html.includes('Close windows &amp; doors.'));assert.ok(payload.html.includes('Fixture Network'));assert.ok(payload.text.includes('fixture-wifi'));
  assert.equal(confirmationConfig({...env,DEFSTAR_PARKING_IMAGE_PARTS:'1'}),null);
  assert.equal(arrivalConfig(env),null);
  const confirmation=confirmationMessage({recipient:'guest@example.invalid',property_slug:'nickel-plate-beach-cottage',name:'Fixture Cottage',reference:'DS-FIXTURE',check_in:'2027-01-01',check_out:'2027-01-02',guests:2,bringing_pets:false,lodging_cents:10000,discount_cents:0,cleaning_cents:13500,pet_fee_cents:0,tax_cents:700,amount_cents:24200,security_required_cents:25000,terms:{}},cfg);
  for(const secret of ['1234','5678','fixture-wifi','Fixture Network','Fixture directions','Fixture blue parking','cid:defstar-parking']){assert.ok(!confirmation.text.includes(secret));assert.ok(!confirmation.html.includes(secret));}
  assert.equal(confirmation.attachments,undefined);
});


test('checkout thank-you shares SAVE10, links directly to both properties, and states only verified hold status',()=>{
  const row={recipient:'guest@example.invalid',property_slug:'nickel-plate-beach-cottage',name:'Fixture Cottage',reference:'DS-FIXTURE',check_in:'2027-01-01',check_out:'2027-01-02',security_required_cents:25000,security_status:'authorized'};
  const cfg={from:'info@example.invalid',replyTo:'reply@example.invalid',marketingFooter:{postalAddress:'Sample valid mailing address',unsubscribeUrl:'https://example.invalid/unsubscribe'},doorCodes:{'nickel-plate-beach-cottage':'1234'}};
  const email=checkoutMessage(row,cfg);assert.match(email.subject,/10% off/);assert.match(email.text,/SAVE10/);assert.match(email.text,/nightly rental rate/);assert.match(email.text,/friends and family/);assert.match(email.text,/ordinarily release it 48 hours after checkout/);assert.match(email.html,/Book your next stay/);assert.match(email.html,/https:\/\/defstarmanagement.com\/properties\//);assert.match(email.html,/Unsubscribe from marketing emails/);assert.doesNotMatch(email.html,/1234/);
  assert.match(checkoutSecurityMessage({...row,security_status:'released'}),/has been released/);assert.match(checkoutSecurityMessage({...row,security_required_cents:0,security_status:null}),/no security hold to release/);assert.doesNotMatch(checkoutSecurityMessage({...row,security_status:'review'}),/has been released/);assert.match(checkoutSecurityMessage({...row,security_status:null}),/not been verified/);
  assert.throws(()=>checkoutMessage(row,{...cfg,marketingFooter:null}),/Marketing footer not configured/);assert.throws(()=>checkoutMessage(row,{...cfg,marketingFooter:{...cfg.marketingFooter,unsubscribeUrl:'javascript:alert(1)'}}),/Invalid marketing opt-out URL/);
});
