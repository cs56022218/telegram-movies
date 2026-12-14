// ล็อกอิน Telegram ครั้งแรก แล้วพิมพ์ TG_SESSION ให้นำไปใส่ใน .env
// ใช้: npm run login
import 'dotenv/config';
import input from 'input';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';

const apiId = Number(process.env.TG_API_ID);
const apiHash = process.env.TG_API_HASH;
if (!apiId || !apiHash) {
  console.error('ใส่ TG_API_ID และ TG_API_HASH ใน .env ก่อน (สร้างได้ที่ https://my.telegram.org)');
  process.exit(1);
}

const client = new TelegramClient(new StringSession(''), apiId, apiHash, { connectionRetries: 5 });
client.setLogLevel('error');

await client.start({
  phoneNumber: () => input.text('เบอร์โทร (รูปแบบ +66...): '),
  phoneCode: () => input.text('รหัสที่ได้รับใน Telegram: '),
  password: () => input.password('รหัสผ่าน 2 ชั้น (ถ้าไม่มีกด Enter): '),
  onError: (err) => console.error(err.message),
});

console.log('\nล็อกอินสำเร็จ คัดลอกบรรทัดนี้ไปใส่ใน .env:\n');
console.log(`TG_SESSION=${client.session.save()}\n`);
console.log('⚠️  ค่านี้เข้าบัญชี Telegram ของคุณได้ อย่าแชร์หรือ commit ขึ้น git');
await client.disconnect();
process.exit(0);
