// Phone version of server/places.js. The event files already carry coordinates,
// so the large list of towns is left out to keep the app small.
import data from '../server/places.json';
export const places = data;
export const cityList = () => [];
