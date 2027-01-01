// Production connection preflight. Deliberately read-only: checkout activation,
// tax, security authorization and fulfillment are separate release gates.
import {stripeClient} from './stripe.mjs';
import {ownerTestConfig} from './owner-live-test.mjs';

export function liveStripeConfig(env=process.env){
  const secret=env.STRIPE_LIVE_SECRET_KEY;
  const accountId=env.STRIPE_LIVE_ACCOUNT_ID;
  const webhookSecret=env.STRIPE_LIVE_WEBHOOK_SECRET;
  const publicCheckoutEnabled=env.STRIPE_LIVE_CHECKOUT_ENABLED==='true';
  const privateCheckoutEnabled=env.STRIPE_LIVE_PRIVATE_CHECKOUT_ENABLED==='true';
  const securityEnabled=env.STRIPE_LIVE_SECURITY_ENABLED==='true';
  const ownerTest=ownerTestConfig(env);
  if(ownerTest&&(privateCheckoutEnabled||(!publicCheckoutEnabled&&securityEnabled)||!webhookSecret||!secret||!accountId||(env.CHECKOUT_DIGEST_SECRET||'').length<32))
    throw Error('Owner smoke test must be isolated from general checkout and security mutations, with verified account and webhook configuration');
  if(privateCheckoutEnabled&&(!securityEnabled||env.STRIPE_LIVE_PRIVATE_RELEASE_APPROVED!=='true'||
    env.DEFSTAR_LODGING_TAX_POLICY_VERIFIED!=='true'||env.STRIPE_LIVE_PAYMENT_CONFIGURATION_VERIFIED!=='true'||
    !/^pmc_[A-Za-z0-9]+$/.test(env.STRIPE_LIVE_PAYMENT_CONFIGURATION||'')||
    (env.STRIPE_LIVE_OPERATOR_TOKEN||'').length<32||!webhookSecret||
    (env.CHECKOUT_DIGEST_SECRET||'').length<32))throw Error('Private checkout requires approved release, taxes, security scheduling, payment configuration, and operator access');
  if(publicCheckoutEnabled&&(privateCheckoutEnabled||!securityEnabled||env.STRIPE_LIVE_PUBLIC_RELEASE_APPROVED!=='true'||
    env.DEFSTAR_LODGING_TAX_POLICY_VERIFIED!=='true'||env.STRIPE_LIVE_PAYMENT_CONFIGURATION_VERIFIED!=='true'||
    !/^pmc_[A-Za-z0-9]+$/.test(env.STRIPE_LIVE_PAYMENT_CONFIGURATION||'')||!webhookSecret||
    (env.CHECKOUT_DIGEST_SECRET||'').length<32||env.DEFSTAR_CONFIRMATION_EMAIL_ENABLED!=='true'||env.DEFSTAR_SCHEDULED_EMAIL_ENABLED!=='true'))
    throw Error('Public checkout blocked pending release approval, taxes, security scheduling, Stripe payment configuration and guest email verification');
  if(securityEnabled&&(env.STRIPE_LIVE_SECURITY_RELEASE_APPROVED!=='true'||env.STRIPE_LIVE_SCHEDULER_VERIFIED!=='true'||!webhookSecret))throw Error('Security authorization activation requires reviewed release and durable scheduling');
  if(!secret&&!accountId&&!webhookSecret&&!securityEnabled)return null;
  if(!secret||!/^rk_live_[A-Za-z0-9]+$/.test(secret))throw Error('A restricted live Stripe key is required');
  if(!/^acct_[A-Za-z0-9]+$/.test(accountId||''))throw Error('The intended live Stripe account ID is required');
  if(webhookSecret&&!/^whsec_[A-Za-z0-9]+$/.test(webhookSecret))throw Error('Invalid live endpoint signing secret');
  return {secret,accountId,webhookConfigured:Boolean(webhookSecret),securityEnabled,privateCheckoutEnabled,publicCheckoutEnabled,ownerTest};
}

export async function verifyLiveStripeConnection(env=process.env,{fetcher=fetch}={}){
  const config=liveStripeConfig(env);
  if(!config)return {configured:false,connected:false,checkoutEnabled:false};
  const stripe=stripeClient(config.secret,{fetcher,mode:'live',accountContext:config.accountId,readOnly:true});
  let account;
  try{account=await stripe.account();}
  catch(error){
    // Restricted Accounts v2 permission may not authorize GET /v1/account.
    // Never fall back on an invalid key, mode error or mismatched v1 identity.
    if(![403,404].includes(error.stripeStatus))throw error;
    const v2=await stripe.accountV2(config.accountId);
    if(v2.object!=='v2.core.account'||v2.id!==config.accountId||v2.livemode!==true||v2.closed===true)throw Error('Target Stripe account could not be verified');
    const caps=v2.configuration?.merchant?.capabilities;
    return {configured:true,connected:true,checkoutEnabled:false,directAccountVerified:false,
      chargesEnabled:caps?.card_payments?.status?caps.card_payments.status==='active':null,
      payoutsEnabled:caps?.stripe_balance?.payouts?.status?caps.stripe_balance.payouts.status==='active':null,
      webhookConfigured:config.webhookConfigured};
  }
  if(account.object!=='account'||account.id!==config.accountId)throw Error('Stripe key belongs to the wrong account');
  return {configured:true,connected:true,checkoutEnabled:false,directAccountVerified:true,chargesEnabled:account.charges_enabled===true,
    payoutsEnabled:account.payouts_enabled===true,webhookConfigured:config.webhookConfigured};
}
