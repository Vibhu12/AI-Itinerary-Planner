import {dateForDay} from './engine.mjs';
import {airports, parties, demoMonth, destination, findOffers, getOffer, makeTrip, monthLabel,
  offers, sterling, validTrip} from './packages.mjs';
import {element, itineraryURL, readSaved} from './itinerary-state.mjs';

const $ = id => document.getElementById(id);
const searchForm = $('holiday-search');
let trip = null;

function offerCard(offer, month, group) {
  const city = destination(offer);
  const card = element('article', 'offer');
  const media = element('div', 'offer-media');
  const photo = element('img');
  photo.src = 'assets/' + city.image + '-card.webp';
  photo.alt = '';
  photo.decoding = 'async';
  media.append(photo, element('span', '', offer.highlight));
  const body = element('div', 'offer-body');
  const airport = airports[offer.airport];
  const offerTrip = makeTrip(offer, month, group);
  body.append(element('h3', '', city.name), element('p', 'offer-place', city.resort + ', ' + city.country),
    element('p', 'offer-hotel', offer.hotel),
    element('p', 'offer-info', offer.nights + ' nights · ' + offer.board),
    element('p', 'offer-info', 'From ' + airport + ' · ' + dateForDay(offerTrip.arrival, 0)));
  const footer = element('div', 'offer-footer');
  const price = element('p', 'offer-price');
  price.append(element('strong', '', sterling.format(offer.price)), ' per person');
  const choose = element('button', 'button button-secondary', 'Choose package');
  choose.type = 'button';
  choose.setAttribute('aria-label', 'Choose package ' + offer.hotel + ', ' + city.name);
  choose.addEventListener('click', () => selectTrip(offerTrip, true));
  footer.append(price, choose);
  body.append(footer);
  card.append(media, body);
  return card;
}

function renderOffers(moveFocus) {
  const search = new FormData(searchForm);
  const month = search.get('month');
  if (!/^\d{4}-\d{2}$/.test(month) || !searchForm.checkValidity()) return;
  const filtered = findOffers({airport:search.get('airport'), city:search.get('where'), nights:Number(search.get('nights'))});
  const monthText = monthLabel.format(new Date(month + '-01T00:00:00Z'));
  const matches = filtered.length;
  $('package-count').textContent = matches + ' sample ' + (matches === 1 ? 'package' : 'packages') + ' · ' + monthText;
  if (matches) {
    $('package-list').replaceChildren(...filtered.map(offer => offerCard(offer, month, search.get('travelers'))));
  } else {
    const empty = element('div', 'surface offer-empty');
    const reset = element('button', 'button button-secondary', 'Clear package filters');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      $('airport').value = '';
      $('where').value = '';
      $('nights').value = '0';
      renderOffers(true);
    });
    empty.append(element('h3', '', 'No sample packages match'),
      element('p', '', 'Try another airport, destination or duration.'), reset);
    $('package-list').replaceChildren(empty);
  }
  if (moveFocus) $('packages-title').focus();
}

function selectTrip(nextTrip, moveFocus) {
  trip = nextTrip;
  const offer = getOffer(trip);
  const city = destination(offer);
  $('trip-empty').hidden = true;
  $('trip').hidden = false;
  $('trip-title').textContent = city.name + ' · ' + offer.hotel;
  $('trip-summary').textContent = [
    'Return flights from ' + airports[offer.airport], offer.nights + ' nights', offer.board, parties[trip.group],
  ].join(' · ');
  $('trip-dates').textContent = 'Arrive ' + dateForDay(trip.arrival, 0) +
    ' · Return ' + dateForDay(trip.arrival, offer.nights);
  if (moveFocus) $('trip-title').focus();
}

$('month').value = demoMonth();
const minimum = new Date(demoMonth() + '-01T00:00:00Z');
minimum.setUTCMonth(minimum.getUTCMonth() - 1);
$('month').min = minimum.toISOString().slice(0, 7);
searchForm.addEventListener('submit', event => {
  event.preventDefault();
  renderOffers(true);
});
renderOffers(false);

$('example').addEventListener('click', () => {
  selectTrip(makeTrip(offers[0], demoMonth(), 'couple'), true);
});
$('add-planner').addEventListener('click', () => window.location.assign(itineraryURL(trip)));


const saved = readSaved();
if (validTrip(saved?.trip)) selectTrip(saved.trip, false);
