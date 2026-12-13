const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const tracks = Array.from({length:10},(_,i)=>({
  id:'track-'+i, title:'Track '+i, artist:'Artist '+Math.floor(i/2),
  genre:i%2?'Pop':'Hip-Hop', duration:180, preview:'audio-'+i
}));
const window = {
  PocuLibrary:{all:()=>tracks},
  PocuStore:{
    favorites:{all:()=>[]}, recent:{all:()=>[]}, disliked:{all:()=>[]},
    favoriteArtists:{all:()=>[]}, preferences:{get:()=>({genres:[],artists:[]})},
    skipStats:{get:()=>({plays:0,skips:0,complete:0}),all:()=>({})}
  },
  PocuArtists:{
    splitArtists:s=>[s],
    splitTrackArtists:t=>[t.artist]
  },
  PocuRecommendations:{profile:()=>({featureProfile:{}})},
  PocuPlayer:{getState:()=>({queue:[],queueIndex:-1})}
};
const safeMath = Object.create(Math);
safeMath.random = () => { throw new Error('Pulse must not randomize relevance ordering'); };
vm.runInNewContext(fs.readFileSync('js/pulse.js','utf8'),{window,Date,Math:safeMath,Map,Set,Array,String,Number,console});
const queue=window.PocuPulse.preview(10);
assert.equal(queue.length,10,'Pulse fills requested queue');
assert.equal(new Set(queue.map(t=>t.id)).size,10,'Pulse queue has no duplicate tracks');
const counts=new Map();
for(const track of queue) counts.set(track.artist,(counts.get(track.artist)||0)+1);
assert.ok([...counts.values()].every(n=>n<=2),'queue diversity limits each artist to two tracks when enough alternatives exist');
console.log('Pulse tests passed',Object.fromEntries(counts));
