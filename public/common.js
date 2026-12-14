// ── จัดรูปแบบข้อมูล ──────────────────────────────────────────────

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  seconds = Math.floor(seconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function formatLength(seconds) {
  if (!seconds) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h) return m ? `${h} ชม. ${m} นาที` : `${h} ชม.`;
  return m ? `${m} นาที` : `${seconds} วินาที`;
}

export function formatSize(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
}

export function formatDate(unix) {
  return new Date(unix * 1000).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function qualityLabel(movie) {
  const p = Math.min(movie.width || 0, movie.height || 0);
  if (!p) return '';
  if (p >= 2160) return '4K';
  if (p >= 1080) return 'Full HD';
  if (p >= 720) return 'HD';
  return 'SD';
}

// ── จำตำแหน่งที่ดูค้างไว้ (เก็บในเบราว์เซอร์) ─────────────────────

export const resume = {
  get(id) {
    return Number(localStorage.getItem(`resume:${id}`)) || 0;
  },
  set(id, seconds) {
    localStorage.setItem(`resume:${id}`, String(Math.floor(seconds)));
  },
  clear(id) {
    localStorage.removeItem(`resume:${id}`);
  },
  /** ความคืบหน้า 0–1 หรือ 0 ถ้ายังไม่ได้ดู/ดูจบแล้ว */
  progress(movie) {
    const t = resume.get(movie.id);
    return movie.duration && t > 5 ? Math.min(t / movie.duration, 1) : 0;
  },
};

// ── สร้าง DOM ───────────────────────────────────────────────────

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'html') node.innerHTML = value; // ใช้กับไอคอน SVG ของเราเองเท่านั้น
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false || child === '') continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const svg = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
export const icons = {
  play: svg('<path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" fill="currentColor"/>'),
  pause: svg('<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>'),
  back10: svg('<path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" fill="currentColor"/><text x="12" y="16.5" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui">10</text>'),
  fwd10: svg('<path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z" fill="currentColor"/><text x="12" y="16.5" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui">10</text>'),
  volume: svg('<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>'),
  muted: svg('<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  fullscreen: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  exitFullscreen: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  pip: svg('<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor"/>'),
  replay: svg('<path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" fill="currentColor"/>'),
  next: svg('<path d="M6 5.5v13a1 1 0 0 0 1.55.83L17 13v5h2V6h-2v5L7.55 4.67A1 1 0 0 0 6 5.5z" fill="currentColor"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  sync: svg('<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  back: svg('<path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
};

/** การ์ดหนังหนึ่งเรื่อง (ภาพแนวนอน 16:9) */
export function movieCard(movie, { showProgress = true } = {}) {
  const thumb = el('div', { class: 'thumb' },
    el('div', { class: 'thumb-fallback' }, el('span', {}, movie.title)));
  if (movie.hasPoster) {
    const img = el('img', { src: `/poster/${movie.id}`, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.remove());
    thumb.append(img);
  }
  thumb.append(el('span', { class: 'thumb-play', html: icons.play }));
  if (movie.duration) thumb.append(el('span', { class: 'badge' }, formatDuration(movie.duration)));

  const progress = showProgress ? resume.progress(movie) : 0;
  if (progress) {
    thumb.append(el('div', { class: 'progress-line' }, el('span', { style: `width:${(progress * 100).toFixed(1)}%` })));
  }

  const quality = qualityLabel(movie);
  return el('a', { class: 'card', href: `/watch/${movie.id}`, title: movie.title },
    thumb,
    el('div', { class: 'card-body' },
      el('h3', {}, movie.title),
      el('p', {}, [formatDate(movie.date), quality].filter(Boolean).join(' · '))));
}

export async function fetchMovies() {
  const res = await fetch('/api/movies');
  if (!res.ok) throw new Error(`โหลดรายการหนังไม่สำเร็จ (${res.status})`);
  return res.json();
}
