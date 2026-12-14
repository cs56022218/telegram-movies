import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCaption } from '../src/caption.js';

test('parseCaption: ชื่อ เรื่องย่อ และแฮชแท็กบรรทัดท้าย', () => {
  assert.deepEqual(
    parseCaption('Spirited Away (2001)\nเด็กหญิงหลงเข้าโลกวิญญาณ\n#อนิเมะ #ครอบครัว'),
    { title: 'Spirited Away (2001)', description: 'เด็กหญิงหลงเข้าโลกวิญญาณ', tags: ['อนิเมะ', 'ครอบครัว'] },
  );
});

test('parseCaption: แฮชแท็กปนอยู่ในชื่อ, ซ้ำ, และมีขีดล่าง', () => {
  assert.deepEqual(
    parseCaption('ทริปเชียงใหม่ #ครอบครัว\nไปกันทั้งบ้าน #ครอบครัว #road_trip'),
    { title: 'ทริปเชียงใหม่', description: 'ไปกันทั้งบ้าน', tags: ['ครอบครัว', 'road trip'] },
  );
});

test('parseCaption: ไม่มี caption ใช้ชื่อสำรอง', () => {
  assert.deepEqual(parseCaption('', 'movie'), { title: 'movie', description: '', tags: [] });
  assert.deepEqual(parseCaption('#สารคดี', 'clip'), { title: 'clip', description: '', tags: ['สารคดี'] });
});

test('parseCaption: ไม่นับ # ที่ติดคำอื่น เช่น C#', () => {
  assert.deepEqual(parseCaption('เรียน C# เบื้องต้น'), { title: 'เรียน C# เบื้องต้น', description: '', tags: [] });
});
