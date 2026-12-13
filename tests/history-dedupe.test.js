const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const now = Date.now();
const storage = new Map([['pocu.music.v1', JSON.stringify({
  favorites: [], recent: [
    { id: 'track-a', t: now - 1000 },
    { id: 'track-b', t: now - 3000 },
    { id: 'track-a', t: now - 100 }
  ] }
)]]);
const localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value)
};
const window = { PocuSupabase: { syncRecent() {} } };
vm.runInNewContext(fs.readFileSync('js/store.js', 'utf8'), {
  window, localStorage, Date, Math, JSON, Set, Map, String, Number, Array, Object, crypto: { randomUUID: () => 'test-id' }
});

const store = window.PocuStore;
store.load();
let recent = store.recent.all();
assert.equal(recent.length, 2, 'legacy local history is deduplicated');
assert.equal(recent[0].id, 'track-a', 'tracks are ordered by latest play');
assert.equal(recent[0].t, now - 100, 'latest timestamp wins');

store.applyCloudState({ recent: [
  { id: 'track-a', t: now - 50 },
  { id: 'track-c', t: now - 200 }
] });
recent = store.recent.all();
assert.equal(recent.length, 3, 'cloud merge remains unique by track');
assert.equal(recent[0].id, 'track-a');
assert.equal(recent[0].t, now - 50, 'newer cloud timestamp wins');

store.recent.add('track-b');
recent = store.recent.all();
assert.equal(recent.filter(item => item.id === 'track-b').length, 1, 'replaying a track moves it to the top');
assert.equal(recent[0].id, 'track-b');
console.log('history dedupe: passed');
