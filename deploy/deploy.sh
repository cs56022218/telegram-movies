#!/usr/bin/env bash
# ส่งโค้ดจาก Mac ขึ้นเซิร์ฟเวอร์ แล้วรีสตาร์ตเว็บ (ครั้งแรกจะติดตั้งเครื่องให้ด้วย)
#
# ใช้:   ./deploy/deploy.sh ubuntu@<IP ของเครื่อง> [โดเมน]
# ตัวอย่าง: ./deploy/deploy.sh ubuntu@140.245.1.2
#
# ตัวแปรเสริม:
#   SSH_KEY=~/.ssh/oracle_movies   ใช้ key ไฟล์นี้ (ค่าเริ่มต้นของ ssh ถ้าไม่ระบุ)
#   SSH_PORT=22                    port ของ SSH
#   UPDATE_ENV=1                   ส่งไฟล์ .env ขึ้นไปทับของเดิมบนเซิร์ฟเวอร์
set -euo pipefail

SERVER="${1:?ใช้: ./deploy/deploy.sh ubuntu@<IP> [โดเมน]}"
DOMAIN="${2:-}"
APP_DIR=/opt/telegram-movies
SERVICE=telegram-movies
APP_USER="${SERVER%@*}"
[ "$APP_USER" = "$SERVER" ] && APP_USER=ubuntu

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SSH_OPTS=(-o StrictHostKeyChecking=accept-new -o ConnectTimeout=15)
[ -n "${SSH_KEY:-}" ] && SSH_OPTS+=(-i "$SSH_KEY")
[ -n "${SSH_PORT:-}" ] && SSH_OPTS+=(-p "$SSH_PORT")
ssh_run() { ssh "${SSH_OPTS[@]}" "$SERVER" "$@"; }

log() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

# ── ตรวจ .env ก่อนส่ง ─────────────────────────────────────────────
[ -f .env ] || fail "ไม่พบไฟล์ .env"
env_value() { sed -n "s/^$1=//p" .env | tail -1; }
for key in TG_API_ID TG_API_HASH TG_SESSION TG_CHANNEL; do
  [ -n "$(env_value "$key")" ] || fail "ยังไม่ได้ตั้งค่า $key ใน .env"
done
if [ -z "$(env_value SITE_PASSWORD)" ] && [ "${ALLOW_NO_PASSWORD:-}" != 1 ]; then
  fail "ยังไม่ได้ตั้ง SITE_PASSWORD ใน .env
เว็บบนเซิร์ฟเวอร์เปิดให้ทุกคนเข้าได้ ถ้าไม่ตั้งรหัสผ่าน ใครเจอลิงก์ก็ดูได้และดึงไฟล์ผ่านบัญชี Telegram ของคุณ
(ถ้าตั้งใจไม่ใส่รหัสจริง ๆ ให้รันด้วย ALLOW_NO_PASSWORD=1)"
fi

log "ทดสอบการเชื่อมต่อ $SERVER"
ssh_run true || fail "SSH เข้าเครื่องไม่ได้ ตรวจ IP, ชื่อผู้ใช้ และ SSH key"

# ── ติดตั้งเครื่อง (รันซ้ำได้) ────────────────────────────────────────
log "ติดตั้ง/ตรวจเครื่องเซิร์ฟเวอร์"
ssh_run "sudo bash -s -- '$APP_USER' '$DOMAIN'" < deploy/setup.sh

# ── ส่งโค้ด ──────────────────────────────────────────────────────
log "ส่งโค้ดขึ้นเซิร์ฟเวอร์"
rsync -az --delete \
  -e "ssh ${SSH_OPTS[*]}" \
  --exclude node_modules --exclude data --exclude .env --exclude .domain \
  --exclude .git --exclude .DS_Store --exclude test \
  ./ "$SERVER:$APP_DIR/"

if [ "${UPDATE_ENV:-}" = 1 ] || ! ssh_run "test -f $APP_DIR/.env"; then
  log "ส่งไฟล์ .env (สิทธิ์อ่านเฉพาะเจ้าของ)"
  # ส่งผ่าน ssh ตรง ๆ (rsync ของ macOS ไม่มี --chmod) และให้ไฟล์อ่านได้เฉพาะเจ้าของ
  ssh_run "umask 077 && cat > $APP_DIR/.env.tmp && mv $APP_DIR/.env.tmp $APP_DIR/.env" < .env
else
  echo "ใช้ .env เดิมบนเซิร์ฟเวอร์ (ถ้าแก้ .env ในเครื่องแล้วอยากส่งขึ้นไป ให้รันด้วย UPDATE_ENV=1)"
fi

# ── ติดตั้งแพ็กเกจและรีสตาร์ต ───────────────────────────────────────
log "ติดตั้งแพ็กเกจ Node และรีสตาร์ตเว็บ"
ssh_run "cd $APP_DIR && npm ci --omit=dev --no-audit --no-fund --loglevel=error && sudo systemctl restart $SERVICE"

log "รอเว็บเริ่มทำงาน"
for _ in $(seq 1 30); do
  sleep 2
  if ssh_run "sudo journalctl -u $SERVICE --since '-2min' --no-pager -o cat | grep -qE 'ซิงก์เสร็จ|ไม่สำเร็จ|Error'"; then
    break
  fi
done
ssh_run "sudo journalctl -u $SERVICE --since '-2min' --no-pager -o cat | tail -n 8"

DOMAIN_LIVE="$(ssh_run "cat $APP_DIR/.domain")"
log "เสร็จแล้ว: https://$DOMAIN_LIVE"
echo "(ครั้งแรก Caddy อาจใช้เวลาราว 1 นาทีขอใบรับรอง HTTPS)"
