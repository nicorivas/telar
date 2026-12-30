# La configuración

Todo lo que es de esta máquina vive en un TOML. **Sin archivo, telar arranca
igual**: cada clave tiene un valor por defecto razonable, y este documento es el
esquema completo. Si aquí no está, telar no lo lee.

## Dónde

| Orden | Dónde |
|---|---|
| 1 | `$TELAR_CONFIG`, si está definida |
| 2 | `$XDG_CONFIG_HOME/telar/config.toml`, si `XDG_CONFIG_HOME` está definida |
| 3 | `~/.config/telar/config.toml` |

`telar --config RUTA` pisa las tres. Una ruta pedida a mano que no existe es un
error; el archivo por defecto puede faltar sin que pase nada.

## El archivo entero

```toml
# Qué multiplexor de terminal hay debajo: "tmux", el único.
multiplexor = "tmux"

# El nombre de la sesión que telar teje. Una sesión, un telar.
sesion = "telar"

# La raíz del repositorio de trabajo: de ahí sale el perfil, y ahí viven los hilos.
# Por defecto, la carpeta donde se corrió telar.
raiz = "~/trabajo"

# Dónde escribir el estado: vínculos, prioridades, archivo, semáforo, sesiones y el
# registro de foco. Las fichas NO se guardan: se leen del documento cada vez.
# Nunca dentro de `raiz`: el repositorio de trabajo no se ensucia con caché.
# Por defecto, $XDG_STATE_HOME/telar o ~/.local/state/telar.
estado = "~/.local/state/telar"

# El perfil, si no es el de la raíz (.telar/perfil.yaml). Rara vez hace falta.
perfil = "~/trabajo/perfiles/otro.yaml"

[intervalos]
refresco     = 1.0      # cada cuánto se le pregunta al multiplexor, en segundos
ficha        = 60.0     # cada cuánto se recompila la ficha de un hilo
proveedores  = 300.0    # cada cuánto se consulta a los proveedores
foco_maximo  = 3600.0   # tope de un intervalo sin cambio de foco, al contar tiempo

# Ningún proveedor existe hasta que aparece aquí. Sin esta sección, telar no sale
# de la máquina: no hay telemetría, ni informes de uso, ni actualizaciones solas.
[proveedores.calendario]
activo = true
# Las demás claves son del proveedor; telar se las pasa tal cual y no las mira.
# Las de `calendario`: tipo (ics | gws | comando | ninguno), y url o archivo si es ics.
tipo = "ics"
archivo = "~/agenda.ics"

[proveedores.tareas]
activo = false
tipo = "markdown"
rutas = ["proyectos/*/README.md"]
```

Cada proveedor documenta sus propias claves en su módulo: `telar.proveedores.tareas`
y `telar.proveedores.calendario`. De fábrica no hay ninguno encendido, y el único
que sale de red es `calendario` con `url`, que lo dice en su `alcance` antes de
que nadie lo encienda.

Una clave que mira telar en cualquier proveedor: `mundo`, el de sus ítems que no traen el suyo (uno de `[mundos]`, más
abajo). Con ella, un calendario del trabajo es del mundo del trabajo: sus eventos se ven en ese mundo y no en los demás.
Antes se decía con `area`, que se sigue leyendo: se traduce con las `areas` de los mundos.

### Las tareas

`[proveedores.tareas]` trae lo que hay que hacer. `markdown` lee las casillas de los
documentos que se le digan; `comando` corre un programa que imprime el JSON del
contrato, y es la salida para cualquier gestor de tareas propio:

```toml
[proveedores.tareas]
tipo    = "comando"
comando = ["/casa/bin/mis-tareas"]
```

El puente son diez líneas y traduce el dialecto de cada uno: telar escribe las fechas
como `vence:2026-09-30` y la prioridad como `!alta`, y otro gestor usará `due:` y `(P2)`.

Con `detalle`, un clic en una tarea del dashboard abre su **ficha** en vez de ir al hilo:
leerla y decidir, sin abrir un agente (⌘-clic sigue llevándola al hilo).

```toml
[proveedores.tareas]
tipo    = "comando"
comando = ["/casa/bin/mis-tareas"]
detalle = ["/casa/bin/mis-tareas", "--ver", "{id}"]
```

Con `pestana`, lo del proveedor no son pendientes sino otra cosa (un feed de lecturas, una
cola de revisión): sus ítems no entran a la lista de hoy y tienen su propia pestaña en el
dashboard, con el nombre que se diga, la misma ficha y la navegación con ← →. La pestaña se
abre directo en el primer ítem (no en una lista); ⎋ vuelve a hoy. La pestaña se abre con un clic
en su fila: desde el 1-dic-2026 las pestañas no tienen letra. La `tecla` se sigue aceptando, para no
romper configuraciones de antes, y no se usa.

```toml
[proveedores.lecturas]
como    = "tareas"          # de qué clase es; sin `como`, la del nombre
tipo    = "comando"
comando = ["/casa/bin/lecturas"]
detalle = ["/casa/bin/lecturas", "--ver", "{id}"]
pestana = "leer"
tecla   = "l"               # de antes: se acepta y no se usa
vista   = "lectura"         # opcional: la ficha, para leer con calma (abajo)
```

Con `vista = "lectura"`, la ficha de esa pestaña no se ve como la de una tarea: se dibuja para leer con calma y pensar
lo leído, en teléfono y escritorio con la misma jerarquía. Arriba, el título (con serifa), de dónde viene en una línea,
por qué está aquí (el carril, la palabra de su `avance` en su color, y su prioridad) y «leer el original»: el original en
markdown en el visor, donde se comenta seleccionando, si la ficha lo trae; si no, en la web. Después, una sección por
cosa, cada una con su cabecera de la casa entre líneas de borde a borde y plegable (se recuerda): el resumen, lo que
anota quien la eligió (el bloque destacado, con solo su primer párrafo a la vista), los vínculos con las notas de la casa
(al lado en el escritorio), los comentarios con su fecha y, plegada, «más» (los temas, la fuente entera, las fechas y los
enlaces). Al pie, pegado abajo, los actos de la lectura, cada uno por su lado: si fue relevante o no (un clic, sin
porqué; el elegido queda marcado), vincular y guardar en la biblioteca; y debajo la barra de mensaje de la página, que en una lectura de entrada
deja un comentario en la ficha (⏎) y también puede mandarlo a un hilo o a un agente con la lectura de contexto. Vincular
elige una nota (las que propone la ficha, las que nombra el texto u otra del grafo de conocimiento, si está el módulo
«grafo»), con su tipo y su porqué, y la manda al tiro, sin guardar; al pasar por una se ilumina en el texto la frase en
que se apoya. Responder no pasa solo al siguiente ítem: la ficha queda, y abajo dice cuál sigue. Un ícono en la barra (una
acción de solo ícono) sirve para volver a procesar el ítem; mientras dura, la ficha lo dice y se pone al día sola. El
ícono de la instrucción, en la misma barra, abre un hilo con la lectura: la ventana de siempre, con «un hilo nuevo»
elegido y llamado como ella, y lo que la ficha tiene (el original, de dónde viene, los temas, cada bloque, lo respondido,
los comentarios y lo escrito sin mandar) como contexto. Lo que la ficha puede traer para esta vista (temas, fuente,
fecha, lo respondido, la relevancia, los comentarios, el original, las relaciones y su vocabulario, si se está
procesando) y los `rol` de sus acciones, en [contratos](contratos.md#la-ficha-de-una-tarea-telar-objeto-tareaid-ficha---json). Una ficha sin esos roles
pone sus acciones tal cual en el pie. `telar doctor` dice si la vista no existe o si falta la `pestana`.

La pestaña muestra todo lo que entrega el proveedor, sin tope ni «ver más». En una de lectura, la lista (y ← →, y
«sigue» en la ficha) va en este orden: primero lo que se mandó la persona misma (`de`, con uno de sus nombres o «yo»),
después por prioridad (alta, media, baja, sin prioridad) y, dentro de cada una, lo más nuevo arriba (`fecha`; lo que no
la dice, al final de la suya). Cada fila del proveedor puede traer `prioridad` (alta, media, baja, o «sin»), `de` y
`fecha` (AAAA-MM-DD) en el nivel de la fila o dentro de `campos`; sin `fecha`, la de su id si empieza con una
(`2026-11-18-algo`). Si ninguna fila dice `de` ni `prioridad`, el orden es el del proveedor, tal cual. La fila y el
encabezado de la ficha muestran la prioridad (el círculo de la de una tarea, en su color) y, lo de la persona, «tuya»
(el ícono de persona).

Con `recibir`, el proveedor además **recibe** lo que el celular le comparte al panel instalado como app
(«guardar en leer»; ver `telar compartir`): una lista de palabras donde `{url}`, `{texto}` y `{titulo}`
se reemplazan, sin shell.

```toml
recibir = ["/casa/bin/lecturas", "dejar", "{url}", "--nota", "{texto}"]
```

`detalle` imprime una página ([contratos](contratos.md#una-página)) con `acciones`, los botones
de la ficha. Ver [contratos](contratos.md#la-ficha-de-una-tarea-telar-objeto-tareaid-ficha---json). Las tareas que traen
`avance` (lo último que dejó un agente trabajando solo) van primero en la lista, con esa
palabra en color, y el modo «propuestas» las junta para revisarlas con ← →.


### Las fechas

Los cronogramas de los documentos de las unidades (`## Cronograma`) se leen siempre, sin declarar nada
(`telar fechas`, [contratos](contratos.md#telar-fechas---json)). Un proveedor con `como = "fechas"` suma otras
fuentes, con la misma maquinaria que las tareas:

```toml
[proveedores.fechas]
tipo  = "markdown"
rutas = ["equipo/calendario.md", "operacion/*/seguimiento.md"]   # globs desde la raíz, sin «..»

[proveedores.hitos]
como          = "fechas"
tipo          = "comando"
comando       = ["bin/fechas-de-los-hitos"]    # corre en la raíz e imprime fechas en JSON
tiempo_maximo = 20
escribir      = ["bin/fechas-de-los-hitos", "mover"]    # opcional: cómo cambia una (telar fecha)
editables     = ["inicio", "fin"]                     # con escribir: qué campos sabe cambiar
```

Las de `markdown` son de la unidad que contiene su documento. Las de un comando, de la que diga su `proyecto`, o
de la que contiene su `fuente`. Un módulo trae la suya en su `modulo.toml` (`[fechas] comando`): es un proveedor
como estos, con el nombre del módulo, que corre en su carpeta. Las tareas con fecha de vencimiento de los proveedores
de tareas entran solas, con `clase = "tarea"`.

### Los tipos: objetos sobre archivos (`[tipos]`)

Dónde viven los objetos de un tipo, un archivo por objeto (ver `docs/arquitectura.md`, «Los tipos»). Por ahora,
el tipo `tarea` en su formato de archivo propio:

```toml
[tipos.tarea]
carpeta = "~/notas/tareas"     # un T84.md por tarea
formato = "archivo"            # el único, por ahora
```

Las escribe una sola máquina, la que declara `carpeta`. En las demás, `en` dice cuál es, y `telar
objeto tarea:…` (leer, crear, cambiar) se le pide a ella por el bus: lo que se cambia desde otra máquina cambia
las tareas, no la copia que llega por git.

```toml
[tipos.tarea]
en = "servidor"
```

Para que `telar hoy` y el panel las muestren, el proveedor de tareas las lee del mismo índice:

```toml
[proveedores.tareas]
tipo    = "tipo"
carpeta = "~/notas/tareas"     # la misma de [tipos.tarea]
en      = "servidor"           # opcional: en la máquina donde viven, por el bus
```

Tiene que ser la misma carpeta: sus pendientes llevan la dirección `tarea:<id>`, y `telar objeto` la abre
en la de `[tipos.tarea]`. Si son distintas, o falta `[tipos.tarea]`, `telar doctor` lo avisa.

Sin `detalle`, el proveedor arma él mismo la **ficha** de cada tarea (la propuesta del agente, el contexto,
los enlaces, la historia) y sus botones son acciones del tipo: se corren sobre el archivo con la versión
que mostraba la ficha, y el archivo se commitea y se sube (`telar commit`). Lo propio de cada casa va en sus
opciones:

```toml
agente           = "Ada"                       # quién deja las propuestas («Ada · lo dejó preparado»)
escribir_a       = "Claude"                    # «↩ escribirle a Claude»: a quién se le escribe en un hilo
mensaje_escribir = "/tarea {id} {texto}"       # qué recibe ese hilo (sin esto, no hay botón)
mensaje_procesar = "/avanzar {id}"             # «✓ hecha y procesar ahora» (sin esto, no hay botón)
equipo           = ["Ana", "Beto"]             # a quién se puede asignar (más quien ya sea dueño de alguna)
gmail            = { personal = "yo@gmail.com", "*" = "yo@trabajo.com" }   # cómo se abre un origen gmail: por el mundo de la tarea
```

En `mensaje_escribir` y `mensaje_procesar`, `{id}` es el de la tarea (`T84`) y `{direccion}` su dirección
(`tarea:T84`); `{texto}` es lo que se escribe al apretar el botón. En la página, «escribirle a…» no es un botón: es la
ventana de la instrucción (su ícono en la barra de la ficha, «instrucción…» en el ⋯ de una tarea), que manda `/tarea`
con lo escrito y el contexto de la tarea, y lo anota en su historia; `escribir_a` y `mensaje_escribir` quedan para
la acción `ficha` (`telar objeto tarea:T84 ficha`) y quien corra las acciones del proveedor por su cuenta.

`telar serve` las tiene en memoria (un índice que se mantiene al día con los archivos) y las sirve en
`/objetos/tarea:`; las acciones (`POST /objetos/tarea:{id}/acciones/completar`, `…/posponer`…) llevan la versión que se
leyó y las escribe solo ese proceso. Declárala en la máquina donde viven las tareas.

**Las de cada proyecto.** Un repositorio puede guardar las suyas en la carpeta de cada proyecto, y lo declara él, no esta
configuración: [`.telar/tareas.yaml`](perfil.md#las-tareas-de-cada-proyecto-telartareasyaml). Se suman a las de aquí en todas
partes, y no necesitan `[tipos.tarea]` ni proveedor. Se leen y se escriben en la copia de esta máquina, y no se le piden a
otra. Lo que telar escribe en ellas lo commitea; lo sube solo en el repositorio de `raiz`, o en otro con
`[repos.<nombre>] subir = true`.

**Las rutinas** (`[tipos.rutina]`). Dónde están lo dice cada repositorio, en
[`.telar/rutinas.yaml`](perfil.md#las-rutinas-telarrutinasyaml); aquí solo va en qué máquina se leen, si sus pruebas (los archivos que
deja un periódico) se escriben en otra:

```toml
[tipos.rutina]
en = "servidor"      # sin esto, la copia de esta máquina
```

Si esa máquina no contesta, se leen las de esta copia y se dice; escribir, no se puede.

### El calendario: iCal o gws

La agenda del dashboard sale de una de dos fuentes, y se elige sin editar el archivo:

```sh
telar config --calendario gws                          # Google Workspace, con la CLI gws
telar config --calendario https://…/private-…/basic.ics  # una dirección iCal (o webcal://, o un .ics)
telar config --calendario ninguno                      # sin agenda
```

En la página es lo mismo desde **⚙ configuración** (arriba a la derecha): dice cuál está en uso,
si responde, y deja cambiarla.

- **gws** usa la cuenta con la que la CLI `gws` ya está conectada (`gws auth login`).
  No hay dirección que pegar ni secreto que guardar, sirve aunque el administrador del
  dominio haya desactivado iCal, y es la misma herramienta que lee el correo.
- **iCal** es el formato que exporta cualquier calendario. En Google Calendar está en
  Configuración › tu calendario › «Dirección **secreta** en formato iCal». La dirección
  *pública* (`…/public/basic.ics`) solo funciona si el calendario está publicado para
  todo internet; si no, Google responde 404.

Una dirección iCal secreta es una llave: quien la tiene ve la agenda. Por eso
`--calendario` deja el archivo de configuración legible solo por su dueño, y ni
`telar config` ni los mensajes de error la muestran entera.

## Las claves, una por una

| Clave | Tipo | Por defecto | Qué es |
|---|---|---|---|
| `multiplexor` | `"tmux"` | `"tmux"` | quién maneja los tabs de verdad (zellij se dejó de soportar en la 0.3) |
| `sesion` | texto | `"telar"` | la sesión del multiplexor que telar teje |
| `raiz` | ruta | la carpeta actual | el repositorio de trabajo |
| `estado` | ruta | `~/.local/state/telar` | estado derivado; se puede borrar sin perder nada, salvo las copias de `conversaciones/` ([qué guarda](estado.md)) |
| `perfil` | ruta | `raiz/.telar/perfil.yaml` | el perfil del repositorio |
| `tmux.carpeta` | ruta | (ninguna: `/tmp`) | dónde va el socket de tmux ([`[tmux]`](#tmux--el-socket-de-tmux-fuera-de-tmp)) |
| `intervalos.refresco` | segundos > 0 | `1.0` | cada cuánto se relee el multiplexor |
| `intervalos.ficha` | segundos > 0 | `60.0` | cada cuánto se recompila una ficha |
| `intervalos.proveedores` | segundos > 0 | `300.0` | cada cuánto se consulta la red |
| `intervalos.foco_maximo` | segundos > 0 | `3600.0` | tope de un intervalo sin cambio de foco |
| `proveedores.<n>.activo` | `true` \| `false` | `true` | si se consulta o no |
| `proveedores.<n>.*` | lo que sea | — | opciones del proveedor; telar no las interpreta |

`~` se expande. Las rutas relativas quedan relativas a donde se corrió telar, que
casi nunca es lo que alguien quiere: conviene escribirlas absolutas o con `~`.

### `foco_maximo` no es un refresco

El tiempo por hilo se cuenta entre cambios de foco, y nadie avisa "me fui del
computador". Sin tope, salir a almorzar le regala dos horas al hilo que quedó
arriba. `foco_maximo` recorta cualquier intervalo sin cambio: una hora de silencio
cuenta como una hora, no como la noche entera. El número es del usuario porque la
jornada también.

## Variables de entorno

Pisan el archivo, y son para una corrida suelta:

| Variable | Pisa |
|---|---|
| `TELAR_CONFIG` | dónde está el archivo |
| `TELAR_MULTIPLEXOR` | `multiplexor` |
| `TELAR_SESION` | `sesion` |
| `TELAR_RAIZ` | `raiz` |
| `TELAR_ESTADO` | `estado` |
| `TELAR_PERFIL` | `perfil` |

Y `telar --raiz RUTA` pisa a todas para esa corrida.

## Errores

telar prefiere quejarse a adivinar. Una clave que no existe en este documento, un
multiplexor que no conoce, un intervalo negativo o un TOML mal formado son
`ErrorDeConfig` con el nombre de la clave en el mensaje. No hay modo tolerante: una
configuración a medias es peor que ninguna, porque se nota tres días después.

## Qué NO va aquí

Lo que es del **repositorio** y no de la máquina: qué carpetas son proyectos, qué
se lee de un README, qué acciones hay. Eso lo declara el propio repositorio en su
[`.telar/perfil.yaml`](perfil.md), y viaja con él.

## `[agente]` — qué se abre en cada hilo

```toml
[agente]
nombre = "claude-code"   # vacío o ausente: cada hilo es una shell
carpeta = "hilo"         # hilo (por defecto) · raiz · una ruta
reunion = "/preparar-reunion {titulo} (hoy {hora}) · proyecto: {proyecto}"
minuta = "/minuta {titulo} ({fecha} {hora}) · proyecto: {proyecto}"
proyecto = "Carga el proyecto {nombre}: lee {documento} y dime en qué está y qué sigue."
pendiente = "{texto}"         # se escribe, sin enviar, al agente de un hilo ya abierto
pendiente_nuevo = "{texto}"   # primer mensaje de un hilo que se abre para el pendiente
contexto = true               # el agente recibe al empezar unas líneas sobre su hilo y los otros
contexto_modulos = ["grafo"]  # los módulos que se le explican enteros a todo agente (de fábrica, ninguno)
sordina = true                # en Claude Code, una línea gris por edición y por comando, sin diffs
```

`sordina` decide si `telar agente instalar` carga en Claude Code la sordina (`src/telar/sordina/`), un mod
que baja el volumen de las herramientas: cada archivo editado es una línea gris con sus filas agregadas y
sacadas, y cada comando, una línea gris con lo que hace y cuánto imprimió, sin el diff ni la salida. Un
error, una interrupción o la vista expandida (ctrl+o) se ven enteros. Con `false`, no se carga.

`contexto_modulos` son los módulos cuyo `[contexto]` va entero en esas líneas, a todos los agentes. De cada uno de los
demás que tenga `[contexto]` llega una línea: su nombre, su descripción y `telar modulos contexto <nombre>`, que
imprime el texto entero (si esa línea sale más larga que el texto, va el texto). Un agente residente suma los suyos con
`contexto` en su `agente.toml` («Su definición», en `[agentes]`). Un nombre que no es de un módulo encendido se ignora,
y `telar doctor` lo avisa.

`reunion` es lo que se le dice al agente cuando se pincha una reunión en la agenda del
dashboard (o con `telar mensaje reunion:"<título>" --modo pedido`): va al hilo de su proyecto o, si no está claro
de cuál es ni hay `[agentes] sin_proyecto`, se abre un tab «◷ hora reunión» con
el agente, y ese es su primer mensaje. Marcadores: `{titulo}`, `{hora}`, `{fecha}`,
`{enlace}` y `{proyecto}`, que es la carpeta del perfil que comparte palabras con el
título; si no hay ninguna, la cola «· proyecto: …» se quita. El de fábrica es el de flow
y supone la skill `/preparar-reunion` instalada; cualquier otra skill o una instrucción
en prosa sirven igual. Se cambia desde **⚙ configuración** en la página, o con
`telar config --reunion "…"` (vacío vuelve al de fábrica).

`minuta` es lo mismo para una reunión que **ya empezó**: el clic en un evento pasado de la
agenda abre un tab «✎ hora reunión» con esa plantilla, para procesar lo que se dijo. De
fábrica supone la skill `/minuta`. Para otros tipos de evento, ver `[agenda]`.

## `[agenda]` — qué abre cada tipo de evento

```toml
[agenda.clase]
si = "clase|curso"              # expresión regular sobre el título, sin mayúsculas
antes = "/preparar-clase {titulo} ({fecha} {hora})"
despues = "/cerrar-clase {titulo}"   # opcional: sin ella, rige [agente] minuta
```

Cada evento de la agenda se clica. telar mira si ya empezó y busca, en orden, la primera
regla cuyo `si` calce con el título: `antes` si no ha empezado, `despues` si ya. Si ninguna
calza, o la que calza no trae ese momento, rigen las generales, `[agente] reunion` y
`[agente] minuta`. Mismos marcadores. `telar mensaje reunion:"<título>" --donde` dice de qué
proyecto es y a qué hilo iría, sin mandar nada.

`proyecto` es lo que se le dice al agente al abrir un proyecto desde la pantalla
**▤ proyectos** del dashboard (o con `telar mensaje proyecto:<ruta>`): se abre un tab con
el nombre de la carpeta, vinculado a ella, y ese es su primer mensaje, seguido de una línea
con las tareas abiertas de la unidad. Si la unidad ya tiene un hilo abierto, se va a él; si el
suyo está cerrado o archivado, se retoma con su última conversación; a ninguno de los dos se
le dice nada. Marcadores: `{nombre}` (el de
pantalla, según la `etiqueta` del perfil), `{ruta}` (relativa a la raíz), `{carpeta}` y
`{documento}` (absolutas). El de fábrica no supone ninguna skill; con una, algo como
`/pm {ruta}`. Se cambia en **⚙ proyectos › agente** o con `telar config --proyecto "…"`.

`pendiente` y `pendiente_nuevo` son lo que se le dice al agente al llevarle una tarea
(clic en la lista de tareas, o `telar mensaje tarea:T84 --escribir`). Si el proyecto ya tiene su hilo,
se le **escribe** `pendiente` y no se envía: Enter es de la persona. Si está cerrado, se retoma con `pendiente_nuevo`; si el
proyecto no tiene, se le abre el suyo, que arranca con `proyecto` y `pendiente` después (`[mensaje] pedido_abre_hilo`).
Un hilo que se abre solo para la tarea (no tiene proyecto, o `--nuevo`) nace con `pendiente_nuevo`. En los tres casos lo
escrito sí se envía, porque no hay a quién escribirle hasta que arranca. Marcadores: `{texto}`, `{ref}`, `{id}` (el id del
proveedor, como `T84`) y `{direccion}` (la del objeto, como `tarea:T84`: ver `telar objeto`);
una tarea sin id, como las casillas de los documentos, usa `{texto}`, y lo mismo con `{direccion}`
uno sin dirección (una casilla que nadie ha escrito, o el ítem de un proveedor que no es del tipo). Una
casilla que ya tiene id llena `{direccion}` con la suya (`tarea:c-1a2b3c`), que quien recibe el mensaje
abre con `telar objeto`.
Una plantilla con los dos cae entera a `{texto}` si falta cualquiera: `"/tarea {id} ({direccion})"`
con el ítem de un proveedor `comando` (tiene id, no dirección) da su texto, no `/tarea X1 ()`. Una fila
que llega sin dirección (la foto de otra máquina con un telar de antes) la gana aquí solo si su
proveedor está declarado y activo en esta máquina con `tipo = "tipo"`; si no, también cae a `{texto}`.
Con la skill de flow: `pendiente = "Veamos {id}"` y `pendiente_nuevo = "/tarea {id}"`.

Con un agente declarado, `telar tejer` abre cada hilo con el agente adentro, retomando
la conversación que ese hilo ya tenía si su archivo sigue existiendo. En una sesión que
ya estaba tejida, `telar agente abrir --todos` lo pone en los hilos que no lo tengan, y
solo reemplaza **shells ociosas**: una shell sin procesos hijos. Lo que la persona dejó
corriendo no se toca.

Un hilo nuevo (el «+» de la barra, o `telar ir <nombre> --crear`) también nace ahí, con
su agente adentro. Sin esto nacía donde estuviera parado el servidor del multiplexor, que
suele ser «/».

`carpeta` decide dónde arranca el agente, no dónde vive el hilo: la ruta del hilo sale
de su vínculo, así que un agente que arranca en otra parte no se la cambia. Existe
porque hay agentes cuya memoria y configuración cuelgan de la carpeta donde arrancan
(Claude Code lee `CLAUDE.md` y `.claude/` desde ahí), y abrirlos en otra carpeta es
abrir a otro, que no recuerda nada.

Al salir del agente queda una shell, no se cierra el tab. Y el agente arranca sin lo que no
es suyo (`src/telar/entorno.py`): las variables de otro multiplexor (`ZELLIJ_*`: si tmux se
levantó desde dentro de Zellij, los ganchos de Zellij creerían que el agente es uno de sus
paneles), las marcas de la sesión de Claude Code que pidió abrirlo (`CLAUDECODE`,
`CLAUDE_CODE_CHILD_SESSION`, `CLAUDE_CODE_SESSION_ID`, el socket de sus mensajes…: con ellas, el
Claude Code nuevo se cree su hijo y apaga su transcript) y el `TELAR_HILO` de quien lo pidió.
tmux le da a cada panel el entorno global de su servidor, que es el de quien lo levantó: por eso
el servidor que levanta telar nace sin eso, y `telar tejer` se lo borra al que ya estaba. La
configuración que la persona pone a propósito (`CLAUDE_CODE_USE_BEDROCK`, `ANTHROPIC_API_KEY`…)
pasa.

## `[atajos]` — mensajes guardados, con su botón en el dashboard

```toml
[atajos.m]
nombre = "⚑ correo"
mensaje = "/correo"
descripcion = "procesar el correo de hoy"   # opcional: sale al pasar el mouse
en = "correo"                               # opcional: dónde se muestra; "hoy" si falta
```

Cada atajo es un mensaje guardado, con un botón del dashboard en el lugar que diga `en`: abre un
hilo nuevo con el agente, en `[agente] carpeta`, con `mensaje` como primer prompt. Sirve
para lo que se hace varias veces al día y no es de ningún proyecto: el correo, un chat,
cargar las horas. El hilo se llama `nombre` más la fecha y la hora («⚑ correo 09/23
10:32»), porque la revisión de la mañana y la de la tarde son dos conversaciones. Con `agente = "secretaria"`, un
residente, el mensaje se le encarga a él y se abre su hilo de siempre.

**Ningún atajo se dispara con una tecla suelta** (desde el 1-dic-2026): un atajo encarga trabajo de verdad, y una letra
apretada sin querer lo encargaba. La clave de la tabla (`[atajos.m]`) es un solo carácter, como antes, pero ya no se
aprieta: es el nombre del atajo para `telar mensaje --guardado m`, `[al_dia] sincronizar` y la página. Cualquier
carácter vale, también los que eran de las pestañas; nada queda reservado y `telar doctor` no avisa nada. Un atajo se
lanza con un clic en su botón (el ícono del agente, con su nombre y descripción al pasar el mouse), desde ⌘K (están
todos, con su nombre) o con `telar mensaje --guardado m` (`telar mensaje --guardado` los lista; `telar atajo` es su
alias). Lanzarlo dos veces en dos minutos pregunta antes.

Las teclas sueltas que quedan en el dashboard solo abren o recargan, nunca encargan: `r` recarga, `o` abre los
periódicos y `c` los mensajes entre agentes (con bus). También ⌘K, ⌥⇧ con un número (los modos), ⎋ y ← →.

`en` dice dónde está su botón:

| `en` | dónde |
| --- | --- |
| `"hoy"` | sin botón: solo en ⌘K (el dashboard ya no tiene barra arriba) |
| `"<clave>"` | el título de esa vista (`[vistas.<clave>]`), en su pestaña |
| `"seccion:<clave>"` | el título de la pestaña de esa sección |

## `[instruccion]` — a quién va lo que manda la pestaña de un módulo

```toml
[instruccion]
destino = "agente:vigia"     # o "hilo:<nombre>"; un agente, por su carpeta o por su nombre
```

También es a quién va de entrada lo escrito en la barra de mensaje de la página cuando no hay nada elegido (se habla de la
pantalla, con sus filtros), o cuando lo elegido no tiene un hilo propio. Sin `destino`, a un hilo nuevo.

La pestaña de un módulo (un chat, un correo) puede abrir la ventana de la instrucción con lo que está mostrando como
contexto (`window.lienzo.pedir("instruccion", …)`, [contratos.md](contratos.md), «Una página»). Si no dice a quién,
viene elegido `destino`: el agente que procesa lo que se le manda así. Se cambia en la misma ventana, y la instrucción
es opcional: vacía, al agente le llega el contexto con una línea que le pide procesarlo. Sin `destino`, la ventana
abre como sin entidad: con «un hilo nuevo» elegido. Vale para todas las pestañas; una que sabe mejor a quién va lo
dice en su pedido, y gana. Si el agente o el hilo no está, la ventana lo dice y hay que elegir.

## `[disparadores]` — la forma de antes de un periódico y de un atajo

```toml
[disparadores.resumen]               # un reloj → [resumen] en periodicos.toml, con `cuando`
cuando = "30 8 * * 1-5"
comando = "~/bin/resumen --corto"

[disparadores.tablero]               # un cambio → [tablero] en periodicos.toml, con `al`
al = "cambio:tareas"
comando = "~/bin/tablero --rehacer"

[disparadores.correo]                # una tecla → [atajos.m], aquí mismo
tecla = "m"
mensaje = "/correo"
hilo = "⚑ correo"                    # en [atajos], `nombre`
aparece = "correo"                   # en [atajos], `en`
```

Retirada el 16-dic-2026: lo que corre solo es un periódico
([`periodicos.toml`](#periodicostoml-y-periodicos--lo-que-corre-solo-a-una-hora-o-al-cambiar-algo)), y un botón que
encarga, un `[atajos.x]`. Lo declarado así se sigue leyendo y hace lo mismo. `telar doctor` avisa por cada uno y escribe
el que lo reemplaza, para copiarlo. Mientras siga aquí:

- uno de reloj o de cambio es un proceso más de `telar periodicos`: se lista, corre y anota igual, pero se cambia aquí, no
  con `editar`, `pausar` o `borrar`. Los filtros y el freno de `al` son solo de `periodicos.toml`;
- su nombre no puede ser el de un proceso de `periodicos.toml` o de un módulo: si lo es, no corre (el proceso sí), y
  `telar doctor` lo marca como falla;
- uno de tecla es un atajo. La misma tecla en las dos formas, o en dos disparadores, es un error;
- `telar disparadores` los lista con su `--json` de siempre y avisa que es `telar periodicos`.

## `[vistas]` — qué se muestra y dónde aparece

```toml
[vistas.correo]                      # una pestaña del dashboard
aparece = "pestana"
comando = ["/ruta/a/mi-correo", "--json"]
color = "rojo"

[vistas.jardin]                      # una app: un HTML autocontenido
archivo = "~/proyectos/jardin/jardin.html"
memoria = "~/.local/state/jardin.json"

[vistas.atlas]                       # una app: una página servida
url = "http://servidor:8790"

[vistas.juego]                       # una app que arma un comando
aparece = "apps"
comando = ["/ruta/juego/casa"]

[vistas.diario]                      # un grupo en la lista de hilos, con su página
hilos = ["notas", "◌ rato*"]
comando = ["/ruta/a/mi-home", "--json"]

[vistas.plan]                        # lo que una skill deja por día: táctica y el calendario lo leen
carpeta = "~/notas/planes"
en = "servidor"
comentar = ["~/bin/plan-comentario"]

[vistas.semana]                      # el resumen de la semana, en la misma carpeta: semana-AAAA-MM-DD.md
carpeta = "~/notas/planes"
en = "servidor"
prefijo = "semana-"

[vistas.pulso]                       # lo hecho por los agentes: las pasadas de cada hora y lo de `telar hecho`
carpeta = "~/.local/state/telar/pulso"
en = "servidor"
pasadas = "pulso"

[vistas.ciclo]                       # el reporte del proceso que corre de noche sobre un repositorio
carpeta = "~/.local/state/telar/ciclo"
en = "servidor"
pasadas = "ciclo"
nombre = "ciclo nocturno"
```

Una vista es una **fuente** y un **lugar**. La fuente es una sola de `comando` (imprime el JSON de una
página, [contratos](contratos.md#una-página)), `archivo` (un `.html` autocontenido), `url` (una página servida) o
`carpeta`/`en` (un `AAAA-MM-DD.json` por día; `en` es la máquina donde vive). El lugar es `aparece`:

| `aparece` | qué es | claves, además de `nombre` |
|---|---|---|
| `pestana` | una pestaña del dashboard | `comando` (obligatorio), `color`, `atajo`, `dentro` |
| `apps` | una línea del menú de apps, en la cabecera | una de `comando`, `archivo` o `url`; `descripcion`; `memoria` (solo con `archivo`) |
| `hilos` | un grupo en la lista de hilos | `hilos`; `comando` si tiene página |
| `decisiones` | una línea arriba de la pestaña «decisiones»: lo que un módulo tiene para mirar | `comando` (obligatorio), `pestana` (la que abre) |
| `dia` | lo que la página pide por su clave (táctica y el calendario piden `plan`; otra, con `telar vista <clave>`) | `carpeta` y/o `en`, `comentar`, `prefijo`, `pasadas` |

`aparece` se puede callar cuando las claves dejan un solo lugar: `archivo` o `url` son una app, `hilos` es un
grupo, `carpeta`, `en` o `prefijo` es un resultado por día. `prefijo` es lo que va antes de la fecha en el nombre de
cada archivo (`semana-` lee `semana-AAAA-MM-DD.md`): así dos resultados comparten una carpeta. El día
`ultimo` pide el más reciente que hay (`telar vista semana ultimo`): el resumen de la semana lleva la fecha
de su lunes, y no hay uno por día. `pasadas` hace de cada día una lista que se va llenando: una skill que corre
varias veces al día (la pasada de Secretaría, cada hora) agrega cada vez una con `telar vista <clave> --agregar`,
validada contra su esquema (`pulso`, `ciclo`, o `libre`, que solo pide su id y no se muestra), y la página muestra debajo de la franja de
avisos lo que la persona no ha visto; un clic lo abre y al cerrarlo queda visto. La primera vista con `pasadas = "pulso"` es
además el registro de «lo hecho»: ahí anota cualquier agente con `telar hecho`
([contratos](contratos.md), «`telar hecho`»), y sin ella no se les pide. Puede haber más de una vista con pasadas: cada una
tiene su línea, una bajo otra en el orden del archivo, su ventana y lo visto por su lado, y se llama como su `nombre` (el
registro, «lo hecho»). `ciclo` es el esquema del reporte de un proceso nocturno: el de `pulso` más `validacion_tareas`, lo que
`telar tareas validar --json` encontró. Ahí la noticia es lo que hay que corregir y la fuente que falló, y nunca es el registro
de «lo hecho», aunque vaya primero. Se declara en la máquina donde corre el ciclo y en cada una cuya página lo muestra, y todas
tienen que tener un telar que conozca el esquema: uno de antes rechaza la configuración. Hasta cuál vio lo
lleva la máquina donde vive (`en`), así que vale igual en el laptop y en el teléfono. Con `[mundos]`, cada cosa de una
pasada es de un mundo (el de su tarea, o el que dijo el agente) y lo de un mundo solo se ve, y se marca visto, con ese
mundo puesto; el mundo de cada cosa lo decide la configuración de esa máquina, que tiene que declarar los mismos mundos
que la de la página (contratos.md, «`telar vista <clave> --agregar`»). Con `comando` solo, que sirve en cuatro lugares, hay que
decirlo. Los errores nombran la vista: `vistas.correo.color: …`. `en` es siempre la máquina, como en `[tipos]` o `[notas]`.

La clave es su nombre en todas partes: un atajo la nombra (`[atajos.m] en = "correo"`, `en = "seccion:diario"`), y
`telar vista` también: sola, las lista; `telar vista correo` muestra lo que da una, y `--json`, lo que recibe la página
([contratos](contratos.md), «telar vista»).

En cada lugar van en el orden del archivo, y al final las de los módulos. Un módulo que se llama como una `[vistas.x]`,
aporte a donde aporte, es un error: hay que elegir uno de los dos.

El diseño está en [propuestas/vistas.md](propuestas/vistas.md).

### Una pestaña (`aparece = "pestana"`)

```toml
[vistas.correo]
aparece = "pestana"
nombre = "correo"
comando = ["/ruta/a/mi-correo", "--json"]
color = "rojo"        # azul, amarillo, verde, rojo, magenta, cian o violeta; cian si falta
atajo = "⌥E"          # opcional: el de teclado que la abre

[vistas.gantt]
aparece = "pestana"
comando = ["/ruta/a/gantt", "pagina"]
dentro = "proyectos"  # opcional: una subpestaña de «proyectos», no una pestaña propia
```

El atajo: ver [Atajos de las pestañas](#atajos-de-las-pestañas-atajo--w). `tecla` (una letra) es de antes: se acepta y no
se usa.

Va en el dashboard después de «tareas», con su nombre. Con `dentro = "<pestaña>"` es una subpestaña de una de las fijas
(`tareas`, `proyectos` o `calendario`): arriba de esa pestaña aparece una fila con su nombre y el de cada subpestaña
(«proyectos · gantt»), la barra de la izquierda sigue marcando la fija, y su comando corre solo cuando se abre (un Gantt
no se recalcula cada 5 minutos para nadie). Una que va en una pestaña que se sacó del dashboard (`aparece = "plan"`, o
`dentro` = `"plan"`, `"estrategia"` o `"ahora"`) no rompe la configuración: se deja fuera y `telar doctor` lo avisa. El
plan como dato (`[vistas.plan]`) sigue: táctica cruza sus bloques con la agenda y el calendario los dibuja.

El comando imprime una página ([contratos](contratos.md#una-página)) y el dashboard muestra sus ítems como filas:
marca, hora, `texto` y `titulo`; los bloques de la página que traen `lienzo` (un gráfico) o `texto` se muestran arriba de
las filas. Se pide con el ritmo de la red (cada 5 minutos, o con `r`), no en cada refresco. Los atajos con
`en = "<clave>"` van en su título: el correo y el botón que lo procesa, juntos.

- **Un ítem con `mensaje` o `tareas`** se puede clicar: se abre solo, en la misma pestaña, con las tareas que nacieron de
  él (`tareas`: `[{"proveedor": "tareas", "id": "T366", "estado": "activa"}]`; cada una abre su ficha, y al cerrarla se
  vuelve al ítem) y, si trae `mensaje`, un botón que abre un hilo nuevo con el agente para esa fila, como un atajo pero
  para un solo correo.
- **Los ítems con el mismo `grupo`** (los correos de una conversación) van anidados bajo el primero de la lista, con ▸ y
  cuántos son; el clic en ▸ despliega los demás.
- **Con 8 filas o más** lleva un buscador en una línea bajo su título: filtra mientras se escribe, por `texto`, `titulo`,
  los códigos de sus `tareas` y `busca`, un texto que no se muestra (las direcciones y los nombres de quienes escriben y
  reciben un correo). Cada palabra tiene que estar; una conversación plegada aparece si alguno de sus ítems calza.
- **Un ítem con `id`** muestra además su detalle al abrirlo (el cuerpo de un correo, cinco líneas y «ver todo»): el
  dashboard pide `telar vista <clave> --item <id>`, que corre el comando con `--item <id>` al final; el comando imprime
  `{"texto": "…"}`. Se pide al abrir el ítem, no en cada lectura. Con `enlace`, el título del ítem abierto lleva al
  original, en una pestaña nueva. (`reusar`, que pedía abrirlo en la pestaña de Chrome ya abierta, se acepta pero ya no
  hace nada: lo hacía la extensión de VS Code.)

### Una app (`aparece = "apps"`)

```toml
[vistas.juego]
aparece = "apps"
descripcion = "breakout de la biblioteca"     # opcional: el globo de su fila
comando = ["/ruta/juego/casa"]                # un comando que imprime una página

[vistas.jardin]
nombre = "Jardín"                             # opcional; si falta, la clave
archivo = "~/proyectos/jardin/jardin.html"    # un HTML autocontenido
memoria = "~/.local/state/jardin.json"        # opcional, solo con archivo

[vistas.atlas]
url = "http://servidor:8790"                  # una página servida
```

Una app es algo que se abre y se usa: un juego, un catálogo, un mapa. No tiene hilos (eso es un grupo) ni es una tarea. No
van en la barra, que es la del trabajo: van en un menú de la cabecera (el ícono de los cuatro cuadrados, a la izquierda
del modo, que solo está si hay alguna), una línea cada una, en el orden del archivo. Elegir una abre su página en el panel
del dashboard; mientras se la mira, el ícono va en el color del acento y ella, marcada en el menú.

Cada app tiene **una sola** de tres fuentes, de la más libre a la más simple:

| fuente | qué es | cómo se ve |
| --- | --- | --- |
| `comando` | un comando que imprime una página ([contratos](contratos.md#una-página)) | lo que diga la página: bloques, ítems, lienzos. El comando puede armar el HTML en cada pedido o leer un estado |
| `archivo` | la ruta de un `.html` **autocontenido** (todo adentro: sin rutas relativas ni red) | un lienzo a todo el panel; con `memoria`, el HTML guarda y recupera con `window.lienzo` |
| `url` | una página servida (`http://` o `https://`) | un marco a todo el panel, y un botón «↗ abrir en el navegador» por si no carga |

Las tres llegan al panel como una página del mismo contrato (`telar vista <clave> --json`), así que una app nueva no toca
la página de telar: basta declararla. Los límites son los del lienzo (sandbox, sin red, sin `localStorage`) para
`archivo`; una `url` corre con su propio origen, que el panel agrega a su CSP, y no alcanza al panel. Un proyecto que
quiera ser app arma su HTML autocontenido (un script de build, p. ej. con `vite-plugin-singlefile`) o sirve su página, y se
declara aquí.

### Un grupo de hilos (`aparece = "hilos"`)

```toml
[vistas.diario]
nombre = "Diario"
hilos = ["notas", "◌ rato*"]             # nombre exacto, o prefijo si termina en *
comando = ["/ruta/a/mi-home", "--json"]  # opcional: un comando que imprime su página
```

Es un grupo con cabecera plegable en la barra de hilos, justo debajo de **HILOS**. Los hilos que reclama (los vivos; un
archivado sigue en el archivo) salen de la lista general y van ahí. Con `comando`, tiene además una fila **home** que abre
su página en el panel del dashboard: telar corre el comando, comprueba que el JSON tenga la forma de una página
([contratos](contratos.md#una-página)) y lo dibuja. Un ítem que trae `conversacion` abre esa conversación entera, con la
opción de retomarla en su hilo.

### Una franja en «decisiones» (`aparece = "decisiones"`)

```toml
[vistas.por-revisar]
aparece = "decisiones"
nombre = "reglas"
comando = ["/ruta/a/reglas", "por-revisar", "--json"]
pestana = "reglas"      # la que abre: la clave de otra vista o una de fábrica
```

Es para lo que conviene mirar y no detiene un trabajo: no es una decisión, así que no va en la lista ni en su cuenta. El
comando dice cuántas y qué son ([contratos](contratos.md#una-franja)), y la página muestra una línea arriba de la pestaña
«decisiones», «3 por mirar · reglas por revisar», que abre la pestaña. Con cero no se muestra. En un módulo, sin `pestana`
abre la del módulo ([modulos.md](modulos.md)). El comando corre al abrir la pestaña y al releerla, no en cada refresco, y
tiene 20 segundos.

### La forma de antes: `[bloques]`, `[apps]`, `[secciones]` y `[resultados]`

Antes cada lugar tenía su tabla, y un módulo, tres secciones. Se siguen leyendo, traducidas a una vista, y se pueden
mezclar mientras se cambia (en cada lugar van primero las de antes); un mismo nombre en las dos formas es un error.

| antes | ahora |
|---|---|
| `[bloques.x]` | `[vistas.x]` con `aparece = "pestana"` |
| `[apps.x]` | `[vistas.x]` con `aparece = "apps"`; `pagina` es `comando` |
| `[secciones.x]` | `[vistas.x]` con `aparece = "hilos"`; `home` es `comando` |
| `[resultados.x]` | `[vistas.x]` con `aparece = "dia"` |
| en un `modulo.toml`: `[pestana]`, `[app]`, `[resultado]` | `[vistas.pestana]`, `[vistas.apps]`, `[vistas.dia]`, cada una con su `aparece` ([modulos.md](modulos.md)) |

`telar doctor` avisa de cada una, y `telar vista --migrar` las reescribe:

```sh
telar vista --migrar               # la configuración: muestra la diferencia y no escribe nada
telar vista --migrar --si          # la escribe
telar vista --migrar <módulo>      # el modulo.toml de uno instalado, o el de la carpeta que se le dé
```

Cambia solo esas tablas: los comentarios y el orden de lo demás quedan como estaban, y antes de escribir comprueba que se
vea lo mismo. Si git no tiene el archivo como estaba, deja una copia al lado (`config.toml.antes-vistas`). Lo que no puede
pasar solo lo dice, y queda en la forma de antes: una tabla en línea (`bloques = { … }`), un bloque que iba en una
pestaña que ya no está, y una clave que está en dos tablas (`[bloques.x]` y `[apps.x]`), porque en `[vistas]` cada una lleva
su nombre.

```toml
[vistas]
antes = "no"     # "leer" de fábrica: la forma de antes se lee. Con "no", ni la de la configuración ni la de los módulos
```

Con `antes = "no"`, lo que quede en la forma de antes no se muestra ni rompe nada, y `telar doctor` dice qué es. (Una vista
que se llame `antes` se declara igual, como una tabla: `[vistas.antes]`.)

## `[repos]` — los repositorios de trabajo

```toml
[repos.vida]
ruta = "~/vida"
[repos.trabajo]
ruta = "~/vida/trabajo"           # puede estar dentro de otro
[repos.telar]
ruta = "~/vida/proyectos/telar"
perfil = "~/notas/perfil.yaml"   # opcional: si su perfil no está en su carpeta
subir = true                     # opcional: si telar sube solo lo que commitea ahí (abajo)
```

Una `ruta` relativa se lee desde `raiz`, no desde el directorio donde se corre la orden, y así, absoluta, la
dan `telar config --json` y `TELAR_REPOS` (lo que reciben los módulos). Los hilos trabajan en carpetas de uno u otro repositorio, y cada uno trae su perfil (`.telar/perfil.yaml` en su
carpeta): qué es ahí una unidad de trabajo. telar los junta en uno (`docs/perfil.md`, «Varios repositorios»).
Si dos perfiles reconocen la misma carpeta, gana el del repo más profundo: el de un repo del equipo dentro del
de vida describe lo suyo. Un repo sin perfil no aporta nada, y uno fuera de `raiz` todavía no se suma. Sin
`[repos]`, solo cuenta `raiz`, como siempre. `telar doctor` avisa de las dos cosas: el repo que queda fuera de
`raiz`, y las carpetas que reconocen los perfiles de dos repos, con el que gana (el perfil de `raiz` cuenta
solo si `raiz` misma está en `[repos]`: que nombre las carpetas de un repo de adentro es lo previsto).

`subir` dice qué pasa con el commit de un campo cambiado desde la página (telar.campos: el estado de una iniciativa, el
responsable de un proyecto): telar lo hace al cerrarse la ventana de deshacer, con ese archivo y nada más, y lo sube
solo en el repositorio de `raiz` (como lo de ⚙ temas). En los demás, de fábrica, queda commiteado en la máquina y lo sube
la sincronización de siempre: en un repositorio de equipo, con un árbol que comparten varios, telar no sube por su
cuenta, salvo que esté en `[al_dia] traer`: ahí lo sube la vuelta siguiente ([«Juntar solo»](#al_dia--si-los-repositorios-están-al-día-con-los-de-arriba)). `subir = true` lo
sube también ahí; `subir = false` no lo sube ni en el de `raiz`, ni en la vuelta.

### `.telar/preguntas.yaml` — dónde viven las decisiones, y sus criterios

Las decisiones que los agentes le plantean a la persona (`telar decisiones`) son archivos de un repositorio. Cada uno dice
dónde, en su `.telar/preguntas.yaml` (el nombre, el del módulo que esto absorbió):

```yaml
version: 1
carpetas: [agentes/*/preguntas, preguntas]   # rutas o globs; con un glob, cada agente tiene las suyas en su carpeta
responde: ana                                # quién las contesta, o varias con comas
criterios: docs/criterios-de-decision.md     # solo en la raíz: el documento de criterios
```

Se leen la raíz y los `[repos]`. Las de un repositorio que no declara nada van a la raíz, en `.telar/preguntas/<repo>/`: uno
compartido con otras personas no recibe archivos que nadie pidió.

`criterios` es el documento donde queda lo que la persona dice de cómo le preguntan («no debiste preguntarme», «faltó
contexto: …») y de lo que se hizo sin preguntarle. telar lo crea si falta, agrega cada cosa arriba en su sección
«Registro» (con la fecha, de qué trata, el agente y lo que dijo), no toca el resto, y lo pone en el contexto de cada agente
que empieza una sesión en esta raíz; si es muy largo, el comienzo y lo último del registro. Sin declararlo, el feedback queda solo en
cada decisión, y telar lo dice. Si se escribe desde varias máquinas, conviene `<ruta> merge=union` en `.gitattributes`.

El periódico de fábrica `decisiones` (cada hora) vence las que nadie contestó. Con el módulo `preguntas` todavía instalado no corre;
`telar doctor` dice que se puede quitar (`telar modulos quitar preguntas`): los archivos y las direcciones siguen iguales.

## `[remotos]` — máquinas donde pueden vivir hilos

```toml
[remotos.casa]
destino = "usuario@servidor"   # lo que va después de mosh/ssh; puede ser un alias de ~/.ssh/config
transporte = "mosh"            # mosh (por defecto) · ssh
raiz = "~/repo"                # la carpeta del repositorio EN esa máquina
directorio = ""                # opcional: la carpeta común donde cada persona publica sus hilos
repos = ["~/repo", "~/repo/otro"]  # opcional: repositorios que viven en las dos máquinas (telar desplegar)
sesion = ""                    # opcional: la sesión del telar EN esa máquina; "" es la misma que aquí
```

Un hilo remoto es uno cuyo agente vive en otra máquina, siempre encendida, y sigue
trabajando con el laptop cerrado; la ventana local solo lo mira.

Allá el hilo es **una ventana de la sesión del telar**, como cualquier hilo de esa máquina,
marcada con un id propio (`@telar_id`). Aquí, una ventana que corre

```
mosh usuario@servidor -- bash -lc '<mirar la ventana @338 con marca 1a2b3c4d>'
```

y lo que corre allá es una **sesión propia** (`ver-338-<esta máquina>`) con esa ventana
enlazada y ninguna otra, así que el laptop y el celular pueden
mirar hilos distintos sin moverse uno al otro. Si la ventana muere, la sesión suelta a quien
mira (la ventana local se cierra en vez de mostrar otro hilo); si nadie la mira, desaparece.
La dirección del hilo (`@338/1a2b3c4d`) se guarda en el estado (`remotos.json`): renombrar el
hilo no la pierde, y una marca que no coincide (tmux reusa los `@N` al reiniciarse) no se mira.
La carpeta del hilo se traduce: su vínculo relativo a la raíz local es la misma relativa bajo
`raiz` de allá.

Con bus, el nodo de cada máquina publica la dirección de sus hilos y el de aquí trae las
ventanas que faltan, sigue a un hilo que cambió de dirección o de nombre allá (el nombre lo pone
la máquina donde vive) y cierra la ventana de uno que terminó. Los hilos de antes, con sesión
tmux propia allá (`telar-1a2b3c4d`), se siguen mirando mientras existan.

- Crear: `telar ir <nombre> --crear --remoto casa`, o en la página «+ nuevo», que pregunta
  dónde si hay algún remoto declarado. La ventana queda con la opción tmux `@telar_remoto`.
  Allá el agente arranca donde diga `[agente] carpeta`: «hilo» es la carpeta del hilo
  traducida a la raíz de allá, «raiz» la raíz de allá, y una ruta del hogar de aquí
  (`~/notas`) es la misma bajo el hogar de allá.
- Llevar: `telar hilo llevar [remoto]`, o «Llevar a otra máquina…» en el menú del hilo,
  pasa un hilo local a la otra máquina con su conversación: cierra el agente de aquí, copia
  la conversación allá (a la carpeta de proyecto donde Claude Code la busca) y abre el hilo
  como remoto retomándola. **La conversación viaja, los archivos no**: revisa la raíz, la
  carpeta del agente, la del hilo y cada uno de `repos` (un repo anidado, como uno de la
  empresa dentro del repo personal, no se ve desde el de afuera). Si alguno tiene algo sin
  commitear o sin subir, lo dice y pide confirmar (`--si` para no preguntar). Aquí queda la copia de cómo estaba la conversación al irse.
- Cerrar (✕) y archivar con `--cerrar` terminan también el hilo de allá; retomar un
  archivado lo recrea retomando su conversación.
- `telar doctor` revisa cada remoto: que responda por ssh, que tenga tmux (y mosh-server
  si el transporte es mosh), y avisa si su tmux muestra barra.

Para que no se vean dos barras ni se coma el prefijo, el tmux de la otra máquina va con
`set -g status off` y `set -g prefix None` en su `~/.tmux.conf`. La atención y la ficha del
agente remoto (lo que escriben sus ganchos) todavía no llegan al laptop.

### `telar desplegar`: el repositorio en cada máquina

`telar desplegar` (docs/desarrollar.md, «Llevarlo a las máquinas») lleva la rama principal de un repositorio a esta
máquina y a cada una de `[remotos]`, y reinicia en cada una lo que el repositorio declara en `.telar/despliegue.yaml`
(docs/perfil.md, «El despliegue»). De cada máquina usa solo lo que ya está declarado o lo que se ve allá; no hay
claves nuevas:

- **Cuál es**: esta, con su nombre en el bus (`[bus] maquina`, o el de la red), y cada `[remotos.<nombre>]`, por ssh a
  su `destino` (sin preguntar claves: `BatchMode`). `--maquina <nombre>` despliega solo en esa.
- **Dónde vive allá el repositorio**: en orden, la misma carpeta relativa a la raíz (la de aquí relativa a `raiz`,
  bajo el `raiz` del remoto), la misma relativa al hogar, cada una de su `repos`, y lo que dice el telar de allá
  (`telar config --json`: su raíz, sus `[repos]` y las carpetas de sus módulos). Vale la primera que sea la raíz de un
  repositorio git que comparte sus primeros commits con el de aquí: un módulo que aquí está dentro de la raíz y allá
  en `~/src` se encuentra igual, y una carpeta con otro repositorio no se confunde con este. Una máquina donde no está
  se salta («no vive allá», con dónde buscó).
- **Con qué se cuidan sus servicios**: launchd en macOS (`launchctl kickstart -k gui/<uid>/<etiqueta>`), systemd de
  usuario donde haya `systemctl` (`systemctl --user restart <unidad>`). Un servicio declarado que no está instalado
  en esa máquina no se reinicia allá.
- **La página de cada una**: lo que dice su `telar serve` por su socket (`/salud`, `web`: dónde sirve la página con
  `--web`), con la llave de esa máquina (`~/.config/telar/panel.llave`), que no sale de ella.
- **Lo que corre**: `refs/telar/desplegado`, en la copia del repositorio de cada máquina.

### El correo entre agentes

Si la otra máquina entrega correo local entre agentes (ver
`servidor/README.md`), cada hilo remoto tiene su dirección:
`usuario+<nombre del hilo>@servidor`, con el nombre en minúsculas, sin acentos y con guiones
(«T42 Faro Norte» → `usuario+t42-faro-norte@servidor`). La sesión de allá lleva su nombre
en la opción tmux `@telar_hilo`, que es por donde el servidor sabe a quién entregar.

- Lo que el panel mostraba del correo (✉, la pestaña de la ficha, la Maildir de la pantalla «correo»)
  se retiró, con `telar correo` sin verbo y `correo leido`: entre los hilos de una misma persona habla el
  bus (`telar mensaje`), y la pantalla «correo» del dashboard (tecla `c`) muestra esos mensajes. Queda
  escribirle a otra persona, hasta que el bus cruce personas (docs/propuestas/telar-para-otros.md):

- `telar mensaje usuario+hilo@servidor -s "asunto" - [--responde "<id>"]`, con el cuerpo
  por la entrada estándar, le escribe a un hilo de otra persona u otra máquina: desde el
  laptop por ssh (el remitente queda verificado como el usuario de ssh), en el servidor con
  `mail`. Con `--responde` pone `In-Reply-To` y `References`, y así la respuesta queda en la
  misma conversación. Desde un hilo lo aprueba la persona: `telar --otra-persona mensaje …` (qué exige, en
  [contratos.md](contratos.md), «Un mensaje a otra persona»).

### El directorio

En el servidor nadie ve las sesiones de los otros. Con `directorio`, cada telar publica ahí
sus hilos de esa máquina (nombre, dirección, carpeta vinculada y el **título** de su
documento; no su estado, que suele traer lo que no se cuenta afuera), un archivo por
persona, al crear, renombrar, archivar o cerrar un hilo remoto. `telar directorio` los lee
todos, y descarta un archivo cuyo dueño no es el usuario de su nombre. `telar directorio
publicar` lo hace a mano. La carpeta la monta quien administra el servidor (ver
`servidor/README.md`).

### Ver los hilos de otra máquina (`telar espejo`)

Un laptop se apaga y un servidor no. Para ver desde una máquina —y desde el panel en el celular— qué
hilos tiene la otra y cuáles esperan algo, **el nodo de cada una** (`telar nodo`) publica una foto de sus
hilos en el bus cada 30 s, y las demás la guardan con la hora en que llegó. Basta con `[bus]`.

```
telar espejo ver                    # qué fotos hay y cuánto hace que llegaron
```

Solo viajan los hilos —nombre, semáforo, carpeta relativa, prioridad, tiempo y el título de su
documento—; ninguna conversación ni el estado del proyecto. Una foto con menos de 2 minutos está
**en línea**; pasado eso la máquina se da por apagada y se sigue mostrando la última, atenuada y con
su edad. Es de solo lectura (para entrar a un hilo de la otra máquina, `telar hilo llevar`). El contrato
está en `docs/contratos.md`.

## Entre máquinas, por el bus: leer un hilo, un aviso, un archivo

Lo que antes hacía «la puerta» (`telar enlace`, una llave ssh atada a un comando) lo hace el bus, y la
puerta se retiró (`[enlaces]` y `[enlace] verbos` se aceptan y no se usan):

| | |
| --- | --- |
| leer los últimos turnos de un hilo de otra máquina | `telar hilo leer <hilo> --maquina <máquina>` |
| escribirle | `telar mensaje <hilo> "…" --modo pedido` |
| encargarle algo a un agente de otra máquina | `telar mensaje <agente> "…" --modo encargo` |
| un aviso en su pantalla | `telar aviso "…" [--a <máquina>]` (sin `--a`, a las otras en línea) |
| un archivo a su carpeta de entrada (hasta 25 MB, en trozos) | `telar archivo <ruta> --a <máquina>` |
| si sus repositorios están al día, y traer lo de arriba | la franja de avisos ([`[al_dia]`](#al_dia--si-los-repositorios-están-al-día-con-los-de-arriba)) |

```toml
[bus]
entrada = "~/telar-entrada"          # dónde caen los archivos que llegan (antes, [enlace] entrada)
no_leer = ["personal", "Diario"]     # lo que otra máquina no puede leer: hilos (por nombre o carpeta) y archivos (glob)
```

`telar hilo leer [hilo] [--ultimos N]` muestra los últimos N turnos (5 si no se dice, 50 a lo más): lo que se
le pidió y lo que contestó el agente, con cada herramienta en una línea —cuál y sobre qué, sin su salida—. Todo
con tope: 4000 caracteres por mensaje y 60 000 en total. De un archivado cuya conversación ya borró su agente, lee la
copia que guardó telar («Archivar y retomar»). Un patrón de `no_leer` vale contra el nombre del hilo y
contra su carpeta (y una carpeta veta también lo de abajo); un hilo vetado responde igual que uno que no existe.
Vale también para los archivos que otra máquina pide para su visor (`archivo-leer`, `archivo-escribir` y `archivo-fragmento`), contra su
ruta desde la raíz y contra la entera: con `personal`, el visor de la página del servidor no abre `laptop:personal/…`.
En la máquina misma no rige: ahí la página lee lo que la persona puede leer en su terminal. Salvo para lo que carga
un `.html` dibujado a su lado (sus imágenes, su CSS), que corre código que nadie revisó: eso no lo sirve ni aquí.
Un archivo que llega nunca pisa a otro ni escapa de la carpeta de entrada. `telar archivo` dice dónde quedó con la
máquina delante (`laptop:~/telar-entrada/x.html`): así hay que nombrarlo, porque una ruta sola, escrita en un hilo
de otra máquina, se busca en esa otra.

**Lo que lee el visor de la página.** Cualquier archivo de su máquina, salvo lo secreto, y nada que haya que
configurar: un clic en una ruta ya es la decisión de la persona, y la página ya le da una terminal. Lo secreto no se
lee nunca, ni bajo la raíz: `~/.ssh`, `~/.gnupg`, `~/.aws`, `~/.azure`, `~/.kube`, `~/.docker`, `~/.password-store`,
`~/.config/gh`, `~/.config/gcloud`, `~/.config/op`, `~/.local/share/keyrings`, `~/Library/Keychains`,
`~/.claude/.credentials.json`, `~/.netrc`, `~/.pgpass`, `~/.git-credentials`, `~/.npmrc` y `~/.pypirc`; donde esté,
un `.env` (o `.env.algo`, salvo `.example`, `.sample`, `.template` y `.dist`), `id_rsa`, `id_ed25519` y sus
parecidos (la `.pub`, sí), `credentials.json`, `token.json` y lo que termina en `.pem`, `.p12`, `.pfx`, `.jks`,
`.keystore`, `.llave` o `.token`; y las llaves de telar (`~/.config/telar/panel.llave` y el archivo de
`[bus] token`). Un enlace simbólico cuenta como lo que apunta. Se recorre sin salirse una carpeta conocida (la raíz,
`[repos]`, la carpeta de un hilo, la de entrada y `~/telar-entrada`); lo demás, desde su carpeta y hacia arriba.
Escribir (editar un `.md` desde el visor) sigue siendo solo bajo la raíz. Si un archivo no está en la máquina
donde se pidió, el visor lo busca en la de la página y en las otras en línea, y lo abre donde esté.

**Lo que pesa.** Un `.html` se ve entero, pese lo que pese, con lo que nombra a su lado (sus imágenes, su CSS, su JS:
su carpeta y la de arriba). Un `.md` o un texto se muestra entero, y se edita y se comenta, hasta 32 MB; más grande,
sus primeros 4 MB, de solo lectura, con un aviso y para bajarlo entero. Una imagen (.png, .jpg, .gif, .webp) se
muestra, y un clic la abre a toda la pantalla. Otro binario (un PDF) se baja, y si el navegador lo muestra solo, se
abre en una pestaña. Lo de otra máquina llega por trozos del bus, hasta 200 MB; un
`.md` de allá de más de 512 KB se lee y no se guarda desde aquí (guardar va en un solo pedido del bus). Nada de esto se
configura (docs/contratos.md, «Lo que lee el visor»).

## `periodicos.toml` y `[periodicos]` — lo que corre solo, a una hora o al cambiar algo

Los procesos periódicos de una máquina (la que no se apaga, normalmente un servidor) viven en
`periodicos.toml`, **al lado de `config.toml`** de esa máquina. Cada uno es una tabla con su nombre
(minúsculas, números, `-` y `_`), cuándo corre (un horario cron, al cambiar algo, o los dos) y **o** un comando de
shell **o** un prompt:

```toml
zona = "America/Santiago"            # la hora en que se leen los horarios (por defecto, la de la máquina)

[resumen]
cuando = "30 8 * * 1-5"              # minuto hora día-del-mes mes día-de-la-semana (o @daily, @hourly…)
comando = "~/bin/resumen --corto"    # una línea de bash; su salida va al log
descripcion = "el resumen de la mañana"

[correo]
cuando = "0 9-19/2 * * *"
mensaje = "/correo"                  # abre un hilo con el agente haciendo esto, que se puede mirar
hilo = "✉ correo"                    # su nombre (se le agrega la fecha y la hora)
de = "secretaria"                    # cada hilo que abre es de ese agente: su ícono, su mundo y sus etiquetas
max_abiertos = 2                     # con tantos sin cerrar, esta vez no abre otro
efimero = false                      # que cada hilo que abre quede abierto (de fábrica se cierra solo, archivado, al terminar)
argumentos = ["--permission-mode", "acceptEdits"]   # para el agente, después del prompt
carpeta = "~/trabajo"                # dónde corre (por defecto, el hogar)
activo = false                       # pausado

[plan]
cuando = "30 20 * * 0-4"
mensaje = "/planear"
agente = "secretaria"                # se le encarga a ese agente residente: su sesión de siempre, no un hilo nuevo
despues = ["retro"]                  # usa lo que deja otro proceso: se dibuja en el calendario (cron no espera)

[tablero]
al = "cambio:tareas"                 # cuando cambia una tarea, en cualquier máquina; con `cuando`, también a esa hora
que = "completar"                    # solo si se completó
comando = "~/bin/tablero --rehacer"
```

`telar periodicos` los lista con la próxima y la última corrida; `nuevo`, `editar`, `pausar`,
`activar`, `borrar` y `zona` los cambian y reescriben el crontab al tiro; `ahora` corre uno ya;
`log` muestra su salida; `calendario [--desde AAAA-MM-DD] [--dias 7]`, lo que corrió (con cómo
salió) y lo que viene, día por día. Cada corrida terminada queda en
`<estado>/periodicos/<nombre>.historial.jsonl` (las mil últimas); de antes del historial, el calendario
lee las horas en el log.

**Al cambiar algo.** Con `al = "cambio:<colección>"` el proceso corre cuando algo de esa colección cambia: `tareas`,
`proyectos`, `notas`… (las de `<estado>/cambios/`), lo escriba telar o lo avise `telar cambio <tema>`, en esta máquina o
en otra. Tres filtros, cada uno un texto o una lista, eligen cuáles de esos cambios
([contratos.md](contratos.md), «Los cambios»):

| clave | qué mira | ejemplos |
| --- | --- | --- |
| `que` | lo que pasó: el nombre de la acción | `"completar"`, `["crear", "reabrir"]` |
| `direccion` | a qué | `"tarea:T84"`, `"proyecto:*"`, `["tarea:*", "!tarea:c-*"]` (las de archivo, sin las casillas) |
| `quien` | quién lo hizo | `"persona"`, `"hilo:Faro"`, `"!telar"` (menos lo que hace el nodo) |

Basta con que calce uno de la lista; `*` es cualquier cosa, y uno con `!` deja fuera lo que calza. Un cambio que no dice
algo (un `telar cambio tareas` a secas no dice a qué) no pasa el filtro que lo pide.

*Lo suyo no lo dispara.* Lo que escribe un proceso no lo hace correr otra vez, sin declarar nada: lo que escribe su
comando con telar, el hilo que abre, el agente al que le encarga y los hilos que cuelgan de ellos. Hay tres casos que
telar no puede reconocer: dos procesos que se disparan uno al otro, un comando que escribe por la API en vez de con
`telar`, y uno que le encarga a un agente desde adentro de un programa. A esos los contiene el freno.

*El freno.* Uno a la vez por proceso, y lo que llega mientras corre deja **una** corrida pendiente. Entre dos corridas
pasan al menos `pausa` segundos (30), y son a lo más `por_hora` en una hora (12): pasado eso espera, y el registro del
nodo lo dice una vez. Las dos claves se declaran en el proceso.

Lo corre el nodo (`telar serve --nodo` o `telar nodo`) de la máquina de los periódicos, no cron: pide el bus, y `telar
doctor` avisa si falta. Uno nuevo, editado o pausado rige al tiro, sin reiniciarlo. Lo que cambió con el nodo apagado no
lo hace correr: para eso, ponle también un `cuando`.

Las dependencias son de dos clases. Una se declara, `despues`: los procesos cuyo resultado usa este
(el plan de la noche lee la retrospectiva de la tarde). Es para verla: cron no espera a nadie. La otra
se deduce: los que van a un mismo agente comparten su casilla, y el que llega mientras el agente
trabaja espera su turno. Un comando que encarga (`telar mensaje secretaria … --modo encargo`, en la línea o en el
script que corre) cuenta como de ese agente.

En la página, ⚙ configuración › periódicos (tecla `o` en el dashboard) los muestra en un calendario de
un día o de una semana: cada proceso es una fila con su línea, agrupada por a quién le llega, y cada
corrida un círculo en su hora (lleno y tenue, corrió; un aro, viene; rojo, falló; en el color de
cuidado, le tocaba y no corrió, o llega a la casilla de su agente menos de 15 minutos después de otra).
Elegir uno dibuja sus dependencias y dice lo que es; el formulario crea uno con una skill y lo que va
después (una de las dos, o las dos), a quién se le encarga (un agente o un hilo nuevo, y de qué hilo
cuelga ese hilo nuevo), cuándo y qué otros usa. En el crontab, telar maneja **solo un bloque entre marcas** (`# >>> telar
periodicos` … `# <<< telar periodicos`), al final, y no toca lo de afuera. Cada línea llama a
`telar periodicos correr <nombre>`, que anota la corrida en `<estado>/periodicos/`. Un `mensaje`
abre una ventana de la sesión del telar, como cualquier hilo, así que otra máquina la trae a su lista. Cada cambio guarda la versión anterior en `periodicos.toml.anterior`.

De quién es cada hilo que abre se dice con una de dos claves. `de = "secretaria"` (la carpeta de un agente residente, o su
nombre): lleva su ícono, es de su mundo y toma sus etiquetas, pero no cuelga de él, porque un agente no tiene subhilos; en
la barra va en HILOS. `padre = "Faro"` (el hilo de un proyecto): cuelga de ese en la barra, toma sus etiquetas y le avisa al
terminar cada turno. Un `padre` que nombra a un agente residente vale como `de`, y `telar doctor` dice qué línea cambiar.

Un hilo de una tarea de una vez (el correo de las nueve, el de las tres) no tiene por qué quedarse en la barra cuando
terminó: el que abre un proceso con `mensaje` y sin `agente` se cierra solo y queda archivado («Hilos efímeros», en
`[hilos]`), y los que se cerraron no cuentan para `max_abiertos`. Es así de fábrica; con `efimero = false` cada uno queda
abierto hasta que alguien lo cierre. `efimero = true` dice lo mismo que no decir nada. `telar periodicos nuevo|editar …
--efimero si|no` lo cambia. Un proceso con `agente` no abre un hilo por corrida: su encargo llega al hilo de siempre de ese
agente, así que no hay nada que cerrar. Los hilos que un proceso abrió antes de que esto fuera lo de fábrica quedan como estaban.

#### El barrido: un periódico por agente

Para que cada agente revise todas sus tareas al menos una vez al día (`telar barrido`), se le pone un periódico que manda
`/barrido` y su nombre, en la máquina donde viven las tareas (`[tipos.tarea]`):

```toml
[barrido-norte]
cuando = "10 8,10,12,14,16,18,20 * * *"   # sus turnos de cada día: entre ellos se reparte lo que falta
mensaje = "/barrido Norte"           # el agente, por su nombre o su carpeta: así sabe telar de quién son estos turnos
de = "norte"                         # un hilo nuevo del agente, que se cierra solo; no su sesión de siempre
hilo = "Barrido Norte"
max_abiertos = 1                     # si el turno anterior sigue, este no abre otro
carpeta = "~/trabajo/agentes/norte"  # la del agente: ahí lee sus instrucciones (sin esto, corre en el hogar)
argumentos = ["--permission-mode", "acceptEdits", "--allowedTools", "Bash", "Read", "Edit", "Write", "Skill", "Agent"]
```

Nadie mira esos hilos: lo que no esté permitido en `argumentos` (o en la configuración del agente) se queda esperando un permiso, y con
`max_abiertos = 1` los turnos que siguen no abren otro. `Agent` es para los subagentes.

O con una orden: `telar periodicos nuevo barrido-norte --cuando "10 8,10,12,14,16,18,20 * * *" --mensaje "/barrido Norte" --de norte
--hilo "Barrido Norte" --max 1 --carpeta ~/trabajo/agentes/norte --arg=--permission-mode --arg=acceptEdits …` (un `--arg=` por cada
palabra de `argumentos`). Con dos agentes, sus minutos conviene que no coincidan.

La skill `/barrido`, que deja `telar agente instalar`, dice cómo se hace una tanda: pedirla (`telar barrido tanda --dueno Norte`),
revisar cada tarea con subagentes y cerrarla. Cuántas toma sale de lo que falta hoy entre los turnos que quedan hoy (de 5 a 40):
cambiar `cuando` cambia el cupo, sin otra clave. Lo que una tanda tomó queda reservado 90 minutos. Si un turno no corrió, los que siguen
toman más. Si no hay ningún periódico, una tanda pedida a mano toma lo que cabe en una.

En la página, «tareas › barrido» muestra por agente cuántas revisó hoy, en qué terminaron y cuántas le faltan, con los turnos que le
quedan; abajo, las que faltan, desde la que hace más que no se revisa. Un clic en una abre su ficha. `telar barrido` dice lo mismo en la
terminal. Lo que cuenta como revisada está en [contratos.md](contratos.md#revisar-una-tarea).

En **la otra máquina** (el laptop), `[periodicos] en` dice dónde viven, y la orden y la sección
«periódicos» de ⚙ configuración (tecla `o` en el dashboard) los ven y los cambian allá, por ssh:

```toml
[periodicos]
en = "servidor"                      # el nombre de un [remotos.<nombre>]
```

## `[avisos]` — lo que un programa dice en un archivo, en la franja de avisos

Un programa que mira algo solo (un agente, un chequeo periódico) deja en un JSON cómo está, y la franja de avisos de la
página (arriba de la barra de hilos) dice su línea mientras no esté bien. Cada fuente, una tabla con el archivo y, si
vive en otra máquina del bus, cuál (`telar.avisos`):

```toml
[avisos.equipo]
archivo = "~/.local/state/chequeo/aviso.json"   # en la máquina donde vive (con ~, el de quien corre telar allá)
en = "laptop"                                   # opcional: la máquina del bus; sin ella, esta
```

El archivo:

```json
{"nivel": "aviso", "linea": "el disco está al 92%", "fecha": "2026-11-18T15:30:00",
 "informe": "/ruta/al/informe.md", "sugerencias": 3, "problemas": ["disco", "swap"]}
```

`nivel` es `ok`, `aviso` o `mal`: `aviso` sale en el color de cuidado y `mal` en rojo (el nivel «problema» de la franja,
que a diferencia de «sin conexión» no calla a los demás), con su `linea` y cuándo se midió (`fecha`; sin ella, cuándo se
escribió el archivo). Un clic abre `informe` (un `.md`) en el visor de documentos, en la máquina donde vive, aunque esté
fuera de la raíz; `sugerencias`, si viene, se cuenta en la lista. Un archivo que dice `ok`, que no está, que no se
entiende o que es de hace más de una hora (el programa dejó de correr) no dice nada. La página los pide cada minuto
(`GET /avisos`); los de otra máquina, a su nodo por el bus (`avisos-archivo`), que solo entrega los archivos que su
propia configuración declara como suyos: en esa máquina, la misma tabla sin `en`.

Hay dos que telar escribe sin que se declaren: `seguidos` (lo que se cedió al volver, solo de su máquina) y `tmux` (su
servidor sigue vivo y telar no lo ve: «tmux · no veo laptop desde las 08:42», docs/arquitectura.md). El de `tmux` se ve
en la página de todas las máquinas: cada una se lo pide al nodo de las otras que están en línea, sin declararlo.

**Darlo por visto.** Abrir el informe desde la franja, o el ✓ de su línea en la lista, lo da por visto: deja de salir
mientras sea el mismo aviso. Con `problemas` (una lista de ids estables de lo que está mal: los elige el programa, y
tienen que ser los mismos de una vez a la otra), es el mismo mientras los de ahora sean los vistos o menos y el nivel no
suba; sin `problemas`, mientras el nivel no suba (otra `linea` con el mismo nivel es el mismo aviso). Sale de nuevo si
aparece un problema que no estaba, si pasa de `aviso` a `mal`, o si el archivo dijo `ok` entre medio (eso olvida lo
visto; lo nota quien lee el archivo y el nodo de esa máquina, cada 30 s). Lo visto se guarda en la máquina donde vive el
archivo (`<estado>/avisos-vistos.json`; el de otra máquina se marca allá por el bus, `avisos-visto`), así que vale igual
en el laptop y en el teléfono. Se guarda lo que la página mostró: si el archivo agregó un problema entre medio, ese
sigue saliendo.

## `[capturas]` — las imágenes que los agentes te muestran

Con `telar mostrar`, un agente te muestra capturas en la página, con una dirección que las abre en cualquiera de tus
máquinas (docs/contratos.md, «Las capturas»). Funciona sin configurar nada; se puede cambiar adónde viajan y cuánto duran:

```toml
[capturas]
en = "servidor"      # la máquina adonde viajan al crearse, para verlas aunque esta se duerma; sin decirla, la de [periodicos] en
dias = 30            # a los cuántos días se borran solas; 0, nunca por días
tope_mb = 500        # lo que pueden pesar entre todas: de ahí en más se borran las más viejas; 0, sin tope
```

Cada máquina borra las suyas con sus propios límites, sin preguntar. Sin `[bus]`, o si esa máquina no contesta, quedan donde
se hicieron, y la orden lo dice.

## `[al_dia]` — si los repositorios están al día con los de arriba

La página muestra lo que hay en el disco de su máquina. Si un repositorio va atrás de su origen (otra máquina subió fichas
nuevas), se mira una copia vieja y parece que los cambios no se hicieron; si tiene commits que no subieron, las otras
máquinas no los ven. La franja de avisos lo dice, un aviso por repositorio: «equipo: 24 atrás · 3 sin subir» (y «equipo
en servidor: …» si es de otra máquina del bus). Al día, nada (`telar.repos_al_dia`).

**Viene apagado**: sin esta tabla telar no trae nada de la red ni avisa. Se enciende declarándola, en cada máquina que
lo quiera:

```toml
[al_dia]
cada = "5m"          # cada cuánto se trae lo de arriba (git fetch); sin decirlo, 5 min; "0" o "no" lo vuelve a apagar
tope = 20            # lo más que espera un fetch, en segundos (de fábrica, 20)
sincronizar = "n"    # la clave del atajo que ofrece el aviso de un repositorio que divergió
traer = ["raiz"]     # los que se traen solos, sin botón; de fábrica, ninguno (abajo, «Traer solo»)
```

Basta `[al_dia]` sola: cada 5 minutos, tope de 20 s, y el atajo de `[atajos]` cuyo mensaje es `/sincronizar` (si no hay,
el aviso lo dice sin botón; `sincronizar = ""`, ninguno). Para apagarlo, quitar la tabla o `cada = "0"`. La página de
una máquina con la tabla muestra también lo de las otras que la tengan.

**Qué se mira.** La raíz y los `[repos]`, cada repositorio una vez, con su rama de arriba (`@{u}`; sin ella, nada). De
cada uno: cuántos commits tiene arriba que aquí no (`atrás`) y cuántos aquí que arriba no (`sin subir`), con los títulos
de unos cuantos y de cuándo es lo último de arriba. Eso es leer las refs de aquí, cada vez que la página lo pide.

**Si faltan tareas.** De un repositorio con tareas (los `ambitos` de `[tareas]`) de esta máquina, la franja dice «504 atrás», y eso no
dice que la lista de tareas mienta. Por eso la lista y Táctica lo dicen arriba, «equipo está 504 commits atrás: pueden faltar
tareas», con «traer» o, si divergió, el atajo que sincroniza. Sale con más de 20 commits atrás, si lo último de arriba tiene más de un
día, o si telar no lo pudo traer solo; entonces, con la causa.

**Cada cuánto.** `telar serve` trae lo de arriba de cada repositorio cada `cada`: un `git fetch` de la rama de arriba, que
solo cambia las refs remotas (nunca el árbol de trabajo ni la rama), sin preguntar credenciales y con `tope`: al pasarlo
se mata con su grupo de procesos (el ssh incluido). Si un `telar commit` está subiendo en ese repositorio, esa
vuelta no lo trae (dos fetch a la vez chocan): queda para la siguiente. Uno sin red o colgado queda como falla del repositorio, que el aviso
dice si ya había uno; solo, no avisa. La página, al abrirse y al volver a mirarla, pide además que traiga lo de los que no
se revisaron en el último minuto: no lo espera, y cuando llega (`<estado>/repos/al-dia.json` cambia) la franja se relee.
Cada minuto, mientras se ve, vuelve a contar sin pedir nada. Solo habla con el remoto de cada repositorio.

**Traer**, el botón del aviso (`POST /repos/traer`):

| | |
| --- | --- |
| solo atrás | `git merge --ff-only` de arriba: la rama avanza y lo sin commitear queda. Si algo se pisaría (un archivo sin commitear que cambia arriba, o uno sin rastrear, aunque git lo ignore, con el nombre de uno que llega), git se niega: no se trae nada y el aviso dice cuáles |
| atrás y con commits sin subir (divergió) | no se trae: el botón no junta. El aviso ofrece el atajo que sincroniza (el mismo de ⌘K) |
| solo sin subir | no hay qué traer; el aviso ofrece el mismo atajo |

Traer nunca rebasa (tampoco solo: lo que junta, lo junta con un merge), aparta (stash, ni con `merge.autostash` puesto en git), agrega todo ni resetea. Toma el candado del repositorio que usan `telar commit` y
la subida de los campos, sin esperar: si otro lo tiene, lo dice. Después, lo guardado de los proveedores se olvida y el
dashboard se relee (la lista de proyectos, si se ve). Lo de otra máquina se pide y se trae allá, por el bus
(`repos-al-dia`, `repos-traer`), con poca espera: la que no contesta no se dice.

**Traer solo**, `traer`: después de cada fetch que salió bien, telar hace lo del botón en los repositorios que diga, sin
que nadie lo pida ni haya una página abierta. Viene apagado, y vale para la máquina que lo declara. El botón sigue igual.

| `traer` | |
| --- | --- |
| sin decirlo, `"no"` o `[]` | ninguno |
| `"raiz"` | el repositorio de la raíz |
| `"equipo"` | uno de `[repos]`, por su nombre |
| `["raiz", "equipo"]` | esos |
| `"todos"` | la raíz y todos los `[repos]` |

Un nombre que no está en `[repos]` no se trae, y `telar doctor` lo dice. Qué hace en cada caso:

| | |
| --- | --- |
| solo atrás | `git merge --ff-only`, y la página se relee (si hay algo a medio escribir en ella, cuando ya no) |
| algo se pisaría | no se trae nada, y el aviso dice qué; lo de telar sin subir sube igual (abajo) |
| divergió, y lo que tiene sin subir son solo commits automáticos de telar | los junta con lo de arriba y los sube (abajo, «Juntar solo») |
| solo sin subir, y son solo commits automáticos de telar | los sube (abajo, «Juntar solo») |
| solo sin subir, con algún commit de otro | nada: subirlos es de quien los hizo, y lo dice `telar doctor` |
| divergió con algún commit de otro sin subir | nada, y el aviso dice cuáles |
| falló el fetch | nada: el aviso lo dice como siempre |
| a medias de un merge, un rebase, un cherry-pick, un revert o un bisect | nada, y el aviso lo dice |
| la rama sin una de arriba | nada |
| otro tiene el candado (un `telar commit`) | nada: queda para la vuelta siguiente, sin aviso |

**Juntar solo.** Marcar una tarea o cambiar un campo desde la página hace un commit en la máquina, y donde telar no lo sube, con el
primero la copia diverge: «solo atrás» no vuelve a pasar, y sus listas muestran tareas viejas. Por eso, en los repositorios de
`traer`, después del fetch, telar junta y sube, si se cumple todo esto:

- lo que hay sin subir son **solo commits automáticos de telar** («tareas: …», «campos: …»). Los reconoce por su hash en el registro de
  commits (`<estado>/commits.log`, `automatico: true`) y no por el mensaje: uno rehecho a mano (un rebase, un amend) ya no es de telar;
- **nada choca**: el merge se calcula entero antes de tocar algo (`git merge-tree`);
- el repositorio no dice `subir = false` en `[repos]`, no está a medias de nada, y nadie tiene su candado.

Es un merge, nunca un rebase, y la rama avanza hasta él de una vez, así que el repositorio no queda a medias. Después sube, sin
forzar y con el `pre-push` del repositorio. Si la subida no pasa, el merge queda en la máquina y se reintenta en la vuelta
siguiente. Si algo no se cumple, no toca nada, y lo dicen la franja, el aviso de la lista de tareas y `telar doctor`, con la
causa. **Encender `traer` en un repositorio de equipo autoriza a telar a subir ahí sus propios commits**; con `subir = false`, no.

Si lo que llega pisaría algo sin commitear o ignorado, lo sube igual, **aparte**: el mismo merge va arriba sin tocar el árbol, el
índice ni la rama de aquí (docs/contratos.md, «Subir no depende de lo sucio de otros»). La copia queda atrás, y el aviso dice qué
archivos la detienen, hasta que se commiteen o se suelten.

Uno que solo tiene commits sin subir, sin nada nuevo arriba, también se sube en la vuelta, con las mismas condiciones y sin merge.
Así, lo que se marca en la página de un repositorio de equipo quieto llega a las otras máquinas a lo más en `cada`.

Lo último que trajo y por qué no pudo están en `telar doctor` («traer
solo») y en el aviso del repositorio, si tiene uno; que haya traído algo no abre un aviso. El registro,
`<estado>/repos/traer.log`, tiene una línea JSON por cada vez que trajo y por cada motivo nuevo por el que no pudo (si en
la vuelta siguiente nada cambió, no se repite), las últimas 200. Un fetch que falla no va al registro: lo dice `telar
doctor`.

**Al aviso de otra máquina.** Con `traer` encendido, no se espera la vuelta de `cada` cuando otra máquina del bus avisa que
escribió un documento: una decisión, una tarea, el documento de un proyecto, una idea, una fecha, un archivo, un
comentario o un agente (los avisos de «Los cambios», docs/contratos.md). Los repositorios de `traer` se traen como en la
vuelta, a los 3, 15 y 60 s del aviso, porque la subida puede llegar después que el aviso, y se para apenas la rama de
aquí avanza o queda dicho por qué no pudo; que otro programa (un editor) haya hecho fetch entre medio no la detiene. Vale
también para lo que se hace desde aquí y escribe la otra máquina: completar en esta página una tarea que vive allá.
Diez avisos seguidos son un solo fetch, y nunca hay dos a la vez en un mismo repositorio. El aviso de que la otra
máquina trajo lo de arriba no cuenta: eso ya estaba arriba. Lo que trae, lo que no puede y por qué quedan dichos igual
que en la vuelta. Así, lo que un agente escribe en el servidor se ve en la página del laptop en segundos, y al revés si
el servidor también trae solo. No tiene ajuste: rige donde `traer` está encendido.

## `[terminal]` — cómo se ve la terminal de un hilo en la página

```toml
[terminal]
columnas = 130          # hasta cuántas columnas de ancho (40 a 400), o 0: todo lo que quepa
posicion = "centro"     # izquierda, centro o derecha, si sobra espacio
fondo = "ninguno"       # ninguno (el fondo del tema), un color "#11111b", "imagen:~/fondos/a.jpg" o "imagen:https://…",
                        # o el nombre de un módulo que trae [fondo] (docs/modulos.md)
```

Lo mismo, en la página: ⚙ → terminal, que lo escribe aquí y lo aplica al tiro a las terminales abiertas. La ventana
del hilo toma el ancho de la terminal (la vista se lo da a tmux). Es de la máquina que sirve la página.

`columnas` es el ancho de fábrica: en la página, el borde de la terminal (el derecho; el izquierdo si va a la derecha)
se arrastra, y lo arrastrado lo pisa en ese navegador y en esa pantalla (de 80 columnas, o lo que quepa, a todo el
centro; un doble clic en el borde vuelve a `columnas`). Cambiar el ancho en ⚙ → terminal olvida lo arrastrado.

Los colores de la terminal son los del tema. En uno claro (latte, papel y los propios que parten de ellos), además, la
terminal traduce lo que los programas dibujan para fondo oscuro, sin configuración: los grises de la paleta de 256
(232–255) quedan entre el fondo y el texto del tema, a la altura que tenían entre el negro y el blanco, y el negro y el
blanco del cubo (16 y 231) pasan a ser el fondo y el texto. Así el mensaje de la persona en Claude Code (blanco sobre el
gris 237) es una barra clara con el texto oscuro, y no una barra negra. Y cada letra se lee a 4,5:1 o más contra su
fondo (`minimumContrastRatio` de xterm.js): un amarillo o un rosa pensados para fondo oscuro se oscurecen lo justo. En
un tema oscuro no cambia nada. Un programa que ya dibuja para fondo claro (Claude Code con su tema `light`) se ve al
revés, como en una terminal oscura. Al cambiar de tema, las terminales abiertas cambian sin cerrarse.

## `[modos]` — modos de la página: todo, foco y los tuyos

Un modo es una actitud ([propuestas/orden-por-modos.md](propuestas/orden-por-modos.md)): un nombre con valores para la
disposición de la página, la terminal y los avisos, y qué filas de DASHBOARD se ven; cambiar de modo los aplica todos
de una vez. Vienen dos de fábrica: «todo» (ver y buscar todo, sin filtros ni topes; el de partida sin configuración) y
«foco» (solo la terminal, al centro, sin nada alrededor). Una tabla con el nombre de uno de ellos lo cambia, y una con
otro nombre suma uno, armado sobre otro modo (`base`: uno de fábrica o uno tuyo) o, sin decirlo, sobre la base de todos.
Lo que un modo no dice, lo toma de su base y, al final, de la base de todos: los valores comunes (la barra abierta, la
cabecera visible, el tema telar…), que no son un modo (no se eligen ni salen en la banda); su terminal es la de
`[terminal]`. Qué agentes se ven (`agentes`) no se hereda: cada modo dice los suyos. Un modo no puede armarse, de base
en base, sobre sí mismo; una `base` que no es un modo no rompe nada: se arma sobre la base de todos, y `telar doctor` lo
dice.

El orden de los modos es el del archivo: primero los de fábrica que no tienen tabla, y después las tablas de `[modos]`,
en el orden en que están (guardar uno desde ⚙ modos lo reescribe en su lugar). Es el orden de ⚙ modos y de ⌥⇧M (el
siguiente), el de las teclas (⌥⇧1 el primero, hasta ⌥⇧9) y el de partida: el primero es al que vuelve la página cuando
se abre en todo (si el mundo puesto lo tiene), y al que pasa si el que tenía puesto ya no está. Sin configuración, todo
es el de partida y ⌥⇧1, y foco ⌥⇧2.

**Táctica y estrategia**, que hasta el 26-nov-2026 venían de fábrica, son hoy un ejemplo de modos tuyos: táctica para
decidir y hacer, estrategia para mirar con calma (abre en proyectos, con el tablero y las decisiones del registro
—módulos tablero y registro— al lado). Para tenerlos como venían, con sus teclas de antes (⌥⇧1 táctica, ⌥⇧2 estrategia, ⌥⇧3 foco, ⌥⇧4 todo)
y táctica de partida, van primero en el archivo, antes que foco y todo:

```toml
[modos.tactica]
nombre = "táctica"
icono = "correr"
filas = "tactica, decisiones, calendario"   # lo de ahora, lo que hay que decidir y el calendario

[modos.estrategia]
nombre = "estrategia"
icono = "capas"
base = "tactica"                # lo que no dice, de táctica
filas = "proyectos, bloque:tablero, bloque:registro"
avisos = "urgentes"

[modos.foco]                    # tablas de fábrica sin nada propio: solo para que vayan después, en la lista
[modos.todo]
```

Una configuración de antes que tenía `[modos.tactica]` con solo algunos ajustes (`filas`, por ejemplo) sigue leyéndose:
es un modo tuyo, «tactica», sobre la base de todos, con lo que dice; lo que no dice ya no sale de una táctica de fábrica.
«estandar», el nombre de antes de táctica, es lo mismo: un modo tuyo más. Un mundo cuyos `modos` nombran uno que no hay
(táctica o estrategia sin su tabla) no lo cuenta, y `telar doctor` lo dice.

Qué pestañas de DASHBOARD ve cada modo (`filas`) se elige en ⚙ modos › pestañas, una fila por modo: un clic prende o
apaga una y lo escribe al tiro en `[modos.<n>] filas` (si es el modo puesto, la barra cambia sin recargar); «todas» es
`*`, y si lo elegido queda igual a lo de fábrica o de su base, la línea se quita. Se combina con `[dashboard]` (⚙ pestañas)
así: una pestaña oculta ahí no se ve en ningún modo, aunque el modo la nombre; de las demás, cada modo ve las que nombra,
en el orden en que las nombra (la primera es la vista a la que lleva ponerlo), y un modo con `*` las ve todas en el
orden de `[dashboard] orden`. La que se agrega desde la fila entra tras la que la precede en ese orden. La API niega una
clave que no es una pestaña de hoy (salvo una que el modo ya nombraba: la de un módulo desinstalado se conserva).
⚙ mundos dice, bajo los modos de cada mundo, qué pestañas quedan en él: la unión de las de sus modos.

```toml
[modos.tactica]
filas = "tactica, decisiones, calendario"   # las pestañas de DASHBOARD, por su clave (bloque:correo, pestana:leer…); * todas

[modos.revision]
base = "estrategia"        # otro modo: de fábrica o uno tuyo (aquí, el de arriba)
nombre = "revisión"
barra = "plegada"

[modos.oficina]
mundo = "trabajo"          # al ponerse, pone este mundo de [mundos] (a mano, hasta el próximo cambio del horario)
```

Los ajustes, con lo que vale cada uno:

```toml
[modos.lectura]
nombre = "lectura"
barra = "plegada"          # abierta, plegada u oculta
lado = "abierto"           # la ficha de un agente: abierto, plegado u oculto
cabecera = "visible"       # visible u oculta (oculta: su ícono arriba a la derecha vuelve al modo de antes)
acciones = "visible"       # la barra del hilo: visible u oculta
escribir = "visible"       # la caja bajo la terminal: visible u oculta
pantalla_completa = "no"   # no o si
columnas = 100             # como en [terminal]
posicion = "izquierda"
fondo = "ninguno"
avisos = "urgentes"        # los de abajo a la derecha: todos, urgentes (no los informativos) o ninguno
aviso_version = "oculto"   # la versión y la página nuevas, en la franja de avisos: visible u oculto
tema = "telar"             # los colores: telar (catppuccin mocha), latte (claro), riso, papel, o brasa, rescoldo y ámbar
                           # (los de la noche), o uno propio de [temas]; /componentes los muestra. El de un mundo le
                           # gana ([mundos.<n>] tema), y los colores de un tema se cambian en [temas.<tema>]
densidad = "auto"          # el alto de las filas: compacta, comoda, amplia (para el dedo) o auto (amplia en pantalla táctil).
                           # En el teléfono (o una ventana de menos de 700px) no cuenta: ahí toda fila y toda barra mide
                           # el blanco táctil (tres líneas, nunca menos de 48px), con cualquier densidad
icono = "bandeja"          # el suyo en la banda y en la ventana de modos (un ícono de la página por su nombre); sin decirlo, el de su base
hilos = "bandeja"          # la lista de hilos: bandeja (lo que te espera, lo que trabaja y lo de hace poco; los quietos, tras un contador)
                           # o todos (entera)

etiquetas = ""             # solo los hilos con alguna de estas etiquetas, separadas por coma; "" todos
sin_etiqueta = "se-ven"    # con etiquetas puestas, los hilos sin ninguna: se-ven o no-se-ven
agentes = "vigia, cartero" # los agentes residentes de AGENTES, por su carpeta; "" todos, "-" ninguno (no se hereda)
proyectos = ""             # forma de antes de los tipos ([dashboard.listas]): qué arquetipos son proyectos; "" todos
negocios = ""              # forma de antes: cuáles son negocios; "" ninguno
iniciativas = ""           # forma de antes: cuáles son iniciativas; "" no hay
agrupar_iniciativas = ""   # de fábrica, con qué campo se agrupan, {frontmatter:<clave>} (o varios, en orden); lo elegido con «agrupar» manda
area = ""                  # sin uso desde que se sacó la pantalla estrategia (19-nov-2026): se lee, no hace nada
```

Un modo puede filtrar los hilos de la barra por sus etiquetas (`telar hilo etiquetas "trabajo, cliente"`; en la
página, ⋯ → etiquetas…). Es lo de antes de `[mundos]`, y sigue andando; lo de ahora es declarar el mundo (con sus
`etiquetas`, si los hilos están etiquetados a mano) y dejar que el mundo filtre la página entera. Si una etiqueta del modo
es el nombre de un mundo declarado, ponerlo pone ese mundo.

```toml
[modos.trabajo]
etiquetas = "trabajo"
sin_etiqueta = "no-se-ven"

[modos.personal]
etiquetas = "personal"
```

Filtra HILOS, las secciones propias y ARCHIVO; el dashboard y las apps se ven siempre, y el hilo que se está mirando
no se esconde. Con un filtro puesto, el ícono del modo en la cabecera va en violeta.

Los agentes residentes (AGENTES, en la barra) no siguen las etiquetas: cada modo dice cuáles se ven con `agentes`, las
carpetas de los que salen, separadas por coma. Sin decirlo, o vacío, salen todos, como antes de que existiera; `"-"`,
ninguno. No se hereda: lo de táctica no pasa a estrategia, ni lo de una base a un modo propio, así que tocar uno no
cambia otro. Un modo que los nombra a todos es lo mismo que uno vacío, salvo con un agente nuevo: el vacío lo muestra
y el que los nombra, no, hasta que se lo agregue. Lo que el modo deja afuera no se esconde sin decirlo: la cabecera dice
cuántos muestra el modo al pasar el mouse, y si no muestra ninguno, una fila lo dice y lleva a elegirlos. Un agente
cuyo hilo se está mirando no se esconde, salvo en el dashboard: ahí se eligen, y lo elegido se
ve al tiro.

```toml
[modos.tactica]
agentes = "vigia, cartero"   # en táctica, solo estos dos

[modos.foco]
agentes = "-"                # en foco, ninguno
```

En la página se eligen en ⚙ modos, en una grilla con un agente por fila y un modo por columna: un clic prende o apaga
uno y lo escribe al tiro en ese modo (solo esa línea: lo demás del modo queda como estaba y lo que no dice lo sigue
heredando), sea o no el puesto, sin pasar por los cambios a mano. Marcarlos todos quita la línea; un modo de fábrica que
se queda sin nada vuelve a ser el de fábrica (y a su lugar en la lista: antes de las tablas), y «de fábrica» los vuelve a
mostrar todos. En el teléfono la grilla no
cabe: arriba se elige el modo y debajo van sus agentes, uno por fila. Con `[mundos]`, la grilla cruza los dos ejes:
junto a cada agente va la raya del color de su mundo (al pasar el mouse, por qué; uno sin clasificar no lleva), y arriba
se elige con qué mundo se lee (de entrada, el puesto; o ambos): lo que ese mundo deja afuera se apaga, salvo en el modo
todo, donde el mundo no esconde nada. Los agentes se siguen eligiendo por modo; su mundo lo dice su carpeta (⚙ mundos).

La pantalla de proyectos del dashboard muestra las unidades del perfil por **tipo**, y los tipos los define la persona
(⚙ proyectos, `[dashboard.listas]`, más abajo). Arriba van tres filas: el título con ↻; una pestaña por cada tipo que
tiene unidades en el mundo puesto, con su ícono y su nombre (con uno solo no hay pestañas: es una lista); y la fila de lo
que se ve del abierto, con sus vistas a la izquierda (la lista, la tabla extendida y los módulos que van dentro, como
gantt) y a la derecha agrupar, columnas y filtros. Cuenta el mundo puesto aunque el modo sea todo. Cada tipo se muestra de
una de tres formas, las que siguen: como los proyectos, como los negocios o como las iniciativas. La tabla extendida (↔:
los proyectos con todas sus columnas, en palabras) y los módulos van solo en los tipos que se muestran como proyectos (si
ninguno lo hace, en todos). El **tablero** va en todo tipo que tenga un campo de lista en su perfil (o, en los negocios,
su etapa): una columna por cada valor de ese campo, en su orden, más la de las que no dicen nada, y una tarjeta por unidad
en la de su valor. Qué campo, lo elige el ícono de la fila en vez de agrupar y columnas; de fábrica, el estado (en los
negocios, la etapa). Arrastrar una tarjeta a otra columna cambia ese campo como su celda, con «deshacer» al pie; la que
no se cambia (sale de su carpeta, lo manda otra fuente, su tipo no lo declara; la etapa de un negocio, que dice su CRM) no
se arrastra, y su globo dice por qué. Un proyecto sin estado a mano va en la columna de lo que dice su fuente, marcado, y
soltarlo en otra escribe el suyo. Si el campo avisa afuera al cambiar (`al_cambiar`, docs/perfil.md: un CRM), soltar ahí
pide confirmar, y dice adónde va el cambio: arrastrar se hace sin querer más fácil que elegir en una celda. Buscar y los
filtros de la barra, los de la lista, valen igual, y cada columna cuenta lo que se ve. En el teléfono las columnas van una
debajo de otra, y cada tarjeta lleva el campo, que abre su menú. Si hay productos (`.telar/productos.yaml`, docs/perfil.md),
después de los tipos va una pestaña más, **ideas**: el backlog de todos los productos, por estado en el orden que declaran
y en cada uno primero lo de más valor y menos esfuerzo (si sus campos se llaman `valor` y `esfuerzo`: alto, medio, bajo),
con las descartadas detrás de «ver»; su tablero, por estado o por otro campo de lista de las ideas (por producto, ninguna
se mueve: una idea no se muda); y el detalle de la elegida, con sus campos (que se cambian ahí), su texto, sus tareas y «una
tarea desde esta idea». «+ idea», en la fila y en el detalle de un producto, pide de qué producto y su título, y la deja
en su backlog. Sus filtros son su estado, su producto y los campos de lista o persona de las ideas. El tipo,
la vista, el campo del tablero y el módulo que se veían se recuerdan en el navegador, también al recargar. El
detalle del elegido se abre al lado de la lista o de la tabla, sin cambiar qué columnas se ven ni cuánto miden: si no
caben, corre de lado, con el nombre fijo a la izquierda y los nombres de las columnas arriba. En media pantalla y en el teléfono,
una columna: abrir uno muestra su detalle como una pantalla propia, y «‹» (o ⎋) vuelve a la lista donde estaba. Los proyectos van en secciones por su
estado efectivo (en ejecución, por partir, en cierre, pausados, terminados, cerrados): el que dice la fila Estado de su
documento («Activo», «Por partir», «En cierre», «Pausado», «Terminado», «Cerrado»…) o, si no dice uno de esos, el de su
plazo (`telar fechas`, clase `plazo`); uno cuyo plazo está en su fase de cierre (la etapa «cierre») va aparte, en «en
cierre». Cada uno lleva su fase en un círculo, la etapa en un ícono, el plazo y cuántos pendientes tiene. Los negocios
van en secciones por lo que dice el Estado (o la Etapa) de su documento: en negociación, con propuesta, en diagnóstico
(un POC), prospectos, en pausa, perdidos, ganados; el círculo se llena con lo que avanzaron, y al final de cada uno,
cuándo se tocó su carpeta y cuántos pendientes tiene. En el globo del título, cuántos hay en negociación y con propuesta.
Los campos de su perfil que son una persona o una lista (quién escribe la propuesta y cómo va, por ejemplo) filtran los
negocios: un grupo plegado por campo en la barra del buscador, con cada valor que se usa y cuántos lo dicen (quien mira
primero, marcado «tú»; en una lista, en el orden de su vocabulario) y «sin …», los que no dicen nada. Los grupos se
combinan (las mías y pendientes), lo elegido se recuerda y otro clic lo suelta.

Al elegir uno, la derecha muestra su detalle: arriba, su barra (el nombre, y como íconos ir a su hilo, consolidar sus
pendientes, abrir su README y sus acciones, ⋯) y cómo va en una línea (su estado, la etapa, de cuándo a cuándo, lo que no
cuadra); abajo, tres pestañas, y la elegida se queda al pasar a otro proyecto.
**resumen** pone lo que pide atención antes que lo que explica, y lo saca de los títulos de su README: las secciones que
dicen cómo va (las que empiezan por «Estado», «Foco», «Ahora», «Situación» o «Al» y una fecha, si no las escribe una
máquina), sus tres próximos pendientes, lo que espera de otros («Esperando», «Bloqueos», «Preguntas abiertas», «Por
resolver», «Qué falta», «Próximos pasos»), qué es (lo que va entre el título y la primera sección) y los datos de su
ficha (la primera tabla de dos columnas de «Info general», «Información general», «Ficha» o «Datos», sin los valores
vacíos). Cada texto va cortado a seis líneas enteras, con «más». **pendientes** los muestra todos. **documento** es el
README entero, sin su frontmatter, con la misma letra que al abrirlo en el visor (también en su
modo lectura, si está puesto), para leerlo de corrido.

**La prioridad.** Cada fila empieza con la señal de su prioridad, la misma de un hilo en la barra: llena si es alta, a
medias si es media, un aro si es baja y un punto si no tiene. Un clic en la señal abre un menú chico con las cuatro, y
elegir una la escribe en su documento ([perfil.md](perfil.md), «La prioridad»), con «deshacer» al pie. Es igual en los
proyectos, los negocios, las iniciativas y los productos; en la tarjeta del tablero, y en el detalle, antes de cómo va. En
la tabla es una columna. El orden «prioridad» de la barra pone las más altas arriba y las que no tienen al final; las
iniciativas, que van por grupos, van siempre así dentro de cada uno. También filtra, agrupa y pone las columnas del
tablero, como todo campo de lista. En la barra de hilos, un clic en la señal de un hilo abre el mismo menú; su ⋯ también
la cambia. La de un hilo hijo es la de su padre, y la de uno de otra máquina se cambia allá.

Las **iniciativas** son el trabajo propio, sin cliente: lo que la casa hace para sí. Se agrupan por el campo que la persona
elige con el ícono «agrupar» (abajo, `[dashboard.agrupar]`). Mientras no elija, por el que dice `agrupar_iniciativas`,
la forma de antes: un campo del frontmatter de cada una, con el selector de `productos.yaml`: `{frontmatter:programa}` (vale
también `frontmatter:programa` o solo `programa`); con varios, separados por coma, se agrupa por el primero que alguna
tenga (`{frontmatter:funcion}, {frontmatter:programa}`: por función cuando las fichas la dicen, y si no, por programa).
De cada iniciativa se lee su frontmatter: quién la lleva (`dueno`), cómo va (`estado`; sin el vocabulario de abajo, si
no lo dice, el Estado de su tabla de campos) y cuánto importa (`prioridad`, como en toda unidad: abajo, «La prioridad»).

La fila dice su prioridad y su estado (cada uno un círculo), su nombre, su próximo paso (su tarea abierta más urgente,
en el orden de la lista de pendientes; si no tiene ninguna, «sin próximo paso», en el color de cuidado), mi papel (de su
dueño: «lo llevo» si es la persona, quién la lleva si es otro, «sin definir» si no dice) y cuántos pendientes tiene.
Cada grupo es una sección que se pliega y se recuerda; sus ideas van al final, en un submenú que empieza plegado; las
terminadas y las descartadas no van (el globo del título las cuenta). Arriba, el buscador, los filtros de sus campos,
«me toca» (las que lleva la persona) y «sin próximo paso».

Cada grupo lo encabeza la iniciativa cuya carpeta se llama como el valor al que apuntan las otras (`programa: club-lectura`
agrupa bajo `…/club-lectura/`), con sus propios datos; ella no lleva programa. Si el valor es un programa del perfil (un
arquetipo con `programa: true`, [perfil.md](perfil.md), «Los programas»), el grupo lleva el nombre del programa, sin una
fila que lo encabece: un programa no es una iniciativa. Uno que no es ninguna de las dos va con lo escrito. Las
que no dicen programa ni encabezan uno van al final, en «sin programa». Sin `agrupar_iniciativas` ni un campo
elegido, van todas juntas.

Desde todo se llega a ellas con una fila más, tras proyectos. Elegir una muestra su README a la derecha, como un
proyecto, con su estado, su dueño y su programa arriba.

En Táctica, lo que espera de una iniciativa va en su cuenta, con su nombre («Club de lectura · 2»): una unidad sin
cliente, o con el de la casa (`internos` del perfil), se cuenta por su nombre.

```toml
[modos.tactica]
agrupar_iniciativas = "{frontmatter:programa}"
```

**El estado de las iniciativas** tiene un vocabulario cerrado, que declara `[iniciativas]` (es de las fichas, no de un
modo: vale en todos). Con él, cada iniciativa muestra su estado con un círculo y su color (una idea, un punto; en
preparación, un cuarto; en curso, a medias y en azul; en pausa, un aro tenue; terminada, llena y verde; descartada, llena
y apagada), en la pantalla de proyectos. Un
clic en el estado abre el vocabulario, y lo elegido se escribe en su ficha: `estado:` y `estado_desde:` (la fecha de
hoy) de su frontmatter, y nada más del archivo (las comillas, los comentarios y el orden quedan como estaban; si no las
tiene, se agregan al final del frontmatter; sin frontmatter, se le pone uno). No se commitea: el repositorio de la ficha
tiene su propio flujo. Lo mismo hace `telar proyectos estado <ruta> <estado>`.

```toml
[iniciativas]
estados = ["idea", "preparación", "en curso", "en pausa", "terminada", "descartada"]
sinonimos = { activo = "en curso", activa = "en curso" }   # lo escrito que vale como uno del vocabulario
fuentes = { planilla = "Planilla del comité" }            # cómo se muestra cada estado_fuente
clases = { piloto = "curso" }                             # cómo se dibuja uno que su nombre no dice
```

Con vocabulario, el estado de una iniciativa es el `estado:` de su frontmatter y nada más: una ficha sin él está «sin
estado» (y se le pone uno con el mismo clic), aunque su tabla diga otra cosa o cuelgue de un programa que tiene el suyo.
Un **sinónimo** se ve y se cuenta como el estado al que vale, sin reescribir el archivo; lo que no es del vocabulario ni
un sinónimo se ve tal cual, marcado (un aro y la palabra en el color de cuidado), y al cambiarlo se ofrece el
vocabulario. Las palabras se comparan sin tildes ni mayúsculas.

La ficha dice además, si quiere, por qué está en su estado (`estado_nota:`, una línea: va al pasar el mouse y en el
detalle) y de dónde sale (`estado_fuente:`). Una con `estado_fuente` la manda otra fuente (una planilla que la
sincroniza): se ve con «fuente: <nombre>» y sin el menú, y telar se niega a cambiarla; `fuentes` solo dice con qué nombre
se muestra cada una (una que no nombra, tal cual). Cambiar el estado no toca `estado_nota` ni `estado_fuente`.

La **clase** de cada estado (cómo se dibuja) se deduce de su nombre: idea; diseño, preparación, planificación o por
partir; en curso, activo o en ejecución; en pausa, pausada o detenida; terminada, hecha o cerrada; descartada o
cancelada. `clases` la dice para uno que su nombre no deja ver (`idea`, `preparacion`, `curso`, `pausa`, `terminada` o
`descartada`); uno sin clase se dibuja con un punto tenue. Sin `estados`, el estado se ve como lo escribe cada ficha (o
su tabla), con su círculo si su nombre lo dice, y no se cambia desde telar.

Lo dicho en un modo lo heredan los que se arman sobre él (`base`) y no lo cambian (todo menos `agentes`); los de fábrica,
no: se arman sobre la base de todos. Para que todo y foco vean lo mismo que táctica en la pantalla de proyectos, sus
tablas lo dicen.

Los glifos de risografía también son de cada modo, y vienen apagados: un campo de glifos que cambia de escala, en una
banda arriba o detrás de una pantalla, y un glifo por hilo (calculado de su nombre, con su estado) en la barra.

```toml
[modos.riso]
glifos = "si"              # el interruptor de todo: no deja la página como siempre
estilo = "base"            # cuál de [glifos.<estilo>]
iconos = "glifos"          # en la barra: simbolos (los de siempre) o glifos; con glifos, también el sello en la ficha
campo = "tactica=banda, calendario=fondo 0.15, *=nada"   # por pantalla: banda, fondo o nada, y su intensidad (0.05 a 1)
```

Cómo se ven lo dice su estilo, `[glifos.<estilo>]`: las tintas, la forma y el movimiento del campo (`paleta`, `celda`,
`niveles`, `ciclo`, `transicion`…), su vida (`actividad`, `periodo`, `duracion`, `saltos`, `rueda`), el gesto de cada
pieza (`gesto_cruz = "giro"`), el glifo de cada hilo (`hilo_paleta`, `hilo_tam`, `sello_tam`…) y sus estados
(`trabajando`, `espera`, `tenue`, `ritmo`). «base» viene de fábrica; una tabla con su nombre lo cambia, y una con otro
nombre suma un estilo que toma de «base» lo que no dice. La lista entera, con sus rangos, la da `GET /glifos`.

```toml
[glifos.tenue]
intensidad = 0.4
celda = 12
gesto_cuartos = "brote"
```

Todo esto se cambia también en ⚙ glifos: lo del modo puesto (prendidos, íconos, estilo, el campo pantalla por
pantalla con su intensidad) y el estilo, con una vista previa que se mueve con los controles; «guardar en este modo» y
«guardar el estilo» lo escriben aquí.

Las pantallas son las claves de las pestañas (las de ⚙ pestañas: `tactica`, `revisar`, `proyectos`, `pestana:leer`…) y
las vistas de un hilo, `conversacion` y `lectura`; `*` vale para las que no se nombran. Con «reducir movimiento» en el
sistema, se pintan una vez y no se mueven.

Cuál está puesto es de cada navegador. En la página, en la banda bajo la cabecera, a la izquierda, está solo el puesto,
como el mundo a la derecha: su ícono y su nombre, en violeta; detrás, si no es todo, un ✕ («volver a todo») que pone
todo al tiro. Un clic en el puesto abre la ventana de modos, y también ⌥M (otra vez, la cierra) y «cambiar de modo» en
⌘K: una fila por modo que tiene el mundo puesto, con su número, su ícono, su nombre y qué hace en una línea (lo que dicen
sus ajustes: qué pestañas ve o si es solo la terminal, qué hilos, qué mundo pone, los avisos, sobre cuál se arma); el
de ahora, en violeta. Un clic, su número o ⏎ lo pone y lleva a su vista (la pestaña de su primera fila de DASHBOARD;
foco, a la terminal del último hilo); ↑ ↓ recorren, «editar» (e) lleva a ⚙ modos, ⎋ la cierra. En el teléfono, la
ventana ocupa la pantalla. Clic derecho en el puesto, los otros en un menú y «editar los modos…». Teclas, sin abrir la
ventana: ⌥⇧1–9 (el lugar de cada uno en la lista), ⌥⇧F (foco y vuelta), ⌥⇧M (el siguiente) y ⌥⇧0 (el mundo
siguiente). En ⚙ → modos, un clic cambia un ajuste
a mano en el modo puesto y «guardar en este modo» lo escribe aquí; los agentes de cada modo, en su grilla, se escriben
al tiro. La página abre en el modo que tenía, salvo todo, que vuelve a táctica.

## `[mundos]` — a qué parte de la vida pertenece cada cosa

Lo que espera a la persona y sus tareas pueden ser de partes de la vida que no se quieren ver juntas: el trabajo y lo
personal, por ejemplo. Cada mundo dice qué es suyo, y telar deriva el de cada cosa de eso, nunca de su título. Se definen una vez, en la raíz, para
todas las máquinas (`<raiz>/.telar/mundos.toml`; «En la raíz», abajo), y se crean y se reparten con clics en ⚙ mundos:

```toml
[mundos.trabajo]
rutas = ["empresa/", "clientes/", "agentes/oficina/"]   # prefijos de carpetas, relativos a la raíz

[mundos.personal]
rutas = ["casa/"]
```

- **Una tarea** es del mundo que dice (`mundo: trabajo` en su archivo, uno de los declarados) y, si no dice ninguno, del
  de la carpeta de su `proyecto`. Se elige en su ficha o con
  `telar objeto tarea:T84 editar --params '{"mundo": "trabajo"}'`.
- **Una casilla de un documento o un proyecto**, del de la carpeta de su documento.
- **Lo de un agente que declara su mundo** (`mundo = "…"` en su agente.toml, «Su definición» en `[agentes]`): su hilo,
  los que cuelgan de él y lo que está en su carpeta son de ese mundo, antes que de cualquier ruta o etiqueta.
- **Un hilo** (y su permiso o su pregunta en vivo), del de sus etiquetas si un mundo declara una (`etiquetas`, abajo);
  si no, del de la carpeta de su proyecto. Si no calza (un hilo en la raíz, un worktree fuera de ella), del de la
  carpeta de su agente residente (`[agentes] carpeta` y el agente del hilo) y, si tampoco, del hilo del que cuelga: un
  hijo con rama propia es del mundo de su padre.
- **Un mensaje retenido**, del hilo al que iba.
- **Lo de un módulo**, de su enlace principal (un hilo, un proyecto, un archivo).
- Lo que no calza en ninguno queda **sin clasificar**: se ve aparte, no se adivina.

Una ruta calza con lo que empieza con ella: `empresa/` es esa carpeta y lo que tiene dentro; sin la barra final calza
también con lo que empieza igual (`clientes/acme-` con `clientes/acme-faro/`). Si calzan varias, gana la más larga, sea
del mundo que sea: `rutas = ["empresa/lo-mio/"]` en personal le gana a `empresa/` en trabajo. Una ruta con `~` o `/` es
una carpeta de esta máquina, y va en la configuración de ella (`"~/worktrees/huerta-"`), no en la raíz; `./` es la raíz
entera (lo que no diga otra cosa). Una ruta en dos mundos es un error, y un mundo no puede llamarse `sin-clasificar`.

Cada mundo puede decir además cuándo rige, su color, su tema, qué modos tiene, qué etiquetas de hilo son suyas, el arte
de su tarjeta y con qué agente se habla en él; y `[mundos] fuera`, cuál rige fuera de todo horario:

```toml
[mundos]
fuera = "personal"                            # fuera de todo horario; sin esto, ambos (la página no filtra)

[mundos.trabajo]
rutas = ["empresa/"]
horario = "lun-vie 9:00-19:00"                # o una lista: ["lun-vie 9:00-13:00", "lun-vie 14:00-19:00"]
etiquetas = ["trabajo"]                       # un hilo con esta etiqueta es de trabajo, viva donde viva
color = "cian"                                # una tinta del tema; sin esto, una por orden
interlocutor = "oficina"                      # el agente residente con que hablas en él; sin esto, ninguno

[mundos.personal]
rutas = ["casa/"]
tema = "brasa"                                # los colores de la página mientras rige; sin esto, los del modo
modos = ["todo", "foco"]                      # los modos que tiene; el primero, al que entra; sin esto, todos
arte = "cielo"                                # el dibujo de su tarjeta en la ventana de mundos; sin esto, el que le toca
```

- **`horario`**: los tramos en que rige, cada uno con días y horas (cualquiera de los dos puede faltar): `lun-vie
  9:00-19:00`, `sáb-dom` (el día entero), `lun,mié,vie 8:30-12`, `20:00-23:00` (todos los días), `todos`. Un día se
  escribe con sus tres primeras letras o más, con o sin tilde; un tramo que termina antes de empezar pasa la
  medianoche (`vie 22:00-2:00`). La página se pone sola en el mundo cuyo horario contiene la hora de ahora (la del
  navegador); si ninguno, o si dos se pisan, en el de `fuera`, o en ambos. Elegir otro a mano dura hasta el próximo
  cambio del horario: así no se queda puesto sin querer. Sin horarios, el mundo se elige solo a mano. Dos horarios que
  se pisan casi nunca son lo que se quiso: ⚙ mundos no los escribe, y `telar doctor` avisa si ya están escritos. El
  horario va en la raíz, como todo lo de un mundo (abajo, «En la raíz»).
- **`fuera`**: el nombre de uno de los mundos declarados.
- **`color`**: una de `azul`, `amarillo`, `verde`, `rojo`, `magenta`, `cian` y `violeta` (las tintas del tema, que
  cada tema pinta a su manera). Los que no dicen el suyo toman, en su orden, el primero libre de `cian`, `magenta`,
  `verde`, `azul`, `violeta`, `amarillo` y `rojo`.
- **`etiquetas`**: las de un hilo (`telar hilo etiquetas`). Le ganan a su carpeta, como el mundo que dice una tarea le
  gana al de su proyecto: es lo que se declaró de ese hilo en particular. Una etiqueta en dos mundos es un error.
- **`tema`**: uno de los temas de la página (`telar`, `latte`, `riso`, `papel`, `brasa`, `rescoldo` o `ámbar`, que se
  escribe `ambar`), o uno propio de `[temas]` (abajo). La página lo lleva mientras ese mundo rige, sobre el del modo: lo
  pone al entrar al mundo, a su hora o a mano, y lo saca al salir (con ambos, o en un mundo sin tema, el del modo).
  Elegir un tema a mano en ⚙ modos vale en el mundo donde se eligió, hasta cambiar de modo o entrar a otro mundo con
  tema. `brasa`, `rescoldo` y `ambar` son para la noche: oscuros, cálidos y con poca luz azul (el fondo y el texto tiran
  a ámbar; el acento, que en los demás es azul, es una salvia, y el cian va apagado), con el texto y cada tinta a 4,5:1
  o más sobre sus fondos y las tintas con significado distintas entre sí; brasa es el de partida, rescoldo uno más suave
  y ámbar el más cálido. /componentes › color › contraste los mide. Los colores principales de un tema se cambian en
  `[temas]` (abajo).
- **`modos`**: los modos de la página que tiene el mundo (sus claves: `todo`, `foco` o uno de `[modos]`, como
  `tactica`), al menos uno; sin la línea, todos. Uno que no hay no cuenta (y `telar doctor` lo dice). Mientras rige, la
  ventana de modos muestra solo esos (con ambos, los de todos los mundos juntos; y el puesto, siempre), cada uno con el
  ícono de su `icono`: los de fábrica en el orden de la lista de modos, y cada uno de los tuyos tras el de fábrica que
  lo precede en la del mundo, o al principio (`modos = ["tactica", "estrategia", "entradas", "foco", "todo"]` los
  muestra en ese orden). Sin la línea, los lleva todos, en el orden de la lista. Si el mundo no tiene todo, el modo de
  la banda va sin su ✕. Solo esos se
  ponen: un clic, ⌥⇧1–9, ⌥⇧F o ⌥⇧M con otro no hace nada, y el
  siguiente (⌥⇧M) pasa solo por los suyos. Al entrar al mundo (a su hora o a mano) con un modo que no tiene, la página
  pasa al último que se tuvo ahí o, si no, al primero de la lista; y al volver al otro mundo, al que se tenía ahí (o,
  si no se sabe, al que estaba antes). Lo que la persona eligió, si el otro mundo también lo tiene, se queda. En el
  dashboard, la página va además a la vista del modo nuevo; mirando un hilo, no salta. Lo que se tuvo en cada mundo
  es del navegador, como el modo puesto. Un modo que no existe es un error, y un modo propio que un mundo tiene no se
  puede borrar hasta quitárselo.
- **`interlocutor`**: el agente residente con que la persona habla en ese mundo, por su carpeta o su nombre. En la bandeja de
  la barra (`hilos = "bandeja"`, en [`[modos]`](#modos--modos-de-la-página-todo-foco-y-los-tuyos)) es el único agente que se ve
  siempre; los demás aparecen cuando esperan algo de la persona. Con ambos, el de cada mundo. Tiene su dirección:
  `interlocutor:trabajo`, o `interlocutor:` a secas, el del mundo puesto (fuera de la página, donde no se sabe cuál está
  puesto, el que rige por horario; si ese no tiene, el del primero que tenga). Es otro nombre de su hilo, en `telar objeto`,
  en `telar mensaje` y en la página: abrirla con `?abrir=interlocutor:` muestra su conversación. Uno que no existe no tumba
  nada: `telar doctor` lo avisa, y la dirección dice qué falta. Cambiarlo a mano en el archivo se ve en las páginas abiertas en
  un minuto, sin recargarlas, como lo demás de cada mundo.

  **En el teléfono, la página parte eligiendo el mundo** si hay más de uno y alguno tiene interlocutor. Una tarjeta por mundo
  dice con quién se habla ahí y qué espera a la persona: respuestas sin ver, preguntas y decisiones. Un toque pone ese mundo y
  abre a su interlocutor (o la lista de hilos, si no tiene); «‹ mundos», el «atrás» del teléfono y el nombre del mundo en la
  banda vuelven a elegir. El último mundo al que se entró lleva su dibujo encendido, y nada más: siempre se elige. Abajo, la
  lista de hilos del mundo puesto. La dirección para la pantalla de inicio de un teléfono es `?abrir=mundos:`, que parte
  siempre ahí (en un laptop abre la ventana de mundos). Un `?abrir=` de un hilo o un agente que ya no existe lo dice, y queda ahí.
- **`arte`**: el dibujo de letras animado de su tarjeta en la ventana de mundos (abajo): la clave de uno de fábrica
  (`telar`, el telar tejiendo; `cielo`, el cielo de noche; `orbita`, el planeta con anillo; `binaria`, los dos que giran)
  o de uno propio de la raíz, `<raiz>/.telar/arte/<clave>.txt`. Sin la línea, el que le toca: el que se llama como el
  mundo, si hay uno; si no, uno de fábrica que lo sugiere (el telar para `trabajo`, el cielo para `personal`); si no, la
  órbita. Ambos lleva la binaria. Una clave que no hay no es un error: la tarjeta lleva el que le toca. Cómo se hace uno,
  en [arte.md](arte.md). Los artes propios también van en la raíz, y viajan por git.

En la página, el mundo puesto va en la banda bajo la cabecera, a la derecha (el modo puesto, a la izquierda): el planeta y su
nombre en su color (con ambos, en el del texto), y hasta cuándo en su ayuda. La línea bajo la banda es la de siempre, con
o sin mundo. Un clic abre la ventana de mundos, y también ⌘M (Ctrl+M fuera del Mac; otra vez, la cierra) y «cambiar de
mundo» en ⌘K: una tarjeta por mundo y ambos al final, cada una con su arte animado, su nombre en su color, su horario y,
la de ahora, por qué rige y hasta cuándo (la que viene dice desde cuándo). Un clic, su número o ⏎ la pone (← → ↑ ↓ la
eligen; el foco sigue al mouse); «volver al horario» (h) suelta lo elegido a mano; «editar» (e) lleva a ⚙ mundos; ⎋ o un
clic afuera la cierran. Con el mouse encima, la tarjeta se ilumina en su color y el arte se acelera; con «reducir
movimiento», el arte queda quieto. En el teléfono, una bajo otra, y tocar elige. Filtra la página entera: los hilos y los
agentes de la barra, lo que espera y su número, las tareas, los proyectos, el día y la línea del día de la cabecera, los
avisos que nombran un hilo, y lo que se busca, en ⌘K y en Todo. Un agente residente va por el mundo de su hilo y,
sin hilo abierto, por el que declara su agente.toml, su carpeta o la etiqueta de su hilo, como lo dice ⚙ mundos; así
también en ⌘K, en los destinos de la instrucción y en la vista de agentes. Lo sin clasificar se ve en todos. El mundo
filtra igual en todos los modos, también en todo: así una pantalla compartida en el trabajo no muestra lo personal, y
para ver todo está ambos. Lo de otro mundo no se ve, no se cuenta y no se nombra: ni una sección o una fila plegada que
diga cuánto hay, ni un resultado al final de una búsqueda. Para verlo se cambia el mundo. Quedan dos cosas: el hilo que
se está mirando y su familia (sus padres y sus descendientes) siguen en la barra aunque sean de otro mundo, porque la
persona los abrió (hasta cambiar de mundo: abajo); y ⚙ mundos y ⚙ modos nombran todos los mundos y sus agentes, porque ahí se configuran. Un agente puede pedir otra
cosa (`fuera_de_su_mundo` en su agente.toml, «Su definición» en `[agentes]`, o en ⚙ mundos): `ver`, salir en todos los
mundos. Un agente que vive en otra máquina y cuya carpeta todavía no llega a esta (el repositorio atrasado) sale igual, por la foto
de su máquina, con el mundo que declara allá su agente.toml, sin casa y con su hilo de allá; `telar doctor` lo avisa y
dice cómo ponerse al día.

Cada mundo recuerda lo que se miraba en él, en ese navegador: al volver a un mundo, la página pasa a lo último que se
miraba ahí (el hilo, en la vista en que estaba; el dashboard, en la pestaña en que estaba), no se queda en lo del otro.
Le gana a la vista del modo que trae el mundo. Si lo guardado ya no se puede mostrar (el hilo se cerró o se archivó, su
máquina no está, ya no es de ese mundo), el dashboard en la vista del modo; la primera vez en un mundo, lo que se mira
se queda si también se ve en él (sin clasificar, o con ambos), y si no, lo mismo. Foco vuelve al último hilo de ese
mundo, nunca al del otro. Cuando el mundo cambia por su horario y la persona está escribiendo (tecleó hace poco, o el
foco está en un campo o en la terminal), la página espera a que quede quieta. En el teléfono, elegir un mundo lleva a la
lista como siempre, y lo guardado es lo que se abre detrás. Abrir la página (`?abrir=`) y recargarla siguen retomando lo
suyo, y el visor (un archivo encima de lo que se mira) no se guarda.

En ⚙ → mundos se ven y se cambian. Primero, los mundos y ambos: cuál está puesto y hasta cuándo (un clic lo pone a mano;
«volver al horario» lo suelta). El «+» de la cabecera crea uno: pide el nombre y queda listo para ponerle carpetas. El ⋯ de
cada uno lo renombra o lo borra; borrar confirma antes, diciendo qué pasa con lo suyo: sus carpetas quedan sin mundo, o con
el de la que las contiene, y ningún documento cambia.

Debajo, **las carpetas** de la raíz: una por fila, un mundo por columna, y el círculo lleno en el de cada una. Un clic en otro
mundo la pasa a ese, y deja de ser del que la tenía; un clic en el suyo la quita, y queda como la que la contiene. La flecha
abre lo que tiene adentro. Una subcarpeta sin mundo propio lleva el de la de arriba, tenue y con su nombre («de empresa/»); una
de otro mundo se dice también con la de arriba cerrada («dentro, empresa/norte/ de personal»). Lo que no es de ningún mundo va
en el tono de atención, y arriba, cuántas son: lo suyo sale en todos los mundos. El número del final es cuántos proyectos y
demás unidades tiene. La carpeta de un agente que declara su mundo solo se mira: se cambia en su agente.toml. Las rutas que no
son una carpeta de la raíz (una absoluta, el comienzo de un nombre, una que no está en esta máquina) van al final, con su ✕. En
el teléfono se elige el mundo arriba, y un toque pone o quita la carpeta.

Después del horario, de qué mundo es cada agente residente, en una grilla (un agente por fila, un mundo por columna) con su
porqué al final de la fila: lo que declara su agente.toml, la ruta que calza con su carpeta o la etiqueta de su hilo que lo
pone ahí (sin ninguna, sin clasificar: sale en todos). Al final, lo demás que dice cada mundo (color, interlocutor, tema, arte, modos,
etiquetas, y las rutas como texto): un clic cambia uno y lo escribe al tiro, solo esa línea.

El horario tiene su parte, justo debajo de los mundos. Arriba, la semana: un renglón por día, de lunes a domingo, cada
uno una franja de 0 a 24 h con el pedazo de cada mundo en su color; donde dos se pisan, en la tinta del peligro, con su
contorno (a esa hora rige el de fuera), y donde no rige ninguno, el color de `fuera` apagado; la hora de ahora, una línea en el día de hoy; y
debajo, cada choque dicho («trabajo» y «personal» se pisan los lun-vie de 18:00 a 19:00). Después, cuál rige fuera de
todo horario (un clic lo elige) y, por cada mundo, el editor de su horario: un renglón por tramo, con sus días (lun …
dom, un clic prende o apaga uno), de qué hora a qué hora (de a 15 minutos; «hasta» antes que «desde» pasa la
medianoche) y quitarlo; «otro tramo» agrega uno. Lo editado es un borrador que la semana muestra al tiro; el pie dice
lo que se va a escribir (`horario = "lun-vie 9:00-19:00"`) o por qué no se puede (un tramo sin días, uno que empieza y
termina a la misma hora, un choque con el horario guardado de otro mundo), y «guardar» lo escribe; «deshacer» vuelve a
lo guardado. Si con lo guardado cambia el mundo que rige, la banda cambia al tiro. El tema se elige en su fila, de una fila de
temas pintados cada uno con sus colores, y «el del modo» lo quita. El arte, de una fila con cada uno (los de fábrica y
los de la raíz), y «el que le toca» lo quita. Los modos, de una fila con cada modo y su ícono: un
clic agrega uno (al final de la lista) o lo quita; el último no se quita (un mundo tiene al menos uno), y «todos», o
marcarlos todos, quita la línea. Un horario que no se entiende, o una ruta o una
etiqueta que ya es de otro mundo, no se escriben: la ventana lo dice antes de mandarlo («empresa/» ya es de «trabajo»),
y si igual llega (otro cambió el archivo entretanto), lo dice un aviso. En el teléfono la grilla no cabe: arriba se
elige el mundo y debajo van sus agentes, uno por fila. «editar», en la ventana de mundos, lleva ahí.

**Las de un tipo.** Un tipo (`[dashboard.listas.<clave>]`) puede tener sus columnas, en su propia subtabla,
`[dashboard.columnas.tipos.<clave>]`, con `lista` (su lista, o la única que tiene un tipo que se muestra como negocios o
iniciativas) y `tabla` (su tabla ▦, en los que se muestran como proyectos o productos). Van en una subtabla, y no al lado
de las de la forma, porque la clave de un tipo puede ser la de una forma: el tipo «proyectos» guarda las suyas en
`[dashboard.columnas.tipos.proyectos]`, y `proyectos = […]` sigue siendo la de la forma. Un tipo que no tiene las suyas
lleva las de su forma, como siempre; uno que las tiene, solo esas, y lo que se elija para la forma no lo toca. En su
pestaña, la primera elección del ícono «columnas» se las crea solas, partiendo de las que se veían (las de su forma, o
las de fábrica), y las demás pestañas de esa forma no cambian. En ese menú, «las de fábrica» le deja las de fábrica
(escritas, si su forma tiene las suyas), y «las de su forma» borra las suyas y vuelve a las compartidas; borrar las dos
listas saca la subtabla. ⚙ proyectos › columnas muestra cada tipo con las suyas en su propia sección, y la de la forma
nombra a los que la comparten. Sin tipos declarados no hay columnas por tipo: cada tipo es su forma. Por qué campo se
agrupa y los filtros siguen siendo de la forma.

**En la raíz, para todas las máquinas.** Los mundos son de la persona, no de la máquina: se definen una vez, en
`<raiz>/.telar/mundos.toml` (la raíz de `raiz`, o de `TELAR_RAIZ`), con la forma de arriba. La raíz dice los campos de un mundo
(`rutas`, `etiquetas`, `horario`, `color`, `tema`, `arte`, `interlocutor` y `modos`) y `[mundos] fuera`. La configuración de una máquina
(`config.toml`) se le suma o la pisa, solo en esa máquina:

- **Qué mundos hay**: los de la raíz, aunque la máquina no los nombre, y los que solo dice la máquina, que existen ahí y nada
  más. El orden es el de la raíz; los de la máquina van donde ella los puso.
- **`rutas` y `etiquetas` se suman.** Una que la raíz y la máquina le dan a mundos distintos es, ahí, del que dice la máquina, y
  `telar doctor` lo avisa.
- **`horario`, `color`, `tema`, `arte`, `interlocutor`, `modos` y `fuera` pisan**, campo por campo: lo que la máquina no dice sigue siendo lo de
  la raíz. Un `horario = []` en la máquina tapa el de la raíz para ese mundo.
- **Solo en la máquina**: una ruta absoluta (`~/worktrees/…`) y las `areas` de antes. En la raíz son un error.
- Un tema de la raíz que una máquina no tiene no tumba nada: ahí rige el del modo, y `telar doctor` lo dice.

Un telar anterior a un campo nuevo (`interlocutor`, diciembre de 2026) no lee el archivo de la raíz que lo trae: se queda sin
los mundos de la raíz, y su `telar doctor` lo dice. Se escribe ahí cuando todas las máquinas ya lo conocen.

⚙ mundos escribe en la raíz y saca de la configuración de la máquina lo que la taparía (una ruta absoluta, en la máquina). Si no
hay raíz, todo queda en la de la máquina. Lo escrito en la raíz se commitea solo, unos segundos después del último cambio, y se
sube como `telar commit`: ese archivo y ningún otro. Las otras máquinas lo ven cuando integran lo de arriba (su próximo
`telar commit`, o /sincronizar). Un archivo de la raíz que no se lee (un choque de git a medio resolver) no se escribe encima:
mientras tanto vale su última versión commiteada, y `telar doctor` y ⚙ mundos lo dicen.

**Renombrar un mundo** lo renombra en la raíz y en esta máquina, y guarda el nombre de antes:

```toml
[antes]
oficina = "trabajo"                           # oficina se llama hoy trabajo
estudio = ""                                  # estudio se borró
```

Con eso, lo que todavía dice el de antes (una tarea, un agente.toml, la configuración de otra máquina) se lee como el de hoy. Lo
de esta máquina se pasa al tiro: los agente.toml y las tareas, estas en un solo commit. Si las tareas viven en otra
(`[tipos.tarea] en`), ⚙ mundos lo dice, y allá las pasa `telar mundos migrar-tareas`, cuando se quiera. Uno borrado no
vuelve porque otra máquina todavía lo nombre.

`telar mundos` dice los mundos, el horario de cada uno, qué es solo de esta máquina y si dos se pisan. `telar mundos migrar`
muestra qué pasaría de la configuración de una máquina a la raíz, sin cambiar lo que rige, y no escribe nada; con `--si` lo hace,
con un respaldo de la configuración al lado (`config.toml.antes-de-mundos-en-raiz-<fecha>`), y lo commitea y lo sube (`--local`,
sin subir). Lo que la raíz ya dice igual sale de la máquina; lo que dice distinto se queda en la máquina, y se lista. Si la raíz
de esa máquina está atrasada respecto de arriba, no migra: hay que traerlo antes. `telar mundos subir` commitea y sube el
archivo ahora.

Un telar anterior, que solo conocía el horario y `fuera` en ese archivo, rechaza uno con más, y no le aplica nada, tampoco el
horario: antes de migrar o de cambiar un mundo en ⚙, hay que actualizar telar en todas las máquinas.

**El área de antes.** Hasta la 0.18 una tarea decía `area:` (`area: cliente`) y cada mundo, qué áreas eran suyas:

```toml
[mundos.trabajo]
areas = ["equipo", "cliente"]                 # solo para leer las tareas que todavía dicen `area:`
```

Una tarea que dice `area:` se sigue leyendo: su mundo es el que tiene esa área, o el que se llama igual (una que no es de ninguno no cuenta, y
vale la carpeta de su proyecto), y al cambiarle el mundo la línea pasa a ser `mundo:`. `telar mundos migrar-tareas` las
pasa todas de una vez, cambiando solo esa línea: `--ver` dice cuántas serían, por área, y no escribe nada; una cuya área
no es de ningún mundo queda como está, y la lista. Corre en la máquina donde viven las tareas (`[tipos.tarea] carpeta`)
y las commitea y sube en un solo commit (`--local`, sin subir). Antes, todas las máquinas con un telar que conozca
`mundo:`: uno anterior leería las migradas como si no dijeran nada. Cuando ninguna tarea dice `area:`, `telar doctor`
dice que las `areas` ya no hacen falta, y se quitan. Un área en dos mundos es un error.

El orden de las tablas es el orden en que se muestran (en táctica y en Todo). Sin `[mundos]`, todo sigue como
antes: nada dice mundo. Lo que se pide por un filtro (`telar esperas --mundo trabajo`, `telar objeto tarea: --mundo
personal`; `sin-clasificar` pide lo que no calza) y el campo `mundo` de cada cosa están en
[contratos.md](contratos.md). Cada máquina deriva con su propia configuración: las tareas que viven en otra se
clasifican con los mundos de la que las muestra.

## `[temas]` — los colores principales de un tema, y los temas propios

Cada tema (`telar`, `latte`, `riso`, `papel`, `brasa`, `rescoldo`, `ambar`) trae sus colores de fábrica. Se pueden
cambiar sus colores principales, los que le dan la cara: sus fondos y sus líneas, y sus tintas de letra. Lo que no se
dice queda de fábrica. Van en `<raiz>/.telar/temas.toml`, para que valgan en todas las máquinas que comparten la raíz
(abajo, «En la raíz, para todas las máquinas»), o en esta configuración, para una sola:

```toml
[temas.brasa]
azul = "#9aa982"          # el acento, en oliva gris en vez de la salvia de fábrica
bg = "#1c1510"            # el fondo, un poco más oscuro

[temas.noche-azul]        # uno propio: brasa entero, con otro nombre y lo suyo encima
base = "brasa"
bg = "#141820"
bg-barra = "#0f1218"
linea = "#2a3446"
azul = "#8fb3d9"
```

Los fondos y las líneas, lo mínimo que cambia la cara de un tema; lo demás sale de ellos (la superficie es el fondo, el
hover es el texto apenas, la fila activa es el acento sobre el fondo):

| color | se ve como | qué pinta |
|---|---|---|
| `bg` | fondo | la página, la terminal, las filas |
| `bg-barra` | barras | las barras de arriba, las ventanas, el menú |
| `linea` | líneas | las que parten filas y secciones, el borde de una ventana |
| `sel` | selección | lo elegido en un menú o en una lista |

De fábrica, las líneas y la selección salen del texto, con transparencia; cambiadas, quedan de un color fijo.

Las tintas de letra, por el nombre de su color en el tema (el de `pagina/media/css/temas.css`) y lo que pintan:

| tinta | se ve como | qué pinta |
|---|---|---|
| `fg` | texto | lo que se lee: los hilos, las tareas, la terminal |
| `dim` | tenue | la meta, las horas, lo de al lado |
| `amarillo` | títulos | las cabeceras (HILOS, DECIDIR), los nombres de los agentes, lo que te espera |
| `azul` | acento | los enlaces, las pestañas, la fila activa, lo que trabaja, las reuniones |
| `violeta` | agentes | la letra de un agente, el modo y la vista que se ven |
| `verde` | éxito | lo que terminó, lo libre |
| `cian` | remoto | lo de otra máquina, la conversación de un hilo |
| `magenta` | rosa | un mundo, las decisiones, las carpetas de la carga |
| `rojo` | peligro | lo que falló, lo que borra |

Un color va como `#rrggbb` (o `#rgb`). Cambiar uno lo cambia en todo lo que lo usa con ese tema puesto (los semánticos
que salen de él: el acento, los títulos, la fila activa; y la terminal, que toma sus colores del tema), y también en los
selectores de tema de ⚙ mundos y ⚙ temas; /componentes sigue mostrando los de fábrica. Con un fondo propio, la página
sabe si el tema quedó claro u oscuro (las barras de desplazamiento, el selector de color).

Un **tema propio** tiene un nombre que no es de fábrica (minúsculas, números y guiones, hasta 24, empezando por una
letra) y un `base`, el de fábrica del que parte: es ese tema entero (sus colores y lo que `temas.css` le dice, como la
raya del ítem activo de riso) con lo que diga encima, y su «de fábrica» es el de su base. Se elige donde se elige un
tema (`[modos.<m>] tema`, `[mundos.<n>] tema`, ⚙ modos y ⚙ mundos) y está en la barra de temas de /componentes, con
sus colores. Mientras un modo o un mundo lo tenga puesto, no se borra.

Un tema, un color o una base que no se entienden son un error de la configuración; un color que se lee mal no: la
página lo avisa. Un modo o un mundo que nombra un tema que no hay no se deja escribir; si deja de haberlo después (uno
propio que se borró en la raíz desde otra máquina), la configuración se sigue leyendo, la página pone el del modo y
`telar doctor` lo dice.

En ⚙ → temas se eligen con clics. Arriba, los temas, cada uno con sus colores (los propios, después de los de fábrica):
el que se ve lleva un ojo, el que tiene colores propios un lápiz, y un clic elige cuál se cambia (de entrada, el que se
ve; «colores…», junto al tema de un mundo en ⚙ mundos o al de un modo en ⚙ modos, lleva directo). «ponerte <tema>» lo
pone en el modo puesto, a mano (como ⚙ modos › tema), y «nuevo tema…» arma uno propio: su nombre (los espacios y las
tildes se arreglan solos; uno de fábrica o uno que ya hay no se deja) y de cuál parte (de uno propio se copian también
sus colores). Debajo, la vista previa de ese tema (una barra, filas partidas por sus líneas, la fila activa, la
seleccionada y cada tinta), que queda arriba mientras se bajan sus colores, y cada color sobre el fondo de ese tema: los
fondos y las líneas, y después las tintas, cada uno con su nombre, lo que pinta, cómo se lee (de una letra, su peor
contraste sobre el fondo, las barras y la fila activa; de un fondo, el del texto sobre él; de las líneas, el suyo contra
el fondo) y el de fábrica al lado, con su cuadrado y su número. Para cambiarlo: el selector de color del navegador (la
muestra de la izquierda), un campo para escribir uno y, en las tintas, una paleta corta que combina con el tema (la de
fábrica primero, y tonos con nombre a la misma claridad de esa tinta: terracota, cobre, ámbar, oliva, salvia, agua,
pizarra, lavanda, malva, rosa viejo; para el texto y lo tenue, neutros con un matiz; en los de la noche, apagados). Un
clic en la paleta lo escribe al tiro, solo esa línea; con el selector y el campo se ve mientras se elige (en la vista
previa y, si es el tema que se ve, en toda la página), y se escribe al soltarlo o con ⏎. «volver» deja un color en el de
fábrica; «todo de fábrica», el tema entero (de uno de fábrica quita la tabla; de uno propio, sus colores: queda igual a
su base); «borrar tema» quita uno propio. Lo que se lee mal se avisa y se escribe igual: una letra bajo 4,5:1 sobre
alguno de sus fondos, o que se confunde con otra tinta con significado (o el tenue con el texto, o el acento con lo
tenue); un fondo que deja bajo 4,5:1 letras que sobre el de fábrica se leían bien (lo dice él, y cada letra que dejó
mal); el texto bajo 4,5:1 sobre la selección; una línea que casi no se ve. La fila lo dice en ese momento, en rojo o en
amarillo con su ícono, y al escribirlo un aviso lo repite.

**En la raíz, para todas las máquinas.** `[temas]` va también en `<raiz>/.telar/temas.toml` (la raíz de `raiz`, o de
`TELAR_RAIZ`), con la misma forma y solo tablas `[temas.<tema>]`. Se lee con la configuración: de fábrica, encima la raíz, y
encima los `[temas.<tema>]` de la configuración de la máquina, que pisan color por color (y la `base`), solo en esa
máquina; uno propio de la raíz se puede pisar en una máquina sin repetir su `base`. ⚙ temas escribe en la raíz: un color que
se cambia pasa a la raíz y sale de la configuración de la máquina si estaba (si no, la taparía); uno que vuelve al de
fábrica sale de los dos; un tema nuevo va a la raíz; «borrar tema» lo quita de los dos. Cada tema dice dónde vive («en
<carpeta>», con el nombre de la carpeta raíz, o «solo aquí», al lado de cada color propio, y en palabras bajo su nombre). Sin `raiz` en la configuración no hay
raíz, y todo queda en la de la máquina, como antes.

Lo escrito en la raíz se commitea solo, unos segundos después del último cambio (varios clics seguidos son un commit), y se
sube como `telar commit`: ese archivo y ningún otro, aunque el árbol tenga cambios de otros. Las otras máquinas lo ven cuando
integran lo de arriba (su próximo `telar commit`, o /sincronizar) y la página se vuelve a abrir. Un archivo de la raíz que no
se lee (un choque de git a medio resolver) no se aplica ni se escribe encima, y `telar doctor` lo dice.

`telar temas` dice dónde vive cada tema; `telar temas migrar` pasa los `[temas.*]` de la configuración de una máquina a
la raíz sin cambiar lo que se ve (lo que la raíz ya dice igual sale de la máquina; lo que dice distinto se queda en la máquina, y
se lista), con un respaldo de la configuración al lado (`config.toml.antes-de-temas-en-raiz-<fecha>`), y lo commitea y lo
sube (`--ver`, solo dice qué haría; `--local`, sin subir). Si la raíz de esa máquina está atrasada respecto de arriba, no
migra: hay que traerlo antes. `telar temas subir` commitea y sube el archivo ahora.

Lo mismo por la API, en [contratos.md](contratos.md) («`telar config --json`»): `GET /temas`, `PUT /temas/<nombre>`,
`PATCH /temas/<tema>` y `DELETE /temas/<tema>`; `telar config --json` dice los propios en `temas`.

## `[agentes]` — agentes residentes, cada uno en su carpeta

```toml
[agentes]
carpeta = "agentes"                  # relativa a la raíz: cada subcarpeta con un CLAUDE.md es un agente

[agentes.faro]                       # opcional, por carpeta
hilos = ["◌ guardia*"]               # hilos suyos además del que lleva su nombre y los vinculados a su carpeta
home = ["~/bin/faro-casa", "--json"] # una página propia: sus bloques van arriba de los que arma telar
```

Un agente residente es una carpeta con su `CLAUDE.md` (las que empiezan con `_` o `.`, como una
plantilla, no cuentan). Su nombre es el título del `README.md` de la carpeta. En la lista de hilos
van todos bajo la cabecera **AGENTES**, uno por línea, con su hilo de siempre y nada colgando: un agente no tiene
subhilos ([principios.md](principios.md), «El lugar»). Su **home** (su
casa) se abre con el ícono de la casa, que aparece al pasar el mouse por su fila (en el teléfono, en su ⋯). El home lo
arma telar (`telar vista agente:<carpeta>`): el primer párrafo de su `CLAUDE.md`, su bitácora
(`bitacora.md`, la entrada más nueva arriba) y el índice de su memoria (`memoria/MEMORY.md`), con
cada archivo para abrirlo. Un hilo vinculado a la carpeta del agente **arranca ahí**, aunque
`[agente] carpeta` diga otra cosa: así Claude carga el `CLAUDE.md` del agente (y los de las carpetas de
arriba) desde el comienzo.

El primero se arma con `telar agentes nuevo "Faro" [--para "…"]` (o **+ nuevo** en AGENTES, en la página): crea
su carpeta con `CLAUDE.md`, `agente.toml`, `README.md`, `bitacora.md` y `memoria/MEMORY.md`, y si falta escribe
`[agentes] carpeta`: `agentes` en la raíz o, si la raíz es el repositorio de un equipo (tiene
`.telar/equipo.yaml`), `~/agentes`, para que los agentes de cada persona no vayan al repositorio de todos.
Se crea donde viven los agentes: aquí, o en la máquina de `[agentes] en`, pidiéndoselo por el bus (como eliminar y
traer de vuelta); un `[agentes.<carpeta>] en = "aqui"` ya escrito en esta configuración lo deja aquí. Su carpeta queda
commiteada y subida (solo esa ruta), para que llegue a las otras copias del repositorio, y AGENTES lo muestra al tiro en
las dos máquinas. Si la otra máquina no responde, no se crea nada, ni allá ni aquí, y el error dice por qué: uno creado
aquí quedaría solo aquí, sin poder abrirlo ni encargarle nada.

**Su definición: `agente.toml`.** Al lado de su `CLAUDE.md`, opcional (sin él, todo es como se dice arriba).
`telar agentes` muestra lo que declara cada uno.

```toml
# agentes/faro/agente.toml
nombre = "Faro"                      # pisa el título del README: es el nombre de su hilo
para = "La lámpara y el turno de noche: encárgale lo que tenga que ver con la luz."
modelo = "opus"                      # el de su sesión (Claude Code: --model); un motor que no sabe elegirlo lo ignora
residente = false                    # el nodo no le abre la sesión solo cuando le llega algo (por defecto, true)
mundo = "personal"                   # el de [mundos] del que es: fuera de él no se ve (abajo)
fuera_de_su_mundo = "esconder"       # con otro mundo puesto: esconder (el de fábrica) o ver (abajo)
contexto = ["registro", "tablero"]   # los módulos que se le explican enteros al arrancar
```

`contexto` nombra módulos (como se llaman en `telar modulos`): los hilos de este agente reciben entero, al arrancar, lo
que cada uno les explica a los agentes, además de lo que `[agente] contexto_modulos` da a todos. De los demás les llega
una línea. Un nombre que no es de un módulo encendido se ignora; `telar doctor` lo avisa en la máquina donde vive el agente.

`modelo` va cada vez que se abre o se retoma su sesión, por el camino que sea, igual que los `argumentos`;
si `[agentes.<carpeta>] argumentos` ya trae `--model`, gana el de la máquina. `para` sale en su home, en
`telar agentes` y en `agente:<carpeta>`. Con `residente = false`, un mensaje que le llega espera en su casilla
hasta que alguien abra su hilo; un encargo (`--modo encargo`, un periódico) lo abre igual, con bus o sin él. `instrucciones`, `memoria`, `capacidades`,
`politica` y `lugar` se aceptan y se muestran, todavía sin uso. `mundo` dice de qué mundo de `[mundos]` es el agente,
con todo lo suyo: su hilo, los que cuelgan de él y lo que está en su carpeta (su memoria, sus registros). Le gana a la
ruta de su carpeta y a las etiquetas de su hilo, y viaja con la carpeta: vale en cada máquina que declare ese mundo (en
una que no, sin clasificar). Es para un agente privado, el de una parte de la vida que no se muestra en la otra: con
otro mundo puesto no sale en la barra, ni en ⌘K, ni entre los destinos de la instrucción, ni en la vista de agentes.
`fuera_de_su_mundo` dice qué pasa con él con otro mundo puesto: `esconder`, el de fábrica (como lo demás de otro mundo, no
sale en ninguna parte: ni él, ni sus hilos y los que cuelgan de ellos, ni lo que espera de él, ni lo que vive en su
carpeta; solo ⚙ modos y ⚙ mundos lo nombran, para configurarlo); o `ver` (él sale en todos los mundos, como uno sin
clasificar; lo demás suyo sigue siendo de su mundo). El `al-final` de antes ya no existe: se lee como `esconder`, sin
error, y `telar doctor` lo dice. Se elige en ⚙ mundos, en
la grilla de los agentes: escribe la línea en su agente.toml (el de fábrica la quita) y lo commitea y lo sube al rato,
solo ese archivo, para que valga en todas las máquinas. Un archivo con errores no apaga al agente:
lo que no se lee se ignora, y lo dicen `telar agentes` y `telar doctor`. Cambiarle el `nombre` cambia el de su
hilo y su casilla: el nodo sigue recogiendo lo que llegue con el de antes, y doctor avisa si su conversación
quedó anotada con el de antes o si hay mensajes esperando con él.

**Encargos.** A un residente no se le abre una sesión por tarea: `telar mensaje <agente> "…" --modo encargo` deja un encargo
(`encargo:e-…`) en la casilla de su hilo de siempre: si está libre se le avisa, si trabaja se lo entrega el gancho
`Stop` al terminar, y si no tiene sesión se abre retomando su conversación. El encargo queda `corriendo` cuando le
llega, el agente lo cierra con su resultado (y si termina el turno sin cerrarlo, se le recuerda una vez), y quien lo
pidió recibe el resultado o lo cancela.

**Presencia.** `residente` en su `agente.toml`: `siempre` (el nodo de su máquina lo mantiene abierto: lo abre al
arrancar y si se cerró, y `max_vivos` nunca lo cierra), `a-pedido` (el de siempre: se abre cuando le llega algo) o
`no` (lo que le llega espera; un encargo explícito lo abre igual). En la página, la conversación de un agente
`siempre` o `a-pedido` que está cerrado (o archivado) deja la caja de escribir: lo escrito va como mensaje, por el bus, y
su nodo lo abre con su conversación y se lo entrega (así se le escribe desde el teléfono sin «retomar» antes). Uno que
duerme (telar.dormir) no se despierta al abrirlo: lo despierta lo que se le escribe (le llega igual) o el ⏎ de su
modal.

**Rotar con relevo.** Si la conversación de un residente pasa de `[agentes] rotar_mb` (MB), al terminar un
turno con la casilla vacía telar le pide su **relevo**: que escriba en `<estado>/relevos/<carpeta>.md` en qué
estaba, qué queda y qué tiene que saber la siguiente. Al terminar ese turno, el nodo le teclea `/clear` (otra
conversación, en la misma ventana) y le dice que lea su relevo. Si se la abre en frío (un encargo, `telar
tejer`, `retomar`) con la conversación ya pasada del tope, empieza otra cuyo primer mensaje dice dónde está su
último relevo. Sin `rotar_mb`, no rota (telar.rotacion). El relevo y el peso de su conversación se ven en la
barra de la derecha de la página, al ver su hilo. Un proceso periódico con `agente = "<carpeta>"` y un
`mensaje` es un encargo.

**Sus argumentos.** Los del agente en esta máquina (permisos, herramientas, lo que se le prohíbe) van en
`[agentes.<carpeta>] argumentos`, y telar los pone cada vez que lo abre o lo retoma: un encargo, `telar tejer`, `retomar`,
al despertar, al rotar en frío, al revivir la sesión o al llegar de otra máquina; también en sus otros hilos (los
vinculados a su carpeta y sus hijos). Al abrirlo en otra máquina por ssh valen los de la configuración de allá: se le
preguntan a su telar (`telar agentes argumentos <hilo>`), y si no los dice, no lo abre. El proceso que ya corre se queda
con los que tenía al abrirse: `telar doctor` compara su línea de comando con lo configurado, avisa si le falta algo y da
la orden para relanzarlo con la misma conversación.

```toml
[agente]
max_vivos = 4                        # hilos vivos a la vez en esta máquina, si es un servidor (0: sin tope)

[agentes]
carpeta = "agentes"
rotar_mb = 8

[agentes.secretaria]
argumentos = ["--permission-mode", "acceptEdits"]
```

`max_vivos` cuenta las ventanas de la sesión del telar donde nadie mira esa sesión directo (un servidor: sus
hilos se miran desde otras máquinas); en el laptop, donde la sesión del telar es lo que la persona mira, no
cierra nada. Antes de abrir otro hilo (un periódico, un encargo), telar cierra los ociosos que nadie está
mirando, el más quieto primero y los residentes al final (todos los agentes con `residente = true`, no solo el
que se abre); su conversación queda en disco y se retoma cuando haga falta.

## `[bus]` — mensajes y estado entre varias máquinas

```toml
[bus]
url = "nats://<IP privada de la máquina que no se apaga>:4222"
token = "~/.config/telar/bus.token"   # tu secreto: el mismo archivo en todas tus máquinas
persona = "ana"                        # tu cuenta en el bus (por defecto, tu usuario del sistema)
maquina = "laptop"                     # cómo se llama esta en el bus (por defecto, su nombre de red)
administra = "ana"                     # quién corre el bus, si no eres tú (lo escribe `telar instalar --unirse`)
publicar = "condicionado"              # cómo publica el nodo sus hilos: condicionado (de fábrica) o simple
```

`publicar`: el nodo escribe el registro de sus hilos en el bus condicionado a la revisión que vio (telar.dueno), así
nunca hay dos máquinas dueñas del mismo hilo; `"simple"` es la escritura de antes, sin condición, por si la nueva falla
(igual no publica un hilo que el registro dice de otra máquina).

Con `[bus]`, cada máquina corre `telar nodo` (`servidor/telar-nodo.service` en Linux,
`servidor/telar-nodo.plist` en macOS) y la que no se apaga corre además el bus
(`servidor/telar-bus.service`, nats-server). `telar mensaje <hilo|agente> "…" --modo pedido` le escribe a cualquier
hilo, viva donde viva: el mensaje espera en su casilla hasta que lo recoja la máquina donde vive y entra
a la conversación por los ganchos del agente (`telar agente instalar`), sin teclearse. Un
encargo a un agente sale igual sin bus, por ssh si vive en otra máquina. El estado de cada hilo (máquina, atención) se publica y se escucha al instante.
Diseño: `docs/arquitectura.md`, «Entre máquinas: el bus».

El servidor del bus tiene **una cuenta por persona**: lo de una no lo ve otra. Alguien nuevo pide la suya
con `telar instalar --unirse` y quien administra la aprueba: en la página (⚙ personas) o con `telar bus
pedidos` y `telar bus aprobar ID`. Cada cuenta tiene un rol: el **dueño** es quien corre el bus; un
**admin** aprueba y rechaza pedidos, quita cuentas y cambia roles como él (salvo lo del dueño); un
**miembro** solo tiene su cuenta. `telar bus personas`, `quitar NOMBRE` y `rol NOMBRE admin|miembro` hacen el
resto, desde cualquier máquina del dueño o de un admin: se le piden al nodo de la máquina del bus, y el
servidor solo deja llegar ahí a esas cuentas (telar.personas). Recargan el bus solas. A mano, en la máquina
del bus, `telar bus persona NOMBRE` da una cuenta o una clave nueva (para ti, con tu `[bus] token`; para otra
persona genera un secreto que hay que pasarle), y después `systemctl --user reload telar-bus`. Sin `[bus]`, todo sigue en una sola máquina, como siempre.

## `[mensaje]` — los mensajes entre hilos: el que no dice su modo, y los frenos

```toml
[mensaje]
sin_modo    = "avisar"  # o "negar"
rondas      = 6         # idas y vueltas entre dos hilos sin ningún avance
presupuesto = 200       # mensajes de una cadena, aunque avance
por_hora    = 120       # mensajes que manda un hilo en una hora
pedido_abre_hilo = true # un pedido a proyecto:/idea:, o a una tarea suya, retoma o abre el hilo de esa unidad
```

Un mensaje entre hilos dice qué espera quien lo manda: `--modo aviso`, `pedido` o `encargo` ([contratos.md](contratos.md),
`telar mensaje`). `sin_modo` dice qué pasa con uno que no lo dice:

- `"avisar"` (el de fábrica): va como `pedido`, como siempre, y `telar mensaje` avisa por stderr que más adelante se
  niega. En la API, la respuesta trae `sin_modo` con ese aviso.
- `"negar"`: no se manda. Es a donde va telar: cámbialo cuando tus skills y tus programas ya digan el modo.

No toca lo que no lleva modo: lo que va a otra persona, lo que se deja escrito, un hilo nuevo, ni lo que escribe la
persona desde otra parte (`--tipo persona`).

`rondas`, `presupuesto` y `por_hora` son los frenos de una cadena de mensajes entre hilos ([arquitectura.md](arquitectura.md),
«Entre hilos de una misma persona»): enteros desde 1. Valen los de la máquina donde vive el hilo que manda.

`pedido_abre_hilo` (encendida de fábrica) dice qué pasa con un pedido o un encargo dirigido a la dirección de una unidad,
`proyecto:<ruta>` o `idea:<producto>/<id>`, o a la de una tarea suya (`tarea:T84`), desde un agente y sin `telar --abrir`:

- `true`: va al hilo de esa unidad, el que elige `telar.hilo_unidad`. Si está cerrado o archivado, el pedido lo retoma
  con su conversación, en la máquina donde vive. Si no tiene ninguno, aunque nunca haya tenido, se le abre uno con la
  regla de siempre: en la máquina donde corre la orden, de primer nivel y sin padre, con el primer mensaje de
  `[agente] proyecto` (o el de la idea) y el pedido después; un encargo le llega a su casilla en cuanto se abre. Un aviso
  no despierta a nadie: si la unidad tiene hilo, espera en su casilla; si no tiene, se niega y dice qué hacer. Los frenos
  de arriba siguen valiendo: lo que cortarían no abre nada. Un hilo aparte (`--nuevo`, `--escribir`) sigue pidiendo
  `--abrir`.

  Una tarea va al hilo de su unidad con esas mismas reglas, y lo que se manda lleva su contexto y queda en su historia. Su
  unidad es la idea de la que nació (`origen: idea:…`) o la del perfil que contiene la carpeta de su `proyecto` (de una que
  vive junto a lo suyo, la carpeta de lo que dice en `sobre`; de una casilla, la de su documento). Vale también en la página,
  al llevar una tarea a su hilo. No cambia una tarea sin proyecto, que abre un hilo del agente de `[agentes] sin_proyecto`
  y pide `--abrir`, ni una cuyo proyecto es la carpeta de un agente residente.
- `false`: como antes. Abrir el hilo de una unidad lo aprueba la persona (`telar --abrir mensaje …`), y lo que se le pide
  a un proyecto que nunca tuvo hilo, o a una tarea cuyo proyecto no tiene uno, va al agente de `[agentes] sin_proyecto`.

## `[equipo]` — que alguien de confianza vea tus tareas y te sugiera prioridades

```toml
[equipo]
tareas   = "~/vida/tareas"                  # una tarea por archivo con front-matter (T123.md)
todo     = "~/vida/bin/todo"                # el CLI que cambia la prioridad al aceptar
etiqueta = "equipo"                         # solo se comparten las tareas con esta etiqueta
puerto   = 8766
[equipo.personas]
beto     = "…"                              # `telar equipo token beto` da una llave
```

Se comparte solo el título, estado, prioridad, fecha, proyecto y `avance` de cada tarea etiquetada
(y las cerradas en los últimos 14 días). Nunca el cuerpo ni la historia. La página la sirve
`telar serve --equipo` (o sola, `telar equipo servir`), en la IP de Tailscale y en `[equipo] puerto`: es
**otra app** que tu API, en su propio puerto, así que con la llave de una persona no se alcanza ninguna de
tus rutas. Cada persona entra con su llave y puede solo leer y dejar una sugerencia o un pedido (uno cada
5 s). La bandeja la decides tú, desde tu API (`/equipo/bandeja`, `/equipo/{id}/aceptar|rechazar|existe`);
desde otra máquina, se le pide a la que tiene las tareas por el bus. En la página lo dice la configuración
(`/config`, campo `equipo`): `aqui` si esta máquina tiene `[equipo]`, o la de `[equipo] en = "<máquina>"` si la bandeja vive en otra. Ver `telar equipo --help`.

## `[modulos]` — lo que se instala de una vez

Lo de siempre es instalarlo de un catálogo: `telar modulos catalogo` muestra lo que hay (el oficial, el de tu
equipo, otros) y `telar modulos instalar <nombre>` lo baja en la versión que dice el catálogo; en la página, ⚙ →
módulos. Encenderlo o apagarlo sin desinstalarlo, `telar modulos activar|desactivar`. Escribir y publicar uno: la
skill `/modulos` y [modulos.md](modulos.md), que es también el formato del manifiesto y del catálogo
(`.telar/catalogo.toml`). Los catálogos que se leen, además del oficial y el de cada repo:

```toml
[catalogos]
oficial = true                                     # false: no leer el de telar
fuentes = ["https://example.org/.telar/catalogo.toml", "~/catalogos/mio.toml"]   # «sin revisar»
```

```toml
[modulos.nino34]
carpeta = "~/proyectos/nino34"     # una carpeta con modulo.toml
activo = false                     # opcional: instalado pero apagado
atajo = "⌥N"                       # opcional: el atajo de teclado de su pestaña
```

El atajo de la pestaña de un módulo instalado con `telar modulos` va en un `[modulos.<nombre>]` sin `carpeta`, con
solo `atajo`: ver [Atajos de las pestañas](#atajos-de-las-pestañas-atajo--w).

Un **módulo** es una carpeta que trae todo lo que una cosa necesita para estar en telar: una pestaña
del dashboard, una app del panel, procesos periódicos y lo que esos procesos dejan cada día. Sin
módulo, cada pieza se declara aparte (sus `[vistas]`, `periodicos.toml`) y en
dos máquinas; con módulo, la carpeta lo dice en su `modulo.toml` y la configuración solo la nombra.
Puede vivir en cualquier parte: dentro de otro proyecto, o en un repositorio propio.

```toml
# <carpeta>/modulo.toml
descripcion = "la temperatura del mar en Niño 3.4"

[vistas.pestana]             # una vista, con las claves de una [vistas.x] de la configuración
aparece = "pestana"
nombre = "niño 3.4"
comando = ["bin/nino34", "pagina"]

[vistas.apps]
aparece = "apps"
archivo = "dist/app.html"

[vistas.dia]                 # lo que el periódico deja por día
aparece = "dia"
carpeta = "~/.local/state/nino34"

[periodicos.bajar]           # como un proceso de periodicos.toml; corre en la carpeta del módulo
cuando = "30 7,15 * * *"
comando = "bin/nino34 bajar"
```

Todas las secciones son opcionales. Lo que aporta toma el nombre del módulo: la vista principal de un lugar, que lleva ese
lugar de clave (`[vistas.pestana]`, `[vistas.apps]`, `[vistas.hilos]`, `[vistas.dia]`), se llama `nino34` (la pestaña es
`bloque:nino34`); otra cualquiera, `<módulo>-<clave>`, y cada periódico, `<módulo>-<nombre>` (o `<módulo>` si se llama
igual). Las rutas relativas son de la carpeta del módulo. Lo que deja por día se lee donde corren los periódicos (`[periodicos] en`), porque es allá donde
lo escribe. Un nombre que ya está declarado a mano es un error: hay que elegir uno de los dos.

Se instala en **cada máquina que lo usa**: la que muestra la pestaña y la que corre los periódicos.
En esta, después de instalarlo o de cambiar su manifiesto, `telar periodicos aplicar` lo pone en el
crontab. Sus periódicos se ven en `telar periodicos` como los demás, pero no se escriben en
`periodicos.toml` ni se cambian con `editar`, `pausar` o `borrar`: se cambian en su `modulo.toml`.
`telar modulos` lista los instalados y lo que trae cada uno; ⚙ configuración, en la página, también.

### Órdenes y consultas de un módulo

```toml
[ordenes.vecinos]            # telar <modulo> vecinos …
descripcion = "las conexiones de un documento"
comando = ["bin/grafo", "vecinos"]
consulta = true              # también desde la página, la API y otra máquina

[instalar]                   # corre al instalarlo y al actualizarlo, en su carpeta
comando = ["python3", "-m", "venv", ".venv"]
```

Cada `[ordenes.<verbo>]` es una orden de telar: `telar <modulo> <verbo> [args…]` corre su `comando` con
los argumentos detrás, donde estás, con la terminal. Con `consulta = true` también se le pregunta sin
terminal: `GET /modulos/<modulo>/<verbo>?…` (los parámetros de la dirección le llegan como un objeto JSON
por la entrada, con `TELAR_CONSULTA=1`, y devuelve un objeto JSON; corre en la carpeta del módulo, hasta
30 s), y con `&maquina=<m>` la responde el telar de esa máquina, por el bus, con el módulo instalado allá.
Las dos reciben `TELAR_RAIZ`, `TELAR_REPOS` (los de `[repos]`, en JSON), `TELAR_MAQUINA`, `TELAR_MODULO` y
`TELAR_PERSONA` (la del entorno si ya viene, si no la de `[bus] persona`, o el usuario del sistema), y lo mismo los comandos que imprimen sus páginas
(el de su pestaña, también con `--item`, el de su app y el de su `[configurar]`) y sus periódicos. Una pestaña, una
app o un periódico declarado a mano (`[vistas]`, `periodicos.toml`) no los recibe: corre con
el entorno de telar.
Una consulta que no se puede hacer sale con 1 e imprime `{"error": "…", "codigo": 409}`: si el código es un 4xx (404
no está, 409 cambió desde que se leyó, 403 no te toca, 422 el pedido no sirve), quien la pidió recibe ese código y ese
texto (la API, el bus, la acción de un tipo de objeto); cualquier otra salida con error es una falla del módulo (502).
Un módulo corre aparte: si se cae, telar sigue. Lo que sí detiene a telar es un módulo declarado que no se puede
leer (su entrada en `[modulos]` está mal, su carpeta o su `modulo.toml` no están, el manifiesto está mal, o lo
que aporta choca con algo declarado a mano): la configuración es un error y las órdenes no arrancan. `telar doctor` arranca igual, sin él, y dice cuál es y por qué (una falla).

Un módulo también puede explicarles a los agentes cómo usarlo: `[contexto] texto = "…"`, hasta 600 caracteres. Al
arrancar, junto a lo que telar ya le dice (qué hilo es, su casilla), un agente recibe ese texto entero si la
configuración lo da a todos (`[agente] contexto_modulos`) o si lo pide su `agente.toml` (`contexto`). Si no, recibe una
línea: el nombre del módulo, su `descripcion` y `telar modulos contexto <nombre>`, que imprime el texto. Así sabe que el
módulo está, y lee el resto cuando le hace falta.

### Instalar un módulo desde un repositorio

```
telar modulos instalar https://github.com/alguien/telar-grafo   # o la carpeta de un repositorio git
telar modulos actualizar grafo                                  # git pull y su [instalar] de nuevo
telar modulos quitar grafo
```

`instalar` clona el repositorio en `~/.local/share/telar/modulos/<nombre>`, muestra lo que trae y, con tu
sí (`--si` para no preguntar), corre su `[instalar]` y lo anota en `modulos.toml`, al lado de la
configuración. Ese archivo es solo de `telar modulos`; la configuración la sigue escribiendo quien la
escribe, y un mismo nombre en los dos es un error. El nombre sale de `nombre` en el manifiesto, o del
repositorio sin `telar-` (`--nombre` lo cambia). `--enlazar` usa la carpeta donde está, sin copiarla,
para desarrollar un módulo, o para uno que vive dentro de otro repositorio.

Un módulo con periódicos no pide nada más: en la máquina donde corren (`[periodicos] en`), instalarlo,
actualizarlo, adoptarlo o quitarlo deja el crontab al día; en otra, telar dice que allá también hay que
instalarlo. Lo que el módulo necesita en la máquina (un programa en el PATH) lo declara `[requiere]
programas = ["uv"]`, y se mira antes de instalar.

Un módulo puede traer **tipos de objeto** (telar.objetos), que se ven y se actúan por su dirección como los de
fábrica (`telar objeto correo:1a2b`):

```toml
[objetos.correo]
ver = "correo-ver"         # una de sus [ordenes] con consulta = true: recibe {"id": …} y da el objeto
acciones = ["archivar"]    # otras consultas suyas: reciben {"id": …, más los parámetros}
esperando = "correo-esperan"   # opcional: otra consulta, los suyos que esperan a la persona (telar esperas)
listar = "correos"         # opcional: otra consulta, todos los suyos (telar objeto correo:)
editar = "correo-editar"   # opcional: la que guarda lo que la persona corrige de su `entregable` (abajo)
plural = "correos"         # opcional: cómo se llaman juntos en una lista (su fuente en telar buscar); sin él, el tipo
descripcion = "un correo"
```

El `ver` devuelve un objeto JSON con lo que tenga de `titulo`, `estado`, `resumen`, `campos`, `enlaces` y
`acciones`; telar pone la dirección. Un módulo no puede pisar un tipo de fábrica (tarea, hilo, proyecto,
archivo, agente, encargo, permiso, idea, mensaje…; tampoco `pendiente`, que es como se llamaba una casilla).

Sus **campos editables** (telar.campos, los que la página deja cambiar donde se ven) los declara el manifiesto, con la
forma de los de un arquetipo ([perfil.md](perfil.md), «Los campos que se cambian») y la consulta que escribe cada uno:

```toml
[objetos.correo.campos.carpeta]
tipo = "lista"
valores = ["entrada", "hecho", "esperando"]
escribir = "correo-mover"   # una de sus consultas: recibe {"id", "campo", "valor", "version"}
```

El valor de cada uno sale de `campos` de lo que da su `ver`, y la versión, de su `version`. telar revisa el valor contra
la declaración antes de pedírselo (422) y la consulta devuelve lo escrito: `{"valor", "antes", "version", "cambio"}`
(lo que falte, se deja vacío; un error, con su código, como cualquier consulta). Sin `escribir`, el campo se ve y no se
cambia. El commit, si hay uno, es del módulo.

**Lo que se entrega y se corrige donde se decide.** Si uno de sus objetos es el material de una decisión (un borrador), la persona
lo ve y lo corrige en la ventana de esa decisión. Para eso su `ver` da además `version` y `entregable`:

```json
{"titulo": "…", "version": "v7", "entregable": {
  "campos": [{"clave": "asunto", "nombre": "asunto", "valor": "…"}, {"clave": "cuerpo", "nombre": "cuerpo", "valor": "…", "largo": true}],
  "url": "https://…", "nota": "1 adjunto", "solo_lectura": ""}}
```

`largo`, el campo de varias líneas; `url`, dónde se abre lo de verdad; `solo_lectura`, por qué este no se edita aquí (trae
adjuntos, ya se envió), y entonces solo se lee. `editar` es una de sus consultas: recibe `{"id", "campos": {clave: valor},
"version", "por"}`, con solo los campos que cambiaron, y da `{"id", "version", "nota"}`, donde `id` es el de ahora si al editarlo
cambió (la decisión pasa a apuntar a ese). Si `version` ya no es la de hoy, un error con `codigo` 409, sin tocar nada. `por` lo
fija telar y es siempre `persona`: la consulta no va entre las `acciones` y un agente no la corre. La `version` tiene que cambiar
con cualquier cambio, lo haga quien lo haga: es lo que la persona aprueba ([contratos.md](contratos.md), «El material que se
corrige»). Sin `editar`, el entregable se ve y no se edita.

Con `esperando`, los objetos del módulo que esperan a la persona entran a `telar esperas` (y a `GET
/esperas`) junto a los de fábrica. La consulta recibe `{}` y devuelve `{"esperas": [{"id", "clase", "desde",
"titulo", "resumen", "enlaces", "campos"}]}`: telar pone la dirección (`correo:<id>`) y el tipo, y sin `clase` usa el
nombre del tipo. `desde` es una fecha o fecha y hora ISO; `enlaces`, direcciones. Lo que no trae `id` se deja fuera,
y si la respuesta no tiene esa forma, o la consulta falla, la bandeja lo dice en `fallas` y muestra lo demás (la forma
entera, en [contratos.md](contratos.md), «telar esperas --json»).

Cada una trae además la **forma común de una decisión**, arriba (o en `campos`, de donde telar la sube): `opciones`
(`[{id, texto, nota}]`; sin `nota`, su `accion`), `recomendada` (el `id` de una de ellas), `libre` (si se contesta con
texto; de fábrica sí), `destraba` (qué sigue al contestarla), `vence` (fecha, o fecha y hora) y `sobre` (la dirección de
lo que se decide). Para que se conteste con el verbo de toda decisión (`telar contestar`, `POST
/objetos/<dir>/contestar`), el tipo declara entre sus `acciones` una `contestar`, que recibe `{"id", "opcion", "texto",
"version", "por"}` (`por`: `persona`, o `hilo:<nombre>` si contesta un agente: puede negarse a lo que solo la persona
contesta; lo fija telar, nunca los parámetros de quien llama: [contratos.md](contratos.md), «De dónde sale `por`») y
puede devolver `dice` (lo que pasó, en una línea) y `a` (a quién le llega). Sin ella, con una `responder`
(la de antes: `{"id", "opcion"}` o `{"id", "texto"}`, y `version`); sin ninguna, no se contesta (404).

Con `listar`, el tipo da la lista de los suyos: `telar objeto correo:` y `GET /objetos/correo:`. La consulta
recibe `{"tipo": "correo"}` (así una misma orden puede servir a varios tipos del módulo) y devuelve `{"objetos": [{"id",
"titulo", "estado", "resumen", "campos", "enlaces", "acciones", "version"}], "fallas": ["…"]}`, cada objeto con lo que
tenga de lo que da su `ver`: telar pone la dirección (`correo:<id>`) y el tipo, y sin `acciones`, las del tipo.
`fallas` es opcional (lo que el módulo no pudo leer); lo que no trae `id` o no tiene la forma de un objeto se deja
fuera y se suma ahí. Si la respuesta no tiene esa forma, es una falla del módulo (502). Sin `listar`, el tipo dice que
no lista (404). La forma entera, en [contratos.md](contratos.md), «telar objeto».

Un tipo que lista es además una fuente de `telar buscar` y de la búsqueda de Todo (`objeto:<tipo>`, con su `plural` de
nombre): sus objetos calzan por título, id y resumen, y `campos.ruta` dice dónde viven. Si un objeto vive en un
archivo, que lo diga para que caiga en su mundo: `campos.ruta_abs` (la ruta absoluta; con ella, el objeto *es* ese
documento, y un clic en Todo lo abre en el visor) o `campos.archivo` (una dirección `archivo:<ruta>`, y se abre por su
dirección). Lo de cada fuente, en [contratos.md](contratos.md), «telar buscar --json».

### Lo que pide un módulo

```toml
[permisos]                       # lo que pide fuera de su carpeta
leer = ["~/datos/oceano"]        # rutas que lee
escribir = ["~/.local/state/nino34"]
red = ["psl.noaa.gov"]           # los sitios a los que se conecta; true: cualquiera; false o nada: ninguno
ordenes = ["mensaje", "tipo tarea"]   # las órdenes de telar que corre («telar mensaje» vale igual)
```

`telar modulos instalar` lo muestra antes de preguntar («pide: leer ~/datos/oceano; red: psl.noaa.gov; …»),
`telar modulos` lo lista (y `--json`, en `permisos`), y `actualizar` dice si cambió desde lo que se vio al instalarlo
(o en la actualización anterior: queda anotado en `modulos.toml`, también para uno `--enlazar`). Lo que se lee igual
es lo mismo: las rutas en otro orden, o `red = []` y `red = false`. Un carácter de control en lo que pide (un ESC) se
muestra escapado, para que no borre la línea antes del sí.
**telar todavía no lo hace cumplir**: un módulo corre con los permisos de quien lo instaló, lo declare o no, y la
instalación lo dice. Es el primer paso de los permisos ([propuestas/permisos.md](propuestas/permisos.md)): que
quien instala sepa lo que el autor dice que el módulo hace. Sin la tabla, el módulo «no dice qué pide», que no es
lo mismo que no pedir nada (`[permisos]` vacía). Una clave que esta versión no entiende no impide instalarlo: se
muestra tal cual, como no entendida. Un telar anterior a esta tabla no la conoce y no lee el módulo que la trae
(como con cualquier sección nueva del manifiesto).

`telar modulos adoptar <nombre>` pasa uno declarado a mano en la configuración (`[modulos.<nombre>]`) a
`modulos.toml`, enlazado a su carpeta: saca su bloque de la configuración (que queda respaldada al lado) y
desde ahí se actualiza y se quita como los demás.

## `[decisiones]` — a quién se le pide registrar una

```toml
[decisiones]
registrar = "agente:archivo"      # o "hilo:<nombre>"
registrar_ayuda = "si cambia una regla que otros van a seguir"   # opcional: cuándo conviene, junto a la casilla
```

Una decisión contestada queda en la historia de su tarea. Algunas merecen además una entrada en un registro, y cuál lo
merece lo dice la persona. Con `registrar`, la ventana «Contestar» muestra una casilla, «registrar»: si ella la marca,
telar le manda a ese agente o hilo un pedido con la decisión, la respuesta y la tarea, para que cree la entrada. telar no
escribe en ningún registro, y una sin marcar nunca entra. Sin esta tabla no hay casilla. En la CLI, `telar contestar …
--registrar`; sin la tabla, 422.

Las decisiones que esperan a la persona viven en los repositorios: [`.telar/preguntas.yaml`](#telarpreguntasyaml--dónde-viven-las-decisiones-y-sus-criterios).

## `[dashboard]` — qué pestañas se ven y en qué orden

```toml
[dashboard]
orden = ["tactica", "decisiones", "revisar", "bloque:correo", "calendario"]
ocultas = ["periodicos"]
```

Las pestañas son las filas del grupo DASHBOARD, arriba en la barra de la izquierda de la página. Lo escribe
⚙ configuración (✓ para mostrar u ocultar, ↑↓ para mover), o `telar config --pestanas
"tactica,decisiones,revisar,-periodicos"` (con «-», oculta). Las que `orden` no nombra: una de fábrica (como `todo`, que
llegó después) va junto a su vecina de siempre, tras la que la precede (`revisar`, tras `tactica`), o primera si no la precede ninguna; la de un módulo o
un proveedor va al final, en su orden: así la de un módulo nuevo aparece sola. ⚙ guarda la lista entera, así que eso
solo pasa con lo que llegó después de guardarla o con una lista escrita a mano. Las claves: `todo`, `tactica`,
`decisiones`, `revisar` (tareas), `proyectos`, `calendario`, `bloque:<clave>` para cada bloque y
`pestana:<nombre>` para la de un proveedor. Esto vale para todos
los modos: una oculta no se ve en ninguno, y este orden es el de un modo que las ve todas; cuáles ve cada modo, y en qué
orden si las nombra, lo dice su `filas` (ver `[modos]`, y ⚙ modos › pestañas). Los periódicos y
los mensajes entre agentes ya no son pestañas: están en ⚙ configuración (teclas `o` y `c`), y `periodicos` y
`correo` en `orden` u `ocultas` se ignoran. La pestaña del plan se sacó (18-nov-2026), y «te esperan» y «ahora»
también (3-dic-2026: lo que espera se ve y se contesta en táctica, y lo del bloque en curso se despliega en su Ahora):
`plan`, `esperas` y `ahora` en `orden`, en `ocultas` o en las `filas` de un modo tampoco cuentan (un modo que solo nombraba esa las ve todas, como sin `filas`), y `telar doctor` avisa para
que se borren.

Dos pestañas con el mismo título se confunden: la de un módulo que se llama como una de fábrica («decisiones») lleva además
de dónde viene («decisiones · registro»), y `telar doctor` lo avisa. La de fábrica se queda con el nombre, también en la
dirección (`/pestana/decisiones/`); la del módulo se abre con el nombre del módulo.

### Atajos de las pestañas: `atajo = "⌥W"`

Una pestaña del dashboard puede tener un atajo de teclado que la abre desde cualquier lugar de la página: con el foco
en la terminal de un hilo, en un campo de texto o en nada. Se declara con `atajo` en la tabla donde vive la pestaña:

```toml
[vistas.correo]
aparece = "pestana"
comando = ["/ruta/a/mi-correo", "--json"]
atajo = "⌥E"

[proveedores.lecturas]     # la pestaña de un proveedor (pestana = "leer")
pestana = "leer"
atajo = "⌥R"

[modulos.whatsapp]         # la pestaña de un módulo instalado con telar modulos: sin carpeta, solo lo ajusta
atajo = "⌥W"
```

El atajo son los modificadores (⌃ ⌥ ⇧ ⌘, en cualquier orden) y una letra o un número: `"⌥W"`, `"⌥⇧R"`, `"⌃3"`. La
página mira la tecla, no lo que escribe (en macOS ⌥W escribe «∑»), y se la come: ni la terminal ni el campo la
reciben. Lo dice el globo de su fila en la barra («whatsapp · ⌥W») y ⌘K; a la derecha de la fila no va nada. Abre la
pestaña aunque el modo puesto no la muestre; si la pestaña no existe (un módulo que no está), no hace nada.

`telar doctor` falla, y la página no lo escucha, con:

- un atajo **sin modificador** (`"w"` o `"⇧W"`): una tecla sola nunca abre nada. Las pestañas perdieron su letra
  (1-dic-2026) porque una tecla suelta cambiaba de pantalla sin querer;
- uno que **el navegador se guarda**: ⌘W, ⌘T, ⌘N, ⌘Q, ⌘L, ⌘R (y ⇧⌘W, ⇧⌘T, ⇧⌘N). La página nunca lo recibe;
- uno que **ya es de telar**: ⌥B (las notas del hilo), ⌥T, ⌥L y ⌥C (las vistas de un hilo), ⌥H (la barra de mensaje), ⌘K (el buscador), ⌘M
  (los mundos), ⌥M (los modos), ⌥⇧F y ⌥⇧M (foco y el modo siguiente) y ⌥⇧ con un número (los modos);
- **el mismo en dos pestañas**: vale el primero.

Un `[modulos.<nombre>]` sin `carpeta`, con solo `atajo` (o `activo`), no declara un módulo: ajusta el que instaló
`telar modulos` con ese nombre, que vive en `modulos.toml` y que telar reescribe al actualizarlo. Si no hay ninguno
instalado, no hace nada y `telar doctor` lo dice.

Lo que telar escribe en la configuración (la página, `telar config`, la mudanza del socket) se revisa antes como lo lee
al cargar: con `modulos.toml` al lado. Un ajuste de uno que no está instalado no se agrega; si ya estaba (el módulo se
desinstaló después), no impide escribir lo demás.

### ⚙ proyectos — todo lo de la pantalla de proyectos, junto

Lo que decide cómo se ve la pantalla de proyectos y qué hace se cambia en una sola sección de ⚙, con cinco pestañas:

| pestaña | qué | dónde queda |
|---|---|---|
| tipos | qué unidades van juntas, su nombre, su ícono, cómo se muestran y sus carpetas | `[dashboard.listas]` |
| columnas | de cada lista, sus columnas, su orden y por qué se agrupa | `[dashboard.columnas]` y `[dashboard.agrupar]` |
| filtros | de cada lista, los filtros de su barra y su orden | `[dashboard.filtros]` |
| campos | los de cada carpeta, por repositorio: agregar uno, cambiarlo y quitarlo | el `.telar/perfil.yaml` de ese repositorio ([perfil.md](perfil.md), «Declararlos sin abrir el perfil») |
| agente | lo que se le dice al abrir un proyecto | `[agente] proyecto`, en esta máquina |

Las columnas, la agrupación y los filtros se eligen también en la pantalla misma, con sus íconos: es el mismo ajuste, visto
desde los dos lados. Antes los tipos eran una sección propia de ⚙ y lo del agente estaba en ⚙ agente. Las líneas
`proyectos`, `negocios`, `iniciativas` y `agrupar_iniciativas` de un modo (la forma de antes) ya no están en ⚙ modos: si
queda alguna, la muestra la pestaña tipos, donde se quita. Los mundos tienen su propia sección, porque acotan
también los hilos, los agentes, las tareas y el calendario.

En la pestaña **campos** cada carpeta va con su ruta, cuántas unidades tiene y el ícono del tipo en que sale, así que se
encuentra sin saber cómo se llama en el perfil. El «+» de su fila agrega un campo: `estado` y `plazo` en un clic, el estado con
los valores de otra carpeta del mismo repositorio, o uno con el nombre y el tipo que se digan. Un clic en un campo lo abre, y
ahí se cambia su nombre, si es obligatorio, dónde vive y sus valores (ordenarlos, agregar, quitar, renombrar y, en un estado,
qué quiere decir cada uno). Renombrar un valor deja el de antes como sinónimo: lo ya escrito se sigue leyendo. Quitar un campo
dice antes cuántos documentos lo dicen, y no los toca. Lo que no se cambia ahí lleva un candado con su porqué. Al cambiar algo,
el aviso dice en qué repositorio quedó. La pantalla de proyectos, si está abierta, se relee sola.

### `[dashboard.listas]` — los tipos de la pantalla de proyectos

```toml
# <raiz>/.telar/dashboard.toml
[dashboard.listas.ventas]
nombre = "ventas"           # el de su pestaña; hasta 40 letras, y no «ninguna»
icono = "etiqueta"          # uno de los de la página; sin decirlo, el de su forma
forma = "negocios"          # cómo se muestra: proyectos (por estado y plazo), negocios (por etapa), iniciativas (por programa)
                            #   o productos (por tipo de producto: lo que se vende, .telar/productos.yaml)
carpetas = ["equipo/tratos/*/"]
```

Qué va en cada pestaña de la pantalla de proyectos. Lo escribe la página, en **⚙ proyectos**, todo con clics: crear un tipo,
cambiarle el nombre, elegir su ícono de una grilla con buscador, decir cómo se muestra, marcar sus carpetas, correr su
pestaña y borrarlo. El orden en el archivo es el de las pestañas, y la clave (`ventas`) sale del nombre al crearlo y no
cambia después.

Una **carpeta** es la ruta de un arquetipo de cualquier repositorio ([perfil.md](perfil.md)), relativa a la raíz. Un tipo
puede tener varias; una carpeta es de un solo tipo, o de ninguno: entonces sus unidades no salen en la pantalla (siguen en
⌘K y en su ficha). Los programas (`programa: true`) no se asignan: juntan proyectos.

**La excepción.** Una unidad puede ser de otro tipo que el de su carpeta, y lo dice en el frontmatter de su documento:

```yaml
lista: ventas     # la clave de un tipo, o su nombre; «ninguna»: no se lista
```

Es un campo más («tipo»), en toda unidad: se cambia en su detalle o en su columna, que se suma con el ícono «columnas». Si
nombra un tipo que no existe, va en el de su carpeta. En una unidad que pasa a un tipo que se muestra como las iniciativas,
el vocabulario de `[iniciativas]` no se ofrece en su estado: lo tienen los arquetipos de las carpetas de ese tipo.

Van en la raíz, en el mismo archivo que las columnas (abajo), y se commitean y se suben igual: valen en todas las máquinas.
Si la configuración de una máquina declara `[dashboard.listas]`, tapa a los de la raíz, enteros, solo en ella. Un telar de
una versión anterior no conoce esta tabla: no lee ese archivo, y muestra las columnas de fábrica hasta actualizarse.

**Sin declarar ninguno** vale la forma de antes, los ajustes `proyectos`, `negocios` e `iniciativas` de cada modo (nombres de
arquetipos, separados por coma); sin ellos, hay un solo tipo con todas las unidades. En los dos casos, las fichas de los
productos (los arquetipos que declara `.telar/productos.yaml`, [perfil.md](perfil.md), «Productos») van en un tipo más,
«productos» (forma `productos`), y en ningún otro, aunque un modo nombre su arquetipo. El
primer cambio en ⚙ proyectos deja escrito lo que se veía, y desde entonces los modos no se leen para esto: qué se ve lo
acotan el tipo y el mundo. `telar doctor` avisa mientras un modo los diga; `telar proyectos --migrar` muestra los tipos que
quedarían y las líneas que salen de los modos, y con `--si` lo hace, con una copia de la configuración al lado
(`config.toml.antes-de-tipos-<fecha>`). En otra máquina de la misma raíz, donde los tipos ya llegaron, solo saca las líneas.

### `[dashboard.columnas]` — las columnas de las listas de proyectos

```toml
[dashboard.columnas]
proyectos = ["campo:gestor", "plazo"]                  # la lista, junto al detalle
proyectos_tabla = ["estado", "plazo", "area", "hilo"]  # la tabla extendida (▦)
comercial = ["nombre", "monto", "moneda", "etapa"]     # los tipos que se muestran como negocios
interno = ["nombre", "estado", "dueno", "pendientes"]  # los que se muestran como iniciativas
productos = ["campo:estado", "usan", "ideas"]           # los que se muestran como productos, en su lista
productos_tabla = ["tipo-producto", "repositorios"]    # y en su tabla (▦)

[dashboard.columnas.tipos.experimentos]                 # un tipo con las suyas: no usa las de su forma
lista = ["estado", "campo:repositorio", "campo:publico"]
tabla = ["estado", "campo:repositorio"]                 # la de su tabla (▦), si su forma la tiene
```

Qué columnas lleva cada fila de proyectos, y en qué orden. Son de la forma: dos tipos que se muestran igual las comparten,
salvo un tipo que tiene las suyas (abajo, «Las de un tipo»).
Lo escribe la página: el ícono «columnas» en la barra de la pantalla abre un menú con las que se ven, marcadas y en su orden (un clic en una la mueve un lugar o la quita), y
después las demás (un clic la suma al final); «las de fábrica» borra la línea. Cada cambio se guarda al tiro, en la raíz
(abajo), así que las columnas son las mismas en todas las máquinas. La lista y la tabla eligen cada una las suyas, del
mismo catálogo; una lista que no está lleva las de fábrica (las de siempre, antes del nombre los campos que su
declaración pone ahí, `columna: antes`, y al final los que pone después, `columna: despues`), y una vacía (`[]`),
ninguna. En el menú, el nombre es una fila más de las que se
ven: se mueve como las otras (no se quita), y lo que queda arriba de él va antes del nombre:
`proyectos = ["campo:codigo", "nombre", "plazo"]`.

**En la raíz, para todas las máquinas.** Qué columnas se ven no depende de la máquina que sirve la página: las que se
eligen en el laptop tienen que estar en el teléfono, que mira la del servidor. Por eso van en `<raiz>/.telar/dashboard.toml`
(la raíz de `raiz`, o de `TELAR_RAIZ`), con la misma forma; ahí solo van esta tabla, la de los tipos,
`[dashboard.agrupar]` y `[dashboard.filtros]`. Se leen con la configuración: de fábrica,
encima las de la raíz, y encima las de la configuración de la máquina, que pisan lista por lista, solo en esa máquina. El
menú escribe en la raíz y saca la lista de la configuración de la máquina si estaba (si no, la taparía): lo que se eligió
antes de que existiera este archivo pasa a la raíz la próxima vez que se cambia esa lista. Lo escrito se commitea solo,
unos segundos después del último cambio (varios clics seguidos son un commit, que dice qué lista cambió: «columnas: la
tabla de proyectos»), y se sube como `telar commit`: ese archivo y ningún otro. Las otras máquinas lo ven cuando integran
lo de arriba (su próximo `telar commit`, o /sincronizar) y se vuelve a entrar a la pantalla. Un archivo de la raíz que no
se lee no se aplica ni se escribe encima, y `telar doctor` lo dice, como también una lista que quedó solo en esta máquina.
Sin `raiz` no hay raíz, y todo queda en la configuración de la máquina.

**Cuáles se cambian ahí mismo.** Una columna cuyo valor sale del documento de la unidad y es un campo se cambia en su
celda, en la lista, en la tabla y en las otras subvistas, con el editor del detalle: un clic en ella lo abre. El
detalle lo abre solo el nombre, que es un enlace: un clic al lado de una celda no abre nada. En el teléfono, donde no se
apunta fino, lo abre toda la fila menos sus columnas y su ⋯. Vacía, dice qué falta («sin área»). Las demás solo se leen, y su globo, o un clic, dice de
dónde salen («lo dice el PMO: se cambia allá»).

| columna | de dónde sale | se cambia en su celda |
|---|---|---|
| `area` | el `area:` de su documento | si su perfil tiene `areas` (son ese campo) o lo declara, y no lo manda otra fuente |
| `campo:prioridad` | el `prioridad:` de su documento ([perfil.md](perfil.md), «La prioridad») | sí, salvo que su perfil la apague o la mande otra fuente |
| `estado` (interno) | el `estado:` de su ficha, con el vocabulario de `[iniciativas]` | sí, si no lo manda otra fuente |
| `estado`, `plazo` (proyectos), `plazo` (comercial, interno) | lo propio de su documento o, sin eso, su fuente | si su perfil lo declara y no lo manda otra fuente |
| `responsable`, `dueno` | su documento | si su perfil lo declara y no lo manda otra fuente |
| `campo:<clave>` | lo que declara el perfil | sí, salvo los que llevan `manda` o salen de la ruta |
| `programa` (interno) | el valor con que se agrupan | si su perfil lo declara (entonces es `campo:programa`) |
| `etapa` (proyectos) | el campo `etapa` de su perfil o, si no lo declara, su fuente de fechas | si su perfil lo declara y no lo manda otra fuente |
| `inicio`, `avance`, `aviso` (proyectos) | su fuente de fechas: el gestor de proyectos, su cronograma | no: lo que pasó sin cerrar se cierra en esa fuente |
| `proximo`, `reunion`, `clase` | su cronograma o su calendario de cursos | no |
| `etapa`, `monto`, `moneda`, `probabilidad`, `actividad`, `cierre`, `crm`, `organizacion`, `creado`, `perdida` (comercial) | las filas que su CRM deja en su ficha | no: el programa que las trae las volvería a escribir. Quien las lleva a mano las declara como campo |
| `pendientes`, `tocado`, `hilo`, `tipo` | los cuenta o los sabe telar | no |
| `tipo-producto`, `usan`, `ideas`, `repositorios`, `producto:<clave>` (productos) | `telar productos`: su tipo, cuántas unidades lo nombran en un campo `referencia`, sus ideas abiertas, sus repositorios y lo que muestra su declaración | no: se cambian en su ficha, en lo que lo nombra o en `.telar/productos.yaml` |

| clave | qué dice | de fábrica en |
|---|---|---|
| `campo:prioridad` | su prioridad, con su señal y en palabras; en la lista ya va en la primera ranura de la fila | tabla (también la de productos) |
| `estado` | el estado efectivo (a mano, por su plazo o por su documento); se cambia si el arquetipo declara `estado` | tabla |
| `responsable` | quién lo lleva: el primer campo de persona que declara (`responsable`, `dueno`, `gestor`) | tabla |
| `etapa` | la etapa de su plazo, en palabras; si el arquetipo declara un campo `etapa`, ese, que se cambia en su celda | tabla |
| `inicio` | cuándo partió (o parte) | tabla |
| `plazo` | el fin, lo que venció o cuándo parte; se cambia si el arquetipo declara `plazo` | lista y tabla |
| `proximo` | lo que viene: en una capacitación (tiene una clase por venir), la próxima clase y quién la dicta («mañana 11:00 · Ana»); si no, la próxima reunión («hoy», «jue 4», «en 12d»), con su título en el globo | tabla |
| `reunion` | la próxima reunión con el cliente: el próximo día de su cronograma (un `evento` de `telar fechas`, ligado por estar en su documento) que no está hecho ni cancelado | |
| `clase` | la próxima clase (una `sesion` de `telar fechas`: un calendario de cursos, ligado al proyecto por su mapa) y quién la dicta; sin las canceladas | |
| `area` | el área de su documento (`area:`): es el campo `area` ([perfil.md](perfil.md), «Las `areas`») | tabla |
| `aviso` | lo que no cuadra: lo que dice su fuente (en la lista ya es un ícono) y cuántas de sus fechas pasaron sin que nadie las cerrara («3 pasadas sin cerrar», tenue; cuáles, en su detalle; en la lista, solo en el globo de la fila: un ícono que casi todas llevan no avisa nada). Solo en la tabla | tabla |
| `pendientes` | cuántos pendientes: sus tareas y las casillas de su documento | lista y tabla |
| `avance` | cuánto avanzó, según su fuente | |
| `tocado` | cuándo se tocó su carpeta | |
| `hilo` | su hilo, tenue si duerme | |
| `tipo` | su arquetipo (se lee «arquetipo»; su tipo, `campo:lista`) | |
| `nombre` | no es una columna: el lugar del nombre. Las que van antes de él se ven antes del nombre (un código, alineado; sin valor, en blanco). Sin él, el nombre va primero | |
| `campo:<clave>` | cada campo que declara el perfil para sus arquetipos (`campos` de su arquetipo en el perfil: [perfil.md](perfil.md), «Los campos que se cambian»), menos el estado, el plazo y el área, que son columnas propias: se cambia en su celda, con el mismo editor del detalle. Una `referencia` (`campo:programa`, el programa de cada uno) muestra el nombre de lo que apunta y guarda su clave | |

Lo fijo de una fila no es columna: en la lista, la señal de su prioridad, el círculo de su fase, el ícono de su etapa, el cliente y el nombre, el
ícono de lo que no cuadra y el ⋯; en la tabla, el círculo, el nombre y el ⋯. Cada columna mide lo de su valor más largo
(el de la declaración de un campo, el de su vocabulario, o el más largo que hay, con un tope); lo que no cabe se corta
con «…», entero en su globo, y el nombre se lleva lo que sobra. En la lista angosta ceden primero las elegidas y al
final el plazo; el nombre, nunca. Una clave que la página no conoce (un campo que ya nadie declara) se salta. En la
tabla, el nombre de una columna ordena si ordena en la lista (la prioridad, el estado, la etapa, el plazo y los pendientes) y también
lo que viene (`proximo`, `reunion`, `clase`: lo más cercano arriba). Lo que viene sale de la misma lectura de `telar
fechas` que los plazos, una vez por pedido (`proximos` en `GET /proyectos`); el calendario no está ligado a los
proyectos, así que una reunión es lo que su cronograma fecha en un día.

**Comercial e interno** tienen el mismo menú, en su barra, con su propio catálogo y su clave (`comercial`, `interno`); no
tienen tabla extendida. De fábrica se ven como siempre: ni lo que un campo pone antes del nombre (`columna: antes`) va
ahí hasta que se elige. Lo fijo de sus filas tampoco es columna: la prioridad, el círculo (en comercial, la etapa; en interno, el estado), el cliente,
el nombre (en interno, con su próximo paso) y el ⋯.

| clave | qué dice | de fábrica en |
|---|---|---|
| `tocado` | comercial: cuándo se tocó su carpeta («hace 3d»), como siempre; interno: como en proyectos | comercial |
| `pendientes` | cuántos pendientes | comercial e interno |
| `etapa` | comercial: la etapa en su CRM, de la fila «Etapa» (o «Etapa en el CRM») de su ficha | |
| `monto`, `moneda` | comercial: lo que vale y en qué, de la fila «Monto» («4.780 CLF», «UF 990») o «Moneda» | |
| `probabilidad` | comercial: la fila «Probabilidad» (un número, con su %) | |
| `dueno` | comercial: quién lo lleva, el campo de persona que declara su perfil (se cambia ahí) o la fila «Dueño» o «Dueño comercial»; interno: mi papel («lo llevo») o quién la lleva, como siempre, que se cambia si su arquetipo lo declara | interno |
| `actividad`, `cierre` | comercial: la «Última actividad» y el «Cierre esperado» (o «Fecha de cierre esperada») | |
| `crm`, `organizacion`, `creado`, `perdida` | comercial: «Estado en el CRM», «Organización», «Creado» y «Razón de pérdida», si algún negocio las trae | |
| `plazo` | comercial: como en proyectos; interno: el suyo, que se cambia si su arquetipo lo declara, como siempre | interno |
| `estado` | interno: su estado en palabras, con su círculo; un clic lo cambia, como el de la izquierda | |
| `programa` | interno: el valor con que las agrupa su modo (`agrupar_iniciativas`), con el nombre de su programa; si el perfil lo declara como campo, es `campo:programa`, que se cambia en su celda | |
| `area`, `hilo`, `tipo`, `campo:<clave>` | como en proyectos (en interno, sin el campo de quién la lleva: ya es `dueno`) | |

Lo de comercial que viene de su CRM se lee de las tablas de su documento, la de campos o la que deja ahí un script que
lo trae de su CRM, por el nombre de la fila (sin tildes, mayúsculas ni negritas; si una fila está en dos tablas, la de
más abajo): `telar proyectos --json` lo trae en `filas`. Agrupar y columnas conviven: el campo por el
que se agrupa, como columna, repite en cada fila el de su sección, y cambiarlo ahí la lleva a la sección del otro.

Va por lista y no por modo: estrategia y todo ven las mismas columnas. Si un día hace falta que un modo vea otras, irá
en su fila de `[modos]`.

### `[dashboard.agrupar]` — agrupar por un campo

```toml
[dashboard.agrupar]
proyectos = "campo:area"          # la lista
proyectos_tabla = "campo:gestor"  # la tabla extendida (▦)
comercial = "campo:gestor"        # los negocios
interno = "nada"                  # las iniciativas: todas juntas, aunque su modo las agrupe
productos = "campo:responsable"   # los productos (y productos_tabla, su tabla)
```

Sirve para cualquier campo que declare el perfil ([perfil.md](perfil.md)) y que se elija entre valores: una lista, una
persona o una referencia. El área, el programa y quién lo lleva son eso, y ninguno tiene algo propio. Con `[mundos]`, también
`"mundo"`: el de cada unidad, por su carpeta. El estado y el plazo no están: son las secciones de siempre y un orden. El
tipo tampoco: es la pestaña.

**Agrupar.** El ícono «agrupar», junto al de las columnas, parte la lista en una sección por valor: en el orden de la
declaración (las personas, quien mira primero y después por cuántas), y al final las que no dicen nada. Dentro de cada
una, el orden de siempre. La primera opción del menú es como va sin elegir nada: los proyectos por estado, los negocios por
etapa, los productos por su tipo de producto y las iniciativas como dice `agrupar_iniciativas`. Por un programa, las iniciativas se agrupan igual que con su modo,
con la que las encabeza.

Se guarda como las columnas, por lista y en la raíz, y una máquina puede pisarlo en su configuración. Un campo que el
perfil deja de declarar no agrupa: la lista vuelve a lo de siempre. Una máquina con un telar anterior a esta tabla no lee
un `dashboard.toml` que la tiene, y mientras tanto tampoco aplica sus columnas: conviene actualizarlas juntas. Lo mismo una
anterior a `"mundo"`.

### `[dashboard.filtros]` — los filtros de la barra

```toml
[dashboard.filtros]
proyectos = ["mundo", "campo:area", "cerrados"]     # la lista y su tabla extendida: es la misma barra
comercial = ["campo:gestor"]                        # los tipos que se muestran como negocios
interno = []                                        # los que se muestran como iniciativas: ninguno
productos = ["campo:estado"]                        # los que se muestran como productos, y su tabla
```

Qué filtros lleva la barra del buscador de cada lista, y en qué orden. Se eligen en ⚙ proyectos › filtros o con el ícono
«filtros» de la pantalla, y se guardan como las columnas: en la raíz, para todas las máquinas, y una máquina puede pisarlos
en su configuración. Sin la línea van todos, como siempre; `[]` es ninguno. Los que hay:

- `campo:<clave>`: un campo del perfil que se elige entre valores, plegado, con sus valores, cuántas deja cada uno y las
  que no dicen nada («sin área»);
- `mundo`: de qué mundo es cada una, por su carpeta ([`[mundos]`](#mundos--a-qué-parte-de-la-vida-pertenece-cada-cosa)), con «sin
  mundo» para las que no son de ninguno. Si el perfil declara un campo `mundo`, rige ese;
- en los proyectos, `cerrados` (ver también los cerrados) y `desacuerdo` (los que no calzan con su fuente);
- en las iniciativas, `papel` (las que me tocan) y `proximo` (las que no tienen qué sigue).

**Elegido no es a la vista.** Un filtro se ve cuando parte la lista: cuando sus unidades dicen al menos dos cosas distintas
(no decir nada cuenta). Con un mundo puesto, el de mundo tampoco se ve: la página entera ya está filtrada. ⚙ proyectos y el
menú dicen, de cada uno que no se ve, por qué. Uno que no se ve tampoco filtra; lo que tenía puesto queda para cuando vuelva.

Los filtros se combinan entre sí y con lo buscado. Lo filtrado se recuerda en cada navegador, no en la raíz: es lo que se
mira ahora. Un telar anterior a esta tabla no lee un `dashboard.toml` que la tiene: conviene actualizar las máquinas antes de
elegir filtros.

## `[hilos]` — de qué carpetas salen

```toml
[hilos]
directorios = ["operacion/proyectos", "negocio/pipeline"]   # relativas a la raíz
tope = 8                                                     # cuántos abre `tejer` de una vez
dormir_tras = "30m"                                          # quieto tanto, su agente se cierra (0: nunca)
quieto_tras = "30m"                                          # y pasa a «quietos» en la barra (0: al tiro)
archivar_tras = "7d"                                         # y el de un proyecto se archiva (0: nunca)
novedades_tras = "1d"                                        # y se retoma con lo que cambió desde entonces (0: nunca)
vincular_solo = true                                         # al hilo suelto se le pone la carpeta de su unidad
vincular_escrituras = 3                                      # por lo que escribe: desde cuántas escrituras (1 a 50)
vincular_porcentaje = 80                                     # y cuántas de cada 100 en la misma unidad (51 a 100)
```

Sin `directorios`, `tejer` abre las unidades del perfil en el orden en que el perfil
declara sus arquetipos. Con directorios, solo las que viven dentro de alguno, repartidas
por turnos —una de cada carpeta por vuelta— para que la segunda aparezca aunque la
primera tenga más unidades que el tope. Las carpetas que empiezan con `_` o `.`
(`_perdidos`) nunca son unidades.

`tejer` solo abre hilos al levantar la sesión. Con la sesión viva, `telar tejer --sumar`
abre los que falten según `[hilos]`, sin tocar los abiertos ni los archivados. Se cambian
con `telar config --directorios "a, b"` y `--tope N`, o desde **⚙ configuración**.

### Dormir: `dormir_tras`

Un agente quieto ocupa lo mismo que uno que trabaja (Claude Code, unos 300 MB). Con `dormir_tras` (de fábrica `"30m"`;
`"1h"`, `"90s"`, `"1h30m"`, o minutos sueltos; `0` o `"nunca"` lo apaga), el nodo de cada máquina duerme a los hilos
de esa máquina que llevan ese tiempo quietos: cierra su agente y deja su ventana en su lugar de la lista, con una línea
que dice desde cuándo duerme (◌ y un aro tenue en la página). Su conversación queda en disco y abrirlo la retoma, en
unos segundos: un clic en la lista o en ⌘K, su terminal, `telar ir`, `telar hilo retomar` o `despertar`, un ⏎ en su
ventana (lo que se escribió antes le llega como primer mensaje), y también un mensaje del bus, un encargo o lo que otro
hilo le escriba. Es por máquina: cada una en su `config.toml`.

Duerme solo lo que está seguro de que está quieto; ante la duda, despierto. Nunca duerme un hilo trabajando o que te
espera (su atención, o lo que dice su pantalla), con texto escrito sin enviar, con una pregunta en pantalla, con algo
en segundo plano (una tarea de Bash, un Monitor, un `/loop` o un cron de la sesión), con mensajes por entregar, el que
se mira (una terminal enganchada a su ventana, lo que muestra una página abierta, o lo que se mira desde otra
máquina), uno residente para siempre (`residente = "siempre"`), ni uno con actividad en `dormir_tras` (su último
prompt, su último foco, lo último escrito en su conversación, cuándo arrancó su agente). `telar hilo dormir --seco`
dice por qué cada hilo de aquí se dormiría o no (y cada efímero, si se cerraría; y lo que harían las secciones de abajo);
`telar hilo dormir` duerme uno ya.
Los que duermen no cuentan para `[agente] max_vivos`.

### En la barra: `quieto_tras`

En la bandeja de la barra de hilos, uno que ni te espera ni trabaja se pliega en «quietos N» cuando pasan `quieto_tras` sin
actividad (de fábrica `"30m"`; el mismo formato que `dormir_tras`). La actividad es el último prompt que se le mandó o el
último cambio de su agente (partió, terminó, se detuvo); mirarlo no cuenta. Hasta entonces sigue en su lugar, tenue. Con `0`
o `"nunca"` se pliega en cuanto deja de esperar y de trabajar. Es por máquina: rige el de la máquina donde vive el hilo.

### Hilos efímeros: los que se cierran solos

Un hilo abierto para una tarea de una vez (el de un periódico, el hijo al que se le encarga algo corto) puede ser
**efímero**: cuando terminó su trabajo se cierra solo, su agente y su ventana, y queda en el archivo, de donde su
conversación se retoma como la de cualquier archivado. Así no ocupa memoria ni dice «terminó» a nadie. Se declara al
abrirlo:

- el que abre un periódico (`periodicos.toml`) con `mensaje` y sin `agente` lo es de fábrica, salvo `efimero = false`;
- `telar hilo hijo «Nombre» --efimero --texto "…"` (o `efimero: true` en `POST /hilo/hijo`). Desde el hilo de un proyecto
  no hace falta decirlo: sus hijos hacen un encargo y se van. Salvo con `--rama` (se archiva al fusionarla) o con
  `--no-efimero` (`efimero: false`), para uno que debe quedar abierto;
- el de una tarea sin proyecto, si la lleva un periódico, un disparador u otro agente. El que abre la persona con lo que
  escribe (la barra de mensaje, la ventana de instrucción, `telar mensaje` desde su terminal) no: ella espera lo que
  conteste, y se queda abierto;
- `telar hilo efimero` sobre uno abierto; `telar hilo efimero no` lo deja de ser.

**Terminó** quiere decir: su agente terminó su turno (`termino`) y lleva dos minutos quieto (lo que tardan los
ganchos del final y la casilla; los cuenta su última señal de vida, como al dormir, así que mirarlo también los
atrasa). Y además, que nada de lo que la persona pudo querer ver queda adentro:

- no espera a nadie: si preguntó algo (`espera`), alguien tiene que contestar;
- no lo están mirando: una terminal enganchada a su ventana, lo que muestra una página abierta, lo que se mira desde
  otra máquina. Espera a que lo dejen;
- nada corre en él (una tarea de fondo, un `/loop` o un cron de la sesión) ni hay texto escrito sin enviar o una
  pregunta en su pantalla;
- nada pendiente: mensajes en su casilla, un encargo que recibió y no cerró, uno que mandó y cuya respuesta no ha
  llegado, notas de la persona sin mandar o de un agente sin ver.

**Deja de ser efímero** si la persona le escribe: un prompt suyo, que no es el encargo con que se abrió ni el «↯
mensaje nuevo» con que le llega lo de otro hilo. Los avisos de tareas de fondo no cuentan, ni lo demás que Claude Code
le manda solo: lo de otra sesión o un subagente, y un `/loop` o un cron de la sesión cuando suena. Sí cuenta lo que ella
manda desde la página, también a uno que se había cerrado y se retoma con eso, o desde otra máquina. Esa conversación ya
le importa. Mirarlo no: solo lo protege mientras se mira. Uno que se cerró y se retoma a mano, o porque le escribió otro
hilo, sigue siendo efímero.

Y también, solo el de una tarea sin proyecto, **si termina pidiéndole algo a la persona**: al final de su última respuesta (los últimos tres párrafos, sin
código ni citas) hay una pregunta, o algo como «si me dices que sí» o «respóndeme». Se queda abierto y la lista lo
muestra como a cualquiera que terminó y ella no ha visto. Se mira el texto, y ante la duda se queda. Al agente, además,
su contexto le dice que nadie lee su última respuesta y que lo que necesite va como decisión o como nota (a todo efímero,
salvo a un hijo: la suya la lee su padre). El de un periódico o un disparador que termina con una pregunta se cierra igual:
abierto, ocuparía su `max_abiertos` y se saltaría corridas.

Al cerrarse no avisa a nadie, ni a la persona ni a su padre (el aviso de su último turno ya le llegó). Lo hace el nodo
cada 30 s, en el paso que duerme a los quietos y antes de dormir: un efímero que terminó no se duerme, se cierra; con
`dormir_tras = 0` también. `telar hilos --json` dice de cada hilo si es efímero, y del archivado, cuándo se cerró solo
(`efimero`, en [contratos.md](contratos.md)); `telar hilo dormir --seco` dice por qué uno no se cerraría ahora.

### Archivar solo: `archivar_tras`

El hilo de un proyecto que se deja por unos días duerme, y su ventana sigue en la lista. Con `archivar_tras` (de fábrica
`"7d"`; el mismo formato que `dormir_tras`, con `d` para días; `0` o `"nunca"` lo apaga), el nodo de cada máquina archiva
y cierra los hilos de proyecto de esa máquina que llevan ese tiempo quietos, con la copia de su conversación guardada antes
(abajo, «La copia de la conversación»). No se pierde nada: abrir el proyecto retoma la misma conversación, y la lista de
proyectos lo sigue nombrando. No avisa a nadie; queda en el registro del nodo.

- **Cuáles**: solo el que puede ser el hilo de su unidad y cuya carpeta es una unidad del perfil, o el de una idea. No uno suelto, sin
  unidad (archivado no habría desde dónde encontrarlo), ni un hijo, uno con rama propia, un efímero o el de un agente
  residente.
- **Qué lo protege**: lo mismo que del sueño (trabajando, te espera, texto sin enviar, algo en segundo plano, una pregunta
  en pantalla, que se lo mire); lo que protege a un efímero (mensajes en su casilla, encargos abiertos o sin respuesta,
  notas sin mandar o sin ver); que haya terminado algo que la persona no ha visto; en la ventana de uno que duerme, algo
  escrito y no mandado; y que su copia no se haya podido guardar.
- **Cuándo**: a lo más uno cada 30 s; a uno protegido lo vuelve a mirar a los diez minutos.

`telar hilo dormir --seco` dice cuáles archivaría (⏸) y por qué no los otros.

**Las entradas muertas.** Un nombre que quedó en el registro sin ventana, sin conversación en disco (Claude Code la borró, o
la corrida que lo abrió nunca llegó a escribirla) y sin copia no es un hilo: no hay nada que retomar. El nodo lo archiva
solo, a lo más uno cada 30 s, cuando lleva diez minutos así, con `archivar_tras` o sin él. No toca al que tiene mensajes,
encargos o notas pendientes, un hijo abierto o su propia rama, ni al de un agente residente o de otra máquina. No borra nada: `telar
hilo desarchivar` lo devuelve a la lista (y vuelve al archivo si sigue sin nada: ábrelo con `telar hilo retomar`). `telar hilo dormir
--seco` las nombra antes, en su propia sección.

### Vincular solo: `vincular_solo`

Un hilo que se abrió suelto no es de ningún proyecto hasta que alguien lo vincula. Con `vincular_solo` (de fábrica `true`), el
nodo de cada máquina vincula a su unidad los hilos de esa máquina que no tienen carpeta, cuando no hay duda de cuál es:

- **por dónde corre**: su carpeta de trabajo es la de una unidad del perfil o está adentro (la más honda);
- **por lo que escribe**: de las últimas 50 escrituras de su agente, son al menos `vincular_escrituras` y al menos
  `vincular_porcentaje` de cada 100 están en la misma unidad. Escribir es editar o crear un archivo con sus herramientas
  (Edit, Write, NotebookEdit), también sus subagentes; leer no cuenta, ni lo que hizo un comando de shell. Lo escrito fuera de toda
  unidad cuenta en contra; lo de una carpeta temporal o la del agente (`~/.claude`), no. Sale de sus últimas tres
  conversaciones en disco, así que vale también lo que escribió antes de encender esto.

Sigue la regla de `telar hilo migrar`: si la unidad ya tiene su hilo, el nuevo cuelga de él; si no, pasa a serlo. A lo más uno
cada 30 s. No mira a los de un agente residente, los efímeros, los archivados, los que cuelgan de otro hilo, los que tienen su
propia rama ni los que no tienen una conversación anotada.

**Si la carpeta de un hilo ya no existe** porque su unidad se movió (`git mv`, de proyectos a experimentos), telar busca adónde en el
historial del repositorio que la contenía y lo vincula a la unidad que hay ahí. Hace falta que casi todos sus archivos hayan llegado
al mismo lugar y que la mudanza esté en un commit. Conserva el hilo del que cuelga; si no colgaba de ninguno, vale la misma regla de
arriba. Si git no lo dice (se borró, se repartió, se fue a otro repositorio) o ahí no hay una unidad, queda suelto, y `telar hilo
ver`, `telar hilos` y el `--seco` dicen que su carpeta ya no existe. A uno vinculado a una carpeta que sí existe no se lo toca,
aunque no sea una unidad.

**Si hay duda, propone y no vincula**: las escrituras se reparten y una unidad junta al menos un tercio; corre en una unidad y
escribe en otra; lo abrió un periódico y la unidad no tiene hilo; o vincularlo haría arrancar a su agente en otra carpeta, donde
su conversación podría no retomarse (pasa con `[agente] carpeta = "hilo"`). La propuesta va en `telar hilos --json`
(`propuesta`), la dice `telar hilo ver`, y `telar hilo vincular --propuesto` la acepta.

**Se ve y se deshace.** `telar hilo ver` muestra la historia («vinculado solo a proyectos/faro, porque 5 de 6 escrituras son
en proyectos/faro»), y el registro del nodo también lo dice. `telar hilo desvincular` le quita la carpeta y lo suelta del hilo del que quedó
colgando. Uno desvinculado a mano no se vuelve a vincular solo ni a proponer, hasta que la persona lo vincule. `telar hilo
dormir --seco` dice qué haría con cada uno, sin tocar nada.

### Archivar y retomar

Cada agente que telar abre nace con un id de conversación que telar elige
(`claude --session-id <uuid>`) y guarda junto al hilo. Por eso:

- `telar hilo cerrar` (✕ en la lista) cierra el tab y lo que corra adentro, y olvida el
  hilo: sale de la lista. Lo que se quiere guardar se archiva.
- `telar hilo archivar --cerrar` (⏸ en la lista) hace lo mismo y además lo manda al
  archivo: tejer la sesión otra vez no lo reabre.
- `telar hilo retomar` (▶, o pinchar un hilo sin tab) reabre el tab en su carpeta con
  `claude --resume <ese id>`. No hay que buscar el id ni escribirlo.
- Un hilo efímero se archiva y se cierra solo cuando terminó su trabajo, y el de un proyecto, cuando lleva
  `archivar_tras` quieto (arriba): se retoman igual.
- **La copia de la conversación.** Claude Code borra las conversaciones que nadie toca en 30 días (`cleanupPeriodDays`, en
  su `settings.json`). Por eso, al archivar un hilo de proyecto (uno que puede ser el de su unidad: `de_unidad` en
  `telar hilos --json`), telar guarda en esa máquina una copia comprimida de sus conversaciones que sigan en disco, la de
  ahora y las anteriores, con lo que Claude Code guarda junto a ellas (resultados, subagentes). Al retomarlo, si Claude
  Code ya la borró, telar la devuelve a su lugar antes de abrirlo; `telar hilo leer` la lee sin devolverla. Sin
  conversación ni copia, abrir la unidad abre un hilo nuevo con su ficha y sus tareas. Si la copia no se pudo guardar, el
  hilo se archiva igual y la orden lo dice.
  Están en `~/.local/state/telar/conversaciones/` (`<id>.tar.gz` y su ficha `<id>.json`), que solo lee la cuenta de la
  persona. Ocupan cerca de un tercio de la conversación (una de 6 MB, 2 MB; una con cientos de MB de resultados guardados,
  cerca de la mitad). telar no las borra, ni al retomar el hilo ni al olvidarlo; volver a archivarlo reemplaza la suya. A
  diferencia de casi todo en esa carpeta, no se rehacen: pasados los 30 días son lo único que queda de la conversación. Los
  hilos que se archivaron antes de que existiera la copia no la tienen.

`/clear` dentro de Claude abre otra conversación con otro id, que telar solo conoce si
están los ganchos (`telar agente instalar`). Sin ellos, retomar vuelve a la de antes del
`/clear`.

### Lo que cambió desde que lo dejaste: `novedades_tras`

Al retomar el hilo de una unidad que lleva más de `novedades_tras` quieto (de fábrica `"1d"`; `0` o `"nunca"` lo apaga), su
primer mensaje es una nota corta que arma telar, sin agente, para que no siga con una foto vieja:

```
[telar] Lo que cambió en operacion/faro desde la última actividad de esta conversación (12/10/2026 18:00):
- Tareas que se abrieron: far-aaaa «Pedir la lámpara».
- Tareas que se cerraron: far-bbbb «Medir la base».
- Commits en su carpeta: d4aa7af «faro: el plano nuevo».

Es información, no un pedido: no hagas nada con esto hasta que te pidan algo.
```

Hasta ocho de cada clase, y cuántos más hay. Si no cambió nada, no se escribe nada. Si se lo retoma con un pedido
(`telar mensaje proyecto:…`, `--texto`, una tarea que se le lleva), van los dos en el mismo mensaje: primero la nota, después
el pedido; uno que empieza con «/» va primero, porque una orden del agente solo vale al comienzo. Las tareas son las que
tienen archivo; de una recién creada solo consta el día, y la del mismo día en que se dejó el hilo no se cuenta. Donde las
tareas viven junto a lo suyo, los commits que solo tocan `tareas/` tampoco. No la recibe uno que duerme (abrirlo es ir a su
ventana), ni los que se reabren de una vez (`telar hilo caidos`, `telar tejer`).

## `[tmux]` — el socket de tmux, fuera de `/tmp`

```toml
[tmux]
carpeta = "~/.local/state/telar/tmux"   # el TMUX_TMPDIR de telar: el socket es <carpeta>/tmux-<uid>/default
```

tmux habla con su servidor por un socket que de fábrica vive en `/tmp` (`/tmp/tmux-<uid>/default`), y la limpieza de
`/tmp` (macOS, `tmp_cleaner`: tres días sin tocarse; systemd-tmpfiles, treinta) se lo lleva con el servidor vivo:
telar deja de verlo (lo cura a medias, `docs/arquitectura.md`, «Los hilos y tmux»). Con `carpeta`, cada llamada de
telar a tmux va con `-S <carpeta>/tmux-<uid>/default` y lo que telar lanza hereda `TMUX_TMPDIR=<carpeta>`. Sin la
clave (de fábrica), nada cambia: tmux decide con su regla. Va absoluta o con `~`, y la ruta entera del socket no puede
pasar de unos 100 bytes (es el tope de un socket de Unix).

Cada proceso de telar fija el socket una vez, al cargar la configuración: escribir la clave a mano no muda nada (el
servidor de tmux sigue en el de antes, y los procesos nuevos irían a uno vacío). Para mudarse está
`telar tmux mudar-socket`, que reinicia tmux y por eso corre fuera de tmux, a una hora acordada:

```sh
telar tmux mudar-socket --seco                  # todo lo que haría, sin tocar nada: corre donde sea
                                                # (y si podría escribir la configuración y la shell)
telar tmux programar --a 2026-12-04T23:00 --hasta 2026-12-04T23:30 [--avisar <hilo>] [--escribir]
                                                # las órdenes exactas para programarla aquí y para desprogramarla
                                                # (no programa nada; --escribir, en macOS, deja el plist sin cargarlo)
telar tmux socket                               # el socket que usa telar ahora
```

En cada máquina, la mudanza: anota cada ventana de la sesión en su orden (despierta y su conversación, dormida y su
registro, la que mira un hilo de otra máquina, shell) y guarda la foto en `<estado>/mudar-socket/`; detiene
`telar serve` (y `telar nodo`, si corre aparte); escribe `[tmux] carpeta` y una línea marcada
(`# telar: socket propio de tmux`) al final de los archivos de la shell (el de bash de login, `~/.bashrc` si existe y
`~/.zshenv` si la shell es zsh), para que un `tmux` a secas, mosh y los guiones que la otra máquina corre aquí
(`bash -lc`) vayan al mismo; mata el servidor viejo por su ruta (`tmux -S <viejo> kill-server`, ningún otro proceso) y,
si no se va, deshace todo sin revivir nada; revive las ventanas en el socket nuevo, en su orden y con sus nombres (la
despierta retoma su conversación, y a la que trabajaba se le dice que siga; la dormida vuelve dormida, con su programa
que espera y sin abrir su agente; la que mira otra máquina vuelve si allá sigue; la shell, una shell); deja en el
socket viejo un enlace al nuevo (para las terminales abiertas de antes); arranca lo que detuvo, y deja un informe
(`<estado>/mudar-socket/informe-<hora>.md`), que con `--avisar <hilo>` le manda a ese hilo. `--hasta` es un tope: un
laptop que despierta después de esa hora no reinicia tmux de sorpresa. Si se corta después de matar al viejo,
`telar tmux mudar-socket --revivir <foto>` revive desde la foto.

Se niega a correr adentro del tmux que va a matar (moriría a mitad de camino) y, en Linux, como unidad de systemd que
al terminar mata lo que dejó: el tmux nuevo nace en su grupo. Por eso `telar tmux programar` usa
`systemd-run --user … -p KillMode=process` (y en macOS, un trabajo de launchd de una vez con `AbandonProcessGroup`).
Con dos máquinas, primero la que no tiene a la persona mirando: la otra ve por el bus que sus hilos cambiaron de lugar
y los vuelve a seguir; después, la suya.

Para volver atrás: quitar `[tmux]` de la configuración y la línea marcada de los archivos de la shell, y reiniciar tmux
y `telar serve`. `telar doctor` avisa si la shell dice otro socket que la configuración, y falla si queda un servidor
vivo en el de `/tmp` además del de telar (los hilos, partidos en dos).

## `[ficha]` — quién arma la ficha de un documento

```toml
[ficha]
proveedor = "documento"          # documento (por defecto) · comando
cascada.resumen = ["estado", "campo:Etapa"]
maximo = 6                       # cuántos pendientes se leen; 0 = todos
```

`documento` lee el markdown con lo que declara el perfil; `comando` corre un programa
que imprime el JSON de la ficha (ver `docs/contratos.md`). Es tabla aparte de
`[proveedores.*]`, que son los que traen ítems del día: si declaras `[proveedores.estado]`,
telar te dirá que no conoce ese proveedor, porque ahí no vive.
