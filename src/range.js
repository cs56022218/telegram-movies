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
 */
export async function* readRange(fetchChunk, start, end, chunkSize = CHUNK_SIZE) {
  let offset = Math.floor(start / chunkSize) * chunkSize;
  while (offset <= end) {
    const chunk = await fetchChunk(offset, chunkSize);
    if (!chunk || chunk.length === 0) return;

    const from = Math.max(start - offset, 0);
    const to = Math.min(end - offset + 1, chunk.length);
    if (from < to) yield chunk.subarray(from, to);

    if (chunk.length < chunkSize) return; // ถึงท้ายไฟล์แล้ว
    offset += chunkSize;
  }
}
