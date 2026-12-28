// Approved DefStar USD rates, converted once to integer cents. Months are
// January–December; each pair is [Sunday–Thursday, Friday–Saturday].
const cents = dollars => dollars * 100;
const monthly = rows => rows.map(pair => pair.map(cents));
const holidayRates = rates => Object.fromEntries(Object.entries(rates).map(([name,rate])=>[name,cents(rate)]));
export const properties = {
  'nickel-plate-beach-house': {
    capacity:10, calendarEnv:'HOUSE_ICAL_URL',
    monthly:monthly([[99,125],[99,125],[99,125],[175,225],[249,449],[349,649],[399,699],[349,649],[249,449],[149,199],[149,199],[99,125]]),
    holidays:holidayRates({memorialWeekend:749,memorialPremium:799,july4:949,labor:649,thanksgiving:225,christmas:225,newYearsEve:399}),
    overrides:{}, cleaningFeeCents:16500, petFeeCents:10000,
  },
  'nickel-plate-beach-cottage': {
    capacity:6, calendarEnv:'COTTAGE_ICAL_URL',
    monthly:monthly([[75,99],[75,99],[75,99],[125,175],[175,275],[225,325],[249,399],[225,325],[175,275],[125,149],[125,149],[75,99]]),
    holidays:holidayRates({memorialWeekend:275,memorialPremium:349,july4:599,labor:299,thanksgiving:175,christmas:175,newYearsEve:299}),
    overrides:{}, cleaningFeeCents:13500, petFeeCents:10000,
  },
};
const validRate = value => Number.isSafeInteger(value) && value > 0 && value <= 10000000;
const iso = date => date.toISOString().slice(0,10);
function nthWeekday(year,month,weekday,nth) {
  const date=new Date(Date.UTC(year,month-1,1));
  date.setUTCDate(1+(weekday-date.getUTCDay()+7)%7+(nth-1)*7);
  return date;
}
function lastMondayOfMay(year) {
  const date=new Date(Date.UTC(year,4,31));
  date.setUTCDate(date.getUTCDate()-(date.getUTCDay()+6)%7);
  return date;
}
function inHolidayWeekend(date,monday) {
  const start=new Date(monday);start.setUTCDate(start.getUTCDate()-3);
  return date>=iso(start)&&date<iso(monday);
}
// Recurring annual holiday ranges: Friday/Saturday before Memorial Day;
// Sunday–Tuesday Memorial premium; July 3–5; Friday–Sunday before Labor Day;
// Thanksgiving night; Dec 23–26; and Dec 31. Exact date overrides take priority.
function offsetDate(date,days) {
  const copy=new Date(date);copy.setUTCDate(copy.getUTCDate()+days);return iso(copy);
}
export function holidayForDate(date) {
  const year=Number(date.slice(0,4));const mmdd=date.slice(5);
  if(mmdd>='07-03'&&mmdd<='07-05')return 'july4';
  if(mmdd>='12-23'&&mmdd<='12-26')return 'christmas';
  if(mmdd==='12-31')return 'newYearsEve';
  if(date===iso(nthWeekday(year,11,4,4)))return 'thanksgiving';
  const memorial=lastMondayOfMay(year);
  if(date>=offsetDate(memorial,-1)&&date<=offsetDate(memorial,1))return 'memorialPremium';
  if(date>=offsetDate(memorial,-3)&&date<=offsetDate(memorial,-2))return 'memorialWeekend';
  if(inHolidayWeekend(date,nthWeekday(year,9,1,1)))return 'labor';
  return null;
}
export function nightlyRate(property, date) {
  const override=property.overrides[date];
  if (override !== undefined) return validRate(override) ? override : null;
  const holiday=holidayForDate(date);
  if (holiday && property.holidays && Object.hasOwn(property.holidays,holiday)) {
    const rate=property.holidays[holiday];return validRate(rate)?rate:null;
  }
  const rates=property.monthly[Number(date.slice(5,7))-1];
  if (!Array.isArray(rates)) return null;
  const day=new Date(date+'T00:00:00Z').getUTCDay();
  const rate=rates[day===5 || day===6 ? 1:0];
  return validRate(rate) ? rate : null;
}
export function propertyFees(property) {
  return {cleaningFeeCents:validRate(property.cleaningFeeCents)?property.cleaningFeeCents:null,
    petFeeCents:validRate(property.petFeeCents)?property.petFeeCents:null};
}
