-- Tasa mensual (%) por cuenta corriente.
-- Sirve para distinguir el crédito que damos a propósito y cobramos (tasa > 0)
-- del que no cobra interés (tasa = 0), y más adelante el costo del apalancamiento.
alter table public.clientes add column if not exists tasa_mensual numeric not null default 0;
