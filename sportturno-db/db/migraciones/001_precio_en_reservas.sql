-- =====================================================================
-- Migración 001: la reserva guarda cuánto valía el turno al reservar.
--
-- Para una base que YA existe. Una base nueva no la necesita: el mismo
-- cambio está en db/init/01_schema.sql.
-- Se puede correr más de una vez sin romper nada.
-- =====================================================================

BEGIN;

-- 1. La columna nace vacía, porque las reservas que ya existen no tienen precio.
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS precio NUMERIC(10,2);

-- 2. A las reservas viejas se les pone el precio que tiene HOY su cancha.
--    Es lo mejor que se puede saber: el precio de aquel momento no se guardó.
UPDATE reservas r
SET precio = c.precio
FROM canchas c
WHERE c.id = r.cancha_id
  AND r.precio IS NULL;

-- 3. Ya con todas las filas completas, la columna pasa a ser obligatoria.
ALTER TABLE reservas ALTER COLUMN precio SET NOT NULL;

ALTER TABLE reservas DROP CONSTRAINT IF EXISTS reservas_precio_check;
ALTER TABLE reservas ADD CONSTRAINT reservas_precio_check CHECK (precio >= 0);

COMMIT;
