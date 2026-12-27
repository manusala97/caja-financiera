-- Perfil de condiciones por cliente (cupo, plazo, comision, endoso habitual, contexto)
create table if not exists public.cliente_perfil (
  cliente_id    bigint primary key references public.clientes(id) on delete cascade,
  tipo          text    not null default '',
  cupo_mensual  numeric not null default 0,
  plazo_dias    integer not null default 0,
  dia_habitual  text    not null default '',
  comision_pct  numeric not null default 0,
  comision_frec text    not null default '',
  endoso_pct    numeric,
  aguantamos    boolean not null default false,
  alias         text    not null default '',
  nota          text    not null default '',
  updated_at    timestamptz not null default now()
);
alter table public.cliente_perfil disable row level security;

alter table public.cliente_perfil add column if not exists tope_financiamiento numeric not null default 0;
