const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const tracks = [
  { id:'a', title:'A', artist:'Artist One', genre:'Hip-Hop', duration:180, bpm:140, energy:0.8, audioFeatureConfidence:{bpm:0.9,energy:1}, spectralCentroid:2400, spectralFlatness:0.15, preview:'a' },
  { id:'b', title:'B', artist:'Artist One', genre:'Electronic', duration:185, bpm:145, energy:0.78, preview:'b' },
  { id:'c', title:'C', artist:'Artist Two', genre:'Hip-Hop', duration:190, bpm:75, energy:0.2, danceability:0.9, audioFeatureConfidence:{bpm:0.4,danceability:0.2}, preview:'c' },
  { id:'d', title:'D', artist:'Artist Three', genre:'Jazz', duration:210, preview:'d' },
  { id:'e', title:'E', artist:'Artist Four', genre:'Jazz', duration:205, preview:'e' },
  { id:'f', title:'F', artist:'Artist Five', genre:'Dance', duration:200, bpm:198, energy:0.95, preview:'f' }
];
const state = {
  favorites:['a','f'], recent:[{id:'a',t:Date.now()}],
  disliked:['e'], skipStats:{a:{plays:5,complete:4,skips:0},c:{plays:1,complete:1,skips:0}},
  favoriteArtists:[], preferences:{genres:['Hip-Hop'],artists:[]}
};
const window = {
  PocuLibrary:{all:()=>tracks},
  PocuStore:{
    favorites:{all:()=>state.favorites}, recent:{all:()=>state.recent},
    disliked:{all:()=>state.disliked}, skipStats:{all:()=>state.skipStats},
    favoriteArtists:{all:()=>state.favoriteArtists}, preferences:{get:()=>state.preferences}
  },
  PocuArtists:{splitTrackArtists:t=>[t.artist]}
};
vm.runInNewContext(fs.readFileSync('js/recommendations.js','utf8'),{window,Date,Math,Set,Map,String,Number,Array,Object});
const engine=window.PocuRecommendations;
assert.ok(engine, 'engine is exposed');
assert.equal(engine.tempoSimilarity(140,70),0.84,'half-time and double-time BPM should be related but not identical');
assert.equal(engine.tempoSimilarity(140,141),1,'near-identical tempos should match');
assert.ok(engine.tempoSimilarity(140,95)<0.5,'unrelated tempos should not receive an octave-match bonus');
const tempoA={bpm:140,audioFeatureConfidence:{bpm:0.9}};
const tempoB={bpm:70,audioFeatureConfidence:{bpm:0.9}};
assert.ok(Math.abs(engine.featureSimilarity(tempoA,tempoB)-0.84)<1e-9,'tempo similarity should account for half-time/double-time interpretation');
Object.assign(tracks[0],{key:'C',mode:'major',audioFeatureConfidence:{bpm:0.9,energy:1,key:0.9}});
const tonalCandidate={id:'g',title:'G',artist:'Unknown Artist',genre:'Ambient',duration:180,key:'A',mode:'minor',audioFeatureConfidence:{key:0.9},preview:'g'};
assert.equal(engine.profile().metadataCoverage.tonalProfile,1/tracks.length,'tonal profile coverage should be a share of the catalog');
assert.equal(engine.profile().tonalKeyCount,1,'verified listening signals should build a tonal preference profile');
assert.equal(engine.explain(tonalCandidate),'Гармонически близкая тональность','recommendation explanation should identify a compatible key');
const recs=engine.recommendations(10);
assert.ok(recs.length > 0, 'personal recommendations exist');
assert.ok(recs.some(t=>t.id==='f'), 'favorite-only tracks influence recommendations even without play history');
assert.ok(engine.profile().featureProfile.bpm > 0.5, 'favorite-only verified audio features contribute to taste profile');
assert.ok(engine.profile().featureProfile.spectralCentroid > 0, 'measured spectral features contribute to taste profile');
const originalSpectralProfile = engine.profile().featureProfile.spectralCentroid;
tracks[0].spectralCentroid = 9000;
assert.notEqual(engine.profile().featureProfile.spectralCentroid, originalSpectralProfile, 'feature-vector cache invalidates when measured metadata changes');
tracks[0].spectralCentroid = 2400;
assert.ok(!recs.some(t=>t.id==='e'), 'disliked tracks excluded');
assert.ok(!recs.some(t=>t.id==='a'), 'recent tracks excluded when enough fresh tracks exist');
assert.equal(engine.harmonicCompatibility({key:'C',mode:'major',audioFeatureConfidence:{key:0.9}},{key:'A',mode:'minor',audioFeatureConfidence:{key:0.9}}),0.92,'relative major/minor keys should be harmonically compatible');
assert.equal(engine.harmonicCompatibility({key:'C',mode:'major',audioFeatureConfidence:{key:0.4}},{key:'A',mode:'minor',audioFeatureConfidence:{key:0.9}}),null,'low-confidence keys must not influence matching');
assert.equal(engine.harmonicCompatibility({key:'C',mode:'major'},{key:'A',mode:'minor',audioFeatureConfidence:{key:0.9}}),null,'keys without confidence metadata must not influence matching');
const similar=engine.similar(tracks[0],10);
assert.ok(similar.some(t=>t.id==='b'), 'same artist can match across genres');
assert.ok(similar.some(t=>t.id==='c'), 'same genre can match across artists');
assert.equal(similar[0].id,'b','verified audio features can outweigh a broad genre-only match');
assert.ok(!similar.some(t=>t.id==='a'), 'source track excluded');
const discovery=engine.discovery(10);
assert.ok(!discovery.some(t=>['a','c','e','f'].includes(t.id)), 'played, disliked and favorited tracks excluded from discovery');
state.favorites = [];
state.recent = [];
state.skipStats = {};
state.preferences = {genres:['Hip-Hop'],artists:[]};
assert.ok(Math.abs(engine.profile().featureProfile.bpm - 140/220) < 1e-9, 'explicit genre preferences shape the sound profile even before listening history exists');
assert.ok(engine.profile().confidence > 0, 'taste confidence reflects explicit preferences');
assert.equal(engine.profile().featureProfile.danceability, undefined, 'low-confidence danceability proxy is excluded from the sound profile');
assert.equal(engine.profile().coldStart, false, 'explicit preferences exit cold-start mode');
state.preferences = {genres:[],artists:[]};
const coldProfile = engine.profile();
assert.equal(coldProfile.coldStart, true, 'empty user signals are detected as cold start');
assert.equal(coldProfile.confidence, 0, 'cold-start confidence begins at zero');
assert.ok(coldProfile.metadataCoverage.audioFeatures > 0, 'metadata coverage is reported');
const coldRecommendations = engine.recommendations(6).map(t=>t.id);
const coldDiscovery = engine.discovery(6).map(t=>t.id);
assert.notDeepEqual(coldRecommendations, coldDiscovery, 'cold-start recommendations and discovery use distinct catalog strategies');
const pulseJourney=engine.pulseFromTrack(tracks[0],10);
assert.equal(pulseJourney[0].id,'a','track-based Pulse starts with the selected track');
assert.equal(new Set(pulseJourney.map(t=>t.id)).size,pulseJourney.length,'track-based Pulse queue is deduplicated');
console.log('recommendation tests passed', {recommendations:recs.map(t=>t.id),similar:similar.map(t=>t.id),discovery:discovery.map(t=>t.id),pulseJourney:pulseJourney.map(t=>t.id)});
