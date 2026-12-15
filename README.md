# Amigo Invisible by BuBu

Cada adulto entra con el usuario y la contraseña que crea el administrador. En el primer ingreso deja su WhatsApp y su email, y elige a quién le va a escribir. Si en esa cuenta hay chicos, cada uno elige también, en su propia sección.

Los mensajes son de hasta 280 caracteres y una foto. Llegan a la app, por email y por WhatsApp, siempre como “tu amigo invisible”. La foto se ve en la app. WhatsApp y el email llevan el texto y un enlace, porque el servicio de avisos manda la plantilla `system_event` (título, texto y fecha), igual que SIGA.

## Requisitos

- Node 22
- Una base en MongoDB Atlas (el tier gratis alcanza)
- La URL y la API key de `rv-wp-notifications` (las mismas que usa SIGA)

## Local

```bash
cp .env.example .env
# completar MONGODB_URI, JWT_SECRET y las dos variables de notificaciones
npm install
npm install --prefix client
npm install --prefix server
npm run dev
```

El `.env` va en la raíz del proyecto. `ADMIN_USERNAME` y `ADMIN_PASSWORD` son los datos para entrar. Si cambiás la contraseña ahí, reiniciá `npm run dev`.

La web queda en http://localhost:5173. La primera vez se crea el administrador con `ADMIN_USERNAME` y `ADMIN_PASSWORD`.

## Qué hace el administrador

En `/admin`:

- Crea cada invitado (nombre, usuario y contraseña).
- Agrega los chicos dentro de la cuenta del padre o la madre. No tienen login propio.
- Corrige a quién le escribe cada persona. Nadie puede elegirse, y cada persona puede ser elegida una sola vez.
- Lee los mensajes con el nombre real de quien los envió, y puede reenviarlos si WhatsApp o el email fallaron.
- Reinicia la Navidad: borra mensajes y asignaciones, y deja las cuentas.

## Avisos

Sin un perfil propio, el servicio usa el remitente por defecto (el número y el correo que ya tiene `rv-wp-notifications`). Para que el mail diga “Amigo Invisible” y el botón “Ver el mensaje”, hay que cargar el perfil de `docs/delivery-profile.example.json` en ese servicio:

```bash
curl -X PUT "$NOTIFICATIONS_SERVICE_URL/v1/delivery-profiles/amigo-invisible%3Abubu" \
  -H "x-api-key: $NOTIFICATIONS_SERVICE_API_KEY" \
  -H "Content-Type: application/json" \
  -d @docs/delivery-profile.example.json
```

El secreto SMTP va en la variable `SMTP_PASS_AMIGO` de ese servicio, no en este proyecto. WhatsApp sigue saliendo por la plantilla `system_event`.

`APP_PUBLIC_URL` tiene que ser la dirección pública de esta app, porque ese es el enlace que viaja en el aviso.

## Render

El archivo `render.yaml` levanta un solo servicio. En el panel hay que completar las variables de `.env.example`. `APP_PUBLIC_URL` y `CLIENT_ORIGIN` son la URL de Render, por ejemplo `https://amigo-invisible.onrender.com`.

En Atlas, Network Access tiene que incluir `0.0.0.0/0`. Render no tiene una IP fija, y sin esa entrada el cluster corta el handshake TLS.
