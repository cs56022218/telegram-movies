import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { config } from './config.js';
import { parseRange } from './range.js';
import { findMovie, getCatalog, loadCatalog, posterPath, saveCatalog, savePoster } from './catalog.js';
import * as telegram from './telegram.js';

const app = express();
const status = { telegram: 'connecting', error: null, syncing: false };

// ให้ Render/ระบบตรวจสุขภาพเช็กได้โดยไม่ต้องใช้รหัสผ่าน (ไม่เปิดเผยข้อมูลอะไร)
app.get('/healthz', (req, res) => res.type('text').send('ok'));

// ── ล็อกเว็บด้วยรหัสผ่าน (HTTP Basic Auth) ─────────────────────────

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

if (config.sitePassword) {
  app.use((req, res, next) => {
    const [scheme, encoded] = (req.headers.authorization || '').split(' ');
    if (scheme === 'Basic' && encoded) {
      const [user, ...rest] = Buffer.from(encoded, 'base64').toString().split(':');
      if (safeEqual(user, config.siteUser) && safeEqual(rest.join(':'), config.sitePassword)) return next();
    }
    res.set('WWW-Authenticate', `Basic realm="${config.siteName}", charset="UTF-8"`);
    res.status(401).send('ต้องใส่รหัสผ่านก่อนเข้าดู');
  });
}

// ── API ──────────────────────────────────────────────────────────

app.get('/api/movies', (req, res) => {
  const { movies, syncedAt } = getCatalog();
  res.json({ siteName: config.siteName, status, syncedAt, movies });
});

app.get('/api/movies/:id', (req, res) => {
  const movie = findMovie(Number(req.params.id));
  if (!movie) return res.status(404).json({ error: 'ไม่พบหนังเรื่องนี้' });
  res.json(movie);
});

app.post('/api/sync', async (req, res) => {
  try {
    const { movies } = await sync();
    res.json({ ok: true, count: movies.length });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ── ภาพปก ──────────────────────────────────────────────────────

const posterJobs = new Map();

app.get('/poster/:id', async (req, res) => {
  const id = Number(req.params.id);
  const movie = findMovie(id);
  if (!movie?.hasPoster) return res.status(404).end();

  const file = posterPath(id);
  if (!fs.existsSync(file)) {
    if (status.telegram !== 'ready') return res.status(503).end();
    try {
      if (!posterJobs.has(id)) {
        posterJobs.set(id, telegram.downloadPoster(id).then((buf) => buf && savePoster(id, buf)));
      }
      await posterJobs.get(id);
    } catch (err) {
      console.warn(`โหลดภาพปก #${id} ไม่สำเร็จ:`, err.message);
    } finally {
      posterJobs.delete(id);
    }
    if (!fs.existsSync(file)) return res.status(404).end();
  }
  res.set('Cache-Control', 'public, max-age=86400');
  res.sendFile(path.resolve(file));
});

// ── สตรีมวิดีโอ (รองรับการกรอเวลาผ่าน HTTP Range) ─────────────────

// รอให้ผู้ชมรับข้อมูลทัน (หรือปิดการเชื่อมต่อ) แล้วถอด listener ออกทุกครั้ง ไม่ให้สะสม
function waitForDrain(res) {
  return new Promise((resolve) => {
    const done = () => {
      res.off('drain', done);
      res.off('close', done);
      resolve();
    };
    res.on('drain', done);
    res.on('close', done);
  });
}

app.get('/stream/:id', async (req, res) => {
  const id = Number(req.params.id);
  const movie = findMovie(id);
  if (!movie) return res.status(404).end();
  if (status.telegram !== 'ready') return res.status(503).send('ยังเชื่อมต่อ Telegram ไม่ได้');

  const size = movie.size;
  const range = parseRange(req.headers.range, size);
  if (range === 'invalid') {
    res.set('Content-Range', `bytes */${size}`);
    return res.status(416).end();
  }
  const { start, end } = range || { start: 0, end: size - 1 };

  res.status(range ? 206 : 200);
  res.set({
    'Content-Type': movie.mimeType,
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600',
  });
  if (range) res.set('Content-Range', `bytes ${start}-${end}/${size}`);
  if (req.method === 'HEAD') return res.end();

  let closed = false;
  res.on('close', () => {
    closed = true;
  });

  try {
    for await (const piece of telegram.streamVideo(id, start, end)) {
      if (closed) break; // ผู้ชมกรอหรือปิดหน้าไปแล้ว หยุดดึงจาก Telegram
      if (!res.write(piece)) await waitForDrain(res);
    }
    res.end();
  } catch (err) {
    if (!closed) console.error(`สตรีม #${id} ล้มเหลว:`, err.message);
    res.destroy();
  }
});

app.use(express.static(path.resolve('public')));
// ฟอนต์ไทย (Kanit, IBM Plex Sans Thai) เสิร์ฟจากเครื่องเราเอง ไม่ต้องพึ่ง Google Fonts
app.use('/fonts', express.static(path.resolve('node_modules/@fontsource'), { maxAge: '30d', immutable: true }));
app.get('/watch/:id', (req, res) => res.sendFile(path.resolve('public/watch.html')));

// ── ซิงก์รายการหนังจากช่อง Telegram ───────────────────────────────

async function sync() {
  if (status.telegram !== 'ready') throw new Error(status.error || 'ยังไม่ได้เชื่อมต่อ Telegram');
  if (status.syncing) return getCatalog();
  status.syncing = true;
  try {
    const movies = await telegram.listVideos();
    const result = await saveCatalog(movies);
    console.log(`ซิงก์เสร็จ: พบวิดีโอ ${movies.length} เรื่อง`);
    return result;
  } finally {
    status.syncing = false;
  }
}

async function start() {
  await loadCatalog();
  const server = app.listen(config.port, config.host, () => {
    console.log(`เปิดเว็บที่ http://${config.host || 'localhost'}:${config.port}`);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') console.error(`port ${config.port} ถูกใช้อยู่แล้ว (เปิดเซิร์ฟเวอร์ซ้อนกันอยู่หรือเปล่า?)`);
    else console.error(err);
    process.exit(1);
  });

  try {
    await telegram.connect();
    status.telegram = 'ready';
    await sync();
  } catch (err) {
    status.telegram = 'error';
    status.error = err.message;
    console.error('เชื่อมต่อ Telegram ไม่สำเร็จ:', err.message);
    return;
  }

  if (config.syncIntervalMinutes > 0) {
    setInterval(() => sync().catch((err) => console.error('ซิงก์ล้มเหลว:', err.message)),
      config.syncIntervalMinutes * 60 * 1000);
  }
}

start();
