import {cities, groups, interests, paces} from './catalog.mjs';

export const slotNames = {relaxed: ['Morning', 'Afternoon'], balanced: ['Morning', 'Afternoon', 'Late afternoon']};

export function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date;
}

export function validPrefs(prefs) {
  return prefs && typeof prefs==='object' && !Array.isArray(prefs) &&
    typeof prefs.city==='string' && Object.hasOwn(cities, prefs.city) &&
    Number.isInteger(prefs.days) && prefs.days >= 1 && prefs.days <= (cities[prefs.city].maxDays ?? 6) &&
    typeof prefs.group==='string' && Object.hasOwn(groups, prefs.group) &&
    typeof prefs.pace==='string' && Object.hasOwn(paces, prefs.pace) &&
    prefs.days * slotNames[prefs.pace].length <= cities[prefs.city].places.length &&
    Array.isArray(prefs.interests) && prefs.interests.length <= Object.keys(interests).length && prefs.interests.every(type => typeof type==='string' && Object.hasOwn(interests, type)) &&
    typeof prefs.date==='string' && (prefs.date === '' || validDate(prefs.date));
}

function preferenceScore(place, prefs) {
  const matches = prefs.interests.includes(place.type);
  const easierStop = prefs.group === 'family' && place.minutes <= 70;
  return Number(matches) * 10 + Number(easierStop);
}

export function generate(prefs) {
  if (!validPrefs(prefs)) throw new Error('Choose a valid destination, trip length, and start date.');
  const city = cities[prefs.city];
  const count = slotNames[prefs.pace].length;
  let available = [...city.places];
  const days = Array.from({length: prefs.days}, () => {
    const candidates = city.areas.map(([area]) => available
      .filter(place => place.area === area)
      .sort((a, b) => preferenceScore(b, prefs) - preferenceScore(a, prefs))
      .slice(0, count));
    const score = places => places.reduce((total, place) => total + preferenceScore(place, prefs), 0);
    const best = candidates.sort((a, b) => b.length - a.length || score(b) - score(a))[0];
    const extras = available.filter(place => !best.includes(place))
      .sort((a, b) => preferenceScore(b, prefs) - preferenceScore(a, prefs));
    const selected = [...best, ...extras.slice(0, count - best.length)];
    available = available.filter(place => !selected.includes(place));
    return selected.map(place => place.id);
  });
  return {prefs: {...prefs, interests: [...new Set(prefs.interests)]}, days};
}

export function validPlan(plan) {
  if (!plan || !validPrefs(plan.prefs) || !Array.isArray(plan.days) || plan.days.length !== plan.prefs.days) return false;
  const slotCount = slotNames[plan.prefs.pace].length;
  if (!plan.days.every(day => Array.isArray(day) && day.length === slotCount)) return false;
  const ids = plan.days.flat();
  return new Set(ids).size === ids.length && ids.every(id => getPlace(plan, id));
}

export function getPlace(plan, id) {
  return cities[plan.prefs.city].places.find(place => place.id === id);
}

export function alternatives(plan, day, slot) {
  const occupied = new Set(plan.days.flat());
  const current = getPlace(plan, plan.days[day][slot]);
  return cities[plan.prefs.city].places.filter(place => !occupied.has(place.id))
    .sort((a, b) => Number(b.area === current.area) - Number(a.area === current.area) ||
      preferenceScore(b, plan.prefs) - preferenceScore(a, plan.prefs));
}

export function dateForDay(start, offset) {
  if (!start) return '';
  const date = new Date(start + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return new Intl.DateTimeFormat('en-GB', {weekday:'short', day:'numeric', month:'short', timeZone:'UTC'}).format(date);
}

export function mapsURL(place, city) {
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', [place.query, city.name, city.country].join(', '));
  return url.href;
}


// Incremental user-selected stop edit: no regenerated unaffected days,
// new duplicate IDs or invented stops. Deliberate user choices may alter interest fit.
export function replacePlanStop(plan,day,slot,id) {
  if(!validPlan(plan)||!Number.isInteger(day)||!Number.isInteger(slot)||!Number.isInteger(id)||
    !plan.days[day]||slot<0||slot>=plan.days[day].length||!alternatives(plan,day,slot).some(p=>p.id===id))return null;
  const next=structuredClone(plan);next.days[day][slot]=id;
  return validPlan(next)?next:null;
}
