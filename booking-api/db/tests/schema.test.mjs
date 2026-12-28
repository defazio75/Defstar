import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const db=new PGlite();const sql=await readFile(new URL('../migrations/001_reservations.sql',import.meta.url),'utf8');await db.exec(sql);
const q=async(sql,params=[])=>db.query(sql,params);
const one=async(sql,params=[])=> (await q(sql,params)).rows[0];
const house='nickel-plate-beach-house', cottage='nickel-plate-beach-cottage';
assert.equal((await one('SELECT count(*)::int n FROM defstar.properties')).n,2);
const guest=(await one("INSERT INTO defstar.guests(full_name,email,phone) VALUES ('Test Guest','test@example.invalid','555-0100') RETURNING id")).id;
const promo=(await one("INSERT INTO defstar.promotions(code_digest,label,kind,value,active) VALUES ('fixture-hash','Fixture','percent',10,true) RETURNING id")).id;
async function reservation({property=house,start='2027-06-01',end='2027-06-04',source='direct',state='confirmed',guestCount=2,promotion=null,discount=0,holdExpiry=null}={}){
 return one(`INSERT INTO defstar.reservations(property_slug,guest_id,source,state,check_in,check_out,guests,lodging_cents,cleaning_cents,pet_fee_cents,discount_cents,promotion_id,tax_cents,hold_expires_at)
 VALUES ($1,$2,$3,$4,$5,$6,$7,100000,16500,0,$8,$9,NULL,$10) RETURNING id,security_required_cents,pre_tax_total_cents,total_due_cents,security_release_delay_hours`,[property,guest,source,state,start,end,guestCount,discount,promotion,holdExpiry]);
}
const a=await reservation();assert.equal(a.security_required_cents,25000);assert.equal(a.security_release_delay_hours,48);assert.equal(a.pre_tax_total_cents,116500);assert.equal(a.total_due_cents,null);
assert.equal((await one('SELECT count(*)::int n FROM defstar.reservation_nights WHERE reservation_id=$1',[a.id])).n,3);
await assert.rejects(reservation({start:'2027-06-03',end:'2027-06-05'}),/duplicate key/);
const consecutive=await reservation({start:'2027-06-04',end:'2027-06-06',promotion:promo,discount:10000});assert.equal(consecutive.security_required_cents,0);
const b=await reservation({property:cottage});assert.equal(b.security_required_cents,25000);
await assert.rejects(reservation({property:cottage,start:'2027-06-08',end:'2027-06-10',guestCount:7}),/capacity/);
await q("UPDATE defstar.reservations SET state='cancelled' WHERE id=$1",[a.id]);assert.equal((await one('SELECT count(*)::int n FROM defstar.reservation_nights WHERE reservation_id=$1',[a.id])).n,0);
const owner=await reservation({start:'2027-06-02',end:'2027-06-04',source:'owner'});assert.equal(owner.security_required_cents,0);
const ext=await reservation({start:'2027-06-06',end:'2027-06-07',source:'airbnb'});assert.equal(ext.security_required_cents,0);
const held=await reservation({start:'2027-06-07',end:'2027-06-09',state:'held',holdExpiry:'2027-05-15T12:15Z'});await assert.rejects(reservation({start:'2027-06-08',end:'2027-06-10'}),/duplicate key/);await q("UPDATE defstar.reservations SET state='expired' WHERE id=$1",[held.id]);const replaced=await reservation({start:'2027-06-08',end:'2027-06-10',discount:500});assert.equal(replaced.security_required_cents,25000);
await assert.rejects(q("INSERT INTO defstar.security_authorizations(reservation_id,idempotency_key) VALUES ($1,'discount-no-hold')",[consecutive.id]),/not required/);
await assert.rejects(q("INSERT INTO defstar.security_authorizations(reservation_id,idempotency_key) VALUES ($1,'owner-no-hold')",[owner.id]),/not required/);
const auth=await one("INSERT INTO defstar.security_authorizations(reservation_id,idempotency_key) VALUES ($1,'hold-fixture') RETURNING id,amount_cents",[b.id]);assert.equal(auth.amount_cents,25000);
await assert.rejects(q("INSERT INTO defstar.security_authorizations(reservation_id,idempotency_key) VALUES ($1,'duplicate-hold')",[b.id]),/duplicate key/);
await q("UPDATE defstar.security_authorizations SET status='authorized',stripe_payment_intent_id='pi_fixture',consent_recorded_at='2027-05-31T12:00Z',authorized_at='2027-05-31T12:00Z',capture_before='2027-06-07T12:00Z',checkout_completed_at='2027-06-04T14:00Z',release_not_before='2027-06-06T14:00Z' WHERE id=$1",[auth.id]);
await assert.rejects(q("UPDATE defstar.security_authorizations SET status='released',released_at='2027-06-05T14:00Z' WHERE id=$1",[auth.id]),/check constraint/);
await assert.rejects(q("UPDATE defstar.security_authorizations SET status='captured',captured_cents=25000 WHERE id=$1",[auth.id]),/check constraint/);
await q("UPDATE defstar.security_authorizations SET status='released',released_at='2027-06-06T14:00Z' WHERE id=$1",[auth.id]);
await q("INSERT INTO defstar.payments(reservation_id,provider,kind,status,amount_cents,idempotency_key) VALUES($1,'stripe','full_payment','succeeded',100000,'pay-fixture')",[b.id]);
await assert.rejects(q("INSERT INTO defstar.payments(reservation_id,provider,kind,status,amount_cents,idempotency_key) VALUES($1,'stripe','full_payment','succeeded',100000,'pay-fixture2')",[b.id]),/duplicate key/);
await q("INSERT INTO defstar.email_outbox(reservation_id,notification_type,recipient,dedupe_key) VALUES($1,'owner_confirmation','test@example.invalid','owner-fixture')",[b.id]);await assert.rejects(q("INSERT INTO defstar.email_outbox(reservation_id,notification_type,recipient,dedupe_key) VALUES($1,'owner_confirmation','test@example.invalid','owner-fixture')",[b.id]),/duplicate key/);
await db.close();console.log('PASS PostgreSQL schema: 2 properties, reservation overlap guard, checkout boundary, independent inventory, capacity, cancel/expire, valid promo waiver, owner/external waivers, $250 normal hold, release after 48h, capture review, one full payment, idempotent notification.');
