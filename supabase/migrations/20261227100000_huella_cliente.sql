-- Etapa 2 de Logística: huella del comprador según Dropi, por pedido. Solo etiquetas y porcentajes; nunca el teléfono.
-- huella_en lleno con porcentajes vacíos = Dropi no encontró huella (se muestra gris, "sin datos").
alter table public.pedidos
  add column huella_tipo text,
  add column huella_riesgo text,
  add column huella_entrega smallint check (huella_entrega between 0 and 100),
  add column huella_devolucion smallint check (huella_devolucion between 0 and 100),
  add column huella_en timestamptz;
grant update (huella_tipo, huella_riesgo, huella_entrega, huella_devolucion, huella_en) on public.pedidos to ecomviax_worker;
