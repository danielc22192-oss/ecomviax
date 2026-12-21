# Informe de la Fase 08: mensajería con supervisión humana (envío SIMULADO)

Fecha: 21-dic-2026. Autorizada por Daniel ("sigue sola hasta el final del plan").

## Qué se construyó
- Plantillas de mensaje (`{{cliente}}`, `{{pedido}}`, `{{estado}}`) y mensajes con su estado. Ningún mensaje sale a un cliente real: una restricción de la base impide mensajes no simulados y el proveedor "real" falla a propósito.
- Flujo de supervisión humana (D05): un operador, admin o propietario **propone** el mensaje desde un pedido; un propietario o admin lo **aprueba o rechaza** en `/mensajes`; el worker lo despacha (cada minuto) usando el ejecutor de acciones: aprobación de un solo uso, que vence a las 24 h y está atada al contenido (si alguien cambia el texto después de aprobar, no se envía). El operador no puede aprobar, ni una persona de otra empresa. El worker no puede editar el texto.
- Una propuesta por pedido y plantilla al día (no se duplica). Límite de acciones por hora de la empresa.
- Pantallas `/mensajes` y botón "Proponer" en cada pedido.

## Verificación
29 pruebas de base, 44 del worker (9 nuevas: permisos, sin envío sin aprobación, aprobación por quien corresponde, envío único, rechazo, huella, proveedor real bloqueado, texto no editable) y 10 del dominio. Migración aplicada en desarrollo.

## Para enviar mensajes reales (no hecho)
Hace falta que Daniel entregue las credenciales del proveedor (Lucid Bot / WhatsApp / Messenger) y autorice expresamente; verificar en la documentación oficial qué permite cada canal (por ejemplo, plantillas aprobadas de WhatsApp y ventana de 24 h); registro de consentimiento y baja del cliente; y una migración que habilite el modo real. No se inventó ninguna capacidad de esas APIs.
