# Security

- **Helmet**: Security headers configured in `src/config/security.ts`.
- **CORS**: Origin reflection with credential support configured in `src/config/cors.ts`.
- **Rate Limiting**: Express rate limiter configured via `RATE_LIMIT_WINDOW_MS` and `RATE_LIMIT_MAX`.
- **Request Tracing**: `requestIdMiddleware` attaches and returns `X-Request-Id` on every request.
- **Authentication**: Bearer JWT verification via `authMiddleware` (`src/middlewares/auth.middleware.ts`).
- **Password Hashing**: `bcryptjs` pre-save hook on `User` model (`password` excluded from default queries and JSON serialization).
- **File Uploads**: Multer MIME type allowlist (JPG, PNG, WEBP, GIF, SVG, PDF) with a 15 MB size limit.
