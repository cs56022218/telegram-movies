import 'dotenv/config';

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`ยังไม่ได้ตั้งค่า ${name} ในไฟล์ .env (ดู .env.example)`);
  }
  return value;
}

export const config = {
  apiId: () => Number(required('TG_API_ID')),
  apiHash: () => required('TG_API_HASH'),
  session: () => required('TG_SESSION'),
  channel: () => required('TG_CHANNEL'),
  port: Number(process.env.PORT || 3000),
  // บนเซิร์ฟเวอร์จริงตั้ง HOST=127.0.0.1 ให้เข้าได้ผ่าน Caddy (HTTPS) เท่านั้น
  host: process.env.HOST || undefined,
  siteName: process.env.SITE_NAME || 'My Movies',
  siteUser: process.env.SITE_USER || 'viewer',
  sitePassword: process.env.SITE_PASSWORD || '',
  syncIntervalMinutes: Number(process.env.SYNC_INTERVAL_MINUTES ?? 10),
};
