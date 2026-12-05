// Older draft classes in the draftee pool (src/lib/older.js): the pure rules, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OLDER_MAX_AGE, olderYears, ageOn, keepOlder, seasonFloor } from '../src/lib/older.js';

test('olderYears: the two drafts before the pool\'s four', () => {
  assert.deepEqual(olderYears(2026), [2021, 2022]);   // pool = 2023-2026
  assert.deepEqual(olderYears(2027), [2022, 2023]);
});

test('ageOn: whole years, birthday not yet reached counts one less', () => {
  assert.equal(ageOn('2004-06-25', '2026-10-29'), 22);   // Sam Rinzel on the day Vancouver dropped him
  assert.equal(ageOn('2002-12-05', '2026-12-04'), 23);   // the day before his 24th birthday
  assert.equal(ageOn('2002-12-04', '2026-12-04'), 24);   // on the birthday
  assert.equal(ageOn(null, '2026-12-04'), null);
  assert.equal(ageOn('2004-6-25', '2026-12-04'), null);  // unreadable date: no age, never a guess
});

test('keepOlder: 23 or under, and never a player Fantrax marks Not Eligible', () => {
  const today = '2026-12-04';
  assert.equal(OLDER_MAX_AGE, 23);
  assert.equal(keepOlder({ dob: '2004-06-25', m: true }, today), true);      // badged, 22: the Rinzel case
  assert.equal(keepOlder({ dob: '2004-06-25', m: null }, today), true);      // badge unread: kept, counted as unchecked
  assert.equal(keepOlder({ dob: '2004-06-25' }, today), true);               // badge not asked yet
  assert.equal(keepOlder({ dob: '2004-06-25', m: false }, today), false);    // Not Eligible: a main-roster question, not this pool's
  assert.equal(keepOlder({ dob: '2002-12-04', m: true }, today), false);     // 24 today
  assert.equal(keepOlder({ dob: null, m: true }, today), false);             // no birthdate, no age
  assert.equal(keepOlder(null, today), false);
});

test('seasonFloor: core classes read as before, an older pick keeps every season since his draft', () => {
  // season ids look like 20222023; the floor is a number just below the first season kept
  assert.equal(seasonFloor(2023, 2023), 20222022);   // first core class: the value the tool always used
  assert.equal(seasonFloor(2026, 2023), 20222022);   // any core class: unchanged
  assert.ok(20222023 >= seasonFloor(2025, 2023) && 20212022 < seasonFloor(2025, 2023));   // core: 2022-23 onward
  assert.ok(20212022 >= seasonFloor(2022, 2023) && 20202021 < seasonFloor(2022, 2023));   // 2022 pick: 2021-22 onward
  assert.ok(20202021 >= seasonFloor(2021, 2023) && 20192020 < seasonFloor(2021, 2023));   // 2021 pick: 2020-21 onward
});
