const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  const source = [
    {id:'known',title:'Known',artist:'A',preview:'a',duration:180,genre:'Pop',year:2020,releaseDate:'2020-04-01',bpm:128,energy:0.7,danceability:0.8,valence:0.6,acousticness:0.2,instrumentalness:0.1,spectralCentroid:2100,spectralFlatness:0.12,audioAnalysisSeconds:12,audioAnalysisVersion:6,key:'C',mode:'major',isrc:'USUM71815958',creditsSource:'Credits.fm',creditsSources:['credits_db'],creditsMatchStatus:'matched',creditsRetrievedAt:'2026-12-15T00:00:00Z',audioFeatureConfidence:{key:0.8,danceability:0.2},loudness:-8,mood:'upbeat',style:'dance',tags:['club','electronic']},
    {id:'unknown',title:'Unknown',artist:'B',preview:'b',duration:180,genre:'Rock',bpm:0,energy:0,danceability:0,valence:0,acousticness:0,instrumentalness:0,spectralCentroid:0,spectralFlatness:0,loudness:0,year:0}
  ];
  const window = {};
  const fetch = async () => ({ok:true,json:async()=>source});
  vm.runInNewContext(fs.readFileSync('js/library.js','utf8'),{window,fetch,console,String,Number,Array,Map,Set});
  await window.PocuLibrary.load();
  const known=window.PocuLibrary.get('known');
  const unknown=window.PocuLibrary.get('unknown');
  assert.equal(known.bpm,128);
  assert.equal(known.energy,0.7);
  assert.equal(known.year,2020);
  assert.equal(known.spectralCentroid,2100);
  assert.equal(known.spectralFlatness,0.12);
  assert.equal(known.audioAnalysisSeconds,12);
  assert.equal(known.audioAnalysisVersion,6);
  assert.equal(known.key,'C');
  assert.equal(known.mode,'major');
  assert.equal(known.isrc,'USUM71815958');
  assert.equal(known.creditsSource,'Credits.fm');
  assert.deepEqual(Array.from(known.creditsSources),['credits_db']);
  assert.equal(known.creditsMatchStatus,'matched');
  assert.equal(known.creditsRetrievedAt,'2026-12-15T00:00:00Z');
  assert.equal(known.audioFeatureConfidence.key,0.8);
  assert.deepEqual(Array.from(known.tags),['club','electronic']);
  assert.equal(unknown.bpm,null,'zero sentinel remains missing, not fabricated data');
  assert.equal(unknown.energy,null,'unknown energy remains absent');
  assert.equal(unknown.spectralCentroid,null,'missing spectral features remain absent');
  console.log('library metadata tests passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
