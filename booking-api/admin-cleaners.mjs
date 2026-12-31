import {properties} from './rates.mjs';
import {nextDay} from '../data/stay-dates.mjs';
import {propertyToday} from '../data/booking-dates.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status});
const validDate=d=>typeof d==='string'&&Boolean(nextDay(d));
const validProperty=p=>typeof p==='string'&&Object.hasOwn(properties,p);
const statuses=['needs_review','scheduled','completed','not_needed'];
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const key=(p,d)=>p+'|'+d;
export function cleanersAdmin({pool,load,now=()=>Date.now()}){
  async function week(start){
    if(!validDate(start))throw fail(400,'Choose a valid week.');
    let end=start;for(let i=0;i<7;i++)end=nextDay(end);
    const [{rows:stays},{rows:manualBlocks},{rows:saved},{rows:supplyRows}]=await Promise.all([
      pool.query(`SELECT property_slug,source,check_in::text,check_out::text FROM defstar.reservations WHERE state IN ('confirmed','checked_in','checked_out') AND ((check_out >= $1::date AND check_out < $2::date) OR (check_in >= $1::date AND check_in < $2::date))`,[start,end]),
      pool.query(`SELECT property_slug,start_date::text AS start,end_date::text AS end FROM defstar.external_calendar_blocks WHERE source='maintenance' AND end_date >= $1::date AND end_date < $2::date`,[start,end]),
      pool.query(`SELECT property_slug,clean_date::text AS date,status,assigned_to,notes,updated_at::text AS version FROM defstar.cleaning_tasks WHERE clean_date >= $1::date AND clean_date < $2::date`,[start,end]),
      pool.query(`SELECT id,property_slug,item,purchased,created_at::text FROM defstar.cleaning_supplies WHERE NOT purchased OR updated_at>=clock_timestamp()-interval '30 days' ORDER BY purchased,created_at DESC,id LIMIT 501`)
    ]);
    const schedule=new Map();const inWeek=d=>d>=start&&d<end;
    const arrivals=new Set(stays.filter(r=>inWeek(r.check_in)).map(r=>key(r.property_slug,r.check_in)));
    const candidateArrivals=new Set();
    for(const r of stays){if(!inWeek(r.check_out))continue;const id=key(r.property_slug,r.check_out);schedule.set(id,{property_slug:r.property_slug,date:r.check_out,source:'reservation',status:'scheduled',assigned_to:'',notes:'',version:null});}
    const feeds=await Promise.all(Object.entries(properties).map(async([slug,p])=>{
      const feed=await load(p);
      if(feed){for(const r of feed.ranges){
        if(inWeek(r.start))candidateArrivals.add(key(slug,r.start));
        if(!inWeek(r.end))continue;
        const id=key(slug,r.end);
        // Reflected local reservations and maintenance blocks are not another clean.
        if(schedule.has(id)||manualBlocks.some(b=>b.property_slug===slug&&b.start===r.start&&b.end===r.end))continue;
        schedule.set(id,{property_slug:slug,date:r.end,source:'airbnb_candidate',status:'needs_review',assigned_to:'',notes:'',version:null});
      }}
      return {slug,verified:Boolean(feed)};
    }));
    for(const row of saved){const id=key(row.property_slug,row.date),derived=schedule.get(id);schedule.set(id,{...row,source:derived?.source||'saved'});}
    const tasks=[...schedule.values()].map(t=>({...t,sameDayArrival:arrivals.has(key(t.property_slug,t.date)),possibleAirbnbArrival:candidateArrivals.has(key(t.property_slug,t.date))})).sort((a,b)=>a.date.localeCompare(b.date)||a.property_slug.localeCompare(b.property_slug));
    return {start,end,today:propertyToday(new Date(now())),tasks,feeds,supplies:supplyRows.slice(0,500),suppliesTruncated:supplyRows.length>500};
  }
  async function saveTask(input){
    const {property,date,status,assignedTo='',notes='',version=null}=input;
    if(!validProperty(property)||!validDate(date)||!statuses.includes(status)||typeof assignedTo!=='string'||assignedTo.length>100||typeof notes!=='string'||notes.length>2000||(version!==null&&(typeof version!=='string'||version.length>100)))throw fail(400,'Check the cleaning date, status and notes.');
    const vals=[property,date,status,assignedTo.trim(),notes.trim()];
    const r=version===null?await pool.query(`INSERT INTO defstar.cleaning_tasks(property_slug,clean_date,status,assigned_to,notes) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING updated_at::text AS version`,vals):await pool.query(`UPDATE defstar.cleaning_tasks SET status=$3,assigned_to=$4,notes=$5,updated_at=clock_timestamp() WHERE property_slug=$1 AND clean_date=$2::date AND updated_at::text=$6 RETURNING updated_at::text AS version`,[...vals,version]);
    if(!r.rows.length)throw fail(409,'This clean was updated by someone else. Refresh and reopen it.');
    return {ok:true,version:r.rows[0].version};
  }
  async function addSupply(input){
    const {property,item}=input;if(!validProperty(property)||typeof item!=='string'||item.trim().length<1||item.length>200)throw fail(400,'Select a property and enter the supply needed.');
    const {rows:[row]}=await pool.query(`INSERT INTO defstar.cleaning_supplies(property_slug,item) VALUES($1,$2) RETURNING id`,[property,item.trim()]);return {ok:true,id:row.id};
  }
  async function setSupply(input){
    const {id,purchased}=input;if(typeof id!=='string'||!uuid.test(id)||typeof purchased!=='boolean')throw fail(400,'Invalid supply item.');
    const {rows}=await pool.query(`UPDATE defstar.cleaning_supplies SET purchased=$2,updated_at=clock_timestamp() WHERE id=$1 RETURNING id`,[id,purchased]);if(!rows.length)throw fail(404,'Supply item not found.');return {ok:true};
  }
  return {week,saveTask,addSupply,setSupply};
}
