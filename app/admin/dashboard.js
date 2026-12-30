"use client";
import {useEffect,useMemo,useState} from 'react';
import {propertyToday} from '../../data/booking-dates.mjs';
import {nextDay,nightsBetween} from '../../data/stay-dates.mjs';
import styles from './dashboard.module.css';

const API=(process.env.NEXT_PUBLIC_BOOKING_API_URL||'https://defstar-booking-api.onrender.com').replace(/\/$/,'');
const properties=[
  {slug:'nickel-plate-beach-cottage',name:'Front house',title:'Nickel Plate Beach Cottage',beds:'2 bedrooms · 6 guests',photo:'/images/properties/beach-cottage-1.webp'},
  {slug:'nickel-plate-beach-house',name:'Back house',title:'Nickel Plate Beach House',beds:'4 bedrooms · 10 guests',photo:'/images/properties/beach-house-1.webp'},
];
const money=cents=>cents==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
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
function Calendar({month,data,onSelect,onBlock}){
  const first=month+'-01',end=shiftMonth(month,1)+'-01',blank=new Date(first+'T00:00:00Z').getUTCDay(),days=[];
  for(let i=0;i<blank;i++)days.push(null);
  for(let d=first;d<end;d=nextDay(d))days.push(d);
  while(days.length%7)days.push(null);
  return <section className={styles.card}><div className={styles.cardTitle}><div><h2>Availability calendar</h2><p>Both properties · nights only · Eastern time</p></div><button className={styles.secondary} onClick={()=>onBlock()}>Block dates</button></div>
    <div className={styles.legend}>{[['reserved','Reservation'],['external','Airbnb block'],['blocked','Manual block'],['held','Payment hold'],['available','Available'],['unknown','Unverified']].map(([key,label])=><span key={key}><i className={styles[key]}/>{label}</span>)}</div>
    <div className={styles.calendarScroll}><div className={styles.calendar}>
      {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=><div key={d} className={styles.weekday}>{d}</div>)}
      {days.map((day,i)=>!day?<div key={'empty'+i} className={styles.emptyDay}/>:<div key={day} className={styles.day}><div className={styles.dayNumber}><span className={day===data?.today?styles.today:''}>{Number(day.slice(8))}</span></div>{properties.map(p=>{const info=dayInfo(data,p.slug,day);return <button key={p.slug} className={styles.dayStatus+' '+styles[info.status]} title={p.name+': '+info.label} disabled={!info.booking&&!info.block&&info.status!=='available'} onClick={()=>info.booking?onSelect(info.booking):info.block?onBlock(info.block):onBlock(null,{slug:p.slug,start:day,end:nextDay(day)})}><b>{p.name==='Front house'?'Front':'Back'}</b><span>{info.label}</span></button>;})}</div>)}
    </div></div>
  </section>;
}
function ReservationList({rows,onSelect}){
  const [query,setQuery]=useState(''),[status,setStatus]=useState('all');
  const filtered=rows.filter(r=>(status==='all'||(status==='active'?active(r):status==='held'?r.active_hold:r.state===status))&&[r.guest_name,r.reference,propName(r.property_slug),sourceTitle(r.source)].filter(Boolean).join(' ').toLowerCase().includes(query.toLowerCase()));
  return <section className={styles.card}><div className={styles.cardTitle}><div><h2>Reservations</h2><p>Stays overlapping the selected month or departing on its first day</p></div><span className={styles.count}>{filtered.length}</span></div>
    <div className={styles.filters}><input aria-label="Search reservations" placeholder="Search guest, property or reference" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Filter reservation status" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All statuses</option><option value="active">Confirmed / completed</option><option value="held">Payment holds</option><option value="cancelled">Cancelled</option><option value="expired">Expired</option></select></div>
    {!filtered.length?<div className={styles.empty}><h3>No matching reservations</h3><p>Airbnb calendar blocks appear on the calendar, not as guest records.</p></div>:<div className={styles.tableScroll}><table className={styles.table}><thead><tr><th>Guest / reservation</th><th>Property</th><th>Stay</th><th>Status</th><th>Paid</th><th>Source</th></tr></thead><tbody>{filtered.map(r=><tr key={r.reference}><td><button className={styles.linkButton} onClick={()=>onSelect(r)}>{r.guest_name||'Guest not recorded'}</button><small>{r.reference.slice(0,15)}…</small></td><td>{propName(r.property_slug)}</td><td>{dateLabel(r.check_in)} – {dateLabel(r.check_out)}<small>{nightsBetween(r.check_in,r.check_out)} nights</small></td><td><span className={styles.pill+' '+(active(r)?styles.reserved:r.active_hold?styles.held:styles.unknown)}>{title(r.state)}</span></td><td>{money(r.paid_cents-r.refunded_cents)}</td><td>{sourceTitle(r.source)}</td></tr>)}</tbody></table></div>}
  </section>;
}
function Detail({booking,onClose}){
  if(!booking)return null;
  const r=booking,items=[['Guest',r.guest_name||'Not recorded'],['Email',r.guest_email||'Not recorded'],['Phone',r.guest_phone||'Not recorded'],['Property',propName(r.property_slug)],['Check-in',dateLabel(r.check_in)+' · 4 PM'],['Check-out',dateLabel(r.check_out)+' · 10 AM'],['Guests',r.guests??'Not recorded'],['Pets',r.bringing_pets?'Yes':'No'],['Source',sourceTitle(r.source)],['Status',title(r.state)],['Lodging',money(r.lodging_cents)],['Cleaning',money(r.cleaning_cents)],['Pet fee',money(r.pet_fee_cents)],['Discount',money(r.discount_cents)],['Lodging taxes',money(r.tax_cents)],['Total due',money(r.total_due_cents)],['Paid',money(r.paid_cents)],['Refunded',money(r.refunded_cents)],['Deposit required',money(r.security_required_cents)],['Authorization status',title(r.security_status)],['Confirmation email',title(r.email_status)]];
  return <div className={styles.overlay} onClick={onClose}><section role="dialog" aria-modal="true" aria-label="Reservation details" className={styles.drawer} onClick={e=>e.stopPropagation()}><div className={styles.cardTitle}><div><h2>Reservation details</h2><p>{r.reference}</p></div><button className={styles.secondary} onClick={onClose}>Close</button></div><dl className={styles.details}>{items.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><p className={styles.muted}>Amounts reflect the DefStar reservation ledger. External payment amounts may not be recorded. Refunds and reservation changes are not enabled in this dashboard.</p></section></div>;
}
function BlockDialog({initial,existing,onClose,onSave,busy,error}){
  const [slug,setSlug]=useState(initial?.slug||properties[0].slug),[start,setStart]=useState(initial?.start||propertyToday()),[end,setEnd]=useState(initial?.end||nextDay(propertyToday()));
  return <div className={styles.overlay} onClick={onClose}><section role="dialog" aria-modal="true" aria-label="Calendar block" className={styles.drawer} onClick={e=>e.stopPropagation()}><div className={styles.cardTitle}><div><h2>{existing?'Calendar block':'Block dates'}</h2><p>{existing?'Review dates unavailable for direct bookings.':'Close inventory without creating a paid reservation.'}</p></div><button className={styles.secondary} onClick={onClose} disabled={busy}>Close</button></div>
    {existing?<><dl className={styles.details}><div><dt>Property</dt><dd>{propName(existing.property_slug)}</dd></div><div><dt>Start</dt><dd>{dateLabel(existing.start)}</dd></div><div><dt>End (exclusive)</dt><dd>{dateLabel(existing.end)}</dd></div><div><dt>Source</dt><dd>{title(existing.source)}</dd></div></dl>{existing.manageable?<button className={styles.danger} disabled={busy} onClick={()=>{if(window.confirm('Release this manual block for direct bookings?'))onSave('release-block',{id:existing.id});}}>{busy?'Releasing…':'Release manual block'}</button>:<p>This block was created outside this dashboard and cannot be removed here.</p>}</>:
    <form className={styles.blockForm} onSubmit={e=>{e.preventDefault();onSave('block',{slug,start,end});}}><label>Property<select value={slug} onChange={e=>setSlug(e.target.value)}>{properties.map(p=><option key={p.slug} value={p.slug}>{p.title}</option>)}</select></label><label>First blocked night<input type="date" min={propertyToday()} value={start} onChange={e=>{setStart(e.target.value);if(end<=e.target.value)setEnd(nextDay(e.target.value));}} required/></label><label>End date (not blocked)<input type="date" min={nextDay(start)} value={end} onChange={e=>setEnd(e.target.value)} required/></label><p className={styles.muted}>This blocks direct booking availability only. Continue managing Airbnb separately until outbound synchronization is connected.</p><button type="submit" className={styles.primary} disabled={busy}>{busy?'Checking availability…':'Block dates'}</button></form>}
    {error&&<p className={styles.error} role="alert">{error}</p>}</section></div>;
}
export default function AdminDashboard(){
  const [token,setToken]=useState(null),[loginMessage,setLoginMessage]=useState(''),[month,setMonth]=useState(()=>getMonth(0)),[data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[revision,setRevision]=useState(0),[view,setView]=useState('overview'),[selected,setSelected]=useState(null),[blockDialog,setBlockDialog]=useState(null),[blockBusy,setBlockBusy]=useState(false),[blockError,setBlockError]=useState(''),[notice,setNotice]=useState('');
  const start=month+'-01',end=shiftMonth(month,1)+'-01';
  useEffect(()=>{if(!token)return;const ctrl=new AbortController();setData(null);setError('');setLoading(true);request('dashboard?start='+start+'&end='+end,token,undefined,ctrl.signal).then(d=>{setData(d);setLoading(false);}).catch(e=>{if(ctrl.signal.aborted)return;setLoading(false);if(e.status===401){setToken(null);setLoginMessage('Session expired. Please sign in again.');}else setError(e.message);});return()=>ctrl.abort();},[token,start,end,revision]);
  useEffect(()=>{const handler=e=>{if(e.key==='Escape'){setSelected(null);if(!blockBusy)setBlockDialog(null);}};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[blockBusy]);
  const stats=useMemo(()=>{const r=data?.reservations||[];return {bookings:r.filter(active).length,arrivals:r.filter(x=>active(x)&&x.check_in>=start&&x.check_in<end).length,departures:r.filter(x=>active(x)&&x.check_out>=start&&x.check_out<end).length,net:r.reduce((sum,x)=>sum+x.paid_cents-x.refunded_cents,0)};},[data,start,end]);
  async function logout(){const current=token;setToken(null);setData(null);setSelected(null);setBlockDialog(null);setLoginMessage('');try{await request('logout',current,{});}catch{}}
  function openBlock(existing,initial){setBlockError('');setBlockDialog({existing,initial});}
  async function saveBlock(path,body){setBlockBusy(true);setBlockError('');try{await request(path,token,body);setNotice(path==='block'?'Dates blocked for direct bookings.':'Manual block released.');setBlockDialog(null);setRevision(n=>n+1);}catch(e){if(e.status===401){setToken(null);setData(null);setBlockDialog(null);setLoginMessage('Session expired. Please sign in again.');}else setBlockError(e.message);}finally{setBlockBusy(false);}}
  if(!token)return <Login message={loginMessage} onLogin={t=>{setToken(t);setLoginMessage('');setNotice('');setRevision(n=>n+1);}}/>;
  const selectedData=data?.start===start&&data?.end===end?data:null;
  return <main className={styles.workspace}><aside className={styles.sidebar}><div className={styles.brand}><span className={styles.mark}>D</span><div>DEFSTAR<span>MANAGEMENT</span></div></div><nav aria-label="Dashboard sections">{[['overview','Overview'],['calendar','Calendar'],['reservations','Reservations']].map(([key,label])=><button key={key} className={view===key?styles.navActive:styles.navButton} onClick={()=>setView(key)}>{label}</button>)}</nav><div className={styles.sideBottom}><span>Private dashboard</span><button onClick={logout}>Sign out</button></div></aside>
    <div className={styles.content}><header className={styles.header}><div><p className={styles.eyebrow}>RESERVATION MANAGEMENT</p><h1>{view==='overview'?'Overview':view==='calendar'?'Calendar':'Reservations'}</h1></div><div className={styles.toolbar}><button className={styles.secondary} onClick={()=>setRevision(n=>n+1)} disabled={loading}>Refresh</button><button className={styles.primary} onClick={()=>openBlock()}>Block dates</button></div></header>
    <div className={styles.period}><button className={styles.secondary} aria-label="Previous month" onClick={()=>setMonth(m=>shiftMonth(m,-1))}>‹</button><h2>{monthLabel(month)}</h2><button className={styles.secondary} aria-label="Next month" onClick={()=>setMonth(m=>shiftMonth(m,1))}>›</button><button className={styles.textButton} onClick={()=>setMonth(getMonth(0))}>Today</button></div>
    {notice&&<div className={styles.notice} role="status">{notice}<button aria-label="Dismiss message" onClick={()=>setNotice('')}>×</button></div>}
    {loading&&<p role="status" className={styles.info}>Loading live reservation records… Render may take a moment to wake up.</p>}{error&&<div className={styles.error} role="alert">{error} <button className={styles.textButton} onClick={()=>setRevision(n=>n+1)}>Retry</button></div>}
    {selectedData?.truncated&&<p className={styles.error}>Some records exceed the display limit; availability is not verified. Contact DefStar to review this month.</p>}
    {view==='overview'&&<><div className={styles.metrics}>{[['Reservations',stats.bookings],['Arrivals',stats.arrivals],['Departures',stats.departures],['Net recorded payment',money(stats.net)]].map(([label,value])=><div key={label} className={styles.metric}><p>{label}</p><strong>{selectedData?value:'—'}</strong><small>{label==='Net recorded payment'?'For listed stays':'Selected month'}</small></div>)}</div><div className={styles.propertyGrid}>{properties.map(p=>{const live=selectedData?.properties.find(x=>x.slug===p.slug);return <article key={p.slug} className={styles.property}><img src={p.photo} alt={p.title}/><div><p>{p.name}</p><h2>{p.title}</h2><span>{p.beds}</span><span className={styles.feed+' '+(live?.feedVerified?styles.available:styles.unknown)}>{live?live.feedVerified?'Airbnb synced':'Airbnb unverified':'Checking calendar'}</span></div></article>;})}</div></>}
    {view!=='reservations'&&<Calendar month={month} data={selectedData} onSelect={setSelected} onBlock={openBlock}/>}
    {view!=='calendar'&&<ReservationList rows={selectedData?.reservations||[]} onSelect={setSelected}/>}
    <p className={styles.footer}>Airbnb availability is imported from calendar feeds and may lag. Direct reservations are not yet exported to Airbnb. The dashboard never displays card numbers or door codes.</p>
    </div><Detail booking={selected} onClose={()=>setSelected(null)}/>{blockDialog&&<BlockDialog {...blockDialog} busy={blockBusy} error={blockError} onSave={saveBlock} onClose={()=>{if(!blockBusy)setBlockDialog(null);}}/>}</main>;
}
