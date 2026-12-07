# Local Setup

## Prerequisites
- Node.js >= 20
- MongoDB instance

## Environment
Copy `env/dev.env.example` to `env/dev.env` and configure `DATABASE` and `JWT_SECRET`.

Default ports:
- `gateway`: `5000`
- `role-service`: `8001`
- `auth-service`: `8002`
- `user-service`: `8003`
- `leads-service`: `8004`
- `logs-service`: `8005`
- `hostinger-service`: `8006`

## Commands
```bash
npm install
npm run typecheck
npm run build
npm test
npm start        # Starts role(8001), auth(8002), user(8003), leads(8004), logs(8005), hostinger(8006), and gateway(5000)
npm run dev      # Watches TypeScript changes and restarts all services
```

Start individual services:
```bash
npm run role:start
npm run auth:start
npm run user:start
npm run leads:start
npm run logs:start
npm run hostinger:start
npm run gateway:start
```
