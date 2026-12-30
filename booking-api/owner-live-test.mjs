// One-use owner smoke test. This is not a general coupon or public checkout
// approval. Only the cottage, one night, no pets, a $1.00 tax-inclusive total.
import {createHash,timingSafeEqual} from 'node:crypto';
import {nextDay} from '../data/stay-dates.mjs';
const hash=value=>createHash('sha256').update(value).digest();
export const OWNER_TEST_CONFIGURATION='default_owner_test';
export const OWNER_TEST_SLUG='nickel-plate-beach-cottage';
export const OWNER_TEST_LODGING_CENTS=93;
export function ownerTestConfig(env=process.env){
  if(env.STRIPE_LIVE_OWNER_TEST_ENABLED!=='true')return null;
  const code=env.STRIPE_LIVE_OWNER_TEST_CODE||'';
  const email=(env.STRIPE_LIVE_OWNER_TEST_EMAIL||'').trim().toLowerCase();
  const expires=Date.parse(env.STRIPE_LIVE_OWNER_TEST_EXPIRES_AT||'');
  if(!/^OWNERTEST-[A-F0-9]{32,48}$/.test(code)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!Number.isFinite(expires))
    throw Error('Owner live test requires a strong one-use code, owner email and expiry');
  return {code,email,expires};
}
export function ownerTestCodeMatches(config,raw){
  if(!config||typeof raw!=='string'||raw.length>64)return false;
  return timingSafeEqual(hash(raw.trim().toUpperCase()),hash(config.code));
}
export function ownerTestEligible(config,{slug,start,end,bringingPets,code},now=Date.now()){
  return Boolean(config&&now<=config.expires&&slug===OWNER_TEST_SLUG&&typeof start==='string'&&
    /^\d{4}-\d{2}-\d{2}$/.test(start)&&end===nextDay(start)&&bringingPets===false&&ownerTestCodeMatches(config,code));
}
