const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  const source = [
    {id:'known',title:'Known',artist:'A',preview:'a',duration:180,genre:'Pop',year:2020,releaseDate:'2020-04-01',bpm:128,energy:0.7,danceability:0.8,valence:0.6,acousticness:0.2,instrumentalness:0.1,loudness:-8,mood:'upbeat',style:'dance',tags:['club','electronic']},
    {id:'unknown',title:'Unknown',artist:'B',preview:'b',duration:180,genre:'Rock',bpm:0,energy:0,danceability:0,valence:0,acousticness:0,instrumentalness:0,loudness:0,year:0}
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
  assert.deepEqual(Array.from(known.tags),['club','electronic']);
  assert.equal(unknown.bpm,null,'zero sentinel remains missing, not fabricated data');
  assert.equal(unknown.energy,null,'unknown energy remains absent');
  console.log('library metadata tests passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
