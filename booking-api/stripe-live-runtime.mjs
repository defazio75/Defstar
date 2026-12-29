// Live runtime only installed after connecting the intended restricted key and
// registering a separate verified webhook. No tax or public guest provider
// is configured here, so checkout starts remain disabled. Security jobs may
// be enabled separately only with explicit reviewed scheduler flags.
import {liveStripeConfig,verifyLiveStripeConnection} from './stripe-live-config.mjs';
import {stripeClient} from './stripe.mjs';
import {createStripeCheckout} from './db/stripe-checkout.mjs';
import {createSecurityWorker} from './db/security-authorization.mjs';
import {liveRoutes} from './stripe-live-routes.mjs';
export async function prepareLiveRuntime({pool,load,env=process.env,fetcher=fetch}){
  const config=liveStripeConfig(env);
  if(!config)return null;
  const preflight=await verifyLiveStripeConnection(env,{fetcher});
  if(!preflight.connected||!config.webhookConfigured||!env.CHECKOUT_DIGEST_SECRET||env.CHECKOUT_DIGEST_SECRET.length<32)return {preflight,routes:null};
  // A targeted v2 read alone doesn't establish that the key owns the direct merchant account.
  // It suffices for webhook setup and read-only operations, never for money mutations.
  const securityEnabled=config.securityEnabled&&preflight.directAccountVerified===true;
  const stripe=stripeClient(config.secret,{fetcher,mode:'live',accountContext:config.accountId,readOnly:!securityEnabled,allowLiveMutations:securityEnabled});
  const checkout=createStripeCheckout({pool,load,env,stripe,frontendOrigin:'https://defstarmanagement.com',mode:'live'});
  const security=createSecurityWorker({pool,stripe,mode:'live',extendedAuthorization:env.STRIPE_LIVE_EXTENDED_AUTH_VERIFIED==='true'});
  const routes=liveRoutes({checkout,security,webhookSecret:env.STRIPE_LIVE_WEBHOOK_SECRET});
  return {preflight,routes,reconcile:async()=>{await checkout.reconcile();if(securityEnabled)await security.run();}};
}
