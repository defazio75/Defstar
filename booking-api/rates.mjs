// USD cents. Replace each null with approved [Sunday–Thursday, Friday–Saturday]
// rates. Monthly prices repeat annually; overrides use an exact YYYY-MM-DD key.
export const properties = {
  'nickel-plate-beach-house': { capacity:10, calendarEnv:'HOUSE_ICAL_URL', monthly:Array(12).fill(null), overrides:{} },
  'nickel-plate-beach-cottage': { capacity:6, calendarEnv:'COTTAGE_ICAL_URL', monthly:Array(12).fill(null), overrides:{} },
};
const validRate = value => Number.isSafeInteger(value) && value > 0 && value <= 10000000;
export function nightlyRate(property, date) {
  const override=property.overrides[date];
  if (override !== undefined) return validRate(override) ? override : null;
  const rates=property.monthly[Number(date.slice(5,7))-1];
  if (!Array.isArray(rates)) return null;
  const day=new Date(date+'T00:00:00Z').getUTCDay();
  const rate=rates[day===5 || day===6 ? 1:0];
  return validRate(rate) ? rate : null;
}
