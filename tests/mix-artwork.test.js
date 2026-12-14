const assert = require('assert');
const fs = require('fs');

const source = fs.readFileSync('js/home-ui.js', 'utf8');
const start = source.indexOf('  function buildMixArtwork(');
const end = source.indexOf('\n  function renderMixes()', start);
assert(start >= 0 && end > start, 'mix artwork generator must exist');

function generatorFor(userId) {
  const factory = new Function(
    'window',
    'localStorage',
    source.slice(start, end) + '; return buildMixArtwork;'
  );
  return factory({ PocuSupabase: { getUser: () => ({ id: userId }) } }, {});
}

const keys = ['for-you', 'discover', 'on-repeat', 'similar', 'mix-1', 'mix-2', 'mix-3', 'mix-4'];
const userA = generatorFor('user-a');
const userB = generatorFor('user-b');
const artwork = keys.map(key => userA(key));

assert.strictEqual(userA('for-you'), userA('for-you'), 'artwork must remain stable for the same user and key');
assert.notStrictEqual(userA('for-you'), userB('for-you'), 'different accounts must receive different artwork');
assert.strictEqual(new Set(artwork).size, keys.length, 'all eight mixes must have unique artwork');

for (const dataUrl of artwork) {
  assert(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,'), 'artwork must be an inline SVG data URL');
  const svg = decodeURIComponent(dataUrl.split(',')[1]);
  assert(svg.startsWith('<svg') && svg.includes('filter id="depth"') && svg.includes('feTurbulence'),
    'artwork must contain the layered data-art composition');
  assert(svg.includes('C116 265 166 232') && svg.includes('stroke-opacity=".62"'),
    'personal mixes must use the liquid-glass blob sculpture');
}

console.log('Mix artwork tests passed: per-user uniqueness, per-mix uniqueness, stable SVG output.');
