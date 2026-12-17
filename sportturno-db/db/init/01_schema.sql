-- =====================================================================
-- SportTurno - Esquema del MVP (PostgreSQL 16 + PostGIS)
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS btree_gist;  -- necesaria para evitar reservas superpuestas

-- ---------------------------------------------------------------------
-- USUARIOS
-- ---------------------------------------------------------------------
CREATE TABLE usuarios (
    id             INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre         TEXT        NOT NULL,
    email          TEXT        NOT NULL UNIQUE,
    password_hash  TEXT        NOT NULL,
    rol            TEXT        NOT NULL DEFAULT 'jugador'
                   CHECK (rol IN ('jugador', 'dueno')),
    telefono       TEXT,
    creado_en      TIMESTAMP   NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- COMPLEJOS Y CANCHAS
-- ---------------------------------------------------------------------
CREATE TABLE complejos (
    id         INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dueno_id   INT              NOT NULL REFERENCES usuarios(id),
    nombre     TEXT             NOT NULL,
    direccion  TEXT             NOT NULL,
    latitud    DOUBLE PRECISION NOT NULL CHECK (latitud  BETWEEN -90  AND 90),
    longitud   DOUBLE PRECISION NOT NULL CHECK (longitud BETWEEN -180 AND 180),
    telefono   TEXT,
    creado_en  TIMESTAMP        NOT NULL DEFAULT now()
);

-- Índice geográfico para consultas tipo "canchas a menos de X km"
CREATE INDEX idx_complejos_ubicacion
    ON complejos
    USING GIST (geography(ST_SetSRID(ST_MakePoint(longitud, latitud), 4326)));

CREATE TABLE canchas (
    id                  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    complejo_id         INT     NOT NULL REFERENCES complejos(id) ON DELETE CASCADE,
    nombre              TEXT    NOT NULL,
    deporte             TEXT    NOT NULL CHECK (deporte IN ('futbol', 'padel')),
    -- Cantidad TOTAL de jugadores de la cancha (ej: fútbol 5 = 10, pádel = 4)
    cantidad_jugadores  INT     NOT NULL CHECK (cantidad_jugadores > 0),
    precio              NUMERIC(10,2) NOT NULL CHECK (precio >= 0),
    activa              BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX idx_canchas_complejo ON canchas(complejo_id);
CREATE INDEX idx_canchas_deporte  ON canchas(deporte);

-- PostgreSQL trae rangos de fechas y de números, pero no de horas: se crea uno
-- para poder impedir horarios superpuestos.
CREATE TYPE rango_horas AS RANGE (subtype = time);

CREATE TABLE horarios_cancha (
    id                 INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cancha_id          INT  NOT NULL REFERENCES canchas(id) ON DELETE CASCADE,
    dia_semana         INT  NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),  -- 0 = domingo
    hora_inicio        TIME NOT NULL,
    hora_fin           TIME NOT NULL,
    duracion_turno_min INT  NOT NULL DEFAULT 60 CHECK (duracion_turno_min > 0),
    CHECK (hora_fin > hora_inicio),
    -- El horario tiene que alcanzar para al menos un turno completo
    CONSTRAINT horarios_turno_completo
        CHECK (hora_fin - hora_inicio >= duracion_turno_min * interval '1 minute'),
    -- Impide que una misma cancha tenga, el mismo día, dos horarios superpuestos.
    -- El rango no incluye la hora de fin: 18–20 y 20–22 no se cruzan.
    CONSTRAINT horarios_sin_superposicion
        EXCLUDE USING GIST (
            cancha_id  WITH =,
            dia_semana WITH =,
            rango_horas(hora_inicio, hora_fin) WITH &&
        )
);

-- ---------------------------------------------------------------------
-- RESERVAS
-- ---------------------------------------------------------------------
CREATE TABLE reservas (
    id          INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cancha_id   INT       NOT NULL REFERENCES canchas(id),
    usuario_id  INT       NOT NULL REFERENCES usuarios(id),
    inicio      TIMESTAMP NOT NULL,
    fin         TIMESTAMP NOT NULL,
    estado      TEXT      NOT NULL DEFAULT 'confirmada'
                CHECK (estado IN ('confirmada', 'cancelada')),
    creado_en   TIMESTAMP NOT NULL DEFAULT now(),
    -- Cuánto valía el turno al reservar. Se guarda porque el precio de la
    -- cancha puede cambiar después.
    precio      NUMERIC(10,2) NOT NULL CHECK (precio >= 0),
    CHECK (fin > inicio),
    -- Impide que una misma cancha tenga dos reservas confirmadas superpuestas
    CONSTRAINT reservas_sin_superposicion
        EXCLUDE USING GIST (
            cancha_id WITH =,
            tsrange(inicio, fin) WITH &&
        ) WHERE (estado = 'confirmada')
);

CREATE INDEX idx_reservas_usuario ON reservas(usuario_id);

-- ---------------------------------------------------------------------
-- EQUIPOS
-- ---------------------------------------------------------------------
CREATE TABLE equipos (
    id          INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre      TEXT      NOT NULL,
    deporte     TEXT      NOT NULL CHECK (deporte IN ('futbol', 'padel')),
    creador_id  INT       NOT NULL REFERENCES usuarios(id),
    creado_en   TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE miembros_equipo (
    equipo_id   INT  NOT NULL REFERENCES equipos(id)  ON DELETE CASCADE,
    usuario_id  INT  NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    estado      TEXT NOT NULL DEFAULT 'invitado'
                CHECK (estado IN ('invitado', 'aceptado', 'rechazado')),
    PRIMARY KEY (equipo_id, usuario_id)
);

-- Para listar rápido "mis equipos"
CREATE INDEX idx_miembros_equipo_usuario ON miembros_equipo (usuario_id);

-- ---------------------------------------------------------------------
-- PARTIDOS (privados o públicos)
-- Opción B: el partido puede existir ANTES de tener la cancha reservada.
--   - reserva_id IS NULL      -> todavía sin cancha confirmada
--   - cancha_tentativa_id     -> cancha que el creador tiene en mente (opcional)
-- ---------------------------------------------------------------------
CREATE TABLE partidos (
    id                   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    creador_id           INT       NOT NULL REFERENCES usuarios(id),
    deporte              TEXT      NOT NULL CHECK (deporte IN ('futbol', 'padel')),
    modo                 TEXT      NOT NULL DEFAULT 'jugadores_sueltos'
                         CHECK (modo IN ('jugadores_sueltos', 'equipo_vs_equipo')),
    visibilidad          TEXT      NOT NULL DEFAULT 'privado'
                         CHECK (visibilidad IN ('publico', 'privado')),
    fecha_hora           TIMESTAMP NOT NULL,
    cupo_maximo          INT       NOT NULL CHECK (cupo_maximo > 0),
    nivel                TEXT,
    descripcion          TEXT,
    cancha_tentativa_id  INT       REFERENCES canchas(id),
    reserva_id           INT       UNIQUE REFERENCES reservas(id),
    equipo_local_id      INT       REFERENCES equipos(id),
    equipo_rival_id      INT       REFERENCES equipos(id),
    estado               TEXT      NOT NULL DEFAULT 'abierto'
                         CHECK (estado IN ('abierto', 'completo', 'cancelado', 'jugado')),
    codigo_invitacion    TEXT      NOT NULL UNIQUE
                         DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 10),
    creado_en            TIMESTAMP NOT NULL DEFAULT now(),
    -- Un partido solo puede marcarse como jugado si tuvo cancha reservada
    CHECK (estado <> 'jugado' OR reserva_id IS NOT NULL),
    -- Un partido entre equipos necesita equipo local, cupo par (cada equipo
    -- aporta la mitad) y un rival distinto del local.
    CONSTRAINT partidos_entre_equipos
        CHECK (
            modo <> 'equipo_vs_equipo'
            OR (
                equipo_local_id IS NOT NULL
                AND cupo_maximo % 2 = 0
                AND equipo_rival_id IS DISTINCT FROM equipo_local_id
            )
        )
);

CREATE INDEX idx_partidos_publicos
    ON partidos(fecha_hora)
    WHERE visibilidad = 'publico' AND estado = 'abierto';

CREATE TABLE participantes_partido (
    partido_id  INT  NOT NULL REFERENCES partidos(id) ON DELETE CASCADE,
    usuario_id  INT  NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    estado      TEXT NOT NULL DEFAULT 'confirmado'
                CHECK (estado IN ('invitado', 'confirmado', 'rechazado')),
    equipo_id   INT  REFERENCES equipos(id),
    creado_en   TIMESTAMP NOT NULL DEFAULT now(),
    PRIMARY KEY (partido_id, usuario_id)
);

-- ---------------------------------------------------------------------
-- DESAFÍOS ("busco rival")
-- Un equipo desafía a un partido que busca rival. El capitán local acepta uno.
--   pendiente -> aceptado | rechazado | retirado
-- ---------------------------------------------------------------------
CREATE TABLE desafios (
    id          INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    partido_id  INT       NOT NULL REFERENCES partidos(id) ON DELETE CASCADE,
    equipo_id   INT       NOT NULL REFERENCES equipos(id)  ON DELETE CASCADE,
    estado      TEXT      NOT NULL DEFAULT 'pendiente'
                CHECK (estado IN ('pendiente', 'aceptado', 'rechazado', 'retirado')),
    creado_en   TIMESTAMP NOT NULL DEFAULT now(),
    -- Un equipo tiene a lo sumo un desafío por partido
    UNIQUE (partido_id, equipo_id)
);

-- Un partido tiene a lo sumo UN desafío aceptado. Si dos se aceptan a la vez,
-- la base deja pasar uno solo.
CREATE UNIQUE INDEX desafios_un_aceptado_por_partido
    ON desafios (partido_id)
    WHERE estado = 'aceptado';

-- ---------------------------------------------------------------------
-- Control de cupo: nunca más confirmados que cupo_maximo y, en un partido
-- entre equipos, nunca más confirmados de un equipo que la mitad del cupo.
-- El FOR UPDATE bloquea el partido, así que si dos personas intentan
-- entrar al último lugar a la vez, la segunda espera y es rechazada.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION validar_cupo_partido() RETURNS trigger AS $$
DECLARE
    v_cupo        INT;
    v_modo        TEXT;
    v_local       INT;
    v_rival       INT;
    v_confirmados INT;
BEGIN
    IF NEW.estado = 'confirmado' THEN
        SELECT cupo_maximo, modo, equipo_local_id, equipo_rival_id
        INTO v_cupo, v_modo, v_local, v_rival
        FROM partidos
        WHERE id = NEW.partido_id
        FOR UPDATE;

        SELECT count(*) INTO v_confirmados
        FROM participantes_partido
        WHERE partido_id = NEW.partido_id
          AND estado = 'confirmado'
          AND usuario_id <> NEW.usuario_id;

        IF v_confirmados >= v_cupo THEN
            RAISE EXCEPTION 'El partido ya completó su cupo';
        END IF;

        IF v_modo = 'equipo_vs_equipo' THEN
            -- Cada jugador entra por uno de los dos equipos del partido.
            IF NEW.equipo_id IS NULL
               OR (NEW.equipo_id IS DISTINCT FROM v_local AND NEW.equipo_id IS DISTINCT FROM v_rival) THEN
                RAISE EXCEPTION 'El jugador tiene que anotarse con uno de los dos equipos del partido'
                    USING ERRCODE = 'ST003';
            END IF;

            SELECT count(*) INTO v_confirmados
            FROM participantes_partido
            WHERE partido_id = NEW.partido_id
              AND estado = 'confirmado'
              AND equipo_id = NEW.equipo_id
              AND usuario_id <> NEW.usuario_id;

            IF v_confirmados >= v_cupo / 2 THEN
                RAISE EXCEPTION 'El equipo ya completó su mitad del cupo'
                    USING ERRCODE = 'ST002';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validar_cupo_partido
    BEFORE INSERT OR UPDATE ON participantes_partido
    FOR EACH ROW EXECUTE FUNCTION validar_cupo_partido();
