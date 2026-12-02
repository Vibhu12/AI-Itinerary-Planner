import {RequestCoordinator} from './request-coordinator.mjs';
import {deterministicFallback, validateGroundedPlan} from './grounding.mjs';

const coordinator = new RequestCoordinator({maxConcurrent:2, timeoutMs:4000, cacheTtlMs:30000});

function requestKey(preferences) {
  return JSON.stringify({...preferences, interests:[...preferences.interests].sort()});
}

export async function requestSafePlan({endpoint, preferences}) {
  // No configured API means the public prototype remains deterministic.
  if (!endpoint) return deterministicFallback(preferences);
  const key = requestKey(preferences);
  try {
    return await coordinator.run(key, async signal => {
      const response = await fetch(endpoint, {
        method:'POST', signal, credentials:'omit',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({preferences, requestId:crypto.randomUUID()}),
      });
      if (!response.ok) throw new Error('planner_api_unavailable');
      const payload = await response.json();
      const checked = validateGroundedPlan(payload, preferences);
      if (!checked.ok) return deterministicFallback(preferences, checked.reason);
      return {
        plan:checked.plan,
        trust:{
          mode:'grounded-ai',
          reason:'validated_against_catalogue',
          message:'AI ordering was validated against the approved destination catalogue. Check live provider details before booking.'
        }
      };
    });
  } catch (error) {
    const reason = error?.name === 'AbortError' ? 'request_timeout' : 'planner_api_unavailable';
    return deterministicFallback(preferences, reason);
  }
}
