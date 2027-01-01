// Live webhook, separate from the existing sandbox endpoint.
// Start/status/cancel are private operator endpoints pending guest identity,
// rate limiting, tax configuration and release approval.
import {createHash,timingSafeEqual} from 'node:crypto';
import {verifyStripeEvent} from './stripe.mjs';
import {CheckoutError} from './db/checkout.mjs';
const hash=x=>createHash('sha256').update(x).digest();
async function body(req,limit){
  let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>limit)throw new CheckoutError('TOO_LARGE','Request too large');chunks.push(chunk);}
  return Buffer.concat(chunks);
}
export function liveRoutes({checkout,security,webhookSecret,operatorToken=null,startsEnabled=false,ownerTestOnly=false,getOperatorToken=null,guestVerification=null}){
  if(!webhookSecret?.startsWith('whsec_'))throw Error('Live webhook signing secret required');
  if(startsEnabled&&!guestVerification&&(!operatorToken||operatorToken.length<32))throw Error('Private checkout access required');
  const tokenHash=operatorToken?hash('Bearer '+operatorToken):null;
  let calls=0,windowStart=Date.now(),guestCalls=0,guestWindowStart=Date.now(),authCalls=0,authWindowStart=Date.now();
  return {async handle(req,url,send){
    const action=url.pathname.slice('/v1/stripe-live/'.length);
    if(action==='availability'&&req.method==='GET')return send(200,{mode:startsEnabled?(guestVerification?'public':ownerTestOnly?'owner_test':'private'):'disabled'});
    if(req.method!=='POST')return send(405,{error:'Method not allowed'});
    if(action==='webhook'){
      let event;
      try{event=verifyStripeEvent(await body(req,256*1024),req.headers['stripe-signature'],webhookSecret,Date.now(),'live');}
      catch{return send(400,{error:'Invalid Stripe webhook'});}
      try{await checkout.webhook(event);await security.webhook(event);return send(200,{received:true});}
      catch{console.error('Live Stripe event requires reconciliation');return send(503,{error:'Retry reconciliation'});}
    }
    // A 256-bit browser-generated attempt key is a single-reservation
    // capability; no operator code, reference lookup, or guest PII required.
    // This remains available even after new checkout starts are disabled.
    if(['guest-result','guest-cancel'].includes(action)){
      if(Date.now()-guestWindowStart>=60000){guestCalls=0;guestWindowStart=Date.now();}
      if(++guestCalls>180)return send(429,{error:'Please wait a moment and check again.'});
      try{
        let input;try{input=JSON.parse((await body(req,1024)).toString('utf8'));}catch{return send(400,{error:'Invalid request'});}
        if(typeof input?.attemptKey!=='string'||! /^[a-f0-9]{64}$/.test(input.attemptKey))return send(404,{error:'No matching checkout.',code:'NOT_FOUND'});
        return send(200,await checkout.guestResult(input.attemptKey,{cancel:action==='guest-cancel'}));
      }catch(e){
        if(e instanceof CheckoutError&&e.code==='NOT_FOUND')return send(404,{error:'No matching checkout.',code:'NOT_FOUND'});
        return send(503,{error:'We are still verifying your reservation. Please check again.'});
      }
    }
    if(guestVerification&&['verify-email','start'].includes(action)){
      if(!startsEnabled)return send(503,{error:'Online checkout is not enabled'});
      if(Date.now()-windowStart>=60000){calls=0;windowStart=Date.now();}
      if(++calls>60)return send(429,{error:'Too many checkout requests. Wait a minute.'});
      try{
        let input;try{input=JSON.parse((await body(req,32*1024)).toString('utf8'));}catch{return send(400,{error:'Invalid request'});}
        // Render supplies the client address at its proxy boundary. Also apply
        // durable email and global limits; the network limit isn't identity.
        const network=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',').at(-1).trim().slice(0,128);
        if(action==='verify-email')return send(200,await guestVerification.issue(input,network));
        await guestVerification.authorize(input,network);
        return send(200,await checkout.start(input));
      }catch(e){
        if(e instanceof CheckoutError)return send(e.code==='RATE_LIMITED'?429:e.code==='VERIFICATION_REQUIRED'?403:409,{error:e.message,code:e.code});
        return send(503,{error:'Checkout could not be verified. Please retry.'});
      }
    }
    if(!['start','status','cancel'].includes(action))return send(404,{error:'Not found'});
    if(!startsEnabled)return send(503,{error:'Online checkout is not enabled'});
    let currentHash=tokenHash;
    if(getOperatorToken){
      if(!/^Bearer OWNERTEST-[A-F0-9]{32,48}$/i.test(req.headers.authorization||''))return send(401,{error:'Authorization required'});
      if(Date.now()-authWindowStart>=60000){authCalls=0;authWindowStart=Date.now();}
      if(++authCalls>120)return send(429,{error:'Too many checkout requests. Wait a minute.'});
      try{const token=await getOperatorToken();currentHash=token?hash('Bearer '+token):null;}catch{return send(503,{error:'Checkout settings unavailable. Please try again.'});}
    }
    if(!currentHash||!timingSafeEqual(currentHash,hash(ownerTestOnly?(req.headers.authorization||'').replace(/^Bearer (.*)$/i,(_,code)=>'Bearer '+code.toUpperCase()):req.headers.authorization||'')))return send(401,{error:'Authorization required'});
    if(Date.now()-windowStart>=60000){calls=0;windowStart=Date.now();}
    if(++calls>60)return send(429,{error:'Too many checkout requests. Wait a minute.'});
    try{
      let input;try{input=JSON.parse((await body(req,32*1024)).toString('utf8'));}catch{return send(400,{error:'Invalid request'});}
      if(!input||typeof input!=='object'||Array.isArray(input))return send(400,{error:'Invalid request'});
      const result=action==='start'?await checkout.start(input):await checkout.status(input.attemptKey,{cancel:action==='cancel'});
      return send(200,result);
    }catch(e){
      if(e instanceof CheckoutError)return send(e.code==='NOT_FOUND'?404:409,{error:e.message,code:e.code});
      return send(503,{error:'Payment could not be verified. Retry the same attempt.'});
    }
  }};
}
