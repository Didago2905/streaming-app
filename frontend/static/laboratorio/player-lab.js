/* Experimento 3B aislado: carga manual, sin estado de producción. */
(() => {
  const video = document.getElementById('lab-video');
  const load = document.getElementById('load-eva');
  const specimen = document.getElementById('lab-specimen');
  const audio = document.getElementById('lab-audio');
  const text = document.getElementById('lab-text');
  const off = document.getElementById('text-off');
  const status = document.getElementById('player-status');
  let player;
  // Experimento 3C: observación solamente; no recuperación automática.
  let failed = false;
  let pendingPlayback = null;
  function videoState() {
    const buffered = [];
    for (let i = 0; i < video.buffered.length; i++) buffered.push({start: video.buffered.start(i), end: video.buffered.end(i)});
    return {error: video.error ? {code: video.error.code, message: video.error.message} : null,
      currentTime: video.currentTime, duration: video.duration, readyState: video.readyState,
      networkState: video.networkState, paused: video.paused, seeking: video.seeking, buffered};
  }
  const events = [];
  // Shaka 5 AudioTrack no expone id: identidad compuesta de sus campos reales.
  const audioKey = t => JSON.stringify([t.language, t.label, t.roles, t.channelsCount, t.audioSamplingRate, t.codecs]);
  function log(event, data = {}) {
    events.push({event, timestamp: Date.now(), currentTime: video.currentTime, ...data});
    if (events.length > 150) events.shift();
    document.getElementById('lab-events').textContent = events.map(e => JSON.stringify(e)).join('\n');
  }
  function error(err) {
    failed = true;
    pendingPlayback = null;
    log('SHAKA ERROR', {severity: err.severity, category: err.category, code: err.code, message: err.message, data: err.data});
    log('VIDEO STATE AT ERROR', videoState());
    // Shaka no expone su MediaSource por API pública. No interceptar ni acceder a privados.
    log('MEDIA SOURCE STATE', {available: false, reason: 'MediaSource de Shaka no expuesto por API pública'});
    status.textContent = 'ERROR: ' + (err.message || err.code);
  }
  function tracks() {
    const found = {audio: player.getAudioTracks(), text: player.getTextTracks(), textVisible: player.getTextTracks().some(t => t.active)};
    document.getElementById('lab-tracks').textContent = JSON.stringify(found, null, 2);
    for (const [select, list] of [[audio, found.audio], [text, found.text]]) {
      select.replaceChildren();
      for (const track of list) {
        const option = document.createElement('option');
        option.value = select === audio ? audioKey(track) : track.id;
        option.textContent = `${track.id ?? 'id no expuesto'} · ${track.label || track.language} · ${track.language} · active=${track.active} · ${track.roles || []} · ${track.channelsCount || ''} · ${track.codecs || track.audioCodec || ''}`;
        option.selected = track.active;
        select.appendChild(option);
      }
      if (!list.some(track => track.active)) select.selectedIndex = -1;
      select.disabled = !list.length;
    }
    off.disabled = !found.text.length;
    return found;
  }
  async function switchAudio(id) {
    const from = player.getAudioTracks().find(t => t.active);
    const target = player.getAudioTracks().find(t => audioKey(t) === id);
    const recovery = failed;
    pendingPlayback = null;
    log('TRACK SWITCH REQUESTED', {from, to: target});
    if (recovery) log('RECOVERY ATTEMPT', {from, to: target, video: videoState()});
    try {
      if (!target) throw new Error('Pista de audio no encontrada');
      await player.selectAudioTrack(target);
      const active = tracks().audio.find(t => t.active);
      const selected = !!active && audioKey(active) === id;
      log('TRACK ACTIVE', {active});
      log('TRACK_SELECTION_SUCCESS', {value: selected, requested: target, active});
      if (recovery) log('RECOVERY TRACK ACTIVE', {active, selected});
      if (selected) pendingPlayback = {id, recovery, previousTime: video.currentTime, advance: 0, samples: 0};
    } catch (err) { log('TRACK_SELECTION_SUCCESS', {value: false, from, to: target, error: err.message}); }
  }
  async function switchText(id) {
    const from = player.getTextTracks().find(t => t.active);
    const target = player.getTextTracks().find(t => t.id === id);
    try {
      if (!target) throw new Error('Pista de texto no encontrada');
      await player.selectTextTrack(target);
      const found = tracks();
      log('TEXT SWITCH', {from, to: target, active: found.text.find(t => t.active), success: found.text.some(t => t.active && t.id === id)});
      log('TEXT VISIBILITY', {visible: found.textVisible});
    } catch (err) { log('TEXT SWITCH', {to: target, success: false, error: err.message}); }
  }
  audio.addEventListener('change', () => switchAudio(audio.value));
  text.addEventListener('change', () => switchText(Number(text.value)));
  off.addEventListener('click', async () => {
    try { await player.selectTextTrack(null); log('TEXT VISIBILITY', {visible: tracks().textVisible}); } catch (err) { error(err); }
  });
  for (const name of ['play', 'pause', 'waiting', 'stalled', 'seeking', 'seeked']) {
    video.addEventListener(name, () => log(name.toUpperCase()));
  }
  // Evidencia posterior al cambio: avance acumulado sin seek, una sola entrada de log.
  video.addEventListener('timeupdate', () => {
    const p = pendingPlayback;
    if (!p) return;
    const delta = video.currentTime - p.previousTime;
    p.previousTime = video.currentTime;
    if (video.paused || video.seeking || video.readyState < 2 || delta <= 0 || delta > 1) {
      p.advance = 0; p.samples = 0; return;
    }
    p.advance += delta; p.samples++;
    if (p.advance >= 1 && p.samples >= 3) {
      const active = player.getAudioTracks().find(t => t.active);
      if (active && audioKey(active) === p.id) log('PLAYBACK_CONTINUED', {value: true, active, recovery: p.recovery, observedAdvance: p.advance, video: videoState()});
      pendingPlayback = null;
    }
  });
  video.addEventListener('seeking', () => {
    if (pendingPlayback) { pendingPlayback.advance = 0; pendingPlayback.samples = 0; pendingPlayback.previousTime = video.currentTime; }
  });
  for (const event of ['play', 'playing', 'waiting', 'pause']) video.addEventListener(event, () => {
    if (failed) log('RECOVERY PLAY', {trigger: event, video: videoState()});
  });
  video.addEventListener('error', () => {
    failed = true;
    pendingPlayback = null;
    log('VIDEO STATE AT ERROR', videoState());
  });
  load.addEventListener('click', async () => {
    load.disabled = true;
    specimen.disabled = true;
    const manifest = specimen.value;
    const specimenName = specimen.selectedOptions[0].textContent;
    pendingPlayback = null;
    log('SHAKA LOAD START', {manifest, specimen: specimenName});
    status.textContent = `Cargando Shaka y ${specimenName}…`;
    try {
      if (!window.shaka) await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = '/static/laboratorio/vendor/shaka-player-5.2.10.compiled.js';
        script.onload = resolve; script.onerror = () => reject(new Error('No se pudo cargar Shaka local'));
        document.head.appendChild(script);
      });
      if (!player) {
        shaka.polyfill.installAll();
        if (!shaka.Player.isBrowserSupported()) throw new Error('Navegador no soportado por Shaka');
        player = new shaka.Player();
        await player.attach(video);
        player.configure({abr: {enabled: false}});
        player.addEventListener('error', e => error(e.detail));
        for (const event of ['variantchanged', 'textchanged', 'texttrackvisibility']) player.addEventListener(event, () => { tracks(); });
      }
      await player.load(manifest);
      failed = false;
      pendingPlayback = null;
      const found = tracks();
      log('SHAKA LOAD SUCCESS', {version: shaka.Player.version, manifest});
      log('TRACKS DISCOVERED', found);
      const preferred = manifest.includes('/eva-e01-dash-b1/')
        ? found.audio.find(t => t.label?.includes('Locomotion'))
        : found.audio.find(t => t.roles?.includes('main'));
      if (preferred) await switchAudio(audioKey(preferred));
      const subtitle = found.text.find(t => t.label?.endsWith('1'));
      if (subtitle) await switchText(subtitle.id);
      status.textContent = `${specimenName} · Shaka ${shaka.Player.version} · ${found.audio.length} audios · ${found.text.length} subtítulos. Pulsa reproducir.`;
    } catch (err) { error(err); }
    finally { load.disabled = false; specimen.disabled = false; }
  });
})();
