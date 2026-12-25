// Package-selection fixture only: shared runtime now includes the sample India destination.
import {cities} from '../dist/catalog.mjs';
import {airports, offers} from '../dist/packages.mjs';
export function installIndiaRouteFixture() {
  if (!Object.hasOwn(cities,'udaipur') || Object.hasOwn(airports,'DEL')) throw Error('Unexpected India fixture state');
  airports.DEL='Delhi';
  const common={city:'udaipur',hotel:'Sample Udaipur accommodation (test only)',board:'Room only',airport:'DEL',price:0,offset:7,highlight:'India test fixture'};
  offers.push({...common,id:'india-test-del-udr-8',nights:8});
  offers.push({...common,id:'india-test-del-udr-6',nights:6});
}
