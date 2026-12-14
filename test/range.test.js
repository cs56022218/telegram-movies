import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { parseRange, readRange } from '../src/range.js';

test('parseRange: รูปแบบต่าง ๆ', () => {
  assert.equal(parseRange(undefined, 1000), null);
  assert.deepEqual(parseRange('bytes=0-', 1000), { start: 0, end: 999 });
  assert.deepEqual(parseRange('bytes=100-199', 1000), { start: 100, end: 199 });
  assert.deepEqual(parseRange('bytes=900-5000', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-5000', 1000), { start: 0, end: 999 });
  assert.equal(parseRange('bytes=1000-', 1000), 'invalid');
  assert.equal(parseRange('bytes=500-100', 1000), 'invalid');
  assert.equal(parseRange('bytes=-0', 1000), 'invalid');
  assert.equal(parseRange('bytes=0-1,5-9', 1000), 'invalid');
  assert.equal(parseRange('items=0-1', 1000), 'invalid');
});

// จำลอง Telegram: ตรวจกฎ offset/limit เหมือนของจริง แล้วคืนข้อมูลจากไฟล์ปลอม
function fakeTelegram(file, chunkSize) {
  const calls = [];
  const fetchChunk = async (offset, limit) => {
    assert.equal(limit, chunkSize, 'limit ต้องคงที่');
    assert.equal(offset % limit, 0, 'offset ต้องหาร limit ลงตัว');
    calls.push(offset);
    return file.subarray(offset, offset + limit);
  };
  return { fetchChunk, calls };
}

async function collect(gen) {
  const parts = [];
  for await (const p of gen) parts.push(p);
  return Buffer.concat(parts);
}

test('readRange: ได้ไบต์ตรงตามช่วงที่ขอทุกกรณี', async () => {
  const chunk = 4096;
  const file = crypto.randomBytes(chunk * 5 + 123);
  const last = file.length - 1;
  const cases = [
    [0, last],
    [0, 0],
    [last, last],
    [chunk - 1, chunk],
    [chunk, chunk * 2 - 1],
    [100, chunk * 3 + 7],
    [chunk * 5, last],
    [chunk * 2 + 9, last],
  ];
  for (const [start, end] of cases) {
    const { fetchChunk } = fakeTelegram(file, chunk);
    const got = await collect(readRange(fetchChunk, start, end, chunk));
    assert.deepEqual(got, file.subarray(start, end + 1), `ช่วง ${start}-${end}`);
  }
});

test('readRange: ไม่ดึงก้อนเกินจำเป็น', async () => {
  const chunk = 4096;
  const file = crypto.randomBytes(chunk * 10);
  const { fetchChunk, calls } = fakeTelegram(file, chunk);
  await collect(readRange(fetchChunk, chunk * 3 + 10, chunk * 4 + 10, chunk));
  assert.deepEqual(calls, [chunk * 3, chunk * 4]);
});

test('readRange: หยุดเมื่อผู้เรียกเลิกอ่านกลางทาง', async () => {
  const chunk = 4096;
  const file = crypto.randomBytes(chunk * 10);
  const { fetchChunk, calls } = fakeTelegram(file, chunk);
  for await (const _ of readRange(fetchChunk, 0, file.length - 1, chunk)) break;
  assert.equal(calls.length, 1);
});
