// ตรรกะการตัดช่วงไบต์ (HTTP Range) แยกออกมาให้ทดสอบได้โดยไม่ต้องต่อ Telegram

// Telegram upload.getFile บังคับว่า limit ต้องหาร 1 MiB ลงตัว และ offset ต้องหาร limit ลงตัว
// จึงขอทีละ 1 MiB จากจุดที่ปัดลง แล้วค่อยตัดหัว/ท้ายให้ตรงช่วงที่ผู้ชมขอ
export const CHUNK_SIZE = 1024 * 1024;

/**
 * แปลง header `Range: bytes=start-end` เป็น { start, end } (end รวมตัวเอง)
 * คืน null ถ้าไม่มี header, คืน 'invalid' ถ้าช่วงใช้ไม่ได้ (ตอบ 416)
 */
export function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === '' && match[2] === '')) return 'invalid';

  let start;
  let end;
  if (match[1] === '') {
    // bytes=-500 → 500 ไบต์สุดท้าย
    const suffix = Number(match[2]);
    if (suffix === 0) return 'invalid';
    start = Math.max(size - suffix, 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return 'invalid';
  return { start, end };
}

/**
 * ดึงไบต์ start..end (รวม end) โดยเรียก fetchChunk(offset, limit) ทีละก้อนขนาด CHUNK_SIZE
 * fetchChunk ต้องคืน Buffer ของไฟล์ตั้งแต่ offset (อาจสั้นกว่า limit ตอนท้ายไฟล์)
 * prefetch = จำนวนก้อนถัดไปที่ขอไว้ล่วงหน้าพร้อมกัน เพื่อไม่ให้ต้องรอ Telegram ทีละก้อน
 */
export async function* readRange(fetchChunk, start, end, chunkSize = CHUNK_SIZE, { prefetch = 0 } = {}) {
  const first = Math.floor(start / chunkSize) * chunkSize;
  const last = Math.floor(end / chunkSize) * chunkSize;
  const pending = new Map();
  let next = first;
  const schedule = (upTo) => {
    while (next <= Math.min(upTo, last)) {
      const at = next;
      const job = Promise.resolve().then(() => fetchChunk(at, chunkSize));
      job.catch(() => {}); // ถ้าผู้ชมเลิกดูก่อน ก้อนที่ขอค้างไว้ไม่ต้องรายงาน error
      pending.set(at, job);
      next += chunkSize;
    }
  };

  for (let offset = first; offset <= last; offset += chunkSize) {
    schedule(offset + prefetch * chunkSize);
    const chunk = await pending.get(offset);
    pending.delete(offset);
    if (!chunk || chunk.length === 0) return;

    const from = Math.max(start - offset, 0);
    const to = Math.min(end - offset + 1, chunk.length);
    if (from < to) yield chunk.subarray(from, to);

    if (chunk.length < chunkSize) return; // ถึงท้ายไฟล์แล้ว
  }
}

/**
 * แคชก้อนไฟล์ล่าสุดในหน่วยความจำ (LRU) และรวมคำขอก้อนเดียวกันที่ซ้อนกัน
 * เบราว์เซอร์มักยกเลิกแล้วขอช่วงใหม่บ่อย ๆ ระหว่างดู ก้อนที่เพิ่งดึงมาจึงไม่ต้องไปขอ Telegram ซ้ำ
 */
export function createChunkCache(maxBytes) {
  const cache = new Map();
  const inflight = new Map();
  let bytes = 0;

  return function cached(key, load) {
    if (cache.has(key)) {
      const value = cache.get(key);
      cache.delete(key); // ย้ายไปท้ายสุด = ใช้ล่าสุด
      cache.set(key, value);
      return Promise.resolve(value);
    }
    if (inflight.has(key)) return inflight.get(key);

    const job = Promise.resolve().then(load).then(
      (value) => {
        inflight.delete(key);
        if (value && value.length <= maxBytes) {
          cache.set(key, value);
          bytes += value.length;
          while (bytes > maxBytes) {
            const [oldKey, oldValue] = cache.entries().next().value;
            cache.delete(oldKey);
            bytes -= oldValue.length;
          }
        }
        return value;
      },
      (err) => {
        inflight.delete(key);
        throw err;
      },
    );
    inflight.set(key, job);
    return job;
  };
}
