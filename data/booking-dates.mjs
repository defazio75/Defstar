import { nextDay, nightsBetween } from './stay-dates.mjs';
export function propertyToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year:'numeric', month:'2-digit',day:'2-digit' }).formatToParts(now);
  const part = type => parts.find(p => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function sixMonthLimit(today) {
  if (!nextDay(today)) throw new Error('Invalid date');
  const [y,m,d] = today.split('-').map(Number);
  const target = new Date(Date.UTC(y,m+5,1));
  const last = new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  target.setUTCDate(Math.min(d,last));
  return target.toISOString().slice(0,10);
}
export function stayNights(start,end) {
  if (!nightsBetween(start,end) || nightsBetween(start,end)>184) return [];
  const days=[]; for(let d=start; d<end; d=nextDay(d)) days.push(d);
  return days;
}
export function insideWindow(start,end,today,limit=sixMonthLimit(today)) {
  return typeof start==='string' && typeof end==='string' && start>=today && end<=limit && stayNights(start,end).length>0;
}
