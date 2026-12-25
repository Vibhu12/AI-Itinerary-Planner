import {cities, interests, paces} from './catalog.mjs';
import {alternatives, replacePlanStop, dateForDay, getPlace, mapsURL, slotNames, validPlan, validPrefs} from './engine.mjs';

import {airports, parties, destination, getOffer, plusDays, tripMatchesPlan} from './packages.mjs';
import {element, tripFromURL, readSaved, sameTrip, storageKey} from './itinerary-state.mjs';
import {renderDayMap, initMapSettings, highlightStop} from './trip-map.mjs';
import {renderExtras, validExtras, extraSummary} from './extras.mjs';
import {requestSafePlan} from './ai/planner-client.mjs';

const $ = id => document.getElementById(id);
const form = $('trip-form');
const trip = tripFromURL();
const offer = getOffer(trip);
const plannerEndpoint = document.querySelector('meta[name="planner-api-endpoint"]')?.content.trim();
let extras = {};
let plan = null;
let dayIndex = 0;
let hasSaved = false;
let generationRevision = 0;

function readForm() {
  const data = new FormData(form);
  return {
    city: getOffer(trip).city, days: Number(data.get('days')), group: trip.group,
    pace: data.get('pace'), interests: data.getAll('interest'), date: plusDays(trip.arrival, 1),
  };
}

function setForm(prefs) {
  form.elements.days.value = prefs.days;
  for (const input of form.querySelectorAll('[name=pace]')) input.checked = input.value === prefs.pace;
  for (const input of form.querySelectorAll('[name=interest]')) input.checked = prefs.interests.includes(input.value);
}

function announce(message) {
  $('status').textContent = message;
}

function displayPlan(moveFocus) {
  const {city, days, group, pace, interests: chosen} = plan.prefs;
  $('result').hidden = false;
  $('result-title').textContent = cities[city].name + ', ' + cities[city].country;
  $('result-meta').textContent = [
    days + (days === 1 ? ' planned day' : ' planned days'), parties[group], paces[pace] + ' pace',
    ...chosen.map(type => interests[type]),
  ].join(' · ');
  $('dirty').hidden = true;
  $('clear').hidden = !hasSaved;

  const dayButtons = plan.days.map((_, index) => {
    const button = element('button', '', 'Day ' + (index + 1));
    button.type = 'button';
    button.setAttribute('aria-controls', 'day-content');
    button.addEventListener('click', () => showDay(index));
    return button;
  });
  $('day-switcher').replaceChildren(...dayButtons);
  showDay(dayIndex);
  if (moveFocus) $('result-title').focus();
}

async function loadSafePlan(prefs, moveFocus) {
  const revision = ++generationRevision;
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  form.setAttribute('aria-busy', 'true');
  announce('Creating a grounded itinerary…');
  const result = await requestSafePlan({endpoint:plannerEndpoint, preferences:prefs,onProgress:stage=>{
    if(revision!==generationRevision)return;
    const messages={validated_input:'Preferences validated. Preparing itinerary…',cache_hit:'Reusing validated itinerary…',cache_coalesced:'Waiting for matching request…',model_started:'Optimizing itinerary with the local model…',model_output_received:'Model response received. Validating itinerary…'};
    if(messages[stage])announce(messages[stage]);
  }});
  // A newer request wins. This prevents a late response from replacing the latest choices.
  if (revision !== generationRevision) return;
  button.disabled = false;
  form.removeAttribute('aria-busy');
  plan = result.plan;
  $('trust-status').textContent = result.trust.message;
  extras = validExtras(extras, trip, plan);
  $('preferences').open = false;
  dayIndex = 0;
  displayPlan(moveFocus);
  announce('Generated a ' + prefs.days + '-day itinerary for ' + cities[prefs.city].name + '. ' + result.trust.message);
}

function stopCard(id, slot) {
  const place = getPlace(plan, id);
  const card = element('li', 'stop');
  const marker = element('span', 'stop-number', String(slot + 1));
  marker.setAttribute('aria-hidden', 'true');
  const label = element('p', 'slot');
  label.append(marker, slotNames[plan.prefs.pace][slot]);
  const showPin = element('a', '', 'Show on map');
  showPin.href = '#map-title';
  showPin.setAttribute('aria-label', 'Show ' + place.name + ' on the day map');
  showPin.addEventListener('click', () => highlightStop(String(slot + 1)));
  const title = element('h4', '', place.name);
  const details = element('p', 'details', [place.area, interests[place.type], 'About ' + place.minutes + ' min at stop'].join(' · '));
  const description = element('p', 'description', place.description);
  const actions = element('div', 'stop-actions');
  const maps = element('a', '', 'Venue info and access');
  maps.target = '_blank';
  maps.rel = 'noopener noreferrer';
  maps.href = mapsURL(place, cities[plan.prefs.city]);
  maps.setAttribute('aria-label', 'Check ' + place.name + ' on Maps (new tab)');
  const swap = element('button', 'text-button', 'Swap stop');
  swap.type = 'button';
  swap.setAttribute('aria-label', 'Swap ' + place.name);
  swap.setAttribute('aria-expanded', 'false');
  const controls = element('div', 'alternatives');
  controls.id = 'alternatives-' + slot;
  controls.hidden = true;
  swap.setAttribute('aria-controls', controls.id);
  swap.addEventListener('click', () => toggleSwap(slot, controls, swap));
  actions.append(showPin, maps, swap);
  card.append(label, title, details, description, actions, controls);
  return card;
}

function showDay(index) {
  dayIndex = index;
  for (const [position, button] of Array.from($('day-switcher').children).entries()) {
    button.setAttribute('aria-current', String(position === index));
  }

  const stops = plan.days[index];
  const areas = [...new Set(stops.map(id => getPlace(plan, id).area))];
  const heading = element('div', 'day-head');
  heading.append(element('h4', '', areas.join(' / ')));
  if (plan.prefs.date) heading.append(element('p', 'day-date', dateForDay(plan.prefs.date, index)));
  const list = element('ol', 'stops');
  for (const [slot, id] of stops.entries()) list.append(stopCard(id, slot));
  $('day-stops').replaceChildren(heading, list);
  $('map-day').textContent = 'Day ' + (index + 1);
  $('extras-feedback').textContent = '';
  renderDayMap(offer, stops.map(id => getPlace(plan, id)));
  updateExtras();
}

function toggleSwap(slot, container, toggle) {
  if (!container.hidden) {
    container.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    return;
  }
  const options = alternatives(plan, dayIndex, slot);
  const label = element('label', 'field', 'Choose a replacement');
  const select = element('select');
  for (const place of options) {
    const option = element('option', '', place.name + ' · ' + place.area);
    option.value = place.id;
    select.append(option);
  }
  const apply = element('button', 'button button-secondary', 'Replace stop');
  apply.type = 'button';
  apply.addEventListener('click', () => {
    const updated=replacePlanStop(plan,dayIndex,slot,Number(select.value));
    if(!updated){announce('Replacement is unavailable. Choose another stop.');return;}
    plan=updated;
    const replacement = getPlace(plan, Number(select.value));
    showDay(dayIndex);
    $('day-content').querySelectorAll('.stop button')[slot].focus();
    announce('Replaced with ' + replacement.name + '. Save again to keep this change on this device.');
  });
  label.append(select);
  container.replaceChildren(label, apply);
  container.hidden = false;
  toggle.setAttribute('aria-expanded', 'true');
  select.focus();
}

function createPlan(prefs) {
  if (!validPrefs(prefs) || !tripMatchesPlan(trip, {prefs})) {
    const error = $('form-error');
    error.textContent = 'Choose a number of full days available in your package.';
    error.hidden = false;
    return;
  }
  $('form-error').hidden = true;
  loadSafePlan(prefs, true);
}

form.addEventListener('submit', event => {
  event.preventDefault();
  createPlan(readForm());
});
form.addEventListener('input', () => {
  $('form-error').hidden = true;
  if (plan) $('dirty').hidden = JSON.stringify(readForm()) === JSON.stringify(plan.prefs);
});
$('save').addEventListener('click', () => {
  try {
    localStorage.setItem(storageKey, JSON.stringify({trip, plan, extras}));
    hasSaved = true;
    $('clear').hidden = false;
    announce('Saved on this device. The itinerary will reopen in this browser.');
  } catch {
    announce('This browser could not save the plan. You can download a copy.');
  }
});
$('clear').addEventListener('click', () => {
  try {
    localStorage.removeItem(storageKey);
    hasSaved = false;
    $('clear').hidden = true;
    $('save').focus();
    announce('Removed the saved copy from this device.');
  } catch {
    announce('This browser could not remove the saved plan.');
  }
});

$('download').addEventListener('click', () => {
  const {city, group, pace, interests: chosen, date} = plan.prefs;
  const placeCatalog = cities[city];
  const offer = getOffer(trip);
  const lines = [
    'AI Itinerary Planner • ' + placeCatalog.name + ', ' + placeCatalog.country,
    'Sample package: ' + offer.hotel + ' · ' + offer.nights + ' nights from ' + airports[offer.airport],
    'Arrive ' + trip.arrival + ' · Return ' + plusDays(trip.arrival, offer.nights),
    [parties[group], paces[pace] + ' pace', ...chosen.map(type => interests[type])].join(' · '),
    'Check hours, access and travel times for your dates. Listed durations are time at each stop.',
  ];
  for (const [index, stops] of plan.days.entries()) {
    const dayLabel = dateForDay(date, index);
    lines.push('', 'DAY ' + (index + 1) + (dayLabel ? ' • ' + dayLabel : ''));
    for (const [slot, id] of stops.entries()) {
      const place = getPlace(plan, id);
      lines.push(slotNames[pace][slot] + ' • ' + place.name + ' (' + place.area + ', about ' + place.minutes + ' min)',
        place.description, mapsURL(place, placeCatalog));
    }
  }
  lines.push('', ...extraSummary(offer, trip, extras), '', 'Destination information: ' + placeCatalog.source);
  const link = element('a');
  const url = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], {type:'text/plain;charset=utf-8'}));
  link.href = url;
  link.download = 'ai-itinerary-' + city + '.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  announce('Download started.');
});

function updateExtras(focusedId) {
  renderExtras(offer, trip, plusDays(plan.prefs.date, dayIndex), extras, (next, id, message) => {
    extras = next;
    updateExtras(id);
    $('extras-feedback').textContent = message + ' Estimated package total ' + $('trip-total').textContent + '.';
  }, focusedId);
}

async function startItinerary() {
  if (!trip) {
    $('no-trip').hidden = false;
    return;
  }
  const city = destination(offer);
  const maxDays = offer.nights - 1;
  $('itinerary').hidden = false;
  $('trip-photo').src = 'assets/' + city.image + '-card.webp';
  $('trip-title').textContent = city.name + ' · ' + offer.hotel;
  $('trip-summary').textContent = [
    'Return flights from ' + airports[offer.airport], offer.nights + ' nights', offer.board, parties[trip.group],
  ].join(' · ');
  $('trip-dates').textContent = 'Arrive ' + dateForDay(trip.arrival, 0) + ' · Return ' + dateForDay(trip.arrival, offer.nights);
  $('days').replaceChildren(...Array.from({length:maxDays}, (_, i) => {
    const days = i + 1;
    const option = element('option', '', days + (days === 1 ? ' day' : ' days'));
    option.value = days;
    return option;
  }));
  $('days').value = Math.min(3, maxDays);
  $('days-help').textContent = 'Up to ' + maxDays + ' full days. Arrival and return days stay free.';
  const saved = readSaved();
  hasSaved = Boolean(saved && sameTrip(saved.trip, trip) && validPlan(saved.plan) && tripMatchesPlan(trip, saved.plan));
  if (hasSaved) {
    plan = saved.plan;
    extras = validExtras(saved.extras, trip, plan);
    setForm(plan.prefs);
    announce('Loaded your saved itinerary and extras.');
  } else {
    await loadSafePlan(readForm(), false);
  }
  initMapSettings();
  if (hasSaved) {
    $('trust-status').textContent = 'Loaded from this device. Check live provider details before booking.';
    displayPlan(false);
  }
}

startItinerary().catch(() => {
  $('form-error').textContent = 'The itinerary could not be created. Please try again.';
  $('form-error').hidden = false;
});
