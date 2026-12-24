#!/usr/bin/env bash
# One-time Ubuntu 22.04/24.04 bootstrap script for Hostinger KVM 4 (4 vCPU, 16 GB RAM)
# Usage: sudo bash deploy/setup-hostinger-kvm4.sh api.yourdomain.com
set -euo pipefail

DOMAIN="${1:-_}"
APP_DIR="/var/www/meta-backend"

echo "==> Updating apt packages..."
apt-get update -y && apt-get upgrade -y
apt-get install -y curl git nginx ufw certbot python3-certbot-nginx build-essential

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  echo "==> Installing Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "==> Installing PM2 and pm2-logrotate..."
npm install -g pm2
pm2 install pm2-logrotate || true
pm2 set pm2-logrotate:max_size 20M || true
pm2 set pm2-logrotate:retain 14 || true
pm2 set pm2-logrotate:compress true || true

echo "==> Preparing application directories in ${APP_DIR}..."
mkdir -p "${APP_DIR}/env" "${APP_DIR}/logs"

if [ -f "${APP_DIR}/deploy/nginx/meta-backend.conf" ]; then
  echo "==> Configuring Nginx site for ${DOMAIN}..."
  sed "s/api.yourdomain.com/${DOMAIN}/g" "${APP_DIR}/deploy/nginx/meta-backend.conf" \
    > /etc/nginx/sites-available/meta-backend
  ln -sf /etc/nginx/sites-available/meta-backend /etc/nginx/sites-enabled/meta-backend
  rm -f /etc/nginx/sites-enabled/default
  nginx -t
  systemctl enable nginx
  systemctl reload nginx
fi

echo "==> Configuring UFW firewall (SSH, HTTP, HTTPS only; internal ports stay closed)..."
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

echo "==> Bootstrap complete."
echo "Next steps:"
echo "  1. Create ${APP_DIR}/env/prod.env from env/prod.env.example"
echo "  2. Run: cd ${APP_DIR} && npm ci && npm run build && npm prune --omit=dev"
echo "  3. Run: pm2 start ecosystem.config.cjs --env production && pm2 save"
echo "  4. Configure PM2 boot startup: pm2 startup systemd"
if [ "${DOMAIN}" != "_" ]; then
  echo "  5. Enable HTTPS SSL: sudo certbot --nginx -d ${DOMAIN}"
fi
