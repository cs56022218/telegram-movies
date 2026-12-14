# เว็บดูหนังจากช่อง Telegram

เว็บสำหรับดูวิดีโอที่เก็บไว้ในช่อง Telegram ส่วนตัว เซิร์ฟเวอร์ดึงไฟล์จาก Telegram ทีละ 1 MB แล้วส่งต่อให้ตัวเล่นวิดีโอบนเว็บ จึงกรอเวลาได้ และไม่ต้องดาวน์โหลดทั้งไฟล์ก่อนดู

> ใช้กับวิดีโอที่คุณมีสิทธิ์เผยแพร่เท่านั้น เช่น ผลงานของตัวเอง วิดีโอครอบครัว หนังที่ได้รับอนุญาต หรือหนังที่เป็นสาธารณสมบัติ (public domain)

## ขั้นตอนตั้งค่า

1. **สร้าง API key ของ Telegram** ที่ <https://my.telegram.org> → *API development tools* แล้วจด `api_id` กับ `api_hash` ไว้
2. **สร้างช่อง (Channel) แบบส่วนตัว** แล้วอัปโหลดวิดีโอเข้าไป
   - บรรทัดแรกของ caption จะใช้เป็นชื่อเรื่อง ส่วนบรรทัดถัดไปใช้เป็นเรื่องย่อ
   - ใช้ไฟล์ **MP4 (H.264 + AAC)** เพื่อให้เล่นได้ทุกเบราว์เซอร์ ถ้าเป็น MKV หรือ HEVC ให้แปลงไฟล์ก่อน
     ```bash
     ffmpeg -i input.mkv -c:v libx264 -c:a aac -movflags +faststart output.mp4
     ```
   - ไฟล์ใหญ่ได้สูงสุด 2 GB (บัญชี Premium ได้ 4 GB)
3. **ตั้งค่าไฟล์ .env**
   ```bash
   cp .env.example .env
   ```
   ใส่ `TG_API_ID`, `TG_API_HASH`, `TG_CHANNEL` (ใส่ `@username` หรือเลข id ของช่อง เช่น `-100123...`)
4. **ล็อกอิน Telegram** (ทำครั้งเดียว) โดยพิมพ์เบอร์โทรและรหัสที่ได้รับเอง แล้วคัดลอกค่า `TG_SESSION=...` ไปใส่ใน `.env`
   ```bash
   npm run login
   ```
5. **เปิดเว็บ**
   ```bash
   npm start
   ```
   แล้วเข้า <http://localhost:3000>

ถ้าต้องการล็อกเว็บด้วยรหัสผ่าน ให้ตั้ง `SITE_PASSWORD` ใน `.env` ส่วนชื่อผู้ใช้กำหนดได้ที่ `SITE_USER`

## เอาขึ้นเซิร์ฟเวอร์ให้คนอื่นดู

### แบบที่ 1: Render (ฟรี ตั้งค่าในหน้าเว็บ)

1. เอาโค้ดขึ้น GitHub แบบ **private** (`.env` ไม่ถูกส่งขึ้นไป เพราะอยู่ใน `.gitignore`)
2. ที่ <https://dashboard.render.com> กด **New → Blueprint** แล้วเลือก repo นี้ (Render อ่าน `render.yaml` เอง)
3. กรอกค่าที่ Render ถาม: `TG_API_ID`, `TG_API_HASH`, `TG_SESSION`, `TG_CHANNEL` (คัดลอกจาก `.env`) และ `SITE_PASSWORD` (ตั้งใหม่)
4. กด **Apply** รอ build ราว 2–3 นาที จะได้ลิงก์ `https://telegram-movies-xxxx.onrender.com`

ข้อจำกัดแพลนฟรี: ไม่มีคนเข้า 15 นาทีเครื่องจะหลับ คนแรกที่เข้ามาต้องรอราว 30–60 วินาที,
bandwidth ราว 100 GB/เดือน, รายการหนังจะซิงก์ใหม่ทุกครั้งที่เครื่องตื่น (ไม่มีอะไรหาย เพราะไฟล์อยู่ใน Telegram)

### แบบที่ 2: Oracle Cloud Always Free (ฟรี เปิดตลอด bandwidth เยอะ)

ดูคู่มือ [deploy/README.md](deploy/README.md) (Oracle Cloud Always Free, ฟรีถาวร, HTTPS อัตโนมัติ):

```bash
SSH_KEY=~/.ssh/oracle_movies ./deploy/deploy.sh ubuntu@<IP>
```

## วิธีทำงาน

```
เบราว์เซอร์ ──Range──▶ /stream/:id ──upload.getFile (ทีละ 1 MB)──▶ Telegram
```

| ไฟล์ | หน้าที่ |
|---|---|
| `src/telegram.js` | ต่อ Telegram ผ่าน MTProto (GramJS), ดึงรายการวิดีโอ, สตรีมไฟล์, โหลดภาพปก |
| `src/range.js` | แปลง HTTP Range และตัดช่วงไบต์ให้ตรงตามกฎของ Telegram |
| `src/server.js` | Express: API, สตรีม, ภาพปก, รหัสผ่าน, ซิงก์อัตโนมัติ |
| `src/catalog.js` | เก็บรายการหนังใน `data/catalog.json` และแคชภาพปกใน `data/posters/` |
| `public/` | หน้ารวมหนัง (`index.html`) และหน้าเล่น (`watch.html`) |

รายการหนังจะซิงก์ใหม่ทุก `SYNC_INTERVAL_MINUTES` นาที หรือกดปุ่ม "ซิงก์" บนเว็บก็ได้

## ข้อจำกัดที่ควรรู้

- ข้อมูลวิดีโอทุกไบต์วิ่งผ่านเซิร์ฟเวอร์นี้ ค่าเน็ตขาออกของเซิร์ฟเวอร์จึงเพิ่มตามจำนวนคนดู
- ถ้าเรียก Telegram ถี่เกินไปจะโดนหน่วงเวลา (FLOOD_WAIT) ซึ่งโค้ดรอให้อัตโนมัติ แต่ถ้าคนดูพร้อมกันเยอะ ภาพจะกระตุก
- Telegram ไม่ได้ออกแบบมาเป็น CDN บัญชีที่ใช้งานหนักอาจโดนจำกัด จึงควรใช้บัญชีแยกต่างหาก
- `TG_SESSION` มีสิทธิ์เต็มในบัญชี Telegram ห้ามแชร์ และห้าม commit ไฟล์ `.env` (ใส่ไว้ใน `.gitignore` แล้ว)

## ทดสอบ

```bash
npm test
```
