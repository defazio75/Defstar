import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {migrate} from '../migrate.mjs';

// Match the pg driver's simple-query behavior for multi-statement migrations;
// PGlite's prepared query deliberately rejects multiple statements.
test('additive migration upgrades the existing database and can safely run repeatedly',async()=>{
 const db=new PGlite();
 try{
  const initial=await readFile(new URL('../migrations/001_reservations.sql',import.meta.url),'utf8');
  await db.exec(initial);
  await db.exec('CREATE TABLE defstar.schema_migrations(version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  await db.query('INSERT INTO defstar.schema_migrations(version,checksum) VALUES($1,$2)',['001_reservations.sql',createHash('sha256').update(initial).digest('hex')]);
  const {rows:[existing]}=await db.query("INSERT INTO defstar.reservations(property_slug,state,source,check_in,check_out) VALUES('nickel-plate-beach-house','confirmed','airbnb','2027-02-01','2027-02-03') RETURNING id");
  const adapter={query:(sql,params)=>params===undefined&&(/^(CREATE SCHEMA|--)/.test(sql.trim()))?db.exec(sql):db.query(sql,params)};
  await migrate(adapter);await migrate(adapter);
  const {rows}=await db.query('SELECT version FROM defstar.schema_migrations ORDER BY version');
  assert.deepEqual(rows.map(row=>row.version),['001_reservations.sql','002_checkout_holds.sql','003_stripe_checkout.sql','004_live_stripe.sql','005_confirmation_email.sql','006_admin_dashboard.sql','007_cleaner_operations.sql','008_email_templates.sql','009_checkout_email_template.sql','010_property_details.sql','011_public_checkout.sql','012_scheduled_guest_email.sql']);
  assert.equal((await db.query('SELECT state FROM defstar.reservations WHERE id=$1',[existing.id])).rows[0].state,'confirmed');
  assert.equal((await db.query('SELECT count(*)::int n FROM defstar.reservation_nights WHERE reservation_id=$1',[existing.id])).rows[0].n,2);
  assert.equal((await db.query('SELECT count(*)::int n FROM defstar.reservation_agreements')).rows[0].n,0);
 }finally{await db.close();}
});
