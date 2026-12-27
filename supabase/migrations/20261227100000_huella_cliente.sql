-- Etapa 2 de Logística: huella del comprador según Dropi, por pedido. Solo dos porcentajes y la fecha de consulta; nunca el teléfono.
-- huella_en lleno con porcentajes vacíos = Dropi no encontró huella (se muestra gris).
alter table public.pedidos
  add column huella_entrega smallint check (huella_entrega between 0 and 100),
  add column huella_devolucion smallint check (huella_devolucion between 0 and 100),
  add column huella_en timestamptz;
grant update (huella_entrega, huella_devolucion, huella_en) on public.pedidos to ecomviax_worker;
