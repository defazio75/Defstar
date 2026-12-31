// Live runtime only installed after connecting the intended restricted key and
// registering a separate verified webhook. Public checkout stays disabled;
// private operator starts and security jobs require separate release gates.
import {liveStripeConfig,verifyLiveStripeConnection} from './stripe-live-config.mjs';
import {stripeClient} from './stripe.mjs';
import {managedEnv} from './property-settings.mjs';
import {ownerTestConfig,OWNER_TEST_CONFIGURATION} from './owner-live-test.mjs';
import {prepareLodgingTax,manualLodgingTaxQuote} from './live-lodging-tax.mjs';
import {createStripeCheckout} from './db/stripe-checkout.mjs';
import {createSecurityWorker} from './db/security-authorization.mjs';
import {confirmationConfig} from './confirmation-email.mjs';
import {createConfirmationWorker} from './db/confirmation-outbox.mjs';
import {liveRoutes} from './stripe-live-routes.mjs';
export async function prepareLiveRuntime({pool,load,env=process.env,fetcher=fetch}){
  const config=liveStripeConfig(env);
  if(!config)return null;
  const preflight=await verifyLiveStripeConnection(env,{fetcher});
  if(!preflight.connected||!config.webhookConfigured||!env.CHECKOUT_DIGEST_SECRET||env.CHECKOUT_DIGEST_SECRET.length<32)return {preflight,routes:null};
  // A targeted v2 read alone doesn't establish that the key owns the direct merchant account.
  // It suffices for webhook setup and read-only operations, never for money mutations.
  const securityEnabled=config.securityEnabled&&preflight.directAccountVerified===true;
  const ownerTestEnabled=Boolean(config.ownerTest&&preflight.directAccountVerified===true&&preflight.chargesEnabled===true);
  const stripe=stripeClient(config.secret,{fetcher,mode:'live',accountContext:config.accountId,readOnly:!securityEnabled&&!ownerTestEnabled,allowLiveMutations:securityEnabled||ownerTestEnabled});
  const securityStripe=securityEnabled?stripe:stripeClient(config.secret,{fetcher,mode:'live',accountContext:config.accountId,readOnly:true});
  const lodgingTax=preflight.directAccountVerified===true?await prepareLodgingTax({env}):null;
  if(lodgingTax)preflight.lodgingTax=lodgingTax.status;
  // Only an explicitly approved, authenticated operator pilot may start live
  // sessions. Public guest checkout remains disabled.
  const startsEnabled=Boolean(config.privateCheckoutEnabled&&securityEnabled&&preflight.chargesEnabled===true&&lodgingTax?.taxQuote);
  const emailConfig=confirmationConfig(env);
  const confirmationWorker=createConfirmationWorker({pool,config:emailConfig});
  preflight.confirmationEmailConfigured=Boolean(emailConfig);
  const checkout=createStripeCheckout({pool,load,env,stripe,frontendOrigin:'https://defstarmanagement.com',mode:'live',
    taxQuote:ownerTestEnabled?manualLodgingTaxQuote:startsEnabled?lodgingTax.taxQuote:null,paymentConfiguration:ownerTestEnabled?OWNER_TEST_CONFIGURATION:startsEnabled?env.STRIPE_LIVE_PAYMENT_CONFIGURATION:null,ownerTestOnly:ownerTestEnabled,confirmationWorker});
  const security=createSecurityWorker({pool,stripe:securityStripe,mode:'live',extendedAuthorization:env.STRIPE_LIVE_EXTENDED_AUTH_VERIFIED==='true'});
  const routes=liveRoutes({checkout,security,webhookSecret:env.STRIPE_LIVE_WEBHOOK_SECRET,startsEnabled:startsEnabled||ownerTestEnabled,ownerTestOnly:ownerTestEnabled,operatorToken:ownerTestEnabled?config.ownerTest.code:startsEnabled?env.STRIPE_LIVE_OPERATOR_TOKEN:null,
    getOperatorToken:ownerTestEnabled?async()=>ownerTestConfig(await managedEnv(pool,env))?.code:null});
  preflight.privateCheckoutEnabled=startsEnabled;
  preflight.ownerTestEnabled=ownerTestEnabled;
  return {preflight,routes,taxQuote:lodgingTax?.taxQuote??null,reconcile:async()=>{try{await checkout.reconcile();if(securityEnabled)await security.run();}finally{try{await confirmationWorker.run();}catch{console.error('Guest confirmation queue unavailable');}}}};
}
