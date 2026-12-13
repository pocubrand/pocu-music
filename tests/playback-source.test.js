const assert=require('assert');
const fs=require('fs');
const vm=require('vm');
class FakeAudio {
 constructor(){this.listeners={};this.paused=true;this.ended=false;this.currentTime=0;this.duration=180;this.volume=1;this.muted=false;this.src='';}
 addEventListener(n,f){(this.listeners[n] ||= []).push(f);}
 emit(n){for(const f of this.listeners[n]||[])f();}
 play(){this.paused=false;this.ended=false;this.emit('play');return Promise.resolve();}
 pause(){if(!this.paused){this.paused=true;this.emit('pause');}}
 removeAttribute(n){if(n==='src')this.src='';}
 load(){}
 end(){this.ended=true;this.paused=true;this.emit('ended');}
}
class FakeCustomEvent{constructor(type,options={}){this.type=type;this.detail=options.detail;}}
const handlers={};
const sourceChanges=[];
const document={
 addEventListener(){},
 dispatchEvent(e){for(const f of handlers[e.type]||[])f(e);},
};
const store={
 recent:{add(){}},
 skipStats:{recordSkip(){},recordPlay(){},recordComplete(){}},
 disliked:{has(){return false;}},
 settings:{get(){return 0;}}
};
const window={
 PocuStore:store,
 PocuArtists:{splitTrackArtists:t=>[t.artist]},
 addEventListener(){},
};
const context={
 window,document,navigator:{},Audio:FakeAudio,CustomEvent:FakeCustomEvent,
 setInterval(){return 0;},setTimeout,clearTimeout,localStorage:{getItem(){return null},setItem(){}},
 console:{warn(){},error(){},log(){}},Math,Date,Promise,Number,isFinite,crypto:{randomUUID(){return 'session-id';}}
};
vm.runInNewContext(fs.readFileSync('js/player.js','utf8'),context);
const player=window.PocuPlayer;
const a={id:'a',title:'Track A',artist:'Artist',preview:'a.mp3',duration:180};
const b={id:'b',title:'Track B',artist:'Artist B',preview:'b.mp3',duration:180};
let ended=[];
handlers['pocu:queue-ended']=[e=>ended.push(e.detail.source)];
handlers['pocu:player-source']=[e=>sourceChanges.push(e.detail.source)];
player.playQueue([a],0,{type:'track',title:'Track A'});
assert.equal(player.getState().source.type,'track');
assert.equal(sourceChanges[0].title,'Track A');
player.audio.end();
assert.equal(ended.length,1);
assert.equal(ended[0].title,'Track A');
player.playQueue([a,b],0,{type:'album',title:'Album A'});
assert.equal(sourceChanges.at(-1).type,'album');
player.audio.end();
assert.equal(ended.length,1,'album must continue to its next track');
assert.equal(player.current.id,'b');
player.audio.end();
assert.equal(ended.length,2,'album end must hand off to Pulse');
assert.equal(ended[1].title,'Album A');
player.playQueue([a],0,{type:'pulse',title:'Pocu Pulse'});
player.audio.end();
assert.equal(ended.length,2,'Pulse queue must not hand off to itself');
player.playQueue([a],0,{type:'track',title:'Track A'});
player.audio.currentTime=180;
player.audio.end();
player.playQueue([a,b],0,{type:'pulse',title:'Pocu Pulse'});
assert.equal(player.audio.currentTime,0,'Pulse should restart the same track when it is already ended');
assert.equal(player.getState().source.type,'pulse');
console.log('Playback source tests passed: single track, full album queue, Pulse handoff, same-track restart.');
