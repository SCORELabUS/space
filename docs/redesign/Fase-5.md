# Fase 5 · Integraciones de SPACE

Propuesta para revisión. Esta fase queda pendiente de aprobación.

## Qué existe hoy

SPACE ya emite mensajes mediante Socket.IO sobre WebSocket en la ruta de transporte `/events`. Los clientes se suscriben a dos canales.

| Canal | Acceso actual | Mensajes |
| --- | --- | --- |
| `/pricings` | Autenticado y limitado a la organización | `PRICING_CREATED`, `PRICING_ARCHIVED`, `PRICING_ACTIVATED` (alias obsoleto `PRICING_ACTIVED`) y `SERVICE_DISABLED` |
| `/contracts` | Autenticado y limitado a la organización | `CONTRACT_CREATED`, `CONTRACT_NOVATED`, `CONTRACT_DELETED` y `CONTRACT_RENEWED` |

Los mensajes incluyen `eventId`, `occurredAt`, `code` y `details`. Los clientes pueden usar el identificador para deduplicar. El orden de emisión puede diferir del orden de escritura. Una conexión que estuvo cerrada puede haberse perdido cambios. El estado actual se consulta por la API.

La auditoría que se incorpora en la fase 2 registra solicitudes de gestión completadas con éxito. Puede haber varios eventos derivados de una sola solicitud y también cambios automáticos sin una solicitud del navegador. Por eso la auditoría y el historial de entregas tienen finalidades distintas.

## 5A · Consola de eventos y actualización de pantallas

Añadir **Events** a cada organización. La vista muestra conexión, hora UTC, canal, código, servicio o contrato e identificador. Permite pausar la visualización, filtrar, copiar un ejemplo depurado y comprobar que se recibe un mensaje de prueba. El mensaje de prueba viaja exclusivamente al cliente de diagnóstico y nunca simula una modificación ante los consumidores reales.

La consola web se autenticaría mediante la sesión de SPACE o un permiso efímero de suscripción emitido por la API. La clave de la organización no tendría que copiarse al navegador. Cada cambio de organización cerraría la suscripción anterior. La autorización se revisaría también al entregar mensajes privados.

Un cambio de contrato invalidaría los datos afectados de la lista, el análisis y el detalle. Si alguien está editando el contrato, se conservaría el borrador y se avisaría de la nueva versión. Al reconectar, SPACE consultaría el estado vigente. Varias notificaciones seguidas producirían una única actualización por recurso.

El mensaje público de pricing identifica servicio y versión, pero esos datos no bastan para atribuirlo a una organización. Para la consola habría que producir una copia privada con el identificador de organización resuelto en el servidor, conservando el formato público para los SDK.

## 5B · Historial y recuperación

Guardar el evento con su organización y el cambio que lo origina mediante una escritura transaccional o un mecanismo duradero equivalente. Un proceso publicaría los registros pendientes utilizando el mismo identificador al reintentar. Antes de ofrecer esta garantía habría que validar la topología de MongoDB y los flujos que ya recuperan operaciones interrumpidas.

La consulta de historial tendría cursor propio, retención configurable y límites de volumen. El consumidor guardaría su cursor después de procesar cada lote y descartaría duplicados por `eventId`. Si el cursor ha caducado, la API indicaría que debe releer el estado. La recuperación entrega mensajes al consumidor autorizado que la pide y nunca vuelve a ejecutar la operación original.

## 5C · Claves de integración

Ampliar la gestión de claves con nombre, alcance, responsable, fecha de creación, último uso, caducidad y rotación con periodo de coexistencia acotado. Una revocación invalidaría también las suscripciones abiertas. Los listados y los registros solo mostrarían identificadores parciales. Las claves nuevas se mostrarían completas una sola vez.

## 5D · Webhooks HTTP opcionales

Un equipo que dispone de un receptor HTTP podría suscribirse a determinados eventos sin mantener un socket abierto. Por ejemplo, su CRM podría recibir una novación y actualizar la ficha del cliente. La configuración incluiría una URL HTTPS verificada, los tipos de evento y una credencial de firma independiente por destino.

SPACE entregaría en segundo plano con firma, marca temporal, identificador estable, límites de tiempo y reintentos espaciados. El receptor tendría que deduplicar. La consola mostraría intentos, resultado y próxima entrega. La URL se validaría en cada envío para impedir acceso a redes privadas y destinos internos. Los fallos del receptor no bloquearían la gestión de contratos.

## Orden propuesto y pruebas de aceptación

1. Consola, permisos y actualización de pantallas. Verificar aislamiento entre organizaciones con servicios homónimos, desconexión por revocación y preservación de borradores.
2. Persistencia y recuperación. Probar desconexiones, duplicados, caída durante la publicación, recuperación del cursor y vencimiento de la retención.
3. Ciclo de vida de claves. Probar rotación sin interrupción, caducidad y retirada inmediata de permisos.
4. Valorar HTTP según las necesidades reales de integración. Probar firma, rechazo de destinos no autorizados, reintentos, entregas duplicadas y recuperación manual.

La activación de HTTP se decidiría por separado. Los clientes Socket.IO actuales seguirían funcionando con sus mensajes y canales habituales.
