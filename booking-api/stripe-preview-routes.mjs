import {createHash,timingSafeEqual} from 'node:crypto';
import {CheckoutError} from './db/checkout.mjs';
import {verifyStripeEvent} from './stripe.mjs';
const hash=value=>createHash('sha256').update(value).digest();
async function body(req,max){
  let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>max)throw new CheckoutError('TOO_LARGE','Request too large.');chunks.push(chunk);}
  return Buffer.concat(chunks);
}
export function previewRoutes({checkout,origin,accessToken,webhookSecret}){
  if(typeof accessToken!=='string'||accessToken.length<32||!webhookSecret?.startsWith('whsec_'))throw Error('Test checkout access is not configured');
  const secretHash=hash('Bearer '+accessToken);
  let calls=0,windowStart=Date.now();
  async function handle(req,url,send){
    if(req.method!=='POST')return send(405,{error:'Method not allowed'});
    const action=url.pathname.substring('/v1/stripe-test/'.length);
    if(action==='webhook'){
      let event;
      try{event=verifyStripeEvent(await body(req,128*1024),req.headers['stripe-signature'],webhookSecret);}
      catch{return send(400,{error:'Invalid test webhook'});}
      try{await checkout.webhook(event);return send(200,{received:true});}
      catch{console.error('Test Stripe webhook reconciliation failed');return send(503,{error:'Retry reconciliation'});}
    }
    if(!['start','status','cancel'].includes(action))return send(404,{error:'Not found'});
    // This is a tester-only endpoint, not ordinary public guest authentication.
    if(!timingSafeEqual(secretHash,hash(req.headers.authorization||'')))return send(401,{error:'Valid test access code required.'});
    if(Date.now()-windowStart>=60000){calls=0;windowStart=Date.now();}
    if(++calls>60)return send(429,{error:'Too many test requests. Wait a minute.'});
    try{
      let input;
      try{input=JSON.parse((await body(req,32*1024)).toString('utf8'));}
      catch(e){if(e instanceof CheckoutError)throw e;return send(400,{error:'Invalid request'});}
      if(!input||typeof input!=='object'||Array.isArray(input))return send(400,{error:'Invalid request'});
      if(action==='start'&&!/^[^@]+@example\.invalid$/i.test(input.guestDetails?.email||''))return send(400,{error:'Use synthetic test guest details and an @example.invalid email.'});
      const result=action==='start'?await checkout.start(input):await checkout.status(input.attemptKey,{cancel:action==='cancel'});
      return send(200,result);
    }catch(e){
      if(e instanceof CheckoutError)return send(e.code==='TOO_LARGE'?413:e.code==='NOT_FOUND'?404:409,{error:e.message,code:e.code});
      return send(503,{error:'Test checkout could not be verified. Retry the same attempt.'});
    }
  }
  return {origin,handle};
}
