import test from 'node:test';
import assert from 'node:assert/strict';
import { propertyToday,sixMonthLimit,insideWindow,stayNights } from '../data/booking-dates.mjs';
import { parseBlockedRanges,isBlocked,createCalendarLoader } from '../booking-api/ical.mjs';
import { nightlyRate,properties,propertyFees } from '../booking-api/rates.mjs';
import { promotion,buildQuote } from '../booking-api/quote.mjs';
import { createServer } from '../booking-api/server.mjs';
const ics='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20270103\r\nDTEND;VALUE=DATE:20270106\r\nSUMMARY:Private guest\r\nDESCRIPTION:Private detail\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
const prop={capacity:10,monthly:Array(12).fill([10000,15000]),overrides:{'2027-01-07':20000},calendarEnv:'FEED',cleaningFeeCents:16500,petFeeCents:10000};
test('six month boundary uses Ohio date and clamps month end',()=>{assert.equal(propertyToday(new Date('2027-01-01T02:00Z')),'2026-12-31');assert.equal(sixMonthLimit('2026-08-31'),'2027-02-28');assert.equal(sixMonthLimit('2026-12-28'),'2027-06-28');assert.equal(insideWindow('2027-06-27','2027-06-28','2026-12-28'),true);assert.equal(insideWindow('2027-06-28','2027-06-29','2026-12-28'),false);assert.equal(stayNights('2027-03-13','2027-03-15').length,2);});
test('Airbnb all-day ranges do not block the checkout night',()=>{const ranges=parseBlockedRanges(ics);assert.equal(isBlocked(ranges,'2027-01-03'),true);assert.equal(isBlocked(ranges,'2027-01-05'),true);assert.equal(isBlocked(ranges,'2027-01-06'),false);assert.equal(JSON.stringify(ranges).includes('Private'),false);assert.throws(()=>parseBlockedRanges(ics.replace('20270106','20270106T040000Z')));assert.throws(()=>parseBlockedRanges(ics.replace('END:VEVENT','RRULE:FREQ=DAILY\r\nEND:VEVENT')));assert.throws(()=>parseBlockedRanges('<html>error</html>'));});
test('calendar loader coalesces requests and fails closed after expiry',async()=>{let calls=0,time=100,fail=false;const load=createCalendarLoader({env:{FEED:'https://www.airbnb.com/calendar/ical/t/example.ics'},now:()=>time,ttl:10,fetcher:async()=>{calls++;if(fail)throw Error('feed fail');return new Response(ics);}});const [a,b]=await Promise.all([load(prop),load(prop)]);assert.deepEqual(a,b);assert.equal(calls,1);time+=11;fail=true;assert.equal(await load(prop),null);assert.equal(await load(prop),null);assert.equal(calls,2);});
test('nightly rate is monthly, weekend-aware and overrideable',()=>{assert.equal(nightlyRate(prop,'2027-01-08'),15000);assert.equal(nightlyRate(prop,'2027-01-10'),10000);assert.equal(nightlyRate(prop,'2027-01-07'),20000);assert.equal(nightlyRate(properties['nickel-plate-beach-house'],'2027-01-02'),12500);assert.equal(nightlyRate({monthly:Array(12).fill(null),overrides:{}},'2027-01-02'),null);});
test('discount rules and owner stay cannot bypass checkout',()=>{const env={OWNER_STAY_CODE:'OWNERSTAY',PROMO_CODES_JSON:JSON.stringify({SAVE:{active:true,type:'percent',value:10,minNights:2},FREE:{active:true,type:'percent',value:100},OWNERSTAY:{active:true,type:'fixed',value:1000}})};assert.deepEqual(promotion(30000,'save','house',2,'2027-01-01',env),{discount:3000,status:'applied'});for(const code of ['FREE','OWNERSTAY','UNKNOWN'])assert.equal(promotion(30000,code,'house',2,'2027-01-01',env).status,'unavailable');const q=buildQuote({slug:'house',property:prop,start:'2027-01-06',end:'2027-01-09',guests:2,code:'SAVE',today:'2027-01-01',calendar:{ranges:parseBlockedRanges(ics)},env});assert.equal(q.lodgingSubtotal,45000);assert.equal(q.lodgingAfterDiscount,40500);assert.equal(q.canBook,false);assert.ok(buildQuote({slug:'house',property:prop,start:'2027-01-02',end:'2027-01-04',guests:2,today:'2027-01-01',calendar:{ranges:parseBlockedRanges(ics)}}).error);});
test('API publishes only sanitized calendar, pricing and quote with no booking endpoint',async()=>{const server=createServer({load:async()=>({ranges:parseBlockedRanges(ics),time:Date.now()}),todayFn:()=> '2027-01-01'});await new Promise(r=>server.listen(0,'127.0.0.1',r));try{const base='http://127.0.0.1:'+server.address().port+'/v1/properties/nickel-plate-beach-house/';const res=await fetch(base+'calendar',{headers:{Origin:'https://defstarmanagement.com'}});assert.equal(res.headers.get('access-control-allow-origin'),'https://defstarmanagement.com');const data=await res.json();assert.equal(data.days.find(d=>d.date==='2027-01-03').blocked,true);assert.equal(data.days.find(d=>d.date==='2027-01-06').blocked,false);assert.equal(data.days[0].cents,12500);assert.equal(data.cleaningFeeCents,16500);assert.equal(data.petFeeCents,10000);assert.equal(data.taxesIncluded,false);assert.equal(data.canBook,false);assert.equal(JSON.stringify(data).includes('Private'),false);const quote=await fetch(base+'quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({start:'2027-01-06',end:'2027-01-08',guests:2})});const result=await quote.json();assert.equal(result.lodgingSubtotal,19800);assert.equal(result.totalBeforeTaxes,36300);assert.equal(result.taxesIncluded,false);assert.equal((await fetch(base+'book',{method:'POST'})).status,404);}finally{server.close();}});

test('approved 2027 pricing: every month has the exact weekday/weekend pair for each property',()=>{
 const expected=[[[99,125],[99,125],[99,125],[175,225],[249,449],[349,649],[399,699],[349,649],[249,449],[149,199],[149,199],[99,125]],[[75,99],[75,99],[75,99],[125,175],[175,275],[225,325],[249,399],[225,325],[175,275],[125,149],[125,149],[75,99]]];
 const inventory=Object.values(properties);
 for(let p=0;p<2;p++)for(let m=0;m<12;m++)assert.deepEqual(inventory[p].monthly[m],expected[p][m].map(n=>n*100));
 assert.deepEqual(propertyFees(inventory[0]),{cleaningFeeCents:16500,petFeeCents:10000});
 assert.deepEqual(propertyFees(inventory[1]),{cleaningFeeCents:13500,petFeeCents:10000});
});
test('approved holiday rates apply to the exact inclusive dates, not checkout dates',()=>{
 const house=properties['nickel-plate-beach-house'],cottage=properties['nickel-plate-beach-cottage'];
 const holidayCases=[['2027-05-28','2027-05-29',749,275],['2027-05-30','2027-06-01',799,349],['2027-07-03','2027-07-05',949,599],['2027-09-03','2027-09-05',649,299],['2027-11-25','2027-11-25',225,175],['2027-12-23','2027-12-26',225,175],['2027-12-31','2027-12-31',399,299]];
 for(const [start,last,h,c] of holidayCases){const checkout=new Date(last+'T00:00:00Z');checkout.setUTCDate(checkout.getUTCDate()+1);for(const date of stayNights(start,checkout.toISOString().slice(0,10))){assert.equal(nightlyRate(house,date),h*100,date);assert.equal(nightlyRate(cottage,date),c*100,date);}}
 for(const [date,h,c] of [['2027-05-27',249,175],['2027-06-02',349,225],['2027-07-02',699,399],['2027-07-06',399,249],['2027-09-06',249,175],['2027-12-22',99,75],['2027-12-27',99,75],['2027-01-01',125,99]]){assert.equal(nightlyRate(house,date),h*100,date);assert.equal(nightlyRate(cottage,date),c*100,date);}
 assert.equal(nightlyRate({...house,overrides:{'2027-07-04':70000}},'2027-07-04'),70000);
});
test('server quote applies cleaning once, optional pet fee once, discount to lodging only, and never confirms booking',()=>{
 const house=properties['nickel-plate-beach-house'],cottage=properties['nickel-plate-beach-cottage'];const args={start:'2027-07-03',end:'2027-07-06',guests:2,today:'2027-06-01',calendar:{ranges:[]},env:{PROMO_CODES_JSON:JSON.stringify({SAVE10:{active:true,type:'percent',value:10}})}};
 for(const [property,slug,rate,clean] of [[house,'nickel-plate-beach-house',94900,16500],[cottage,'nickel-plate-beach-cottage',59900,13500]]){
  const q=buildQuote({...args,property,slug,bringingPets:false});assert.equal(q.lodgingSubtotal,3*rate);assert.equal(q.totalBeforeTaxes,3*rate+clean);assert.equal(q.petFeeCents,0);assert.equal(q.cleaningFeeCents,clean);assert.equal(q.canBook,false);assert.equal(q.taxesIncluded,false);
  const p=buildQuote({...args,property,slug,bringingPets:true,code:'SAVE10'});assert.equal(p.discount,3*rate/10);assert.equal(p.petFeeCents,10000);assert.equal(p.cleaningFeeCents,clean);assert.equal(p.totalBeforeTaxes,3*rate-3*rate/10+clean+10000);assert.equal(p.promotionStatus,'applied');
  assert.ok(buildQuote({...args,property,slug,bringingPets:'yes'}).error);
 }
});

test('fresh checkout sync bypasses a valid public calendar cache and fails closed',async()=>{
 let calls=0,now=100000,fail=false;
 const load=createCalendarLoader({env:{FEED:'https://www.airbnb.com/calendar/ical/t/example.ics'},now:()=>now,fetcher:async()=>{calls++;if(fail)throw Error('fixture failure');return new Response(ics);}});
 assert.ok(await load(prop));assert.ok(await load(prop));assert.equal(calls,1);
 now+=100;assert.ok(await load(prop,{fresh:true}));assert.equal(calls,2);
 now+=100;fail=true;assert.equal(await load(prop,{fresh:true}),null);assert.equal(calls,3);assert.equal(await load(prop),null);
});

test('read-only HTTP calendar and quotes include local blocks, but never expose reservation details or write routes',async()=>{
 let dbUnavailable=false;
 const server=createServer({todayFn:()=> '2027-01-01',
   load:async()=>({ranges:parseBlockedRanges(ics),time:Date.now()}),
   readLocal:async(slug,start,end)=>{
    assert.equal(slug,'nickel-plate-beach-house');assert.equal(start,'2027-01-01');assert.equal(end,'2027-07-01');
    if(dbUnavailable)throw Error('fixture database unavailable');
    return [{start:'2027-01-10',end:'2027-01-12'}];
   }});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const base='http://127.0.0.1:'+server.address().port+'/v1/properties/nickel-plate-beach-house/';
  const cal=await (await fetch(base+'calendar')).json();
  assert.equal(cal.availability,'synced');assert.equal(cal.days.find(d=>d.date==='2027-01-03').blocked,true);
  assert.equal(cal.days.find(d=>d.date==='2027-01-10').blocked,true);assert.equal(cal.days.find(d=>d.date==='2027-01-12').blocked,false);
  const req=body=>fetch(base+'quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const q=await req({start:'2027-01-10',end:'2027-01-11',guests:2});assert.equal(q.status,400);
  const ok=await (await req({start:'2027-01-12',end:'2027-01-13',guests:2})).json();assert.equal(ok.availability,'calendar_open');assert.equal(ok.canBook,false);
  for(const path of ['hold','checkout','book'])assert.equal((await fetch(base+path,{method:'POST'})).status,404);
  dbUnavailable=true;
  const failed=await (await fetch(base+'calendar')).json();assert.equal(failed.availability,'unverified');assert.ok(failed.days.every(d=>d.blocked===null));
  const unknown=await (await req({start:'2027-01-12',end:'2027-01-13',guests:2})).json();assert.equal(unknown.availability,'unverified');assert.equal(unknown.canBook,false);
 }finally{server.close();}
});
