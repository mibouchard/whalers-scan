// Older draft classes in the draftee pool (draftees.js).
//
// Why this exists: the pool covered the last four drafts only, so a free agent from an older class was never scored by
// the nightly minors review, however young he was. Sam Rinzel (CHI 2022 #25 D, 22, Minors Eligible) was dropped by
// Vancouver on Oct 29, 2026 and claimed by Detroit on Nov 2; in between he sat outside the pool, was judged as a
// main-roster add at 2 points in 11 games, and then scored 16 points in his next 16. The league's rule since Dec 4, 2026:
// a free agent with the M badge who is 23 or under and has a draft slot is scored like any other prospect.
//
// So the pool also takes the two classes before its four, kept to players who are 23 or under today and whom Fantrax
// does not mark "Not Eligible" for the minors. These helpers are the pure part, so they can be tested without the network.
export const OLDER_MAX_AGE = 23;

// The two drafts before the pool's four: 2021 and 2022 for the 2026-27 season.
export const olderYears = now => [now - 5, now - 4];

// Whole years of age on a date; both are YYYY-MM-DD. null when the birthdate is missing or unreadable.
export function ageOn(dob, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dob || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) return null;
  const a = +today.slice(0, 4) - +dob.slice(0, 4);
  return today.slice(5) < dob.slice(5) ? a - 1 : a;
}

// Keep an older-class free agent when his age is known and at most maxAge, and Fantrax has not said "Not Eligible".
// m: true = Minors Eligible, false = Not Eligible, null or undefined = the badge could not be read (kept, and counted
// as unchecked, so a failed lookup never hides a player).
export const keepOlder = (r, today, maxAge = OLDER_MAX_AGE) => {
  const a = ageOn(r && r.dob, today);
  return a != null && a <= maxAge && r.m !== false;
};

// Floor for the season ids kept on a row's `seasons` list (ids look like 20222023; the floor sits just below the first
// one kept). It starts at the season that ended with the earlier of his draft and the pool's first draft, so the four
// core classes read exactly as before and an older pick keeps every season from his own draft year on.
export const seasonFloor = (y, coreFirst) => (Math.min(y, coreFirst) - 1) * 10001;
