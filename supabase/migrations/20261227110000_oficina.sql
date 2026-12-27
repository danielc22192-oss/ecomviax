-- Etapa 3b de Logística: el cliente pidió reclamar en oficina (detectado en la dirección de Dropi con reglas fijas).
-- Solo se guarda el resultado; nunca el texto de la dirección.
alter table public.pedidos
  add column reclamar_oficina boolean,
  add column oficina_transportadora text,
  add column oficina_revisada_en timestamptz;
grant update (reclamar_oficina, oficina_transportadora, oficina_revisada_en) on public.pedidos to ecomviax_worker;
