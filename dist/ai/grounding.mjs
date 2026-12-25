import {generate, validPlan, validPrefs} from '../engine.mjs';

function samePreferences(actual, expected) {
  return actual.city === expected.city && actual.days === expected.days &&
    actual.group === expected.group && actual.pace === expected.pace &&
    actual.date === expected.date &&
    [...new Set(actual.interests)].sort().join('|') === [...new Set(expected.interests)].sort().join('|');
}

// A model can suggest an ordering, but it cannot introduce facts outside the
// approved catalogue or alter the traveller's requested constraints.
export function validateGroundedPlan(candidate, preferences) {
  const plan = candidate?.plan ?? candidate;
  if (!validPrefs(preferences)) return {ok:false, reason:'invalid_preferences'};
  if (!validPlan(plan)) return {ok:false, reason:'invalid_schema_or_catalogue_stop'};
  if (!samePreferences(plan.prefs, preferences)) return {ok:false, reason:'constraint_mismatch'};
  return {ok:true, plan};
}

export function deterministicFallback(preferences, reason = 'catalogue_only') {
  return {
    plan: generate(preferences),
    trust: {
      mode:'grounded-fallback',
      reason,
      message:'Built from the approved destination catalogue. Availability, prices and venue details are not confirmed.'
    }
  };
}
