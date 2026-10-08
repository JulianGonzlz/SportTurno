# SportTurno — Decisiones tomadas

Continuación de la sección 12 del documento del proyecto (v1.0). Acá se anotan
las decisiones que se toman durante la construcción.

## Fechas y horas (7 de octubre de 2026)

Todo se guarda y se devuelve en hora de Argentina (UTC-3, sin horario de verano).

1. **Sin conversiones en el medio.** El backend no convierte horas: lo que se
   guarda es lo que se devuelve. La API envía y recibe los horarios como texto
   sin zona, por ejemplo `"2026-10-10T20:00:00"`, sin `Z` ni offset. Las fechas
   van como `"2026-10-10"`.
2. **El driver no convierte a `Date`.** Las columnas `TIMESTAMP` y `DATE` se
   leen como texto (configurado una sola vez en `sportturno-api/src/db.ts`),
   para evitar corrimientos de 3 horas.
3. **Una sola zona en toda la base.** El contenedor de Postgres y cada conexión
   de la API usan `America/Argentina/Buenos_Aires`, así `now()` y
   `CURRENT_DATE` coinciden con lo que ve el usuario.

**Límite conocido:** alcanza mientras toda la app esté en la misma zona. Si se
expande a otro país, hay que migrar las columnas a `TIMESTAMPTZ`.

## Canchas (7 de octubre de 2026)

- `?jugadores=` filtra por la cantidad total de jugadores de la cancha
  (fútbol 5 = 10, pádel = 4).
- Una cancha desactivada responde 404 en el detalle y en los horarios, igual
  que si no existiera.

## Horarios (7 de octubre de 2026)

- Los turnos no se guardan: se calculan a partir de `horarios_cancha`.
- `GET /canchas/:id/horarios` exige `?fecha=AAAA-MM-DD`. Si falta o está mal
  escrita responde 400.
- Devuelve el precio de la cancha y los turnos del día con `inicio`, `fin` y
  `libre: true/false`, ordenados por hora.
- `libre: false` significa que una reserva `confirmada` se superpone con el
  turno. Las `cancelada` no cuentan.
- Los turnos que ya empezaron no se listan. Por eso una fecha pasada responde
  200 con la lista vacía, no un error.
- El seed no tiene reservas ni turnos de las 23:00: esos casos se prueban con
  datos cargados a mano y borrados después, sin tocar `02_seed.sql`.
- Un horario no puede cruzar la medianoche en una sola fila. Para abrir hasta
  la 1:00 se cargan dos filas: `22:00–24:00` en un día y `00:00–01:00` en el
  siguiente. El turno de las 00:00 pertenece al día siguiente.

## Cuentas (7 de octubre de 2026)

- **Hash de contraseñas: argon2id** (paquete `argon2`, parámetros por defecto).
  Es la primera recomendación actual de OWASP: además de lento es costoso en
  memoria, lo que encarece los ataques con placas de video, y no tiene el
  límite de 72 bytes de bcrypt. El hash guarda sus propios parámetros, así que
  se pueden endurecer más adelante sin invalidar las contraseñas existentes.
- **Token: JWT firmado con HS256, vence a los 30 días.** No hay refresh token
  ni lista de tokens revocados: cerrar sesión es borrar el token del teléfono.
  Un token robado sirve hasta que vence; para cortarlos todos antes hay que
  cambiar `JWT_SECRETO`. Es un plazo cómodo para una app de celular; si más
  adelante hay pagos, conviene acortarlo y sumar refresh token.
- El secreto está en `JWT_SECRETO` (`.env`). La API no arranca si falta o si
  tiene menos de 32 caracteres.
- El token lleva solo el id (`sub`) y el rol. `GET /yo` lee el usuario de la
  base, no del token.
- El campo de la contraseña en el JSON se llama `contrasena` (sin ñ, igual que
  `dueno`). Mínimo 8 caracteres, máximo 200.
- El email se guarda en minúsculas y sin espacios alrededor.
- Email repetido en el registro: 409. Login incorrecto: 401 con el mismo
  mensaje falle el email o la contraseña.
- Rutas protegidas: `requerirSesion` responde 401 (sin token, mal formado,
  vencido o alterado). Para exigir un rol se agrega después
  `requerirRol("dueno")`, que responde 403. Todavía ninguna ruta lo usa.
- En la app, `cliente.ts` manda el token solo en los pedidos marcados como
  `protegida: true`. Si uno de esos responde 401, se borra el token y la app
  sigue como invitado.
- El rol se elige al registrarse y cualquiera puede elegir `dueno`: no hay
  verificación de que tenga un complejo.
- Los usuarios del seed tienen `hash-de-prueba` como hash, así que **no pueden
  iniciar sesión**. Para probar hay que registrar una cuenta nueva.
- En la app el token se guarda con `expo-secure-store` (cifrado). En la
  versión web, que no tiene SecureStore, va a `localStorage`.
- Las pantallas públicas siguen funcionando sin sesión. La cuenta se maneja
  desde la pestaña "Cuenta".

## Reservas (7 de octubre de 2026)

- Todas las rutas de `/reservas` piden token. Pueden reservar los dos roles.
- `POST /reservas` recibe `canchaId` e `inicio`. El `fin` no se recibe: sale
  del turno de la grilla. Si el pedido trae un `fin`, se ignora.
- El `inicio` tiene que ser exactamente un turno de la cancha ese día. Lo
  decide la misma función que arma `/horarios` (`turnosDeLaGrilla`, en
  `canchas.repositorio.ts`): hay una sola lógica de turnos.
- Respuestas de `POST /reservas`: 201 creada; 400 si el horario no es un turno
  de la cancha, si ya empezó o si es de una fecha pasada; 404 si la cancha no
  existe o está desactivada; 409 "Ese turno ya fue reservado".
- **La superposición la decide la base**, con la restricción
  `reservas_sin_superposicion`. El código no pregunta antes si el turno está
  libre: inserta, y si la base rechaza (código `23P01`) responde 409. Con dos
  pedidos simultáneos pasa uno solo.
- La reserva se devuelve con los datos de la cancha y el complejo, y con
  `empezada: true/false`, que calcula la base con su reloj. La app usa ese
  campo para separar próximas de anteriores, sin comparar horas.
- La reserva guarda en `reservas.precio` cuánto valía el turno al reservar
  (ver "Panel del dueño"). Es el precio que muestran "Mis reservas" y el panel.
- `GET /reservas/mias` incluye las canceladas y las de canchas que después se
  desactivaron. Vienen ordenadas de la más próxima a la más lejana.
- Cancelar (`PATCH /reservas/:id/cancelar`): solo reservas propias. Una ajena
  o inexistente responde el mismo 404. Cancelar una ya cancelada responde
  **200** (idempotente: tocar dos veces no da error). Si el turno ya empezó,
  409.
- **Pendiente:** no hay plazo mínimo de anticipación para cancelar. Se puede
  cancelar hasta un minuto antes del turno.
- Tope: un usuario puede tener hasta 5 reservas confirmadas futuras a la vez
  (ver "Panel del dueño").
- Una reserva cancelada libera el turno: vuelve a verse libre en `/horarios`
  y se puede reservar de nuevo. La fila cancelada queda guardada.
- En la app, "Mis reservas" es una pestaña propia ("Reservas").
- Reservar sin sesión: se abre el login por encima del detalle de la cancha y
  al terminar se vuelve atrás. El día y el turno siguen elegidos porque la
  pantalla nunca se cerró. Al volver se piden los turnos de nuevo; si el
  elegido ya no está libre, se avisa.
- Después de iniciar sesión hay que tocar "Reservar" otra vez: la reserva no
  se hace sola, siempre pasa por la confirmación.

## Panel del dueño (7 de octubre de 2026)

### Ajustes de reservas

- **Precio guardado.** `reservas.precio` guarda lo que valía el turno al
  reservar. Se copia de la cancha en el mismo `INSERT`. A las reservas
  anteriores a la migración se les puso el precio que tenía la cancha ese día.
- **Tope de 5 reservas confirmadas futuras por usuario**
  (`MAXIMO_RESERVAS_FUTURAS`, en `reservas.rutas.ts`). Al superarlo, 409 con
  un mensaje que lo explica. Cancelar una reserva, o que pase el turno, libera
  un lugar. Vale igual para jugadores y dueños.
- El tope se cuenta dentro de una transacción que primero bloquea la fila del
  usuario, para que dos pedidos simultáneos de la misma persona no pasen los
  dos.

### Cambios de esquema y migraciones

- Los scripts de `db/init/` solo corren al crear el volumen. Para una base
  que ya existe, los cambios van en `db/migraciones/`, numerados, y el mismo
  cambio se escribe también en `01_schema.sql`. Las migraciones se pueden
  correr más de una vez.
- Aplicar una migración (desde `sportturno-db`, en PowerShell):
  `Get-Content db\migraciones\001_precio_en_reservas.sql | docker exec -i sportturno-db psql -U sportturno -d sportturno`
- `001`: columna `reservas.precio`. `002`: reglas de `horarios_cancha`.
- **Pendiente:** no hay una tabla que registre qué migraciones se aplicaron.
  Con pocas alcanza con correrlas en orden; si crecen, conviene una
  herramienta de migraciones.

### Rutas y permisos

- Todo el panel está bajo `/dueno` y pasa por `requerirSesion` y
  `requerirRol("dueno")`, puestos una sola vez en `app.ts`: sin token 401,
  con cuenta de jugador 403.
- **Propiedad:** cada consulta del panel exige `dueno_id` = el del token. Lo
  de otro dueño responde 404, igual que si no existiera. El dueño nunca se
  lee del pedido: un `dueno_id` enviado por la app se descarta.
- Editar es `PUT` con todos los campos (los mismos que al crear). Activar o
  desactivar una cancha es `PATCH /dueno/canchas/:id/activa`.
- Los campos del panel van en camelCase (`cantidadJugadores`, `diaSemana`,
  `horaInicio`), igual que las respuestas. Desde la etapa de partidos también
  `POST /reservas` (`canchaId`): no queda ningún campo de entrada en
  snake_case.
- No hay rutas para borrar complejos ni canchas: una cancha se desactiva.
- Los complejos y canchas del seed son del "Dueño Demo", que no puede iniciar
  sesión: un dueño nuevo no los ve ni los puede editar, y nadie puede
  administrarlos desde la app.
- Cualquiera puede registrarse como dueño y publicar canchas; no hay
  verificación ni aprobación. **Pendiente** antes de abrirlo al público.

### Canchas y horarios

- **Desactivar una cancha no cancela sus reservas.** La saca de las pantallas
  públicas y nadie puede reservarla, pero las reservas futuras siguen en pie
  y el dueño y el jugador las siguen viendo. La respuesta trae
  `reservasFuturas` para avisarle al dueño cuántas son.
- Lo mismo al cambiar o borrar un horario: las reservas ya hechas no se
  tocan. Un turno de la grilla nueva que se cruce con una reserva vieja
  aparece ocupado.
- Horarios como texto `"HH:MM"`, en hora de Argentina. La hora de fin acepta
  `"24:00"`. Día de la semana: 0 = domingo.
- Dos horarios de la misma cancha y el mismo día no pueden superponerse: lo
  impide la base (`horarios_sin_superposicion`) y la API responde 409. Uno
  que termina a las 20:00 y otro que empieza a las 20:00 no se superponen.
- El horario tiene que alcanzar para al menos un turno completo (lo valida la
  API y también la base, con `horarios_turno_completo`).
- **Si el rango no es múltiplo de la duración, se acepta** y los minutos que
  sobran al final quedan sin usar (18:00–20:30 con turnos de 60 da dos
  turnos). La API devuelve `cantidadTurnos` y `minutosSobrantes`, y el
  formulario lo muestra antes de guardar.
- Un horario se carga para un día por vez. **Pendiente:** cargar el mismo
  horario para varios días de una sola vez.
- Precio como número, mayor que cero.

### App

- La pestaña "Mi complejo" solo aparece con una cuenta de dueño. Cada
  pantalla del panel se protege además con `SoloDueno`, por si alguien llega
  por un enlace.
- **Solo dos archivos importan la librería de mapa**, los dos en
  `src/componentes/mapa/`: `MapaCanchas` y `SelectorUbicacion`. Para migrar a
  Mapbox o Google Maps alcanza con reescribir esos dos.
- "Reservas de mis canchas" muestra un día por vez, de hoy a 14 días, con
  todas las canchas juntas. La API ya acepta filtrar por cancha, pero la app
  todavía no lo usa. **Pendiente:** ver días pasados.
- Del jugador el dueño ve el nombre y el teléfono (si lo cargó). Nunca el
  email.
- Al volver a una pantalla, las listas se piden de nuevo (incluidos el
  Listado y el Mapa): así lo que carga un dueño se ve sin cerrar la app.
  Mientras llega la respuesta se sigue mostrando lo anterior.

## Partidos, primera mitad (7 de octubre de 2026)

### Alcance

- Solo el modo `jugadores_sueltos`. No entran: `equipo_vs_equipo`, equipos,
  invitaciones, notificaciones, mapa de partidos ni división de pagos.
- El código de invitación se genera al crear el partido (lo hace la base),
  pero todavía no se usa ni se devuelve en la API.
- **Un partido privado hoy solo lo ve su creador.** La regla es "el creador y
  sus participantes", pero hasta que existan las invitaciones nadie más puede
  entrar. Para cualquier otro responde 404, igual que si no existiera.
- No hizo falta cambiar el esquema: alcanzaron las tablas `partidos` y
  `participantes_partido` tal como estaban. No hubo migración.

### Reglas

- `POST /partidos`: el creador queda anotado y cuenta dentro del cupo. Cupo
  entre 2 y 30 (`CUPO_MINIMO` y `CUPO_MAXIMO`, en `partidos.esquemas.ts`). Con
  cancha, el cupo no puede superar los jugadores de la cancha; si no viene,
  se usa el de la cancha. Sin cancha, el cupo es obligatorio.
- **Nivel:** la columna es texto libre; la API solo acepta `principiante`,
  `intermedio` o `avanzado` (o ninguno).
- La cancha elegida al crear es **tentativa**: no reserva nada, y no se
  exige que la hora coincida con un turno de esa cancha.
- **"Cancha por confirmar"** significa que el partido no tiene una reserva
  enlazada. La API devuelve `cancha` (la de la reserva, o la tentativa, o
  `null`) y `canchaConfirmada` (`true` solo si hay reserva).
- **Tope:** hasta 5 partidos creados, futuros y no cancelados, por usuario
  (`MAXIMO_PARTIDOS_CREADOS`, en `partidos.rutas.ts`). Al superarlo, 409.
- **Estados:** al llegar al cupo pasa a `completo`; si alguien se baja,
  vuelve a `abierto`. El listado público solo muestra los públicos, abiertos
  y que no empezaron. El detalle de uno público se puede seguir viendo
  aunque esté completo, cancelado o empezado.
- **Anotarse:** con cuenta, los dos roles. Dos veces, completo, cancelado o
  empezado responden 409 (el partido existe pero su estado no lo admite).
  Privado ajeno, 404. Responde 201 con el partido actualizado.
- **Bajarse:** borra la fila del participante y libera el lugar. **El
  creador no puede bajarse**: si no va a jugar, cancela el partido (409).
  No se puede con el partido empezado o cancelado.
- **Cancelar:** solo el creador (para otro, 404). Los participantes quedan
  registrados y el partido sale del listado público. En "Mis partidos" sigue
  apareciendo, marcado como cancelado (ver "Ajustes antes de la segunda
  mitad"). Cancelar uno ya cancelado responde 200. Uno empezado, 409.
- **Cancelar un partido no cancela su reserva.** El enlace se suelta y la
  reserva queda a nombre del creador, lista para usarla en otro partido.
- **Vincular una reserva** (solo el creador): tiene que ser suya, estar
  confirmada, ser de una cancha del mismo deporte, empezar exactamente a la
  hora del partido y, si hay cancha tentativa, ser de esa cancha. Una misma
  reserva no puede estar en dos partidos (lo garantiza además la base:
  `partidos.reserva_id` es UNIQUE). El cupo del partido tiene que entrar en
  la cancha de la reserva (ver "Ajustes antes de la segunda mitad").
- **Si el creador cancela la reserva enlazada**, el partido pierde el enlace
  y vuelve a "cancha por confirmar", conservando la cancha tentativa si la
  tenía. Se hace en la misma consulta que cancela la reserva.
- De los participantes y del creador solo se devuelve el nombre.
- `GET /partidos/:id` usa sesión **opcional** (`sesionOpcional`): con un
  token válido la respuesta trae `yo: { esCreador, anotado }`; sin token, o
  con uno vencido, se responde como a un invitado (`yo: null`), nunca 401.

### Cupo y concurrencia

- La base ya tenía el trigger `validar_cupo_partido`, que bloquea el partido
  y rechaza un confirmado de más. Se probó sin pasar por la API, con tres
  sesiones insertando a la vez: entró una sola.
- La API además bloquea la fila del partido (`FOR UPDATE`) al empezar cada
  cambio, cuenta, y responde "Partido completo" antes de llegar al error del
  trigger, que queda como última defensa.
- El estado `abierto`/`completo` se recalcula en la misma transacción que
  agrega o quita al participante: no puede quedar desfasado del conteo.

### App

- Pestaña "Partidos" con dos vistas: "Abiertos" (se ve sin cuenta) y "Mis
  partidos" (pide sesión; próximos y pasados).
- Crear, anotarse y vincular piden sesión; al terminar, el login vuelve a la
  misma pantalla.
- Al crear con cancha, la hora se elige entre los turnos libres de esa cancha
  ese día; sin cancha se escribe a mano.
- Con cuenta de dueño quedan seis pestañas. **Pendiente:** si resulta
  incómodo en el teléfono, mover "Mi complejo" adentro de "Cuenta".

### Pendientes

- **Cómo pasa un partido a `jugado`**: automático al pasar la fecha, o manual
  por el creador. Hoy un partido viejo queda `abierto` o `completo` para
  siempre (deja de listarse porque ya empezó). La base exige una reserva
  enlazada para marcarlo `jugado`.
- Invitaciones (link con código y por usuario): sin ellas un partido privado
  no sirve para jugar con otros.
- Plazo mínimo para bajarse de un partido.
- Avisar a los anotados cuando el creador cancela (notificaciones).
- Editar un partido (hora, cupo, cancha): hoy hay que cancelarlo y crear otro.
- Desvincular una reserva sin cancelarla.
- Partidos con cancha en el mapa.

## Ajustes antes de la segunda mitad de partidos (7 de octubre de 2026)

### Repositorio

- **Un solo repositorio Git**, en la carpeta `SportTurno`, para
  `sportturno-api`, `sportturno-app` y `sportturno-db`. Se borró el
  repositorio que la plantilla de Expo había creado dentro de la app (tenía
  solo su commit inicial). Rama `main`.
- Hay un `.gitignore` en la raíz con las reglas generales (`.env`,
  `node_modules`, carpetas de build) y cada proyecto conserva el suyo.
  `.env.example` sí se versiona.
- Lo que **sí** queda versionado a propósito: las credenciales de
  desarrollo de `docker-compose.yml` (`sportturno_dev`, y `admin` de
  pgAdmin) y la `DATABASE_URL` de ejemplo de `.env.example`. Son valores
  para la base local de cada máquina. **Pendiente** antes de publicar la app:
  la base real tiene que usar otras credenciales, que no estén en el
  repositorio.

### Cupo contra la cancha al vincular

- `POST /partidos/:id/reserva` rechaza con **409** si el cupo del partido
  supera los jugadores de la cancha de la reserva ("Esta cancha es para 10
  jugadores y tu partido tiene cupo para 14"). Cupo igual o menor se acepta.
  Las validaciones anteriores no cambiaron.
- Solo puede pasar con partidos creados sin cancha: con cancha tentativa el
  cupo ya se revisa al crear.
- Las reservas ahora traen `cancha.cantidadJugadores`. En "Vincular una
  reserva" las incompatibles se muestran apagadas, con el motivo.
- Como el cupo de un partido no se puede editar, quien queda en esa
  situación tiene que cancelar el partido y crear otro, o reservar una
  cancha más grande.

### Partidos cancelados

- `GET /partidos/mios` incluye los cancelados: los ve el creador y quienes
  estaban anotados al momento de cancelar. Quien se había bajado antes, o
  nunca participó, no los ve.
- En la app van en una sección propia, "Cancelados", debajo de próximos y
  pasados, con quién lo canceló.
- Siguen fuera del listado público y no admiten anotarse ni bajarse (409).
- **Detalle de un partido público cancelado, para un tercero: responde 200**
  y muestra que fue cancelado. Era visible para cualquiera mientras estuvo
  abierto, y quien lo tenía abierto o guardado entiende qué pasó en vez de
  ver "no existe". Uno privado sigue respondiendo 404 a quien no participa.
- Los cancelados quedan en "Mis partidos" para siempre. **Pendiente:**
  ocultarlos pasado un tiempo.
