# API Reference

Gateway Base URL: `http://localhost:5000`

## Gateway & Health
- `GET /` — Gateway banner and downstream service URLs
- `GET /health` — Gateway health and downstream service probe status (`role-service:8001`, `auth-service:8002`, `user-service:8003`, `leads-service:8004`, `logs-service:8005`, `hostinger-service:8006`)

## Roles (`/api/roles` -> `role-service:8001`)
- `GET /api/roles` — List roles
- `GET /api/roles/:id` — Get role by `_id`, custom `id`, or `rolename`
- `POST /api/roles` — Create or restore role
- `PUT /api/roles/:id` — Update role
- `DELETE /api/roles/:id` — Soft/permanent delete role
- `POST|DELETE /api/roles/bulk-delete` — Bulk delete roles

## Auth (`/api/auth` -> `auth-service:8002`)
- `POST /api/auth/register` — Register user (JSON or multipart)
- `POST /api/auth/verify-otp` — Verify registration OTP
- `POST /api/auth/login` — Authenticate and receive JWT
- `POST /api/auth/logout` — Authenticated logout
- `POST /api/auth/forgot-password` — Request password reset OTP
- `POST /api/auth/verify-forgot-otp` — Verify password reset OTP
- `POST /api/auth/verify-forgot-password-otp` — Alias for verifying password reset OTP
- `POST /api/auth/reset-password` — Reset or update password
- `GET /api/auth/oauth/:provider/url?redirectUri=...` — Generate a Facebook or Instagram OAuth URL
- `GET|POST /api/auth/oauth/:provider/callback` — Complete OAuth login, create or update the auth-service user, and issue a JWT

## Users (`/api/users` -> `user-service:8003`)
- `GET /api/users/profile` — Current user profile
- `PUT /api/users/profile` — Update current user profile
- `POST /api/users/upload-documents` — Upload `gstCertificate`, `panCard`, `shopPhoto`
- `GET /api/users` — List users
- `POST /api/users` — Create user (JSON or multipart with `image`, `gstCertificate`, `panCard`, `shopPhoto`)
- `GET /api/users/:id` — Get user
- `PUT|PATCH /api/users/:id` — Update user
- `DELETE /api/users/:id` — Soft/permanent delete user
- `POST|DELETE /api/users/bulk-delete` — Bulk delete users

## Leads (`/api/leads` -> `leads-service:8004`)
- `POST /api/leads` — Create lead
- `GET /api/leads` — List leads with severity/status counts
- `GET /api/leads/:id` — Get lead
- `PUT|PATCH /api/leads/:id` — Update lead
- `PATCH /api/leads/:id/severity` — Update lead severity
- `DELETE /api/leads/:id?permanent=true` — Soft or permanent delete
- `POST|DELETE /api/leads/bulk-delete` — Bulk delete leads

## Logs (`/api/logs` -> `logs-service:8005`)
All endpoints require `Authorization: Bearer <token>`.
- `GET /api/logs?type=app|error|access|all&lines=100&level=INFO|WARN|ERROR&search=&order=desc|asc` — Fetch log entries and file metadata for the dashboard
- `GET /api/logs/files` — List `app.log`, `error.log`, and `access.log` metadata (`sizeBytes`, `updatedAt`, `exists`)
- `GET /api/logs/:type?lines=100&level=&search=&order=desc|asc` — Fetch entries from a specific log file (`app`, `error`, or `access`)

## Hostinger (`/api/hostinger` -> `hostinger-service:8006`)
All endpoints require `Authorization: Bearer <token>`.
- `GET /api/hostinger/status` — Check Hostinger token configuration status
- `GET /api/hostinger/overview` — Combined summary of websites, domains, subscriptions, and VPS instances
- `GET /api/hostinger/domains` — List domains portfolio
- `GET /api/hostinger/domains/:domain` — Get domain details
- `GET /api/hostinger/domains/:domain/dns` — Get DNS zone records for a domain
- `PUT /api/hostinger/domains/:domain/dns` — Update DNS zone records
- `GET /api/hostinger/websites` — List hosting websites
- `GET /api/hostinger/websites/:domain/analytics` — Get real-time website telemetry (SSL, CDN, cache, subdomains, `public_html` files, order limits)
- `GET /api/hostinger/orders` — List hosting orders
- `GET /api/hostinger/subscriptions` — List billing subscriptions
- `GET /api/hostinger/vps` — List VPS virtual machines
- `GET /api/hostinger/vps/:id` — Get VPS details
- `GET /api/hostinger/vps/:id/metrics` — Get VPS CPU/RAM/disk metrics
- `POST /api/hostinger/vps/:id/:action` — Trigger VPS power action (`start`, `stop`, `restart`)
