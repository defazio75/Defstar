import {createHmac,timingSafeEqual} from 'node:crypto';

// Fixed Stripe endpoint; test checkout is unchanged. Live use is read-only until release. No secret is sent to the browser.
export function stripeClient(secret,{fetcher=fetch,mode='test',readOnly=false}={}) {
  if(!['test','live'].includes(mode))throw Error('Invalid Stripe mode');
  if(mode==='live'&&(!readOnly||!/^rk_live_[A-Za-z0-9]+$/.test(secret||'')))throw Error('Live Stripe access requires a restricted key and read-only mode');
  if(mode==='test'&&!/^(sk|rk)_test_/.test(secret||''))throw Error('A Stripe test-mode server key is required');
  async function request(method,path,params,idempotencyKey){
    if(readOnly&&method!=='GET')throw Error('Stripe mutations are disabled');
    const headers={Authorization:'Bearer '+secret,'Stripe-Version':'2026-12-16.endive'};
    if(params)headers['Content-Type']='application/x-www-form-urlencoded';
    if(idempotencyKey)headers['Idempotency-Key']=idempotencyKey;
    const response=await fetcher('https://api.stripe.com/v1'+path,{method,headers,body:params?new URLSearchParams(params):undefined,signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error('Stripe request failed');
    const result=await response.json();
    // Account objects do not necessarily expose a livemode field. For
    // account preflight, match the expected account ID in the caller.
    if(path!=='/account'&&result.livemode!==(mode==='live'))throw Error('Unexpected Stripe payment mode');
    return result;
  }
  const sessionPath=id=>{
    if(typeof id!=='string'||!new RegExp('^cs_'+mode+'_[A-Za-z0-9]+$').test(id))throw Error('Invalid Stripe session mode');
    return '/checkout/sessions/'+id;
  };
  return {account:()=>request('GET','/account'),create:(params,key)=>request('POST','/checkout/sessions',params,key),
    retrieve:id=>request('GET',sessionPath(id)),
    expire:id=>request('POST',sessionPath(id)+'/expire',{})};
}
export function verifyStripeEvent(raw,header,secret,now=Date.now()){
  if(!Buffer.isBuffer(raw)||typeof header!=='string'||typeof secret!=='string'||!secret.startsWith('whsec_'))throw Error('Invalid webhook signature');
  const parts=header.split(',').map(x=>x.trim().split('='));
  const timestamps=parts.filter(([k])=>k==='t');
  if(timestamps.length!==1||!/^\d+$/.test(timestamps[0][1]||''))throw Error('Invalid webhook signature');
  const timestamp=timestamps[0][1];
  if(Math.abs(now/1000-Number(timestamp))>300)throw Error('Expired webhook signature');
  const expected=createHmac('sha256',secret).update(timestamp+'.').update(raw).digest();
  if(!parts.some(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/i.test(v||'')&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw Error('Invalid webhook signature');
  const event=JSON.parse(raw.toString('utf8'));
  if(event.livemode!==false||typeof event.type!=='string')throw Error('Unexpected webhook mode');
  return event;
}
