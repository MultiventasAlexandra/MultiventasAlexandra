# Multiventas Alexandra

Punto de venta, inventario, caja y tienda en línea con recojo en tienda. Next.js 15, React 19 y Supabase.

- **Tienda** (`/`): productos por unidad, kilo o bolsita, carrito, cupones y pedido para recoger. No hay delivery.
- **Panel** (`/dashboard`): vender con lector o cámara, comanda de 80 mm, pedidos, caja, productos y categorías, mercadería, lista de compras, clientes, cupones, equipo, reportes y datos de la tienda.
- **Cliente**: toda venta del mostrador lleva nombre y DNI, o carné de extranjería (9 a 12 letras o números). Con el DNI se busca el nombre; si no sale, se escribe a mano.
- **Listas entre varios**: lo que alguien escanea aparece en Vender de los demás equipos como lista por cobrar. Cualquiera la abre, ayuda o la cobra; se ve quién la armó, quién escaneó cada producto y qué cajero cobró. Nada de eso sale en la comanda.
- **Pedidos**: el vendedor lo toma, marca lo que encontró y lo deja listo. Se abre WhatsApp con el aviso escrito y solo falta enviarlo.
- **Fiado**: al vender se elige «Fiado» y queda en la cuenta del cliente; en Clientes se cobra, se anota lo del cuaderno viejo y se ve cada movimiento. El tope por cliente se pone en «Mi tienda».
- **Devoluciones**: desde la comanda de la venta, todo o una parte. Si era fiada, primero baja la deuda.
- **Seguimiento** (`/pedido/…`): el cliente ve el estado de su pedido con un enlace que dura 30 días.
- **Roles**: Administrador, Especial (vende y se encarga de productos y compras) y Vendedor. Los permisos los aplica la base (RLS), no la pantalla.

## Puesta en marcha

1. **Base de datos.** En Supabase → SQL Editor, ejecuta completos, en orden de fecha, los archivos de `supabase/migrations/` (una sola vez, en un proyecto vacío). Los cambios de la base van siempre en un archivo nuevo y se aplican antes de publicar.
2. **Cierra el registro público.** Authentication → Sign In / Providers → desactiva «Allow new users to sign up». Las cuentas del equipo se crean desde el panel.
   No hay «Olvidé mi contraseña»: un administrador pone otra en «Equipo». Conviene tener dos administradores. Si el único la olvida, en SQL Editor:

   ```sql
   update auth.users set encrypted_password = extensions.crypt('CONTRASEÑA_NUEVA', extensions.gen_salt('bf')) where email = 'EMAIL_DEL_ADMIN';
   ```

3. **Primer administrador.** Authentication → Users → Add user (marca «Auto Confirm»). Luego, en SQL Editor, con ese mismo email:

   ```sql
   insert into public.usuarios (id, nombre, email, rol)
   select id, 'Alexandra', email, 'admin' from auth.users where email = 'EMAIL_DEL_ADMIN';
   ```

4. **Variables.** Copia `.env.example` a `.env.local` y complétalo con los datos de Project Settings → API Keys. En Vercel, agrega las mismas en Settings → Environment Variables. `SUPABASE_SECRET_KEY` es secreta: no la compartas ni la subas a GitHub.
5. **Datos de la tienda.** Entra a `/login` → «Mi tienda» y completa WhatsApp, dirección, horario y RUC: salen en la comanda, los mensajes, la privacidad y el Libro de Reclamaciones. Ahí también se pone el descuento máximo que puede dar el equipo.

## Desarrollo

```bash
npm install
npm run dev
npm test
```

`supabase/tests/operaciones.sql` comprueba permisos, stock, pedidos y ventas, y `sin_internet.sql` las ventas enviadas después de un corte y `listas.sql` las listas armadas entre varios. Van en una base local recién creada y no dejan datos.

## Instalar y vender sin internet

- **Instalar**: botón «Instalar app» en `/login`, antes de entrar. En iPhone, desde Safari: Compartir → «Agregar a inicio».
- **Antes del primer corte**: entra una vez con internet en cada equipo y espera unos segundos; ahí se guardan las pantallas, los productos y los clientes.
- **Sin internet se puede** vender, imprimir la comanda y consultar. No se puede fiar, devolver, anular, cerrar caja con ventas por enviar, registrar productos ni recibir pedidos.
- **Al volver la señal** las ventas se envían solas, con el precio y la hora en que se cobraron. Su código empieza con `S-`. Si la base rechaza una, queda el aviso para que un administrador la envíe o la descarte.
- **Stock**: dos equipos sin internet pueden vender la misma última unidad. El stock queda en cero y la diferencia se anota.
- «Salir» borra del equipo los datos guardados, pero no las ventas por enviar. Borrar los datos del navegador sí las pierde.

## Cargar productos desde Excel

En Productos → «Cargar desde Excel» se descarga una plantilla y se pega la lista copiada de Excel. Antes de guardar se ve qué se cargará y qué hay que corregir. Los productos ya registrados no se tocan.

## Copias de seguridad

`npm run copia` guarda en `copias/<fecha>/` toda la base (`datos.sql`) y las fotos. Hazla con la tienda cerrada, por lo menos una vez por semana, y guarda la carpeta fuera de esta computadora: tiene datos de clientes. El plan gratuito de Supabase no hace copias; el plan Pro hace una diaria.

Para recuperarla en un proyecto nuevo: ejecuta las migraciones, luego `datos.sql` con `psql` (reemplaza lo que haya) y sube las fotos al bucket `productos`. Si cambió la dirección del proyecto de Supabase, reemplázala antes en `datos.sql`. Las contraseñas no van en la copia: pon la del administrador como se explica en «Puesta en marcha» y él pone las demás en «Equipo».

## Libro de Reclamaciones

Está en `/reclamos`, enlazado al pie de la tienda. Las hojas llegan a «Reclamos» en el panel (solo administrador). El sistema no envía correos: al responder, abre tu correo con el mensaje escrito. Revisa cada día si hay alguno por responder.

## Imprimir y escanear

- **Impresora de 80 mm**: en el cuadro de impresión elige la ticketera, sin encabezados ni pies de página. Con una de 58 mm hay que cambiar el ancho en `components/Comanda.tsx` y `app/globals.css` (`#papel`).
- **Lector de barras**: cualquiera USB o Bluetooth que escriba como teclado y mande Enter. La cámara solo funciona con HTTPS o en `localhost`.
