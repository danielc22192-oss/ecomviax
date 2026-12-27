-- Etapa 3c de Logística: Shopify también indica si el cliente pidió reclamar en oficina (dirección o nota).
-- Solo se guarda el resultado; nunca el texto de la dirección.
alter table public.pedidos_shopify
  add column reclamar_oficina boolean not null default false,
  add column oficina_transportadora text;
