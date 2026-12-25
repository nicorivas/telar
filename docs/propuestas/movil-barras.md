# El alto de las barras en el teléfono

Estado: 28-nov-2026. La persona lo pidió desde el teléfono: «el alto de las barras horizontales no es uniforme ni
estándar; comienza por las dos primeras, que deben ser más altas que en desktop porque contienen botones que hay que
apretar con dedos». Las dos primeras (la cabecera y la banda de los modos) están hechas en la rama `movil-barras`. El
catastro de la etapa 2 lo aprobó con dos cambios: «Todas las filas deberían tener ese alto independiente de si se
aprietan o no. Y sí, en móvil tiene sentido que a veces se colapsen cosas en una sola fila, para no tener tantas
filas.» Eso es la etapa 3, hecha en la rama `movil-filas`.

## La regla

En el teléfono, una barra horizontal tiene uno de dos altos, según lo que lleve:

- **Táctil**, si tiene algo que se aprieta (un botón, una pestaña, un campo, una fila que se abre o se pliega):
  `--barra-tactil-alto`, un blanco táctil y su línea. Cada botón de adentro es un blanco de ese alto y de al menos ese
  ancho, con el ícono del tamaño de siempre al medio.
- **De lectura**, si solo se lee: `--pantalla-barra-alto`, el de siempre (una línea, un cuarto de línea arriba y abajo,
  y su línea).

La letra no cambia en ninguna. El escritorio, tampoco: ahí todo sigue en `--pantalla-barra-alto`.

### Los tokens (`pagina/media/css/tokens.css`)

| token | valor | con la letra de 13 (1lh = 16.9px) |
|---|---|---|
| `--tactil` | `max(48px, 1lh + 2 * var(--e-3))` | 50.7px |
| `--barra-tactil-alto` | `calc(var(--tactil) + 1px)` | 51.7px |
| `--tactil-pad` | `calc((var(--tactil) - var(--item-ranura)) / 2)` | 17.5px |

El blanco es la barra de una pantalla (`--pantalla-barra-alto`) con una línea de aire arriba y abajo en vez de un
cuarto: tres líneas. La referencia: 44pt en iOS y 48dp en Android (en CSS, 44 y 48px). Con un cuarto menos de aire
(2,75 líneas, 46.5px) pasa el de iOS pero no el de Android, y el teléfono de la persona es un Android; por eso tres.
El piso de 48px es para una letra chica: con 11px, tres líneas serían 42.9px. `--tactil-pad` es lo que va a cada lado
de una ranura de íconos (`--item-ranura`, 2ch) para que quede al medio del cuadrado. Desde «Los huecos» (abajo), la
columna de todas las filas ya no es esa sino el margen de la pantalla, y los botones no son cuadrados sino celdas juntas.

## Etapa 1: las dos primeras (hecha)

Medido con `scripts/medir.py --telefono` (iPhone 14, 390px) en el dashboard, un hilo y proyectos con un proyecto
elegido; y en el laptop (1440×900) antes y después.

| | antes | después |
|---|---|---|
| la cabecera (`.cab-fila`) | 17.9 de contenido; la cabecera entera, 40.8 con la banda | **51.7** con su línea |
| la banda (`.cab-banda`) | 16.9, sin línea entre las dos | **51.7** con su línea |
| los íconos de la derecha (`.cab-der > a`) | 28.7×25.3 | **50.7×50.7** |
| «‹» (`.cab-volver`) | 31.3×26.3 | **50.7×50.7** |
| un modo (`.modos-modo`) | 13×23 (solo ícono) | **50.7×50.7**; con nombre, 83.2×50.7 |
| la campana, el mundo | 23 de alto | **50.7**; la campana, un cuadrado |
| el laptop: cabecera, fila, banda, botones | 54.7 · 17.9 · 23.1 · 28.7×25.3 | igual, al píxel |

- Las líneas: una bajo cada barra, de borde a borde (antes la banda no tenía la del medio).
- El área segura de arriba (`env(safe-area-inset-top)`) va como relleno de la cabecera, con su fondo, encima de la
  fila: no cuenta en su alto. Las de los lados van dentro de cada barra, para que la línea siga llegando al borde.
- La app instalada (el manifiesto, `display: standalone`, y el lanzador de Android, un WebView) usa el mismo CSS que el
  navegador; lo único que cambia entre ellos es el área segura, y esa ya no se cuenta. Sin probar en un teléfono de
  verdad: medido en el iPhone 14 de agent-browser, donde el área segura es 0.

## Etapa 2: el catastro del resto (sin cambiar nada)

Medido igual, en el teléfono, con la configuración de verdad: densidad compacta (filas de una línea, 16.9px) y letra
de 13. «Hoy» es el alto con su línea.

| barra | hoy | de qué sale hoy | lleva | debería | token |
|---|---|---|---|---|---|
| la barra de la pantalla (`.pantalla-barra`: el título y sus vistas y acciones; también la del detalle de un proyecto, con su «‹») | 26.3 | `--pantalla-barra-alto` | botones de 16.9×17.9 | táctil, 51.7 | `--barra-tactil-alto` |
| las pestañas (`.pestanas`: resumen, pendientes, documento; las hojas del lado de un hilo) | 26.3 | `--pestanas-alto` = `--pantalla-barra-alto` | cada pestaña se aprieta | táctil, 51.7 | `--barra-tactil-alto` |
| el buscador (`.buscador-barra`) | 18.9 | `--item-alto` (`.angosto .buscador-barra` la achica a una fila) | el campo | táctil, 51.7 | `--barra-tactil-alto` |
| el buscador con sus filtros (proyectos: el campo y debajo «todas 80 ∨ · ✓ 36 · ⧉ 9») | 36.8, en dos líneas | `--item-alto`, y crece (`flex-wrap`) | el campo, los filtros y el orden | táctil: el campo en una barra y los filtros en otra, 51.7 cada una | `--barra-tactil-alto` |
| las cabeceras de sección (`.item.cabecera`: DASHBOARD, AGENTES, HILOS; EN EJECUCIÓN; PRÓXIMOS, DATOS) | 26.3 (27.3 con la línea de arriba) | `--pantalla-barra-alto` | casi todas se pliegan, y algunas llevan botones (≡, +) | táctil, 51.7; la que solo rotula, de lectura, 26.3 | `--barra-tactil-alto` / `--pantalla-barra-alto` |
| los ítems de una lista (`.item`, `.fila`) | 16.9 | `--item-alto` de la densidad (compacta: una línea) | cada fila se abre | táctil, 50.7 sin línea | `--tactil` |
| el pie de lo elegido: las acciones (`.pie-acciones`) | 26.3 | `min-height: --pantalla-barra-alto` | botones | táctil, 51.7 | `--barra-tactil-alto` |
| el pie de lo elegido: el mensaje (`.mensaje-fila` y su línea) | 26.3 | `--mensaje-alto` = `--pantalla-barra-alto` | el destino, el campo, enviar | táctil, 51.7 | `--barra-tactil-alto` |
| el pie de lo elegido: el hueco (`.pie-elegido::after`) | 16.9 | `--pie-hueco`: `--item-alto` y el área segura de abajo | nada (es aire) | no es una barra: igual | `--item-alto` |
| la barra de un hilo (`#acciones`: sus vistas y su carpeta) | 26.3 | `--pantalla-barra-alto` | botones | táctil, 51.7 | `--barra-tactil-alto` |
| la franja de avisos (`#barra .franja`, arriba de la lista de hilos) | 26.3 | `--pantalla-barra-alto` | se aprieta: despliega los avisos | táctil, 51.7 | `--barra-tactil-alto` |
| la caja para escribir (el pie de la conversación de un hilo) | 60.1: dos filas de 25.3 y su relleno | `--celda` (1.5lh) y `--e-1` | las teclas, el campo, enviar | táctil: cada fila 50.7 y cada tecla un cuadrado de 50.7, más el área segura de abajo | `--tactil` |

Lo que se ve al medirlo:

- **Hoy hay cinco altos distintos** en la misma pantalla: 16.9 (filas), 18.9 (el buscador), 25.3 (las teclas, el
  mensaje sin su línea), 26.3 (casi todas las barras) y 36.8 (el buscador con filtros). Ninguno llega a 44.
- **La densidad «amplia» no alcanza**: dice «filas de unos 40px (lo que pide una pantalla táctil)», pero son 40.6, bajo
  los 44 de iOS y los 48 de Android. Si las filas del teléfono van a ser táctiles, lo directo es que amplia (o «auto» en
  una pantalla táctil) ponga `--item-alto` en `--tactil`, y no un alto aparte.
- **El buscador se achicó a propósito** en el teléfono (`.angosto .buscador-barra`): pasó de 26.3 a 18.9 para ganar
  espacio. Con la regla de arriba sube a 51.7; es la que más cambia.
- **El costo**: con todo táctil, lo de arriba de una lista en proyectos (cabecera, banda, barra de la pantalla, buscador,
  filtros, y el encabezado de las columnas, de lectura) suma unos 285px de 664: el 43% de la pantalla antes de la
  primera fila. Para
  que no pese tanto, dos caminos que la persona tendría que elegir: que el buscador y los filtros vayan en una sola barra
  táctil (los filtros como íconos, como en el escritorio), o que la barra de la pantalla y la banda de los modos se
  junten en el teléfono. Ninguno está hecho.

## Etapa 3: todas las filas táctiles, y menos filas (hecha)

Lo que cambió de la regla de arriba: en el teléfono **no hay barras de lectura**. Toda fila horizontal mide el blanco
táctil, se apriete o no.

### Un solo token, con cualquier densidad

- `--tactil` se mide ahora en la letra de la página (`max(48px, --tam × --alto × 3)`), no en `lh`: dentro de una fila
  táctil, `1lh` ya mide tres líneas, y el blanco salía de nueve.
- En `body.angosto` (densidades.css, al final, para ganarle a una densidad puesta en la misma caja): `--item-alto` son
  tres líneas (la fila de una lista: un interlineado, sin unidad); `--pantalla-barra-alto` es `--barra-tactil-alto` (la
  barra de la pantalla, la del detalle, el buscador, las pestañas, las cabeceras de sección, los encabezados de tabla, el
  pie de lo elegido, la barra de un hilo, la franja de avisos); y lo que en tokens.css sale de esas medidas
  (`--pestanas-alto`, `--mensaje-alto`, `--entre-iconos`, los márgenes) se vuelve a decir, porque una variable lee las otras
  donde se declara (la raíz), no donde se usa. Las medidas de una densidad (el aire de las filas y de las tarjetas) quedan
  las de la compacta: **en el teléfono, compacta, cómoda y amplia dan lo mismo** (docs/configuracion.md, `densidad`).
- `--barra-pad-y`: el aire arriba y abajo de la línea de una barra. En el escritorio, `--e-1` (un cuarto de línea, como
  antes); en el teléfono, lo que centra la línea en el blanco. Las barras que tenían `padding: var(--e-1) …` lo usan.
- `--celda-marca`: el lugar de la marca de una celda que se cambia (gira, ✓, ⚠), que antes era `--item-alto × 1em`; en el
  teléfono, de una línea (con tres, la columna del plazo se comía el nombre).
- Lo que no es una fila no cambia: las tarjetas de «tareas» (su alto es el de su texto, y su ⋯ es táctil), el hueco bajo
  la barra de mensaje (`--pie-hueco`, aire de una línea), los párrafos de ⚙.
- Las filas de ⚙ configuración (`.fila`) y los rótulos de grupo de una ventana (el menú, ⌘K, elegir) también.
- La caja para escribir: cada fila (las teclas; el campo con enviar) es un blanco y cada tecla un cuadrado de `--tactil`.

### Lo que se juntó en una fila

La regla: lo que no cabe a lo ancho va a un «⋯» de su propia fila, nunca a otra fila (`web/juntar.ts`, que mira la página y
rehace en el cuadro siguiente; `web/desborde.ts`, el «⋯», que esconde desde la última pieza).

| pantalla | qué se juntó | arriba de la primera fila de contenido: antes (filas de una línea) · todo táctil sin juntar · ahora |
|---|---|---|
| dashboard (todo) | la barra de la pantalla (↻) en la banda de los modos | 153px, 23% · 211px, 32% · **159px, 24%** |
| proyectos, la lista | la barra en la banda (▦ ↔ y «⋯» con gantt, columnas, ↻); el buscador y los filtros en una fila: la lupa sola (apretarla abre el campo y los filtros esperan) y los filtros pegados, el área plegada | 193px, 29% · 303px, 46% · **207px, 31%** |
| proyectos, uno elegido | la barra en la banda; el «‹» del detalle, en la columna del de la cabecera; las acciones del pie en una fila con su «⋯» | 208px, 31% · 309px, 47% · **257px, 39%** |
| tareas | la barra (◎ ≡ ⟲ ↻) en la banda; las acciones del pie en una fila con su «⋯» | 164px, 25% · 215px, 32% · **164px, 25%** |
| productos, decisiones, tablero | la barra (↻) en la banda; dentro, lo que el lienzo arma con los componentes (abajo) | 130 · 155 · **103px** hasta el lienzo |
| un hilo | nada arriba (su barra, con cinco vistas, va aparte: no cabía junto a los modos); las teclas de la caja, en una fila con su «⋯» (se van primero las de contestar y quedan la voz y las skills) | 129px, 19% · 155px, 23% · **155px, 23%** |
| ⚙ configuración | la barra en la banda; el menú de secciones, una fila de pestañas con su «⋯» (antes, tres renglones) | 215px, 32% · — · **164px, 25%** |

Para dejarle lugar a la barra, en la banda juntada cada modo y el mundo van solo con su ícono (el modo puesto en su
tinta, el mundo en la del suyo; los nombres, en el globo). La barra pierde su título: lo dice la cabecera
(«laptop:proyectos»). No se junta si la barra trae «‹» (una ficha que vuelve a su lista), en un hilo ni con la cabecera
escondida. El buscador de proyectos ya no toma el foco al llegar en el teléfono (abría el teclado).

### Los lienzos de los módulos

Los tokens que la página le pasa a un lienzo salen ahora del cuerpo (donde está `.angosto`), con el alto de una barra y el
blanco táctil, y en el teléfono el `<html>` del lienzo lleva `angosto`: las pestañas, el buscador con su lupa y los
filtros de `window.lienzo.componentes` salen táctiles y en una fila sin tocar los módulos (docs/contratos.md).

| módulo | cómo queda | lo que necesita en el módulo |
|---|---|---|
| productos | bien: sus pestañas, su buscador con el filtro, la cabecera del detalle y sus campos, táctiles | nada |
| tablero | sus pestañas y su buscador con los filtros, en una fila táctil; pero cada línea de una fila de dos o tres (el número, «manual · corte…», el presupuesto) mide tres líneas | `plantilla.html`: `--fila-alto` (de `--item-alto`) es el alto de cada línea; que sea el alto mínimo de la fila y sus líneas vayan en `--alto` |
| decisiones del registro | sus pestañas, táctiles; sus filtros, la lupa y el orden en tres renglones propios; y cada línea de una hipótesis (el título; los votos y su decisión) mide tres líneas | `plantilla.html`: `.fila, .sub… { line-height: var(--item-alto) }` lo mismo que el tablero; y pasar los filtros y el orden como `herramientas` de `C.barraBuscar`, como productos, para que vayan en la fila del buscador |
| gantt | no usa los componentes: su barra (los íconos de vista, los filtros en fichas de varias filas, la búsqueda) y sus filas van en px fijos | declarar `"componentes": true` y armar su barra con `C.pestanas`, `C.barraBuscar` y `C.filtros` (plegados), y el alto de sus filas de `--item-alto` |

### Medido

Con `scripts/medir.py --telefono` (iPhone 14, 390×664) en el dashboard, proyectos (lista y con uno elegido), tareas,
productos, decisiones, tablero, un hilo y ⚙, antes y después, y la lista de hilos; y en el laptop (1440×900) las mismas
pantallas, cada elemento a la vista con su rectángulo: iguales al píxel (lo único distinto, el texto de la terminal y una
clase de la barra de mensaje que cambia sola).

### Lo que quedó afuera

- El encabezado de las columnas de proyectos sigue siendo su propia fila (es lo que ordena en el teléfono: el orden de la
  barra del buscador no está ahí). Sin él, proyectos quedaría en 23%.
- Con un proyecto elegido, la barra del detalle («‹ nombre»), su estado y sus pestañas son tres filas (39%). Juntar la del
  detalle con la banda, en vez de la de la lista, es lo siguiente.
- Los módulos: lo de la tabla de arriba, en cada uno.
- Una letra de menos de 12.3px: la fila de una lista mide tres líneas (bajo 48px), las barras sí 48.

Ajustes (rama `movil-ajustes`): en la lista de hilos del teléfono, las cabeceras de sección (DASHBOARD, AGENTES, HILOS y
las de grupo, y las de la lista de proyectos) medían 52.7 y 5.2 de aire encima (57.9 entre la fila de arriba y su línea):
ahora 51.7 con su línea, como la franja y el pulso (que ya medían 51.7); la lista de avisos desplegada, de borde a borde, con
el título de cada aviso y sus acciones en el alto táctil (antes 16.9). El escritorio, igual al píxel.

## Los huecos: familias a un cuarto, y todas las filas desde la misma columna (hecha)

La persona, desde el teléfono: «a veces es demasiado» el espacio entre íconos; que haya huecos de 1/4, 1/2 y 1 del tamaño
estándar, 1/4 entre los de una misma familia, y que todas las filas partan donde mismo. Hecho en la rama `movil-espacios`.

- **La escala** (tokens.css; en el teléfono, densidades.css): el tamaño estándar es el del cuadrado de una fila
  (`--entre-iconos`); en el teléfono, el blanco táctil, 50.7px. `--hueco-cuarto` 12.7, `--hueco-medio` 25.3,
  `--hueco-entero` 50.7. `--celda-junta` (28.3) es el ancho de un botón de ícono junto a los de su familia: su ranura y un
  octavo a cada lado. `--celda-borde` es el aire antes de la primera, para que su ícono caiga en el margen. Las dos están
  registradas como largos (`@property`): un ícono que es un enlace lleva la letra de íconos, sin dígitos, donde `ch` vale
  media letra.
- **Las familias, a un cuarto**: los modos; la campana y el mundo; los íconos de la cabecera; las vistas de una barra, y
  sus acciones; ← →; los actos de una lectura; las casillas de un grupo del pie; las opciones de un grupo de filtros; las
  teclas de contestar de un hilo, y la voz con las skills. Entre familias, la mitad: el corte del pie mide un cuarto con
  su raya al medio; en una barra, la primera de una familia lleva `familia` (pantalla.ts) o es la primera de las acciones,
  y su cuarto de más va como relleno; ↻ y el «⋯» son su propia familia.
- **El toque**: cada botón sigue del alto del blanco (50.7). A lo ancho, dos vecinos de una familia se reparten el blanco al
  medio, 28.3px cada uno, sin pisarse; los de una punta llegan al borde de la pantalla, y la primera de una familia se lleva
  el hueco de más. «‹», el destino y enviar de la barra de mensaje siguen de al menos 50.7.
- **La columna**: lo primero de cada fila arranca en el margen de la pantalla (`--pantalla-margen`, 11.7px) y lo último
  termina en el otro. Las tarjetas de tareas y las filas de «todo» van de borde a borde (antes, el aire de la pantalla más
  el suyo); las cabeceras de sección de una lista tomaban la regla de la cabecera de la página y perdían su aire; la
  lectura usa el margen como aire en el teléfono.

Medido con `scripts/medir.py --telefono`: el left de lo primero y el right de lo último de cada fila, en px desde el borde
(un ícono, su ranura; un círculo va al medio de la suya: 15.7 la de 7.8).

| fila | antes: left · right | ahora |
|---|---|---|
| cabecera («‹» … ⚙) | 14.6 · 17.5 | 11.7 · 11.7 |
| banda (primer modo … mundo) | 18.8 · 16.2; en un hilo, el mundo se salía (−8.7) | 11.7 · 11.7 |
| barra de un hilo | — · 29.3 | — · 11.7 |
| barra de leer («‹» … «⋯») | 16.5 · 16.5, ocho celdas de un octavo | 11.7 · 11.7, en familias; caben ✨ y la instrucción |
| barra del detalle de un proyecto («‹») | 16.5 | 11.7 |
| buscador (lupa · cuenta) | 11.7 · 19.5; plegado, 18.8 | 11.7 · 11.7 |
| filtros de proyectos | — · 21.4 | — · 11.7 |
| filas de «todo» (ícono · →) | 24.8 · 41.0 | 11.7 · 11.7 |
| tarjetas de tareas (círculo · ⋯) | 27.4 · 23.5 | 15.7 (ranura 11.7) · 11.7 |
| cabecera de sección (leer, proyectos) | 0.0 | 11.7 |
| título de una lectura | 14.7 | 11.7 |
| campos del detalle (∨ ✎ 🔒) | — · 29.2 | — · 11.7 |
| pie de lo elegido (casillas) | 41.0 | 11.7 |
| barra de mensaje (destino · enviar) | 17.5 · 17.5 | 11.7 · 11.7 |
| teclas de un hilo | 34.3 · 34.3 | 11.7 · 11.7 |
| caja de un hilo (· enviar) | — · 34.3 | — · 11.7 |
| turnos de un hilo (círculo) | 19.6 | 15.7 (ranura 11.7) |

En el escritorio, cada elemento a la vista con su rectángulo, igual al píxel con el CSS de antes y el de ahora (todo,
tareas, leer, proyectos y un hilo: 134, 751, 710, 2723 y 887 elementos). Quedó afuera: el resto de las pestañas del
dashboard (ahora, te esperan, calendario, correo) y los lienzos de los módulos, que no se midieron uno por uno.

## Conexiones

- [El sistema de diseño](../diseno.md) — los tokens y las densidades de donde salen estos altos.
- [La auditoría de proyectos](auditoria-proyectos.md) — midió la misma pantalla en el teléfono, con el mismo método.
- [Modos](modos.md) — la banda de los modos, la segunda barra.
- [README.md](README.md) — el plan de las propuestas.
