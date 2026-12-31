// This module is server-only. Arrival details and provider credentials never
// enter the static site or public guest-result payload.
import {managedEnv} from './property-settings.mjs';
import {defaultEmailTemplates,validateTemplate} from './email-template-copy.mjs';
const slugs=['nickel-plate-beach-cottage','nickel-plate-beach-house'];
const origin='https://defstarmanagement.com';
const photos={
  'nickel-plate-beach-cottage':'/images/properties/beach-cottage-1.webp',
  'nickel-plate-beach-house':'/images/properties/beach-house-1.webp',
};
const escape=value=>String(value??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const date=value=>new Intl.DateTimeFormat('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));
const email=value=>typeof value==='string'&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const validText=value=>typeof value==='string'&&value.trim().length>0&&value.length<=2500;
export function confirmationConfig(env=process.env){
  if(env.DEFSTAR_CONFIRMATION_EMAIL_ENABLED!=='true')return null;
  try{
    const key=env.RESEND_API_KEY?.trim(),from=env.DEFSTAR_CONFIRMATION_FROM?.trim(),replyTo=env.DEFSTAR_CONFIRMATION_REPLY_TO?.trim();
    const arrival=JSON.parse(env.DEFSTAR_ARRIVAL_INSTRUCTIONS_JSON||'null');
    if(!key||!email(from)||!email(replyTo)||!arrival||!slugs.every(slug=>['address','parking','entry'].every(field=>validText(arrival[slug]?.[field]))))return null;
    const manual=JSON.parse(env.DEFSTAR_HOUSE_MANUAL_JSON||'[]');
    if(!Array.isArray(manual)||!manual.every(item=>validText(item?.title)&&validText(item?.body)))return null;
    const wifiNetwork=env.DEFSTAR_WIFI_NETWORK?.trim(),wifiPassword=env.DEFSTAR_WIFI_PASSWORD;
    if(Boolean(wifiNetwork)!==Boolean(wifiPassword))return null;
    const wifi=wifiNetwork?{network:wifiNetwork,password:wifiPassword}:null;
    let parkingDiagram=null;
    if(env.DEFSTAR_PARKING_IMAGE_PARTS){
      const count=Number(env.DEFSTAR_PARKING_IMAGE_PARTS);
      if(!Number.isInteger(count)||count<1||count>20)return null;
      const parts=Array.from({length:count},(_,i)=>env['DEFSTAR_PARKING_IMAGE_'+String(i+1).padStart(2,'0')]);
      if(parts.some(p=>!p||! /^[A-Za-z0-9+/=]+$/.test(p)))return null;
      const content=parts.join(''),bytes=Buffer.from(content,'base64');
      if(bytes.length<4||bytes.length>800000||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217||bytes.toString('base64')!==content)return null;
      parkingDiagram={content,filename:'defstar-guest-parking.jpg',content_id:'defstar-parking',content_type:'image/jpeg'};
    }
    return {key,from,replyTo,arrival,manual,wifi,parkingDiagram};
  }catch{return null;}
}
export function arrivalConfig(env=process.env){
  const config=confirmationConfig(env);
  if(!config)return null;
  const doorCodes={
    'nickel-plate-beach-cottage':env.DEFSTAR_COTTAGE_DOOR_CODE?.trim()||env.DEFSTAR_FRONT_HOUSE_DOOR_CODE?.trim(),
    'nickel-plate-beach-house':env.DEFSTAR_BACK_HOUSE_DOOR_CODE?.trim(),
  };
  if(!slugs.every(slug=>/^\d{4,10}$/.test(doorCodes[slug]||'')))return null;
  return {...config,doorCodes};
}
// Scheduled arrival delivery must read current owner-managed access codes at send time.
export async function managedArrivalConfig(pool,env=process.env){return arrivalConfig(await managedEnv(pool,env));}
export function confirmationMessage(row,config){return guestMessage(row,config,false);}
export function arrivalMessage(row,config){return guestMessage(row,config,true);}
function guestMessage(row,config,isArrival){
  if(!email(row.recipient)||!photos[row.property_slug]||!config.arrival[row.property_slug])throw Error('Confirmation data incomplete');
  const instructions=config.arrival[row.property_slug],terms=row.terms||{};
  const arrival=terms.arrival||'4:00 PM',departure=terms.departure||'10:00 AM';
  const count=Math.round((Date.parse(row.check_out)-Date.parse(row.check_in))/86400000);
  const summary=[
    ['Reservation number',row.reference],['Property',row.name],
    ['Check-in',date(row.check_in)+' · '+arrival+' Eastern'],
    ['Check-out',date(row.check_out)+' · '+departure+' Eastern'],
    ['Stay',count+' '+(count===1?'night':'nights')+' · '+row.guests+' '+(row.guests===1?'guest':'guests')+' · '+(row.bringing_pets?'Pets included':'No pets')],
  ];
  const charges=[['Nightly lodging',money(row.lodging_cents)]];
  if(row.discount_cents)charges.push(['Discount','−'+money(row.discount_cents)]);
  charges.push(['Cleaning fee',row.cleaning_cents?money(row.cleaning_cents):'Waived']);
  if(row.pet_fee_cents)charges.push(['Pet fee',money(row.pet_fee_cents)]);
  if(Array.isArray(row.tax_snapshot?.items)&&row.tax_snapshot.items.length)for(const item of row.tax_snapshot.items)charges.push([item.name,money(item.cents)]);
  else charges.push(['Lodging taxes',money(row.tax_cents)]);
  charges.push(['Total paid',money(row.amount_cents)]);
  const security=row.security_required_cents?money(row.security_required_cents)+' separate temporary authorization near check-in; planned release 48 hours after checkout, subject to your rental agreement.':'Waived — no separate authorization required.';
  const rules=['Quiet hours: '+(terms.quietHours||'10:00 PM–8:00 AM')+'.','No parties, indoor smoking or vaping. Registered guests only.','Keep shared driveway clear. Keep access instructions private.','At checkout, remove personal belongings, dispose of trash in designated bins, and wash or load used dishes.'];
  if(row.bringing_pets)rules.push('Supervise pets and clean up after them.');
  const pairsToText=pairs=>pairs.map(([k,v])=>k+': '+v).join('\n');
  const arrivalPairs=[['Address',instructions.address]];
  if(validText(instructions.directions))arrivalPairs.push(['Directions',instructions.directions]);
  arrivalPairs.push(['Parking',instructions.parking],['Entry / check-in',instructions.entry]);
  if(isArrival){
    const code=config.doorCodes?.[row.property_slug];
    if(!/^\d{4,10}$/.test(code||''))throw Error('Private door code unavailable');
    arrivalPairs.push(['Your private door code',code],['Using the keypad','Enter your assigned code, then press the lock button to unlock. When leaving, close the door, press the lock button by itself, and confirm the door is locked.']);
  }
  if(validText(instructions.extra))arrivalPairs.push(['Additional information',instructions.extra]);
  const manualPairs=(config.manual||[]).map(item=>[item.title,item.body]);
  const wifiPairs=config.wifi?[['Network',config.wifi.network],['Password',config.wifi.password]]:[];
  const parkingAlt='Parking diagram: blue F1–F3 front house spaces, teal B1–B4 back house spaces, red striped area must remain clear.';
  const guideText=(config.parkingDiagram?'\nParking diagram attached. '+parkingAlt:'')+
    (wifiPairs.length?'\n\nWI-FI\n'+pairsToText(wifiPairs):'')+
    (manualPairs.length?'\n\nHOUSE MANUAL\n'+pairsToText(manualPairs):'');
  const kind=isArrival?'arrival':'confirmation';
  const copy=validateTemplate(kind,config.templates?.[kind]?.copy)||defaultEmailTemplates[kind];
  const personalize=value=>value.replaceAll('{{property}}',()=>String(row.name));
  const {subject,title,intro,bodyNote,closing}=Object.fromEntries(Object.entries(copy).map(([k,v])=>[k,personalize(v)]));
  const text=title+'\n'+intro+'\n\nYOUR STAY\n'+pairsToText(summary)+'\n\n'+(isArrival?'ARRIVAL INSTRUCTIONS\n'+pairsToText(arrivalPairs)+guideText+'\n'+bodyNote:'YOUR ARRIVAL GUIDE\n'+bodyNote)+'\n\nPAYMENT SUMMARY\n'+pairsToText(charges)+'\nSecurity authorization: '+security+'\n\nHOUSE RULES\n'+rules.join('\n')+'\n\n'+closing+'\nDefStar Management · '+origin;
  const table=pairs=>'<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse">'+pairs.map(([k,v])=>'<tr><td style="padding:10px 0;color:#667781;border-bottom:1px solid #e6e8e8;font-size:14px;vertical-align:top;overflow-wrap:anywhere;width:35%">'+escape(k)+'</td><td style="padding:10px 0 10px 12px;color:#14242c;font-size:14px;font-weight:600;border-bottom:1px solid #e6e8e8;overflow-wrap:anywhere;white-space:pre-line">'+escape(v)+'</td></tr>').join('')+'</table>';
  const block=(heading,body)=>'<tr><td style="padding:23px 26px;border-top:1px solid #e6e8e8;background:#fff"><h2 style="margin:0 0 12px;color:#123847;font-size:19px">'+escape(heading)+'</h2>'+body+'</td></tr>';
  const guideHtml=(config.parkingDiagram?'<p style="margin:16px 0 6px;font-weight:bold;font-size:14px">Guest parking diagram</p><img src="cid:defstar-parking" width="548" alt="'+escape(parkingAlt)+'" style="width:100%;height:auto;max-width:548px;display:block;border-radius:8px"><p style="font-size:13px;line-height:1.5;color:#667781">'+escape(parkingAlt)+'</p>':'');
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reservation confirmed</title></head><body style="margin:0;padding:0;background:#f3efe8;font-family:Arial,sans-serif;color:#14242c"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3efe8"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;border-collapse:collapse;background:white"><tr><td style="background:#123847;color:white;padding:26px"><p style="font-size:12px;letter-spacing:1.5px;margin:0 0 14px;font-weight:bold">DEFSTAR MANAGEMENT</p><h1 style="font-size:28px;line-height:1.2;margin:0 0 12px">'+escape(title)+'</h1><p style="margin:0;font-size:16px;line-height:1.5;color:#e5f3ee">'+escape(intro)+'</p></td></tr><tr><td><img width="600" alt="'+escape(row.name)+'" src="'+origin+photos[row.property_slug]+'" style="width:100%;max-width:600px;display:block;height:auto"></td></tr>'+block('Your stay',table(summary))+(isArrival?block('Arrival instructions',table(arrivalPairs)+guideHtml+'<p style="line-height:1.6;color:#667781;font-size:14px;white-space:pre-line">'+escape(bodyNote)+'</p>')+(wifiPairs.length?block('Wi-Fi',table(wifiPairs)):'')+(manualPairs.length?block('House manual',table(manualPairs)):''):block('Before you arrive','<p style="line-height:1.6;font-size:14px">'+escape(bodyNote)+'</p>'))+block('Payment summary',table(charges)+'<p style="line-height:1.6;color:#667781;font-size:14px"><strong>Security authorization:</strong> '+escape(security)+'</p>')+block('House rules & checkout','<ul style="padding-left:18px;font-size:14px;line-height:1.6;color:#475964">'+rules.map(rule=>'<li>'+escape(rule)+'</li>').join('')+'</ul>')+block('Need assistance?','<p style="line-height:1.6;font-size:14px;white-space:pre-line">'+escape(closing).replace('(312) 391-8202','<a href="tel:+13123918202" style="color:#1d6e86">(312) 391-8202</a>')+'</p><a href="'+origin+'" style="color:#1d6e86;font-weight:bold">DefStar Management</a>')+'</table></td></tr></table></body></html>';
  return {from:'DefStar Management <'+config.from+'>',to:[row.recipient],reply_to:config.replyTo,subject,text,html,...(isArrival&&config.parkingDiagram?{attachments:[config.parkingDiagram]}:{})};
}
export function resendSender(config,fetcher=fetch){
  return async(payload,dedupeKey)=>{
    const response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json','Idempotency-Key':dedupeKey},body:JSON.stringify(payload),signal:AbortSignal.timeout(8000)});
    // Do not log provider errors: they can contain private email addresses.
    if(!response.ok)throw Error('Email provider did not accept message');
    const result=await response.json();
    if(typeof result.id!=='string'||!result.id||result.id.length>200)throw Error('Email provider response could not be verified');
    return result.id;
  };
}

// Post-stay marketing copy is separate from transactional confirmation. Never
// claim money was released unless the provider-backed reservation ledger says so.
export function checkoutSecurityMessage(row){
  if(row.security_required_cents===0)return 'Your reservation did not require a separate security authorization, so there is no security hold to release.';
  const amount=Number.isSafeInteger(row.security_required_cents)&&row.security_required_cents>0?money(row.security_required_cents)+' ':'';
  if(row.security_status==='released')return 'Your '+amount+'temporary security authorization has been released. Depending on your card issuer, the pending hold may take additional time to disappear from your account.';
  if(['authorized','release_pending'].includes(row.security_status))return 'Your '+amount+'security authorization is a temporary card hold, not a payment. We ordinarily release it 48 hours after checkout, subject to the rental agreement and property review. Your card issuer may take additional time to remove the pending hold after release.';
  if(['captured','review'].includes(row.security_status))return 'Your security authorization requires individual review. Please contact DefStar for the current status and any applicable details; we cannot confirm a release at this time.';
  return 'If a separate security authorization was placed for your stay, its usual release is 48 hours after checkout, subject to the rental agreement and property review. Its current release status has not been verified. Please contact us with questions about a pending hold.';
}
export function checkoutMessage(row,config){
  if(!email(row.recipient)||!photos[row.property_slug]||!row.reference)throw Error('Checkout email data incomplete');
  const footer=config.marketingFooter;
  // This promotional email is prepared but not scheduled or sent. A future
  // sender must supply the actual business mailing address and recipient opt-out.
  if(!validText(footer?.postalAddress)||!validText(footer?.unsubscribeUrl))throw Error('Marketing footer not configured');
  let unsubscribe;try{unsubscribe=new URL(footer.unsubscribeUrl);if(unsubscribe.protocol!=='https:'||unsubscribe.username||unsubscribe.password)throw Error();}catch{throw Error('Invalid marketing opt-out URL');}
  const copy=validateTemplate('checkout',config.templates?.checkout?.copy)||defaultEmailTemplates.checkout;
  const {subject,title,intro,bodyNote,closing}=Object.fromEntries(Object.entries(copy).map(([k,v])=>[k,v.replaceAll('{{property}}',()=>String(row.name))]));
  const security=checkoutSecurityMessage(row),stay=date(row.check_in)+' – '+date(row.check_out),link=origin+'/properties/';
  const text=title+'\n'+intro+'\n\nYOUR STAY\nReservation: '+row.reference+'\nProperty: '+row.name+'\nDates: '+stay+'\n\nCREDIT CARD SECURITY HOLD\n'+security+'\n\nSTAY WITH US AGAIN\n'+bodyNote+'\nBook direct: '+link+'\n\n'+closing+'\n\nPromotional offer from DefStar Management.\n'+footer.postalAddress+'\nUnsubscribe from marketing emails: '+unsubscribe.href;
  const block=(heading,body)=>'<tr><td style="padding:23px 26px;border-top:1px solid #e6e8e8;background:white"><h2 style="margin:0 0 12px;color:#123847;font-size:19px">'+escape(heading)+'</h2>'+body+'</td></tr>';
  const paragraph=value=>'<p style="font-size:14px;line-height:1.6;color:#14242c;white-space:pre-line;margin:0">'+escape(value)+'</p>';
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(subject)+'</title></head><body style="margin:0;background:#f3efe8;font-family:Arial,sans-serif;color:#14242c"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3efe8"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:white;border-collapse:collapse"><tr><td style="background:#123847;color:white;padding:26px"><p style="font-size:12px;letter-spacing:1.5px;font-weight:bold;margin:0 0 14px">DEFSTAR MANAGEMENT</p><h1 style="font-size:28px;line-height:1.2;margin:0 0 12px">'+escape(title)+'</h1><p style="font-size:16px;line-height:1.5;color:#e5f3ee;white-space:pre-line;margin:0">'+escape(intro)+'</p></td></tr><tr><td><img width="600" alt="'+escape(row.name)+'" src="'+origin+photos[row.property_slug]+'" style="width:100%;height:auto;display:block"></td></tr>'+block('Your stay',paragraph('Reservation: '+row.reference+'\nProperty: '+row.name+'\nDates: '+stay))+block('Credit card security hold',paragraph(security))+block('Stay with us again',paragraph(bodyNote)+'<p style="margin:20px 0 3px"><a href="'+link+'" style="display:inline-block;background:#123847;color:white;text-decoration:none;padding:14px 24px;font-weight:bold;border-radius:6px;line-height:1.4">Book your next stay</a></p>')+block('Until next time',paragraph(closing))+'<tr><td style="padding:20px 26px;background:#f7f7f3;color:#667781;font-size:12px;line-height:1.5">Promotional offer from DefStar Management.<br>'+escape(footer.postalAddress)+'<br><a href="'+escape(unsubscribe.href)+'" style="color:#123847">Unsubscribe from marketing emails</a></td></tr></table></td></tr></table></body></html>';
  return {from:'DefStar Management <'+config.from+'>',to:[row.recipient],reply_to:config.replyTo,subject,text,html};
}
