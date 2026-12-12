// Only release selectors can be mapped to npm versions. Development and branch URLs are user scripts.
const version = /^v?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?$/;
const origin='https://d157l7jdn8e5sf.cloudfront.net';

export function officialUrl(selector) {
  if (selector==='release' || version.test(selector)) return origin+'/'+selector+'/pixi.js';
  if (typeof selector !== 'string' || !/^https:\/\/(?:pixijs\.download|d157l7jdn8e5sf\.cloudfront\.net)\/(?:release|v?\d+\.\d+\.\d+(?:[-+][\w.+-]+)?)\/pixi(?:\.min)?\.js$/.test(selector)) return null;
  return selector;
}
