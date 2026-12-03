# API KAJA (contrato congelado)

Base: `/api`. Todas las respuestas JSON salvo descargas `.xlsx`.

## Autenticación

| Método | Ruta | Auth | Body | Respuesta |
|---|---|---|---|---|
| POST | `/auth/company-login` | público | `{ nit, password }` | `{ mensaje, empresa: { id, nombre, nit, usuarios: [{ id, usuario, nombre, rol }] } }` |
| POST | `/auth/login` | público | `{ usuario, password }` | `{ mensaje, token, usuario: { id, usuario, username, nombre, email, rol, permisos[], empresa: { id, nombre, nit, plan, plan_vence, limite_usuarios } \| null } }` |
| GET | `/auth/me` | Bearer | — | `{ usuario: <payload JWT>, plan }` |
| PATCH | `/auth/password` | Bearer | `{ password, password_actual }` (`password` ≥ 8, `password_actual` ≥ 1) | `{ mensaje }` |
| POST | `/auth/forgot-password` | público | `{ usuario }` | `{ mensaje }` (genérico; envía correo si `EMAIL_API_URL` está configurado) |
| POST | `/auth/reset-password` | público | `{ token, password }` (`password` ≥ 8) | `{ mensaje }` |

Los cuatro endpoints públicos de credenciales están limitados a **10 peticiones / 15 min** por IP. `/auth/me` y `/auth/password` no entran en ese cubo.

**Payload del JWT:** `{ id, usuario, username, rol, empresa_id, permisos[], iat, exp }`. **Expiración:** `JWT_EXPIRES_IN` (8 h por defecto).

Ver contrato completo en el plan de migración §4.
