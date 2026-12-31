import {randomUUID} from 'node:crypto';
import {confirmationMessage,resendSender} from '../confirmation-email.mjs';
import {readEmailTemplates} from '../email-template-copy.mjs';

export async function enqueueConfirmation(client,reservation){
  if(!reservation.email)throw Error('Confirmed reservation email missing');
  await client.query(`INSERT INTO defstar.email_outbox(reservation_id,notification_type,recipient,dedupe_key)
    VALUES($1,'guest_confirmation',$2,$3) ON CONFLICT(dedupe_key) DO NOTHING`,[reservation.id,reservation.email,'guest-confirmation:'+reservation.reference]);
}

export async function confirmationStatus(pool,reservationId){
  const {rows:[row]}=await pool.query("SELECT status,first_attempt_at FROM defstar.email_outbox WHERE reservation_id=$1 AND notification_type='guest_confirmation'",[reservationId]);
  if(!row)return 'not_queued';
  if(row.status==='sent')return 'sent';
  if(row.first_attempt_at&&Date.now()-new Date(row.first_attempt_at).getTime()>=23*3600000)return 'attention';
  return 'pending';
}
export function createConfirmationWorker({pool,config,send=config?resendSender(config):null}){
  async function process(reservationId=null){
    if(!config||!send)return false;
    const client=await pool.connect();
    let job,lease;
    try{
      await client.query('BEGIN');
      // Lock only the outbox row; release before making a network request.
      // A crashed sender can be reclaimed after two minutes. Stop retries
      // before the provider's 24-hour idempotency window can elapse.
      const {rows:[row]}=await client.query(`SELECT o.*,r.reference,r.property_slug,r.check_in::text,r.check_out::text,r.guests,r.bringing_pets,
        r.lodging_cents,r.discount_cents,r.cleaning_cents,r.pet_fee_cents,r.tax_cents,r.security_required_cents,
        p.name,s.amount_cents,s.tax_snapshot,a.terms
        FROM defstar.email_outbox o JOIN defstar.reservations r ON r.id=o.reservation_id
        JOIN defstar.properties p ON p.slug=r.property_slug JOIN defstar.stripe_checkouts s ON s.reservation_id=r.id
        JOIN defstar.reservation_agreements a ON a.reservation_id=r.id
        WHERE o.notification_type='guest_confirmation' AND o.status IN ('pending','failed','sending')
        AND o.next_attempt_at<=now() AND (o.first_attempt_at IS NULL OR o.first_attempt_at>now()-interval '23 hours')
        AND s.provider_mode='live' AND s.state='paid' AND r.state='confirmed'
        AND ($1::uuid IS NULL OR o.reservation_id=$1)
        ORDER BY o.created_at LIMIT 1 FOR UPDATE OF o SKIP LOCKED`,[reservationId]);
      if(!row){await client.query('COMMIT');return false;}
      const payload=row.send_payload||confirmationMessage(row,{...config,templates:await readEmailTemplates(client)});
      lease=randomUUID();job={...row,send_payload:payload};
      await client.query(`UPDATE defstar.email_outbox SET status='sending',attempts=attempts+1,lease_token=$2,
        first_attempt_at=COALESCE(first_attempt_at,now()),next_attempt_at=now()+interval '2 minutes',send_payload=$3
        WHERE id=$1`,[row.id,lease,JSON.stringify(payload)]);
      await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
    finally{client.release();}
    try{
      // The provider receives the exact same frozen request and dedupe key on
      // retries, including after a lost response or interrupted deployment.
      const providerId=await send(job.send_payload,job.dedupe_key);
      await pool.query(`UPDATE defstar.email_outbox SET status='sent',provider_message_id=$3,sent_at=now(),lease_token=NULL
        WHERE id=$1 AND lease_token=$2 AND status='sending'`,[job.id,lease,providerId]);
    }catch{
      await pool.query(`UPDATE defstar.email_outbox SET status='failed',lease_token=NULL,next_attempt_at=now()+interval '5 minutes'
        WHERE id=$1 AND lease_token=$2 AND status='sending'`,[job.id,lease]);
      console.error('Guest confirmation email awaits retry');
    }
    return true;
  }
  async function run(){for(let i=0;i<5;i++){if(!await process())break;}}
  return {configured:Boolean(config&&send),process,run};
}
