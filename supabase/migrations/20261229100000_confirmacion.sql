-- Confirmación: texto del último mensaje de los clientes con un pedido POR CONFIRMAR (lo pidió el dueño el 29-dic-2026).
-- Sale de campos personalizados del contacto en LucidBot (su API no entrega el historial del chat). Se borra solo cuando el pedido deja de estar pendiente.
-- La protegen las mismas políticas RLS de lucidbot_contactos: solo la ven los miembros de la empresa.
alter table public.lucidbot_contactos add column textos jsonb;
-- Número de la cuenta de LucidBot (page_id): sirve para abrir el chat exacto en su panel.
alter table public.lucidbot_vinculo add column cuenta text;
