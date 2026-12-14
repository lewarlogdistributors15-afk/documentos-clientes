# Portal general de Lewar

La ficha presenta una sola imagen por modelo. `photos-hq.js` contiene 62 originales del catálogo público de Home Appliance PR, asociados por SKU exacto o modelo en el título. Se prioriza el original y se conservan fuentes alternativas. Las fotos pequeñas no se estiran por encima de su resolución.

## Estado de cuenta

El PIN del portal de clientes existente permite consultar balances, facturas y pagos. `portal-account` valida la sesión y dispositivo mediante `portal_access_bootstrap`; toma del servidor la identidad autorizada y su código antes de filtrar el espejo de Control de cobros. Los administradores y facturación pueden seleccionar un cliente. Los vendedores no reciben este permiso. Los nombres o códigos enviados por el navegador no determinan la identidad financiera.

El origen es el servicio existente `aging-management`, sincronizado por Control de cobros al importar aging o registrar movimientos. No se crea otro libro ni se vuelven a descontar pagos. Los importes están en centavos. La consulta se actualiza al abrirse, recuperar foco y cada 60 segundos mientras es visible. Incluye fecha del aging y sincronización, balances, estado de facturas, pagos, referencias y aplicación por factura; permite imprimir o guardar PDF.

Una cuenta sin código admite únicamente coincidencia exacta y única del nombre normalizado. Las cuentas ambiguas quedan pendientes de vincular; la ausencia de registros nunca se presenta como saldo cero confirmado. No se guardan balances en GitHub ni en almacenamiento del navegador.

La Edge Function usa `verify_jwt=false` porque valida la sesión propia del portal en su cuerpo. La clave de servicio permanece en las variables protegidas de Supabase. No se cambia la consulta pública de Gerencia autorizada previamente.

El acceso de demostración del catálogo no autoriza consultar balances. El catálogo, inventario y órdenes generales siguen en piloto; el estado de cuenta usa datos reales. Esta integración no registra pagos ni envía mensajes.

## Verificación

La pestaña «Gestionar órdenes» permite a los clientes editar los pedidos de su cuenta y a Karla editar y cancelar los pedidos creados por ella. El plazo es de 15 minutos desde el envío original: se valida en el servidor y no se reinicia al guardar. Al vencer aparece el teléfono de la oficina, 787-690-9715. Se pueden añadir o quitar modelos y cambiar cantidades y notas; el servidor recalcula precios, existencias e IVU. Las revisiones actualizan Finanzas y el PDF y notifican la nueva versión por el flujo de correo existente. Los cambios repetidos usan una referencia estable para evitar duplicados, y una revisión anterior no sobrescribe otra más reciente. Las órdenes facturadas no admiten cambios. Las canceladas se conservan en el historial con fecha y autoría. Los totales del carrito muestran subtotal, IVU y total, sin la fila de descuento por volumen, también cuando el dominio carga la copia anterior del HTML.

`supabase/portal_order_edit_window.sql` agrega al espejo de Finanzas las columnas de revisión y reintento. No cambia permisos ni datos de facturas.

El listado de órdenes del Panel maestro muestra «Editar orden» y «Cancelar orden» junto a «Ver PDF». El editor se abre dentro del mismo panel con el cliente de esa fila, sin cambiar el carrito seleccionado, y actualiza el listado al guardar. Emmanuel, como propietario confirmado, y Karla, como administradora, pueden editar las órdenes pendientes desde este panel sin límite de 15 minutos ni restricción de autoría. Las acciones dedicadas de administración validan cada sesión, rol y cliente en el servidor y registran al responsable de la revisión. El estado de facturación se consulta antes de habilitar el botón y se vuelve a comprobar al guardar. Las órdenes facturadas o canceladas permanecen bloqueadas. La cancelación de administración también está disponible para Emmanuel y Karla mientras la orden esté pendiente, sin límite de 15 minutos ni restricción de autoría. Requiere confirmar la orden y el cliente, comprueba la revisión y el estado de facturación en el servidor, registra al responsable y conserva la orden cancelada en el historial. Los clientes conservan el límite original de 15 minutos. Desde el editor del Panel maestro, Emmanuel y Karla pueden cambiar unidades, precio unitario por modelo e IVU porcentual de la orden, añadir o quitar modelos y editar notas. Los importes se calculan en centavos y se validan otra vez en Finanzas; el PDF usa los precios y la tasa aprobados. Los ajustes de precio e IVU se autorizan solo mediante la acción de administración. Una edición posterior del cliente conserva los precios manuales y el IVU aprobados, sin permitir que el cliente los cambie.

`node --test supabase/functions/lewar-general-order/index.test.mjs supabase/functions/portal-order-aging-sync/index.test.mjs portal-lewar-b2b/tests/staff-orders.test.mjs portal-lewar-b2b/tests/account-client.test.mjs`

`node --test portal-lewar-b2b/tests/account.test.mjs`

Pruebas de aislamiento, sesiones vencidas, identidad manipulada, fallos de la fuente, separación de sucursales, saldos, pagos y sintaxis. Además se verificó en navegador la ficha de una sola foto y el flujo de consulta con datos ficticios aislados.

## Cuentas generales por empresa

Ahorro Muebles y Me Salvé usan una cuenta general por empresa, con sesiones separadas por dispositivo para sus sucursales. El pueblo de entrega y el nombre del solicitante son obligatorios al crear o editar sus órdenes; se validan también en el servidor y se conservan en el historial, PDF, correo y copia de Finanzas. El responsable de Lewar se registra aparte del nombre declarado por el solicitante.

Me Salvé usa `catalog_policy=private` después de cargar su lista oficial. El catálogo se consulta por la identidad validada del cliente y solo devuelve sus modelos, sus precios y los estados de existencia de esos modelos. El modo `pending_private` permanece disponible para cuentas cuya lista oficial aún no ha llegado. La ruta anterior de pedidos remite a estas cuentas al Portal General para evitar envíos sin los campos obligatorios. La migración `20261214190000_shared_company_orders.sql` preserva las funciones y límites de las demás cuentas. Los PIN no se guardan en el repositorio.

La tabla `lewar_b2b_customer_products` conserva el catálogo y la referencia a su fuente, con RLS y sin acceso directo de `anon` o `authenticated`. Sus precios y datos de importación no se guardan en el repositorio. El servidor valida la pertenencia de cada modelo y usa el precio exclusivo sin aplicar promociones o escalas generales. Un precio vacío se muestra por confirmar y no se sustituye por el precio general, incluso al editar desde administración. El editor recibe el catálogo de la orden, separado del cliente seleccionado para una orden nueva. El carrito del cliente privado tiene su propia clave y la selección tardía de otro cliente no puede mostrar datos de la cuenta anterior.
