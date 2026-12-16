const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

let startedQueue = null;
let startedSource = null;
let playedTrack = null;
const tracks = Array.from({length:10},(_,i)=>({
  id:'track-'+i, title:'Track '+i, artist:'Artist '+Math.floor(i/2),
  genre:i%2?'Pop':'Hip-Hop', duration:180, preview:'audio-'+i
}));
tracks.push({id:42,title:'Numeric ID track',artist:'Numeric Artist',genre:'Pop',duration:180,preview:'audio-42'});
const mainLayout={getBoundingClientRect:()=>({left:0,width:1440})};
const window = {
  getComputedStyle:()=>({paddingLeft:'300px',paddingRight:'40px'}),
  PocuLibrary:{all:()=>tracks,get:id=>tracks.find(t=>t.id===id)||null},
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
  PocuPlayer:{getState:()=>({queue:[],queueIndex:-1}),play:(track)=>{playedTrack=track;},playQueue:(queue,startIndex,source)=>{startedQueue=queue;startedSource=source;}}
};
const safeMath = Object.create(Math);
safeMath.random = () => { throw new Error('Pulse must not randomize relevance ordering'); };
vm.runInNewContext(fs.readFileSync('js/pulse.js','utf8'),{window,document:{dispatchEvent(){},getElementById:id=>id==='main'?mainLayout:null},CustomEvent:function(type,options){this.type=type;this.detail=options?.detail;},Date,Math:safeMath,Map,Set,Array,String,Number,console});
let toastCenter=null;
window.PocuPulse.positionToast({style:{setProperty:(name,value)=>{if(name==='--pulse-toast-center')toastCenter=value;}}});
assert.equal(toastCenter,'850px','notifications stay aligned to the Pulse content column even when the home/Pulse card is hidden');
window.PocuPulse.startFromTrack({id:'track-0',title:'Track 0',artist:'Artist 0'});
assert.equal(playedTrack?.preview,'audio-0','track menu action resolves the canonical playable library track when the menu item lacks preview');
assert.equal(startedQueue,null,'track menu action does not build a Pulse recommendation queue');
window.PocuPulse.startFromTrack({id:'42',title:'Numeric ID track'});
assert.equal(playedTrack?.id,42,'track menu action resolves numeric library IDs from context-menu string IDs');
const queue=window.PocuPulse.preview(10);
assert.equal(queue.length,10,'Pulse fills requested queue');
assert.equal(new Set(queue.map(t=>t.id)).size,10,'Pulse queue has no duplicate tracks');
const counts=new Map();
for(const track of queue) counts.set(track.artist,(counts.get(track.artist)||0)+1);
assert.ok([...counts.values()].every(n=>n<=2),'queue diversity limits each artist to two tracks when enough alternatives exist');
const homeUiSource=fs.readFileSync('js/home-ui.js','utf8');
const pulseCss=fs.readFileSync('css/pulse-v2.css','utf8');
assert.match(homeUiSource,/target\.kick/,'only Kick onsets should drive the visualizer');
assert.match(homeUiSource,/updateAuroraBlobMotion/,'existing blobs should move independently with changing targets');
assert.match(homeUiSource,/auroraVisualState\.hit/,'Kick transients should drive a fast visual hit envelope');
assert.doesNotMatch(homeUiSource,/pulse-orbit-field|ensureAuroraParticles/,'do not add extra particle dots');
assert.match(pulseCss,/pulse-hit/,'existing blobs should react only to the Kick envelope');
assert.match(pulseCss,/opacity:\.84!important/,'mobile blobs should remain visible while idle');
assert.match(fs.readFileSync('js/player.js','utf8'),/normalizedKickFlux/,'audio analysis should detect Kick spectral onsets');
assert.match(pulseCss,/--pulse-hit/,'halos and particles should react to transient hits');
assert.match(pulseCss,/@media \(max-width: 899px\)/,'mobile should have dedicated particle/halo tuning');
console.log('Pulse tests passed',Object.fromEntries(counts));
