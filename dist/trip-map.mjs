import {mapsURL} from './engine.mjs';
import {destination} from './packages.mjs';
import {element} from './itinerary-state.mjs';
import {hotelPoints, stopPoints} from './map-locations.mjs';

const $ = id => document.getElementById(id);
const googleSetting = name => document.querySelector('meta[name="google-maps-' + name + '"]')?.content.trim();
const keyName = 'itinerary.maps.browser-key';
let browserKey = googleSetting('browser-key');
let sdk;
let sdkStarted = false;
let map;
let markers = [];
let revision = 0;
let lastPoints = [];
let activeLabel = null;
let enabled = Boolean(browserKey);

function fallback(message) {
  $('google-map').hidden = true;
  $('map-plot').hidden = false;
  $('map-status').textContent = message;
}

function coord(point) {
  return {lat:point[0], lng:point[1]};
}

function coordinateText(point) {
  return point.join(',');
}

function previewPlot(points) {
  const lats = points.map(stop => stop.point[0]);
  const lngs = points.map(stop => stop.point[1]);
  const south = Math.min(...lats);
  const west = Math.min(...lngs);
  const height = Math.max(.004, Math.max(...lats) - south);
  const width = Math.max(.004, Math.max(...lngs) - west);
  const project = stop => {
    const [lat,lng] = stop.point;
    return [16 + (lng - west) / width * 68, 84 - (lat - south) / height * 66];
  };
  const preview = $('map-plot');
  const positions = points.map(project);
  const offsets = [[0,0],[0,-13],[13,0],[0,13],[-13,0],[-13,-13]];
  const placed = [];
  const layers = points.map((stop, index) => {
    const [x,y] = positions[index];
    // Separate labels in dense clusters on the schematic preview.
    const [left,top] = offsets.map(([dx,dy]) => [x+dx,y+dy])
      .find(([px,py]) => px >= 9 && px <= 91 && py >= 12 && py <= 90 &&
        placed.every(([ax,ay]) => Math.abs(ax-px) >= 13 || Math.abs(ay-py) >= 14)) ?? [x,y];
    placed.push([left,top]);
    const pin = element('a', 'map-pin' + (index ? '' : ' is-hotel'), stop.label);
    pin.dataset.mapStop = stop.label;
    pin.href = stop.href;
    pin.target = '_blank';
    pin.rel = 'noopener noreferrer';
    pin.title = stop.title;
    pin.setAttribute('aria-label', stop.title + ' in Google Maps');
    pin.style.left = left + '%';
    pin.style.top = top + '%';
    return pin;
  });
  preview.replaceChildren(element('span','map-preview-badge','Approximate map preview'),
    element('span','map-compass','N ↑'), ...layers);
}

function showLegend(points) {
  const rows = points.map((stop,index) => {
    const item = element('div', 'legend-row');
    item.dataset.mapStop = stop.label;
    const badge = element('span', 'legend-number' + (index ? '' : ' is-hotel'), stop.label);
    badge.setAttribute('aria-hidden','true');
    const link = element('a', '', stop.title);
    link.href = stop.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    item.append(badge, link);
    return item;
  });
  $('map-legend').replaceChildren(...rows);
  const direction = new URL('https://www.google.com/maps/dir/');
  direction.searchParams.set('api','1');
  direction.searchParams.set('origin',coordinateText(points[0].point));
  direction.searchParams.set('destination',points.at(-1).query);
  direction.searchParams.set('waypoints',points.slice(1,-1).map(stop => stop.query).join('|'));
  $('map-directions').href = direction.href;
}

function googleSDK(key) {
  if (sdk) return sdk;
  sdkStarted = true;
  sdk = new Promise((resolve,reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(() => reject(new Error('Google Maps timed out')), 7500);
    function finish(callback, value) {clearTimeout(timeout); callback(value);}
    window.onItineraryGoogleReady = () => finish(resolve);
    window.gm_authFailure = () => {
      enabled = false;
      revision++;
      fallback('Google Maps rejected the key. Check its billing, API and website restrictions.');
      finish(reject,new Error('Google Maps credentials rejected'));
    };
    script.onerror = () => finish(reject,new Error('Google Maps did not load'));
    const url = new URL('https://maps.googleapis.com/maps/api/js');
    url.search = new URLSearchParams({key, v:'quarterly', loading:'async', callback:'onItineraryGoogleReady'});
    script.src = url.href;
    script.async = true;
    document.head.append(script);
  });
  return sdk;
}

function distanceKm(a,b) {
  const latitude = (b.lat-a.lat) * 111;
  const longitude = (b.lng-a.lng) * 111 * Math.cos(a.lat * Math.PI / 180);
  return Math.hypot(latitude,longitude);
}

async function resolveStop(Place, stop) {
  const position = coord(stop.point);
  if (stop.label === 'H') return {position, verified:false};
  // Prefer verified names over generic suggestions, which have only an area marker.
  if (/\b(cafés|restaurants|shops|viewpoint)\b/i.test(stop.title)) return {position, verified:false};
  try {
    const {places} = await Place.searchByText({
      textQuery:stop.query,
      fields:['location'],
      locationBias:{center:position, radius:1600},
      maxResultCount:1,
    });
    const result = places?.[0]?.location?.toJSON();
    if (result && distanceKm(position,result) <= 2.5) return {position:result, verified:true};
  } catch {
    // Keep the demo coordinate if Places is unavailable or has no close match.
  }
  return {position, verified:false};
}

async function displayGoogle(points, token) {
  try {
    await googleSDK(browserKey);
    const load = window.google.maps.importLibrary;
    const {Map} = await load('maps');
    const {AdvancedMarkerElement} = await load('marker');
    if (token !== revision || !enabled) return;
    if (!map) {
      map = new Map($('google-map'), {
        center:coord(points[0].point), zoom:13, mapId:googleSetting('map-id') || 'DEMO_MAP_ID',
        gestureHandling:'cooperative', streetViewControl:false, mapTypeControl:false,
      });
    }
    function refresh(resolved) {
      for (const marker of markers) marker.map = null;
      const bounds = new google.maps.LatLngBounds();
      markers = resolved.map(({position}, index) => {
        bounds.extend(position);
        const stop = points[index];
        const pin = element('span','google-pin'+(index ? '' : ' is-hotel'),stop.label);
        pin.dataset.mapStop = stop.label;
        pin.classList.toggle('is-active', activeLabel === stop.label);
        return new AdvancedMarkerElement({map, position, title:stop.title, content:pin});
      });
      map.fitBounds(bounds, 45);
    }
    $('google-map').hidden = false;
    $('map-plot').hidden = true;
    refresh(points.map(stop => ({position:coord(stop.point)})));
    $('map-status').textContent = 'Google Maps shown with sample pins. Looking up named stops using Google Places.';
    const {Place} = await load('places');
    const resolved = await Promise.race([
      Promise.all(points.map(stop => resolveStop(Place,stop))),
      new Promise(resolve => setTimeout(() => resolve(null), 5500)),
    ]);
    if (token !== revision || !enabled) return;
    if (resolved) refresh(resolved);
    const verified = resolved?.filter(stop => stop.verified).length ?? 0;
    $('map-status').textContent = verified
      ? verified + ' stop' + (verified === 1 ? '' : 's') + ' located with Google Places. The sample hotel and unmatched stops use approximate pins.'
      : 'Google Maps shown. Pins are approximate because no close Google Places results were confirmed.';
  } catch {
    if (token === revision && enabled) fallback('Live Google Maps is unavailable. The hotel and stop preview is still shown.');
  }
}

export function highlightStop(label) {
  activeLabel = label;
  for (const marker of document.querySelectorAll('[data-map-stop]')) {
    marker.classList.toggle('is-active', marker.dataset.mapStop === label);
  }
}

export function renderDayMap(offer, stops) {
  activeLabel = null;
  const city = destination(offer);
  const hotel = hotelPoints[offer.id];
  const hotelURL = new URL('https://www.google.com/maps/search/');
  hotelURL.search = new URLSearchParams({api:'1',query:coordinateText(hotel)});
  lastPoints = [
    {point:hotel,label:'H',title:offer.hotel + ' · approximate sample hotel',href:hotelURL.href},
    ...stops.map((stop,i) => ({
      point:stopPoints[offer.city][Math.floor(stop.id/10)][stop.id%10],
      label:String(i+1), title:stop.name, query:[stop.query,city.name,city.country].join(', '), href:mapsURL(stop,city),
    })),
  ];
  previewPlot(lastPoints);
  showLegend(lastPoints);
  const token = ++revision;
  if (enabled) displayGoogle(lastPoints, token);
  else fallback('Approximate hotel and stop pins. Use Google Maps for actual routes and venue details.');
}

export function initMapSettings() {
  try {
    browserKey = sessionStorage.getItem(keyName) || browserKey;
    enabled = Boolean(browserKey);
  } catch {
    // The map preview works when session storage is disabled.
  }
  $('google-settings').addEventListener('submit', event => {
    event.preventDefault();
    const key = $('maps-key').value.trim();
    $('maps-key').value = '';
    if (!key) return;
    if (sdkStarted && key !== browserKey) {
      try {sessionStorage.setItem(keyName,key);} catch {
        fallback('Reload this tab before entering a replacement Google Maps key.');
        return;
      }
      fallback('Key updated for this tab. Reload the page to connect Google Maps.');
      return;
    }
    browserKey = key;
    enabled = true;
    try {sessionStorage.setItem(keyName,key);} catch {}
    if (lastPoints.length) displayGoogle(lastPoints, ++revision);
  });
  $('remove-key').addEventListener('click', () => {
    enabled = false;
    revision++;
    try {sessionStorage.removeItem(keyName);} catch {}
    fallback('Showing approximate hotel and stop pins. Open Google Maps for actual routes.');
  });
}
