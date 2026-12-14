#!/usr/bin/env bash
# ติดตั้งเครื่องเซิร์ฟเวอร์ (Ubuntu บน Oracle Cloud) ให้พร้อมรันเว็บ
# deploy.sh เรียกสคริปต์นี้ให้เอง: รันซ้ำได้ ไม่ทำซ้ำส่วนที่ติดตั้งไปแล้ว
#
# ใช้: sudo bash setup.sh <ชื่อผู้ใช้ที่รันเว็บ> [โดเมน]
#   ไม่ใส่โดเมน → ใช้ <ip>.sslip.io (โดเมนฟรีที่ชี้มาที่ IP ของเครื่องอัตโนมัติ)
set -euo pipefail

APP_USER="${1:?ต้องระบุชื่อผู้ใช้ เช่น ubuntu}"
DOMAIN="${2:-}"
APP_DIR=/opt/telegram-movies
SERVICE=telegram-movies
NODE_MAJOR=22

log() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "ต้องรันด้วย sudo" >&2
  exit 1
fi
export DEBIAN_FRONTEND=noninteractive

# ── swap สำหรับเครื่อง RAM น้อย (เช่น VM.Standard.E2.1.Micro ที่มี 1 GB) ──────
# กันไม่ให้หน่วยความจำหมดตอนติดตั้ง/คอมไพล์แพ็กเกจ
MEM_MB=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if [ "$MEM_MB" -lt 2048 ] && [ "$(swapon --show --noheadings | wc -l)" -eq 0 ]; then
  log "RAM ${MEM_MB} MB: สร้าง swap 2 GB"
  if fallocate -l 2G /swapfile 2>/dev/null && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile 2>/dev/null; then
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  else
    echo "สร้าง swap ไม่สำเร็จ (ข้ามไป)"
    swapoff /swapfile 2>/dev/null || true
    rm -f /swapfile
  fi
fi

# ── แพ็กเกจพื้นฐาน ──────────────────────────────────────────────
# build-essential/python3: แพ็กเกจเสริมของ GramJS ต้องคอมไพล์เองบนเครื่อง ARM
if ! command -v curl >/dev/null || ! command -v gpg >/dev/null || ! command -v rsync >/dev/null \
  || ! command -v make >/dev/null || ! command -v g++ >/dev/null || ! command -v python3 >/dev/null; then
  log "ติดตั้งแพ็กเกจพื้นฐาน"
  apt-get update -q
  apt-get install -y -q curl gnupg rsync ca-certificates build-essential python3
fi

# ── Node.js ────────────────────────────────────────────────────
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt "$NODE_MAJOR" ]; then
  log "ติดตั้ง Node.js $NODE_MAJOR"
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" \
    > /etc/apt/sources.list.d/nodesource.list
  apt-get update -q
  apt-get install -y -q nodejs
fi
echo "Node $(node -v)"

# ── Caddy (ทำ HTTPS ให้อัตโนมัติ) ──────────────────────────────────
if ! command -v caddy >/dev/null; then
  log "ติดตั้ง Caddy"
  curl -fsSL 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get install -y -q caddy
fi
echo "Caddy $(caddy version | cut -d' ' -f1)"

# ── เปิด port 80/443 ในไฟร์วอลล์ของเครื่อง ──────────────────────────
# image Ubuntu ของ Oracle บล็อกทุก port ยกเว้น 22 ไว้ใน iptables
# (ต้องเปิดใน Security List ของ Oracle Console ด้วย ดู deploy/README.md)
log "เปิด port 80 และ 443"
for port in 80 443; do
  if ! iptables -C INPUT -p tcp -m state --state NEW --dport "$port" -j ACCEPT 2>/dev/null; then
    iptables -I INPUT 1 -p tcp -m state --state NEW --dport "$port" -j ACCEPT
  fi
done
if command -v netfilter-persistent >/dev/null; then
  netfilter-persistent save >/dev/null 2>&1 || true
else
  apt-get install -y -q iptables-persistent >/dev/null 2>&1 && netfilter-persistent save >/dev/null 2>&1 || true
fi

# ── โฟลเดอร์แอป ────────────────────────────────────────────────
install -d -o "$APP_USER" -g "$APP_USER" -m 0755 "$APP_DIR"

# ── บริการ systemd: เปิดเว็บเองตอนบูต และรีสตาร์ตเองถ้าล่ม ─────────────
log "ตั้งค่าบริการ $SERVICE"
cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=Telegram movie site
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null 2>&1

# ── Caddy: HTTPS → เว็บของเราที่ 127.0.0.1:3000 ──────────────────────
if [ -z "$DOMAIN" ]; then
  IP="$(curl -fsS --max-time 10 https://ifconfig.me || true)"
  if [ -z "$IP" ]; then
    echo "หา IP สาธารณะของเครื่องไม่ได้ ให้ระบุโดเมนเอง" >&2
    exit 1
  fi
  DOMAIN="${IP//./-}.sslip.io"
fi
log "ตั้งค่า Caddy สำหรับ https://$DOMAIN"
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	reverse_proxy 127.0.0.1:3000
	header -Server
}
EOF
systemctl reload caddy 2>/dev/null || systemctl restart caddy

echo "$DOMAIN" > "$APP_DIR/.domain"
chown "$APP_USER:$APP_USER" "$APP_DIR/.domain"
log "ติดตั้งเครื่องเสร็จ"
