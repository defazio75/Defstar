// Authorized operator amendments are separate from the original Stripe
// payment, immutable acceptance, and quoted nightly-price snapshots.
import {properties} from './rates.mjs';
import {nextDay,nightsBetween} from '../data/stay-dates.mjs';
import {propertyToday} from '../data/booking-dates.mjs';
import {expireHolds} from './db/inventory.mjs';
const fail=(status,message)=>{throw Object.assign(Error(message),{status});};
const activeAuth=new Set(['authorizing','authorized','review','release_pending','capture_pending']);
const validRef=v=>typeof v==='string'&&/^DS-[A-F0-9]{32}$/.test(v);
const clean=(value,max)=>typeof value==='string'&&value.trim().length<=max?value.trim():null;
const overlap=(a,start,end)=>a.start<end&&a.end>start;
function versionMatch(row,input){if(typeof input.version!=='string'||row.version!==input.version)fail(409,'This reservation changed. Refresh before editing.');}
async function getLocked(client,reference){
  const {rows:[p]}=await client.query('SELECT property_slug FROM defstar.reservations WHERE reference=$1',[reference]);
  if(!p)fail(404,'Reservation not found.');
  await client.query('SELECT slug FROM defstar.properties WHERE slug=$1 FOR UPDATE',[p.property_slug]);
  const {rows:[row]}=await client.query(`SELECT r.id,r.reference,r.property_slug,r.source,r.state,r.guest_id,r.check_in::text,r.check_out::text,r.guests,r.updated_at::text AS version,r.internal_notes,
    g.full_name AS guest_name,g.email AS guest_email,g.phone AS guest_phone
    FROM defstar.reservations r LEFT JOIN defstar.guests g ON g.id=r.guest_id WHERE r.reference=$1 FOR UPDATE OF r`,[reference]);
  if(!row||row.property_slug!==p.property_slug)fail(409,'Reservation changed. Refresh and retry.');
  return row;
}
async function audit(client,row,type,details){
  await client.query("INSERT INTO defstar.reservation_events(reservation_id,event_type,actor,details) VALUES($1,$2,'shared-dashboard',$3::jsonb)",[row.id,type,JSON.stringify(details)]);
}
async function transaction(pool,fn){
  const client=await pool.connect();
  try{await client.query('BEGIN');const out=await fn(client);await client.query('COMMIT');return out;}
  catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}finally{client.release();}
}
export function reservationAdmin({pool,load,now=()=>Date.now()}){
  async function edit(input){
    if(!validRef(input.reference))fail(400,'Invalid reservation.');
    const name=clean(input.name,200),email=clean(input.email,320),phone=clean(input.phone,50),notes=clean(input.notes,1000),reason=clean(input.reason,300);
    if(name===null||email===null||phone===null||notes===null||!reason||(!name&&(email||phone))||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))fail(400,'Enter valid guest details and an amendment reason.');
    const {rows:[before]}=await pool.query('SELECT property_slug,check_in::text,check_out::text FROM defstar.reservations WHERE reference=$1',[input.reference]);
    if(!before)fail(404,'Reservation not found.');
    const shifting=input.start!==before.check_in||input.end!==before.check_out;
    let feed=null;
    if(shifting){
      if(!Object.hasOwn(properties,before.property_slug)||!nextDay(input.start)||!nextDay(input.end)||nightsBetween(input.start,input.end)!==nightsBetween(before.check_in,before.check_out)||input.start<propertyToday(new Date(now()))||input.agreed!==true)fail(400,'Date changes must retain the same number of nights, use future dates and have guest approval.');
      feed=await load(properties[before.property_slug],{fresh:true});
      if(!feed||!Array.isArray(feed.ranges)||feed.ranges.some(r=>overlap(r,input.start,input.end)))fail(409,'The requested dates are blocked on Airbnb or its availability is unverified.');
    }
    return transaction(pool,async client=>{
      const row=await getLocked(client,input.reference);versionMatch(row,input);
      if(!['confirmed','checked_in','checked_out','cancelled'].includes(row.state))fail(409,'This reservation is not editable while payment is pending.');
      const guests=input.guests==null?null:Number(input.guests);
      if(guests!==null&&(!Number.isInteger(guests)||guests<1||guests>properties[row.property_slug].capacity))fail(400,'Guest count exceeds this property’s capacity.');
      if(!['airbnb','vrbo','booking_com','owner'].includes(row.source)&&(!name||guests===null))fail(400,'A direct reservation requires a guest name and guest count.');
      const contactChanged=(name!==(row.guest_name||'')||email!==(row.guest_email||'')||phone!==(row.guest_phone||''));
      const guestCountChanged=guests!==row.guests;
      if(guestCountChanged&&(row.state!=='confirmed'||input.agreed!==true))fail(409,'Guest-count changes require approval on a confirmed reservation.');
      if(shifting){
        if(row.state!=='confirmed'||!['direct','phone','manual','owner'].includes(row.source)||row.check_in<propertyToday(new Date(now())))fail(409,'Only upcoming confirmed local reservations can be moved.');
        const {rows:[clock]}=await client.query('SELECT clock_timestamp() AS now');
        const age=new Date(clock.now).getTime()-feed.time;
        if(!Number.isFinite(age)||age>30000||age< -5000)fail(409,'Availability could not be verified. Retry.');
        const {rows:auth}=await client.query('SELECT status FROM defstar.security_authorizations WHERE reservation_id=$1 FOR UPDATE',[row.id]);
        if(auth.some(a=>['scheduled','authorizing','authorized','review','release_pending','capture_pending'].includes(a.status)))fail(409,'Resolve the security authorization before changing dates.');
        await expireHolds(client,row.property_slug);
        const {rows:[conflict]}=await client.query(`SELECT (EXISTS(SELECT 1 FROM defstar.reservation_nights n JOIN defstar.reservations r ON r.id=n.reservation_id
          WHERE n.property_slug=$1 AND n.night>=$2::date AND n.night<$3::date AND r.id<>$4 AND
          (r.state IN ('confirmed','checked_in','checked_out') OR (r.state='held' AND (r.hold_expires_at>clock_timestamp() OR EXISTS(SELECT 1 FROM defstar.stripe_checkouts s WHERE s.reservation_id=r.id)))))
          OR EXISTS(SELECT 1 FROM defstar.external_calendar_blocks b WHERE b.property_slug=$1 AND b.source<>'airbnb' AND b.start_date<$3::date AND b.end_date>$2::date)) AS blocked`,[row.property_slug,input.start,input.end,row.id]);
        if(conflict.blocked)fail(409,'The requested dates overlap another reservation or block.');
      }
      // Never rewrite a frozen email delivery payload or send a stale retry.
      if(contactChanged||shifting||guestCountChanged){
        const {rows:outbox}=await client.query("SELECT status,first_attempt_at FROM defstar.email_outbox WHERE reservation_id=$1 AND notification_type='guest_confirmation' FOR UPDATE",[row.id]);
        if(outbox.some(o=>o.status!=='sent'&&o.first_attempt_at))fail(409,'Resolve the previous confirmation email delivery before changing guest or stay details.');
        if(contactChanged&&outbox.some(o=>o.status!=='sent')&&!email)fail(400,'A pending confirmation requires a valid email address.');
        if(contactChanged&&email)await client.query("UPDATE defstar.email_outbox SET recipient=$2 WHERE reservation_id=$1 AND notification_type='guest_confirmation' AND first_attempt_at IS NULL AND status='pending'",[row.id,email]);
      }
      let guestId=row.guest_id;
      if(contactChanged){
        if(name){const {rows:[guest]}=await client.query('INSERT INTO defstar.guests(full_name,email,phone) VALUES($1,$2,$3) RETURNING id',[name,email||null,phone||null]);guestId=guest.id;}
        else guestId=null;
      }
      await client.query(`UPDATE defstar.reservations SET guest_id=$2,guests=$3,internal_notes=$4,check_in=$5,check_out=$6,updated_at=clock_timestamp() WHERE id=$1`,
        [row.id,guestId,guests,notes||null,shifting?input.start:row.check_in,shifting?input.end:row.check_out]);
      await audit(client,row,'admin_reservation_amended',{reason,contactChanged,guestCountChanged,notesChanged:notes!==(row.internal_notes||''),...(shifting?{oldStart:row.check_in,oldEnd:row.check_out,newStart:input.start,newEnd:input.end,originalPricingPreserved:true}:{}),...(guestCountChanged?{oldGuests:row.guests,newGuests:guests}:{}),guestApproval:input.agreed===true});
      return {ok:true};
    });
  }
  async function cancel(input){
    const reason=clean(input.reason,300);
    if(!validRef(input.reference)||!reason||input.manualRefundAcknowledged!==true)fail(400,'Confirm the cancellation reason and separate Stripe refund handling.');
    return transaction(pool,async client=>{
      const row=await getLocked(client,input.reference);versionMatch(row,input);
      if(row.state!=='confirmed'||row.check_out<=propertyToday(new Date(now())))fail(409,'Only upcoming confirmed reservations can be cancelled here.');
      if(!['direct','phone','manual','owner'].includes(row.source))fail(409,'Cancel external reservations on their original booking channel.');
      const {rows:checkouts}=await client.query('SELECT state FROM defstar.stripe_checkouts WHERE reservation_id=$1 FOR UPDATE',[row.id]);
      if(checkouts.some(s=>!['paid','expired'].includes(s.state)))fail(409,'Payment is unresolved. Reconcile Stripe first.');
      const {rows:auth}=await client.query('SELECT id,status,stripe_payment_intent_id FROM defstar.security_authorizations WHERE reservation_id=$1 FOR UPDATE',[row.id]);
      if(auth.some(a=>activeAuth.has(a.status)||a.stripe_payment_intent_id&&!['released','expired','captured'].includes(a.status)))fail(409,'Resolve the outstanding security authorization in Stripe before cancelling.');
      await client.query("UPDATE defstar.security_authorizations SET status='failed',review_reason='Reservation cancelled before authorization.' WHERE reservation_id=$1 AND status='scheduled' AND stripe_payment_intent_id IS NULL",[row.id]);
      await client.query("UPDATE defstar.reservations SET state='cancelled',updated_at=clock_timestamp() WHERE id=$1",[row.id]);
      await audit(client,row,'admin_reservation_cancelled',{reason,manualRefundAcknowledged:true,refundIssuedByDashboard:false,oldState:row.state});
      return {ok:true};
    });
  }
  return {edit,cancel};
}
