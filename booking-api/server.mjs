import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { propertyToday, sixMonthLimit } from '../data/booking-dates.mjs';
import { nextDay } from '../data/stay-dates.mjs';
import { properties, nightlyRate, propertyFees } from './rates.mjs';
import { createCalendarLoader, isBlocked } from './ical.mjs';
import { buildQuote } from './quote.mjs';
const origins=new Set(['https://defstarmanagement.com','https://www.defstarmanagement.com']);
export function createServer({load=createCalendarLoader(),todayFn=propertyToday,env=process.env}={}) {
  return http.createServer(async(req,res)=>{
    const origin=req.headers.origin;
    if(origin && (origins.has(origin) || origin===env.DEV_ALLOWED_ORIGIN)) {res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
    try {
      const url=new URL(req.url,'http://localhost');
      if(req.method==='GET' && url.pathname==='/healthz') return send(200,{ok:true});
      if(origin && !origins.has(origin) && origin!==env.DEV_ALLOWED_ORIGIN) return send(403,{error:'Origin not allowed'});
      if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.writeHead(204);return res.end();}
      const match=/^\/v1\/properties\/([a-z-]+)\/(calendar|quote)$/.exec(url.pathname);
      if(!match || !Object.hasOwn(properties,match[1]))return send(404,{error:'Not found'});
      const [,slug,action]=match;const property=properties[slug]; const today=todayFn();const limit=sixMonthLimit(today);
      if(req.method==='GET' && action==='calendar') {
        const calendar=await load(property); const days=[];
        for(let date=today;date<limit;date=nextDay(date))days.push({date,cents:nightlyRate(property,date),blocked:calendar?isBlocked(calendar.ranges,date):null});
        return send(200,{slug,today,limit,days,...propertyFees(property),taxesIncluded:false,availability:calendar?'synced':'unverified',syncedAt:calendar?new Date(calendar.time).toISOString():null,currency:'USD',canBook:false});
      }
      if(req.method==='POST' && action==='quote') {
        let body='';for await(const chunk of req){body+=chunk;if(body.length>2048)return send(413,{error:'Request too large'});}
        let input;try{input=JSON.parse(body);}catch{return send(400,{error:'Invalid request'});}
        if(!input || typeof input!=='object')return send(400,{error:'Invalid request'});
        const calendar=await load(property);
        const quote=buildQuote({slug,property,start:input.start,end:input.end,guests:input.guests,bringingPets:input.bringingPets,code:input.code,today,calendar,env});
        return send(quote.error?400:200,quote);
      }
      return send(405,{error:'Method not allowed'});
    } catch {if(!res.headersSent)send(503,{error:'Booking information is temporarily unavailable'});else res.end();}
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
 const server=createServer();server.listen(Number(process.env.PORT)||10000,'0.0.0.0');
 // The public calendar does not depend on this new database until authenticated
 // reservation creation is implemented. A configured DB is initialized privately.
 if(process.env.DATABASE_URL){
   import('./db/migrate.mjs').then(({migrateFromEnvironment})=>migrateFromEnvironment()).then(()=>console.log('DefStar reservation schema ready')).catch(()=>console.error('DefStar reservation database migration could not complete; public read-only calendar remains available.'));
 }
 process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
}
