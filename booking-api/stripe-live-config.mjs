// Production connection preflight. Deliberately read-only: checkout activation,
// tax, security authorization and fulfillment are separate release gates.
import {stripeClient} from './stripe.mjs';

export function liveStripeConfig(env=process.env){
  const secret=env.STRIPE_LIVE_SECRET_KEY;
  const accountId=env.STRIPE_LIVE_ACCOUNT_ID;
  const webhookSecret=env.STRIPE_LIVE_WEBHOOK_SECRET;
  if(env.STRIPE_LIVE_CHECKOUT_ENABLED==='true')throw Error('Live checkout requires verified taxes, public guest verification and release approval; payment activation is blocked');
  const securityEnabled=env.STRIPE_LIVE_SECURITY_ENABLED==='true';
  if(securityEnabled&&(env.STRIPE_LIVE_SECURITY_RELEASE_APPROVED!=='true'||env.STRIPE_LIVE_SCHEDULER_VERIFIED!=='true'||!webhookSecret))throw Error('Security authorization activation requires reviewed release and durable scheduling');
  if(!secret&&!accountId&&!webhookSecret&&!securityEnabled)return null;
  if(!secret||!/^rk_live_[A-Za-z0-9]+$/.test(secret))throw Error('A restricted live Stripe key is required');
  if(!/^acct_[A-Za-z0-9]+$/.test(accountId||''))throw Error('The intended live Stripe account ID is required');
  if(webhookSecret&&!/^whsec_[A-Za-z0-9]+$/.test(webhookSecret))throw Error('Invalid live endpoint signing secret');
  return {secret,accountId,webhookConfigured:Boolean(webhookSecret),securityEnabled};
}

export async function verifyLiveStripeConnection(env=process.env,{fetcher=fetch}={}){
  const config=liveStripeConfig(env);
  if(!config)return {configured:false,connected:false,checkoutEnabled:false};
  const stripe=stripeClient(config.secret,{fetcher,mode:'live',readOnly:true});
  const account=await stripe.account();
  if(account.object!=='account'||account.id!==config.accountId)throw Error('Stripe key belongs to the wrong account');
  return {configured:true,connected:true,checkoutEnabled:false,chargesEnabled:account.charges_enabled===true,
    payoutsEnabled:account.payouts_enabled===true,webhookConfigured:config.webhookConfigured};
}
