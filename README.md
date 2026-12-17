# SportTurno

App para reservar canchas y armar partidos en Olavarría. Tiene tres partes: una API REST, una base de datos PostgreSQL y una app móvil en React Native.

> **Estado:** en desarrollo. Las decisiones de diseño, las reglas de negocio y los pendientes están anotados en [DECISIONES.md](DECISIONES.md).

## Qué hace

- **Jugadores:** buscan canchas en un mapa o en una lista con filtros, ven qué turnos quedan libres en el día y reservan. También arman partidos, invitan a otros jugadores por usuario o por código y forman equipos para buscar rival.
- **Dueños de complejos:** cargan sus complejos y canchas, definen horarios y precios y ven las reservas en un panel propio.

## Stack

| Parte | Tecnologías |
|---|---|
| API | Node.js, Express 5, TypeScript, Zod, JWT, Argon2, node-postgres |
| Base de datos | PostgreSQL 16 con PostGIS, Docker Compose, pgAdmin |
| App | React Native, Expo, Expo Router, react-native-maps, expo-secure-store |

## Puntos técnicos

- **Sin reservas superpuestas:** lo controla la base de datos con una restricción de exclusión (`EXCLUDE USING GIST`). Si dos pedidos llegan a la vez, se acepta uno y el otro recibe `409`.
- **Cupo de los partidos:** un trigger rechaza al jugador que sobra. Además, la API bloquea la fila del partido (`SELECT … FOR UPDATE`) dentro de una transacción, así que el cupo se respeta aunque haya pedidos simultáneos.
- **Sesiones y permisos:** las contraseñas se guardan con Argon2, los JWT se firman con HS256 y cada ruta tiene permisos según el rol (jugador o dueño).
- **Validación:** antes de llegar a la base, cada pedido se valida con esquemas de Zod.
- **Límite de intentos fallidos:** frena a quien prueba códigos de invitación al azar.
- **Hora de Argentina en todo el sistema:** las fechas se guardan y se devuelven en esa zona horaria, sin conversiones en el medio.

## Estructura

```
sportturno-api/   API REST (Express + TypeScript). Cada recurso es un módulo
                  con sus rutas, sus esquemas (Zod) y su repositorio (SQL).
sportturno-db/    docker-compose, esquema, datos de prueba y migraciones.
sportturno-app/   App móvil (Expo Router).
DECISIONES.md     Decisiones de diseño, reglas de negocio y pendientes.
```

## Cómo correrlo

Necesitás Node.js, Docker y la app Expo Go instalada en el celular.

1. **Base de datos**

   ```bash
   cd sportturno-db
   docker compose up -d
   ```

   La primera vez se crean las tablas y se cargan los datos de prueba de `db/init`. pgAdmin queda disponible en http://localhost:5050.

2. **API**

   ```bash
   cd sportturno-api
   npm install
   cp .env.example .env   # generá tu propio JWT_SECRETO (las instrucciones están en el archivo)
   npm run dev
   ```

   Queda corriendo en http://localhost:3000. Para comprobar que responde: `GET /salud`.

3. **App**

   ```bash
   cd sportturno-app
   npm install
   cp .env.example .env   # poné la IP de la compu donde corre la API
   npx expo start
   ```

   Escaneá el código QR con Expo Go. El celular tiene que estar conectado al mismo Wi-Fi que la compu.

Los datos de prueba traen dos complejos y tres canchas. Para entrar, creá una cuenta desde la app, de jugador o de dueño.
