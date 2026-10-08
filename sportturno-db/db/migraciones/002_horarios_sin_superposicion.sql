-- =====================================================================
-- Migración 002: reglas de horarios_cancha garantizadas por la base.
--   a) Dos horarios de la misma cancha y el mismo día no se superponen.
--   b) Cada horario alcanza para al menos un turno completo.
--
-- Para una base que YA existe. Una base nueva no la necesita: el mismo
-- cambio está en db/init/01_schema.sql.
-- Se puede correr más de una vez sin romper nada.
--
-- Si falla con "conflicting key value violates exclusion constraint" es
-- porque ya hay horarios superpuestos cargados: hay que corregirlos a mano
-- y volver a correrla. Como va en una transacción, si falla no cambia nada.
-- =====================================================================

BEGIN;

-- PostgreSQL trae rangos de fechas y de números, pero no de horas: se crea uno.
-- (CREATE TYPE no tiene "IF NOT EXISTS", por eso el bloque DO.)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'rango_horas') THEN
        CREATE TYPE rango_horas AS RANGE (subtype = time);
    END IF;
END
$$;

ALTER TABLE horarios_cancha DROP CONSTRAINT IF EXISTS horarios_turno_completo;
ALTER TABLE horarios_cancha ADD CONSTRAINT horarios_turno_completo
    CHECK (hora_fin - hora_inicio >= duracion_turno_min * interval '1 minute');

-- Misma idea que reservas_sin_superposicion: la base rechaza la fila si ya
-- hay otra de la misma cancha y el mismo día cuyo rango de horas se cruza.
-- Un horario que termina a las 20:00 y otro que empieza a las 20:00 NO se
-- cruzan: el rango no incluye la hora de fin.
ALTER TABLE horarios_cancha DROP CONSTRAINT IF EXISTS horarios_sin_superposicion;
ALTER TABLE horarios_cancha ADD CONSTRAINT horarios_sin_superposicion
    EXCLUDE USING GIST (
        cancha_id  WITH =,
        dia_semana WITH =,
        rango_horas(hora_inicio, hora_fin) WITH &&
    );

COMMIT;
