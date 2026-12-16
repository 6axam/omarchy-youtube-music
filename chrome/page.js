/* Evaluated in an existing YouTube Music page; no navigation or playback startup. */
function readPlayer(request) {
  const clean = s => typeof s === 'string' ? s.trim() : '';
  const text = x => clean(typeof x === 'string' ? x : x?.simpleText || x?.runs?.map(r => r.text).join(''));
  const image = x => x?.thumbnails?.at(-1)?.url || '';
  if (document.location?.hostname && !['music.youtube.com','www.youtube.com'].includes(document.location.hostname))
    return {available:false};
  if (document.location?.hostname === 'www.youtube.com') {
    const player = document.getElementById('movie_player');
    const media = player?.querySelector('video');
    if (!media || !['/watch','/live/','/shorts/'].some(p => document.location.pathname === p || (p.endsWith('/') && document.location.pathname.startsWith(p))))
      return {available:false};
    const info = player.getVideoData?.() || {};
    const meta = navigator.mediaSession?.metadata;
    const videoId = info.video_id || '';
    const rows = [];
    const queue = [];
    if (/[?&]list=/.test(document.location.search)) {
      for (const row of document.querySelectorAll('ytd-playlist-panel-renderer ytd-playlist-panel-video-renderer')) {
        if (row.closest('[hidden]')) continue;
        const link = row.querySelector('a[href*="watch?"]');
        const id = link?.href?.match(/[?&]v=([^&#]+)/)?.[1];
        if (!id) continue;
        const index = queue.length;
        rows.push(link);
        queue.push({index, id:'yt:'+index+':'+id, title:clean(row.querySelector('#video-title')?.textContent),
          artist:clean(row.querySelector('#byline')?.textContent), artUrl:row.querySelector('img')?.src || '',
          current:row.hasAttribute('selected')});
      }
    }
    let currentIndex = queue.findIndex(item => item.current);
    if (currentIndex < 0 && videoId) currentIndex = queue.findIndex(item => item.id.endsWith(':'+videoId));
    queue.forEach((item,i) => item.current = i === currentIndex);
    const duration = Number.isFinite(media.duration) ? media.duration : 0;
    const next = player.querySelector('.ytp-next-button');
    const previous = player.querySelector('.ytp-prev-button');
    const enabled = b => !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true';
    const state = {available:true, source:'youtube', title:clean(info.title) || clean(meta?.title) || clean(document.title),
      artist:clean(info.author) || clean(meta?.artist) || 'YouTube', artUrl:meta?.artwork?.at(-1)?.src || queue[currentIndex]?.artUrl || '',
      playing:!media.paused && !media.ended, duration, position:media.currentTime || 0,
      visible:document.visibilityState==='visible', canNext:enabled(next), canPrevious:enabled(previous),
      canSeek:duration>0, queue, currentIndex, queueTitle:'ПЛЕЙЛИСТ'};
    if (request.command === 'state') return state;
    switch (request.command) {
      case 'playPause': case 'play': case 'pause':
        if (request.command==='pause' || (request.command==='playPause' && state.playing)) media.pause();
        else return media.play().then(() => ({ok:true}));
        break;
      case 'next': if (!state.canNext) throw Error('Next unavailable'); next.click(); break;
      case 'previous': if (!state.canPrevious) throw Error('Previous unavailable'); previous.click(); break;
      case 'seek':
        if (!duration || !(request.position >= 0 && request.position <= duration)) throw Error('Invalid seek');
        media.currentTime = request.position; break;
      case 'select':
        if (!queue[request.index] || queue[request.index].id !== request.id) throw Error('Queue changed');
        rows[request.index].click(); break;
      default: throw Error('Unsupported command');
    }
    return {ok:true};
  }
  const bar = document.querySelector('ytmusic-player-bar');
  const video = document.querySelector('video');
  const queue = document.querySelector('ytmusic-player-queue') || document.querySelector('ytmusic-player-queue-renderer');
  const rows = [...(queue?.querySelectorAll('ytmusic-player-queue-item, ytmusic-player-queue-item-renderer, ytmusic-playlist-panel-video-renderer') || [])];
  const metadata = navigator.mediaSession?.metadata;
  const unwrap = x => x?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer || x?.playlistPanelVideoRenderer || x || {};
  const watch = d => d?.navigationEndpoint?.watchEndpoint || {};
  const videoId = d => d?.videoId || watch(d).videoId || '';
  const setId = d => d?.playlistSetVideoId || watch(d).playlistSetVideoId || '';
  // Prefer complete models over the visible subset of a virtualized queue.
  const data = queue?.data ?? queue?.__data?.data;
  const model = queue?.polymerController?.data;
  const readList = list => Array.isArray(list)
    ? list.map(unwrap).filter(d => text(d.title) || videoId(d)) : [];
  let entries = [];
  for (const source of [data, data?.contents, data?.items, data?.playlistPanelRenderer?.contents,
    data?.content?.playlistPanelRenderer?.contents, model, model?.contents, queue?.items]) {
    entries = readList(source);
    if (entries.length) break;
  }
  if (!entries.length) {
    try {
      const app = document.querySelector('ytmusic-app');
      const store = app?.store || app?.polymerController?.store;
      entries = readList(store?.getState?.()?.queue?.items);
    } catch { /* Fall through to rendered rows. */ }
  }
  const rowData = row => unwrap(row.data ?? row.polymerController?.data ?? row.__data?.data);
  const rendered = [];
  if (!entries.length) {
    for (const row of rows) {
      if (row.closest?.('#automix-contents') || row.hidden) continue;
      const d = rowData(row);
      const title = text(d.title) || clean(row.querySelector('.song-title, .title, #title')?.textContent);
      if (!title) continue;
      const link = row.querySelector('a[href*="watch?"]');
      const id = videoId(d) || link?.href?.match(/[?&]v=([^&#]+)/)?.[1] || '';
      const artist = text(d.shortBylineText || d.longBylineText) ||
        clean(row.querySelector('.byline, .subtitle, #byline')?.textContent);
      entries.push({...d, title, videoId:id, shortBylineText:artist,
        selected:d.selected ?? (row.hasAttribute?.('selected') || row.getAttribute?.('aria-current') === 'true'),
        thumbnail:d.thumbnail || {thumbnails:[{url:row.querySelector('img')?.src}]}});
      rendered.push(row);
    }
  }
  // An album page has its own track list, independent of the playback queue.
  const albumRows = [];
  const path = document.location?.pathname || '';
  const list = document.location?.search?.match(/[?&]list=([^&]+)/)?.[1] || '';
  const albumPage = /^\/browse\/(MPRE|OLAK)/.test(path) ||
    (path === '/playlist' && list.startsWith('OLAK'));
  if (albumPage) {
    const shelves = document.querySelectorAll('ytmusic-shelf-renderer, ytmusic-playlist-shelf-renderer');
    for (const shelf of shelves) {
      if (shelf.closest('[hidden], [aria-hidden="true"], ytmusic-carousel-shelf-renderer')) continue;
      const tracks = [];
      for (const row of shelf.querySelectorAll('ytmusic-responsive-list-item-renderer')) {
        if (row.hidden || row.hasAttribute('disabled')) continue;
        const raw = rowData(row);
        const d = raw.musicResponsiveListItemRenderer || raw;
        const column = i => d.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text;
        const anchor = row.querySelector('a[href*="watch?"]');
        const id = d.playlistItemData?.videoId || videoId(d) ||
          column(0)?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId ||
          anchor?.href?.match(/[?&]v=([^&#]+)/)?.[1];
        const title = text(column(0)) || clean(anchor?.textContent) ||
          clean(row.querySelector('.title, .title-column')?.textContent);
        const play = row.querySelector('ytmusic-play-button-renderer') || anchor || row.querySelector('ytmusic-item-thumbnail-overlay-renderer');
        if (!id || !title) continue;
        const artist = text(column(1)) || clean(row.querySelector('.secondary-flex-columns .flex-column')?.textContent);
        tracks.push({videoId:id, title, shortBylineText:artist,
          thumbnail:d.thumbnail?.musicThumbnailRenderer?.thumbnail});
        albumRows.push(play || row);
      }
      if (tracks.length) {
        entries = tracks;
        break;
      }
    }
  }
  const items = entries.map((d, index) => ({
    id: `${albumRows.length ? 'album:' : ''}${index}:${setId(d) || videoId(d) || JSON.stringify([text(d.title), text(d.shortBylineText)])}`,
    title: text(d.title), artist: text(d.shortBylineText || d.longBylineText),
    artUrl: image(d.thumbnail), current: !!d.selected, index
  }));
  // Match the canonical entry to an actual rendered row, never to an autoplay extra.
  const findRow = entry => {
    const endpoint = watch(entry), id = videoId(entry), set = setId(entry);
    if (!id && !set) return null;
    const matches = rows.filter(row => {
      const d = rowData(row);
      const rEndpoint = watch(d);
      if (set ? setId(d) !== set : videoId(d) !== id) return false;
      if (endpoint.index != null && rEndpoint.index != null && endpoint.index !== rEndpoint.index) return false;
      return true;
    });
    return matches.length === 1 ? matches[0] : null;
  };
  const playerData = document.getElementById?.('movie_player')?.getVideoData?.() || {};
  const playerId = clean(playerData.video_id);
  const selectedIndex = items.findIndex(item => item.current);
  const matchingIndex = playerId ? entries.findIndex(d => videoId(d) === playerId) : -1;
  const currentIndex = playerId && (matchingIndex >= 0 || videoId(entries[selectedIndex])) ? (selectedIndex >= 0 && videoId(entries[selectedIndex]) === playerId ? selectedIndex : matchingIndex) : selectedIndex;
  const current = items[currentIndex];
  const title = clean(playerData.title) || current?.title || clean(bar?.querySelector('.title')?.textContent) || clean(metadata?.title) ||
    (albumRows.length ? clean(document.querySelector('ytmusic-responsive-header-renderer h1, ytmusic-detail-header-renderer .title')?.textContent) || 'Альбом' : '');
  const artist = clean(playerData.author) || current?.artist || clean(bar?.querySelector('.byline')?.textContent) || clean(metadata?.artist);
  // Media Session may lag behind the player while a track is changing.
  const metadataMatches = clean(metadata?.title) === title;
  const album = metadataMatches ? clean(metadata?.album) : '';
  for (const [i, item] of items.entries()) item.current = i === currentIndex;
  const button = name => bar?.querySelector(name);
  const next = button('.next-button, [aria-label="Next"]');
  const previous = button('.previous-button, [aria-label="Previous"]');
  const enabled = el => !!el && !el.disabled && !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true' && !el.querySelector('button:disabled, [aria-disabled="true"]');
  const shuffleButton = button('.shuffle');
  const repeatButton = button('.repeat');
  const shuffle = typeof bar?.shuffleOn === 'boolean' ? bar.shuffleOn : !!bar?.shuffleEnabled;
  const repeatMode = String(bar?.repeatMode || '').toUpperCase();
  const repeat = ['ONE', 'REPEAT_ONE', 'SINGLE'].includes(repeatMode) ? 'one' : ['ALL', 'REPEAT_ALL', 'LOOP'].includes(repeatMode) ? 'all' : 'off';
  const canShuffle = enabled(shuffleButton) && bar?.isShuffleDisabled !== true &&
    (typeof bar?.shuffleOn === 'boolean' || typeof bar?.shuffleEnabled === 'boolean');
  const canRepeat = enabled(repeatButton) && bar?.isRepeatButtonDisabled !== true && !!repeatMode;
  const queueId = clean(watch(entries[currentIndex]).playlistId);
  const duration = Number.isFinite(video?.duration) ? video.duration : 0;
  const state = {queueTitle: albumRows.length ? 'АЛЬБОМ' : '', available: !!(albumRows.length || (bar && video && (title || items.length))), source:'youtube-music', title, artist, artUrl: current?.artUrl || (metadataMatches ? metadata?.artwork?.at(-1)?.src : '') || bar?.querySelector('img')?.src || '', playing: !!video && !video.paused && !video.ended, position: Number.isFinite(video?.currentTime) ? video.currentTime : 0, duration, album, currentIndex, queueId, shuffle, repeat, canShuffle, canRepeat, visible: document.visibilityState === 'visible', canNext:enabled(next), canPrevious:enabled(previous), canSeek:!!video && duration > 0, queue:items};
  if (!request || request.command === 'state') return state;
  if (!state.available) throw new Error('Music session unavailable');
  switch (request.command) {
    case 'playPause': case 'play': case 'pause': {
      if (request.command === 'play' && state.playing || request.command === 'pause' && !state.playing) break;
      const toggle = button('#play-pause-button, .play-pause-button');
      if (!enabled(toggle)) throw new Error('Playback control unavailable');
      toggle.click(); break;
    }
    case 'shuffle': if (!canShuffle) throw new Error('Shuffle unavailable'); shuffleButton.click(); break;
    case 'repeat': if (!canRepeat) throw new Error('Repeat unavailable'); repeatButton.click(); break;
    case 'next': if (!enabled(next)) throw new Error('Next unavailable'); next.click(); break;
    case 'previous': if (!enabled(previous)) throw new Error('Previous unavailable'); previous.click(); break;
    case 'seek': if (!state.canSeek || request.position < 0 || request.position > duration) throw new Error('Invalid seek position'); video.currentTime = request.position; break;
    case 'select': {
      const item = items[request.index];
      if (!item || item.id !== request.id) throw new Error('Queue changed');
      if (albumRows.length) { albumRows[request.index].click(); break; }
      const row = rendered[request.index] || findRow(entries[request.index]);
      if (!row) throw new Error('Queue row unavailable or ambiguous');
      const target = row.querySelector('ytmusic-play-button-renderer') || row;
      target.click(); break;
    }
    default: throw new Error('Unknown command');
  }
  return {ok:true};
}
