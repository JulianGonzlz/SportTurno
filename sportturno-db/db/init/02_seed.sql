-- =====================================================================
-- Datos de PRUEBA (ficticios) para desarrollo local.
-- Las coordenadas están alrededor del centro de Olavarría, pero los
-- complejos NO son reales. Reemplazalos cuando cargues canchas reales.
-- =====================================================================

INSERT INTO usuarios (nombre, email, password_hash, rol, telefono) VALUES
  ('Dueño Demo',   'dueno@demo.com',   'hash-de-prueba', 'dueno',   '2284000000'),
  ('Jugador Demo', 'jugador@demo.com', 'hash-de-prueba', 'jugador', '2284111111');

INSERT INTO complejos (dueno_id, nombre, direccion, latitud, longitud, telefono) VALUES
  (1, 'Complejo Demo Centro', 'Calle Ficticia 100, Olavarría', -36.8927, -60.3225, '2284000001'),
  (1, 'Complejo Demo Norte',  'Calle Ficticia 200, Olavarría', -36.8800, -60.3200, '2284000002');

INSERT INTO canchas (complejo_id, nombre, deporte, cantidad_jugadores, precio) VALUES
  (1, 'Cancha 1 - Fútbol 5', 'futbol', 10, 20000),
  (1, 'Cancha 2 - Fútbol 7', 'futbol', 14, 28000),
  (2, 'Cancha 1 - Pádel',    'padel',   4, 16000);

-- Horarios: lunes a sábado (1 a 6), de 18:00 a 23:00, turnos de 60 minutos
INSERT INTO horarios_cancha (cancha_id, dia_semana, hora_inicio, hora_fin, duracion_turno_min)
SELECT c.id, d, '18:00', '23:00', 60
FROM canchas c, generate_series(1, 6) AS d;
