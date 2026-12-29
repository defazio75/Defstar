// Separate entrypoint by design. Never run against the production reservation DB.
import {initializeReservationDatabase} from './db/runtime.mjs';
import {createStripeCheckout} from './db/stripe-checkout.mjs';
import {localAvailability} from './db/inventory.mjs';
import {stripeClient} from './stripe.mjs';
import {previewRoutes} from './stripe-preview-routes.mjs';
import {createServer} from './server.mjs';

const env=process.env;
if(env.DATABASE_URL)throw Error('Production DATABASE_URL must not be present in Stripe preview');
const database=new URL(env.STRIPE_TEST_DATABASE_URL||'');
if(!['postgres:','postgresql:'].includes(database.protocol)||!/^\/defstar_stripe_test(?:_[a-z0-9]+)?$/.test(database.pathname))throw Error('Dedicated defstar_stripe_test database required');
const frontend=new URL(env.STRIPE_TEST_FRONTEND_URL||'');
if(frontend.origin!==env.STRIPE_TEST_FRONTEND_URL||frontend.username||frontend.password||
    ['defstarmanagement.com','www.defstarmanagement.com'].includes(frontend.hostname)||
    (frontend.protocol!=='https:'&&!(frontend.protocol==='http:'&&['localhost','127.0.0.1'].includes(frontend.hostname))))throw Error('Dedicated non-production frontend origin required');
if(!env.CHECKOUT_DIGEST_SECRET||env.CHECKOUT_DIGEST_SECRET.length<32)throw Error('Stable test checkout digest secret required');
const stripe=stripeClient(env.STRIPE_TEST_SECRET_KEY);
if(!env.STRIPE_TEST_ACCESS_TOKEN||env.STRIPE_TEST_ACCESS_TOKEN.length<32||!env.STRIPE_TEST_WEBHOOK_SECRET?.startsWith('whsec_'))throw Error('Test checkout access and webhook secrets required');
const pool=await initializeReservationDatabase(database.href);
// Synthetic dates only. Do not read real Airbnb feeds or send any test emails.
const load=async()=>({ranges:[],time:Date.now()});
const checkout=createStripeCheckout({pool,load,env,stripe,frontendOrigin:frontend.origin});
const preview=previewRoutes({checkout,origin:frontend.origin,accessToken:env.STRIPE_TEST_ACCESS_TOKEN,webhookSecret:env.STRIPE_TEST_WEBHOOK_SECRET});
const server=createServer({load,readLocal:(slug,start,end)=>localAvailability(pool,slug,start,end),preview,env});
server.listen(Number(env.PORT)||10000,'0.0.0.0');
let reconciling=false;
const timer=setInterval(async()=>{if(reconciling)return;reconciling=true;try{await checkout.reconcile();}catch{console.error('Test checkout reconciliation unavailable');}finally{reconciling=false;}},60000);
process.on('SIGTERM',()=>{clearInterval(timer);server.close(()=>pool.end());});
