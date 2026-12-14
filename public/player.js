// ตัวเล่นวิดีโอแบบทำเอง: ปุ่มควบคุม, แถบกรอ, คีย์ลัด, ดูต่อ, จบเรื่องแล้วไปเรื่องถัดไป
import { el, icons, formatDuration, resume } from '/common.js';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
const IDLE_MS = 2500;
const SKIP = 10;

export function createPlayer(root, movie, { nextMovie, startAt } = {}) {
  const video = el('video', { playsinline: true, preload: 'metadata', ...(movie.hasPoster ? { poster: `/poster/${movie.id}` } : {}) });
  const bigPlay = el('button', { class: 'big-play', 'aria-label': 'เล่น', html: icons.play });
  const spinner = el('div', { class: 'spinner' });
  const flashes = {
    left: el('div', { class: 'flash left', html: icons.back10 }),
    right: el('div', { class: 'flash right', html: icons.fwd10 }),
    center: el('div', { class: 'flash center' }),
  };

  // แถบกรอ
  const buffered = el('div', { class: 'seek-buffered' });
  const played = el('div', { class: 'seek-played' });
  const knob = el('div', { class: 'seek-knob' });
  const tip = el('div', { class: 'seek-tip' }, '0:00');
  const seek = el('div', { class: 'seek', role: 'slider', tabindex: '0', 'aria-label': 'ตำแหน่งในวิดีโอ' },
    el('div', { class: 'seek-track' }, buffered, played, knob), tip);

  // ปุ่ม
  const playBtn = el('button', { class: 'ctl', 'aria-label': 'เล่น', html: icons.play });
  const backBtn = el('button', { class: 'ctl', 'aria-label': `ถอยหลัง ${SKIP} วินาที`, title: `ถอยหลัง ${SKIP} วินาที (J)`, html: icons.back10 });
  const fwdBtn = el('button', { class: 'ctl', 'aria-label': `ข้ามไป ${SKIP} วินาที`, title: `ข้ามไป ${SKIP} วินาที (L)`, html: icons.fwd10 });
  const muteBtn = el('button', { class: 'ctl', 'aria-label': 'ปิดเสียง', title: 'ปิด/เปิดเสียง (M)', html: icons.volume });
  const volume = el('input', { type: 'range', min: '0', max: '1', step: '0.05', value: '1', 'aria-label': 'ระดับเสียง' });
  const time = el('div', { class: 'time' }, '0:00');
  const speedBtn = el('button', { class: 'ctl text', title: 'ความเร็ว', 'aria-label': 'ความเร็วการเล่น' }, '1x');
  const pipBtn = el('button', { class: 'ctl pip-btn', title: 'จอลอย (Picture-in-Picture)', 'aria-label': 'จอลอย', html: icons.pip });
  const fsBtn = el('button', { class: 'ctl', title: 'เต็มจอ (F)', 'aria-label': 'เต็มจอ', html: icons.fullscreen });
  if (!document.pictureInPictureEnabled) pipBtn.hidden = true;
  const keysBtn = el('button', { class: 'ctl keys-btn', title: 'คีย์ลัด (?)', 'aria-label': 'ดูคีย์ลัด', 'aria-expanded': 'false', html: icons.keyboard });

  const controls = el('div', { class: 'controls' },
    seek,
    el('div', { class: 'control-row' },
      playBtn, backBtn, fwdBtn,
      el('div', { class: 'volume' }, muteBtn, volume),
      time,
      el('span', { class: 'spacer' }),
      speedBtn, keysBtn, pipBtn, fsBtn));

  const toast = el('div', { class: 'toast hide' });
  const titleBar = el('div', { class: 'player-title' }, movie.title);

  root.replaceChildren(video, el('div', { class: 'player-shade' }), titleBar, spinner,
    flashes.left, flashes.right, flashes.center, bigPlay, toast, controls);
  root.tabIndex = 0;
  if (movie.width && movie.height) root.style.setProperty('--video-ar', `${movie.width} / ${movie.height}`);

  // ── สถานะ ────────────────────────────────────────────────────

  const setIcon = (btn, icon) => { btn.innerHTML = icon; };

  function updatePlayState() {
    const playing = !video.paused && !video.ended;
    root.classList.toggle('playing', playing);
    setIcon(playBtn, playing ? icons.pause : icons.play);
    playBtn.setAttribute('aria-label', playing ? 'หยุดชั่วคราว' : 'เล่น');
    playBtn.title = playing ? 'หยุดชั่วคราว (Space)' : 'เล่น (Space)';
    if (!playing) showControls();
    else wakeControls();
  }

  function updateTime() {
    const d = video.duration || movie.duration || 0;
    const t = dragging ? dragTime : video.currentTime;
    const pct = d ? (t / d) * 100 : 0;
    played.style.width = `${pct}%`;
    knob.style.left = `${pct}%`;
    time.replaceChildren(formatDuration(t), el('span', { class: 'dim' }, ` / ${formatDuration(d)}`));
    seek.setAttribute('aria-valuetext', `${formatDuration(t)} จาก ${formatDuration(d)}`);
  }

  function updateBuffered() {
    const d = video.duration;
    if (!d || !video.buffered.length) return;
    // ช่วงที่โหลดแล้วซึ่งครอบตำแหน่งปัจจุบัน
    for (let i = 0; i < video.buffered.length; i++) {
      if (video.buffered.start(i) <= video.currentTime + 0.5) {
        buffered.style.width = `${(video.buffered.end(i) / d) * 100}%`;
      }
    }
  }

  function updateVolume() {
    const muted = video.muted || video.volume === 0;
    setIcon(muteBtn, muted ? icons.muted : icons.volume);
    muteBtn.setAttribute('aria-label', muted ? 'เปิดเสียง' : 'ปิดเสียง');
    volume.value = muted ? 0 : video.volume;
    localStorage.setItem('volume', String(video.volume));
    localStorage.setItem('muted', video.muted ? '1' : '');
  }

  // ── ซ่อนปุ่มอัตโนมัติ ────────────────────────────────────────

  let idleTimer;
  function showControls() {
    clearTimeout(idleTimer);
    root.classList.remove('idle');
  }
  function wakeControls() {
    showControls();
    if (!video.paused) idleTimer = setTimeout(() => root.classList.add('idle'), IDLE_MS);
  }
  root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') wakeControls(); });
  root.addEventListener('pointerleave', () => { if (!video.paused) root.classList.add('idle'); });
  controls.addEventListener('pointerenter', showControls);
  controls.addEventListener('pointerleave', wakeControls);

  // ── การกระทำ ───────────────────────────────────────────────

  const togglePlay = () => (video.paused || video.ended ? video.play().catch(() => {}) : video.pause());

  function skip(seconds) {
    const d = video.duration || Infinity;
    video.currentTime = Math.min(Math.max(video.currentTime + seconds, 0), d - 0.1);
    flash(seconds < 0 ? 'left' : 'right');
    wakeControls();
  }

  function flash(which, icon) {
    const node = flashes[which];
    if (icon) node.innerHTML = icon;
    node.classList.remove('show');
    void node.offsetWidth; // เริ่มอนิเมชันใหม่
    node.classList.add('show');
  }

  function setSpeed(rate) {
    video.playbackRate = rate;
    speedBtn.textContent = `${rate}x`;
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen(); // iPhone
  }

  function showToast(content, ms = 6000) {
    toast.replaceChildren(...content);
    toast.classList.remove('hide');
    clearTimeout(showToast.timer);
    if (ms) showToast.timer = setTimeout(() => toast.classList.add('hide'), ms);
  }

  playBtn.addEventListener('click', togglePlay);
  bigPlay.addEventListener('click', togglePlay);
  backBtn.addEventListener('click', () => skip(-SKIP));
  fwdBtn.addEventListener('click', () => skip(SKIP));
  muteBtn.addEventListener('click', () => {
    video.muted = !video.muted;
    if (!video.muted && video.volume === 0) video.volume = 0.5;
  });
  volume.addEventListener('input', () => {
    video.volume = Number(volume.value);
    video.muted = video.volume === 0;
  });
  speedBtn.addEventListener('click', () => {
    const i = SPEEDS.indexOf(video.playbackRate);
    setSpeed(SPEEDS[(i + 1) % SPEEDS.length]);
  });
  const k = (...keys) => el('span', {}, keys.map((key) => el('kbd', {}, key)));
  const keysPanel = el('div', { class: 'keys-panel', hidden: true },
    el('strong', {}, 'คีย์ลัด'),
    k('Space'), el('span', {}, 'เล่น / หยุด'),
    k('←', '→'), el('span', {}, 'ถอย / ข้าม 5 วินาที'),
    k('J', 'L'), el('span', {}, 'ถอย / ข้าม 10 วินาที'),
    k('↑', '↓'), el('span', {}, 'เสียงดัง / เบา'),
    k('M'), el('span', {}, 'ปิดเสียง'),
    k('F'), el('span', {}, 'เต็มจอ'),
    k('<', '>'), el('span', {}, 'ความเร็ว'),
    k('0', '9'), el('span', {}, 'ไปที่ 0–90%'));
  root.append(keysPanel);
  const toggleKeys = (show = keysPanel.hidden) => {
    keysPanel.hidden = !show;
    keysBtn.setAttribute('aria-expanded', String(show));
    if (show) showControls(); else wakeControls();
  };
  keysBtn.addEventListener('click', () => toggleKeys());

  pipBtn.addEventListener('click', () => {
    if (document.pictureInPictureElement) document.exitPictureInPicture();
    else video.requestPictureInPicture().catch(() => {});
  });
  fsBtn.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    const fs = document.fullscreenElement === root;
    setIcon(fsBtn, fs ? icons.exitFullscreen : icons.fullscreen);
    fsBtn.setAttribute('aria-label', fs ? 'ออกจากเต็มจอ' : 'เต็มจอ');
  });

  // คลิกวิดีโอ: เมาส์ = เล่น/หยุด, ดับเบิลคลิก = เต็มจอ
  // แตะ (มือถือ): แตะเดียว = โชว์/ซ่อนปุ่ม, แตะสองครั้งซ้าย/ขวา = ถอย/ข้าม 10 วินาที
  let lastTap = 0;
  let clickTimer;
  video.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(togglePlay, 220);
      return;
    }
    const now = Date.now();
    const rect = video.getBoundingClientRect();
    const zone = (e.clientX - rect.left) / rect.width;
    if (now - lastTap < 300 && (zone < 0.35 || zone > 0.65)) {
      skip(zone < 0.5 ? -SKIP : SKIP);
      lastTap = 0;
      return;
    }
    lastTap = now;
    if (root.classList.contains('idle') || video.paused) wakeControls();
    else root.classList.add('idle');
  });
  video.addEventListener('dblclick', (e) => {
    clearTimeout(clickTimer);
    e.preventDefault();
    toggleFullscreen();
  });

  // ── ลากแถบกรอ ──────────────────────────────────────────────

  let dragging = false;
  let dragTime = 0;
  const timeAt = (clientX) => {
    const rect = seek.getBoundingClientRect();
    const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
    return { ratio, t: ratio * (video.duration || movie.duration || 0) };
  };
  const moveTip = (clientX) => {
    const { ratio, t } = timeAt(clientX);
    tip.textContent = formatDuration(t);
    const w = seek.getBoundingClientRect().width;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(ratio * w, half), w - half)}px`;
    return t;
  };
  seek.addEventListener('pointermove', (e) => {
    const t = moveTip(e.clientX);
    if (dragging) {
      dragTime = t;
      updateTime();
    }
  });
  seek.addEventListener('pointerdown', (e) => {
    dragging = true;
    seek.classList.add('dragging');
    seek.setPointerCapture(e.pointerId);
    dragTime = moveTip(e.clientX);
    updateTime();
    showControls();
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    seek.classList.remove('dragging');
    video.currentTime = dragTime;
    wakeControls();
  };
  seek.addEventListener('pointerup', endDrag);
  seek.addEventListener('pointercancel', endDrag);
  seek.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      skip(e.key === 'ArrowLeft' ? -5 : 5);
    }
  });

  // ── คีย์ลัด ────────────────────────────────────────────────

  document.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    const actions = {
      ' ': togglePlay,
      k: togglePlay,
      arrowleft: () => skip(-5),
      arrowright: () => skip(5),
      j: () => skip(-SKIP),
      l: () => skip(SKIP),
      arrowup: () => { video.muted = false; video.volume = Math.min(video.volume + 0.1, 1); flash('center', icons.volume); },
      arrowdown: () => { video.volume = Math.max(video.volume - 0.1, 0); flash('center', video.volume === 0 ? icons.muted : icons.volume); },
      m: () => { video.muted = !video.muted; flash('center', video.muted ? icons.muted : icons.volume); },
      f: toggleFullscreen,
      '?': () => toggleKeys(),
      escape: () => toggleKeys(false),
      '>': () => setSpeed(SPEEDS[Math.min(SPEEDS.indexOf(video.playbackRate) + 1, SPEEDS.length - 1)]),
      '<': () => setSpeed(SPEEDS[Math.max(SPEEDS.indexOf(video.playbackRate) - 1, 0)]),
    };
    if (/^[0-9]$/.test(key) && video.duration) {
      e.preventDefault();
      video.currentTime = (Number(key) / 10) * video.duration;
      return;
    }
    const action = actions[key];
    if (!action) return;
    // Space บนปุ่มที่โฟกัสอยู่ ให้ปุ่มทำงานตามปกติ
    if (key === ' ' && e.target.closest?.('button, a')) return;
    e.preventDefault();
    action();
    wakeControls();
  });

  // ── เหตุการณ์จากวิดีโอ ─────────────────────────────────────

  video.addEventListener('play', updatePlayState);
  video.addEventListener('pause', updatePlayState);
  video.addEventListener('ended', updatePlayState);
  video.addEventListener('timeupdate', updateTime);
  video.addEventListener('durationchange', updateTime);
  video.addEventListener('progress', updateBuffered);
  video.addEventListener('timeupdate', updateBuffered);
  video.addEventListener('volumechange', updateVolume);
  video.addEventListener('waiting', () => root.classList.add('waiting'));
  for (const ev of ['playing', 'canplay', 'seeked', 'pause']) {
    video.addEventListener(ev, () => root.classList.remove('waiting'));
  }

  // บันทึกตำแหน่งทุก 5 วินาที และตอนออกจากหน้า
  let lastSave = 0;
  const saveProgress = (force = false) => {
    if (!video.duration || (!force && Date.now() - lastSave < 5000)) return;
    lastSave = Date.now();
    if (video.currentTime > video.duration - 30) resume.clear(movie.id);
    else if (video.currentTime > 5) {
      resume.set(movie.id, video.currentTime);
      localStorage.setItem(`seen:${movie.id}`, String(Date.now()));
    }
  };
  video.addEventListener('timeupdate', () => saveProgress());
  video.addEventListener('pause', () => saveProgress(true));
  addEventListener('pagehide', () => saveProgress(true));

  // ดูต่อจากที่ค้างไว้
  const saved = startAt ?? resume.get(movie.id);
  video.addEventListener('loadedmetadata', () => {
    if (saved > 5 && saved < video.duration - 30) {
      video.currentTime = saved;
      if (startAt == null) {
        showToast([
          el('span', {}, `ดูต่อจาก ${formatDuration(saved)}`),
          el('button', { onclick: () => { video.currentTime = 0; toast.classList.add('hide'); } }, 'เริ่มใหม่'),
        ]);
      }
    }
    updateTime();
  }, { once: true });

  // จบเรื่อง
  video.addEventListener('ended', () => {
    resume.clear(movie.id);
    const actions = el('div', { class: 'hero-actions' },
      el('button', { class: 'btn btn-ghost', onclick: () => { overlay.remove(); video.currentTime = 0; video.play(); } },
        el('span', { html: icons.replay, style: 'display:contents' }), 'ดูซ้ำ'));
    if (nextMovie) {
      actions.prepend(el('a', { class: 'btn btn-primary', href: `/watch/${nextMovie.id}` },
        el('span', { html: icons.next, style: 'display:contents' }), 'เรื่องถัดไป'));
    }
    const overlay = el('div', { class: 'overlay' }, el('div', { class: 'overlay-box' },
      el('div', { class: 'label' }, nextMovie ? 'เรื่องถัดไป' : 'จบแล้ว'),
      el('h2', {}, nextMovie ? nextMovie.title : movie.title),
      el('p', {}, nextMovie ? 'ดูต่อเลยไหม' : 'ขอบคุณที่รับชม'),
      actions));
    root.append(overlay);
  });

  // เล่นไม่ได้: ถามเซิร์ฟเวอร์ว่าเพราะอะไร
  video.addEventListener('error', async () => {
    root.classList.remove('waiting');
    const probe = await fetch(video.currentSrc || video.src, { headers: { Range: 'bytes=0-0' } }).catch(() => null);
    let message;
    if (!probe) message = 'ติดต่อเซิร์ฟเวอร์ไม่ได้ ตรวจว่ายังรัน npm start อยู่';
    else if (probe.status === 503) message = 'เซิร์ฟเวอร์ยังเชื่อมต่อ Telegram ไม่ได้ ตรวจไฟล์ .env แล้วรีสตาร์ต';
    else if (!probe.ok) message = `เซิร์ฟเวอร์ตอบกลับผิดพลาด (${probe.status})`;
    else if (video.error?.code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
      message = `เบราว์เซอร์เล่นไฟล์ชนิดนี้ไม่ได้ (${movie.mimeType}) ควรแปลงเป็น MP4 (H.264 + AAC) ก่อนอัปโหลด`;
    } else message = 'เล่นวิดีโอไม่สำเร็จ ลองรีเฟรชหน้านี้';
    probe?.body?.cancel();
    root.append(el('div', { class: 'overlay error' }, el('div', { class: 'overlay-box' },
      el('div', { class: 'label' }, 'เล่นไม่ได้'),
      el('p', {}, message),
      el('div', { class: 'hero-actions' }, el('button', { class: 'btn btn-primary', onclick: () => location.reload() }, 'ลองใหม่')))));
  });

  // ค่าเริ่มต้น
  video.volume = Number(localStorage.getItem('volume') ?? 1);
  video.muted = localStorage.getItem('muted') === '1';
  updateVolume();
  updatePlayState();
  video.src = `/stream/${movie.id}`;

  return { video, focus: () => root.focus({ preventScroll: true }) };
}
