# Prueba tecnica - Lockton Sekuritas

Aplicacion web completa para gestionar usuarios y autorizar dinamicamente los menús del sistema.

## Stack

- Backend: Node.js, Express
- Base de datos: SQLite mediante el modulo nativo `node:sqlite`
- Frontend: HTML, CSS y JavaScript sin framework
- Autenticacion: JWT
- Contraseñas: bcrypt con salt
- Documentacion: OpenAPI/Swagger

## Requisitos

- Node.js 24 o superior
- npm

## Instalacion y ejecucion

```powershell
npm.cmd install
npm.cmd start
```

Abrir `http://localhost:3000`.

La base SQLite se crea automaticamente en `data/lockton.db`. El script SQL equivalente esta disponible en `database.sql`.

Para reiniciar los datos de prueba, detenga la aplicacion y elimine el archivo `data/lockton.db`, luego vuelva a ejecutar `npm.cmd start`.

## Usuarios de prueba

| Usuario | Usuario/correo | Contraseña | Perfil |
|---|---|---|---|
| Ana Torres | `ana` / `ana@lockton.local` | `Ana123!` | Usuario |
| Carlos Ruiz | `carlos` / `carlos@lockton.local` | `Carlos123!` | Usuario |
| Administrador | `admin` / `admin@lockton.local` | `Admin123!` | Administrador |

El usuario administrador tiene todos los menús. Ana tiene Panel principal y Reporte ejecutivo. Carlos tiene Panel principal y Usuarios.

## Menus iniciales

- Panel principal: `/dashboard`
- Usuarios: `/users`
- Asignación de menús: `/menu-assignment`
- Reporte ejecutivo: `/reports`

## API

- `POST /api/auth/login`
- `POST /api/users`
- `GET /api/users`
- `GET /api/menus`
- `GET /api/users/{id}/menus`
- `PUT /api/users/{id}/menus`
- `GET /api/reports`

Documentacion interactiva: `http://localhost:3000/api-docs`

Especificación OpenAPI: `http://localhost:3000/api/openapi.json`

Todas las rutas privadas requieren `Authorization: Bearer <token>`.

## Controles de seguridad

- Las contraseñas se almacenan con bcrypt y nunca en texto plano.
- Los tokens JWT tienen expiración de 8 horas.
- El backend valida roles y asignaciones de menú antes de entregar datos o ejecutar acciones.
- Ocultar una opción en el frontend no concede acceso a la API.
- El servidor rechaza rutas privadas sin autenticación (401) y sin autorización (403).

## Prueba rapida de autorizacion

1. Iniciar sesión como `ana`.
2. Confirmar que solo aparecen Panel principal y Reporte ejecutivo.
3. Intentar abrir `http://localhost:3000/#/users`; se debe mostrar Acceso denegado.
4. Realizar `GET /api/users` sin permisos o como Ana; la API debe responder 403.
5. Iniciar sesión como administrador y asignar menús desde Asignación de menús.

En PowerShell, usando el token obtenido al iniciar sesión:

```powershell
$headers = @{ Authorization = "Bearer <TOKEN>" }
Invoke-RestMethod "http://localhost:3000/api/users" -Headers $headers
```

## Configuracion

Para entornos distintos de demostración, configure un secreto JWT fuerte:

```powershell
$env:JWT_SECRET="valor-largo-y-secreto"
npm.cmd start
```

También puede configurar el puerto con `PORT`.

## Herramientas de inteligencia artificial utilizadas

- GitHub Copilot creacion del readme

