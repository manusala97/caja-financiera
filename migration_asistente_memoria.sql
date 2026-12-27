-- Memoria permanente del asistente IA (lo que Manu le va enseñando)
create table if not exists public.asistente_memoria (
  id         bigserial primary key,
  texto      text not null,
  tema       text not null default '',
  created_at timestamptz not null default now()
);
alter table public.asistente_memoria disable row level security;
