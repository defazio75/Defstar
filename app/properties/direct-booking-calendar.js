"use client";

import { useEffect, useMemo, useState } from 'react';
import { propertyToday, sixMonthLimit, insideWindow, stayNights } from '../../data/booking-dates.mjs';
import { nextDay } from '../../data/stay-dates.mjs';
import styles from './stays.module.css';
import { contact } from '../contact-details';

const API=process.env.NEXT_PUBLIC_BOOKING_API_URL || 'https://defstar-booking-api.onrender.com';
const monthTitle=date=>new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const dateTitle=date=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:cents%100?2:0}).format(cents/100);
function moveMonth(month,by){const d=new Date(month+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+by);return d.toISOString().slice(0,10);}
const firstOfMonth=date=>date.slice(0,7)+'-01';
function fallback(){const today=propertyToday();return {today,limit:sixMonthLimit(today),days:[],availability:'unverified',syncedAt:null};}

export default function DirectBookingCalendar({stay,arrival,departure,guests,titleId,descriptionId,headingRef,onBack,onEmail}) {
 const [data,setData]=useState(fallback);
 const [month,setMonth]=useState(()=>firstOfMonth(propertyToday()));
 const [start,setStart]=useState(arrival||'');const [end,setEnd]=useState(departure||'');
 const [party,setParty]=useState(Number(guests)>=1&&Number(guests)<=stay.guests?Number(guests):1);
 const [loading,setLoading]=useState(true);const [retry,setRetry]=useState(0);
 const [code,setCode]=useState('');const [quote,setQuote]=useState(null);const [applying,setApplying]=useState(false);const [message,setMessage]=useState('');
 const lookup=useMemo(()=>new Map(data.days.map(d=>[d.date,d])),[data.days]);
 const firstMonth=firstOfMonth(data.today),lastMonth=firstOfMonth(data.limit);
 useEffect(()=>{
   const controller=new AbortController();let active=true;setLoading(true);
   const timer=setTimeout(()=>controller.abort(),65000);
   fetch(`${API}/v1/properties/${stay.slug}/calendar`,{signal:controller.signal,cache:'no-store'})
    .then(r=>{if(!r.ok)throw Error();return r.json();}).then(result=>{
      if(!active)return;if(!Array.isArray(result.days)||!result.today||!result.limit)throw Error();
      setData(result);setMonth(m=>m<firstOfMonth(result.today)||m>firstOfMonth(result.limit)?firstOfMonth(result.today):m);
      setStart(s=>s>=result.today&&s<result.limit?s:'');setEnd(e=>e>result.today&&e<=result.limit?e:'');
    }).catch(()=>{if(active)setData(fallback());}).finally(()=>{clearTimeout(timer);if(active)setLoading(false);});
   return ()=>{active=false;clearTimeout(timer);controller.abort();};
 },[stay.slug,retry]);
 const selected=insideWindow(start,end,data.today,data.limit)?stayNights(start,end):[];
 const hasBlocked=selected.some(date=>lookup.get(date)?.blocked===true);
 const hasUnknown=selected.some(date=>lookup.get(date)?.blocked!==false);
 const priced=selected.length>0&&selected.every(date=>Number.isInteger(lookup.get(date)?.cents));
 const subtotal=priced?selected.reduce((sum,date)=>sum+lookup.get(date).cents,0):null;
 const quoteMatches=quote&&quote.start===start&&quote.end===end&&quote.party===party&&quote.code===code;
 const currentQuote=quoteMatches?quote.response:null;
 const days=[];const first=new Date(month+'T00:00:00Z').getUTCDay();for(let i=0;i<first;i++)days.push(null);
 for(let d=month;d<moveMonth(month,1);d=nextDay(d))days.push(d);
 function resetQuote(){setQuote(null);setMessage('');}
 function select(date){
   resetQuote();
   if(start&&!end&&date>start){
     const range=stayNights(start,date);
     if(!insideWindow(start,date,data.today,data.limit)||range.some(d=>lookup.get(d)?.blocked===true)){setMessage('This stay crosses an unavailable night. Choose different dates.');return;}
     setEnd(date);return;
   }
   if(date>=data.limit||lookup.get(date)?.blocked===true)return;
   setStart(date);setEnd('');
 }
 async function applyCode(){
   if(!selected.length||hasBlocked||!code.trim())return;
   const snapshot={start,end,party,code};setApplying(true);setMessage('');setQuote(null);
   try{
     const response=await fetch(`${API}/v1/properties/${stay.slug}/quote`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({start,end,guests:party,code:code.trim()}),signal:AbortSignal.timeout(65000)});
     const result=await response.json();if(!response.ok)throw Error(result.error||'Unable to check this code.');
     setQuote({...snapshot,response:result});
   }catch{setMessage('Unable to check your code right now. Please ask DefStar.');}finally{setApplying(false);}
 }
 return <div className={styles.directCalendarScreen}>
   <h2 id={titleId} ref={headingRef} tabIndex={-1}>Book directly</h2>
   <p id={descriptionId} className={styles.dialogIntro}>Choose check-in and check-out dates within the next six months. Online payment is coming soon.</p>
   <div className={styles.calendarStatus} role="status">
     {loading?'Checking availability…':data.availability==='synced'?'Availability synced with Airbnb. Confirm your stay with DefStar.':'Availability could not be verified. Contact us before making plans.'}
     {!loading&&data.availability!=='synced'&&<button type="button" className={styles.textButton} onClick={()=>setRetry(i=>i+1)}>Try again</button>}
   </div>
   <div className={styles.calendarFields}>
     <div><span>Check-in</span><strong>{start?dateTitle(start):'Select date'}</strong></div><div><span>Check-out</span><strong>{end?dateTitle(end):'Select date'}</strong></div>
     <label>Guests<select value={party} onChange={e=>{setParty(Number(e.target.value));resetQuote();}}>{Array.from({length:stay.guests},(_,i)=><option key={i+1} value={i+1}>{i+1} {i?'guests':'guest'}</option>)}</select></label>
   </div>
   <div className={styles.calendarBox}>
     <div className={styles.calendarHeader}><button type="button" aria-label="Previous month" disabled={month<=firstMonth} onClick={()=>setMonth(m=>moveMonth(m,-1))}>‹</button><h3 aria-live="polite">{monthTitle(month)}</h3><button type="button" aria-label="Next month" disabled={month>=lastMonth} onClick={()=>setMonth(m=>moveMonth(m,1))}>›</button></div>
     <div className={styles.calendarGrid}>
       {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><span className={styles.weekday} key={d}>{d}</span>)}
       {days.map((date,i)=>{if(!date)return <span key={'empty'+i}/>;
         const day=lookup.get(date),out=date<data.today||date>data.limit,blocked=day?.blocked===true,checkoutOnly=date===data.limit||blocked;
         const canCheckout=start&&!end&&date>start&&insideWindow(start,date,data.today,data.limit)&&!stayNights(start,date).some(d=>lookup.get(d)?.blocked===true);
         const disabled=out||(checkoutOnly&&!canCheckout);const endpoint=date===start||date===end;const inRange=start&&end&&date>start&&date<end;
         const kind=out?'Outside booking window':blocked?'Unavailable night':date===data.limit?'Latest checkout':day?.blocked===false?'Open night':'Availability unverified';
         return <button type="button" key={date} disabled={disabled} aria-label={`${dateTitle(date)}: ${kind}${canCheckout?', checkout allowed':''}${day?.cents!=null?', '+money(day.cents):''}`} aria-pressed={!!(endpoint||inRange)} className={[styles.calendarDay,blocked?styles.calendarBlocked:'',day?.blocked==null&&!out?styles.calendarUnknown:'',endpoint?styles.calendarSelected:inRange?styles.calendarRange:''].join(' ')} onClick={()=>select(date)}><span>{Number(date.slice(-2))}</span>{!out&&date!==data.limit&&!blocked&&day?.cents!=null&&<small>{money(day.cents)}</small>}{blocked&&<small>—</small>}{date===data.limit&&<small>Out</small>}</button>;
       })}
     </div>
     <div className={styles.calendarLegend}><span><i className={styles.legendOpen}/> Open night</span><span><i className={styles.legendBlocked}/> Unavailable</span><span><i className={styles.legendUnknown}/> Not verified</span></div>
     <div className={styles.calendarBottom}><span>{start&&!end?'Now select check-out.':'Select dates to request a stay.'}</span><button type="button" className={styles.textButton} onClick={()=>{setStart('');setEnd('');resetQuote();}}>Clear dates</button></div>
   </div>
   <div className={styles.calendarSummary}>
     <div><strong>{selected.length?`${selected.length} ${selected.length===1?'night':'nights'}`:'Nightly rates'}</strong><strong>{subtotal===null?'Rates coming soon':money(subtotal)}</strong></div>
     {hasBlocked?<p className={styles.error}>Selected dates include unavailable nights. Clear dates and try again.</p>:selected.length&&hasUnknown?<p className={styles.finePrint}>Availability must be confirmed by DefStar.</p>:null}
     {subtotal!==null&&<p className={styles.finePrint}>Lodging subtotal only. Cleaning fees and applicable taxes are not yet included.</p>}
     <div className={styles.promoForm}><label>Discount code (optional)<input value={code} maxLength={64} onChange={e=>{setCode(e.target.value);resetQuote();}} placeholder="Enter code" autoComplete="off" /></label><button className={styles.copySecondary} disabled={applying||!code.trim()||!selected.length||hasBlocked} type="button" onClick={applyCode}>{applying?'Checking…':'Apply'}</button></div>
     {currentQuote&&<p role="status" className={styles.finePrint}>{currentQuote.promotionStatus==='applied'?`Discount: ${money(currentQuote.discount)} · Lodging after discount: ${money(currentQuote.lodgingAfterDiscount)}`:currentQuote.promotionStatus==='pricing_pending'?'Discounts will be available once rates are set.':'This code is not available for the selected stay.'}</p>}
     {message&&<p role="alert" className={styles.error}>{message}</p>}
     <button type="button" className={styles.primary} disabled={!selected.length||hasBlocked} onClick={()=>onEmail({arrival:start,departure:end,guests:party})}>Email reservation request <span aria-hidden="true">→</span></button>
     <p className={styles.finePrint}>No booking or payment is made here. Call <a href={contact.phoneHref}>{contact.phoneDisplay}</a> or email us to confirm your reservation.</p>
   </div>
   <button type="button" className={styles.textButton} onClick={onBack}>← Back to reservation options</button>
 </div>;
}
