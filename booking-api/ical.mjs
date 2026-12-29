import { nextDay } from '../data/stay-dates.mjs';
// Airbnb exports whole-day VEVENTs. Unsupported/malformed active events fail
// closed rather than accidentally exposing dates as open. DTEND is exclusive.
export function parseBlockedRanges(source) {
  if(typeof source !== 'string' || source.length > 2_000_000) throw new Error('Invalid calendar');
  const lines=source.replace(/\r\n[ \t]|\n[ \t]/g,'').split(/\r?\n/).map(line=>line.trimEnd()).filter(Boolean);
  if(lines[0]!=='BEGIN:VCALENDAR' || lines.at(-1)!=='END:VCALENDAR') throw new Error('Invalid calendar');
  const ranges=[]; let event=null;
  function date(raw) {
    if(!/^\d{8}$/.test(raw)) throw new Error('Unsupported event date');
    const d=raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6,8);
    if(!nextDay(d)) throw new Error('Invalid event date');
    return d;
  }
  for(const line of lines.slice(1,-1)) {
    if(line==='BEGIN:VEVENT') { if(event) throw new Error('Nested event'); event={}; continue; }
    if(line==='END:VEVENT') {
      if(!event) throw new Error('Invalid event');
      if(event.STATUS!=='CANCELLED') {
        if(!event.DTSTART || !event.DTEND || event.RRULE || event.RDATE || event.RECURRENCEID || event['RECURRENCE-ID'] || event.DURATION) throw new Error('Unsupported event');
        const start=date(event.DTSTART),end=date(event.DTEND);
        if(end<=start) throw new Error('Invalid range');
        ranges.push({start,end});
      }
      event=null; continue;
    }
    if(event) {
      const colon=line.indexOf(':'); if(colon<1) throw new Error('Invalid event field');
      const key=line.slice(0,colon).split(';')[0].toUpperCase();
      if(['DTSTART','DTEND','STATUS','RRULE','RDATE','RECURRENCE-ID','DURATION'].includes(key)) {
        if(Object.hasOwn(event,key)) throw new Error('Duplicate field');
        event[key]=line.slice(colon+1);
      }
    }
  }
  if(event) throw new Error('Incomplete event');
  return ranges;
}
export function isBlocked(ranges,date) { return ranges.some(({start,end})=>date>=start && date<end); }
export function createCalendarLoader({fetcher=fetch, now=()=>Date.now(), env=process.env, ttl=300000}={}) {
  const cache=new Map(), inflight=new Map(), failures=new Map();
  async function load(property,{fresh=false}={}) {
    const key=property.calendarEnv;
    const cached=cache.get(key);
    if(!fresh && cached && now()-cached.time<ttl) return cached;
    if(failures.has(key) && now()-failures.get(key)<30000) return null;
    if(inflight.has(key)) return inflight.get(key);
    const pending=(async()=>{
      try {
        const url=new URL(env[key]);
        if(url.protocol!=='https:' || url.hostname!=='www.airbnb.com' || url.port || url.username || url.password || !/^\/calendar\/ical\/(?:t\/)?[A-Za-z0-9_-]+\.ics$/.test(url.pathname)) throw new Error('Calendar not configured');
        const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(12000),headers:{Accept:'text/calendar, text/plain;q=0.9'}});
        if(!response.ok) throw new Error('Calendar unavailable');
        const reader=response.body.getReader(); let size=0; const decoder=new TextDecoder(); let body='';
        while(true){const {done,value}=await reader.read(); if(done)break;size+=value.byteLength;if(size>2_000_000){await reader.cancel();throw new Error('Calendar too large');}body+=decoder.decode(value,{stream:true});}
        body+=decoder.decode();
        const result={ranges:parseBlockedRanges(body),time:now()}; cache.set(key,result); failures.delete(key); return result;
      }catch { cache.delete(key); failures.set(key,now()); return null; }
    })();
    inflight.set(key,pending);
    try{return await pending;}finally{inflight.delete(key);}
  }
  return load;
}
