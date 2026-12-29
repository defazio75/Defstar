// Public calendar data comprises dates only. The current Airbnb feed is loaded
// separately; stored Airbnb blocks are not used as an indefinitely stale source.
export async function localAvailability(db,slug,start,end) {
  const {rows}=await db.query(`
    SELECT n.night::text AS "start",(n.night+1)::text AS "end"
    FROM defstar.reservation_nights n
    JOIN defstar.reservations r ON r.id=n.reservation_id
    WHERE n.property_slug=$1 AND n.night >= $2::date AND n.night < $3::date
      AND (r.state IN ('confirmed','checked_in','checked_out')
        OR (r.state='held' AND (r.hold_expires_at>clock_timestamp() OR EXISTS (
          SELECT 1 FROM defstar.stripe_checkouts s WHERE s.reservation_id=r.id))))
    UNION
    SELECT start_date::text AS "start",end_date::text AS "end"
    FROM defstar.external_calendar_blocks
    WHERE property_slug=$1 AND source<>'airbnb'
      AND start_date<$3::date AND end_date>$2::date
    ORDER BY 1,2
  `,[slug,start,end]);
  return rows;
}

// Caller must lock the corresponding property row within its transaction.
// Stripe-managed holds are never expired here; the provider may still accept
// payment or a webhook may be delayed.
export async function expireHolds(client,slug) {
  const {rows}=await client.query(`
    UPDATE defstar.reservations SET state='expired',updated_at=clock_timestamp()
    WHERE property_slug=$1 AND state='held' AND hold_expires_at<=clock_timestamp()
      AND NOT EXISTS (SELECT 1 FROM defstar.stripe_checkouts s WHERE s.reservation_id=reservations.id)
    RETURNING id
  `,[slug]);
  for(const {id} of rows)await client.query(
    "INSERT INTO defstar.reservation_events(reservation_id,event_type,actor) VALUES($1,'checkout_hold_expired','system')",[id]);
  return rows.length;
}
