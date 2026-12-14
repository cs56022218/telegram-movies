# เอาเว็บขึ้น Oracle Cloud Always Free

ผลลัพธ์: เว็บเปิดตลอด 24 ชั่วโมงที่ `https://<IP>.sslip.io` (หรือโดเมนของคุณเอง) มีรหัสผ่าน และ HTTPS อัตโนมัติ

```
คนดู ──HTTPS──▶ Caddy (port 443) ──▶ เว็บ Node (127.0.0.1:3000) ──▶ Telegram
```

ใช้เวลาครั้งแรกประมาณ 30–45 นาที (ส่วนใหญ่คือสมัครและสร้างเครื่องในหน้าเว็บ Oracle)

> ชื่อเมนูในหน้าเว็บ Oracle อาจต่างจากในคู่มือเล็กน้อยตามเวอร์ชันของหน้าเว็บ

---

## 1. สร้าง SSH key (ในเครื่อง Mac)

กุญแจสำหรับเข้าเครื่องเซิร์ฟเวอร์ ทำครั้งเดียว:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/oracle_movies -C oracle-movies
```

กด Enter ผ่านได้ (หรือตั้งรหัสผ่านให้ key ก็ได้) แล้วดูกุญแจสาธารณะที่จะเอาไปใส่ใน Oracle:

```bash
cat ~/.ssh/oracle_movies.pub
```

## 2. สมัคร Oracle Cloud

1. สมัครที่ <https://www.oracle.com/cloud/free/>
2. **Home Region เลือก `Singapore`** ใกล้ไทยและใกล้ Telegram ที่สุด (เปลี่ยนทีหลังไม่ได้)
3. ต้องใส่บัตรเครดิตเพื่อยืนยันตัวตน จะไม่ถูกเก็บเงินถ้าใช้เฉพาะส่วน Always Free

## 3. สร้างเครื่อง (Instance)

เมนู **Compute → Instances → Create instance**

| ช่อง | ตั้งค่า |
|---|---|
| Image | **Canonical Ubuntu 24.04** |
| Shape | **Ampere → VM.Standard.A1.Flex** · 1 OCPU · 6 GB RAM (อยู่ในโควตาฟรี) |
| Networking | สร้าง VCN ใหม่แบบ public subnet · เปิด **Assign a public IPv4 address** |
| Add SSH keys | เลือก **Paste public keys** แล้ววางผลจาก `cat ~/.ssh/oracle_movies.pub` |

กด **Create** รอสถานะเป็น `RUNNING` แล้วจด **Public IP address**

> **ขึ้น "Out of capacity"?** เครื่อง ARM ฟรีเต็มบ่อย ลองเปลี่ยน Availability Domain หรือรอแล้วลองใหม่
> หรือใช้ Shape **VM.Standard.E2.1.Micro** (AMD, RAM 1 GB, ฟรีเหมือนกัน) ก็รันเว็บนี้ได้

## 4. เปิด port 80 และ 443

Oracle ปิดทุก port ไว้ยกเว้น SSH ต้องเปิดเองใน Console
(ไฟร์วอลล์ในตัวเครื่อง สคริปต์ deploy เปิดให้เอง)

**Networking → Virtual cloud networks →** VCN ที่สร้าง **→ Subnets →** public subnet
**→ Security Lists → Default Security List → Add Ingress Rules**

| Source CIDR | IP Protocol | Destination Port Range |
|---|---|---|
| `0.0.0.0/0` | TCP | `80,443` |

## 5. ตั้งรหัสผ่านเว็บ

แก้ไฟล์ `.env` ในเครื่อง Mac:

```
SITE_USER=viewer
SITE_PASSWORD=ตั้งรหัสที่เดายาก
```

สคริปต์ deploy จะไม่ยอมส่งขึ้นถ้ายังไม่ตั้งรหัสผ่าน เพราะเว็บบนเซิร์ฟเวอร์ใครก็เข้าได้

## 6. Deploy

ในโฟลเดอร์โปรเจกต์ (เปลี่ยน `<IP>` เป็น IP จากข้อ 3):

```bash
SSH_KEY=~/.ssh/oracle_movies ./deploy/deploy.sh ubuntu@<IP>
```

สคริปต์จะ:
1. ติดตั้ง Node.js 22, Caddy, เครื่องมือคอมไพล์ และเปิดไฟร์วอลล์ port 80/443 ในเครื่อง
2. ส่งโค้ดและ `.env` ขึ้นไป (`.env` ตั้งสิทธิ์ให้อ่านได้เฉพาะเจ้าของ)
3. ตั้งเว็บเป็นบริการ systemd: เปิดเองตอนเครื่องบูต รีสตาร์ตเองถ้าล่ม
4. แสดงลิงก์ `https://<IP แบบขีด>.sslip.io` ให้เปิดได้เลย

ครั้งแรกรอ HTTPS ราว 1 นาที

### ใช้โดเมนของตัวเอง

ตั้ง DNS record แบบ `A` ชี้ไปที่ IP ของเครื่อง แล้วรัน:

```bash
SSH_KEY=~/.ssh/oracle_movies ./deploy/deploy.sh ubuntu@<IP> movies.example.com
```

ถ้า sslip.io ขอใบรับรอง HTTPS ไม่สำเร็จ (บางครั้งชนลิมิตของ Let's Encrypt) ใช้โดเมนฟรีจาก DuckDNS แทนได้

---

## อัปเดตเว็บทีหลัง

แก้โค้ดในเครื่องแล้วรันคำสั่งเดิมซ้ำ:

```bash
SSH_KEY=~/.ssh/oracle_movies ./deploy/deploy.sh ubuntu@<IP>
```

แก้ `.env` (เช่น เปลี่ยนรหัสผ่าน) แล้วอยากส่งขึ้นไปด้วย:

```bash
UPDATE_ENV=1 SSH_KEY=~/.ssh/oracle_movies ./deploy/deploy.sh ubuntu@<IP>
```

## คำสั่งบนเซิร์ฟเวอร์

เข้าเครื่อง:

```bash
ssh -i ~/.ssh/oracle_movies ubuntu@<IP>
```

| ต้องการ | คำสั่ง |
|---|---|
| ดู log สด | `sudo journalctl -u telegram-movies -f` |
| รีสตาร์ตเว็บ | `sudo systemctl restart telegram-movies` |
| ดูสถานะ | `systemctl status telegram-movies` |
| log ของ Caddy (HTTPS) | `sudo journalctl -u caddy -n 50` |

## ข้อควรรู้

- **Oracle อาจเรียกคืนเครื่องฟรีที่ว่างนาน ๆ** (CPU, เน็ต, RAM ใช้น้อยมากติดกัน 7 วัน) ถ้าเว็บมีคนดูประจำมักไม่โดน
  ถ้ากังวล อัปเกรดบัญชีเป็น **Pay As You Go** ได้ เครื่อง Always Free ยังฟรีและไม่ถูกเรียกคืน
  แต่ถ้าสร้างอะไรเกินโควตาฟรีจะถูกเก็บเงิน ควรตั้ง Budget alert ไว้ (ตรวจนโยบายล่าสุดของ Oracle อีกครั้ง)
- **ไม่ต้องเปิดเว็บใน Mac พร้อมกัน** ใช้ `TG_SESSION` เดียวกันได้ แต่จะซิงก์ซ้ำสองที่โดยไม่จำเป็น
- **ข้อมูลบนเซิร์ฟเวอร์:** รายการหนังและภาพปกอยู่ใน `/opt/telegram-movies/data` ไฟล์หนังอยู่ใน Telegram เหมือนเดิม
