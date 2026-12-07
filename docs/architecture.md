# Architecture

## Microservices & Ports

| Component | Port | Responsibility |
| --- | --- | --- |
| `gateway/` | `5000` | API Gateway, request ID, logging, rate limit, reverse proxy |
| `services/role-service/` | `8001` | Roles CRUD, bulk delete, initial role seeding |
| `services/auth-service/` | `8002` | Registration, OTP verification, login, logout, password reset |
| `services/user-service/` | `8003` | User profiles, document uploads, user CRUD & vendor scoping |
| `services/leads-service/` | `8004` | Lead intake, severity tracking, vendor/creator scoping |
| `services/logs-service/` | `8005` | Protected dashboard log reader (`app.log`, `error.log`, `access.log`) |
| `services/hostinger-service/` | `8006` | Hostinger API integration (overview, domains, DNS, websites, VPS, subscriptions) |

## Folder Structure

```text
├── gateway/
│   ├── src/
│   │   ├── config/       (env.ts, services.config.ts)
│   │   ├── middlewares/  (logger.middleware.ts, requestId.middleware.ts)
│   │   ├── proxies/      (role.proxy.ts, auth.proxy.ts, user.proxy.ts, leads.proxy.ts, logs.proxy.ts, hostinger.proxy.ts, index.ts)
│   │   ├── routes/       (health.routes.ts, index.ts)
│   │   ├── utils/        (proxy.ts)
│   │   └── app.ts
│   ├── package.json
│   └── server.ts
├── shared/
│   ├── config/           (cors.ts, db.ts, env.ts, security.ts)
│   ├── constants/        (index.ts, messages.ts, roles.ts, statusCodes.ts)
│   ├── events/           (eventBus.ts, index.ts)
│   ├── integrations/     (email/, sms/, whatsapp/, github/, index.ts)
│   ├── middlewares/      (auth, error, notFound, rateLimit, rbac, requestId, upload, uploadError, index.ts)
│   ├── models/           (Lead.model.ts, Otp.model.ts, Role.model.ts, User.model.ts, index.ts)
│   ├── seeds/            (role.seed.ts, index.ts)
│   ├── types/            (api.types.ts, common.types.ts, express.d.ts, http.ts)
│   ├── utils/            (AppError, asyncHandler, cache, crud, ensureDirs, envLoader, expressSetup, helpers, jwt, logger, pagination, request, response, role.helpers, index.ts)
│   └── index.ts
└── services/
    ├── role-service/     (port 8001)
    ├── auth-service/     (port 8002)
    ├── user-service/     (port 8003)
    ├── leads-service/    (port 8004)
    ├── logs-service/     (port 8005)
    └── hostinger-service/ (port 8006)
```
