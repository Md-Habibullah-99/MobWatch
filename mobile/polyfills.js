// Newer built-ins used by the shared code, for phones with an older system browser.
const def = (o, k, v) => { if (!o[k]) Object.defineProperty(o, k, { value: v, configurable: true, writable: true }); };
const at = function (n) { return this[n < 0 ? this.length + n : n]; };
def(Array.prototype, 'at', at);
def(String.prototype, 'at', at);
def(Array.prototype, 'toSorted', function (f) { return this.slice().sort(f); });
