import {dateForDay} from './engine.mjs';
import {element} from './itinerary-state.mjs';
import {plusDays, sterling} from './packages.mjs';

const money = value => sterling.format(value);
const partySizes = {solo:1, couple:2, family:4, friends:4};
const rates = {
  mallorca: {cab:38, dinner:32, activity:58, activityName:'Mallorca coastal boat trip',
    diningURL:'https://www.thefork.com/restaurants/palma-de-mallorca-c412057',
    activityURL:'https://www.getyourguide.com/en-gb/mallorca-l47/from-magaluf-palma-bay-boat-trip-with-live-music-t472060/'},
  tenerife: {cab:45, dinner:36, activity:65, activityName:'Tenerife whale-watching cruise',
    diningURL:'https://www.thefork.com/restaurants/costa-adeje-c671982',
    activityURL:'https://www.getyourguide.com/tenerife-l350/tenerife-3-hour-sailboat-trip-with-dolphin-whale-watching-t109291/'},
  algarve: {cab:65, dinner:29, activity:46, activityName:'Ponta da Piedade kayak tour',
    diningURL:'https://www.thefork.com/restaurants/lagos-c297486/portuguese-t437',
    activityURL:'https://www.getyourguide.com/lagos-portugal-l2896/from-lagos-kayak-experience-in-ponta-da-piedade-t433816/'},
};

function options(offer) {
  const rate = rates[offer.city];
  return [
    {id:'cab', type:'CAB / TRANSFER', title:'Private airport-to-hotel transfer', description:'One-way transfer for your party on arrival.',
      price:rate.cab, unit:'vehicle', provider:'Compare airport taxis', href:'https://www.booking.com/taxi/index.html'},
    {id:'dinner', type:'DINING', title:'Hotel dinner reservation',
      description:offer.board === 'Half board' ? 'Optional specialty dinner supplement. Your standard half-board dinner is already included.' :
        'Sample dinner at the package hotel. The provider link shows real alternatives nearby.',
      price:rate.dinner, unit:'person', provider:'Find nearby restaurants', href:rate.diningURL},
    {id:'activity', type:'EXPERIENCE', title:rate.activityName, description:'Sample activity on the selected itinerary day. Check provider terms, age limits and availability.',
      price:rate.activity, unit:'person', provider:'Find this experience', href:rate.activityURL},
  ];
}

export function validExtras(values, trip, plan) {
  const clean = {};
  if (!values || typeof values !== 'object') return clean;
  if (values.cab === trip.arrival) clean.cab = values.cab;
  for (const id of ['dinner', 'activity']) {
    if (Array.from({length:plan.days.length}, (_, i) => plusDays(plan.prefs.date, i)).includes(values[id])) clean[id] = values[id];
  }
  return clean;
}

export function priceBreakdown(offer, trip, extras) {
  const count = partySizes[trip.group];
  const base = offer.price * count;
  const items = options(offer).map(item => ({...item, total:item.price * (item.unit === 'vehicle' ? 1 : count)}));
  const selected = items.filter(item => Object.hasOwn(extras, item.id));
  const subtotal = selected.reduce((sum, item) => sum + item.total, 0);
  return {base, subtotal, total:base + subtotal, items, selected, count};
}

export function extraSummary(offer, trip, extras) {
  const {base, subtotal, total, selected} = priceBreakdown(offer, trip, extras);
  return ['Sample package and optional extras',
    'Flight + hotel: ' + money(base),
    ...selected.map(item => item.title + ' (' + extras[item.id] + '): ' + money(item.total) + ' • ' + item.href),
    'Extras: ' + money(subtotal), 'Estimated holiday total: ' + money(total),
    'Sample rates only. Check live price and availability with each provider.'];
}

function extraCard(item, date, selectedDate, onUpdate) {
  const active = selectedDate === date;
  const buttonLabel = active ? 'Remove from package' : selectedDate ? 'Move to this day' : 'Add to package';
  const card = element('article', 'extra-card' + (active ? ' extra-selected' : ''));
  const body = element('div', 'extra-body');
  const heading = element('h4', '', item.title);
  const tag = element('p', 'slot', item.type + ' · ' + dateForDay(date, 0));
  const context = active ? 'Added to package' : selectedDate ? 'Added for ' + dateForDay(selectedDate, 0) : '';
  const provider = element('a', 'extra-provider', item.provider);
  provider.href = item.href;
  provider.target = '_blank';
  provider.rel = 'noopener noreferrer';
  body.append(tag, heading, element('p', 'extra-description', item.description), provider);

  const priceArea = element('div', 'extra-price-area');
  const price = element('p', 'extra-price', money(item.total));
  const unit = item.unit === 'vehicle' ? money(item.price) + ' per vehicle' : money(item.price) + ' per person';
  const priceNote = element('p', 'extra-unit', unit + ' · sample rate');
  const toggle = element('button', 'button ' + (active ? 'button-secondary' : 'inline-add'), buttonLabel);
  toggle.type = 'button';
  toggle.dataset.extra = item.id;
  toggle.setAttribute('aria-label', buttonLabel + ': ' + item.title);
  toggle.addEventListener('click', () => onUpdate(item, date, active));
  priceArea.append(price, priceNote, toggle);
  if (context) priceArea.append(element('p', 'extra-state', context));
  card.append(body, priceArea);
  return card;
}

export function renderExtras(offer, trip, day, extras, onChange, focusedId) {
  const {base, subtotal, total, items, selected, count} = priceBreakdown(offer, trip, extras);
  function onUpdate(item, date, active) {
    const next = {...extras};
    if (active) delete next[item.id];
    else next[item.id] = date;
    const action = active ? 'Removed' : Object.hasOwn(extras, item.id) ? 'Moved' : 'Added';
    onChange(next, item.id, action + ' ' + item.title + '.');
  }
  const cards = items.map(item => extraCard(item, item.id === 'cab' ? trip.arrival : day, extras[item.id], onUpdate));
  document.getElementById('arrival-extra').replaceChildren(cards[0]);
  document.getElementById('day-extras').replaceChildren(
    element('h3', '', 'Optional extras for this day'), cards[2], cards[1],
  );
  if (focusedId) document.querySelector('[data-extra="' + focusedId + '"]')?.focus({preventScroll:true});
  document.getElementById('trip-total').textContent = money(total);

  const breakdown = element('dl', 'price-breakdown');
  const rows = [
    ['Flight + hotel · ' + count + (count === 1 ? ' traveller' : ' travellers'), base],
    ...selected.map(item => [item.title + ' · ' + dateForDay(extras[item.id], 0), item.total, 'selected-line']),
    ['Selected extras', subtotal],
    ['Estimated package total', total],
  ];
  for (const [label, amount, className] of rows) {
    const row = element('div', className);
    row.append(element('dt', '', label), element('dd', '', money(amount)));
    breakdown.append(row);
  }
  document.getElementById('cost-summary').replaceChildren(breakdown);
}
