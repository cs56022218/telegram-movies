// แปลง caption ของข้อความใน Telegram เป็น ชื่อเรื่อง / เรื่องย่อ / หมวดหมู่
//
//   บรรทัดแรก        → ชื่อเรื่อง
//   บรรทัดถัดไป      → เรื่องย่อ
//   #แฮชแท็ก ที่ไหนก็ได้ → หมวดหมู่ (ถูกตัดออกจากชื่อและเรื่องย่อ)
//
// ตัวอย่าง:  "Spirited Away (2001)\nเด็กหญิงหลงเข้าโลกวิญญาณ\n#อนิเมะ #ครอบครัว"

const HASHTAG = /(^|\s)#([\p{L}\p{M}\p{N}_]+)/gu;

export function parseCaption(text = '', fallbackTitle = '') {
  const tags = [];
  const seen = new Set();
  for (const match of text.matchAll(HASHTAG)) {
    const tag = match[2].replace(/_/g, ' ');
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
  }

  const lines = text
    .replace(HASHTAG, '$1')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim());
  const firstIndex = lines.findIndex(Boolean);
  const title = firstIndex >= 0 ? lines[firstIndex] : fallbackTitle;
  const description = firstIndex >= 0
    ? lines.slice(firstIndex + 1).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    : '';

  return { title, description, tags };
}
