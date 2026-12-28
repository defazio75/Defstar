// Dates are local calendar dates, not elapsed hours (DST-safe night counts).
export function localToday(now = new Date()) {
  const pad = n => String(n).padStart(2, "0");
  return [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join("-");
}
function dateValue(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return NaN;
  const ms = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date ? ms : NaN;
}
export function nightsBetween(start, end) {
  const n = (dateValue(end) - dateValue(start)) / 86400000;
  return Number.isFinite(n) && n > 0 ? n : 0;
}
export function nextDay(date) {
  const ms = dateValue(date);
  return Number.isFinite(ms) ? new Date(ms + 86400000).toISOString().slice(0, 10) : "";
}
export function validStay(start, end, guests, capacity, today = localToday()) {
  const count = Number(guests);
  return start >= today && nightsBetween(start, end) > 0 &&
    Number.isInteger(count) && count >= 1 && count <= capacity;
}
