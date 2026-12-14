// เก็บรายการหนังไว้ในไฟล์ JSON (ไม่ต้องตั้งฐานข้อมูล) แคชภาพปกไว้ในดิสก์
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_DIR = path.resolve('data');
const CATALOG_FILE = path.join(DATA_DIR, 'catalog.json');
const POSTER_DIR = path.join(DATA_DIR, 'posters');

let state = { syncedAt: null, movies: [] };

export async function loadCatalog() {
  try {
    state = JSON.parse(await fs.readFile(CATALOG_FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  return state;
}

export async function saveCatalog(movies) {
  state = { syncedAt: new Date().toISOString(), movies };
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(CATALOG_FILE, JSON.stringify(state, null, 2));
  return state;
}

export function getCatalog() {
  return state;
}

export function findMovie(id) {
  return state.movies.find((m) => m.id === id) || null;
}

export function posterPath(id) {
  return path.join(POSTER_DIR, `${id}.jpg`);
}

export async function savePoster(id, buffer) {
  await fs.mkdir(POSTER_DIR, { recursive: true });
  await fs.writeFile(posterPath(id), buffer);
}
