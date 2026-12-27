// The only place that knows where the API lives.
const PRODUCTION_API='https://skydream-cinema-api.eventflow-ge.workers.dev';
const local=['localhost','127.0.0.1'].includes(location.hostname);
export const API=local?location.origin:PRODUCTION_API;
const ROOT=new URL('.',import.meta.url).href;
// Catalog pictures are stored as /assets/… or /media/…. The site may live in a
// sub-folder (GitHub Pages) and uploads come from the API, so resolve both here.
export function resolve(value){
  if(typeof value!=='string')return '';
  if(value.startsWith('/assets/'))return ROOT+value.slice(1);
  if(value.startsWith('/media/'))return API+value;
  return value;
}
