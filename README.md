# Fútbol 11 · Centenario

Web para organizar el partido UTN × Sarmiento de Resistencia en el Estadio Centenario, con estética de Ultimate Team. Se juega el sábado 5 de diciembre de 2026 a las 17 hs. Supabase comparte jugadores, fotos, comentarios y Prode.

Stack: Vite + React 19 + TypeScript + Tailwind 4 + Motion (el mismo del switch de MARQ). El código está en `src/`: `lib/store.ts` (Supabase, caché, tiempo real), `lib/game.ts` (cartas, medias y boletas) y `components/` (pantallas).

## Activar esta versión

1. Abrir el proyecto Supabase `xeukyzwstqbaciugubtf` y entrar en **SQL Editor**.
2. Para sacar el Equipo 3 del triangular y volver a 2 equipos con 7 suplentes, ejecutar **`supabase_dos_equipos.sql`** (no toca jugadores, boletas ni comentarios). Para reparar una base, ejecutar **`supabase_reparacion.sql`** (agrega el lugar de director técnico de cada equipo, `pos 16`). Este archivo incluye las ampliaciones necesarias y puede ejecutarse nuevamente. Conserva los nombres, fotos, propietarios y boletas existentes. Los archivos SQL anteriores quedan como referencia histórica: no volver a ejecutar `supabase_owner.sql`, que reinicia propietarios, ni las políticas anteriores, que permiten borrar boletas ajenas.
3. Ejecutar **`supabase_clave_admin.sql`** y después **`supabase_comentarios_equipo.sql`**, para que los comentarios sean solo del plantel (no tocan datos; se pueden volver a ejecutar). `supabase_reparacion.sql` ya incluye los dos cambios. Luego cargar la clave de admin en una consulta aparte, como indica el encabezado de `supabase_clave_admin.sql`: la clave no se escribe en ningún archivo del repo y Supabase guarda solo su hash. Sin clave cargada, nadie puede entrar al panel de admin.
4. Publicar en Vercel: `vercel.json` indica compilar con `npm run build` y servir `dist/`. Si el proyecto de Vercel estaba configurado como sitio estático sin compilación, revisar que tome esa configuración.
5. Abrir la web por HTTPS. Comprobar que el indicador muestre **Al día** y probar con dos navegadores: guardar un nombre/foto, comprobarlo desde el otro y recargar ambos. El Prode debe mostrar una sola boleta por acceso después de actualizarlo.

La corrección de la base fue comprobada en PostgreSQL aislado mediante PGlite, partiendo de los scripts anteriores. Las pruebas del navegador usan esa base aislada y el SDK real de Supabase. No modifican el proyecto de producción. La migración **todavía debe ejecutarse en el Supabase real** y los archivos **todavía deben publicarse**.

## Qué se corrigió

- El guardado de jugadores, fotos, chat y boletas se confirma únicamente después de una respuesta válida de la base. Un error conserva el formulario y los datos anteriores.
- Los lugares de titulares, suplentes y árbitro comparten permisos coherentes. Un acceso puede editar sus lugares; los lugares anteriores sin dueño se pueden reclamar al guardarlos.
- Cambiar de posición o intercambiar dos lugares del mismo acceso se hace en una transacción. El cambio de capitán también queda compartido y solo puede haber uno por equipo al guardarlo.
- Las fotos se recortan y comprimen antes de subirlas. Si la subida falla, el nombre y la foto no se dan por guardados. El archivo publicado usa una URL distinta para cada foto nueva, evitando cachés antiguas.
- La sincronización interpreta correctamente los eventos de Supabase y vuelve a leer los datos confirmados. También actualiza al recuperar internet, volver a la pestaña y cada 20 segundos mientras está visible. Las listas vacías del servidor limpian la caché.
- El chat muestra los últimos 50 mensajes, no los primeros 50.
- El Prode reemplaza la boleta anterior del mismo acceso en una transacción y protege su borrado. Dos personas con el mismo nombre conservan boletas independientes. Las boletas históricas duplicadas se muestran una vez por propietario; se reemplazan al guardar el próximo pronóstico de ese acceso.
- Los selectores usan únicamente jugadores anotados. Los nombres con apóstrofes no rompen los botones. Los pronósticos nuevos guardan un identificador estable del jugador, que conserva sus votos al renombrarse o moverse.
- Se corrigieron diálogos visibles estando cerrados, inserción de nombres sin escapar, selección errónea de jugadores por nombres parcialmente coincidentes y límites de marcador inconsistentes.
- Diseño adaptable, lista de planteles, lugares disponibles, controles accesibles con teclado y estado de conexión visible.

## Después del partido: Resultados y Centenario Awards 2026

Antes de publicar, ejecutar **`supabase_premios.sql`** en el SQL Editor (necesita la reparación ya aplicada, que está en producción; se puede volver a ejecutar sin perder votos). `supabase_reparacion.sql` también lo incluye. Sin ese archivo la web muestra las categorías, pero nadie puede votar.

- **Resultados** (botón del menú y tarjeta de la portada): Partido 1, Equipo 1 2-3 Equipo 2 (el que vale, en grande) y Partido 2, 7-3 para el Equipo 1, suspendido por inclemencias climáticas (al 60%). No hay marcador global. Los goles están en `MATCHES`, en `src/lib/results.ts`.
- **Prode cerrado**: desde el sábado 5/12 a las 17 hs (`PRODE_CLOSES`) no se pueden crear, editar ni borrar boletas; se ven todas y Resultados muestra quién acertó. El cierre es solo de la interfaz: la base sigue aceptando boletas desde la API.
- **Centenario Awards 2026**: 25 categorías (`AWARDS`). Vota cualquiera, desde cualquier dispositivo y sin decir quién es: cada dispositivo vota una vez por categoría. Cada voto es definitivo, pero las categorías que faltan se pueden votar en cualquier momento. "Mejor técnico" se vota entre los DT y "Mejor árbitro", solo al árbitro; el resto, entre titulares y suplentes. Lo controla la base en `save_centenario_vote`, no solo la interfaz.
- **"Ya votaron 15 personas"**: debajo de la cuenta regresiva, cuántos celulares votaron (cada uno cuenta una vez). No se muestra quiénes ni un total.
- **Votos anónimos**: la tabla `award_votes` no se puede leer desde la API. La web recibe solo los totales y los votos propios (`centenario_award_state`).
- **Cierre**: domingo 6/12 a las 23 hs de Argentina. Para cambiarlo, editar la fecha de `centenario_awards_cierre()` en `supabase_premios.sql` y volver a ejecutarlo: la web toma la hora de la base.
- **Jugador más condecorado**: va al final de las categorías y no se vota. Es el que gana (o va ganando) más categorías de jugadores; no cuentan "Mejor técnico" ni "Mejor árbitro", y un empate en una categoría cuenta para cada uno.
- **Video de los ganadores**: por ahora no hay botón para generarlo; se arma cuando cierre la votación. El componente está listo en `src/components/AwardsVideo.tsx`, falta conectarlo a la pantalla de resultados. Se graba en el navegador, en tiempo real, en formato vertical 1080×1920 a 12 Mbps. Dejar la pestaña abierta y la pantalla prendida mientras graba. Sale en MP4 donde el navegador lo permite (Chrome y Safari recientes) y si no, en WebM.
  - **Clips y música**: en "Clips y música" se carga un clip para cada categoría. Cada clip arranca desde el principio, con su sonido: pasa entero si dura hasta 15 s, 15 s si dura hasta 20 y los primeros 10 si es más largo ("Rústico", completo). Arranca recién cuando la transición termina de destaparlo y se congela en el último cuadro cuando entra la siguiente. Mientras tanto aparece "CATEGORÍA" con el nombre arriba y el ganador abajo. Con "desde" y "hasta" se elige el pedazo. Con "Cargar varios clips juntos" se ubican solos si el archivo se llama con el número de la categoría (`12.mp4` es "Mejor barrida"), con su nombre (`barrida.mp4`) o trae el código del video de YouTube; si entre los archivos va un audio, queda como música. La música (la cargada o, si no hay, la sintetizada) suena todo el video y baja mientras pasa cada clip. Nada de esto se sube: queda en el dispositivo.
  - **Ganador del partido 1**: después de los resultados aparece el equipo que ganó el partido 1 con la foto del plantel (la 7201 del álbum de Sando) y el resultado. Si en "Canción del ganador" se carga un audio (o el mismo video del que sale la canción), suena ahí y la escena dura lo que la canción (misma regla que los clips, con "desde" y "hasta"); la música de fondo casi se apaga mientras tanto. En "Cargar varios clips juntos" se ubica sola si el nombre del archivo dice "ganador" o "partido".
  - **Transiciones**: cada corte entre escenas lleva una transición con su barrido de sonido; se turnan franjas en diagonal, glitch, círculo, barrido lateral, persianas y zoom. Las que tapan la pantalla muestran el número y el nombre de la categoría que viene.
  - **Duración**: unos 75 s sin clips; con clips, lo que sumen (con los 25 de la edición 2026, unos 5 min y medio). Antes del cierre aparece el jugador más condecorado.
- **Fotos**: las del álbum de Sando están en `public/assets/fotos/` (cada una con su versión `-sm`). "Ver el álbum completo" abre la carpeta de Drive.
- El nombre de los premios está en `AWARDS_NAME` (`src/lib/results.ts`).

## Comentarios solo para el plantel

Los equipos y el Prode (ver y apostar) son públicos. La tribuna de comentarios solo la ve y la usa quien cargó un lugar de titular, suplente o DT en el Equipo 1 o el Equipo 2 desde ese navegador (el árbitro no cuenta). Lo decide Supabase con las políticas `chat leer` y `chat insertar`, que comparan el token del navegador (header `x-owner`, hasheado) con `players.owner` mediante `centenario_es_del_plantel()`. La interfaz solo oculta la pantalla: sin la política, el contenido seguiría siendo legible desde la API.

Para el público la tribuna no existe: no aparece la opción «Comentarios», ni la pantalla, ni el contador, ni las burbujas sobre la cancha, y la web no le pide comentarios a Supabase ni los guarda en el navegador. Al anotarse en un equipo, la opción aparece en la siguiente sincronización; si el lugar se libera, desaparece.

El admin (panel con candado) ve todos los comentarios aunque no tenga lugar, y los puede borrar desde el panel o desde la tribuna (✕ en cada mensaje). La lectura va por `admin_list_chat_messages`, que valida la contraseña de admin igual que `admin_delete_chat_message`. Sin lugar en un equipo, el admin no puede comentar.

## Editar desde otro celular

La pantalla **Mi acceso** (copiar el código privado y recuperarlo en otro navegador) se quitó en el rediseño; está pendiente decidir si vuelve. Mientras tanto, cada lugar y cada boleta solo se pueden editar desde el navegador con el que se cargaron. Si alguien perdió ese navegador, el administrador debe liberar el lugar desde Supabase después de verificar con la persona.

Las boletas antiguas guardan nombres en lugar de identificadores; sus votos se buscan por coincidencia exacta. El Prode utiliza puntos virtuales: no procesa dinero, no liquida premios ni calcula una clasificación final.

## Vista previa y pruebas

Con Node.js:

```sh
npm install
npm run dev
```

Abrir `http://127.0.0.1:4173`. La vista previa consulta el Supabase configurado: no usarla para cargar datos ficticios en producción.

```sh
npm run test:database
npm test
```

`npm test` compila la web y la prueba en Chrome headless, interceptando todas las peticiones a Supabase para dirigirlas a PostgreSQL aislado (PGlite). Se puede cambiar el navegador mediante `PLAYWRIGHT_BROWSER_CHANNEL=msedge`. Las capturas se guardan en `.test-output/`, excluido de Git. Se prueban anchos de 320, 390, 768, 1024 y 1440 píxeles, y que ninguna pantalla tenga scroll.

El SDK está fijado en `@supabase/supabase-js@2.117.2`. La clave pública `anon` puede estar en el frontend; los permisos los controlan las funciones y políticas de Supabase. No agregar una clave `service_role` al navegador.

Referencias: [devolver filas modificadas](https://supabase.com/docs/reference/javascript/using-modifiers-select) y [eventos Broadcast](https://supabase.com/docs/guides/realtime/broadcast).
