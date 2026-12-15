import bigInt from 'big-integer';
import { Api, TelegramClient, utils } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';
import { errors } from 'telegram';
import { config } from './config.js';
import { readRange, createChunkCache, CHUNK_SIZE } from './range.js';
import { parseCaption } from './caption.js';

let client;
let channelEntity;

export async function connect() {
  if (client) return client;
  client = new TelegramClient(new StringSession(config.session()), config.apiId(), config.apiHash(), {
    connectionRetries: 5,
  });
  client.setLogLevel('warn');
  await client.connect();
  if (!(await client.checkAuthorization())) {
    throw new Error('TG_SESSION ใช้ไม่ได้หรือหมดอายุ ให้รัน `npm run login` ใหม่');
  }
  return client;
}

async function getChannel() {
  if (channelEntity) return channelEntity;
  const raw = config.channel();
  const target = /^-?\d+$/.test(raw) ? bigInt(raw) : raw;
  try {
    channelEntity = await client.getEntity(target);
  } catch {
    // session ใหม่ยังไม่รู้จักช่องส่วนตัว → โหลดรายการแชตก่อนแล้วลองอีกครั้ง
    await client.getDialogs({});
    channelEntity = await client.getEntity(target);
  }
  return channelEntity;
}

// ── ข้อมูลวิดีโอจากข้อความ ──────────────────────────────────────────

function videoDocument(message) {
  const media = message?.media;
  if (!(media instanceof Api.MessageMediaDocument)) return null;
  const doc = media.document;
  if (!(doc instanceof Api.Document) || !doc.mimeType?.startsWith('video/')) return null;
  return doc;
}

function describe(message) {
  const doc = videoDocument(message);
  if (!doc) return null;
  const videoAttr = doc.attributes.find((a) => a instanceof Api.DocumentAttributeVideo);
  const nameAttr = doc.attributes.find((a) => a instanceof Api.DocumentAttributeFilename);
  const fileName = nameAttr?.fileName || '';
  const { title, description, tags } = parseCaption(
    message.message || '',
    fileName.replace(/\.[^.]+$/, '') || `วิดีโอ #${message.id}`,
  );

  return {
    id: message.id,
    title,
    description,
    tags,
    fileName,
    mimeType: doc.mimeType,
    size: Number(doc.size),
    duration: videoAttr ? Math.round(videoAttr.duration) : null,
    width: videoAttr?.w ?? null,
    height: videoAttr?.h ?? null,
    hasPoster: (doc.thumbs || []).some((t) => !(t instanceof Api.PhotoPathSize)),
    date: message.date,
  };
}

/** อ่านทุกข้อความในช่องแล้วคืนรายการวิดีโอ (ใหม่สุดก่อน) */
export async function listVideos() {
  await connect();
  const channel = await getChannel();
  const videos = [];
  for await (const message of client.iterMessages(channel, { filter: new Api.InputMessagesFilterVideo() })) {
    const info = describe(message);
    if (info) videos.push(info);
  }
  // ไฟล์ที่ส่งแบบ "ไฟล์" (ไม่ใช่วิดีโอ) จะไม่ติด filter ข้างบน → ไล่ document ด้วย
  const seen = new Set(videos.map((v) => v.id));
  for await (const message of client.iterMessages(channel, { filter: new Api.InputMessagesFilterDocument() })) {
    const info = describe(message);
    if (info && !seen.has(info.id)) videos.push(info);
  }
  return videos.sort((a, b) => b.date - a.date);
}

// ── แคชข้อความ (file_reference หมดอายุได้ จึงเก็บไว้แค่ชั่วคราว) ──────

const MESSAGE_TTL_MS = 30 * 60 * 1000;
const messageCache = new Map();

async function getMessage(id, { fresh = false } = {}) {
  const cached = messageCache.get(id);
  if (!fresh && cached && Date.now() - cached.at < MESSAGE_TTL_MS) return cached.message;
  await connect();
  const channel = await getChannel();
  const [message] = await client.getMessages(channel, { ids: [id] });
  if (!videoDocument(message)) {
    messageCache.delete(id);
    return null;
  }
  messageCache.set(id, { message, at: Date.now() });
  return message;
}

export async function getVideo(id) {
  const message = await getMessage(id);
  return message ? describe(message) : null;
}

/** สตรีมไบต์ start..end ของวิดีโอ id */
// ขอล่วงหน้า 3 ก้อน (รวมก้อนปัจจุบันเป็น 4 คำขอพร้อมกัน) และจำก้อนล่าสุดไว้ตามขนาดใน CHUNK_CACHE_MB
const STREAM_PREFETCH = 3;
const chunkCache = createChunkCache(config.chunkCacheMB * 1024 * 1024);

export async function* streamVideo(id, start, end) {
  let message = await getMessage(id);
  if (!message) throw new Error('not found');

  let { dcId, location } = utils.getFileInfo(message.media);

  const fetchChunk = async (offset, limit, retried = false) => {
    // GramJS ตัดการเชื่อมต่อ DC อื่นทิ้งถ้าไม่ได้ใช้ 30 วินาที (เช่น ผู้ชมกดหยุด)
    // จึงยืมใหม่ทุกก้อน ซึ่งจะต่อใหม่ให้เองถ้าหลุดไปแล้ว
    const sender = await client.getSender(dcId);
    try {
      const result = await client.invokeWithSender(
        new Api.upload.GetFile({ location, offset: bigInt(offset), limit, precise: false }),
        sender,
      );
      return result.bytes;
    } catch (err) {
      if (err instanceof errors.FileMigrateError) {
        dcId = err.newDc;
        return fetchChunk(offset, limit, retried);
      }
      if (!retried && /FILE_REFERENCE_(EXPIRED|INVALID)/.test(err.errorMessage || '')) {
        message = await getMessage(id, { fresh: true });
        ({ location } = utils.getFileInfo(message.media));
        return fetchChunk(offset, limit, true);
      }
      if (err instanceof errors.FloodWaitError) {
        await new Promise((r) => setTimeout(r, err.seconds * 1000));
        return fetchChunk(offset, limit, retried);
      }
      throw err;
    }
  };

  yield* readRange(
    (offset, limit) => chunkCache(`${id}:${offset}`, () => fetchChunk(offset, limit)),
    start, end, CHUNK_SIZE, { prefetch: STREAM_PREFETCH },
  );
}

/** ดาวน์โหลดภาพปกจาก thumbnail ของวิดีโอ (ขนาดใหญ่สุดที่มี) */
export async function downloadPoster(id) {
  const message = await getMessage(id);
  const doc = videoDocument(message);
  if (!doc) return null;
  const usable = (doc.thumbs || []).filter((t) => !(t instanceof Api.PhotoPathSize));
  if (usable.length === 0) return null;
  return client.downloadMedia(message, { thumb: usable.length - 1 });
}
