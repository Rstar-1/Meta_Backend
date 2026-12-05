# Domain Events

Lifecycle events are emitted via `eventBus` (`src/events/eventBus.ts`) and logged by `registerDomainEventListeners()` on server startup.

| Event | Trigger |
| --- | --- |
| `auth.registered` | User registered |
| `auth.otp_verified` | Registration OTP verified |
| `auth.logged_in` | User logged in |
| `auth.password_reset` | Password reset completed |
| `user.updated` | User profile or record updated |
| `user.deleted` | User soft or permanently deleted |
| `role.created` | Role created |
| `role.updated` | Role updated |
| `role.deleted` | Role soft or permanently deleted |
| `lead.created` | Lead created |
| `lead.updated` | Lead updated |
| `lead.deleted` | Lead soft or permanently deleted |
