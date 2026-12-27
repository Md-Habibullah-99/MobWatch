import { fileURLToPath } from 'node:url';

/** Build settings shared by build.js and the tests: swaps in the small place list. */
export const phoneBuild = {
  bundle: true, charset: 'utf8', target: 'chrome80',
  plugins: [{ name: 'phone-places', setup(b) { b.onResolve({ filter: /^\.\/places\.js$/ }, () => ({ path: fileURLToPath(new URL('places.js', import.meta.url)) })); } }],
};
