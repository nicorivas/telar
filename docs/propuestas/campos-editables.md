# Campos editables

Estado: aprobada (26-nov-2026) y en implementación, por etapas. El prototipo navegable está en el catálogo,
`/componentes#campo-editable`, con iniciativas inventadas. Lo que decidió la persona está al final; lo hecho, en
«Las etapas».

Lo pidió la persona, mirando productos y proyectos: «Me gustaría poder cambiar estados de variables. Define primero la
UI para esto: poder asignar un responsable o cambiar de estado un proyecto, ya sea en su detalle (una UI) o en la
tabla misma (otra UI). Seguramente hemos hecho algo parecido antes en alguna otra vista, pero hay que definir la UI y
estandarizarlo.»

La propuesta tiene tres partes. Un **componente**, el campo editable, en dos formas con un solo editor por tipo de
valor. Una **declaración**: qué campos de un objeto se cambian, con qué valores y dónde se escriben; la hace el tipo de
objeto, no cada pantalla. Y **cómo se escribiría de verdad**: el frontmatter, el commit de solo ese archivo, el choque
con otro y los permisos. Antes de todo eso va el **catastro**: lo que la página ya cambia hoy, para ver qué se repite y
qué no calza.

## El catastro

La página ya cambia valores en catorce lugares. La tabla está entera, con dónde vive cada uno, en el catálogo
(«campo editable › dónde está», `CATASTRO` en `componentes/catalogo-campos.ts`).

| qué | gesto y forma | dónde escribe | deshacer |
|---|---|---|---|
| estado de una iniciativa (`iniciativas.ts`, `proyectos.ts` `cambiarEstado`) | clic en el círculo → ui.menu junto a él (no cicla); la de ahora dice «ahora» | `POST /proyectos/estado` → `estado:` y `estado_desde:` de la ficha, sin versión ni commit | no |
| prioridad, fecha, responsable, espera y tamaño de una tarea (`tareas.ts` `elegirPorRol`) | clic en el subtítulo de la ficha, o su tecla → ui.elegir **al centro**; «← ahora» | `POST /tareas/<id>/accion` con versión (409) → su archivo; commit y subida aparte | no |
| fecha y tamaño en «tareas» (`lista-tareas.ts`, `casillas.ts`) | casilla o arrastre; rápidas +1, viernes, lunes | la acción de la tarea | no |
| estrella y hecha de una tarea (`fila-tarea.ts`) | un clic alterna; ✓ sin confirmar en la fila, con confirmar en la ficha | la acción de la tarea | «reabrir», en su ficha |
| casilla de un README | ⋯ → confirma; el ✓ de la fila, no | `POST /pendiente/casilla`, sin commit | no |
| prioridad, etiquetas y nombre de un hilo (`web/ordenes.ts`) | ui.menu («la que tiene»), ui.campo | `POST /hilo/<verbo>` | la prioridad vuelve sola si falla: la única optimista |
| estado y campos de una idea (el módulo productos) | arrastrar a una columna, botones de palabra, `<select>` e `<input>` nativos | `lienzo.pedir("idea")` → `productos.cambiar`, con versión, sin commit | **sí**, en su aviso: el único de la página |
| ⚙ mundos: fuera de su mundo, tema, arte, modos | palabras en fila con ✓; el color, ui.elegir con `inicial` | `agente.toml` (commit y subida al rato, `temas.subir_luego`) o la configuración de la máquina | no |
| el horario de un mundo (`horario-editor.ts`) | clic en días, `<select>` nativo para las horas | `.telar/mundos.toml`, commit y subida | el borrador: guardar / deshacer |
| ⚙ modos, terminal, pestañas, calendario, glifos, periódicos | celdas con ✓, ui.campo, `<select>` y `range` nativos, formularios | la configuración de la máquina (algunos, localStorage) | descartar, en algunos |
| filtros y orden | una palabra o un ícono; otro clic suelta; plegado, ui.menu con ✓ | localStorage | otro clic |
| las notas de un hilo (`borradores.ts`) | se escribe; se guarda sola a los 600 ms | `POST /hilos/borradores` | — |
| los datos del detalle de un proyecto (`htmlResumen`) | ninguno: un `<dl>` de solo lectura | — | — |

**Lo que se repite.** Una lista cerrada como palabras en fila, la que rige con ✓, escrita a mano en cada sección de ⚙.
En las tareas, el mismo camino: menú → acción por rol → `POST` → releer la ficha. Un borrador con guardar y descartar
en tres lugares (el horario, los cambios a mano de un modo, un periódico). Y el aviso «telar: …» abajo a la derecha
cuando algo sale bien o falla.

**Lo que no calza.**

- **La de ahora se marca de cinco maneras**: «ahora», «← ahora», «la que tiene», ✓ como ícono y ✓ escrito en HTML. Y
  solo un menú abre en ella (el color de un mundo).
- **Junto o al centro.** El estado de una iniciativa abre su menú junto al círculo. Los campos de una tarea abren el
  suyo al centro de la pantalla, aun después de un ⋯ que se abrió junto a la fila: son dos pasos en dos lugares.
- **El mismo tipo de valor, de dos maneras.**
  - El tamaño: palabras en foco, texto libre en la ficha.
  - La fecha: dos juegos de rápidas. La ficha ofrece mañana, pasado, lunes, semana y fin de mes; foco, +1, viernes
    y lunes.
  - Los `<select>` nativos, al lado de ui.elegir.
- **Unos commitean y otros no.** Las tareas, `agente.toml`, el horario y los temas, sí. La iniciativa, la casilla, la
  idea y la configuración de la máquina, no.
- **Deshacer**, solo en el módulo de productos y en el borrador del horario.
- **Cómo va lo guardado casi nunca se ve.** Solo las notas de un hilo dicen «guardando… / guardado / no se guardó»
  donde se escribe. Foco y la ✓ de una fila muestran un círculo en movimiento. Mundos y modos no dicen nada si sale
  bien.

**Un error que apareció**: el tamaño de una tarea en su ficha se pedía como texto libre (`tareas.ts`, `elegirPorRol` sin
el caso `tamano`), aunque el proveedor declara sus dos valores. Ya se elige de la lista (`elegirTamano`, con el de ahora
marcado; `npm run prueba:tamano`).

## El componente

`componentes/campo-editable.ts` (el HTML, sin DOM), `media/css/campo.css` y los tokens `--campo-…` de `tokens.css`.
La página del catálogo, con lo vivo, está en `componentes/catalogo-campos.ts`. Las pruebas, en `npm run prueba:campos`.

### Dos formas, un editor

**(a) En un detalle**: una fila «etiqueta · valor», como los datos del detalle de un proyecto. Las filas comparten una
grilla: la etiqueta, tenue, del ancho de la más larga; el valor; al final, una celda cuadrada. Van de borde a borde,
con el alto de fila del ítem (`--item-alto`) y el margen de la pantalla. Cada una es un botón: se llega con ⇥ y se
abre con ⏎ o espacio.

**(b) En una tabla**: la celda de esa columna en la fila. Un clic en la celda, o ⏎ con la celda elegida, abre el
**mismo editor**, junto a la celda. El ancho de cada columna sale de la declaración: el del valor más largo que
puede tener, más el lugar de su marca. Así un cambio no corre las demás columnas.

### Cómo se nota que se cambia

- **Al pasar el mouse o con el foco**: el fondo del hover (el del ítem) y, en la celda del final, **la pista**:
  - ⌄ abre una lista junto al valor: una lista cerrada, una persona o una fecha;
  - ✎ se escribe ahí mismo: un texto o un número.

  Con el foco del teclado, la pista va en el acento. El foco se marca con `:focus`, como los botones, y se ve aunque
  se haya llegado con el mouse.
- **En una celda**: al pasar el mouse, una línea tenue abajo. La celda elegida, con ← → o con su editor abierto, lleva
  esa línea en el acento, la del buscador cuando se escribe. La fila pone su propio fondo.
- **Lo que no se cambia** no tiene fondo ni clic. Al pasar el mouse muestra un candado, y su globo dice por qué y
  dónde se cambia: «lo manda el PMO: se cambia allá». Un clic o un toque lo dice también, porque en el teléfono no hay
  globo.
- **En el teléfono**, sin mouse, la pista y el candado se ven siempre.

### Los editores, por tipo

- **Lista cerrada** (estado, área): el menú de la casa (`ui.menu`, filas `item()`), junto al valor, con su filtro.
  Cada valor lleva su señal: el círculo del estado, en su color, o un ícono, en su color. **La de ahora va con ✓ en
  el acento y el menú abre en ella**, así ⏎ la deja y ↑ ↓ parten de ahí. Es `marcada`, nuevo en `OpcionMenu`
  (`web/interfaz.ts`), en el menú junto al valor y en el del centro (`ui.elegir`). `ui.menu` además recibe
  `placeholder`: el filtro dice en qué se busca («estados»), no «acciones». Si el archivo trae un valor que no está
  en la lista, va arriba, marcado y apagado, para que se vea qué había.
- **Persona** (responsable): el mismo menú. Primero quien mira («Ana (tú)»), después las demás, con el filtro de la
  casa: «car» deja a Carla. Si el campo se puede dejar vacío y tiene a alguien, «quitar» va al último, en rojo, tras
  un separador.
- **Fecha** (plazo): el mismo menú, con las rápidas y su día (hoy, mañana, el viernes, el lunes, en una semana, fin de
  mes; las que caen el mismo día van una vez). **Lo escrito se lee como fecha** y va primero, con cuánto falta:
  «3 dic», «3 de diciembre», «3/12», «vie», «+2d», «+1s», «2026-12-03», «hoy», «mañana». Lo que no es una fecha dice
  por qué y cómo se escribe («el 31 de nov no existe»), y ⏎ no hace nada. No hay grilla de calendario: la casa no la
  tiene, y escribir es más rápido. Las rápidas serían **las mismas en todas partes** (la ficha, foco, el campo).
- **Texto corto y número**: ahí mismo, en su lugar, sin borde, con la línea de abajo en el acento. El número lleva su
  unidad al lado y sube y baja de a uno con ↑ ↓. Lo que no sirve no se guarda y dice por qué, debajo («horas: no más
  de 400 h»).
- **⎋ cierra cualquiera sin cambiar nada.**

### Guardar, al tiro, y deshacer

Al elegir se guarda al tiro, sin un «guardar». El campo ya dice lo nuevo, y su celda del final cuenta cómo va:

- **guardando**: el círculo que gira (el de lo que va en camino);
- **guardado**: ✓ en verde, y la **línea de cambio**: «cambiado · deshacer» por **8 segundos**. ⌘Z también deshace
  mientras la línea se ve. Deshacer vuelve a lo de antes y la línea dice un momento «deshecho: estado vuelve a «en
  curso»»;
- **no se guardó**: vuelve a lo de antes, ⚠ en rojo, y la línea con el porqué y «reintentar». Se queda hasta que se
  atiende o hasta que se cambia otra cosa;
- **otro lo cambió** (el archivo cambió mientras se miraba): nada se pisa. La línea dice lo que hay ahora y de quién,
  con dos salidas: «poner «en pausa»» (lo mío, con la versión nueva) o «dejar el suyo».

**Dónde va la línea**: donde se cambió. En el detalle, justo debajo del campo, en la columna del valor. En una tabla,
**al pie**, de borde a borde, con el nombre del objeto («Faro · estado: en pausa · deshacer»): una línea bajo la fila
correría las de abajo mientras se navega con el teclado. Es una sola, la de lo último: al cambiar otra cosa, la de
antes se va.

### El círculo: un clic abre el menú, no cicla

Donde un estado ya es un círculo (la fila de una iniciativa), el círculo sigue siendo el atajo de un clic, y **abre el
mismo menú junto a él**, nunca cicla:

- ciclar es ciego: no se ve el valor siguiente antes de elegirlo, y con seis estados hay que dar vueltas;
- cada clic de más escribiría un archivo (y un commit);
- el menú ya está a un clic y dice todos los valores con su señal.

Es lo que hace hoy el estado de una iniciativa. Ciclar queda para lo que tiene dos valores y no es un campo, sino un
**interruptor**: la estrella, hecha.

### El teclado

Todo se cambia sin mouse, y **ninguna letra**: en el dashboard las letras son atajos que encargan trabajo de verdad,
así que una tabla no se apropia de «e» para el estado. Las flechas, ⏎, espacio y ⎋ solo valen con el foco adentro;
lo demás sigue de largo.

- **En un detalle**: ⇥ y ⇧⇥ (o ↑ ↓) de un campo al otro; ⏎ o espacio abre su editor; ⎋ lo cierra.
- **En una tabla**: ⇥ llega a ella, con una sola parada (el patrón de una grilla). ↑ ↓, Inicio y Fin eligen la fila;
  ⏎ sin celda abre la fila (su detalle). → entra a sus celdas y ← → pasan de una a otra; ← desde la primera, sale.
  ⏎ o espacio abre el editor de la celda; ⎋ lo cierra y, sin editor, suelta la celda.
- **En un menú**: escribir filtra (en una fecha, además se lee como fecha); ↑ ↓; ⏎ elige y guarda.
- **Escribiendo**: ⏎ o ⌘⏎ guarda, si sirve (si no, dice por qué y se sigue escribiendo); ⎋, ⇥ o un clic afuera dejan
  lo de antes: no se guarda a medias (lo decidió la persona).
- **⌘Z** deshace lo último mientras su línea se ve.

### El teléfono

El detalle es una pantalla propia: sus campos funcionan igual, con la pista y el candado a la vista. La tabla no cabe
en 390 px, así que en el teléfono es la lista de ítems. El círculo de la fila cambia el estado, y el ⋯ abre «cambiar ·
Faro», con cada campo, su valor y los que no se cambian apagados con su porqué. Elegir uno abre su editor junto al ⋯;
un texto o un número se escribe en el detalle. La línea de cambio va al pie de la lista.

### Lo que no es un campo

Los filtros y el orden eligen qué se ve, no cambian un dato, y siguen como están: su ✓ es el de `marcada`. Un
interruptor (la estrella, hecha) alterna de un clic, pero se queda con la línea de cambio y su deshacer. Un borrador
que se arma de a poco y se guarda entero (el horario, un periódico) tampoco es un campo.

## La declaración

Qué se puede cambiar lo declara **el tipo de objeto**, con sus valores, y no cada pantalla. telar ya lo hace a medias
en tres lugares que no se hablan:

- las ideas de un producto: `estados`, `campos` y `opciones`, en `.telar/productos.yaml`;
- las iniciativas: el vocabulario de `[iniciativas]` (`estados`, `sinonimos`, `clases`, `fuentes`);
- cada fecha: `editable` y `version`, en `telar fechas`.

Los objetos tienen `campos` libres y `version` (`objetos.py`), y sus acciones declaran `params` y `opciones`, pero
todo como texto.

La propuesta los junta en una forma, `campos`. Se lee igual de un perfil, de un YAML de producto y del manifiesto de
un módulo:

```yaml
campos:
  estado:
    tipo: lista                 # lista · persona · fecha · texto · numero
    valores: [idea, en preparación, en curso, en pausa, terminada, descartada]
    sinonimos: { activo: en curso }
    en: "{frontmatter:estado}"  # dónde vive (de fábrica, la clave del frontmatter con su nombre)
  responsable:
    tipo: persona
    vacio: sin responsable      # se puede quitar, y así se lee vacío; sin esto, es obligatorio
  plazo:
    tipo: fecha
    vacio: sin plazo
    manda: pmo                  # otra fuente lo manda: se ve, no se cambia (su porqué, en el globo)
  horas: { tipo: numero, min: 0, max: 400, unidad: h }
  paso: { tipo: texto, nombre: próximo paso, largo: 80, vacio: sin próximo paso }
```

- **`valores`** de una lista: textos, o `{ valor, nombre, clase }` cuando lo escrito y lo que se lee no son lo mismo.
  La `clase` dice la señal, como las clases de estado de una iniciativa (`idea`, `curso`, `pausa`…).
- **`en`** usa el lenguaje de los campos del perfil:
  - `{frontmatter:x}`: una clave del frontmatter de su documento;
  - `{campo:Estado}`: la celda de su tabla de campos, que es de donde sale hoy el estado de un proyecto
    (`ordenes/proyectos.py`, la fila «Estado» o «Etapa»).

  Solo es editable lo que sale de **un solo lugar**: `{ruta:-2}` (el área, el cliente por la carpeta) se ve, pero no
  se cambia.
- **`manda`**, o `estado_fuente:` en la ficha (lo que ya usan las iniciativas), lo vuelve de solo lectura con su porqué.
- Las **personas** no tienen una lista central hoy: está el `equipo` del proveedor de tareas, quienes ya son dueños de
  algo y las cuentas del bus. Un campo `persona` ofrecería el equipo del repositorio (`.telar/equipo.yaml`, si lo
  tiene), más quienes ya son responsables de algo en ese tipo. Es una de las decisiones de abajo.

**Dónde se declara cada uno.**

- **Proyectos**: en el perfil del repositorio, por arquetipo (`arquetipos.<a>.campos`). El repositorio de un equipo
  declara los suyos para todos, como ya declara qué carpetas son unidades.
- **Productos**: en `.telar/productos.yaml`, `ideas.campos` crece de una lista de nombres a un mapa. `estados` sigue
  valiendo: es `campos.estado`. `opciones.valor` pasa a ser `campos.valor.valores`. `responsable`, que hoy es texto
  libre, pasa a ser `tipo: persona`.
- **Iniciativas**: su `estado` sale de `[iniciativas]` sin declarar nada más. Los demás campos, del arquetipo, como un
  proyecto.
- **Un módulo**: `[objetos.<tipo>.campos.<campo>]` en su manifiesto, con `escribir = "<consulta>"`, la consulta que lo
  escribe. Sin ella, el campo es de solo lectura, como una fuente de fechas sin `escribir`.

**Lo que entrega telar.** La página no adivina. `telar objeto <dirección> --json` lleva, además de `campos`,
`editables`: cada campo que se cambia **para quien pregunta**, con su tipo, sus valores ya resueltos (las personas, con
su nombre) y `solo_lectura` con el porqué si no se puede. Y la `version`, para no pisar a otro:

```json
{ "direccion": "iniciativa:trabajo/faro", "version": "sha1:…",
  "campos": { "estado": "en curso", "responsable": "ana", "plazo": "2026-12-04" },
  "editables": {
    "estado": { "tipo": "lista", "nombre": "estado", "valores": [{ "valor": "idea", "clase": "idea" }, …] },
    "responsable": { "tipo": "persona", "vacio": "sin responsable", "valores": [{ "valor": "ana", "nombre": "Ana" }, …] },
    "plazo": { "tipo": "fecha", "solo_lectura": "lo manda el PMO: se cambia allá" } } }
```

`telar proyectos --json` y `telar productos --json` llevarían lo mismo por tipo (no por objeto), para que una tabla
sepa sus columnas sin pedir cada fila.

## Cómo se escribiría de verdad

Lo que se escribió en la propuesta; la etapa 1 lo hizo así (telar.campos, telar.frontmatter), salvo `confirmar`, que la
persona descartó: lo que espera una confirmación no se declara editable.

**La orden.** `telar objeto <dirección> campo <campo> <valor> --version V` (o `""` para quitar), y en la API
`POST /objetos/<dirección>/campos/<campo>` con `{ valor, version }`. Responde:

- **200** con lo escrito, la versión nueva y el valor de antes, que es lo que la página necesita para deshacer;
- **409** si cambió desde que se leyó, con lo que dice ahora y de quién (el último commit que tocó ese archivo);
- **422** si no es uno de sus valores, con la lista;
- **403** si no es de quien pide;
- **404** si no hay tal campo.

Por el bus, igual que las demás órdenes de un objeto: con `[tipos] en = "servidor"`, una sola máquina escribe y las
otras le piden.

**Escribir el frontmatter.** Se escribe una línea y nada más, como ya lo hace `iniciativas.con_estado` (y su
`_reemplazar`, que sirve para cualquier clave): conserva el orden, las comillas, los comentarios, CRLF y BOM, y se niega
con un valor de bloque o una lista. **No** `tipos/registro.py`, que pierde el comentario del final de una línea que
reescribe: eso se arregla antes de usarlo para esto. Con la versión de `Carpeta.aplicar` (`tipos/carpeta.py`): el
sha1 del archivo, un candado, la relectura obligatoria y la escritura atómica. Un `{campo:Estado}` se escribe como las
fechas escriben su celda: esa celda de esa fila y nada más del documento. La iniciativa, que hoy escribe sin versión,
pasa a tenerla.

**Commit y subida de solo ese archivo.** El archivo se escribe al tiro, así la página y quien lo abra ven lo nuevo. El
commit **espera a que se cierre la ventana de deshacer**, con `temas.subir_luego(config, archivo=…, mensaje=…)` y
`espera` de 8 segundos. Cada cambio nuevo del mismo archivo reinicia la espera, así que varios cambios seguidos son un
commit. Debajo están `git.commitear` (`add` y `commit -- ruta`, con un candado por repositorio) y `git.subir` (rebasa
apartando lo ajeno y reintenta si otro subió al mismo tiempo). Deshacer dentro de la ventana devuelve el archivo a como
estaba y no queda commit; después de la ventana, deshacer es cambiarlo de nuevo, y la historia queda en git. El
mensaje, en una línea: `campos: iniciativa:trabajo/faro · estado: en curso → en pausa`.

**Si otro lo cambió.**

- **Antes de escribir**, la versión no calza: el 409, y la página lo dice con sus dos salidas (arriba). No se pisa
  nada.
- **Al subir**, otro subió primero:
  - si tocó otras líneas del archivo, `git.subir` lo junta solo;
  - si tocó la misma línea, queda en `choque`: el commit se queda en esta máquina, y hoy nadie se entera (solo
    `commits.log`, porque `subir_luego` se traga lo que pasa).

  La propuesta es que ese choque llegue como un aviso de la franja («no subió: faro/README.md choca con lo de arriba ·
  ver») y que el campo lo diga, si se está mirando.
- **Al salir el proceso** con el reloj andando, `subir_luego` commitea sin subir (`atexit`): queda commiteado, y la
  próxima subida lo lleva.

**Permisos.** Hoy no se hace cumplir ninguno al escribir un archivo, salvo las concesiones de lo que pide un lienzo
(`concesiones.py`, `servicios/lienzos.py`). Lo que propone esto:

- En el repositorio propio de la persona, se escribe y se sube.
- **En un repositorio compartido** (el de un equipo de trabajo), un campo puede declarar `confirmar: true`. Entonces
  el cambio no se escribe al tiro: queda como una pregunta para quien manda ese campo (el módulo preguntas), y el
  campo lo dice: «propuesto · espera a Ana». Es lo que pide el repositorio de trabajo, donde hay campos que esperan la
  confirmación de la persona.
- Desde un lienzo (el módulo productos), `lienzo.pedir("campo", …)` con `ordenes = ["campo"]` en sus permisos, que la
  persona acepta la primera vez, como `fecha` e `idea` hoy.
- Lo de otra persona (un objeto en un repositorio que no es suyo, una tarea de otro) se ve, con su porqué.

**Qué no se puede editar**: lo que manda otra fuente (`estado_fuente:`, el plazo y los hitos del PMO por `telar
fechas`); lo que se calcula (la fase, el avance, «tocado hace»); lo que sale de la ruta (el área por la carpeta, el
cliente); un valor de bloque o una lista en el frontmatter; un archivo sin permiso de escritura (hoy, un 409); y lo que
viene de una plantilla o de `buscar` en las fechas.

## Qué pasaría a usarlo

En este orden, de lo que más se usa a lo que menos:

1. **El estado de una iniciativa** (el círculo y el detalle): el menú ya es el de la casa. Gana la ✓, la versión, cómo
   va lo guardado y deshacer.
2. **Los datos del detalle de un proyecto y de un producto**: cada dato declarado pasa a ser un campo. Los demás
   siguen como hoy, de solo lectura.
3. **La tabla extendida de proyectos** (↔): sus columnas declaradas, celdas editables, con el teclado de la grilla.
4. **Las tareas**: la prioridad, la fecha, el responsable, la espera y el tamaño, con el editor junto al valor (en la
   ficha y desde el ⋯ de una fila) y las mismas rápidas de fecha. (El tamaño ya se elige de una lista.)
5. **El módulo productos**: el estado y los campos de una idea, por `window.lienzo.componentes` (el campo y la celda,
   en el kit del lienzo, `KIT` de `scripts/navegador.mjs`) y `lienzo.pedir("campo")`. Su deshacer pasa a ser el de la
   casa.
6. **La prioridad de un hilo**: la ✓ en vez de «la que tiene».
7. **⚙**: los valores sueltos (el ancho de la terminal, un color, «fuera de su mundo») pasan a ser campos. Las palabras
   en fila, si se quedan, son la forma corta de una lista (ver las decisiones).

No pasan: los filtros, el orden, las notas de un hilo y el horario. Sí toman de aquí la ✓ de `marcada`.

## Lo que hizo esta rama

El componente (`componentes/campo-editable.ts`, `media/css/campo.css`, los tokens `--campo-…`). `marcada` y
`placeholder` en ui.menu: son opcionales, y sin ellos el menú queda como antes. La página «campo editable
(prototipo)» del catálogo, con seis pestañas: estados, editores, probar, teclado, la declaración y dónde está. Y su
prueba, `npm run prueba:campos`. Ningún dato real se lee ni se escribe: las iniciativas son inventadas, guardar tarda
700 ms de mentira, y arriba de «probar» se pide que lo próximo se guarde, falle o choque.

## Las etapas

1. **La base** (hecha): la declaración (`arquetipos.<a>.campos` del perfil, el `estado` de `[iniciativas]`,
   `ideas.campos` de productos.yaml como mapa y `[objetos.X.campos.Y]` de un módulo; telar.campos), `editables` y
   `version` en `telar objeto --json` y en `telar proyectos --json` (por tipo), `telar objeto <dirección> campo <campo>
   <valor>` y `POST /objetos/<dirección>/campos/<campo>` (200, 409, 422, 403, 404), el escritor de una línea del
   frontmatter o de una celda (telar.frontmatter; telar.tipos.registro ya no pierde el comentario del final de la línea
   que cambia), el commit diferido de ese archivo (ninguno si se deshizo) y su subida según el repositorio, y el aviso
   en la franja de lo que chocó al subir.
2. **El componente de verdad** (hecha): `web/campos.ts`, sobre `componentes/campo-editable.ts`. Una pantalla se declara
   su superficie; el campo abre su editor junto al valor (el menú de la casa para una lista, una persona, con «otra
   persona» escrita a mano, o una fecha; aquí mismo para un texto o un número), guarda al tiro con la versión, dice cómo
   va, deja deshacer 8 s (y ⌘Z), dice el choque con sus dos salidas y la falla con reintentar, y en un repositorio de
   equipo «guardado · se sube con la próxima sincronización». Primeros usos: el círculo del estado de una iniciativa
   (en la lista, con la línea al pie; en «cómo va», debajo) y los datos del detalle de un proyecto, cada uno un campo:
   los declarados se cambian, los de su README y su plazo de `telar fechas` se ven con su candado.
3. **La tabla de proyectos e iniciativas** (hecha): en la tabla extendida de proyectos (↔), el estado (sin corrección,
   el estado efectivo, tenue), una columna nueva, «responsable» (la primera persona que declara su arquetipo: el
   responsable, el dueño o el gestor; el del PMO, con su candado) y el plazo, si se cambia aquí; en la lista de las
   iniciativas, quién la lleva («lo llevo», su nombre o «sin definir», que un clic cambia) y su plazo, si lo declaran.
   Con el teclado de una grilla: → entra a las celdas de la fila elegida, ← → pasan, ⏎ o espacio abren el editor,
   ← desde la primera o ⎋ salen, ↑ ↓ cambian de fila en la misma columna; ninguna letra. La línea de cambio, al pie.
4. **Productos** (hecha): `C.campos` en los componentes de un lienzo (versión 3): el lienzo se declara la superficie de
   sus objetos; el editor de una lista, una persona o una fecha lo dibuja la página (`editar`) y guardar es
   `lienzo.pedir("campo")`, con permiso. En el módulo productos: el estado de una idea (su ícono abre el menú, y mover y
   arrastrar guardan como un campo), los campos de una idea abierta, y los datos de un producto en su detalle, todos en
   la grilla de los campos (su estado y quién lo lleva, si su arquetipo los declara). Su deshacer es el de la casa.
5. **Las tareas** (hecha): en su ficha, sus datos son campos (`camposDeFicha`, en tareas.ts): la prioridad, la fecha, el
   tamaño, quién la hace y a quién espera, cada uno con el editor de la casa junto al valor, guardando con la acción de
   su rol y la versión de la ficha (el 409, el choque de la casa), con deshacer; su estado se ve y no se cambia ahí (se
   cambia con sus acciones, que tienen su confirmación y lo que pasa después). El subtítulo dice solo lo que no es un
   campo. Deshacer, ahí, es correr la acción de vuelta: la tarea no pasa por la ventana de telar (la escribe su
   proveedor), así que su historia guarda las dos líneas. **La marca de la de ahora**: «ahora», «← ahora», «la que tiene» y los ✓ sueltos de los menús (las tareas, la
   prioridad de un hilo, los modos, las apps, un filtro plegado, un modo de ⚙, el color y «fuera de horario» de un
   mundo, un filtro plegado de un lienzo) pasan a `marcada`. Las palabras en fila de ⚙ se quedan como están.

6. **Toda columna que sale del documento** (hecha): las `areas` de un perfil son un campo declarado más (telar.campos,
   `de_areas`), y la próxima decisión y el peso, los de la ficha de una iniciativa; una lista `abierta` ofrece lo que ya se usa y deja
   escribir uno nuevo, ofrecido aparte; el plazo se cambia también desde la lista y los negocios; un texto o un número se
   escribe en su celda (la línea y lo que no sirve, al pie); y una columna que no se cambia dice en su globo de dónde
   sale (columnas-proyecto.ts, `origen`), con su clic como el de la fila. La tabla de cuáles:
   [configuracion.md](../configuracion.md), «`[dashboard.columnas]`».

## Lo que decidió la persona (26-nov-2026)

1. **El círculo abre el menú**, no cicla: regla para todo estado con círculo.
2. **Deshacer dura 8 segundos**, y el commit se hace al cerrarse esa ventana: deshacer no deja commit (telar espera
   10 s, los 8 y lo que tarda en llegar un deshacer apretado al final).
3. **La línea de cambio** va bajo el campo en un detalle y al pie en una tabla.
4. **Un clic afuera mientras se escribe deja lo de antes**: no guarda a medias. ⏎ o ⌘⏎ guardan.
5. **Las personas**: las que ya se usan en ese campo en todos los objetos de su tipo, más las que conoce telar
   (`.telar/equipo.yaml`, `[equipo.personas]`); y «otra persona…», escrita a mano.
6. **En un repositorio de equipo** (un árbol que comparten varios) el cambio se escribe al tiro, el commit
   lleva solo ese archivo y **no se sube solo**: lo sube la sincronización, y la página lo dice («guardado · se sube con
   la próxima sincronización»). Donde telar ya sube solo (la raíz) se sube como lo de ⚙ temas. Lo que espera la
   confirmación de alguien (`funcion:` de las iniciativas) no se declara editable: `confirmar` no se hace.
7. **Las palabras en fila de ⚙** se quedan como están, por ahora.
8. **La marca de la de ahora**: «ahora», «← ahora», «la que tiene» y los ✓ sueltos pasan a `marcada`, en toda la página.
9. **Por dónde empezar**: el estado de una iniciativa y los datos del detalle de un proyecto.

## Lo que se le preguntó a la persona

1. **El círculo abre el menú, no cicla.** Es lo que hace hoy; ¿se confirma como regla para todo estado con círculo?
2. **Deshacer**: ¿8 segundos, con el commit al cerrarse la ventana (deshacer no deja commit)? La otra manera es
   commitear al tiro, y que deshacer sea otro commit.
3. **La línea de cambio**: bajo el campo en el detalle, y al pie en una tabla. ¿O siempre al pie de la pantalla, en un
   solo lugar?
4. **Un clic afuera mientras se escribe**: guarda lo que sirve (como Notion o Linear) o deja lo de antes.
5. **Las personas**: ¿de dónde sale la lista? La propuesta: el equipo del repositorio más quienes ya son responsables
   de algo. ¿Se ofrece «otra persona…», escrita a mano?
6. **Los repositorios compartidos**: ¿qué campos se escriben al tiro y cuáles esperan confirmación
   (`confirmar`)? ¿Se sube solo, o queda commiteado y sube con `/sincronizar`?
7. **Las palabras en fila de ⚙** (tres o menos valores, todos a la vista): ¿se quedan como la forma corta de una lista,
   o todo pasa al menú?
8. **La ✓ en todos los menús**: ¿se cambian ya «ahora», «← ahora» y «la que tiene» por `marcada`? Es chico y arregla
   la inconsistencia más visible.
9. **Por dónde empezar**: la propuesta es el estado de una iniciativa y los datos del detalle de un proyecto, que es lo
   que se pidió.

## Conexiones

- [El sistema de diseño](../diseno.md) — el orden en el que entra el campo editable: el ítem, ui.menu, el buscador, los
  botones, los tokens.
- [La auditoría de proyectos](auditoria-proyectos.md) — la pantalla donde primero se usaría.
- [Productos](productos.md) — las ideas, que ya declaran estados y opciones, y su lienzo.
- [Fechas](fechas.md) — «editarlas donde viven», `editable` y `version`: el mismo principio, para las fechas.
- [Permisos](permisos.md) — lo que haría falta para `confirmar` y para lo que pide un lienzo.
- [README.md](README.md) — el plan de las propuestas.
