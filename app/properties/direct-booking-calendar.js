"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { propertyToday, sixMonthLimit, insideWindow, stayNights } from '../../data/booking-dates.mjs';
import { nextDay } from '../../data/stay-dates.mjs';
import { reviewQuote } from '../../data/reservation-review.mjs';
import { stayPrice } from '../../data/booking-price.mjs';
import styles from './stays.module.css';
import { contact } from '../contact-details';

const API=process.env.NEXT_PUBLIC_BOOKING_API_URL || 'https://defstar-booking-api.onrender.com';
const monthTitle=date=>new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const dateTitle=date=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:cents%100?2:0}).format(cents/100);
function moveMonth(month,by){const d=new Date(month+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+by);return d.toISOString().slice(0,10);}
const firstOfMonth=date=>date.slice(0,7)+'-01';
function fallback(){const today=propertyToday();return {today,limit:sixMonthLimit(today),days:[],availability:'unverified',syncedAt:null};}

export default function DirectBookingCalendar({stay,arrival,departure,guests,titleId,descriptionId,headingRef,onBack,onEmail,onContinue,initialTrip}) {
 const [data,setData]=useState(fallback);
 const [month,setMonth]=useState(()=>firstOfMonth(initialTrip?.arrival||arrival||propertyToday()));
 const [start,setStart]=useState(initialTrip?.arrival||arrival||'');const [end,setEnd]=useState(initialTrip?.departure||departure||'');
 const [party,setParty]=useState(initialTrip?.guests||(Number(guests)>=1&&Number(guests)<=stay.guests?Number(guests):1));
 const [bringingPets,setBringingPets]=useState(initialTrip?.bringingPets||false);
 const [loading,setLoading]=useState(true);const [retry,setRetry]=useState(0);
 const [code,setCode]=useState(initialTrip?.code||'');const [quote,setQuote]=useState(null);const [applying,setApplying]=useState(false);const [message,setMessage]=useState('');
 const [checking,setChecking]=useState(false);const requestRef=useRef(null);
 useEffect(()=>()=>{requestRef.current?.abort();requestRef.current=null;},[]);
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
 const quoteMatches=quote&&quote.start===start&&quote.end===end&&quote.party===party&&quote.code===code&&quote.bringingPets===bringingPets;
 const currentQuote=quoteMatches?quote.response:null;
 const preview=stayPrice({nightlyCents:selected.map(date=>lookup.get(date)?.cents),cleaningFeeCents:data.cleaningFeeCents,petFeeCents:data.petFeeCents,bringingPets});
 // The server recomputes all amounts if a promotion is submitted. The initial
 // preview is derived from its nightly rates and fees with identical arithmetic.
 const pricing=currentQuote&&Object.hasOwn(currentQuote,'totalBeforeTaxes')?currentQuote:preview;
 const hasPrice=pricing.totalBeforeTaxes!==null&&!hasBlocked;
 const amount=cents=>Number.isSafeInteger(cents)?money(cents):'—';
 const days=[];const first=new Date(month+'T00:00:00Z').getUTCDay();for(let i=0;i<first;i++)days.push(null);
 for(let d=month;d<moveMonth(month,1);d=nextDay(d))days.push(d);
 function resetQuote(){requestRef.current?.abort();requestRef.current=null;setApplying(false);setChecking(false);setQuote(null);setMessage('');}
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
 async function checkQuote(continueToDetails=false){
   if(!selected.length||hasBlocked||(!continueToDetails&&!code.trim()))return;
   const snapshot={start,end,party,code,bringingPets};
   const trip={arrival:start,departure:end,guests:party,bringingPets,code:code.trim()};
   requestRef.current?.abort();
   const controller=new AbortController();requestRef.current=controller;
   const timer=setTimeout(()=>controller.abort(),65000);
   if(continueToDetails)setChecking(true);else setApplying(true);
   setMessage('');setQuote(null);
   try{
     const response=await fetch(`${API}/v1/properties/${stay.slug}/quote`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({start,end,guests:party,bringingPets,code:trip.code}),signal:controller.signal});
     const result=await response.json();
     if(requestRef.current!==controller)return;
     if(!response.ok)throw Error(response.status===400&&result.error?result.error:'Unable to check your stay. Please try again.');
     setQuote({...snapshot,response:result});
     if(continueToDetails){
       const estimate=reviewQuote({trip,quote:result,today:data.today,capacity:stay.guests});
       onContinue({...trip,estimate});
     }
   }catch(err){
     if(requestRef.current===controller&&!controller.signal.aborted)setMessage(err.message||'Unable to verify your stay. Please try again.');
     if(requestRef.current===controller&&controller.signal.aborted)setMessage('Availability check timed out. Please try again.');
   }finally{
     clearTimeout(timer);
     if(requestRef.current===controller){requestRef.current=null;setApplying(false);setChecking(false);}
   }
 }
 return <div className={styles.directCalendarScreen}>
   <h2 id={titleId} ref={headingRef} tabIndex={-1}>Book directly</h2>
   <p id={descriptionId} className={styles.dialogIntro}>Choose your check-in and check-out dates, then review your stay. Online payment is coming soon.</p>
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
     <label className={styles.petChoice}><input type="checkbox" checked={bringingPets} onChange={e=>{setBringingPets(e.target.checked);resetQuote();}}/><span><strong>Bringing pets?</strong><small>{Number.isSafeInteger(data.petFeeCents)?`${money(data.petFeeCents)} per stay, not per pet`:'Pet fee applies per stay'}</small></span></label>
     {hasBlocked?<p className={styles.error}>Selected dates include unavailable nights. Clear dates and try again.</p>:selected.length&&hasUnknown?<p className={styles.finePrint}>Availability must be confirmed by DefStar.</p>:null}
     <div className={styles.priceBreakdown} aria-label="Reservation price breakdown">
       <div><span>{selected.length?`${selected.length} ${selected.length===1?'night':'nights'}`:'Lodging'}</span><strong>{selected.length?amount(pricing.lodgingSubtotal):'Select dates'}</strong></div>
       <div><span>Cleaning fee</span><strong>{amount(pricing.cleaningFeeCents)}</strong></div>
       <div><span>Pet fee{bringingPets?' (per stay)':''}</span><strong>{amount(pricing.petFeeCents)}</strong></div>
       {pricing.discount>0&&<div><span>{pricing.ownerStay?'Owner stay waiver':'Discount'}</span><strong className={styles.priceSavings}>−{money(pricing.discount)}</strong></div>}
       <div className={styles.priceTotal}><span>Total before taxes</span><strong>{hasPrice?money(pricing.totalBeforeTaxes):'—'}</strong></div>
     </div>
     <p className={styles.finePrint}>Includes cleaning and any selected pet fee. Applicable lodging taxes are not yet calculated.</p>
     <div className={styles.promoForm}><label>Discount code (optional)<input value={code} maxLength={64} onChange={e=>{setCode(e.target.value);resetQuote();}} placeholder="Enter code" autoComplete="off" /></label><button className={styles.copySecondary} disabled={applying||checking||!code.trim()||!selected.length||hasBlocked} type="button" onClick={()=>checkQuote(false)}>{applying?'Checking…':'Apply'}</button></div>
     {currentQuote&&currentQuote.promotionStatus!=='none'&&<p role="status" className={styles.finePrint}>{currentQuote.promotionStatus==='owner_stay'?'Owner stay applied. Lodging, cleaning and pet fees waived.':currentQuote.promotionStatus==='applied'?`Discount applied: ${money(currentQuote.discount)}`:currentQuote.promotionStatus==='pricing_pending'?'Rates are not available to calculate this discount yet.':'This code is not available for the selected stay.'}</p>}
     {message&&<p role="alert" className={styles.error}>{message}</p>}
     <button type="button" className={styles.primary} disabled={loading||checking||applying||!selected.length||hasUnknown||!hasPrice} onClick={()=>checkQuote(true)}>{checking?'Checking availability and price…':'Continue to guest details'} <span aria-hidden="true">→</span></button>
     <button type="button" className={styles.emailReserveAction} disabled={!selected.length||hasBlocked||checking} onClick={()=>onEmail({arrival:start,departure:end,guests:party,pets:bringingPets?'yes':'no',code:currentQuote?.discount>0?code.trim():undefined,estimate:hasPrice?{lodgingSubtotal:pricing.lodgingSubtotal,cleaningFeeCents:pricing.cleaningFeeCents,petFeeCents:pricing.petFeeCents,discount:pricing.discount,totalBeforeTaxes:pricing.totalBeforeTaxes,ownerStay:pricing.ownerStay===true}:null})}>Email reservation request instead</button>
     <p className={styles.finePrint}>No booking or payment is made here. Call <a href={contact.phoneHref}>{contact.phoneDisplay}</a> or email us to confirm your reservation.</p>
   </div>
   <button type="button" className={styles.textButton} onClick={onBack}>← Back to reservation options</button>
 </div>;
}
