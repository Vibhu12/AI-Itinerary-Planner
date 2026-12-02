import {cities} from './catalog.mjs';
import {validDate} from './engine.mjs';

export const airports = {MAN:'Manchester', LBA:'Leeds Bradford', BHX:'Birmingham'};
export const parties = {solo:'1 adult', couple:'2 adults', family:'2 adults, 2 children', friends:'4 adults'};
export const offers = [
  {id:'palma-bay', city:'mallorca', hotel:'Cala Marina Hotel', board:'Bed & breakfast', airport:'MAN', nights:7, price:599, offset:7, highlight:'Coastal escape'},
  {id:'adeje-sands', city:'tenerife', hotel:'Costa Azul Resort', board:'Half board', airport:'LBA', nights:7, price:679, offset:11, highlight:'Winter sun'},
  {id:'lagos-cove', city:'algarve', hotel:'Ponta Bay Hotel', board:'Bed & breakfast', airport:'BHX', nights:7, price:559, offset:15, highlight:'Beach & old town'},
  {id:'palma-break', city:'mallorca', hotel:'Palma Courtyard Hotel', board:'Room only', airport:'LBA', nights:4, price:389, offset:6, highlight:'Short break'},
  {id:'adeje-break', city:'tenerife', hotel:'Playa Vista Hotel', board:'Bed & breakfast', airport:'BHX', nights:4, price:479, offset:10, highlight:'Short break'},
  {id:'lagos-break', city:'algarve', hotel:'Marina Terrace Hotel', board:'Room only', airport:'MAN', nights:4, price:359, offset:14, highlight:'Short break'},
];

export const sterling = new Intl.NumberFormat('en-GB', {style:'currency', currency:'GBP', maximumFractionDigits:0});
export const monthLabel = new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});

export function demoMonth() {
  const today = new Date();
  today.setUTCDate(1);
  today.setUTCMonth(today.getUTCMonth() + 2);
  return today.toISOString().slice(0,7);
}

export function findOffers({airport='', city='', nights=0}) {
  return offers.filter(offer => (!airport || offer.airport === airport) &&
    (!city || offer.city === city) && (!nights || offer.nights === nights));
}

export function plusDays(start, days) {
  const date = new Date(start + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0,10);
}

export function makeTrip(offer, month, group) {
  return {id:offer.id, group, arrival:plusDays(month + '-01', offer.offset)};
}

export function getOffer(trip) {
  return offers.find(offer => offer.id === trip?.id);
}

export function validTrip(trip) {
  const offer = getOffer(trip);
  return Boolean(offer && Object.hasOwn(parties, trip.group) && validDate(trip.arrival));
}

export function tripMatchesPlan(trip, plan) {
  const offer = getOffer(trip);
  return validTrip(trip) && plan.prefs.city === offer.city && plan.prefs.group === trip.group &&
    plan.prefs.date === plusDays(trip.arrival, 1) && plan.prefs.days <= offer.nights - 1;
}

export function destination(offer) {
  return cities[offer.city];
}
