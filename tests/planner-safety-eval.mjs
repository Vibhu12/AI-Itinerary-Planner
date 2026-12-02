import assert from 'node:assert/strict';
import {generate} from '../dist/engine.mjs';
import {deterministicFallback, validateGroundedPlan} from '../dist/ai/grounding.mjs';
import {RequestCoordinator} from '../dist/ai/request-coordinator.mjs';

const preferences = {
  city:'mallorca', days:3, group:'couple', pace:'balanced',
  interests:['culture', 'food'], date:'2027-02-09'
};

const valid = generate(preferences);
assert.equal(validateGroundedPlan(valid, preferences).ok, true, 'catalogue plan must pass');

const inventedVenue = structuredClone(valid);
inventedVenue.days[0][0] = 999999;
assert.equal(validateGroundedPlan(inventedVenue, preferences).reason, 'invalid_schema_or_catalogue_stop',
  'an invented venue ID must be rejected');

const changedConstraint = structuredClone(valid);
changedConstraint.prefs.days = 2;
assert.equal(validateGroundedPlan(changedConstraint, preferences).reason, 'invalid_schema_or_catalogue_stop',
  'a response that breaks the requested trip length must be rejected');

const fallback = deterministicFallback(preferences, 'planner_api_unavailable');
assert.equal(validateGroundedPlan(fallback.plan, preferences).ok, true, 'fallback must stay grounded');
assert.equal(fallback.trust.mode, 'grounded-fallback');

const coordinator = new RequestCoordinator({maxConcurrent:1, timeoutMs:1000, cacheTtlMs:1000});
let active = 0;
let highestActive = 0;
let calls = 0;
const task = async () => {
  calls++;
  active++;
  highestActive = Math.max(highestActive, active);
  await new Promise(resolve => setTimeout(resolve, 10));
  active--;
  return 'safe';
};
const [first, duplicate, next] = await Promise.all([
  coordinator.run('same-request', task), coordinator.run('same-request', task), coordinator.run('next-request', task)
]);
assert.deepEqual([first, duplicate, next], ['safe', 'safe', 'safe']);
assert.equal(calls, 2, 'duplicate in-flight calls must be deduplicated');
assert.equal(highestActive, 1, 'the browser queue must respect its concurrency limit');

console.log('AI safety evaluation passed: grounding, rejection, fallback, deduplication and concurrency limit.');
