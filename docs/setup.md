# Local Setup & Hostinger KVM4 Deployment

## Prerequisites
- Node.js >= 20 (Node 22 LTS recommended)
- MongoDB Atlas cluster (or local MongoDB 7+)

## Environment
- Local development: copy `env/dev.env.example` to `env/dev.env`
- Production VPS: copy `env/prod.env.example` to `env/prod.env`

Default ports:
- `gateway`: `5000`
- `role-service`: `8001`
- `auth-service`: `8002`
- `user-service`: `8003`
- `leads-service`: `8004`
- `project-service`: `8007`
- `social-service`: `8009`
- `blog-service`: `8010`
- `product-service`: `8011`
- `seo-service`: `8012`
- `location-service`: `8013`
- `notification-service`: `8014`
- `scheduler-service`: `8015`
- `hr-service`: `8016`
- `builder-service`: `8017`
- `account-service`: `8018`
- `cms-service`: `8019`

## Local Commands
```bash
npm install
npm run typecheck
npm run build
npm test
npm start        # Starts all 16 microservices and gateway(5000)
npm run dev      # Watches TypeScript changes and restarts all services
```

## Deploy on Hostinger KVM4 (Ubuntu 22.04 / 24.04 + PM2 + Nginx + SSL)
1. SSH into your KVM4 VPS and clone the repository into `/var/www/meta-backend`:
   ```bash
   sudo mkdir -p /var/www/meta-backend
   sudo chown -R $USER:$USER /var/www/meta-backend
   git clone <YOUR_REPO_URL> /var/www/meta-backend
   cd /var/www/meta-backend
   ```
2. Run the one-time server bootstrap (installs Node 22, PM2, Nginx, Certbot, UFW):
   ```bash
   sudo bash deploy/setup-hostinger-kvm4.sh api.yourdomain.com
   ```
3. Create production environment variables:
   ```bash
   cp env/prod.env.example env/prod.env
   nano env/prod.env
   ```
   Set `DATABASE`, `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `CORS_ORIGINS`, and your domain OAuth callback URLs.
4. Build and start under PM2:
   ```bash
   npm ci
   npm run build
   npm prune --omit=dev
   npm run pm2:start
   pm2 save
   pm2 startup systemd
   ```
5. Enable HTTPS SSL:
   ```bash
   sudo certbot --nginx -d api.yourdomain.com
   ```
6. Verify gateway and all downstream services:
   ```bash
   curl -s https://api.yourdomain.com/health
   ```
