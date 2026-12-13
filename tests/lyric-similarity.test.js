const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = {
  id: 'seed', title: 'Seed', artist: 'Seed Artist', genre: 'Pop', duration: 180, preview: 'seed',
  lyrics: 'ночные огни города улицы дождь музыка сердце дорога мечты ветер свобода танцы музыка снова вместе далеко'
};
const tracks = [
  { id: 'lyric-match', title: 'Lyric Match', artist: 'Another Artist', genre: 'Pop', duration: 180, preview: 'a',
    lyrics: 'ночные огни города улицы дождь музыка сердце дорога мечты ветер свобода танцы музыка снова вместе далеко' },
  { id: 'genre-only', title: 'Genre Only', artist: 'Third Artist', genre: 'Pop', duration: 180, preview: 'b',
    lyrics: 'космос ракета планета орбита звезды телескоп галактика комета астероид спутник' }
];
const window = {
  PocuLibrary: { all: () => tracks },
  PocuStore: {
    favorites: { all: () => [] }, recent: { all: () => [] },
    disliked: { all: () => [] }, skipStats: { all: () => ({}) },
    favoriteArtists: { all: () => [] }, preferences: { get: () => ({ genres: [], artists: [] }) }
  },
  PocuArtists: { splitTrackArtists: track => [track.artist] }
};
vm.runInNewContext(fs.readFileSync('js/recommendations.js', 'utf8'), {
  window, Date, Math, Set, Map, String, Number, Array, Object
});
const ranked = window.PocuRecommendations.similar(source, 10);
assert.equal(ranked[0]?.id, 'lyric-match', 'lyric similarity should improve ranking beyond genre-only matches');
assert.ok(ranked.some(track => track.id === 'genre-only'), 'genre-only matches remain eligible');
tracks[0].lyrics = 'unrelated unique vocabulary that shares no meaningful tokens with the original lyric document';
tracks[0].genre = 'Rock';
const refreshed = window.PocuRecommendations.similar(source, 10);
assert.equal(refreshed[0]?.id, 'genre-only', 'lyric-vector cache invalidates when library lyrics change');

console.log('lyric similarity: passed', ranked.map(track => track.id));
