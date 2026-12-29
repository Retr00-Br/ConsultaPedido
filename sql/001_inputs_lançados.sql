create table if not exists public.inputs_lancados (
  id uuid primary key default gen_random_uuid(),
  data_busca date not null default current_date,
  pedido text not null,
  nota text not null,
  rua_pallet text,
  observacoes text not null,
  possui_canhoto text not null,
  voltar_estoque text not null,
  payload_cifrado text, -- opcional: snapshot cifrado se quiser auditar
  created_at timestamptz not null default now()
);

create index if not exists idx_inputs_data_busca on public.inputs_lancados (data_busca desc);
create index if not exists idx_inputs_pedido_nota on public.inputs_lancados (pedido, nota);