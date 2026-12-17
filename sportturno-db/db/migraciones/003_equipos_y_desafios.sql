-- =====================================================================
-- Migración 003: partidos entre equipos ("busco rival").
--   a) Tabla nueva "desafios": un equipo le propone jugar a otro.
--   b) Reglas de un partido entre equipos, en la tabla partidos.
--   c) El trigger de cupo ahora también limita la MITAD de cada equipo.
--   d) Un índice para buscar los equipos de un usuario.
--
-- Para una base que YA existe. Una base nueva no la necesita: el mismo
-- cambio está en db/init/01_schema.sql.
-- Se puede correr más de una vez sin romper nada.
-- =====================================================================

BEGIN;

-- a) DESAFÍOS
-- Un equipo desafía a un partido que busca rival. El capitán local acepta uno.
--   pendiente -> aceptado | rechazado | retirado
CREATE TABLE IF NOT EXISTS desafios (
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
CREATE UNIQUE INDEX IF NOT EXISTS desafios_un_aceptado_por_partido
    ON desafios (partido_id)
    WHERE estado = 'aceptado';

-- b) Un partido entre equipos necesita equipo local, cupo par (cada equipo
--    aporta la mitad) y un rival distinto del local.
ALTER TABLE partidos DROP CONSTRAINT IF EXISTS partidos_entre_equipos;
ALTER TABLE partidos ADD CONSTRAINT partidos_entre_equipos
    CHECK (
        modo <> 'equipo_vs_equipo'
        OR (
            equipo_local_id IS NOT NULL
            AND cupo_maximo % 2 = 0
            AND equipo_rival_id IS DISTINCT FROM equipo_local_id
        )
    );

-- d) Para listar rápido "mis equipos"
CREATE INDEX IF NOT EXISTS idx_miembros_equipo_usuario ON miembros_equipo (usuario_id);

-- c) Control de cupo: nunca más confirmados que cupo_maximo y, en un partido
--    entre equipos, nunca más confirmados de un equipo que la mitad del cupo.
--    El FOR UPDATE bloquea el partido, así que si dos personas intentan
--    entrar al último lugar a la vez, la segunda espera y es rechazada.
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

COMMIT;
