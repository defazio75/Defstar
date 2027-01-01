import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { propertyToday, sixMonthLimit } from '../data/booking-dates.mjs';
import { nextDay } from '../data/stay-dates.mjs';
import { properties, nightlyRate, propertyFees } from './rates.mjs';
import { createCalendarLoader, isBlocked } from './ical.mjs';
import { localAvailability } from './db/inventory.mjs';
import { buildQuote } from './quote.mjs';
import {createAdminRoutes} from './admin-routes.mjs';
import {managedEnv,ownerTestUsed} from './property-settings.mjs';
import {ownerTestConfig,ownerTestCodeMatches} from './owner-live-test.mjs';
import {verifyCalendarPath,exportCalendar} from './calendar-export.mjs';
const origins=new Set(['https://defstarmanagement.com','https://www.defstarmanagement.com']);
export function createServer({load=createCalendarLoader(),readLocal=async()=>[],todayFn=propertyToday,env=process.env,preview=null,getLiveRoutes=()=>null,getOptout=()=>null,getAdminRoutes=()=>null,getExportPool=()=>null,requireManagedSettings=false}={}) {
  // Merge date-only inventory sources. A failure in either source makes
  // availability unverified, not open; quotes can still estimate pricing.
  async function combinedCalendar(slug,property,today,limit) {
    const [calendar,local]=await Promise.all([load(property),readLocal(slug,today,limit).catch(()=>null)]);
    if(!calendar||!Array.isArray(local))return null;
    return {time:calendar.time,ranges:[...calendar.ranges,...local]};
  }
  return http.createServer(async(req,res)=>{
    const origin=req.headers.origin;
    const allowed=preview?origin===preview.origin:(origins.has(origin)||origin===env.DEV_ALLOWED_ORIGIN);
    if(origin && allowed) {res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    try {
      const url=new URL(req.url,'http://localhost');
      if(req.method==='GET' && url.pathname==='/healthz') return send(200,{ok:true});
      if(!preview&&url.pathname==='/v1/email/unsubscribe'){
        const optout=getOptout(),token=url.searchParams.get('token');
        if(!optout?.valid(token))return send(400,{error:'Invalid or unavailable unsubscribe link.'});
        const html=(message,form='')=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'});res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DefStar email preferences</title><h1>DefStar email preferences</h1><p>'+message+'</p>'+form+'</html>');};
        if(req.method==='GET')return html('Unsubscribe from promotional emails. You will still receive essential communications about your reservations.','<form method="post" action="/v1/email/unsubscribe?token='+token+'"><button type="submit">Unsubscribe</button></form>');
        if(req.method==='POST'){if(origin&&origin!=='https://defstar-booking-api.onrender.com')return send(403,{error:'Origin not allowed'});await optout.unsubscribe(token);return html('You have been unsubscribed from promotional emails.');}
        return send(405,{error:'Method not allowed'});
      }
      if(origin && !allowed) return send(403,{error:'Origin not allowed'});
      if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');res.writeHead(204);return res.end();}
      if(!preview && url.pathname.startsWith('/v1/ical/')){
        const slug=verifyCalendarPath(url.pathname,env);
        if(!slug)return send(404,{error:'Calendar not found'});
        if(!['GET','HEAD'].includes(req.method))return send(405,{error:'Method not allowed'});
        // Never return an empty availability feed because the DB is starting
        // or temporarily unavailable: consumers must treat a 503 as failure.
        const pool=getExportPool();
        if(!pool){res.setHeader('Retry-After','30');return send(503,{error:'Calendar temporarily unavailable'});}
        const calendar=await exportCalendar(pool,slug,todayFn());
        res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="defstar-availability.ics"','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'});
        return res.end(req.method==='HEAD'?undefined:calendar);
      }
      if(preview && url.pathname.startsWith('/v1/stripe-test/'))return await preview.handle(req,url,send);
      if(!preview && url.pathname.startsWith('/v1/admin/')){const admin=getAdminRoutes();return admin?await admin.handle(req,url,send):send(503,{error:'Dashboard is not configured or is starting. Please try again.'});}
      if(!preview && url.pathname.startsWith('/v1/stripe-live/')){const live=getLiveRoutes();return live?await live.handle(req,url,send):req.method==='GET'&&url.pathname==='/v1/stripe-live/availability'?send(200,{mode:'disabled'}):send(503,{error:'Live Stripe is not configured'});}
      const match=/^\/v1\/properties\/([a-z-]+)\/(calendar|quote)$/.exec(url.pathname);
      if(!match || !Object.hasOwn(properties,match[1]))return send(404,{error:'Not found'});
      const [,slug,action]=match;const property=properties[slug]; const today=todayFn();const limit=sixMonthLimit(today);
      if(req.method==='GET' && action==='calendar') {
        const calendar=await combinedCalendar(slug,property,today,limit); const days=[];
        for(let date=today;date<limit;date=nextDay(date))days.push({date,cents:nightlyRate(property,date),blocked:calendar?isBlocked(calendar.ranges,date):null});
        return send(200,{slug,today,limit,days,...propertyFees(property),taxesIncluded:false,availability:calendar?'synced':'unverified',syncedAt:calendar?new Date(calendar.time).toISOString():null,currency:'USD',canBook:false});
      }
      if(req.method==='POST' && action==='quote') {
        let body='';for await(const chunk of req){body+=chunk;if(body.length>2048)return send(413,{error:'Request too large'});}
        let input;try{input=JSON.parse(body);}catch{return send(400,{error:'Invalid request'});}
        if(!input || typeof input!=='object')return send(400,{error:'Invalid request'});
        const calendar=await combinedCalendar(slug,property,today,limit);
        const pool=getExportPool();
        if(requireManagedSettings&&!pool&&input.code)return send(503,{error:'Discounts temporarily unavailable. Please try again.'});
        const pricingEnv=pool&&input.code?await managedEnv(pool,env):env;
        let owner=null;try{owner=ownerTestConfig(pricingEnv);}catch{}
        if(pool&&ownerTestCodeMatches(owner,input.code)&&await ownerTestUsed(pool,pricingEnv,owner))return send(400,{error:'This one-use owner test code has already been used.'});
        const quote=buildQuote({slug,property,start:input.start,end:input.end,guests:input.guests,bringingPets:input.bringingPets,code:input.code,today,calendar,env:pricingEnv});
        return send(quote.error?400:200,quote);
      }
      return send(405,{error:'Method not allowed'});
    } catch {if(!res.headersSent)send(503,{error:'Booking information is temporarily unavailable'});else res.end();}
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
 let pool, retryTimer, liveRuntime, adminRoutes, reconcileTimer, reconciling=false, stopping=false;
 const load=createCalendarLoader();
 // Keep the read-only public API available while initializing. If the local
 // inventory database is unavailable, do not advertise any night as verified.
 const server=createServer({load,requireManagedSettings:true,getLiveRoutes:()=>liveRuntime?.routes,getOptout:()=>liveRuntime?.optout,getAdminRoutes:()=>adminRoutes,getExportPool:()=>pool,readLocal:async(slug,start,end)=>pool?localAvailability(pool,slug,start,end):null});
 server.listen(Number(process.env.PORT)||10000,'0.0.0.0');
 async function initialize(){
   if(stopping||!process.env.DATABASE_URL)return;
   try{
     const {initializeReservationDatabase}=await import('./db/runtime.mjs');
     const readyPool=await initializeReservationDatabase(process.env.DATABASE_URL);
     if(stopping){await readyPool.end();return;}
     pool=readyPool;
     adminRoutes=createAdminRoutes({pool,load});
     console.log('DefStar reservation schema and local inventory ready');
     try{const {prepareLiveRuntime}=await import('./stripe-live-runtime.mjs');
       liveRuntime=await prepareLiveRuntime({pool,load});
       if(liveRuntime)console.log('DefStar Stripe live preflight:',JSON.stringify(liveRuntime.preflight));
       if(liveRuntime?.reconcile){const run=async()=>{if(reconciling||stopping)return;reconciling=true;try{await liveRuntime.reconcile();}catch{console.error('Live reconciliation unavailable');}finally{reconciling=false;}};reconcileTimer=setInterval(run,60000);void run();}
     }catch(error){const status=Number.isInteger(error?.stripeStatus)?error.stripeStatus:'unavailable';console.error('DefStar Stripe live preflight failed; checkout remains disabled. HTTP status:',status);}
   }catch{
     console.error('DefStar reservation database unavailable; public availability is unverified.');
     if(!stopping)retryTimer=setTimeout(initialize,30000);
   }
 }
 initialize();
 process.on('SIGTERM',()=>{
   stopping=true;clearTimeout(retryTimer);clearInterval(reconcileTimer);
   server.close(async()=>{if(pool)await pool.end().catch(()=>{});process.exit(0);});
 });
}
