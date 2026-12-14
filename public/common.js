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
  if (p >= 1080) return 'FHD';
  if (p >= 720) return 'HD';
  return 'SD';
}

const NEW_DAYS = 7;
export const isNew = (movie) => Date.now() / 1000 - movie.date < NEW_DAYS * 86400;

/** นับหมวดหมู่ทั้งหมด เรียงจากที่มีหนังมากสุด */
export function countTags(movies) {
  const counts = new Map();
  for (const m of movies) for (const t of m.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'th'));
}

// ── จำตำแหน่งที่ดูค้างไว้ (เก็บในเบราว์เซอร์) ─────────────────────

export const resume = {
  get(id) {
    return Number(localStorage.getItem(`resume:${id}`)) || 0;
  },
  set(id, seconds) {
    localStorage.setItem(`resume:${id}`, String(Math.floor(seconds)));
    localStorage.setItem(`seen:${id}`, String(Date.now()));
  },
  clear(id) {
    localStorage.removeItem(`resume:${id}`);
  },
  lastSeen(id) {
    return Number(localStorage.getItem(`seen:${id}`)) || 0;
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

/** ใส่ลูกใหม่แทนของเดิม โดยข้าม false/null (replaceChildren ปกติจะแปลง false เป็นข้อความ) */
export function setChildren(node, ...children) {
  node.replaceChildren(...children.flat().filter((c) => c != null && c !== false && c !== ''));
}

const svg = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const stroke = (d, w = 2) => svg(`<path d="${d}" stroke="currentColor" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
export const icons = {
  play: svg('<path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" fill="currentColor"/>'),
  pause: svg('<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>'),
  back10: svg('<path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" fill="currentColor"/><text x="12" y="16.5" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui">10</text>'),
  fwd10: svg('<path d="M12 5V2l5 4-5 4V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z" fill="currentColor"/><text x="12" y="16.5" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" font-family="system-ui">10</text>'),
  volume: svg('<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>'),
  muted: svg('<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  fullscreen: stroke('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'),
  exitFullscreen: stroke('M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'),
  pip: svg('<rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor"/>'),
  replay: svg('<path d="M12 5V2L7 6l5 4V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z" fill="currentColor"/>'),
  next: svg('<path d="M6 5.5v13a1 1 0 0 0 1.55.83L17 13v5h2V6h-2v5L7.55 4.67A1 1 0 0 0 6 5.5z" fill="currentColor"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  sync: stroke('M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4'),
  back: stroke('M15 5l-7 7 7 7', 2.2),
  left: stroke('M15 5l-7 7 7 7', 2.2),
  right: stroke('M9 5l7 7-7 7', 2.2),
  keyboard: svg('<rect x="2.5" y="6" width="19" height="12" rx="2.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7 14h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  link: stroke('M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'),
  check: stroke('M5 12.5l4.5 4.5L19 7.5', 2.4),
  film: svg('<rect x="3" y="4" width="18" height="16" rx="2.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" stroke="currentColor" stroke-width="2"/>'),
};

/** การ์ดหนังหนึ่งเรื่อง (ภาพแนวนอน 16:9) */
export function movieCard(movie) {
  const thumb = el('div', { class: 'thumb' },
    el('div', { class: 'thumb-fallback' }, el('span', {}, movie.title)));
  if (movie.hasPoster) {
    const img = el('img', { src: `/poster/${movie.id}`, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.remove());
    thumb.append(img);
  }
  thumb.append(el('span', { class: 'thumb-play', html: icons.play }));
  if (isNew(movie) && !resume.progress(movie)) thumb.append(el('span', { class: 'badge badge-new' }, 'ใหม่'));
  if (movie.duration) thumb.append(el('span', { class: 'badge' }, formatDuration(movie.duration)));

  const progress = resume.progress(movie);
  if (progress) {
    thumb.append(el('div', { class: 'progress-line' }, el('span', { style: `width:${(progress * 100).toFixed(1)}%` })));
  }

  const info = progress
    ? `เหลืออีก ${formatLength(Math.max(movie.duration - resume.get(movie.id), 0)) || 'ไม่กี่วินาที'}`
    : [movie.tags?.[0], formatDate(movie.date), qualityLabel(movie)].filter(Boolean).join(' · ');

  return el('a', { class: 'card', href: `/watch/${movie.id}`, title: movie.title },
    thumb,
    el('div', { class: 'card-body' }, el('h3', {}, movie.title), el('p', {}, info)));
}

/** การ์ดแนวนอนเล็กสำหรับรายการ "ถัดไป" */
export function miniCard(movie) {
  const card = movieCard(movie);
  card.className = 'card mini';
  return card;
}

/** แถวเลื่อนแนวนอนพร้อมปุ่มซ้าย/ขวา */
export function rowSection(title, movies, { sub } = {}) {
  const row = el('div', { class: 'row' }, movies.map(movieCard));
  const prev = el('button', { class: 'icon-btn', 'aria-label': 'เลื่อนซ้าย', html: icons.left });
  const next = el('button', { class: 'icon-btn', 'aria-label': 'เลื่อนขวา', html: icons.right });
  const step = () => row.clientWidth * 0.85;
  prev.addEventListener('click', () => row.scrollBy({ left: -step(), behavior: 'smooth' }));
  next.addEventListener('click', () => row.scrollBy({ left: step(), behavior: 'smooth' }));
  const update = () => {
    prev.disabled = row.scrollLeft < 4;
    next.disabled = row.scrollLeft + row.clientWidth >= row.scrollWidth - 4;
  };
  row.addEventListener('scroll', update, { passive: true });
  requestAnimationFrame(update);
  addEventListener('resize', update);

  return el('section', { class: 'section' },
    el('div', { class: 'section-head' },
      el('h2', {}, title),
      sub && el('span', { class: 'sub' }, sub),
      el('span', { class: 'spacer' }),
      el('div', { class: 'row-nav' }, prev, next)),
    row);
}

/**
 * หาสีเด่นของภาพ (ใช้ทำแสงเรืองรอบ ๆ) คืนค่า "r g b" สำหรับ CSS rgb(var(--glow) / a)
 * ภาพมาจากเซิร์ฟเวอร์เดียวกัน จึงอ่านพิกเซลได้
 */
export function glowColor(img) {
  try {
    const size = 24;
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    let r = 0, g = 0, b = 0, weight = 0;
    for (let i = 0; i < data.length; i += 4) {
      const max = Math.max(data[i], data[i + 1], data[i + 2]);
      const min = Math.min(data[i], data[i + 1], data[i + 2]);
      const w = (max - min) / 255 + 0.05; // ให้น้ำหนักกับสีที่สดมากกว่าสีเทา
      r += data[i] * w; g += data[i + 1] * w; b += data[i + 2] * w; weight += w;
    }
    [r, g, b] = [r / weight, g / weight, b / weight];
    // ดันความสว่างขึ้นให้เรืองชัดบนพื้นมืด
    const boost = 200 / Math.max(r, g, b, 1);
    return [r, g, b].map((v) => Math.round(Math.min(255, v * Math.max(boost, 1)))).join(' ');
  } catch {
    return null;
  }
}

export function applyGlow(img, target = document.documentElement) {
  const run = () => {
    const color = glowColor(img);
    if (color) target.style.setProperty('--glow', color);
  };
  if (img.complete && img.naturalWidth) run();
  else img.addEventListener('load', run, { once: true });
}

export async function fetchMovies() {
  const res = await fetch('/api/movies');
  if (!res.ok) throw new Error(`โหลดรายการหนังไม่สำเร็จ (${res.status})`);
  return res.json();
}

export function brandMark() {
  return el('span', { class: 'brand-mark', html: icons.play });
}
