-- Migración: conexión con Control de cupones
-- Los movimientos que trae Control de cupones llevan una referencia única (ref_externa), por ejemplo
--   cupones:<id del ticket>:local  → CC LA FORTALEZA POSNET (le debemos)
--   cupones:<id del ticket>:prov   → CC PROVEEDOR POSNET (nos debe)
-- Así cada ticket entra una sola vez, se actualiza si cambia el % y se borra si el ticket se elimina.
-- Los movimientos cargados a mano no tienen ref_externa (queda vacía) y la sincronización no los toca.

ALTER TABLE movimientos_cc
ADD COLUMN IF NOT EXISTS ref_externa text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_movimientos_cc_ref_externa ON movimientos_cc(ref_externa);
