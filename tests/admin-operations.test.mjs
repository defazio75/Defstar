import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import * as dates from '../data/booking-dates.mjs';
const require=createRequire(import.meta.url),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{transformSync}=require('next/dist/build/swc');
const source=await readFile(new URL('../app/admin/operations.js',import.meta.url),'utf8'),exports={};
const {code}=transformSync(source,{filename:'operations.jsx',jsc:{parser:{syntax:'ecmascript',jsx:true},transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}});
const styles=new Proxy({}, {get:(_,name)=>name==='__esModule'?false:String(name)});
new Function('require','exports','module',code)(name=>name==='./dashboard.module.css'?styles:name==='../../data/booking-dates.mjs'?dates:require(name),exports,{exports});
const {weekStart,CleaningSchedule,SettingsPanel,CleanersPanel}=exports;
test('cleaner week starts Monday, including across year boundaries',()=>{
  assert.equal(weekStart('2027-01-01'),'2026-12-28');assert.equal(weekStart('2027-01-04'),'2027-01-04');
});
test('cleaner list distinctly identifies direct checkouts, Airbnb candidates and cleaning details',()=>{
  const tasks=[{property_slug:'nickel-plate-beach-cottage',date:'2027-01-02',source:'reservation',status:'scheduled',sameDayArrival:true,notes:'Linen stock',assigned_to:'Fixture Cleaner'},{property_slug:'nickel-plate-beach-house',date:'2027-01-03',source:'airbnb_candidate',status:'needs_review'}];
  const html=renderToStaticMarkup(React.createElement(CleaningSchedule,{tasks,onEdit:()=>{}}));
  for(const word of ['Front house','Back house','Same-day arrival','Verify checkout','Linen stock','Fixture Cleaner','Details'])assert.ok(html.includes(word));
  assert.match(renderToStaticMarkup(React.createElement(CleaningSchedule,{tasks:[],onEdit:()=>{}})),/No known cleans this week/);
});
test('settings and cleaners have separate navigation and actionable supply controls',()=>{
  const props={token:'fixture',revision:0,request:()=>{},onSessionExpired:()=>{},CalendarConnection:()=>null};
  const settings=renderToStaticMarkup(React.createElement(SettingsPanel,props));assert.match(settings,/Calendar connections/);assert.match(settings,/Email templates/);
  const cleaners=renderToStaticMarkup(React.createElement(CleanersPanel,props));assert.match(cleaners,/Weekly cleaning schedule/);assert.match(cleaners,/Supplies needed/);assert.match(cleaners,/Add item/);
});
