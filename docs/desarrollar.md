# Desarrollar telar

Cómo ver un cambio al tiro mientras se trabaja, y cómo llevarlo a las máquinas cuando está listo.

Antes de diseñar algo nuevo se lee [principios.md](principios.md). Si el cambio contradice un principio, el encargo lo
dice. Después se corrige el cambio o el documento: la contradicción no se deja.

## La página, mientras se trabaja: `scripts/dev.py`

```
python3 scripts/dev.py                 # http://<ip de tailscale>:18780, con la llave de siempre
python3 scripts/dev.py --juguete       # con datos de juguete, aislado: nada de la persona
```

Corre dos cosas hasta ⌃C:

- **esbuild mirando** `pagina/src` y `pagina/media/css` (`npm run navegador:watch`): rehace
  `src/telar/web/app.js` y `marco.css` en menos de un segundo, con el mismo resultado que `npm run navegador`
  (minificado), así que lo que queda en git es lo que se commitea.
- **un `telar serve --web --dev` aparte**, en el puerto 18780 y su propio socket (uno por puerto): el `serve` de
  siempre (el bus, el nodo, la página en 8780) no se toca. Se reinicia solo cuando cambia un `.py` de `src/telar`.

Con `--dev`, la página se recarga sola cuando cambian sus archivos (`/dev/cambios`, server-sent events) y
cuando el servidor vuelve de reiniciarse. Sin `--dev` esa ruta no existe y la página no la busca de nuevo.

Usa la configuración y los datos de verdad: solo cambia el código. Lo que se aprieta ahí (cerrar una tarea,
escribirle a un hilo, un atajo), pasa. Para probar sin tocar nada, `--juguete`: el servidor corre aislado como las
pruebas (`pruebas/comun.py`, `aislar_sesion`: el hogar, la configuración, el estado y el tmux en una carpeta temporal
que se borra al salir), con una raíz que tiene un README (dice dónde está) y unos proyectos, negocios y mejoras de juguete
con su perfil, sus tipos y dos mundos (`sembrar_proyectos`), la máquina «laptop», sin bus, unas 30
tareas de juguete (`TAREAS_DE_JUGUETE` en `scripts/dev.py`: vencidas, de hoy, con estrella, de la persona, de un agente, de otras personas, sin fecha,
de los dos tamaños y sin tamaño) y la llave `llave-de-juguete`. Es lo que levanta `scripts/medir.py`.

Para probar la terminal con la latencia de una red lejana sin depender de ella:
`localStorage['telar.latencia'] = '500'` en la consola de la página (y recargar) la simula, la mitad a la ida y
la mitad a la vuelta; ahí mismo, `__eco.estado()` dice si el eco de la terminal que se mira se está mostrando
y la latencia que mide. El eco tiene su prueba, contra un Claude Code falso: `npm run prueba:eco` en `pagina/`,
con un reloj de mentira (`setTimeout` y `performance.now`: el tiempo pasa solo cuando la prueba espera), así que lo que
afirma 20 ms después de teclear no depende de la carga de la máquina.
Las rutas y direcciones que se vuelven enlaces en la terminal, también: `npm run prueba:enlaces`.
Un nombre suelto en la terminal (`original.md` debajo de «En `personal/…/x/`:»): las carpetas que nombra su mensaje, lo
que se le pide al backend (`/api/archivos/resolver`), los candidatos que ofrece el visor y una ruta con tilde,
`npm run prueba:nombre-suelto`; dónde lo busca el backend, `pruebas/test_resolver.py`.
El visor de documentos (la ventana que abre un archivo, `web/carpeta.ts`: la primera fila con el nombre y la ✕, una
carpeta como su lista, un .html con «código», uno de otra máquina) y cómo se ancla un comentario (`web/fuente.ts`: de lo
seleccionado sobre el markdown dibujado al texto fuente y de vuelta, con un .md lleno de negritas, enlaces, listas, una
tabla, código y una frase repetida), y con un DOM (happy-dom) la barra de la derecha del visor (`web/documento-lado.ts`:
plegar y desplegar, las pestañas, el número de cada comentario en el texto y en la barra, el clic en los dos sentidos,
un resuelto sin marca hasta que se abre o se reabre, y su tramo comentado de nuevo,
comentar desde la selección, con qué abre, el modo foco y el teléfono): `npm run prueba:documento`. Del lado de telar (el ancla y sus cinco caminos, el
archivo de al lado byte a byte, la API, los límites, la otra máquina por el bus, el commit de solo ese archivo, `telar
comentarios` y, si su CLI está instalado, que la extensión de editor lea lo mismo): `pruebas/test_comentarios.py`. En
la página, `python3 scripts/medir.py arch:<ruta> --captura` lo fotografía abierto (un archivo de juguete, en el temporal
o en la copia).
Editar un .md en el visor (`web/editar.ts`, el editor en `src/editor/editor.ts`), en un Chromium de verdad contra una
página de juguete en un puerto propio, con una raíz temporal (`pagina/pruebas/pagina_de_juguete.py`; nada de la persona):
abrir, que las teclas sean del editor, guardar en su lugar, el choque con un cambio de afuera, salir con y sin cambios, uno
que no se guarda desde aquí y el teléfono: `npm run prueba:editar`. Del lado de telar (escribir en su lugar, la versión,
fuera de la raíz, la otra máquina por el bus, la API): `pruebas/test_editar_md.py`.
Editar un fragmento donde se lee (`web/fragmento.ts`), contra la misma página, con su raíz en un repositorio de juguete: un
párrafo, un título, un ítem, una celda y un bloque de código, con el resto byte a byte y su commit; los comentarios que
siguen anclados; lo que escribe un programa, apagado; los dos conflictos; ⎋ y la ✕; y el teléfono: `npm run prueba:fragmento`.
Del lado de telar, el reemplazo y lo generado, `pruebas/test_fragmento.py`; el disco, el commit, el dueño y su aviso, el bus
y la API, `pruebas/test_editar_fragmento.py`.
Comentar un .html dibujado (`web/comentarios-html.ts` y el script que se le inyecta, `src/incrustado/comentar-html.ts`),
contra la misma página de juguete, con una gantt de juguete (filas en divs, un hito en SVG, una fila que dibuja un script y
un total que calcula): que siga aislado, seleccionar y comentar, el resaltado y su número, el clic en el número, un
resuelto sin marca y su tramo comentado de nuevo, lo que dibuja un script, lo que calcula (no se comenta), ⎋, editar el .html y que el hilo se mueva o quede sin ancla, la
pestaña propia (`/ver`) y el teléfono: `npm run prueba:html-comentarios`. Del lado de telar (el texto dibujado y su
línea, el ancla, la inyección, `/ver` y `telar abrir`): `pruebas/test_html_comentarios.py`.
Las capturas que un agente le muestra a la persona (`web/capturas.ts`: el título, los pies, las que no están), la imagen a
toda la pantalla (`web/imagen-grande.ts`, y sus cuentas en `web/encuadre.ts`: entera, tamaño real, correrla, pellizcar,
pasar a otra con teclas, botones y deslizando) y una imagen en el visor, con un DOM (happy-dom): `npm run prueba:capturas`.
Del lado de telar (guardarlas, la orden, la limpieza, la API detrás de su llave y el viaje entre dos máquinas con un bus de
mentira): `pruebas/test_capturas.py`. En la página, `python3 scripts/medir.py obj:capturas:20260101-ca97a5 --captura`: las de
juguete tienen siempre esa dirección.
Y en lo que ya se dibujó (una respuesta, la vista de un objeto), que se vuelve a enlazar cuando llegan los tipos de los
módulos: `npm run prueba:enlazar`. El sistema de
diseño (que nada use algo de un nivel más alto, que cada componente tenga su página, el largo de los textos y que cada
lámina nombre lo que dibuja; [diseno.md](diseno.md)): `npm run prueba:sistema`. El ítem:
`npm run prueba:componentes` (también la densidad «auto»; y las iniciativas: su
estado con el vocabulario de `[iniciativas]`, un sinónimo, uno fuera del vocabulario y uno de fuente externa, sin el clic
que lo cambia). Lo que escribe en la ficha, `pruebas/test_iniciativas_estado.py`.
La pantalla de proyectos (`vistas/dashboard/proyectos.ts`, `media/css/proyectos.css`), lo que arregló su auditoría
(`docs/propuestas/auditoria-proyectos.md`): que en una columna el detalle se suelte (la regla del `@container` va después
de la de `#proy-det`); que la lista sea de ítems y secciones de la casa, de borde a borde, sin la columna del estado, con
el orden y los filtros (los campos del perfil, plegados; «ver cerrados» y «no calza con …», un ícono con su cuenta) a la derecha en la barra del buscador, sin fila aparte, y lo que cede antes que el nombre (un contenedor en
la lista); y en la página, con un DOM (happy-dom), plegar una sección (se recuerda, y buscando se abre lo que calza), los
separadores, los cerrados, ordenar y el ⋯. Y las otras formas de un tipo: los negocios (la etapa de cada uno, sus secciones
y su fila) y las iniciativas (interno: el próximo paso, su tarea más urgente; las ideas, plegadas de entrada; «me toca» y
«sin próximo paso»), y la barra del detalle (la de cada pantalla: el nombre tal cual con su globo, solo íconos a la
derecha, cómo va en una línea) y el divisor de alto completo; en una columna, el detalle como pantalla propia (elegir uno
lo abre, un repintado lo deja y su «‹» vuelve a la lista); y su cuerpo (las secciones del resumen como las de una
pantalla, el README entero con la prosa compartida y sin su frontmatter, las casillas sin la ranura del código, el CSS
en tokens y colores semánticos; las celdas que se cambian, el estado, quién lo lleva y el plazo, en la tabla extendida y en
las iniciativas, con su teclado de grilla, →, ← →, ⏎, ⎋ y ↑ ↓ en la misma columna; y los datos del detalle como campos,
los declarados primero y los del README con su candado, sin repetir; y el estado propio: el que la persona escribió
manda en la sección, el círculo, el plazo sin «venció», la tabla y el detalle, la marca tenue y el filtro «no calza con
…», dos con el mismo plazo cada una con el suyo, y lo que pone la página al cambiarlo, sin releer; y el plazo propio: el
fin que manda, el «venció» por el suyo y no en un terminado, el desacuerdo, uno a mano sin plazo de la fuente, y el
detalle; y las columnas que se eligen, `vistas/dashboard/columnas-proyecto.ts`: el catálogo, las de fábrica, las elegidas en su orden y de su ancho, cortadas con su globo, un campo en su celda y la grilla de la tabla; y las de comercial e interno, cada una con su catálogo, de fábrica como siempre, el monto de su fila, el código antes del nombre, el estado de una iniciativa en palabras y su programa; y filtrar y agrupar las tres listas por cualquier campo declarado, `vistas/dashboard/campos-grupo.ts`): `npm run prueba:proyectos`. La cabecera de la pantalla en tres filas (el título con ↻; las pestañas de los tipos; la fila de las vistas, la lista, la tabla y el gantt, y de las acciones), con el dashboard de verdad y solo clics: cambiar de pestaña, elegir la tabla y el gantt (con el gantt abierto siguen las pestañas y la fila), ir a una unidad desde otra pantalla y que lo elegido se recuerde al recargar: `npm run prueba:proyectos-pestanas`. La pantalla con dos mundos (con uno puesto, solo lo suyo en la lista, la tabla, los filtros, las ideas y lo que usa un producto; lo de otro mundo no se ve, no se cuenta y no se nombra, tampoco buscándolo; con ambos, todo), con el dashboard de verdad y solo clics: `npm run prueba:proyectos-mundo`. El tablero de un tipo (una columna por valor de un campo; arrastrar cambia el campo o dice por qué no; buscar y filtrar; el campo que se elige; la etapa de los negocios; soltar en un campo con `al_cambiar` pide confirmar), `vistas/dashboard/tablero-campo.ts`, con el dashboard de verdad y arrastres: `npm run prueba:tablero-campo`. La pestaña de las ideas de los productos (el backlog por estado y puntaje, sus filtros, su estado en la celda, el tablero por estado o por producto, el detalle con su texto y sus tareas, una tarea desde una, «+ idea» y abrir una desde el detalle de su producto), `vistas/dashboard/ideas.ts`: `npm run prueba:ideas`. La prioridad de una unidad y de un hilo (`componentes/prioridad.ts`: su señal en las cuatro formas, la tabla, el tablero y el detalle, el menú, deshacer, el orden, la que no se cambia, el perfil que la apaga y el clic en la señal de un hilo), solo con clics: `npm run prueba:prioridad`. El ícono del hilo de cada fila (`componentes/ir-hilo.ts`, `vistas/dashboard/hilo-unidad.ts`: sus estados en las cinco formas, la tabla y el tablero, su clic, que abre la unidad sin elegirla, también en el teléfono, y que cambie con los hilos sin releer), solo con clics: `npm run prueba:ir-hilo`. Lo que se guarda (`[dashboard.columnas]` y `[dashboard.agrupar]`, `PUT /config/columnas` y `/config/agrupar`) y las filas de un negocio que leen sus columnas (`filas` de `telar proyectos --json`), `pruebas/test_columnas.py`.
Los encabezados de sus cuatro listas (`componentes/encabezado.ts`, `media/css/encabezado.css`, su página en
`/componentes#encabezado`: alineados con sus celdas, de su ancho, cortados o con el ícono de la columna, y el orden donde
la columna ordena), el marco en que corren de lado (`componentes/tabla.ts`, `web/tabla.ts`, `media/css/tabla.css`,
`/componentes#tabla`: lo que queda fijo, y que un repintado la deje donde estaba) y el globo de la casa (`web/globo.ts`: el `title` de lo que esté bajo el mouse, al instante, también
de lo pintado después, y `.title` que sigue leyendo lo suyo con el mouse encima), en la misma prueba; el componente,
también en `npm run prueba:componentes`. En la página, el globo se ve sin mover el mouse con un `mouseover` por JS sobre
el elemento (`medir.py --js`, con sus `clientX` y `clientY`). El contexto que lleva un proyecto (su estado entero, su plazo, su hilo), `pruebas/test_actuar.py`.
Del lado de telar (lo que manda en `telar proyectos --json`, `telar fechas` y `telar objeto`, lo que dice la fuente, la
ruta compartida, un terminado que ya no avisa y el plazo propio), `pruebas/test_estado_propio.py`. Lo demás de interno (mi papel, el próximo paso en la fila, sin las
terminadas ni las descartadas), en `npm run prueba:componentes`.
El campo editable (prototipo, `componentes/campo-editable.ts`, `/componentes#campo-editable`;
[propuestas/campos-editables.md](propuestas/campos-editables.md)): cómo se lee cada valor, lo que ofrece cada editor
(la de ahora con ✓, «quitar», las fechas rápidas y lo escrito leído como fecha), lo que se valida, el teclado de una
tabla, sus dos formas en cada estado, su CSS, `marcada` y `placeholder` en el menú de la casa (con un DOM) y, en la
pestaña viva del catálogo, elegir, guardar de mentira y deshacer, el aviso de lo que no subió y el campo de verdad
(`web/campos.ts`, con un DOM, una superficie y un telar de mentira: el menú junto al valor con la de ahora marcada,
guardar con la versión, ⌘Z, el choque y sus dos salidas, la falla y reintentar, «se sube con la próxima
sincronización», la línea al pie desde una lista, un número aquí mismo con ⏎, ⎋ y un clic afuera que deja lo de antes,
otra persona escrita a mano, ↑ ↓ entre los campos y el porqué de uno que no se cambia): `npm run prueba:campos`. En la
página, sin escribir nada, `window.telar.ensayoCampos('bien')` en la consola (también `local`, `falla` y `choque`): lo
próximo que se guarde en un campo es de mentira. Los campos de la ficha de una tarea (lo que su proveedor deja cambiar,
su valor del subtítulo, guardar con la acción de su rol y «none» para quitar, el choque) y el tamaño con la ✓ de la de
ahora, en `npm run prueba:tamano`. En el lienzo de un módulo (`C.campos`, `editar` y `campo`), en
`npm run prueba:lienzo` y `prueba:lienzo-componentes`.
Que el dashboard no relea ni repinte el bloque con lienzo que se ve (el refresco de cada cinco minutos), que lo repinte
solo si cambió su página y que ↻ sí lo relea: `npm run prueba:lienzo-quieto`.
Del lado de telar (la declaración en el perfil, `[iniciativas]`, productos.yaml y un módulo; `editables` y `version` de
un objeto y de `telar proyectos --json`; escribir una línea del frontmatter o una celda con versión; el commit de solo
ese archivo al cerrarse la ventana de deshacer, ninguno si se deshizo, subirlo solo en la raíz y no en un repositorio de
equipo, lo que choca al subir; la CLI y la API), `pruebas/test_campos.py`, con repositorios de juguete y su origen
desnudo; un campo en capas (lo que rige, su conflicto y resolverlo, con un CRM de mentira), en `pruebas/test_capas.py`. Que cada casilla de un documento salga una vez aunque varios hilos
estén en su carpeta, en `pruebas/test_ordenes.py`.
Lo que se lee de un archivo arrastrado a la terminal (sus rutas, cómo se citan): `npm run prueba:arrastre`.
La subpestaña «tareas › esperando» (lo que otros le deben a la persona: qué tareas entran, cómo se juntan las personas, su
orden, lo que suma a la tabla de tareas, plegar, buscar y ordenar, y cambiar una celda y deshacerlo): `npm run prueba:esperando`; lo que pone el
proveedor (`desde` y `ultimo`) y lleva la fila del día, `pruebas/test_tareas_esperando.py`.
Una tarea que es una casilla de un documento, del lado de la página (su fila, su dirección, completarla, asignarla, llevarla
a su hilo): `npm run prueba:casilla`; del lado de telar (los dos lugares en una lista, los filtros, y cada orden retirada,
que entrega lo de antes y avisa), `pruebas/test_tarea_dos_lugares.py`.
Un mensaje a quien sea (la dirección, la intención, `--nuevo`, `--escribir` y `--donde`; el modo que falta, en `avisar` y en
`negar`; lo que exige otra persona, por `telar mensaje` y por su alias; las banderas que un agente necesita, y que ningún
permiso instalado las deje pasar; cada orden retirada; y que lo que telar le muestra a un agente diga el modo):
`pruebas/test_un_mensaje.py`.
La ventana de contestar lo que te espera (cada clase, lo que se manda y adónde, con un fetch de mentira):
`npm run prueba:contestar`, con el ensayo sin sus pausas (`hacerDeEnsayo({ pausa: 0 })`; en la página son de 300 a 900 ms,
para que se vea lo que está en curso); y en la página, con datos inventados y sin tocar nada,
`window.telar.ensayoContestar('decide')` en la consola (también `decide-larga`, `decide-corta`, `tarea`, `retenido`, `en-vivo`, `permiso`, y las de la
ficha, `decision`, `aprobar` y `sin-contexto`, que leen su tarea de mentira al abrirse, con la barra de la tarea en el
encabezado: su fecha abre la lista de siempre y queda en la tarea de mentira, y lo demás dice qué haría; con `true` de
segundo argumento, el primer envío responde que cambió mientras se miraba).
En esa ventana, «ya no aplica» (retirarla con su motivo) y «registrar» se prueban ahí mismo.
La pestaña «decisiones» (`vistas/dashboard/decisiones.ts`: las que esperan y su orden, las cerradas y cómo, la franja de un
módulo, cuándo lee cada cosa, y dos pestañas con el mismo título): `npm run prueba:decisiones`; en el catálogo,
`/componentes#decisiones`, y con datos de mentira, `window.telar.ensayoTactica('reunion')` y «+N más en decisiones». Del
lado de telar, `pruebas/test_decisiones_cerrar.py`.
La decisión (`componentes/decision.ts`: una de cada fuente en su forma común, sus filas y lo que corre cada clic en la
vista que la pone, lo que destraba, cuánto le queda, conversarla, que Táctica la usa y que se contesta con un solo
verbo, `POST /objetos/<dirección>/contestar`, con un fetch de mentira): `npm run prueba:decision`; en el catálogo,
`/componentes#decision`, y en Táctica, `window.telar.ensayoTactica('fuentes')` (una decisión de cada fuente). El verbo
del lado de telar, `pruebas/test_contestar.py`.
Las notas del hilo que se ve (`web/notas-hilo.ts`, la pestaña «notas» de su barra, `web/lado.ts`; en el teléfono, en una
ventana; el modelo, en `docs/notas-del-hilo.md`): la pestaña con su ícono y su cuenta junto a las otras hojas (la barra
en todo hilo), ⌥B que la abre desde otra hoja o con la barra plegada y pone el foco en la caja, la pestaña en el «⋯»
cuando no cabe y elegida desde su menú, la lista por día con el texto entero y quién la dejó por su ícono y su color, sus
acciones (▷ con su menú, ⌥ y ⌘ con el clic, editar, copiar, borrar con ⌘⌫), las mandadas plegadas, lo nuevo de un hilo o
un agente (el punto violeta mientras no se ve, y visto solo si la hoja quedó a la vista), lo escrito que se guarda solo y
no se repite en la lista hasta anotarlo con ⏎ (también con el servidor lento, anotando mientras se crea la anterior, y al
cambiar de hilo), ⌥⏎ sin ⏎ y ⌘⏎ enviada, el agente ocupado que pregunta si esperar, las teclas que no salen de la caja,
la ventana del teléfono, lo que dibuja marco.css y el ensayo, con una API de mentira: `npm run prueba:notas-hilo`; el
ícono y la cuenta en la fila del hilo (en violeta si hay nuevas), en `npm run prueba:barra`. Del lado de telar (el
estado, la migración de los borradores con datos viejos inventados, quién escribe, mandar sin ⏎, con ⏎ y en espera del
fin del turno, la API nueva y la de antes, la otra máquina por el bus y un telar de antes, la CLI y la mudanza):
`pruebas/test_notas_hilo.py`. En la página, sin notas de verdad: `window.telar.ensayoNotas()` en la consola (también
`vacia` y `trabajando`) pone unas de juguete en memoria; para medirla con `scripts/medir.py` sin tocar el estado de la
máquina, `TELAR_ESTADO=<una carpeta aparte>` antes de la orden (el servidor de la sesión lo hereda).
Los comentarios sobre las respuestas de un agente (`web/respuestas.ts`, con la capa de `web/comentarios.ts`, en la
lectura del hilo y la hoja «comentarios» de su barra): la respuesta con las líneas de su fuente, seleccionar y c, la caja
arriba en la hoja, ⌘⏎ con la conversación, la respuesta y el tramo que manda, el tramo marcado con su número, «va con tu
próximo mensaje» y la cuenta en el de cuidado, editar y borrar antes de entregarse y solo borrar después, el clic en uno
de otra respuesta que lleva la lectura a la suya, ⎋ que cierra lo abierto antes de volver a la terminal, el aviso sin el
gancho y el teléfono sin comentar, con una API de mentira: `npm run prueba:respuestas`. Del lado de telar (qué es una
respuesta, comentar, reubicar por id, huella o cita, el gancho que los lleva solo con un mensaje de la persona, una vez,
en camino hasta verlos, «otra vez» si se perdieron, los de una conversación anterior, editar, borrar y mudar):
`pruebas/test_respuestas.py`.
El orden de las pestañas del dashboard (lo que `[dashboard] orden` no nombra, dónde va): `npm run prueba:pestanas`.
La primera fila de cada pantalla (la barra, `componentes/pantalla.ts`): a la izquierda solo el título, a la derecha solo
los botones (vistas y acciones), sin cuentas, fechas ni estados (lo que resume va en el globo del título); que
`fueraDeLaBarra` lo detecte, la barra de las pantallas que se arman sin página (todo, táctica, el calendario) y
que nadie arme una barra a mano: `npm run prueba:pantalla`. En la página, todas las pantallas:
`python3 scripts/medir.py todas pestanas --js "window.telar.revisarBarra()"` (su título, su globo y lo que lleva de más,
que debe ser `[]`).
La izquierda de la cabecera de la página (`componentes/cabecera.ts`, y la de verdad en `src/telar/web/indice.html`):
«‹logo›:0.16.0:laptop:proyectos», el logo igual en los dos, nada al medio, y su script en un DOM con una API de mentira
(la pantalla, un hilo de otra máquina, «hilos» en la lista del teléfono) y, en el teléfono, la fila como barra táctil
(`--barra-tactil-alto`, con su línea y sus botones de `--tactil`; [propuestas/movil-barras.md](propuestas/movil-barras.md)), y que
en el teléfono toda fila y toda barra midan el blanco táctil con cualquier densidad (densidades.css): `npm run prueba:cabecera`.
Lo que el teléfono junta en una fila (`web/juntar.ts`: la barra de la pantalla en la banda de los modos; y `web/desborde.ts`,
lo que no cabe a un «⋯» de su fila, con las medidas de mentira en un DOM) y su CSS; y el enfoque al leer (una ficha con «‹»
o el detalle de un proyecto: sin la cabecera ni la banda, la barra sola arriba con lo `primero` al final del «⋯», y que se
esconda al bajar leyendo y vuelva al subir): `npm run prueba:juntar`. En la
página, `python3 scripts/medir.py dashboard proyectos --telefono --captura`. El día en una línea
de la cabecera (`componentes/jornada.ts`: de ahora en adelante, cuánto falta para la próxima y su nombre cortado), en
`npm run prueba:componentes`. En la página, sin un calendario, `window.telar.ensayoJornada('en una
reunión')` en la consola (también `antes de una`, `un nombre largo` y los demás momentos de `componentes/muestras.ts`).
Quién se ve en la barra de hilos (`vistas/hilos-familia.ts`, y la barra de verdad dibujada en Node con hilos de mentira):
que el hilo que se mira suba con su familia (sus padres y sus descendientes, de aquí y de otras máquinas) aunque el mundo o el modo lo dejen afuera, que lo demás de otro mundo no se vea ni se cuente, que el «↳» y la
sangría vayan solo bajo un padre a la vista (suelto si su padre está archivado, es de otro mundo o de otra máquina sin
ventana aquí, o es un agente: AGENTES es plano), y que un agente
sin hilo abierto vaya por el mundo de su carpeta; y que el único buscador, el de HILOS, filtre también el archivo (se
abre con solo lo que calza y vuelve a como estaba al borrar), y que sus cabeceras midan `--pantalla-barra-alto` y
ningún ícono alargue una fila, y que las filas de DASHBOARD no lleven la letra de su pestaña: `npm run prueba:barra`.
También ahí, de qué unidad es cada hilo (el ícono de su tipo, y su nombre si el del hilo no la nombra) y el grupo «sin
proyecto»; quién es de cuál lo decide telar (`telar.hilo_proyecto`), y lo prueba `pruebas/test_hilo_proyecto.py`.
Qué agentes residentes se ven en un modo (`agentes`: vacío, todos; «-», ninguno) y lo que deja un clic en la grilla de
⚙ modos; y qué pestañas ve (`filas`, `web/modos-pestanas.ts`): lo que deja un clic en su fila de ⚙ modos (dónde entra la
que se agrega, cuándo vuelve a lo heredado, nunca ninguna) y las que quedan en un mundo, la unión de las de sus modos:
`npm run prueba:modos`, también la banda en el teléfono, una barra táctil como la fila de la cabecera. Que la fila del modo puesto cambie la barra al tiro y mande solo esa línea, en
`npm run prueba:modos-mundo`; lo que la API escribe y lo que niega (una pestaña que no hay), `pruebas/test_modos.py`.

Los tipos de la pantalla de proyectos (⚙ proyectos; `telar.listas` y `web/listas.ts`: en el código se llaman listas, porque un
tipo es un tipo de objeto): de dónde salen, elegir un ícono, cada clic de la sección y las pestañas de la pantalla con una API
de mentira, `npm run prueba:listas`; cómo se leen, la excepción de una unidad, lo que se escribe y la migración desde los
modos, `pruebas/test_listas.py`. Las otras pestañas de ⚙ proyectos (columnas, filtros, campos, agente), en la misma
`prueba:listas`; los filtros elegidos y el de mundo en la pantalla, en `npm run prueba:proyectos`; lo que se escribe, en
`pruebas/test_columnas.py`, y declarar campos en un perfil (el archivo byte a byte, los commits, la orden), en `pruebas/test_perfil_campos.py`; los valores que salen de un archivo del repositorio (leerlos, lo que falta, cambiarlos ahí), en `pruebas/test_vocabularios.py`.

Los modos de cada mundo (`[mundos.<n>] modos`): cuáles tiene el puesto (con ambos, la unión), a cuál se entra y a cuál se
vuelve, que las teclas no pongan otros, la banda solo con los suyos y lo que deja un clic en la fila «modos» de
⚙ mundos, con un reloj y una API de mentira: `npm run prueba:modos-mundo`. Lo que escribe en el archivo,
`pruebas/test_mundos_config.py`.
Los mundos vistos desde la configuración (`web/mundos-agentes.ts`): qué agentes salen con un mundo elegido, por qué un
agente es de su mundo y lo que ⚙ mundos revisa antes de escribir (un área, una ruta o una etiqueta de otro mundo, un
horario que no se entiende, el nombre de uno nuevo), y las carpetas (config/mundos-carpetas.ts: qué hace un clic en cada
círculo, lo heredado, lo de otro mundo que tiene dentro): `npm run prueba:mundos`. Lo que escribe en el archivo
(`PATCH /mundos/<n>` y los demás) lo prueban `pruebas/test_mundos_config.py` y `pruebas/test_mundos_raiz.py`.
El horario de los mundos en ⚙ mundos (componentes/horario-editor.ts): cómo se escribe un tramo (y que se lea igual), la
semana partida en pedazos, los choques y los huecos, y en la sección, con un DOM, un reloj y una API de mentira, que un clic
en un día o una hora vaya al borrador y se vea en la semana, que un choque se diga y no se guarde, que guardar mande solo
el horario y la banda cambie al tiro si cambia el que rige, y que un 422 deje el borrador: `npm run prueba:horario`. Del
lado de telar (el archivo de la raíz, `.telar/mundos.toml`: precedencia, escritura, el choque como 422, la migración con
respaldo, el commit de solo ese archivo y que otra máquina rija igual), `pruebas/test_mundos_raiz.py`.
La ventana de mundos (componentes/mundos-ventana.ts, web/mundos-ventana.ts) y su arte (componentes/arte.ts; lo vivo,
web/arte-vivo.ts): el contrato del arte y cada uno de fábrica (el lienzo exacto, el mismo cuadro en el mismo instante, más
rápido encima), un arte escrito como archivo, los de la raíz que tapan a uno de fábrica, qué arte lleva cada mundo, lo que
dicen las tarjetas, las filas (hasta cuatro en una; más, de a tres hacia abajo), las teclas (flechas, números también desde
el 10, ⏎, h, e, ⎋, ⌘M que abre y cierra), la tarjeta del foco siempre a la vista, elegir y volver al horario, el efecto de
hover (la ola, sobre cualquier arte, y el propio de uno que lo declara), «reducir movimiento» sin ningún cuadro pedido ni
ola, ningún `requestAnimationFrame` con la ventana cerrada, la pestaña escondida o ningún arte a la vista, y un arte
que llega con la ventana abierta, con un DOM, un `requestAnimationFrame` y un `IntersectionObserver` de mentira:
`npm run prueba:mundos-ventana`. La misma prueba revisa la ventana de modos (componentes/modos-ventana.ts,
web/modos-ventana.ts; la elección que comparten, componentes/eleccion.ts y web/eleccion.ts): qué hace cada modo en una
línea, las filas en el orden de la banda y solo las del mundo, los números, ↑ ↓, ⏎, e, ⎋ y ⌥M que abre y cierra. Lo que
entrega telar (`[mundos.<n>] arte`, `GET /arte`), `pruebas/test_arte.py`. En la página, `window.telar.mundos()` la abre (o la
cierra) como ⌘M; cómo hacer un arte, [arte.md](arte.md).
Las animaciones (componentes/animacion.ts, los campos y sus aspectos en componentes/campo.ts, su colección en componentes/animaciones/, lo vivo en web/animaciones.ts sobre
web/vivo.ts y web/latido.ts): lo que el motor niega al registrar, los parámetros leídos de un `data-*`, la grilla y su
HTML, el ruido con semilla; cada animación de la colección en una fila y en un panel (el tamaño exacto, el mismo cuadro en
el mismo instante, otra semilla otro dibujo, que se mueva, la velocidad, el cuadro quieto, lo de una sola vez y cuánto
tarda un cuadro grande: `MEDIR=1` lo imprime); y, con un DOM, un `requestAnimationFrame`, un `IntersectionObserver` y un
canvas de mentira, una viva en un elemento, un panel en canvas (solo las filas que cambian), «reducir movimiento»,
`data-t`, el puntero (como dato y en la página), los puntos finos de un campo, una de una vez que deja de pedir cuadros, lo declarativo y un solo `requestAnimationFrame` para todas y el arte de
los mundos: `npm run prueba:animaciones`. Cómo hacer una, [animaciones.md](animaciones.md).
Que una tarea marcada hecha no vuelva (el día que se ve y sus relecturas, `vistas/dashboard/dia.ts`): lo leído antes de
marcarla no la trae, la relectura de después no se pierde tras una que iba desde antes, y si el cierre falla queda y se
dice por qué, con un fetch de mentira que la prueba contesta cuando quiere: `npm run prueba:dia`. Cuándo la página quedó atrás de los
cambios numerados, y que relea una vez por tanda: `npm run prueba:cambios`. Que muchas
pestañas abiertas no dejen muda la página (los avisos no ocupan las seis conexiones del navegador, y todas vuelven al
reiniciar telar), con Chromium y una página de juguete que se reinicia: `npm run prueba:eventos`. Que la pantalla
de agentes se ponga al día sola, y que lo que se hace desde ella no provoque otra lectura: `npm run prueba:agentes`. La
lista de proyectos que comparten las vistas (`web/proyectos-lista.ts`): dos abiertas, un solo pedido; un aviso, solo lo que cambió; ninguna a la vista, nada; y
todo, Táctica, Ahora, la lista de tareas y «Contestar» repintadas solas: `npm run prueba:proyectos-lista`.
El responsable de «tareas › pendientes» (`vistas/dashboard/vista.ts`, `pasaDueno`): que abra en «mías» (lo
que telar dice que es suyo, sin las casillas), que sin ninguna diga quién tiene las demás y las muestre con un clic, que
«las demás» (con las casillas heredadas de otra persona, su nombre tenue), «fuera de formato» y el mundo se elijan por el menú de su grupo plegado, que lo fuera de formato no esté
en las demás ni en sus cuentas ni en las del buscador y lleve su motivo debajo, que las cuentas sean las del
responsable puesto, que un estado guardado sin él pase a «mías» una vez y uno con «sin responsable», a «fuera de
formato»: `npm run prueba:responsable`. Del lado de telar (el `responsable:` del documento, `dueno_de`,
`fuera_de_formato`, `--fuera-de-formato` y `--sin-marca`), `pruebas/test_pendientes_formato.py`; cuáles son de la persona,
`pruebas/test_mias.py`; lo que hereda de su unidad la que no dice dueño, `pruebas/test_herencia.py`; que un agente cierre con su razón, `pruebas/test_cerrar_con_razon.py`; y lo
que un repositorio exige al crear, `pruebas/test_exigir_al_crear.py` y, en la página, `npm run prueba:tarea-nueva`.
«tareas» con el teclado y al instante (`vistas/dashboard/optimista.ts`, `lista-tareas.ts`): que lo hecho se vea antes
de que telar conteste y que una lectura de antes no lo pise, la cola por tarea, que un pedido que falla (un 409) devuelva
la fila con un aviso que dice qué no se hizo, las teclas h, p y a de la elegida (a la vista en sus acciones), la fiesta
de una hecha (`web/fiesta.ts`: su copia inerte, en su lugar) y su sonido (`web/sonido.ts`: menos de un segundo, callado
en ⚙ sonido), con un fetch que la prueba contesta cuando quiere: `npm run prueba:optimista`.
El detalle de la tarea elegida, a la derecha de la lista (`vistas/dashboard/lado-tarea.ts`): que el nombre de una fila lo abra (un clic en lo vacío, no) y ↑ ↓ lo
cambien, que una respuesta tardía no pise la de ahora, lo que muestra de una tarea de archivo (la de un proyecto y una
T###), de una casilla y de la de otro proveedor, que cada acción llame a lo que ya llamaba, cerrarlo con ✕ o ⎋, la pantalla
propia en una columna y que un cambio de afuera lo relea: `npm run prueba:lado-tarea`.
La tabla (`vistas/dashboard/tabla-tareas.ts`, `celdas-tarea.ts`): que el encabezado y cada fila tengan las mismas partes, que un tipo filtre,
que cada celda mande la acción que le toca y se deshaga como era, que lo que falta se pida y cancelar no mande nada, que lo que no se
puede diga por qué, que una falla devuelva la fila, la estrella, lo que suma el ⋯ y que correrle el plazo a una vencida ajena no la saque
de la revisión: `npm run prueba:tabla-tareas`. Que con el detalle abierto las columnas midan lo mismo se ve en el navegador
(`scripts/medir.py`): un DOM de prueba no tiene diseño.
La misma tabla en el detalle de un proyecto (`vistas/dashboard/proyectos.ts`, `campos-tareas.ts`): sus columnas, ordenar por una (también
las de «algún día»), cambiar una celda y deshacerlo desde ahí, que una falla devuelva la fila, que un campo del proyecto se guarde como
siempre, que un repintado no se lleve el nombre que se escribe y qué abre cada nombre: `npm run prueba:tareas-de-proyecto`.
Las de un correo abierto (`vistas/dashboard/tareas-sueltas.ts`): cuáles salen, la que ya no está pendiente, cambiar una celda y deshacerlo sin
volver a dibujar el correo: `npm run prueba:tareas-de-correo`.
La lista por unidad, en secciones (`vistas/dashboard/vista.ts`, `ponerTareas`): que salgan solo con ese agrupamiento y con sus
números, que una columna ordene adentro de cada una, plegar, dejar una sola y abrir todas, que se recuerde al recargar y cuando llegan tareas, que ↑ ↓ salten lo
plegado con el detalle detrás, qué pasa con la elegida, y el buscador y los filtros: `npm run prueba:secciones-tareas`.
Lo urgente de la persona, siempre a la vista (`vistas/dashboard/dia.ts`, `esUrgenteMia`; `copia-vieja.ts`): que vaya primero en cada
lista, que ningún tope lo corte (Táctica también), «urgentes», que no mira los otros filtros, las pastillas de los filtros que rigen, y el aviso de que un
repositorio con tareas quedó atrás: `npm run prueba:urgentes`. Del lado de telar (`telar hoy`, `pendientes`, `telar objeto tarea:` y lo que
doctor compara entre máquinas), `pruebas/test_tareas_a_la_vista.py`.
Que ninguna vista esconda una tarea abierta de la persona sin decirlo: una de cada situación (pospuesta, sin fecha, vencida hace
mucho, en «algún día»…) en cada lista, sin fallas esperadas; y que ninguna muestre, cuente ni nombre una de otro mundo que el puesto. Lo que una vista no trae porque no es de ahí está en
`NO_ES_DE_AHI`. Un archivo nuevo que lea las tareas del día tiene que
entrar en ella: `npm run prueba:tareas-en-cada-vista`; en la terminal, `test_tareas_a_la_vista.py`, `EnCadaLista`.
Las que todavía no se muestran y las de cadencia: que el día las reparta, que la lista las muestre en su lugar y con su
día, el ícono y el filtro de la clase, y posponer (dentro del plazo, más allá, «ya», la de otro proveedor):
`npm run prueba:proximas`. Del lado de telar, `pruebas/test_desde_y_clase.py`.
La cobertura de cada proyecto en esas secciones (`vistas/dashboard/cobertura.ts`): cuál está activo, su próxima acción, el
hueco y con qué filtros sale, y los hitos con quién los prepara: `npm run prueba:cobertura`. Del lado de telar,
`pruebas/test_cobertura.py`.
La lista por clase: en qué grupo va cada una, su orden, los huecos juntos, y que lo plegado no se mezcle con lo de los
proyectos: `npm run prueba:por-clase`.
La revisión, un agrupamiento de «tareas»: qué va en cada sección y qué no sale, por qué está cada una, lo que se pliega y se
recuerda, confirmar o reabrir un cierre, responder con d, y volver a la lista por importancia: `npm run prueba:revision`. Del
lado de telar, `pruebas/test_cerrar_con_razon.py`.
El filtro por el área, por el estado y por el producto del proyecto (`vistas/dashboard/filtros-tarea.ts`): elegir varias sin que
el menú se cierre, cómo se cruzan, soltar una, sus cuentas, «sin área» y «sin proyecto», la revisión con sus huecos, que se
recuerden al recargar aunque los proyectos lleguen después, y el producto que un proyecto es o usa (uno que usa dos, en los dos;
«sin producto»): `npm run prueba:filtro-area-estado`.
La prioridad que sube sola: la curva, cuál manda, cómo se fija y que mover la fecha numere la tarea, en `pruebas/test_se_acerca.py`;
cómo se ve y dónde queda la fila, `npm run prueba:sube`.
Cómo pide la página al abrirse (`cli.ts`): que lo pesado (el día, las esperas, los bloques, los proyectos) vaya de a
`PESADAS` a la vez y la lista de hilos salga igual, que la configuración que piden varios a la vez salga una sola vez
(y de nuevo después de un cambio), y que lo último leído vuelva al recargar la pestaña (un despliegue) y no lo de otro
día: `npm run prueba:pesadas`. Del lado de telar, lo que hacía lento al servicio (resolver la misma ruta miles de veces
por pedido, el YAML de los mismos frontmatters, el proceso aparte de `telar.aparte` y lo que guarda `telar.alla` de los
proveedores, que un cambio por la API olvida): `pruebas/test_serve_lento.py` y `pruebas/test_alla.py`.
Las confirmaciones (los botones de `componentes/boton.ts`, «la tecla en el pie», y sus teclas, `web/botonera.ts`): que lo
que destruye vaya en el de peligro con ⌘⌫ y abra con el foco en «cancelar», que ⏎ haga el botón que tiene el foco y la tecla
de cada celda la suya, que una sostenida no haga nada, que cada confirmación de la página que dice un verbo que destruye lo
pida (`{ destruye: true }` en `ui.aviso`) y esté en el catastro del catálogo (`CONFIRMACIONES`), y las que no pasan por
`preguntar` (contestar, escribir, la instrucción, la mudanza, soltar en la terminal): `npm run prueba:confirmar`. En la página,
sin tocar nada, `window.telar.ensayoConfirmar('borrar')` en la consola (también `archivar`, `descartar`, `traer`, con
contenido largo, y `permiso`, con tres botones) abre una de verdad y dice qué se apretó; `ensayoMudanza('servidor',
'pregunta')`, la mudanza en su pregunta.
El portapapeles (`web/portapapeles.ts`, todo lo que la página copia): que el botón del aviso copie en su mismo clic o ⏎
(`enElClic` de `preguntar`) y no después del `await`, el texto exacto, el foco de vuelta, y la escritura armada en el gesto
(un ClipboardItem con promesa) que escribe lo que llega después o nada, con un navegador de mentira que hace lo que Safari:
`npm run prueba:portapapeles`. Lo mismo en WebKit, Chrome y Firefox de verdad (Playwright), por http y por https, con un
WebSocket real que devuelve lo seleccionado como el OSC 52: `npm run prueba:copiar-webkit` (necesita
`npx playwright-core install webkit chromium-headless-shell firefox`; sin ellos se salta, y no corre en CI). En macOS
guarda el portapapeles y lo devuelve al terminar. El WebSocket de mentira de Playwright (`routeWebSocket`) no sirve para
esto: sus mensajes llegan como un gesto, y en WebKit copia lo que Safari no. `playwright-core` va fijo en la 1.58.0: el WebKit de la
1.65 se cae al abrir en macOS 26.0.
Abrir una dirección de afuera en una pestaña nueva (`web/abrir.ts`: los enlaces de la terminal, `ui.abrirExterno` y
el visor): Safari la abre solo en el gesto que la pide. Vale el `mouseup` en que xterm activa un enlace, sus
microtareas y un `setTimeout` de 0; no vale después de un fetch ni de un `setTimeout` de 1,5 s. Para la pestaña,
entonces, el fetch no hereda el gesto, al revés que para el portapapeles. Y con `noopener`, `window.open` da null
abra o no, así que nadie se entera. Por eso se abre vacía, sin `noopener`, con el `opener` cortado y la dirección
cargada desde ella con un enlace `noreferrer`; si no abre, un aviso con un botón que abre en su clic. La prueba con un
navegador de mentira que hace lo que Safari: `npm run prueba:abrir`. En WebKit, Chrome y Firefox de verdad, por http
y por https, con xterm.js y el mouse de la terminal puesto y sin él, que un clic en un hipervínculo OSC 8 y en una
dirección suelta abra en el `mouseup`, a la dirección exacta, sin `opener` y sin `Referer`:
`npm run prueba:abrir-webkit`. Los navegadores de Playwright abren todo, aun sin gesto, así que el bloqueo de Safari lo
mide `npm run prueba:abrir-safari`: un WKWebView con el motor de Safari de la Mac y su bloqueo puesto
(`pruebas/safari/ventana.swift`, con swiftc), con clics de verdad. Su ventana queda fuera de la pantalla y no toma el
foco (los clics van directo al WKWebView). No corre en CI ni en la suite, y fuera de macOS se salta.
Llevar un hilo a otra máquina desde su menú (`web/llevar-destinos.ts`): una fila por máquina, de `[remotos]` y del bus,
con su nombre; la que no contesta, apagada y con su porqué; un hilo de otra máquina, traerlo aquí o que la suya lo lleve a
una tercera; y en el menú (happy-dom) que una fila apagada no se elija ni con un clic ni con ⏎ y que se encuentre
escribiendo la máquina o «pasar»; y adónde sigue la página a un hilo que se fue (`web/donde-vive.ts`: abierto aquí, en
otra máquina, en camino, o su ventana de aquí reabriéndose, sin decir «retómalo» de uno abierto en otra parte; y que solo
siga al que se vio abierto donde se lo miraba; y lo que dice el panel de la mudanza en cada paso, `web/mudanza-texto.ts`):
`npm run prueba:llevar`. Del lado de telar (que aquí no se cierre ni se archive nada hasta que allá lo abrió, el
destino caído o sin respuesta, esperar el turno del agente venga de donde venga la orden, el agente que se lleva a sí
mismo, traer aparte con su progreso por el bus), `pruebas/test_servidores_y_mudanza.py`; la copia de a pedazos (solo
lo que falta, su carpeta `<sid>/`, un corte que se retoma, la copia de allá que se siguió por su lado, lo que allá no
acepta), `pruebas/test_replica.py`, con las dos máquinas en un proceso; lo que no es la conversación (lo sin subir que
es del hilo y lo que no, subir solo eso, el repositorio de allá al día, su registro y su casilla), `pruebas/test_sin_subir.py`,
con repositorios de git de verdad; el dueño de cada hilo y su época (lo que publica el nodo, condicionado; ceder,
tomar y echarse atrás, también a la vez; lo que el nodo arregla de un traspaso a medias), `pruebas/test_dueno.py`, con un
almacén del bus en memoria que tiene revisiones (`comun.KvDeMentira`). Seguir aquí con la dueña apagada (la copia, el aviso de lo que falta,
tomarlo con la época, la que vuelve y cede sola, el aviso de la franja) y los archivados de otra máquina (se ven como de
allá, retomarlos va allá), `pruebas/test_seguir.py`; en la página, la fila «seguir aquí» en `prueba:llevar` y su panel
en `prueba:mudanza` (`window.telar.ensayoSeguir()` lo muestra sin tocar nada). El panel cuando hay algo que elegir (lo que muestra, «subir y llevar», «llevar
igual», no llevarlo, traer con el progreso de allá), con un DOM y un telar de mentira: `npm run prueba:mudanza`; en la
página, sin mover nada, `window.telar.ensayoMudanza('servidor', 'subir')`. Entre dos máquinas de verdad, sin tocar los
hilos de nadie ni desplegar, `scripts/probar_mudanza.py`: un telar aparte en cada una (su carpeta, su tmux, su carpeta
de Claude y un `claude` de mentira) que contesta solo los pedidos de la mudanza con un nombre de máquina propio; su
docstring dice los pasos, y `transporte` mide solo la copia en las dos direcciones. Para lo que no es la conversación
tiene `escribio` (que su conversación escribió un archivo), `registro`, `mensaje` (en su casilla local) y `rama` (un
hijo con rama de mentira); el repositorio de juguete se arma a mano, con un origen desnudo en una de las dos. `atender`
corre el nodo de verdad a medias (sus vueltas, su vigía y los pedidos de la mudanza, nada de lo que tocaría a la persona)
con el registro en un almacén aparte (`TELAR_BUS_HILOS`, que pone `entorno.sh`; `borrar-almacen` al terminar); con
`E1_PARAR=tomado` o `abierto` se muere en ese paso de una llegada, para ver que nunca quedan dos agentes vivos
(`vivos`, en cada máquina, y `registro-bus`). Las fotos de las dos van a otro almacén (`TELAR_BUS_ESPEJO`), así que
la etapa 4 se prueba entera: se mata el `atender` de una y se congela a su agente (SIGSTOP al proceso del panel primero y
después al del agente: el `sh` que lo lanzó le manda SIGCONT a un hijo detenido; el sandbox de Claude Code no deja
mandar señales a procesos que no lanzó), y a los dos minutos la otra lo puede seguir (`telar hilo seguir juguete --si`).
Lo que el lienzo de un módulo pide y la página atiende sola, sin el servidor ni permiso (`menu`, `abrir`,
`instruccion`, `opciones`): `npm run prueba:lienzo`. Los componentes que recibe un lienzo que los pide
(`src/lienzo/componentes.ts`, `"componentes": true`): lo que va en línea y en qué orden, que se lean una vez y que sin
ellos el lienzo quede como antes, y ya en el lienzo, con un DOM, las pestañas que no caben en el «⋯» y su menú pedido a la
página, un filtro plegado y el ✕ del buscador: `npm run prueba:lienzo-componentes`.
Las ventanas que piden los módulos (`componentes/ventana-modulo.ts`, `web/ventanas.ts`; la de un chat de foco): lo que
lleva (todo escapado, la raya de lo nuevo, el pie con teclas, y lo obvio como ícono: cada botón de ícono con su nombre en
el title y el aria-label, en el pie su tecla delante, y la palabra si el módulo no declara un ícono que la página conozca), y con un DOM y un telar de mentira, que llegue una y salga,
varias juntas en una, responder con ⌘⏎ por la consulta que dice la ventana y verlo salir (o no, con lo escrito de vuelta
en la caja), aplazar y que vuelva, ⎋ que aplaza y nunca da por visto, otro mundo sin pedirlo ni dejarlo abierto, el
silencio (a mano y en una reunión), no robar teclas (quieta mientras se escribe en otra parte; un clic la toma) y que se
cierre sola si la atendieron en otra pestaña: `npm run prueba:ventanas`. Del lado de telar (`[ventanas]` del manifiesto,
lo de otro mundo que no llega, lo no declarado que no corre, el silencio, la API, `buscador` de un tipo de objeto):
`pruebas/test_ventanas.py`. En la página, `window.telar.ventanas` (`revisar()`, `silenciar()`, `abierta()`).
La franja de avisos (arriba de la barra de hilos: el estado del sistema y de los hilos; el componente, `componentes/franja.ts`;
lo que se avisa, `web/avisos.ts`; lo que mira la conexión, la sesión y las otras máquinas, `web/vigia.ts`): su orden, lo que
dice tranquila, el «+N», la lista (sus datos en filas y su pie, sin prosa), el punto, lo que se va solo, lo que quedó detenido sin que nada lo diga (una cadena
de mensajes cortada o un hilo en la pregunta de confiar, `web/detenidos.ts`) y lo que dice un archivo de aviso (`[avisos]`, y lo visto,
`web/avisos-archivos.ts`), lo que telar no responde a tiempo, una vez aunque falten varias lecturas (`web/tarda.ts`; en las
pantallas no se dice: `cli.motivo`, y la que lo pidió insiste con `cli.insistir`) y los repositorios que no están al día (atrás, divergido, sin subir, de otra máquina, «traer» y el
atajo que sincroniza, `web/repos-al-dia.ts`), `npm run prueba:avisos`; y en la página, sin que nada falle,
`window.telar.ensayoAvisos('varios')` en la consola (también `sin-conexion`, `fuente`, `archivo`, `repos` y `ninguno`, que los quita; con `true` de
segundo argumento, la lista abierta). Del lado de telar (el fetch con tope, sin red y colgado, las cuentas, traer y lo que git
se niega a pisar, traer solo, juntar y subir solo lo de telar, lo que no toca, `[al_dia]` y la API), `pruebas/test_repos_al_dia.py`, con repositorios de juguete y su origen desnudo.
Lo que se hace en la página y no sube (`web/solo-aqui.ts`: las marcas de `X-Telar-Commits`, cuándo se pregunta y se deja de
preguntar, un solo aviso que cuenta varias, y que lo que subió no diga nada): `npm run prueba:solo-aqui`. Del lado de telar, la
cabecera y `GET /commits`, `pruebas/test_solo_aqui.py`; subir aparte cuando lo que llega toca lo sucio de otro, y lo que dice
doctor de lo que quedó sin subir, `pruebas/test_git.py`.
La línea de lo hecho, debajo de la franja (lo sin ver de un resultado con `pasadas`, las pasadas y lo suelto; el componente,
`componentes/pulso.ts`; lo que lee y marca visto, `web/pulso.ts`): lo que dice la línea, lo que lleva la ventana y lo que
pide a la API, con un fetch de mentira (lo que cambió y su causa, la pasada sin cambios), y lo mismo con cada mundo puesto
(trabajo, personal, ambos: lo que se ve, las cuentas, el resumen de las de antes y lo visto por mundo),
`npm run prueba:pulso` (también varias vistas con pasadas a la vez y la de un ciclo, y que la línea mida `--pantalla-barra-alto`, como la franja, en el teléfono también); y en la página, con pasadas de mentira de los dos mundos, vistas con el mundo puesto, y sin marcar
nada, `window.telar.ensayoPulso()` en la consola (`false`, solo la línea; `'ciclo'`, además la línea y la ventana de un ciclo; `'feedback'`, con los botones de lo que la persona dice de cada cosa). El mundo de cada cosa y lo visto por mundo, del lado de telar: `pruebas/test_pasadas.py`; las de un ciclo, `pruebas/test_pasadas_ciclo.py`.
Lo suelto (`telar hecho`), lo visto por llegada con las dos mezcladas, «deshazlo» y el registro de antes: `pruebas/test_lo_hecho.py`.
El orden de una pestaña de lectura (lo de la persona, la prioridad, lo más nuevo arriba; sin tope; sin esos campos, el
del proveedor) y cómo se ve la prioridad en su fila y en su ficha: `npm run prueba:leer`. La ficha de una lectura (`vistas/dashboard/leer.ts`,
`media/css/leer.css`), con un DOM (happy-dom) y un fetch de mentira: su jerarquía (el título, de dónde viene, por qué
está aquí y el original arriba; una sección por cosa con su cabecera, lo del curador con su primer párrafo, los
comentarios con su fecha, «más» plegada), el original en el visor, en la web o sin copia, los tres actos por su `rol`
(relevante o no sin porqué y marcado, vincular y quitar al tiro una conexión sola, guardar aparte; uno a la vez), lo
que dice el campo del comentario, plegar una sección y recordarlo, una ficha sin roles con sus acciones tal cual, y las
notas del grafo de su repositorio; y la ventana de vincular (`componentes/vincular.ts`, `vistas/dashboard/vincular.ts`, `media/css/vincular.css`, su prototipo en `/componentes#vincular`): la frase como campos, la nota rotulada, lo que falta, vincular, quitar y cancelar, y «vínculos» con la frase de cada uno: `npm run prueba:leer-ficha`. La barra de mensaje con un destino propio de la vista
(el comentario), en `npm run prueba:mensaje`; lo que telar acepta en `{conexiones}` con `cualquier_nota` y los campos de
los actos, `pruebas/test_ordenes.py`. En la página, con un feed de juguete y sin tocar el de verdad:
`scripts/medir.py` le pasa su entorno a la página y esta a sus proveedores, así que una variable que el proveedor lea
para apuntar a un feed de juguete llega hasta él. Lo que lee telar de cada fila
(`prioridad`, `de`, `fecha`, también dentro de `campos`): `pruebas/test_tareas.py` (`DeYFecha`) y
`pruebas/test_ordenes.py` (`VistaDeLectura`).
Los hilos dormidos (telar.dormir) en la página (`web/dormidos.ts`): qué hilo es lo que se muestra, que lo que se muestra
se diga al cambiar y cada 30 s sin pedir despertar a nadie, y qué dice la foto de otra máquina de uno que duerme allá
(`dormidoAlla`), con un reloj y una API de mentira: `npm run prueba:dormidos`; en la misma prueba, con un DOM
(happy-dom), el modal sobre su terminal (`web/dormido.ts`, `componentes/dormido.ts`): que mostrarlo no lo despierte (el
campo vacío, listo y con el foco), su texto, su fondo animado (la animación de `ANIMACION_DORMIDO`, con la semilla del
hilo), ⏎ y el botón que despiertan con lo escrito, la falla que se dice y se queda, la lista atrasada que no lo trae de
vuelta, el de otra máquina (por su foto, con su gracia más larga) y el de una mudanza. En la página, sin dormir a nadie, `window.telar.ensayoDormido('sin-actividad')` en la consola (también
`pedido`, `yendose`, `falla` y `quitar`) sobre la terminal que se ve; en el catálogo, `/componentes#dormido`. Su
aro tenue en HILOS, AGENTES y los de otra máquina, en `npm run prueba:barra`. Del lado de telar (lo que se lee de la
pantalla, cada regla que lo protege, dormir y despertar con un multiplexor falso y en un tmux de verdad con un agente de
mentira, el ⏎ que lo despierta, que `telar mirar` e `ir` no lo despierten, desde cuándo duerme en la foto): `pruebas/test_dormir.py`. En la máquina, sin dormir a nadie, `telar hilo dormir --seco`.
El socket propio de tmux y su mudanza (`[tmux] carpeta`, `telar tmux mudar-socket`; docs/configuracion.md, «[tmux]»):
`pruebas/test_socket_propio.py`. Lo suelto (la línea marcada de la shell, la clave, el socket fijado de un proceso,
cómo se programa en launchd y en systemd, lo que dice doctor) va sin tmux; la mudanza entera, de punta a punta y contra
tmux de verdad, en un telar de juguete: su servidor de tmux en una carpeta temporal (cada llamada con `-S` o con el
`TMUX_TMPDIR` de la prueba, sin `TMUX`), su configuración y su estado aparte, un hogar de juguete (sus `~/.profile` y
`~/.zshenv` son de la prueba), un `claude` de mentira que se queda quieto y ningún servicio (en ese hogar no hay launchd
ni systemd de telar). Arma cuatro ventanas (despierta, dormida, shell, despierta y trabajando), corre `--seco` y mira
que nada cambió, corre la mudanza en un proceso aparte, como la correría launchd, y revisa el servidor viejo muerto por
su ruta, las ventanas en su orden en el nuevo, cada agente retomando su conversación, la dormida con su programa que
espera y su registro al día, la shell de juguete diciendo el socket nuevo y el informe; y que se niega adentro del tmux
que mataría y pasada su hora tope. En la máquina, sin tocar nada, `telar tmux mudar-socket --seco`.
Los otros estados de una terminal, con la misma capa, el mismo lugar y el mismo título que el dormido
(`componentes/estado-terminal.ts`, `media/css/estado-terminal.css`; puesto en la terminal, `web/terminal-falla.ts`): el
hilo no existe, su terminal no se pudo abrir o su máquina no responde, sobre la animación de `ANIMACION_FALLA`. En la
misma `npm run prueba:dormidos`: las dos líneas sin repetir el nombre (lo que dijo telar, corto), los botones de cada caso
(retomar si está en el archivo, reintentar si puede ser pasajero, despertar al volver y escribirle si su máquina no
responde, y siempre la salida), ⏎ y ⎋, la animación y su tinta, el teléfono. En la página, sin tocar ningún hilo,
`window.telar.ensayoFalla('no-existe')` (también `archivado`, `no-abre`, `no-abre-solo`, `fuera`, `fuera-en-cola` y
`quitar`), o de verdad, `python3 scripts/medir.py "hilo:<un nombre inventado>/term"`; en el catálogo, `/componentes#dormido`.
Adónde va la página al descartar el hilo que se mira (al que sigue en la barra, o al de antes; sin otro, al dashboard;
también si se lo miraba en otra máquina, «rem:…») y la salida del modal (`src/vistas/hilos-vecino.ts`, `telar.vecino` y
`telar.salir` en `web/ordenes.ts`): `npm run prueba:barra`.
Una máquina fuera de línea en la página (`web/alcance.ts`): desde cuándo en palabras, la nota de la franja con sus hilos
inalcanzables y su cola, lo que se hizo de la cola al volver, la ayuda de un hilo inalcanzable y el cuadro de su terminal
y de su conversación con la banda de botones de la casa, `npm run prueba:alcance`; sus filas en la barra (el aro de «sin
noticias», ni dormido ni trabajando), en `npm run prueba:barra`, y que abrir uno que dormía allá no lo deje en cola, en
`npm run prueba:dormidos`. Del lado de telar, con dos nodos de mentira (en línea, fuera de línea, con un telar de antes):
despertar por el bus y a la cola, la cola al volver, lo que hace el dueño, lo que dicen `telar hilo despertar`, `leer`,
`telar mensaje` y `telar hilos --red`, y `/pty` cerrando con desde cuándo: `pruebas/test_alcance.py`.
El ancho de la barra de hilos y de la ficha de un hilo, arrastrando su línea (`web/anchos.ts`): la franja de agarre, el
arrastre en vivo con pointer events, los topes (el centro nunca con menos de 480 px), el doble clic que vuelve al de
fábrica, lo recordado por pantalla (y sin almacén), plegada y en el teléfono, y que la terminal reciba un solo ajuste al
soltar; y el borde de la terminal (su franja según la posición, el arrastre de columna en columna, 80 columnas a todo el
centro, el doble clic que vuelve a `[terminal] columnas`, que ⚙ terminal olvide lo arrastrado y un solo resize a tmux),
con un DOM que hace la disposición de la página: `npm run prueba:anchos`.
Abrir un hilo con una lectura (el ícono de la instrucción en la barra de su ficha, con su tono y su ayuda, y lo que manda
la ventana: un hilo nuevo llamado como ella, con lo que la ficha tiene como contexto libre, sin fila ni dirección), con
un DOM y un fetch de mentira: `npm run prueba:leer-hilo`.
Las pestañas y la barra de mensaje, y la lista de tareas que la usa, con un DOM (happy-dom), un modelo de
mentira y un fetch que anota lo que se pide: las teclas de las pestañas (← → Inicio Fin, solo con el foco en una, sin que
sigan a los atajos), la que la vista marca sin repintar y las que no caben (`web/pestanas.ts`, `acomodar`, con anchos de
mentira: al «⋯», la abierta siempre a la vista, lo nuevo y la cuenta que pide de una escondida en el «⋯», las flechas
que llegan al «⋯» sin abrir nada, su menú con ⏎ y ⎋, y al ensancharse todas de nuevo); de la barra de mensaje (`web/mensaje.ts`), el destino de fábrica
(su hilo, «buscando» mientras telar lo dice; sin hilo propio, el primer agente; sin cosa, `[instruccion] destino` o uno
nuevo; recién abierta la página, espera a los hilos en vez de caer en otro), lo que manda (`POST /actuar`, como la
instrucción), ⏎ y ⌘⏎ envían y ⇧⏎ no, ⎋ suelta el campo, lo que dice después y si falla, el borrador compartido con la
ventana de la instrucción, que no toma el foco sola ni les pasa las letras a los atajos, que repintar deje lo escrito y el
foco, y el mundo en el selector (solo lo del puesto, como en ⌘K); y la lista de
tareas (`lista-tareas.ts`) de arriba abajo (buscador, filtros, todas las filas en el orden de fábrica, acciones de la
elegida; elegir otra cambia el pie sin repintar la lista, y de ella se habla): `npm run prueba:mensaje`. Su HTML, su CSS (sin esquinas
ni otra letra, solo tokens) y que el catastro de pestañas del catálogo diga la verdad, en `npm run prueba:componentes`.
Que sea una sola para toda la página (`web/barra-unica.ts`): de qué habla en cada caso, que lo escrito siga al abrir otra cosa y vaya
sobre lo abierto al enviar, la ✕, mudarse al visor y volver, ⌥H y ⎋, escribirle a un hilo de aquí (por telar, y qué dice si
quedó en su casilla) o por el bus, que nada más pegue y mande por la terminal de la página, y que ninguna pantalla ponga una propia: `npm run prueba:barra-unica`.
En la página, `window.telar.barraMensaje({ contexto, a })` da el HTML de una barra para ponerla donde sea y probarla de
verdad: lo que se envía, sale (a un hilo de juguete, nunca a uno de verdad).
«Conversar sobre esto» (`web/conversar.ts`: el destino «conversar» de la barra y su panel, encima de ella): lo que
se pliega de un mensaje de la persona (el contexto y el encuadre que telar agrega), la fila del panel (cuántos mensajes,
hace cuánto, ⌃ ⌄ ↗ según su alto), y con un DOM y un telar de mentira, en una lectura y en «tareas», lo que manda
(`POST /conversar` con la cosa de contexto), el panel en su hueco con la conversación y lo enviado tenue, que repintar
deje el mismo panel, abrirlo, agrandarlo y cerrarlo, otra cosa sin el suyo, la conversación como destino de entrada
cuando ya hay una, y el ensayo: `npm run prueba:conversar`. Del lado de telar (abrir el hilo sin foco en la carpeta de
la cosa, ligarlo, escribirle después sin el contexto, abrir otro si el suyo ya no está, renombrar y soltar, la API),
`pruebas/test_conversar.py`. En el teléfono (también en `npm run prueba:conversar`): cerrada de entrada, con su alto aparte,
y el ícono de la barra de mensaje con cuántos mensajes, que la abre al alto de la última vez y la cierra; al enviar, se abre
sola. Los actos de una lectura en la barra de arriba (`actosEnBarra`), en `npm run prueba:leer-ficha`. En la página, sin
hilos de verdad, `window.telar.ensayoConversar('abierta')` (también
`cerrada` y `grande`) pone una conversación de juguete en la barra a la vista: lo que se le escriba no sale de la página.
La conversación de un hilo (⌥C), igual: `window.telar.ensayoConversacion()` cubre la página con la de un hilo de
juguete (una respuesta con título, listas, tabla y pasos; `quitar` la saca), para mirar cómo se lee:
`scripts/medir.py dashboard --js "window.telar.ensayoConversacion()" --captura`.

Las pruebas de Python se corren como el CI: con telar instalado con `pip install -e '.[serve,bus,pruebas]'`
(sin los extras, las de la API y el bus se saltan), `python -m unittest discover -s pruebas` (escritas como
`unittest`, no como funciones sueltas de pytest: el CI no las vería). El mod de Claude Code tiene las
suyas: `claude plugin test` en `src/telar/mod/`, y `claude plugin validate --strict src/telar/mod`.

Mientras se trabaja, con pytest: `PYTHONPATH=src python3 -m pytest -q pruebas`. La suite completa (la carpeta
`pruebas`, o pytest sin nada desde la raíz) corre en 4 procesos con `--dist loadscope` si está pytest-xdist (viene en el
extra `pruebas`; `pruebas/conftest.py`): 25 s en vez de 74 en un MacBook Air M2. `loadscope` deja cada archivo o clase
entero en un proceso: las de tmux de verdad (`test_mux_tmux_real`) fallan repartidas de a una. `-n` manda (`-n 0`, en
uno); un archivo suelto corre en uno, y sin pytest-xdist todo corre en uno (el encabezado de pytest lo dice). Como mucho
dos suites completas a la vez en la máquina, entre todos los hilos y las cuentas: la tercera espera su turno (`flock`
sobre `/tmp/telar-pruebas.turno.0` y `.1`, `comun.turno`) y dice que espera y quiénes corren (su pid, su hilo y su
carpeta); entra sola cuando una termina, aunque haya muerto. Un archivo suelto no pide turno.

Las pruebas no tocan lo vivo de quien las corre. Un hilo las corre desde su panel, con `TMUX`, `TMUX_PANE` y
`TELAR_HILO` de verdad y con la configuración y el estado de telar en su lugar de siempre: así, un `tmux kill-server`
de una prueba mató el tmux de la persona con todos sus hilos, y una prueba le cerró la ventana a un hijo (18-nov-2026).
Antes de importar una sola prueba (`pruebas/conftest.py` con pytest; con `unittest`, la primera que importa `comun`),
`comun.aislar_sesion` saca del proceso esas tres, las demás `TELAR_*` (menos `TELAR_NATS_SERVER`, que elige las del
bus), las de la sesión de Claude Code y de otro multiplexor (`telar.entorno`), `CLAUDE_CONFIG_DIR`, `HISTFILE` y
`ZDOTDIR`; y deja `HOME`, `XDG_CONFIG_HOME`, `XDG_STATE_HOME`, `XDG_DATA_HOME`, `XDG_CACHE_HOME` y `TMUX_TMPDIR` en una
carpeta temporal de la sesión, que se borra al salir junto con el servidor de tmux que alguna prueba haya dejado ahí.
El hogar de la sesión lleva una identidad de git de juguete (`comun.GITCONFIG`), la misma en toda máquina: el CI no tiene
ninguna, y la que necesitaba la de quien las corre fallaba solo allá. También se saca `INVOCATION_ID`, la marca de systemd
de que se corre en una unidad suya (el runner de GitHub es una). Lo que telar lee de la máquina por
una ruta fija (la puerta en `/etc/telar/puerta.toml`, `/etc/telar/alojados.d`, `/etc/telar/personas.d`, `/run/telar`,
`/opt/telar-puerta`) apunta a `comun.maquina()`, una carpeta de la sesión que no existe (`comun.aislar_maquina`); el
ayudante de root que cargan las pruebas de alojamiento, también: en el servidor, con la puerta instalada, 38 pruebas
pedían la cuenta de Tailscale de su persona de mentira (26-nov-2026). Sin esto, la suite escribía en el
`commits.log` y el `concesiones.json` de verdad, en la caché de gws y en la historia de bash de la persona. Es una red,
no un permiso: la prueba que usa tmux sigue en su servidor propio (`comun.socket_tmux`) y lo mata con
`comun.matar_tmux`, con `-S`; nunca un `kill-server` a secas. Cada archivo de pruebas importa `comun`, para que correr
uno solo con `unittest` también quede aislado (lo revisa `pruebas/test_sesion_aislada.py`, con lo que ve una prueba
adentro). Que la red aguante se prueba con `python3 scripts/senuelo.py` (o `--unittest`, o con los archivos que se
quieran): corre la suite con `TMUX`, `TMUX_TMPDIR`, `TELAR_HILO` y las carpetas de la persona apuntando a señuelos, y
falla si alguno cambió. Las de la página (`npm run prueba:*`) no lanzan procesos ni leen el entorno: no la necesitan.

Tampoco tocan sus servicios. La suite corre en el servidor con la cuenta que tiene ahí el bus: 79 pruebas de alojamiento
llegaban a `systemctl --user reload telar-bus` de verdad, y cada corrida cortaba los mensajes entre hilos (16-dic-2026).
`comun.aislar_servicios` pone antes de todo en el `PATH` un doble de `systemctl`, `systemd-run`, `loginctl`, `launchctl`
y `crontab` (`comun.REALES`) que no hace nada y sale con error; corta antes de lanzarlo al que se llame por su ruta o con
otro `PATH`; y apunta `XDG_RUNTIME_DIR` a la sesión, sin el D-Bus de la persona. **La prueba que quiso correr uno falla**,
con pytest y con `unittest`, aunque el código se trague el error, y dice cuál: lo que le falta es un doble de quien lo
llama (`mock.patch.object(unirse, "recargar_bus", …)`) o un programa suyo antes en el `PATH`, como en `test_desplegar`.

Necesita telar instalado editable (`uv tool install --editable '.[serve,bus]'`): así `telar` corre el
código del repositorio. Los tipos de la página: `npm run tipos` en `pagina/`. Lo que se commitea en
`src/telar/web/` es lo que sale de `npm run navegador`, y el CI lo comprueba.

## La suite: en el servidor, `scripts/suite-servidor`

**Cuándo.** Mientras se trabaja, solo las pruebas de lo tocado. Antes de dar algo por listo: los tipos (`npm run
tipos`) y las `prueba:*` de lo tocado; **la suite completa solo si se tocó Python o algo que Python lee** (lo que está
bajo `src/telar`, `pruebas/`, `pyproject.toml`, `ejemplo/`, un `modulo.toml`…). Un cambio de solo CSS o TypeScript no la
necesita. Y no en el laptop, que comparten los hilos: en el servidor, con una orden. Toda rama con un fragmento en
`changelog.d/` corre además `pruebas/test_changelog.py`, aunque solo toque la página: lo lee como lo leerá la fusión.

```
scripts/suite-servidor                       # todo: Python, los tipos, lo compilado y las prueba:* del CI
scripts/suite-servidor --solo-python         # solo Python (pytest con xdist, y compileall como el CI)
scripts/suite-servidor --solo-pagina         # los tipos, lo compilado y las prueba:* del CI
scripts/suite-servidor prueba:leer tipos     # solo esas partes (python, tipos, compilado o una prueba:*)
scripts/suite-servidor --dry-run             # qué haría, sin conectarse
```

Copia esta carpeta con rsync a `~/suite/<rama>/arbol` en el servidor (lo que git versiona y lo nuevo sin ignorar; sin
`.git`, `node_modules` ni lo que `.gitignore` ignora; lo sin commitear también va, y la línea final lo dice), y corre
allá este mismo archivo (`--en-servidor`) por ssh, con un tope (`--tope`, 20 min). Allá, el venv con las dependencias
de `pyproject.toml` y sus extras `serve,bus,pruebas`, y los `node_modules` de `pagina/package-lock.json`, viven en
`~/suite/.entornos/<py|node>-<hash>`: se rehacen solo si cambia el hash de su archivo (o la versión de Python o de
Node), y sirven a todas las ramas, porque telar no se instala en el venv (corre con `PYTHONPATH=src`). Python corre en
paralelo con la página; la salida completa de cada parte queda en `~/suite/<rama>/registro/<hora>/` (las últimas 5
corridas), y aquí vuelve una línea por parte, con la cola de lo que falló:

```
suite-servidor · mi-rama @ 3047f7e9 · telar:~/suite/mi-rama
  ✓ python      3371 passed, 10 skipped, … in 90.25s · pytest, repartida con xdist  (91 s)
  ✓ tipos       pasó  (12 s)
  ✓ compilado   src/telar/web es lo que sale de compilar  (15 s)
  ✓ prueba:*    45 de 45 pasaron (en 2 a la vez)  (45 s)
  todo pasó en 110 s (rsync 9 s; entornos: venv reusado, node_modules reusado) · la salida completa: telar:~/suite/…
```

Sale con 0 si todo pasó, 1 si algo falló y 3 si no pudo correr. Cada corrida borra las carpetas `~/suite/<rama>` de
este repositorio cuyas ramas ya no existen aquí (las marca un `.suite-servidor`; lo que no lo tiene no se toca) y los
entornos que nadie usa hace tres días. Medido el 29-nov-2026: 155 s en frío (la primera copia, 48 s, y los entornos
por hacer), 110 s en caliente (rsync 9 s); casi todo es pytest (unos 97 s en los 4 procesos del servidor, contra 25 s
en el laptop). El servidor es
`TELAR_SUITE_HOST` (o `--host`; de fábrica `telar`, un nombre de `~/.ssh/config`), la carpeta `TELAR_SUITE_DIR` (de
fábrica `suite`, en el hogar de allá) y el ssh `TELAR_SUITE_SSH` (de fábrica `ssh`). Lo que no hace, a propósito: nada
de tuberías largas por ssh ni base64 (rsync y una orden con su respuesta en una línea), y cada ssh con su conexión propia
(`ControlPath=none`): a través de la conexión maestra de `~/.ssh/config` (`ControlPersist`), rsync copiaba todo y no
terminaba nunca. Sin servidor, `pruebas/test_suite_servidor.py` la prueba en seco y contra un ssh de mentira.

## Comprobar en el navegador: `scripts/medir.py`

Para ver si un cambio de la página quedó como se quería (el alto de una barra, dónde cae un botón, cómo se ve en el
teléfono) sin manejar el navegador a mano. Levanta la página de esta copia con `scripts/dev.py --juguete` en un puerto
libre propio, entra con la llave sin imprimirla, abre una sola sesión de agent-browser con nombre propio, recorre las
pantallas pedidas y devuelve, de cada una, lo que se pidió. Al terminar, pase lo que pase (un error, ⌃C, un tope),
cierra el navegador y apaga la página; lo que dejó una corrida que murió sin poder limpiar (un `kill -9`), lo limpia
la siguiente (su archivo de estado, en `$TMPDIR/telar-medir-<uid>/`).

```
python3 scripts/medir.py todas -s .pantalla-barra -s .franja          # el rectángulo de cada una, en todas
python3 scripts/medir.py calendario proyectos -s .pantalla-barra -e height,padding-top
python3 scripts/medir.py config:modos hilo:Faro/lectura --captura      # y una PNG de cada pantalla
python3 scripts/medir.py todas -s .franja --telefono --json            # como un teléfono, en JSON
python3 scripts/medir.py modo:tactica --js "window.telar.ensayoAvisos('varios')" -s .franja --captura
python3 scripts/medir.py proyectos --telefono --mostrar "La fila nueva"  # y se las muestra a la persona
python3 scripts/medir.py --lista                                        # las pantallas que la página tiene hoy
```

Las pantallas van en orden y el estado pasa de una a la otra (un modo puesto sigue puesto). Se nombran sin que
importen tildes ni mayúsculas:

- **un modo**: los de fábrica por su nombre, `todo` y `foco`; los de la configuración con `modo:<clave>`
  (`modo:tactica`, `modo:estrategia`: `tactica` sola es la pestaña): el clic en la banda de modos, que pone el modo y
  lleva a su vista, la primera de sus filas;
- **una pestaña del dashboard**, por su nombre, su clave o su acción: `calendario`, `táctica`, `tareas`, `correo`,
  `bloque:correo` (o `pestana:<x>`). Si el modo puesto no la muestra, pone «todo» primero. `pestanas`: todas las que
  tiene el dashboard ese día (las de los módulos y los proveedores también);
- **la configuración**: `config`, o `config:<sección>` (`config:modos`, `config:mundos`…);
- **un hilo** (con `--datos-reales`: la página de juguete no tiene hilos): `hilo:<nombre>`, en su conversación, o
  `hilo:<nombre>/lectura|conv|term`. La terminal solo si se pide:
  se engancha a la ventana de tmux del hilo y le da su tamaño (`window-size latest`), así que el hilo de verdad queda
  del ancho del navegador hasta que alguien lo mire de nuevo. Para abrir la conversación en un laptop sin montar la
  terminal, medir angosta la ventana un momento (angosta, la página abre la conversación) y la vuelve al ancho;
- **un archivo**: `arch:<ruta>` (en su pestaña propia, `/ver`: `ver:<ruta>`); **un objeto**: `obj:<dirección>` (`obj:tarea:T84`); `dashboard`;
- **una página del catálogo**: `componentes:<página>` (`componentes:contexto`), con sus datos de mentira: para
  fotografiar un componente que, en la página, mostraría datos de verdad (la hoja «contexto» de un hilo);
- **`todas`**: todo, cada pestaña (en el modo todo), config, el README en el visor, la conversación del hilo que lo corre
  (`TELAR_HILO`, si hay, con `--datos-reales`) y foco al final (foco muestra lo último que se miró). Los modos de la configuración, con
  `modo:<clave>`.

Lo que mide: con `-s <css>` (se repite), el rectángulo (`getBoundingClientRect`) del primer elemento que calza y se
ve (`--todos`: hasta 20), cuántos calzan y si se ve; con `-e height,padding-top,--pantalla-barra-alto` (una variable
sola, con `=`: `-e=--x`), sus estilos calculados; con `--captura [carpeta]`, una PNG de la ventana por pantalla; con
`--js <código>`, lo corre en cada pantalla antes de medir y devuelve su resultado (si da una promesa, la espera sin
colgarse); con `--esperar <css>`, espera además a que eso aparezca. La ventana: 1440×900 de fábrica (el laptop),
`--ventana 1024x700`, o `--telefono` (un iPhone 14: angosto y táctil). La salida es texto corto; con `--json`, cada
pantalla con `ok`, `error`, `segundos`, `donde` (modo, pestaña, vista), `medidas`, `espera` y `captura`.

```
modo:tactica  0.7 s  · tactica · táctica
  .franja          0,54.7 315.8×26.3
  .pantalla-barra  316.8,54.7 1123.2×26.3
arch:/…/README.md  0.5 s  · todo · arch:/…/README.md
  .pantalla-barra  0,0 0×0  (oculto)
http://100.x.y.z:18857 · 1440×900 · 19 pantallas en 38.9 s · datos de juguete (la raíz en /tmp/telar-pruebas-…/raiz)
```

La espera es la justa, nunca un `sleep`: después de cada clic espera a que la pantalla esté (el botón del modo puesto,
la fila de la pestaña activa, la vista del hilo a la vista) y a que la página se calme (150 ms sin cambios en el DOM y
sin `fetch` en vuelo). Lo que nunca se calma (una terminal, una lista que se relee) se mide a los 2,5 s de estar, y la
línea dice «sin calma». Cada paso tiene su tope (`--paso`, 10 s) y la corrida el suyo (`--total`, 90 s); una pantalla
que no llega se dice y se sigue con la siguiente. Sale con 0 si todas llegaron, 1 si alguna no, 3 si la corrida no
pudo (la página no levantó, el navegador no contestó, el tope total). `todas` con dos selectores tarda unos 40 s (19
pantallas) en un MacBook Air M2: casi todo es la página leyendo sus datos. Con `--url` mide una página que ya corre, sin
levantar otra.

**Los datos: de juguete, salvo que se pida otra cosa.** La página que levanta medir es la de `scripts/dev.py
--juguete`: nada de la persona (ni su configuración, ni sus hilos, ni sus agentes, ni sus archivos), con una raíz que
solo tiene un README; la línea final dice dónde está. `arch:` y `ver:` abren solo lo de esta copia (el repositorio, que
es público) o del temporal, donde se dejan los archivos de juguete; otra ruta se niega antes de levantar nada. Lo que
necesita datos (un hilo, las pestañas de un módulo con lo suyo) se arma de juguete en el temporal o se ensaya con lo
que la página trae para eso (`window.telar.ensayo…`, el catálogo con `componentes:`). Con **`--datos-reales`**, la
página de la persona con su configuración y su llave (`scripts/dev.py` sin `--juguete`): se ven sus hilos, sus agentes,
su pulso y sus archivos, también en las capturas, y lo que se aprieta ahí pasa. Solo cuando lo pidieron, y nunca para
fotografiar algo que va a otra persona. `--url` (una página que ya corre) entra con la llave de la persona, así que va
con `--datos-reales`. Una sesión viva es de juguete o de datos reales: la otra clase se niega a reusarla.

**Mostrarle las capturas a la persona**: `--mostrar "<título>"` las hace (trae `--captura`) y las pasa a `telar mostrar`
([contratos.md](contratos.md), «Las capturas»), cada una con su pantalla y su tamaño de pie, e imprime en su propia línea
la dirección que las abre. Eso es lo que va en un mensaje o un «listo», nunca las rutas del temporal: desde el teléfono o
desde otra máquina no se pueden abrir, y se borran al reiniciar. Una corrida mide un solo tamaño: para juntar escritorio y
teléfono, o para escribir pies que digan qué mirar, `--captura <carpeta>` en cada una y después `telar mostrar
<carpeta>/*.png --titulo "…" --pie "…"`. Van a la página de la persona aunque la página medida sea de juguete.

**La sesión viva**: con `--sesion <nombre>` (la rama), la primera corrida levanta la página y el navegador y los deja
vivos, a cargo de un guardián de fondo; las siguientes solo recargan y navegan. Antes de recargar esperan a que lo
editado esté compilado (esbuild, los estilos) y, si cambió Python, a que el servidor se haya reiniciado; si esbuild
terminó con errores, lo dicen. Entre corridas la pestaña queda en blanco (una página que anima gasta aunque nadie la
mire). El laptop y el teléfono van en navegadores aparte de la misma sesión (el modo teléfono
de agent-browser no se deshace). La sesión se cierra con `--cerrar <nombre>` (`--cerrar todas`, las de la máquina),
cuando termina su dueño (quien llamó a medir, saltándose las shells y python: el agente; `--dueno <pid>` para otro) o
a los `--inactiva` minutos sin uso (15); y la de un guardián que murió sin cerrar la limpia la corrida siguiente, como
lo demás. Sus archivos, en `$TMPDIR/telar-medir-<uid>/sesiones/` (`<nombre>.log` dice por qué se cerró). Medido el
29-nov-2026 con `proyectos -s .pantalla-barra`: 10 a 11 s sin sesión, 8,6 s la primera con sesión y 4,3 s las
siguientes.

**Lo que tapa**: con `--captura`, de fábrica se esconden las ventanas que salen solas (la de un chat de WhatsApp,
`ventana-modulo-dialogo`, y las que se abren quietas): con CSS, sin cerrarlas, porque cerrarla sería aplazarla, y eso
es del módulo. `--con-modal` las deja; `--sin-modal` las esconde también sin captura. **La pestaña de un proveedor o un
módulo** (`leer`, `tablero`, `decisiones`) aparece cuando él contesta: se la espera hasta `--tope-pestana` (15 s) antes
de decir que no está. **La carga**: `--esperar-carga 8` espera, antes de empezar, a que la carga de 1 minuto baje de 8,
hasta `--tope-carga` (180 s); la línea final dice cuánto esperó, o que midió igual.

Sin red ni navegador, `pruebas/test_medir.py` prueba sus opciones, los nombres, que lo que da por sabido de la página
siga ahí (los modos, las pestañas de fábrica, las vistas de un hilo y los atributos que aprieta: si cambian, falla ahí
antes que en el ensayo) y que limpie siempre, con un agent-browser y un `dev.py` de mentira que fallan y se cuelgan.

### Navegar la página por JS

Lo que medir usa, para quien maneje la página con agent-browser o desde la consola:

- **`window.telar.mostrar(que)`** (`navegador/app.ts`) pone a la derecha: `'dashboard'`; `'config'` (el ⚙); un hilo de
  aquí por su nombre (`'Faro'`); `'rem:<máquina>:<hilo>'`, uno de otra; `'doc:<hilo>'`, su carpeta; `'arch:<ruta>'`, un
  archivo; `'obj:<dirección>'`, un objeto en su vista de siempre (`obj:tarea:T84` abre su ficha, `obj:pestana:calendario`
  el dashboard en esa pestaña, `obj:hilo:Faro` el hilo); `'compartir'`. Es síncrona; lo que carga después, carga solo.
  En un laptop, un hilo abre su terminal (ver arriba); `?abrir=<dirección>` en la dirección de la página hace lo mismo
  al cargar. En un teléfono se ve una cosa a la vez, los mundos, la lista o el detalle: una clase de la página (`en-mundos`,
  `en-lista`, `en-detalle`), y cada una más honda es un paso del historial (`web/pasos.ts`).
- **`window.telar.ponerMundo(clave)`** pone ese mundo a mano (`''`, ambos), como la ventana de mundos: para ver qué
  deja ver cada uno (la barra, ⌘K, los agentes) sin esperar a su horario.
- **`window.telar.mundos()`** abre la ventana de mundos (o la cierra, si está abierta), como ⌘M; su promesa se cumple al
  cerrarla, así que desde agent-browser va con `void`. Encima de una tarjeta: `.mt-tarjeta[data-mundo="personal"]` y el
  `hover` de agent-browser (el mouse de verdad: :hover, el foco que lo sigue, el arte que se acelera).
- **Las vistas de un hilo**: con el hilo a la vista, `#acciones [data-accion="vista"][data-valor="lectura"]` (o `term`,
  `conv`) y `.click()`. La que se ve es la sección `#vistas > [data-p="<vista>:<hilo>"]` sin `hidden`.
- **Los modos**: `window.telar.ponerModo('foco')` (los de fábrica, `todo` y `foco`, y los de la configuración por su
  clave; false si el mundo puesto no lo tiene), lo mismo que elegirlo en la ventana de modos. La banda muestra solo el
  puesto, `#modos-fila .modos-puesto` (su `data-id`, la clave), y su ✕, `#modos-fila [data-accion="modos-todo"]`, que
  vuelve a todo; `document.body.dataset.modo` dice su actitud (el de fábrica sobre el que se arma, foco o todo; sin
  ninguno, no está). Poner un modo lleva a su vista; foco, al último hilo que se miró.
- **`window.telar.modos()`** abre la ventana de modos (o la cierra), como ⌥M y el clic en el modo de la banda; su promesa
  se cumple al cerrarla (con `void` desde agent-browser). Una fila: `.mv-tarjeta[data-modo="foco"]`.
- **Las pestañas**: son las filas `[data-accion="dash"]` del grupo DASHBOARD de la barra; su `data-id` es
  `JSON.stringify([acción, valor])` (`["calendario",""]`, `["bloque","correo"]`, `["foco",""]` es «tareas») y su `title`
  empieza por el nombre. Un `.click()` la abre y la activa lleva `.activa`. Solo están las del modo puesto: el modo todo
  las muestra todas.
- **Las secciones de config**: `.config-op[data-valor="modos"]` y `.click()`; la que se ve lleva `.activa`.
- **Los ensayos** (`window.telar.ensayoAvisos`, `ensayoPulso`, `ensayoContestar`, `ensayoTactica`, `ensayoMudanza`,
  `ensayoConfirmar`):
  muestran datos de mentira sin tocar nada; están arriba, con lo que prueba cada uno.

Dos reglas. En el dashboard **nunca se teclea**: sus letras son atajos que encargan trabajo de verdad (una pasada,
un correo, cerrar una tarea); solo clics y JS. Y un `agent-browser eval` **nunca devuelve una promesa**: si no se
cumple, agent-browser la espera hasta su corte (minutos, no el tope de `wait`); lo async se lanza, deja su resultado en
`window` y se lee con un `wait --fn` y otro `eval` (es lo que hace `--js`).

## El catálogo, los temas y las densidades: `/componentes`

`http://<ip>:18780/componentes` (también en la página de siempre, sin `--dev`) es el catálogo del
[sistema de diseño](diseno.md): cada cosa de la página en todos sus estados, con cada tema y cada densidad al lado del
otro. Sin datos de nadie, así que nada de lo que se aprieta ahí pasa: dice qué haría. Cómo se ordena, cómo se escribe una
página y cómo se hace una lámina está en [diseno.md](diseno.md); aquí, cómo se usa.

A la izquierda va el sistema en su orden: fundamentos, elementos, componentes, conjuntos, vistas y, aparte, el taller.
Las direcciones:

- `/componentes`, el sistema entero; `#<nivel>`, un nivel (`#conjuntos`); `#<clave>`, una página (`#item`).
- `#<clave>/anatomia`, su lámina; `#<clave>/estados`, él en cada estado; y lo suyo (`#icono/repetidos`, `#botones/hoy`).
- `#por-hacer`, lo que falta: las láminas, los dibujos y las reglas rotas que se conocen.
- Las direcciones de antes (`#tokens`, `#animaciones`…) llevan a la página que las reemplazó (`ANTES`, en `catalogo.ts`).

Algunas cosas se ven además como la página entera, al ancho de la ventana. Así se sacan sus capturas:

| dirección | qué muestra |
|---|---|
| `#tactica/ver/<disposición>/<estado>[/desplegada]` | táctica, en un día inventado |
| `#avisos/ver/<escena>[/abierta\|/plegada\|/hilo]` | la franja de avisos, en cada escena |
| `#modos-mundos/ver/<variante>/<modo>/<escena>[/buscar\|/tareas\|/lista]` | el modo y el mundo, con la barra de verdad; un clic los cambia, y también ⌥⇧1–4, ⌥⇧F, ⌥⇧M y ⌥⇧0 |
| `#rutinas/ver/vista` | «tareas › rutinas» con rutinas inventadas, en todos sus estados |
| `#equipo/ver/<persona\|lista>/<ficha\|apreciaciones>[/traidas]` | el prototipo de equipo |
| `#animaciones/ver/<clave>` | una animación (`/tam=18`, la letra más grande; `/t=1.5`, quieta en ese instante); `#animaciones/ver/diez`, diez filas a la vez |

Otras se prueban de verdad, con cosas de mentira: «probar» en `#botones` abre una confirmación y dice qué se apretó; en
`#mundos`, la ventana de mundos; en `#campo-editable/probar`, sus editores. En la página misma están los ensayos
(`window.telar.ensayoTactica('<estado>')` y los demás, en «Comprobar en el navegador»).

Las pruebas: `npm run prueba:sistema` (el orden, los textos y las láminas) y `npm run prueba:componentes` (lo que cada
componente dibuja, con la urgencia de táctica y el horario de un mundo). Las de un comportamiento van con él:
`prueba:confirmar`, `prueba:pestanas`, `prueba:mensaje`, `prueba:rutinas`, `prueba:barrido`.

Arriba se eligen los temas y las densidades que se comparan (una columna por cada par) y el ancho: el de la barra
en un computador, o el de un teléfono (sin mouse: el ⋯ se ve siempre). Con `scripts/dev.py`, cambiar un token o una
regla y guardar recarga el catálogo.

Los tokens van en tres capas (`media/css/tokens.css`): los primitivos de un tema (fondo, texto, tintas), los
semánticos (para qué es cada color: `--texto-tenue`, `--acento`, `--estado-espera`…) y los de cada componente
(`--item-…`). Un tema (`media/css/temas.css`) dice sus primitivos y, si quiere, cualquier otro: «riso» marca el ítem
activo con una raya en vez de un fondo, «papel» deja las cabeceras en minúsculas. Lo nuevo usa los semánticos, no
las tintas. Un tema nuevo: su bloque en `temas.css`, su nombre en `componentes/temas.ts` y en `telar.modos.TEMAS`
(una prueba revisa que estén los tres). Se elige con el ajuste `tema` de un modo (⚙ modos). Cada máquina puede cambiar
los colores principales de un tema (⚙ temas, `[temas.<tema>]`: los fondos y las líneas, `FONDOS`, y las tintas de letra,
`EDITABLES`): `web/colores.ts` los pone con una hoja propia (`[data-tema="x"]:not([data-fabrica])`, más específica que la
de `temas.css`), y /componentes muestra los de fábrica como vienen. Y puede tener temas propios (`[temas.<nombre>] base`):
la misma hoja lleva las reglas de su base copiadas de las hojas de la página con su nombre (`temas.reglasDe`), así que uno
propio es su base entera, sin repetir nada de `temas.css`; la página los conoce al llegar de la configuración
(`temas.registrar`) y valen donde vale uno de fábrica (`temas.todos`, `existe`, `queRige`). La paleta, los avisos (de una
letra y de un fondo), la hoja, el nombre de uno nuevo, la copia de su base, la vista previa, los selectores que lo llevan
y lo que hace la página al crearlo, probarlo, volverlo a su base y borrarlo tienen su prueba en `npm run prueba:temas`; la
configuración y la API (crear, cambiar, volver a fábrica, borrar, un nombre que no sirve, uno en uso), en
`pruebas/test_temas.py`.

La densidad es aparte del tema: cuánto aire lleva cada fila, solo medidas, así que cualquier tema va con cualquier
densidad. El alto de una fila es su interlineado (`--item-alto`): todo queda al medio y una acción se aprieta en el
alto entero de la fila. «compacta» (la de fábrica, en `tokens.css`) es una línea por fila, como la terminal;
«cómoda» y «amplia» están en `media/css/densidades.css`, y amplia es para el dedo (filas de unos 40px, acciones más
anchas). El ajuste `densidad` de un modo elige una, o «auto»: amplia en una pantalla táctil y compacta con mouse
(`componentes/densidades.ts`). Una nueva: su bloque en `densidades.css`, su nombre en `componentes/densidades.ts` y
en `telar.modos.DENSIDADES`.

Lo que está en curso (un hilo que se cierra o viaja, una tarea que se marca, una versión que se instala, un mensaje que
se envía, un periódico que corre) se dice con un círculo que se mueve en su lugar, de a cuartos, y nada más se mueve:
ni el texto, ni su ancho, ni su color. Tres movimientos, por cómo termina: se vacía lo que se va (cerrar, archivar,
descartar), se llena lo que se completa o llega (marcar hecha, instalar) y gira, a medias, lo que va en camino (viajar
a otra máquina, enviar, una acción haciéndose). Al lado, si hace falta, la palabra quieta («cerrando», «→ servidor»).
Con «reducir movimiento», el círculo queda a medio llenar.

Un componente nuevo: su función en `pagina/src/componentes/`, su CSS en `media/css/` (en la capa base de
`scripts/navegador.mjs`) y su página en el sistema ([diseno.md](diseno.md#agregar-una-página)).

## Lo nuevo dice qué reemplaza

Cada mecanismo nuevo (una orden, un modo, una pestaña, un archivo de estado) dice en su propuesta o en su commit qué
reemplaza, o por qué no reemplaza nada; lo reemplazado se retira con un alias que avisa, no se deja al lado.
Es el principio de la resta ([principios.md](principios.md), «La resta»).

## Varias funcionalidades a la vez: hijos con rama propia

Un hilo reparte funcionalidades a hijos que trabajan cada uno en su worktree (`telar hilo hijo «X» --rama`), y las
fusiona él (`telar hilo fusionar «X»`); el método general está en la skill `/ramas` y lo que hace cada orden en
[contratos.md](contratos.md), «`telar hilo <verbo> --json`». Lo propio de este repositorio:

- **Lo que git no versiona.** En el worktree no está `pagina/node_modules`: `telar hilo hijo --rama` lo enlaza al crearlo,
  a la de la carpeta del padre (`.gitignore` lo ignora, sin barra: un enlace no es una carpeta para git). Si falta (un
  worktree hecho a mano), `ln -s <carpeta principal>/pagina/node_modules pagina/node_modules`. Python no
  necesita nada: las pruebas (`python -m unittest discover -s pruebas`, desde el worktree) ponen su `src/` primero, y
  `scripts/dev.py` sirve el código de su copia. Un `uv run` dentro del worktree crea un `.venv` y un `uv.lock`: con
  `--no-project`, no.
- **Probar la página**: `python3 scripts/dev.py --juguete --puerto 187NN`, un puerto por hijo (el 18780 es el de
  siempre), y apagarlo al terminar; sin `--juguete` usa los datos de verdad de la persona. Para medirla o
  fotografiarla, `scripts/medir.py` («Comprobar en el navegador»), con datos de juguete de fábrica, que se busca su
  puerto y apaga todo al terminar; con `--sesion <rama>`, de una corrida a la otra, y `--cerrar <rama>` al terminar. De
  a una corrida a la vez. `--datos-reales`, solo si el encargo lo pide: las capturas muestran la página de la persona.
- **Las pruebas antes del «listo»**: los tipos y las `prueba:*` de lo tocado; la suite completa solo si se tocó Python
  o algo que Python lee, y en el servidor: `scripts/suite-servidor` («La suite»).
- **Lo compilado** (`src/telar/web/app.js`, `componentes.js`, `marco.css`) choca cada vez que dos ramas tocan la
  página, y no se resuelve a mano. `.gitattributes` los marca (`merge=telar-compilado`) y `.telar/compilados.yaml` dice
  cómo se generan (`npm run navegador` en `pagina/`) y de qué fuentes (`pagina/src/`, `media/`, `scripts/`…). Así,
  `telar hilo fusionar` no se niega por ellos: si la rama los toca, o toca sus fuentes, fusiona en un árbol aparte,
  los vuelve a generar y commitea la fusión con lo generado. Si choca algo más, se
  niega como siempre, y el hijo resuelve eso en su worktree. Ahí, un `git merge` de la base tampoco se detiene en lo
  compilado (el driver, que `telar hilo hijo --rama` deja puesto solo para los worktrees, se queda con la versión del
  hijo); después, `npm run navegador` y un commit, para probar con lo de los dos. En la carpeta principal siguen
  chocando como siempre: ahí se toma cualquiera de las dos versiones y se vuelve a generar. `media/css/iconos.css`
  (si cambian los íconos, `scripts/iconos.py`) no está marcado: se resuelve a mano.
- **`CHANGELOG.md`** no lo toca el hijo: escribe su entrada en `changelog.d/<rama>.md`, y fusionar la junta (abajo,
  «El CHANGELOG, por fragmentos»).
- **Después de fusionar**, en la carpeta principal: las pruebas juntas (Python y las de la página), y desplegar como
  dice abajo. Nada se sube a GitHub sin que la persona lo pida.

## El CHANGELOG, por fragmentos

Dos ramas que escriben en `CHANGELOG.md` chocan siempre: las dos agregan arriba, en `[Unreleased]`. Y si el hijo manda
su entrada en el mensaje de «listo», el padre la pega a mano después de fusionar: un paso más por hijo. Por eso cada
hijo escribe la suya en un archivo propio, y `telar hilo fusionar` la pone en su lugar.

- **Dónde**: `changelog.d/<rama>.md`, uno por rama (el nombre de la rama, con `-` en vez de `/`). Lo declara
  `.telar/changelog.yaml` (`archivo: CHANGELOG.md`, `carpeta: changelog.d`, `ancho: 120`, `negrita: true`; la forma
  general, en [perfil.md](perfil.md), «El CHANGELOG por fragmentos»), y el contexto del hijo se lo dice al arrancar.
- **Cómo es**: un pedazo del CHANGELOG tal cual, en inglés como él: una o más secciones (`### Added`, `### Changed`,
  `### Deprecated`, `### Removed`, `### Fixed`, `### Security`) con sus entradas, cada una con su primera oración en
  negrita, líneas de 120 a lo más y las siguientes sangradas en dos espacios. El ejemplo, en `changelog.d/README.md`.
- **Al fusionar**: lee los fragmentos en lo que dejaría la fusión (`git merge-tree`), sin tocar nada. Si uno está mal
  formado se niega, con el archivo y la línea de cada problema, y `main` queda igual: el hijo lo arregla en su
  worktree. Si están bien, la fusión se hace en un árbol aparte (el mismo de lo compilado), cada entrada va arriba de
  su sección en `[Unreleased]` (lo más nuevo, primero; la sección que falta se crea en el orden de Keep a Changelog) y
  el fragmento se borra, todo en el commit de la fusión: un `git revert -m 1` de la funcionalidad se lleva también su
  entrada. Se eligió eso y no un commit aparte justo después por lo mismo: una funcionalidad, un commit.
- **Sin fragmento**, fusiona igual y lo dice (en el texto, y `changelog.fragmentos: []` en `--json`): el padre la
  escribe o se la pide. En un repositorio sin `.telar/changelog.yaml`, nada cambia: un archivo en `changelog.d/` es
  uno más.
- **Con `--seguir`** el fragmento se junta en esa fusión y sale de `main`, pero sigue en la rama del hijo: lo nuevo
  después va en otro fragmento (`changelog.d/<rama>-2.md`), no en el mismo; editar el ya juntado choca al fusionar.
- **El padre** ya no pega entradas: revisa el fragmento como el resto del diff. Lo que se commitea directo en `main`
  (sin rama) escribe en `CHANGELOG.md` como siempre.

## Llevarlo a las máquinas: `telar desplegar`

```
telar desplegar --ver                  # qué haría en cada máquina, sin tocar nada
telar desplegar                        # desde la carpeta principal, en main: a todas las máquinas
telar desplegar --maquina servidor     # solo a esa (las de [remotos] y esta, por su nombre)
```

Deja corriendo en cada máquina lo que está en main **aquí**: no pasa por GitHub, así que se despliega sin haber subido
nada. Las máquinas son esta y las de `[remotos]`; dónde vive el repositorio en cada una lo averigua solo
(docs/configuracion.md, «`telar desplegar`»). Lo que se hace en cada una lo declara el repositorio en
`.telar/despliegue.yaml` (docs/perfil.md, «El despliegue»); el de telar:

- **preparar**: si cambió `pyproject.toml`, reinstala telar (`uv tool install --force --editable '.[serve,bus]'`).
- **reiniciar** `telar-serve` (systemd) o `com.telar.serve` (launchd), donde esté instalado. La página viaja compilada
  (`src/telar/web/`): nadie compila nada al desplegar. Como red, si lo que se despliega toca la página, antes la
  vuelve a generar en un worktree temporal (unos segundos) y avisa si lo commiteado no corresponde a sus fuentes.
- **después**: si cambió lo que escribe las skills y los ganchos (`src/telar/agente/`, `servicios/skills.py`),
  `telar agente instalar --si`.
- **comprobar**: `/pagina.json` en la página de cada máquina (su puerto de verdad, que dice su `/salud`, y su propia
  llave, que nunca sale de ella), con la misma `firma` en todas; y `/api/salud`, la API detrás de la página.

En cada máquina, en orden, las otras primero y esta al final: el **código** (a otra máquina se le manda el commit a
una referencia propia, `refs/telar/llega-…`, con un `git push` que nunca se fuerza, y su main avanza con
`git merge --ff-only`; la referencia se borra), lo de **preparar**, el **reinicio** de cada servicio (y que tmux siga
vivo con sus ventanas, los hilos), lo de **después**, y **anotar** lo que corre en `refs/telar/desplegado`
del repositorio de esa máquina. Así el siguiente despliegue sabe qué cambió desde el último en cada una (`si_cambia`),
y una máquina que ya corre ese commit no se reinicia de nuevo (`--todo` hace todos los pasos igual). La primera vez
no hay nada anotado y se hace todo. Al final, las **comprobaciones** de cada máquina, también en las que ya estaban al
día.

Se niega, sin tocar nada, si no se está en main, si hay cambios sin commitear en lo versionado (aquí o en otra
máquina: lo no versionado no cuenta), si otra máquina tiene commits que aquí no están (hay que traerlos antes:
`git pull <destino>:<ruta> main`) o si una no contesta (`--maquina` despliega en las demás). Si un paso falla se
detiene ahí, dice cuál y en qué quedó cada máquina: qué commit tiene y cuál corre (`--json`, docs/contratos.md).
Reiniciar `serve` corta las terminales abiertas en el navegador: se reconectan solas.

Las pruebas (`pruebas/test_desplegar.py`) no usan la red: la otra máquina es un clon con su propio hogar, `ssh` es
uno de mentira que corre el comando aquí en ese hogar, y `systemctl` y `launchctl` también son de mentira. El
`servidor/desplegar.sh` de antes (que hacía `git pull` del remoto de git) se retiró: avisa y llama a
`telar desplegar`.

Una página que ya estaba abierta se pone al día sola (`pagina/src/web/recarga.ts`): trae escrita la firma de lo que se
le sirvió y la compara con la del `serve` que la sirve (`/pagina.json`, la de cuando arrancó: el contenido de
`indice.html`, `app.js` y `marco.css`), al volver a mirarla, cuando el servicio vuelve de reiniciarse y cada medio
minuto. Si es otra y no se está mirando, recarga sola; si se está mirando, la franja de avisos (arriba de la barra de
hilos) dice «página nueva», y «recargar» la recarga. Lo escrito en las cajas y lo que se miraba vuelven al recargar. Entre
que llega el código y el reinicio no avisa: los archivos ya son nuevos pero el Python que contesta es el de antes.
