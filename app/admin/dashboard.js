"use client";
import {useCallback,useEffect,useMemo,useState} from 'react';
import {propertyToday} from '../../data/booking-dates.mjs';
import {nextDay,nightsBetween} from '../../data/stay-dates.mjs';
import styles from './dashboard.module.css';
import {CleanersPanel,SettingsPanel} from './operations';
import {PropertyDetailsPanel} from './property-details';

const API=(process.env.NEXT_PUBLIC_BOOKING_API_URL||'https://defstar-booking-api.onrender.com').replace(/\/$/,'');
const properties=[
  {slug:'nickel-plate-beach-cottage',name:'Front house',title:'Nickel Plate Beach Cottage',beds:'2 bedrooms · 6 guests',photo:'/images/properties/beach-cottage-1.webp'},
  {slug:'nickel-plate-beach-house',name:'Back house',title:'Nickel Plate Beach House',beds:'4 bedrooms · 10 guests',photo:'/images/properties/beach-house-1.webp'},
];
const money=cents=>cents==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const stayDateLabel=d=>d?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z')):'—';
const dateLabel=d=>d?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z')):'—';
const getMonth=offset=>{const today=propertyToday();return shiftMonth(today.slice(0,7),offset);};
function shiftMonth(month,n){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-1+n,1)).toISOString().slice(0,7);}
const monthLabel=m=>new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
const title=s=>String(s||'Not recorded').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const sourceTitle=s=>({direct:'Direct',phone:'Phone',manual:'Manual',airbnb:'Airbnb',vrbo:'Vrbo',booking_com:'Booking.com',owner:'Owner'}[s]||title(s));
const propName=slug=>properties.find(p=>p.slug===slug)?.name||slug;
const active=r=>['confirmed','checked_in','checked_out'].includes(r.state);
const covers=(r,d)=>d>=r.start&&d<r.end;
function dayInfo(data,slug,day){
  const property=data?.properties.find(p=>p.slug===slug);
  if(!property)return {label:'Checking',status:'unknown'};
  const bookings=data.reservations.filter(r=>r.property_slug===slug&&r.check_in<=day&&r.check_out>day);
  const booked=bookings.find(active);if(booked)return {label:booked.guest_name||'Reserved',status:'reserved',booking:booked};
  const hold=bookings.find(r=>r.active_hold);if(hold)return {label:'Payment hold',status:'held',booking:hold};
  const block=property.localBlocks.find(r=>covers(r,day));if(block)return {label:block.manageable?'Manual block':title(block.source)+' block',status:'blocked',block};
  if(property.externalRanges.some(r=>covers(r,day)))return {label:'Airbnb block',status:'external'};
  if(day<data.today)return {label:'Past date',status:'past'};
  return property.feedVerified&&!data.truncated?{label:'Available',status:'available'}:{label:'Unverified',status:'unknown'};
}
async function request(path,token,body,signal){
  const headers={};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';
  const res=await fetch(API+'/v1/admin/'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal});
  const data=await res.json().catch(()=>({}));if(!res.ok){const e=Error(data.error||'Could not reach the dashboard.');e.status=res.status;throw e;}return data;
}
function Login({onLogin,message}){
  const [password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(message||'');
  async function submit(e){e.preventDefault();setBusy(true);setError('');try{const r=await request('login',null,{password});setPassword('');onLogin(r.token);}catch(e){setError(e.message);}finally{setBusy(false);}}
  return <main className={styles.loginPage}><section className={styles.loginCard}><div className={styles.brand}><span className={styles.mark}>D</span><div>DEFSTAR<span>MANAGEMENT</span></div></div>
    <h1>Reservation management</h1><p>Enter your dashboard password to access both properties.</p>
    <form onSubmit={submit} className={styles.loginForm}><label htmlFor="dashboard-password">Password</label><input id="dashboard-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required maxLength={128} placeholder="Enter password" autoFocus/>
      {error&&<p role="alert" className={styles.error}>{error}</p>}
      <button type="submit" className={styles.primary} disabled={busy||!password}>{busy?'Signing in…':'Sign in'}</button>
    </form><p className={styles.private}>Private access for DefStar management and property ownership.</p></section></main>;
}
function MonthNavigation({month,onMonthChange}){
  return <div className={styles.period} role="group" aria-label="Choose month"><button type="button" className={styles.secondary} aria-label="Previous month" onClick={()=>onMonthChange(shiftMonth(month,-1))}>‹</button><span className={styles.monthLabel} aria-live="polite">{monthLabel(month)}</span><button type="button" className={styles.secondary} aria-label="Next month" onClick={()=>onMonthChange(shiftMonth(month,1))}>›</button><button type="button" className={styles.textButton} onClick={()=>onMonthChange(getMonth(0))}>Today</button></div>;
}
function Calendar({month,onMonthChange,data,propertySlug,onPropertyChange,onSelect,onBlock}){
  const property=properties.find(p=>p.slug===propertySlug)||properties[0];
  const first=month+'-01',end=shiftMonth(month,1)+'-01',blank=new Date(first+'T00:00:00Z').getUTCDay(),days=[];
  for(let i=0;i<blank;i++)days.push(null);
  for(let d=first;d<end;d=nextDay(d))days.push(d);
  while(days.length%7)days.push(null);
  return <section className={styles.card}><div className={styles.cardTitle}><div><h2>Availability calendar</h2><p>{property.title} · nights only · Eastern time</p></div><button className={styles.secondary} onClick={()=>onBlock(null,{slug:property.slug})}>Block dates</button></div>
    <div className={styles.calendarControls}><div className={styles.propertyToggle} role="group" aria-label="Calendar property">{properties.map(p=><button key={p.slug} type="button" aria-pressed={property.slug===p.slug} className={property.slug===p.slug?styles.propertyToggleActive:undefined} onClick={()=>onPropertyChange(p.slug)}>{p.name}</button>)}</div><MonthNavigation month={month} onMonthChange={onMonthChange}/></div>
    <div className={styles.legend}>{[['reserved','Reservation'],['external','Airbnb block'],['blocked','Manual block'],['held','Payment hold'],['available','Available'],['unknown','Unverified']].map(([key,label])=><span key={key}><i className={styles[key]}/>{label}</span>)}</div>
    <div className={styles.calendarScroll}><div className={styles.calendar}>
      {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><div key={d} className={styles.weekday}>{d}</div>)}
      {days.map((day,i)=>{if(!day)return <div key={'empty'+i} className={styles.emptyDay}/>;const info=dayInfo(data,property.slug,day);return <div key={day} className={styles.day}><div className={styles.dayNumber}><span className={day===data?.today?styles.today:''}>{Number(day.slice(8))}</span></div><button className={styles.dayStatus+' '+styles[info.status]} title={property.name+': '+info.label} aria-label={dateLabel(day)+' · '+property.name+' · '+info.label} disabled={!info.booking&&!info.block&&info.status!=='available'} onClick={()=>info.booking?onSelect(info.booking):info.block?onBlock(info.block):onBlock(null,{slug:property.slug,start:day,end:nextDay(day)})}><span>{info.label}</span></button></div>;})}
    </div></div>
  </section>;
}
function CalendarConnection({links}){
  const [copied,setCopied]=useState(''),[problem,setProblem]=useState('');
  async function copy(slug,url){try{await navigator.clipboard.writeText(url);setCopied(slug);setProblem('');}catch{setProblem('Select and copy the link manually.');}}
  return <section className={styles.card}><div className={styles.cardTitle}><div><h2>Airbnb calendar connections</h2><p>Import the matching DefStar calendar into each Airbnb listing. Do not share these private links with guests.</p></div></div>
    <div className={styles.connectionGrid}>{properties.map(p=><article key={p.slug} className={styles.connection}><div><h3>{p.name}</h3><p>{p.title}</p></div>{links?.[p.slug]?<><label htmlFor={'feed-'+p.slug}>DefStar calendar URL</label><div className={styles.copyRow}><input id={'feed-'+p.slug} readOnly value={links[p.slug]} onFocus={e=>e.target.select()} aria-label={p.name+' calendar link'}/><button className={styles.secondary} onClick={()=>copy(p.slug,links[p.slug])}>{copied===p.slug?'Copied':'Copy link'}</button></div></>:<p className={styles.muted}>Calendar link is not available yet.</p>}</article>)}</div>
    {problem&&<p className={styles.error} role="status">{problem}</p>}
    <p className={styles.muted}>In Airbnb, select the matching listing calendar, open Availability → Connect calendars, import the URL and name it DefStar. Refresh and verify blocked nights. Airbnb refreshes periodically, so continue checking both calendars before accepting reservations.</p>
    <a className={styles.textButton} href="https://www.airbnb.com/help/article/99" target="_blank" rel="noopener noreferrer">Airbnb calendar instructions</a></section>;
}
function ReservationFilters({query,status,onQuery,onStatus}){
  return <div className={styles.filters}><input aria-label="Search reservations" placeholder="Search guest, property or reference" maxLength={120} value={query} onChange={e=>onQuery(e.target.value)}/><select aria-label="Filter reservation status" value={status} onChange={e=>onStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Confirmed / completed</option><option value="held">Payment holds</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option></select></div>;
}
function ReservationTable({rows,onSelect}){
  if(!rows.length)return <div className={styles.empty}><h3>No matching reservations</h3><p>Airbnb calendar blocks appear on the calendar, not as guest records.</p></div>;
  return <div className={styles.tableScroll}><table className={styles.table}><thead><tr><th>Guest / reservation</th><th>Property</th><th>Stay</th><th>Status</th><th>Paid</th><th>Source</th></tr></thead><tbody>{rows.map(r=><tr key={r.reference}><td><button className={styles.linkButton} onClick={()=>onSelect(r)}>{r.guest_name||'Guest not recorded'}</button><small>{r.reference.slice(0,15)}…</small></td><td>{propName(r.property_slug)}</td><td>{stayDateLabel(r.check_in)} – {stayDateLabel(r.check_out)}<small>{nightsBetween(r.check_in,r.check_out)} nights</small></td><td><span className={styles.pill+' '+(active(r)?styles.reserved:r.active_hold?styles.held:styles.unknown)}>{title(r.state)}</span></td><td>{money(r.paid_cents-r.refunded_cents)}</td><td>{sourceTitle(r.source)}</td></tr>)}</tbody></table></div>;
}
function ReservationList({rows,onSelect,month}){
  const [query,setQuery]=useState(''),[status,setStatus]=useState('all');
  const filtered=rows.filter(r=>(status==='all'||(status==='active'?active(r):status==='held'?r.active_hold:r.state===status))&&[r.guest_name,r.reference,propName(r.property_slug),sourceTitle(r.source)].filter(Boolean).join(' ').toLowerCase().includes(query.toLowerCase()));
  return <section className={styles.card}><div className={styles.cardTitle}><div><h2>Reservations</h2><p>Stays overlapping {monthLabel(month)} or departing on its first day</p></div><span className={styles.count}>{filtered.length}</span></div>
    <ReservationFilters query={query} status={status} onQuery={setQuery} onStatus={setStatus}/><ReservationTable rows={filtered} onSelect={onSelect}/>
  </section>;
}
function ReservationExplorerControls({filters,onChange}){
  return <div className={styles.reservationControls}>
      <div className={styles.propertyToggle} role="group" aria-label="Reservation time period">{[['upcoming','Upcoming'],['previous','Previous']].map(([key,label])=><button type="button" key={key} aria-pressed={filters.direction===key} className={filters.direction===key?styles.propertyToggleActive:undefined} onClick={()=>onChange('direction',key)}>{label}</button>)}</div>
      <div className={styles.propertyToggle} role="group" aria-label="Reservation property">{[{slug:'all',name:'All houses'},...properties].map(p=><button type="button" key={p.slug} aria-pressed={filters.property===p.slug} className={filters.property===p.slug?styles.propertyToggleActive:undefined} onClick={()=>onChange('property',p.slug)}>{p.name}</button>)}</div>
    </div>;
}
function ReservationExplorer({token,revision,onSelect,onSessionExpired}){
  const [filters,setFilters]=useState({direction:'upcoming',property:'all',status:'all',query:'',page:1});
  const [result,setResult]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0);
  const update=(key,value)=>setFilters(f=>({...f,[key]:value,page:key==='page'?value:1}));
  const requestKey=JSON.stringify([filters,revision,retry]);
  const current=result?.key===requestKey?result.data:null;
  useEffect(()=>{const ctrl=new AbortController();setLoading(true);setError('');
    const timer=setTimeout(()=>request('reservations',token,filters,ctrl.signal).then(data=>{if(!ctrl.signal.aborted){setResult({key:requestKey,data});setLoading(false);}}).catch(e=>{if(ctrl.signal.aborted)return;setLoading(false);if(e.status===401)onSessionExpired();else setError(e.message);}),200);
    return()=>{clearTimeout(timer);ctrl.abort();};
  },[token,requestKey,onSessionExpired]);
  return <section className={styles.card}><div className={styles.cardTitle}><div><h2>{filters.direction==='upcoming'?'Upcoming reservations':'Previous reservations'}</h2><p>{filters.direction==='upcoming'?'Current stays and future bookings, earliest first.':'Completed and past stays, most recent first.'}</p></div>{current&&<span className={styles.count}>{current.reservations.length}</span>}</div>
    <ReservationExplorerControls filters={filters} onChange={update}/>
    <ReservationFilters query={filters.query} status={filters.status} onQuery={v=>update('query',v)} onStatus={v=>update('status',v)}/>
    {error?<p role="alert" className={styles.error}>{error} <button className={styles.textButton} onClick={()=>setRetry(n=>n+1)}>Retry</button></p>:loading||!current?<p role="status" className={styles.info}>Loading reservations…</p>:<><ReservationTable rows={current.reservations} onSelect={onSelect}/>{(filters.page>1||current.hasMore)&&<div className={styles.pagination}><button className={styles.secondary} disabled={filters.page<=1} onClick={()=>update('page',filters.page-1)}>Previous page</button><span>Page {filters.page}</span><button className={styles.secondary} disabled={!current.hasMore} onClick={()=>update('page',filters.page+1)}>Next page</button></div>}</>}
  </section>;
}
function ReservationEdit({booking,onSubmit,onBack,busy,error}){
  const r=booking,local=['direct','phone','manual','owner'].includes(r.source);
  const canMove=local&&r.state==='confirmed'&&r.check_in>=propertyToday()&&!['scheduled','authorizing','authorized','review','release_pending','capture_pending'].includes(r.security_status);
  const [form,setForm]=useState({name:r.guest_name||'',email:r.guest_email||'',phone:r.guest_phone||'',notes:r.internal_notes||'',guests:r.guests??'',start:r.check_in,end:r.check_out,reason:'',agreed:false});
  const update=(key,value)=>setForm(f=>({...f,[key]:value}));
  const changedStay=form.start!==r.check_in||form.end!==r.check_out||String(form.guests)!==String(r.guests??'');
  return <form className={styles.blockForm} onSubmit={e=>{e.preventDefault();onSubmit('edit-reservation',{...form,guests:form.guests===''?null:Number(form.guests),reference:r.reference,version:r.version});}}>
    <label>Guest name<input value={form.name} maxLength={200} onChange={e=>update('name',e.target.value)} required={!['owner','airbnb','vrbo','booking_com'].includes(r.source)}/></label>
    <label>Guest email<input type="email" value={form.email} maxLength={320} onChange={e=>update('email',e.target.value)}/></label>
    <label>Guest phone<input type="tel" value={form.phone} maxLength={50} onChange={e=>update('phone',e.target.value)}/></label>
    <label>Guest count<input type="number" min="1" max={properties.find(p=>p.slug===r.property_slug)?.name==='Front house'?6:10} value={form.guests} disabled={r.state!=='confirmed'} onChange={e=>update('guests',e.target.value)}/></label>
    <div className={styles.editDates}><label>Check-in<input type="date" min={propertyToday()} value={form.start} disabled={!canMove} onChange={e=>update('start',e.target.value)}/></label><label>Check-out<input type="date" min={nextDay(form.start)} value={form.end} disabled={!canMove} onChange={e=>update('end',e.target.value)}/></label></div>
    <p className={styles.muted}>{canMove?'Move an upcoming stay to available dates with the same number of nights. The original payment, taxes and agreement remain unchanged.':'Date changes are unavailable for this stay. Resolve any existing security authorization or external-channel reservation first.'}</p>
    <label>Private internal notes<textarea rows="4" maxLength={1000} value={form.notes} onChange={e=>update('notes',e.target.value)} placeholder="Payment adjustments, correspondence, or operational notes"/></label>
    <label>Reason for change<input required maxLength={300} value={form.reason} onChange={e=>update('reason',e.target.value)}/></label>
    {changedStay&&<label className={styles.checkLabel}><input type="checkbox" required checked={form.agreed} onChange={e=>update('agreed',e.target.checked)}/> Guest approved the changed stay. I understand the original payment and agreement are preserved and any adjustment or communication is handled separately.</label>}
    {error&&<p className={styles.error} role="alert">{error}</p>}
    <div className={styles.toolbar}><button className={styles.secondary} type="button" disabled={busy} onClick={onBack}>Back</button><button className={styles.primary} type="submit" disabled={busy}>{busy?'Saving…':'Save changes'}</button></div>
  </form>;
}
function ReservationCancel({booking,onSubmit,onBack,busy,error}){
  const [reason,setReason]=useState(''),[ack,setAck]=useState(false);
  return <form className={styles.blockForm} onSubmit={e=>{e.preventDefault();onSubmit('cancel-reservation',{reference:booking.reference,version:booking.version,reason,manualRefundAcknowledged:ack});}}>
    <div className={styles.error}>This cancels the booking and releases its DefStar nights. It does not refund Stripe payments, cancel an Airbnb reservation or send an email.</div>
    <p className={styles.muted}>Recorded payment: {money(booking.paid_cents)}. Check the cancellation policy and issue any applicable refund separately in Stripe.</p>
    <a className={styles.textButton} href="https://dashboard.stripe.com/payments" rel="noopener noreferrer" target="_blank">Open Stripe transactions</a>
    <label>Cancellation reason<input required maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Guest requested cancellation"/></label>
    <label className={styles.checkLabel}><input type="checkbox" required checked={ack} onChange={e=>setAck(e.target.checked)}/> I have handled any applicable refund separately in Stripe, or no refund is due. I understand that the reservation dates will be released.</label>
    {error&&<p className={styles.error} role="alert">{error}</p>}
    <div className={styles.toolbar}><button className={styles.secondary} type="button" disabled={busy} onClick={onBack}>Back</button><button className={styles.danger} type="submit" disabled={busy||!ack||!reason.trim()}>{busy?'Cancelling…':'Cancel reservation'}</button></div>
  </form>;
}
function Detail({booking,onClose,onSave,busy,error}){
  const [mode,setMode]=useState('view');
  useEffect(()=>{setMode('view');},[booking?.reference]);
  if(!booking)return null;
  const r=booking,canEdit=['confirmed','checked_in','checked_out','cancelled'].includes(r.state),canCancel=r.state==='confirmed'&&['direct','phone','manual','owner'].includes(r.source)&&r.check_out>propertyToday();
  const items=[['Guest',r.guest_name||'Not recorded'],['Email',r.guest_email||'Not recorded'],['Phone',r.guest_phone||'Not recorded'],['Property',propName(r.property_slug)],['Check-in',dateLabel(r.check_in)+' · 4 PM'],['Check-out',dateLabel(r.check_out)+' · 10 AM'],['Guests',r.guests??'Not recorded'],['Pets',r.bringing_pets?'Yes':'No'],['Source',sourceTitle(r.source)],['Status',title(r.state)],['Lodging',money(r.lodging_cents)],['Cleaning',money(r.cleaning_cents)],['Pet fee',money(r.pet_fee_cents)],['Discount',money(r.discount_cents)],['Lodging taxes',money(r.tax_cents)],['Total due',money(r.total_due_cents)],['Paid',money(r.paid_cents)],['Refunded in DefStar ledger',money(r.refunded_cents)],['Deposit required',money(r.security_required_cents)],['Authorization status',title(r.security_status)],['Confirmation email',title(r.email_status)],['Internal notes',r.internal_notes||'None']];
  return <div className={styles.overlay} onClick={()=>{if(!busy)onClose();}}><section role="dialog" aria-modal="true" aria-label="Reservation details" className={styles.drawer} onClick={e=>e.stopPropagation()}><div className={styles.cardTitle}><div><h2>{mode==='edit'?'Edit reservation':mode==='cancel'?'Cancel reservation':'Reservation details'}</h2><p>{r.reference}</p></div><button className={styles.secondary} disabled={busy} onClick={onClose}>Close</button></div>
  {mode==='edit'?<ReservationEdit booking={r} onSubmit={onSave} onBack={()=>setMode('view')} busy={busy} error={error}/>:mode==='cancel'?<ReservationCancel booking={r} onSubmit={onSave} onBack={()=>setMode('view')} busy={busy} error={error}/>:<><div className={styles.reservationActions}>{canEdit&&<button className={styles.primary} onClick={()=>setMode('edit')}>Edit reservation</button>}{canCancel&&<button className={styles.danger} onClick={()=>setMode('cancel')}>Cancel reservation</button>}<a className={styles.secondary} href="https://dashboard.stripe.com/payments" target="_blank" rel="noopener noreferrer">Stripe payments</a></div><dl className={styles.details}>{items.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p className={styles.muted}>Amounts reflect the DefStar reservation ledger. Refunds issued in Stripe are not yet synchronized; confirm current amounts in Stripe. External payment amounts may not be recorded.</p></>}
  </section></div>;
}
function BlockDialog({initial,existing,onClose,onSave,busy,error}){
  const [slug,setSlug]=useState(initial?.slug||properties[0].slug),[start,setStart]=useState(initial?.start||propertyToday()),[end,setEnd]=useState(initial?.end||nextDay(propertyToday()));
  return <div className={styles.overlay} onClick={onClose}><section role="dialog" aria-modal="true" aria-label="Calendar block" className={styles.drawer} onClick={e=>e.stopPropagation()}><div className={styles.cardTitle}><div><h2>{existing?'Calendar block':'Block dates'}</h2><p>{existing?'Review dates unavailable for direct bookings.':'Close inventory without creating a paid reservation.'}</p></div><button className={styles.secondary} onClick={onClose} disabled={busy}>Close</button></div>
    {existing?<><dl className={styles.details}><div><dt>Property</dt><dd>{propName(existing.property_slug)}</dd></div><div><dt>Start</dt><dd>{dateLabel(existing.start)}</dd></div><div><dt>End (exclusive)</dt><dd>{dateLabel(existing.end)}</dd></div><div><dt>Source</dt><dd>{title(existing.source)}</dd></div></dl>{existing.manageable?<button className={styles.danger} disabled={busy} onClick={()=>{if(window.confirm('Release this manual block for direct bookings?'))onSave('release-block',{id:existing.id});}}>{busy?'Releasing…':'Release manual block'}</button>:<p>This block was created outside this dashboard and cannot be removed here.</p>}</>:
    <form className={styles.blockForm} onSubmit={e=>{e.preventDefault();onSave('block',{slug,start,end});}}><label>Property<select value={slug} onChange={e=>setSlug(e.target.value)}>{properties.map(p=><option key={p.slug} value={p.slug}>{p.title}</option>)}</select></label><label>First blocked night<input type="date" min={propertyToday()} value={start} onChange={e=>{setStart(e.target.value);if(end<=e.target.value)setEnd(nextDay(e.target.value));}} required/></label><label>End date (not blocked)<input type="date" min={nextDay(start)} value={end} onChange={e=>setEnd(e.target.value)} required/></label><p className={styles.muted}>This blocks direct bookings and appears in the DefStar outbound calendar. Airbnb is updated only after its matching feed is imported and refreshed.</p><button type="submit" className={styles.primary} disabled={busy}>{busy?'Checking availability…':'Block dates'}</button></form>}
    {error&&<p className={styles.error} role="alert">{error}</p>}</section></div>;
}
export default function AdminDashboard(){
  const [token,setToken]=useState(null),[loginMessage,setLoginMessage]=useState(''),[month,setMonth]=useState(()=>getMonth(0)),[data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[revision,setRevision]=useState(0),[view,setView]=useState('overview'),[calendarProperty,setCalendarProperty]=useState(properties[0].slug),[selected,setSelected]=useState(null),[blockDialog,setBlockDialog]=useState(null),[blockBusy,setBlockBusy]=useState(false),[blockError,setBlockError]=useState(''),[notice,setNotice]=useState(''),[reservationBusy,setReservationBusy]=useState(false),[reservationError,setReservationError]=useState('');
  const start=month+'-01',end=shiftMonth(month,1)+'-01';
  const isCalendarView=view==='overview'||view==='calendar';
  useEffect(()=>{if(!token||!isCalendarView)return;const ctrl=new AbortController();setData(null);setError('');setLoading(true);request('dashboard?start='+start+'&end='+end,token,undefined,ctrl.signal).then(d=>{setData(d);setLoading(false);}).catch(e=>{if(ctrl.signal.aborted)return;setLoading(false);if(e.status===401){setToken(null);setLoginMessage('Session expired. Please sign in again.');}else setError(e.message);});return()=>ctrl.abort();},[token,start,end,revision,isCalendarView]);
  useEffect(()=>{const handler=e=>{if(e.key==='Escape'){if(!reservationBusy)setSelected(null);if(!blockBusy)setBlockDialog(null);}};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[blockBusy,reservationBusy]);
  const stats=useMemo(()=>{const r=data?.reservations||[];return {bookings:r.filter(active).length,arrivals:r.filter(x=>active(x)&&x.check_in>=start&&x.check_in<end).length,departures:r.filter(x=>active(x)&&x.check_out>=start&&x.check_out<end).length,net:r.reduce((sum,x)=>sum+x.paid_cents-x.refunded_cents,0)};},[data,start,end]);
  const handleSessionExpired=useCallback(()=>{setToken(null);setData(null);setSelected(null);setLoginMessage('Session expired. Please sign in again.');},[]);
  async function logout(){const current=token;setToken(null);setData(null);setSelected(null);setBlockDialog(null);setLoginMessage('');try{await request('logout',current,{});}catch{}}
  function selectReservation(r){setReservationError('');setSelected(r);}
  async function saveReservation(path,body){setReservationBusy(true);setReservationError('');try{await request(path,token,body);setNotice(path==='cancel-reservation'?'Reservation cancelled. Dates released in DefStar; no Stripe refund was issued.':'Reservation updated. Stripe charges and original agreement remain unchanged.');setSelected(null);setRevision(n=>n+1);}catch(e){if(e.status===401){setToken(null);setData(null);setSelected(null);setLoginMessage('Session expired. Please sign in again.');}else setReservationError(e.message);}finally{setReservationBusy(false);}}
  function openBlock(existing,initial){setBlockError('');setBlockDialog({existing,initial});}
  async function saveBlock(path,body){setBlockBusy(true);setBlockError('');try{await request(path,token,body);setNotice(path==='block'?'Dates blocked for direct bookings.':'Manual block released.');setBlockDialog(null);setRevision(n=>n+1);}catch(e){if(e.status===401){setToken(null);setData(null);setBlockDialog(null);setLoginMessage('Session expired. Please sign in again.');}else setBlockError(e.message);}finally{setBlockBusy(false);}}
  if(!token)return <Login message={loginMessage} onLogin={t=>{setToken(t);setLoginMessage('');setNotice('');setRevision(n=>n+1);}}/>;
  const selectedData=data?.start===start&&data?.end===end?data:null;
  return <main className={styles.workspace}><aside className={styles.sidebar}><div className={styles.brand}><span className={styles.mark}>D</span><div>DEFSTAR<span>MANAGEMENT</span></div></div><nav aria-label="Dashboard sections">{[['overview','Overview'],['calendar','Calendar'],['reservations','Reservations'],['cleaners','Cleaners'],['propertyDetails','Property Details'],['settings','Settings']].map(([key,label])=><button key={key} className={view===key?styles.navActive:styles.navButton} onClick={()=>setView(key)}>{label}</button>)}</nav><div className={styles.sideBottom}><span>Private dashboard</span><button onClick={logout}>Sign out</button></div></aside>
    <div className={styles.content}><header className={styles.header}><div><p className={styles.eyebrow}>RESERVATION MANAGEMENT</p><h1>{{overview:'Overview',calendar:'Calendar',reservations:'Reservations',cleaners:'Cleaners',propertyDetails:'Property Details',settings:'Settings'}[view]}</h1></div><div className={styles.toolbar}><button className={styles.secondary} onClick={()=>setRevision(n=>n+1)} disabled={isCalendarView&&loading}>Refresh</button>{(isCalendarView||view==='reservations')&&<button className={styles.primary} onClick={()=>openBlock(null,view==='reservations'?undefined:{slug:calendarProperty})}>Block dates</button>}</div></header>
    {notice&&<div className={styles.notice} role="status">{notice}<button aria-label="Dismiss message" onClick={()=>setNotice('')}>×</button></div>}
    {isCalendarView&&loading&&<p role="status" className={styles.info}>Loading live reservation records… Render may take a moment to wake up.</p>}{isCalendarView&&error&&<div className={styles.error} role="alert">{error} <button className={styles.textButton} onClick={()=>setRevision(n=>n+1)}>Retry</button></div>}
    {isCalendarView&&selectedData?.truncated&&<p className={styles.error}>Some records exceed the display limit; availability is not verified. Contact DefStar to review this month.</p>}
    {view==='overview'&&<><div className={styles.metrics}>{[['Reservations',stats.bookings],['Arrivals',stats.arrivals],['Departures',stats.departures],['Net recorded payment',money(stats.net)]].map(([label,value])=><div key={label} className={styles.metric}><p>{label}</p><strong>{selectedData?value:'—'}</strong><small>{label==='Net recorded payment'?'For listed stays':'Selected month'}</small></div>)}</div><div className={styles.propertyGrid}>{properties.map(p=>{const live=selectedData?.properties.find(x=>x.slug===p.slug);return <article key={p.slug} className={styles.property}><img src={p.photo} alt={p.title}/><div><p>{p.name}</p><h2>{p.title}</h2><span>{p.beds}</span><span className={styles.feed+' '+(live?.feedVerified?styles.available:styles.unknown)}>{live?live.feedVerified?'Airbnb synced':'Airbnb unverified':'Checking calendar'}</span></div></article>;})}</div></>}
    {isCalendarView&&<Calendar month={month} onMonthChange={setMonth} data={selectedData} propertySlug={calendarProperty} onPropertyChange={setCalendarProperty} onSelect={selectReservation} onBlock={openBlock}/>}
    {view==='overview'&&<ReservationList rows={selectedData?.reservations||[]} onSelect={selectReservation} month={month}/>}
    {view==='reservations'&&<ReservationExplorer token={token} revision={revision} onSelect={selectReservation} onSessionExpired={handleSessionExpired}/>}
    {view==='cleaners'&&<CleanersPanel token={token} revision={revision} request={request} onSessionExpired={handleSessionExpired}/>}
    {view==='propertyDetails'&&<PropertyDetailsPanel token={token} revision={revision} request={request} onSessionExpired={handleSessionExpired}/>}
    {view==='settings'&&<SettingsPanel token={token} revision={revision} request={request} onSessionExpired={handleSessionExpired} CalendarConnection={CalendarConnection}/>}
    {isCalendarView&&<p className={styles.footer}>Airbnb availability is imported from calendar feeds and may lag. Confirmed direct reservations and manual blocks are exported on the private DefStar feeds, but Airbnb must import and refresh them.</p>}
    </div><Detail booking={selected} onClose={()=>{if(!reservationBusy)setSelected(null);}} onSave={saveReservation} busy={reservationBusy} error={reservationError}/>{blockDialog&&<BlockDialog {...blockDialog} busy={blockBusy} error={blockError} onSave={saveBlock} onClose={()=>{if(!blockBusy)setBlockDialog(null);}}/>}</main>;
}
