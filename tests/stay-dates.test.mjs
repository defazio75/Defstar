import test from "node:test";
import assert from "node:assert/strict";
import { nightsBetween, nextDay, validStay, localToday } from "../data/stay-dates.mjs";

test("night count uses calendar dates and crosses DST", () => {
  assert.equal(nightsBetween("2027-03-13", "2027-03-15"), 2);
  assert.equal(nightsBetween("2027-11-06", "2027-11-08"), 2);
  assert.equal(nightsBetween("2027-01-02", "2027-01-02"), 0);
  assert.equal(nightsBetween("2027-01-03", "2027-01-02"), 0);
  assert.equal(nightsBetween("2027-02-30", "2027-03-03"), 0);
  assert.equal(nightsBetween("", "2027-03-03"), 0);
});
test("checkout minimum crosses month and year boundaries", () => {
  assert.equal(nextDay("2027-12-31"), "2028-01-01");
  assert.equal(nextDay("2028-02-28"), "2028-02-29");
  assert.equal(nextDay("invalid"), "");
});
test("validates dates and guest capacity", () => {
  const today = "2027-01-01";
  assert.equal(validStay("2027-01-01", "2027-01-02", "6", 6, today), true);
  assert.equal(validStay("2027-01-01", "2027-01-02", "7", 6, today), false);
  assert.equal(validStay("2027-01-01", "2027-01-02", "1.5", 6, today), false);
  assert.equal(validStay("2026-12-31", "2027-01-02", "2", 6, today), false);
  assert.equal(validStay("2027-01-02", "2027-01-01", "1", 6, today), false);
  assert.equal(localToday(new Date(2027, 0, 3, 23, 30)), "2027-01-03");
});
