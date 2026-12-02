import {validTrip} from './packages.mjs';

export const storageKey = 'fieldnotes.holiday-itinerary.v2';

export function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value) node.textContent = value;
  return node;
}

export function itineraryURL(trip) {
  return '/itinerary.html?' + new URLSearchParams({package:trip.id, arrival:trip.arrival, party:trip.group});
}

export function tripFromURL() {
  const params = new URLSearchParams(window.location.search);
  const trip = {id:params.get('package'), arrival:params.get('arrival'), group:params.get('party')};
  return validTrip(trip) ? trip : null;
}

export function sameTrip(a, b) {
  return a?.id === b.id && a.arrival === b.arrival && a.group === b.group;
}

export function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}
