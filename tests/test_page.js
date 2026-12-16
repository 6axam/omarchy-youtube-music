const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const script = fs.readFileSync(path.join(__dirname, '..', 'chrome', 'page.js'), 'utf8') + '\nreadPlayer(__REQUEST__)';
let clicked = null;
const entries = Array.from({length: 50}, (_, i) => ({playlistPanelVideoRenderer: {
  videoId: `video${i}`, playlistSetVideoId: `set${i}`, title: {runs:[{text:`Song ${i}`}]},
  shortBylineText: {runs:[{text:'Artist'}]}, longBylineText:{runs:[{text:'Artist • Album • 2024'}]},
  selected:i===0, navigationEndpoint:{watchEndpoint:{index:i,videoId:`video${i}`,playlistSetVideoId:`set${i}`}}
}}));
function row(data, marker) { return {data, querySelector: s => s === 'ytmusic-play-button-renderer' ? {click:() => {clicked = marker}} : null, click:() => {clicked = `row:${marker}`}}; }
const wrapped = entries[3].playlistPanelVideoRenderer;
entries[3] = {playlistPanelVideoWrapperRenderer: {primaryRenderer: {playlistPanelVideoRenderer: wrapped}}};
const rows = entries.map((e,i) => row(i === 3 ? entries[3] : e.playlistPanelVideoRenderer, i));
rows.unshift(...Array.from({length:3}, (_,i) => row({videoId:`extra${i}`}, `extra${i}`)));
const queue = {data:entries, querySelectorAll: () => rows};
const control = name => ({disabled:false, hasAttribute:()=>false, getAttribute:()=>null, querySelector:()=>null, click:()=>{clicked=name}});
const controls = {'.shuffle':control('shuffle'), '.repeat':control('repeat')};
const bar = {shuffleOn:true, repeatMode:'ALL', isShuffleDisabled:false, isRepeatButtonDisabled:false, querySelector: s => controls[s] || null};
const video = {paused:true, ended:false, duration:120, currentTime:0};
const context = {document:{querySelector: s => ({'ytmusic-player-queue':queue,'ytmusic-player-bar':bar,video})[s]}, navigator:{mediaSession:{metadata:{title:'Song 0',artist:'Artist'}}}};
const run = request => vm.runInNewContext(script.replace('__REQUEST__',JSON.stringify(request)), context);
const state = run({command:'state'});
assert.strictEqual(state.queue.length,50);
assert.strictEqual(state.shuffle,true);
assert.strictEqual(state.repeat,'all');
assert.strictEqual(state.canShuffle,true);
assert.strictEqual(state.canRepeat,true);
run({command:'shuffle'}); assert.strictEqual(clicked,'shuffle');
run({command:'repeat'}); assert.strictEqual(clicked,'repeat');
bar.repeatMode = 'ONE'; assert.strictEqual(run({command:'state'}).repeat,'one');
bar.repeatMode = 'NONE'; assert.strictEqual(run({command:'state'}).repeat,'off');
bar.isShuffleDisabled = true; assert.throws(() => run({command:'shuffle'}), /unavailable/);
bar.isShuffleDisabled = false;
assert.strictEqual(state.queue[3].title,'Song 3');
assert.strictEqual(state.queue[3].index,3);
assert(state.queue.every(item => item.title));
run({command:'select',index:3,id:state.queue[3].id});
assert.strictEqual(clicked,3);
assert.strictEqual(state.queue[4].title,'Song 4');
assert.strictEqual(state.queue[4].artist,'Artist');
run({command:'select',index:4,id:state.queue[4].id});
assert.strictEqual(clicked,4);
assert.throws(() => run({command:'select',index:4,id:'wrong'}), /Queue changed/);
rows.push(row(entries[4].playlistPanelVideoRenderer,'duplicate'));
assert.throws(() => run({command:'select',index:4,id:state.queue[4].id}), /ambiguous/);
console.log('page.js fixture passed');

queue.data = {playlistPanelRenderer:{contents:[...entries, {continuationItemRenderer:{}}]}};
assert.strictEqual(run({command:'state'}).queue.length, 50);
queue.data = [];
queue.querySelectorAll = () => [rows[3], rows[6]];
const fromRows = run({command:'state'});
assert.strictEqual(fromRows.queue.length, 2);
assert.strictEqual(fromRows.queue[1].title, 'Song 3');
run({command:'select',index:1,id:fromRows.queue[1].id});
assert.strictEqual(clicked, 3);
const domRow = {
  querySelector: s => s.includes('.song-title') ? {textContent:'DOM song'} :
    s.includes('.byline') ? {textContent:'DOM artist'} : null,
  hasAttribute: s => s === 'selected', click: () => {clicked='dom'}
};
queue.querySelectorAll = () => [domRow];
context.document.getElementById = () => ({getVideoData:()=>({video_id:'abc'})});
const dom = run({command:'state'});
assert.strictEqual(dom.currentIndex, 0);
assert.strictEqual(dom.queue[0].artist,'DOM artist');
run({command:'select', index:0, id:dom.queue[0].id});
assert.strictEqual(clicked,'dom');
queue.querySelectorAll = () => [];
assert.throws(() => run({command:'select',index:0,id:dom.queue[0].id}), /Queue changed/);
const query = context.document.querySelector;
context.document.querySelector = s => s === 'ytmusic-app' ? {store:{getState:()=>({queue:{items:entries}})}} : query(s);
assert.strictEqual(run({command:'state'}).queue.length,50);
console.log('queue fallback fixtures passed');

const albumTracks = [0,1,2].map(i => ({
  data:{playlistItemData:{videoId:i===1?'abc':'track'+i},
        flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:{simpleText:'Album song '+i}}}]},
  hasAttribute:()=>false,
  querySelector:s=>s==='ytmusic-play-button-renderer'?{click:()=>{clicked='album'+i}}:null
}));
context.document.location={pathname:'/browse/MPREb_test'};
context.document.querySelectorAll=()=>[
  {closest:()=>true,querySelectorAll:()=>{throw Error('hidden shelf')}},
  {closest:()=>null,querySelectorAll:()=>albumTracks}
];
const album=run({command:'state'});
assert.strictEqual(album.queueTitle,'АЛЬБОМ');
assert.strictEqual(album.currentIndex,1);
assert.strictEqual(album.queue.length,3);
assert.strictEqual(album.queue[2].title,'Album song 2');
run({command:'select',index:2,id:album.queue[2].id});
assert.strictEqual(clicked,'album2');
context.document.location={pathname:'/playlist',search:'?list=OLAK5uy_test'};
assert.strictEqual(run({command:'state'}).queue.length,3);
context.document.location={pathname:'/watch'};
assert.strictEqual(run({command:'state'}).queue.length,50);
assert.throws(()=>run({command:'select',index:2,id:album.queue[2].id}),/Queue changed/);
console.log('album fixtures passed');

const ytVideo = {duration:100, currentTime:5, paused:false, pause(){this.paused=true}};
context.document.location={hostname:'www.youtube.com',pathname:'/watch',search:'?v=x&list=PLtest'};
context.document.getElementById=()=>({getVideoData:()=>({video_id:'x',title:'Regular YouTube'}),
  querySelector:s=>s==='video'?ytVideo:null});
context.document.querySelectorAll=()=>['x','y'].map(id=>({
  closest:()=>null,hasAttribute:()=>false,
  querySelector:s=>s.startsWith('a[')?{href:'https://www.youtube.com/watch?v='+id,click:()=>clicked=id}:{textContent:id}
}));
const yt=run({command:'state'});
assert.strictEqual(yt.source,'youtube');
assert.strictEqual(yt.currentIndex,0);
assert.strictEqual(yt.queue.length,2);
run({command:'select',index:1,id:yt.queue[1].id});
assert.strictEqual(clicked,'y');
run({command:'pause'}); assert(ytVideo.paused);
run({command:'seek',position:42}); assert.strictEqual(ytVideo.currentTime,42);
context.document.location.search='?v=x';
assert.strictEqual(run({command:'state'}).queue.length,0);
console.log('YouTube fixtures passed');
