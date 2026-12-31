import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import * as bookingDates from '../data/booking-dates.mjs';
import * as stayDates from '../data/stay-dates.mjs';

const require=createRequire(import.meta.url);
const React=require('react');
const {transformSync}=require('next/dist/build/swc');
const {renderToStaticMarkup}=require('react-dom/server');
const source=await readFile(new URL('../app/admin/dashboard.js',import.meta.url),'utf8');
const {code}=transformSync(source+'\nexport {Calendar,MonthNavigation,ReservationExplorerControls,ReservationExplorer};',{filename:'dashboard.jsx',jsc:{parser:{syntax:'ecmascript',jsx:true},transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}});
const exports={};
const styles=new Proxy({}, {get:(_,name)=>name==='__esModule'?false:String(name)});
new Function('require','exports','module',code)(name=>{
  if(name==='./dashboard.module.css')return styles;
  if(name==='./property-details')return {PropertyDetailsPanel:()=>null};
  if(name==='./operations')return {CleanersPanel:()=>null,SettingsPanel:()=>null};
  if(name==='../../data/booking-dates.mjs')return bookingDates;
  if(name==='../../data/stay-dates.mjs')return stayDates;
  return require(name);
},exports,{exports});
const {Calendar,MonthNavigation,ReservationExplorerControls,ReservationExplorer}=exports;
const front='nickel-plate-beach-cottage',back='nickel-plate-beach-house';
const frontBooking={property_slug:front,guest_name:'Front fixture',state:'confirmed',check_in:'2027-01-03',check_out:'2027-01-04'};
const backBooking={property_slug:back,guest_name:'Back fixture',state:'confirmed',check_in:'2027-01-04',check_out:'2027-01-05'};
const data={today:'2027-01-01',reservations:[frontBooking,backBooking],properties:[{slug:front,feedVerified:true,localBlocks:[],externalRanges:[]},{slug:back,feedVerified:true,localBlocks:[],externalRanges:[{start:'2027-01-03',end:'2027-01-04'}]}]};
const elements=(tree,predicate)=>{if(!React.isValidElement(tree))return [];return [...(predicate(tree)?[tree]:[]),...React.Children.toArray(tree.props.children).flatMap(child=>elements(child,predicate))]};
const find=(tree,predicate)=>{const result=elements(tree,predicate);assert.equal(result.length,1);return result[0]};
const button=(tree,label)=>find(tree,el=>el.type==='button'&&el.props.children===label);
const dateButton=(tree,title)=>find(tree,el=>el.type==='button'&&el.props.title===title);

test('calendar toggle displays only the selected house and preserves correct date statuses and actions',()=>{
  const selections=[],blocks=[],propertyChanges=[];
  const props={month:'2027-01',data,onSelect:r=>selections.push(r),onBlock:(...args)=>blocks.push(args),onPropertyChange:s=>propertyChanges.push(s)};
  let tree=Calendar({...props,propertySlug:front});
  assert.equal(button(tree,'Front house').props['aria-pressed'],true);
  assert.equal(button(tree,'Back house').props['aria-pressed'],false);
  assert.equal(elements(tree,e=>e.type==='button'&&e.props.title?.startsWith('Front house:')).length,31);
  assert.equal(elements(tree,e=>e.type==='button'&&e.props.title?.startsWith('Back house:')).length,0);
  dateButton(tree,'Front house: Front fixture').props.onClick();assert.equal(selections.pop(),frontBooking);
  button(tree,'Back house').props.onClick();assert.equal(propertyChanges.pop(),back);
  tree=Calendar({...props,propertySlug:back});
  assert.equal(button(tree,'Back house').props['aria-pressed'],true);
  assert.equal(elements(tree,e=>e.type==='button'&&e.props.title?.startsWith('Back house:')).length,31);
  assert.equal(elements(tree,e=>e.type==='button'&&e.props.title?.startsWith('Front house:')).length,0);
  assert.equal(dateButton(tree,'Back house: Airbnb block').props.disabled,true);
  dateButton(tree,'Back house: Back fixture').props.onClick();assert.equal(selections.pop(),backBooking);
  const checkout=find(tree,e=>e.type==='button'&&e.props['aria-label']==='Jan 5 · Back house · Available');
  checkout.props.onClick();assert.deepEqual(blocks.pop(),[null,{slug:back,start:'2027-01-05',end:'2027-01-06'}]);
  button(tree,'Block dates').props.onClick();assert.deepEqual(blocks.pop(),[null,{slug:back}]);
  assert.match(renderToStaticMarkup(tree),/Nickel Plate Beach House/);
  assert.doesNotMatch(renderToStaticMarkup(tree),/Front fixture/);
});


test('month navigation lives inside the calendar and changes the month without changing the selected property',()=>{
  const months=[];const month='2027-01';
  const tree=Calendar({month,data,propertySlug:back,onMonthChange:m=>months.push(m),onPropertyChange:()=>{throw Error('Property changed unexpectedly')},onSelect:()=>{},onBlock:()=>{}});
  const controls=find(tree,e=>e.type==='div'&&e.props.className==='calendarControls');
  const nav=find(controls,e=>e.type===MonthNavigation);
  assert.equal(nav.props.month,month);
  const rendered=MonthNavigation(nav.props);
  find(rendered,e=>e.props['aria-label']==='Previous month').props.onClick();
  find(rendered,e=>e.props['aria-label']==='Next month').props.onClick();
  assert.deepEqual(months,['2026-12','2027-02']);
  assert.match(renderToStaticMarkup(tree),/January 2027/);
  assert.equal(button(tree,'Back house').props['aria-pressed'],true);
});


test('reservation explorer has independent time and property toggles and no month selector',()=>{
  const changes=[];const props={filters:{direction:'previous',property:back},onChange:(...args)=>changes.push(args)};
  const controls=ReservationExplorerControls(props);
  assert.equal(button(controls,'Previous').props['aria-pressed'],true);
  assert.equal(button(controls,'Back house').props['aria-pressed'],true);
  button(controls,'Upcoming').props.onClick();button(controls,'Front house').props.onClick();button(controls,'All houses').props.onClick();
  assert.deepEqual(changes,[['direction','upcoming'],['property',front],['property','all']]);
  const html=renderToStaticMarkup(React.createElement(ReservationExplorer,{token:'fixture',revision:0,onSelect:()=>{},onSessionExpired:()=>{}}));
  assert.match(html,/Upcoming reservations/);assert.match(html,/Reservation time period/);assert.match(html,/Reservation property/);assert.doesNotMatch(html,/Choose month/);
});
