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
- En esta primera mitad el código de invitación se generaba pero no se usaba,
  y un partido privado solo lo veía su creador. Las dos cosas cambiaron con
  las invitaciones (ver "Partidos, segunda mitad: invitaciones").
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
- Invitaciones: hechas en la segunda mitad (por código y por usuario).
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

## Partidos, segunda mitad: invitaciones (8 de octubre de 2026)

### Alcance

- Entran: invitar por código, invitar a un usuario registrado, aceptar o
  rechazar, "Mis invitaciones" y sacar a un participante.
- No entran: invitar a un equipo, equipos, "busco rival", notificaciones,
  marcar "jugado", editar partidos, mapa de partidos ni pagos.
- **No hubo cambios de esquema.** Alcanzaron `partidos.codigo_invitacion` y
  los estados `invitado` / `confirmado` / `rechazado` de
  `participantes_partido`.

### Reglas

- **Solo el creador invita**, saca participantes, ve el código y lo cambia.
  Para cualquier otro esas rutas responden **404** ("Partido no
  encontrado"), sea el partido público o privado: es lo mismo que ya hacían
  cancelar y vincular.
- **Solo los `confirmado` ocupan lugar.** Un `invitado` no cuenta para el
  cupo hasta que acepta.
- **Invitar por usuario** deja a la persona en `invitado`. No se puede
  invitar a uno mismo (400), a alguien ya anotado (409) ni dos veces (409).
  Con el partido cancelado, completo o empezado, 409. Hasta 20 invitaciones
  sin responder por partido (`MAXIMO_INVITACIONES_PENDIENTES`).
- **Aceptar** pasa a `confirmado` si queda lugar; si el partido se completó
  mientras tanto, 409 y la invitación sigue pendiente. **Rechazar** pasa a
  `rechazado`.
- En un partido público, un invitado también puede tocar "Anotarme": es lo
  mismo que aceptar.
- **El código anota directo como `confirmado`**, sin invitación previa y sin
  importar si el partido es público o privado. Con el partido completo,
  cancelado o empezado, 409. Quien ya estaba anotado recibe el partido (200),
  no un error.
- **Quién ve un partido privado:** el creador, los `confirmado` y los
  `invitado`. Un `rechazado` o un tercero, 404.
- **Qué ve cada uno en el detalle:** todos ven los nombres de los
  confirmados. El creador ve además el id de cada uno (lo necesita para
  sacarlo) y la lista de invitados sin responder. Los rechazados no se
  muestran.
- **Buscar usuarios** (`GET /usuarios/buscar?q=`): devuelve solo `id` y
  `nombre`, con 3 letras como mínimo, 10 resultados como máximo y sin quien
  busca. Los comodines `%` y `_` se buscan como letras comunes. Cualquier
  persona con cuenta puede buscar por nombre a cualquier otra.
- `GET /invitaciones/mias`: invitaciones sin responder a partidos futuros y
  no cancelados. Uno que se completó sigue apareciendo, marcado completo.

### Sacar a un participante

- El creador puede sacar a un `confirmado` (nunca a sí mismo). Queda en
  estado **`rechazado`**.
- **Un `rechazado` no puede volver por su cuenta**: ni con "Anotarme" (409)
  ni con el código (404, el mismo mensaje que un código que no existe). Para
  que vuelva, el creador lo tiene que **invitar de nuevo**. Cambiar el código
  no hace falta.
- **Efecto secundario conocido:** la base no distingue "rechacé la
  invitación" de "me sacaron". Quien rechazó por su cuenta tampoco puede
  entrar después sin que lo vuelvan a invitar. Para separarlos haría falta un
  estado nuevo (con migración).
- Quien **se baja solo** no queda `rechazado` (se borra su fila): puede
  volver a anotarse o entrar con el código.
- No se puede retirar una invitación pendiente: solo se saca a confirmados.
  **Pendiente.**

### Código de invitación

- 10 caracteres hexadecimales (más de un billón de combinaciones), únicos:
  lo exige la base. Se mantuvo el formato.
- **Lo genera la API con `crypto.randomBytes`**, al crear el partido y al
  cambiarlo. El valor por defecto de la base (`md5(random())`) queda solo
  como respaldo: no es una fuente segura.
- Solo se devuelve al creador, en `GET /partidos/:id/codigo`. No aparece en
  ninguna otra respuesta.
- Se acepta en mayúsculas o minúsculas, y con espacios alrededor.
- **Cambiar el código** (`.../codigo/regenerar`) hace que el anterior deje de
  servir en el acto. Los que ya entraron siguen anotados.
- Un código que no existe, uno mal escrito y uno que esa persona no puede
  usar responden lo mismo: 404 "El código no es válido".

### Límite de intentos

- `POST /partidos/codigo/entrar` cuenta los intentos **fallidos** (código
  que no sirve): 5 por usuario y 20 por IP cada 15 minutos. Pasado el
  límite responde **429**, aunque el código siguiente sea bueno.
- "Partido completo" o "cancelado" no cuentan como fallo: el código era
  válido.
- Es un contador hecho a mano, **en memoria** (`middlewares/intentos.ts`),
  sin librerías. Límites conocidos, **pendientes** antes de publicar:
  se pierde al reiniciar la API; no sirve con más de una copia de la API
  corriendo; y detrás de un proxy hay que configurar `trust proxy` en
  Express para que la IP sea la del usuario y no la del proxy.

### Cupo y concurrencia

- Aceptar una invitación y entrar con el código pasan por el mismo camino
  que "Anotarme": bloquean el partido, cuentan, confirman y recalculan el
  estado, todo en una transacción.
- El trigger de la base también revisa el cupo cuando una fila pasa de
  `invitado` a `confirmado` (es un UPDATE, no un alta). Se probó sin la API,
  con tres sesiones aceptando a la vez: entró una sola.

### App

- En el detalle, el creador tiene "Invitar" (compartir el código con el menú
  del teléfono, o buscar un jugador), "Cambiar el código de invitación" y un
  botón "Sacar" junto a cada jugador.
- "Tengo un código" está en la pestaña Partidos. Sin sesión pide iniciar
  sesión y vuelve.
- "Invitaciones" es la tercera vista de la pestaña Partidos. El número de
  pendientes aparece sobre el ícono de la pestaña y en el título de la vista.
- Las invitaciones se piden al abrir la app, al volver a ella desde otra y al
  entrar a la vista.
- **Límite conocido:** no hay notificaciones. La persona se entera de una
  invitación recién cuando abre la app.

### Pendientes

- **Abrir un enlace desde WhatsApp (deep link).** Hoy el código se pega a
  mano. Qué haría falta:
  - *En la app:* que "Tengo un código" lea el código de la dirección
    (`/partido/codigo?codigo=...`) y lo complete solo. Con Expo Router la
    ruta ya existe; falta leer el parámetro.
  - *En Expo Go:* los enlaces son del tipo `exp://IP:8081/--/partido/codigo`
    y cambian con cada red. Sirven para probar, no para compartir, y
    WhatsApp no los muestra como enlace.
  - *En una versión publicada:* el esquema propio (`sportturnoapp://`, ya
    declarado en `app.json`) abre la app, pero WhatsApp tampoco lo convierte
    en enlace tocable. Para un enlace `https://` hace falta un dominio
    propio con los archivos de verificación (`apple-app-site-association`
    para iOS y `assetlinks.json` para Android), declararlo en `app.json`
    (`associatedDomains` e `intentFilters`) y una compilación propia de la
    app (no funciona en Expo Go). Además, una página web en ese dominio para
    quien todavía no tiene la app instalada.
- Notificaciones cuando te invitan, cuando aceptan o cuando te sacan.
- Distinguir "rechazó" de "lo sacaron" (ver arriba).
- Retirar una invitación pendiente.
- Que el creador vea quién rechazó.
- Límite de intentos compartido y persistente (ver arriba).

## Equipos y "busco rival" (8 de octubre de 2026)

### Alcance

- Entran: crear equipos, invitar jugadores (aceptan o rechazan), publicar
  "busco rival", desafiar, aceptar un desafío, y anotarse cada uno con su
  equipo.
- No entran: invitar a un equipo entero a un partido privado, cerrar o
  renombrar equipos, notificaciones, rankings, marcar "jugado", editar
  partidos, mapa de partidos ni pagos.

### Cambios de esquema (migración 003)

- **Tabla nueva `desafios`**: partido, equipo y estado (`pendiente`,
  `aceptado`, `rechazado`, `retirado`). A lo sumo una fila por equipo y por
  partido, y a lo sumo **un desafío aceptado por partido** (índice único).
- **Regla en `partidos`** (`partidos_entre_equipos`): un partido entre
  equipos tiene que tener equipo local, cupo par y un rival distinto del
  local.
- **El trigger de cupo (`validar_cupo_partido`) ahora también limita la
  mitad de cada equipo.** En un partido entre equipos rechaza a un jugador
  que no entra por uno de los dos equipos, y a uno que supera la mitad del
  cupo de su equipo. El cupo total sigue como antes.
- Un índice en `miembros_equipo(usuario_id)`, para listar "mis equipos".
- Aplicar: `Get-Content db\migraciones\003_equipos_y_desafios.sql | docker exec -i sportturno-db psql -U sportturno -d sportturno`

### Equipos

- **El capitán es quien creó el equipo**, y no cambia. Solo él invita, saca
  jugadores, publica "busco rival" y desafía. Para cualquier otro esas
  acciones responden **404**.
- Un equipo es de un solo deporte, que no se puede cambiar.
- Miembros con tres estados: `invitado`, `aceptado` y `rechazado`. Las
  reglas de invitación son las mismas que en los partidos: no a uno mismo
  (400), no dos veces (409), y quien había rechazado vuelve a `invitado`.
- **Quién ve un equipo:** sus miembros y sus invitados pendientes. Para
  cualquier otro, 404. De cada jugador se muestra solo el nombre; el capitán
  ve además los ids (para poder sacarlos) y los invitados sin responder.
- **Sacar a un miembro** lo deja `rechazado`: para volver, el capitán lo
  invita de nuevo. **Salirse** borra la fila: puede volver si lo invitan.
- **El capitán no puede salirse.** Cerrar un equipo queda fuera de esta
  etapa.
- **Quien deja un equipo (se va o lo sacan) se baja solo de los partidos por
  jugarse** en los que estaba anotado con ese equipo.
- Topes, en constantes de `equipos.rutas.ts`: 5 equipos creados por usuario,
  20 miembros por equipo y 20 invitaciones sin responder por equipo.

### "Busco rival"

- Es un partido con modo `equipo_vs_equipo`, creado con el mismo
  `POST /partidos`. Lo publica el capitán con uno de sus equipos, del mismo
  deporte. **Siempre es público.**
- **`cupoMaximo` es el TOTAL de jugadores y tiene que ser par**: cada equipo
  aporta la mitad. Lo valida la API (400) y también la base. Con cancha, el
  total no puede superar los jugadores de la cancha.
- **No anota a nadie al crearlo.** El capitán se anota después, como
  cualquier jugador de su equipo. Si lo hace, no puede bajarse (es quien
  creó el partido): si no juega, lo cancela.
- `GET /partidos` tiene un filtro `modo`. **Sin `modo` devuelve los de
  jugadores sueltos**, que es lo que devolvía antes: nada de lo anterior
  cambia. Con `modo=equipo_vs_equipo` devuelve los abiertos, tengan o no
  rival todavía.
- **Un equipo no puede tener dos partidos a la misma hora** (como local o
  como rival; los cancelados no cuentan). Se revisa al publicar, al desafiar
  y al aceptar. Solo se compara la hora exacta de inicio.
- En este modo **no aplican** el código de invitación, la invitación por
  usuario, "entrar con código" ni "sacar a un participante": responden 409
  ("Este partido se juega entre equipos: entrá con tu equipo").
- Vincular una reserva y cancelar funcionan igual que antes. La regla de
  cupo contra la cancha usa el cupo total. Al cancelar, los desafíos
  pendientes pasan a rechazados.

### Desafíos: cómo se acepta (decisión que estaba abierta)

- **El capitán de otro equipo desafía; el capitán local elige uno.** No hay
  aceptación automática ni "el primero que llega": el capitán que publicó ve
  todos los desafíos y decide contra quién juega.
- Al aceptar uno, **ese equipo queda como rival y los demás desafíos
  pendientes pasan a `rechazado`**.
- Dos aceptaciones a la vez (del mismo desafío o de dos distintos): gana una
  y la otra recibe 409. Lo garantiza el bloqueo del partido y, como última
  defensa, el índice único de la base.
- Un equipo no puede desafiar dos veces el mismo partido mientras su desafío
  esté pendiente o aceptado (409). Si lo retiró, o se lo rechazaron, **puede
  volver a desafiar** (se reutiliza la misma fila).
- Hasta 10 desafíos sin responder por partido (`MAXIMO_DESAFIOS_PENDIENTES`).
- El capitán que desafió puede retirarlo mientras esté pendiente. El capitán
  local puede rechazarlo.
- **Si el rival se retira** (lo decide su capitán): el partido vuelve a
  "buscando rival" y **se saca a los jugadores de ese equipo que estaban
  anotados**. Los del equipo local quedan como estaban, y el equipo puede
  recibir nuevos desafíos.

### Cómo se asignan los jugadores de cada equipo (decisión que estaba abierta)

- **Cada jugador se anota solo, con su equipo.** Nadie queda anotado
  automáticamente y el capitán no elige quién juega: se anotan los primeros
  que lo hacen, hasta completar la mitad del cupo.
- Solo pueden anotarse los miembros `aceptado` del equipo local o del rival.
  Cada participante queda registrado con el equipo por el que juega.
- Mientras no hay rival, solo se anotan los del equipo local.
- **Cada equipo aporta como máximo la mitad del cupo.** Lo impone la base (el
  trigger), no solo la API.
- Quien es miembro de los dos equipos juega para el **local**.
- El partido pasa a `completo` cuando los dos equipos completaron su mitad;
  si alguien se baja, vuelve a `abierto`.
- "Mis partidos" incluye los partidos en los que juega uno de mis equipos,
  aunque todavía no me haya anotado.

### App

- No se agregaron pestañas. La pestaña Partidos tiene cuatro vistas:
  Abiertos (con un selector "Jugadores sueltos / Buscan rival"), Mis
  partidos, Equipos e Invitaciones.
- "Invitaciones" junta las de partidos y las de equipos, y el número sobre
  la pestaña cuenta las dos.
- "Buscar rival" se abre desde el detalle del equipo y usa el mismo
  formulario que "Crear partido".
- La búsqueda de jugadores es un componente compartido
  (`BuscadorDeJugadores`) entre invitar a un partido e invitar a un equipo.

### Pendientes

- **Cerrar un equipo** y traspasar la capitanía (hoy el capitán no puede
  irse ni dejar a otro a cargo).
- Renombrar un equipo.
- Notificaciones: te invitan a un equipo, desafían a tu partido, aceptan o
  rechazan tu desafío, el rival se retira.
- Que el capitán elija quién juega cuando el equipo tiene más jugadores que
  lugares.
- Invitar a un equipo entero a un partido privado.
- Dos partidos de un mismo equipo que se superponen sin empezar a la misma
  hora no se detectan.
- Los jugadores de un equipo no reciben aviso de que su equipo tiene un
  partido: lo ven en "Mis partidos".
