# Módulos y catálogos

Un **módulo** es un repositorio con un `modulo.toml` que dice lo que le aporta a telar: órdenes, una pestaña, una
app, procesos periódicos, contexto para los agentes, tipos de objeto. Un **catálogo** es un archivo,
`.telar/catalogo.toml`, que lista módulos para encontrarlos e instalarlos por su nombre. Este documento es el
formato de los dos; el criterio para escribir uno (qué pedir, cómo nombrarlo, cuándo subir la versión) está en la
skill `/modulos`, que `telar agente instalar` le pone al agente.

## El ciclo, en órdenes

```sh
telar modulos nuevo saludo                  # arma ./telar-saludo: modulo.toml, una orden de ejemplo, README, git
telar modulos instalar --enlazar ./telar-saludo   # probarlo desde donde está, sin copiarlo
telar modulos revisar ./telar-saludo        # lo que le falta para publicarlo
telar modulos publicar ./telar-saludo --version v0.1.0 [--catalogo oficial|<repo>] [--seco]
telar modulos catalogo [--buscar X]         # lo que hay en los catálogos
telar modulos instalar saludo               # del catálogo, en la versión que dice el catálogo
telar modulos activar|desactivar saludo     # encenderlo o apagarlo sin desinstalarlo
telar modulos actualizar saludo             # a la versión nueva del catálogo
```

Lo mismo, en la página: ⚙ → módulos (instalados y disponibles).

## `modulo.toml`

```toml
nombre = "saludo"                       # el de su orden: `telar saludo …` (si no, el del repositorio sin telar-)
descripcion = "Saluda, para probar."    # una frase: es lo que se lee en el catálogo
icono = "icono.png"                     # opcional: PNG cuadrado (512 px), el de su pestaña instalada como app

[ordenes.hola]                          # `telar saludo hola [args…]`, con la terminal
descripcion = "un saludo"
comando = ["python3", "bin/hola.py"]    # relativo a su carpeta
consulta = true                         # también sin terminal: un objeto JSON entra y otro sale (la página, el bus)

[vistas.pestana]                        # una pestaña del dashboard: un comando que imprime una página
aparece = "pestana"
nombre = "saludo"
comando = ["bin/saludo", "pagina"]
# dentro = "proyectos"                  # o una subpestaña de una fija: tareas, proyectos, calendario

[vistas.apps]                           # algo que se abre en el panel: comando, archivo o url
aparece = "apps"
archivo = "dist/app.html"

[vistas.dia]                            # lo que su periódico deja por día
aparece = "dia"
carpeta = "~/.local/state/saludo"

[configurar]                            # su pantalla de configuración, en ⚙ módulos y en el ⚙ del título de su pestaña:
comando = ["bin/saludo", "configurar"]  # imprime una página, como su pestaña; su lienzo cambia lo suyo con sus consultas

[fechas]                                # una fuente de fechas (telar fechas): imprime fechas en JSON, corre aquí
comando = ["bin/saludo", "fechas"]
# escribir = ["bin/saludo", "mover"]    # opcional: cómo cambia una (recibe el cambio en JSON; telar fecha)

[periodicos.bajar]                      # corre donde viven los periódicos, como cron
cuando = "30 7 * * *"
comando = "bin/saludo bajar"

[instalar]                              # lo que corre al instalarlo y al actualizarlo, en su carpeta
comando = ["python3", "-m", "venv", ".venv"]

[fondo]                                 # un fondo para la terminal de los hilos (⚙ terminal, [terminal] fondo)
archivo = "web/fondo.html"              # una página de su carpeta: se dibuja detrás de la terminal, aislada (un iframe
nombre = "estrellas"                    # sin el origen de la página: no la ve, ni a la API) y sin clics

[contexto]                              # cómo lo usa un agente: entero, al arrancar, solo a quien lo pide (abajo)
texto = "El módulo saludo: `telar saludo hola`."

[requiere]                              # lo que tiene que haber en la máquina
programas = ["uv"]

[objetos.saludo]                        # un tipo de objeto: saludo:<id>, con sus consultas
ver = "hola"
# esperando = "pendientes"              # opcional: una consulta suya que da los suyos que esperan a la persona
                                        # (telar esperas; la forma, en configuracion.md, «tipos de objeto»)
# listar = "todos"                      # opcional: una consulta suya que da todos los suyos
                                        # (telar objeto saludo:, GET /objetos/saludo:; y son
                                        # una fuente de telar buscar y de Todo)
# plural = "saludos"                    # opcional: cómo se llaman juntos en una lista
# buscador = true                       # opcional, con listar: también se buscan en ⌘K, en su grupo
# [objetos.saludo.campos.tono]         # opcional: un campo que se cambia donde se ve (telar.campos), con
# tipo = "lista"                        # la consulta que lo escribe (configuracion.md, «tipos de objeto»)
# valores = ["formal", "cercano"]
# escribir = "tono"

[ventanas]                              # ventanas que pide abrir en la página cuando ocurre algo (abajo, «Sus ventanas»)
consulta = "pendientes"                 # una consulta suya: da las que quiere abrir ahora, con el mundo puesto
acciones = ["hola"]                     # las consultas que pueden correr sus botones (y nada más por este camino)

[permisos]                              # lo que pide fuera de su carpeta (obligatorio para un catálogo)
leer = ["~/datos"]                      # rutas que lee (o una frase: "los repositorios de [repos]")
escribir = ["~/.local/state/saludo"]    # rutas que escribe
red = ["example.org"]                   # los sitios a los que se conecta; true: cualquiera; false: ninguno
ordenes = ["mensaje"]                   # las órdenes de telar que corre
```

**Sus vistas.** Cada `[vistas.<clave>]` es una fuente y un lugar (`aparece`), con las mismas claves y reglas que en la
configuración ([configuracion.md](configuracion.md), `[vistas]`). La principal de un lugar lleva ese lugar de clave
(`[vistas.pestana]`, `[vistas.apps]`, `[vistas.hilos]`, `[vistas.dia]`) y se llama como el módulo: `saludo`. Otra, con
nombre propio, se llama `<módulo>-<clave>`: `[vistas.mapa]` es `saludo-mapa`. Así el manifiesto no repite el nombre del
módulo, que quien lo instala puede cambiar.

Con `aparece = "decisiones"`, un módulo pone una línea arriba de la pestaña «decisiones» de la persona: cuántas cosas suyas
conviene mirar («3 por mirar · reglas por revisar»), con un clic a su pestaña. No es para pedirle una decisión: eso es
`telar decisiones nueva`, sobre una tarea.

```toml
[vistas.decisiones]
aparece = "decisiones"
comando = ["python3", "saludo.py", "por-mirar"]     # imprime {"cuantas": 3, "texto": "reglas por revisar"}
```

Un telar anterior no conoce ese lugar y no lee el módulo que lo trae. Una pestaña que se llame como una de fábrica
(«decisiones») se ve con el nombre del módulo al lado, y `telar doctor` lo avisa: dale otro `nombre`.

Antes eran tres secciones: `[pestana]`, `[app]` (con `pagina` en vez de `comando`) y `[resultado]`. Se siguen leyendo, pero
avisan en `telar modulos` y en `telar doctor`. Para pasar uno a la forma nueva, en su repositorio:

```sh
telar vista --migrar <carpeta>         # muestra la diferencia, sin escribir
telar vista --migrar <carpeta> --si    # la escribe: conserva los comentarios y el orden, y comprueba que se vea igual
```

Uno ya migrado necesita un telar que lea `[vistas]` en un módulo: primero se actualiza telar en las máquinas que lo usan.

Todo es opcional salvo `descripcion`. Las rutas relativas son de su carpeta. Las órdenes reciben en el entorno
`TELAR_RAIZ`, `TELAR_REPOS` (los repos de `[repos]`, en JSON), `TELAR_MAQUINA`, `TELAR_MODULO` (su carpeta),
`TELAR_PERSONA` (la del entorno, `[bus] persona` o el usuario) y `TELAR_MUNDOS` (los de `[mundos]`, en JSON: `[{nombre,
etiquetas}]`, para que clasifique lo suyo por mundo), y también los comandos de sus `[vistas]`, su
`[configurar]` y sus periódicos: la página sabe dónde está la raíz y los repositorios sin preguntárselo a `telar
config`. Una consulta que no se puede hacer sale con 1 e imprime `{"error", "codigo"}`: un 4xx (409: cambió desde que
se leyó) le llega así a quien la pidió; otra cosa es una falla del módulo (502).
`[permisos]` es una promesa: telar todavía no la hace cumplir, la muestra antes de instalarlo y dice si cambió al
actualizar. Sin la tabla, el módulo «no dice qué pide», que no es lo mismo que la tabla vacía («nada fuera de su
carpeta»).

**Lo que les explica a los agentes.** `[contexto] texto`, hasta 600 caracteres, le llega entero al arrancar solo al
agente que lo necesita: el residente que lo pide en su `agente.toml` (`contexto = ["saludo"]`) o todos, si la configuración
lo dice (`[agente] contexto_modulos = ["saludo"]`). A los demás les llega una línea, que telar arma con su nombre, su
`descripcion` y la orden para leer el resto, `telar modulos contexto saludo`. Por eso la `descripcion` tiene que
alcanzar para saber cuándo hace falta, y ser corta: si la línea sale más larga que el texto entero, va el texto. Un
módulo sin `[contexto]` no les dice nada.

**Su página.** La de su pestaña, su app o su configuración es casi siempre un lienzo: un HTML aislado y sin red
([contratos.md](contratos.md), «Una página»). Desde ahí le pide a telar con `window.lienzo.pedir(orden, datos)`:
sus propias consultas (`consulta`), el menú de una entidad (`menu`), abrirla en la página (`abrir`, con
`{direccion: "tarea:T84"}`: lo mismo que un clic en un enlace a esa dirección) o la ventana de la instrucción con lo
que muestra como contexto (`instruccion`, con `{contexto, destino?, texto?}`: un chat, para que un agente lo procese),
sin pedir permiso; el menú de la página con sus opciones (`opciones`), lo que tiene elegido (`elegido`, abajo) y abrir
una dirección web en otra pestaña del navegador (`enlace`, con `{url}`, http o https: el lienzo no tiene red y no sigue
un enlace de afuera), también; lo que cambia tus documentos (`fecha`, `idea`), con el permiso de la persona.

Un lienzo de pestaña puede abrirse en un ítem suyo cuando la página lo pide (la ventana de un chat de foco: «abrir el
chat»): lo recibe en `window.lienzo.item` si se pinta entonces, o como el evento `lienzo-item` (con el ítem en
`detail`) si ya estaba pintado. La dirección `pestana:<nombre>` abre la pestaña; el ítem lo pasa la página. Con lo que se
veía detrás de un «?» (`pestana:<nombre>?<filtro>=<valor>&buscar=<texto>`, como la nombra la barra de mensaje cuando no
hay nada elegido: docs/contratos.md, «telar objeto»), abre la misma pestaña. Si la abrió
su atajo de teclado (`atajo = "⌥W"`), lo sabe por `window.lienzo.atajo` o el evento `lienzo-atajo`, con el foco ya en
su iframe: para dejarlo donde se sigue (whatsapp, en el campo de escribir del último chat).

Mientras su pestaña se ve, telar no relee la página de un lienzo de pestaña ni lo repinta: el lienzo se mantiene al día
con sus consultas y pone su aviso con `window.lienzo.aviso`. Releerlo rehacía el iframe cada cinco minutos (la pestaña
perdía el scroll, el foco y lo que se hacía en ella). Se relee al abrir la pestaña (si lo leído tiene más de cinco
minutos), y con ↻ o la tecla r; y aun releído, se repinta solo si cambió lo que imprime el comando, no la hora.

**Lo elegido.** La página tiene una sola barra de mensaje, siempre abajo, que habla de lo que está abierto: escribirle a
su hilo, a otro, a uno nuevo o a un agente, y lo escrito va con su contexto (el de esa dirección: su nombre, su carpeta, su
estado). En la pestaña de un módulo, el lienzo le dice qué tiene elegido, cada vez que cambia; sin nada elegido, la barra
habla de la pestaña. El lienzo no pone una barra propia para eso:

```js
// al elegir un producto; al soltarlo, null
window.lienzo.pedir('elegido', { direccion: 'proyecto:productos/radar', titulo: 'Radar' });
window.lienzo.pedir('elegido', null);
```

Lo atiende la página sola, sin permiso (no cambia nada), y contesta al tiro. Solo lo tiene el lienzo de una pestaña: el de
una app o una configuración recibe un error. Si la pestaña se vuelve a pintar (↻, volver a ella), el lienzo nace de nuevo
y lo dice otra vez desde su memoria. Llega con la versión 6 de los componentes (`window.lienzo.componentes.version >= 6`); un telar más viejo
contesta con un error, que el lienzo puede ignorar.

**Las pestañas y los filtros de telar.** Para que su página se vea y se maneje como las de telar sin copiar nada, un
lienzo pide los componentes de la página con `"componentes": true` ([contratos.md](contratos.md), «Una página»), y
arma con ellos sus filas: en la primera, sus vistas como pestañas; en la segunda, el buscador con sus filtros a la
derecha. Cada una del alto de una barra de telar, con su línea abajo de borde a borde:

```js
const C = window.lienzo.componentes;                 // undefined en un telar que no los tiene: dibujar lo de antes
if (C) cabecera.innerHTML =
    C.pestanas({ nombre: 'vistas', accion: 'vista', activa: vista,
        pestanas: [{ valor: 'lista', nombre: 'lista', icono: C.iconos.lista, cuenta: 12 },
                   { valor: 'tablero', nombre: 'tablero', icono: C.iconos.tabla }],
        fin: '<a class="pestana" data-accion="nueva">+ nueva</a>' })
  + C.barraBuscar({ placeholder: 'ideas', valor: texto, cuenta: { texto: '4 de 12' },
        herramientas: C.filtros({ accion: 'filtro', grupos: [
            { clave: 'area', nombre: 'área', plegado: true, activa: area || 'todas', siempre: 'todas',
              opciones: [{ clave: 'todas', nombre: 'todas' }, { clave: 'norte', nombre: 'norte', cuenta: 3 }] }] }) });
cabecera.addEventListener('click', e => {
    const t = e.target.closest('[data-accion]');
    if (t?.dataset.accion === 'vista') { vista = t.dataset.valor; pintar(); }
    if (t?.dataset.accion === 'filtro') { const [grupo, clave] = t.dataset.id.split(':'); /* filtrar */ }
});
```

Las props son las de la página (`pagina/src/componentes/pestanas.ts`, `buscador.ts` y `filtros.ts`, y su página en
/componentes). El orden de la lista va a la derecha en la misma barra, después de los filtros, como en proyectos:
`C.orden({ grupo: 'lista', accion: 'orden', activa, opciones: [{ clave: 'fecha', icono: C.iconos.fecha, ayuda: 'la
revisión más cercana' }] })` (`componentes/orden.ts`, desde la versión 4 de los componentes); un clic en una opción le
llega con `data-accion` y `data-id` (`lista:fecha`), y otro en la que rige vuelve al orden de siempre, si el lienzo lo
atiende así. Lo que hacen solos, sin que el lienzo lo repita: las pestañas que no caben van a un «⋯» al dibujarse y al
cambiar el ancho (repintar la cabecera entera está bien: la fila nueva se acomoda sola), con su teclado (← → Inicio Fin
⏎); el ✕ del buscador lo borra y avisa con un `input`; el «⋯» y un grupo de filtros plegado abren el menú de la página
(`window.lienzo.pedir("opciones")`, que el lienzo también puede usar con `C.elegir(opciones, ancla, titulo)`), y lo elegido
le llega como el clic en esa pestaña o esa opción. Los íconos de los componentes van en la letra de la página
(`telar-iconos`); si el lienzo tiene su propia letra con su `.i`, que ponga `telar-iconos` de respaldo para usar
`C.iconos`. La hoja de los componentes entra antes que la del lienzo y sin capa: un estilo suyo para `input` o `a` le
gana a uno de los componentes si pesa igual, así que conviene acotarlo (`#cuerpo input`).

**La prosa de telar.** Un documento (el README de lo que muestra el lienzo) se lee en la misma prosa que el visor en
modo lectura y la lectura de un hilo (`media/css/prosa.css`): `await C.prosa(markdown, { ruta })` da su HTML, dentro de
un `.prosa.prosa-md`. El markdown lo dibuja la página como el visor (`window.lienzo.pedir("prosa", {markdown})`, sin
permiso: no cambia nada), así que markdown-it no va en cada lienzo; sin el frontmatter y sin HTML propio. `ruta` es la
del archivo, relativa a la raíz: sus enlaces relativos abren ese archivo en el visor de la página (uno a una carpeta, su
README), uno a un título (`#…`) baja hasta él, y uno de afuera no se sigue (el lienzo no tiene red). Con `version` 2 o
más; un telar que no lo dibuja da el texto tal cual, en la misma prosa.

**Los campos de telar.** Lo que un lienzo muestra de un objeto con campos que se cambian (el estado de una idea, quién
lleva un producto: `editables` de [contratos.md](contratos.md), «telar objeto», y por tipo en `telar productos --json`)
se cambia donde se ve, como en la página ([propuestas/campos-editables.md](propuestas/campos-editables.md)), con
`C.campos` (versión 3 de los componentes). El lienzo se declara la superficie de sus objetos y dibuja cada campo:

```js
const K = C && C.version >= 3 ? C.campos : null;
K.usar({
    objeto: d => ({ direccion: d, titulo: 'Versión corta', version: idea.version,
                    editables: { estado: { ...declarado.estado, valor: idea.estado } } }),
    poner: (d, campo, valor, version) => { idea.estado = valor; if (version) idea.version = version; },
    repintar: () => pintar(),
}, { avisar: t => aviso(t) });
caja.innerHTML = K.detalle(direccion, ['estado', 'valor'])   // filas «etiqueta · valor», en su grilla
    + K.celda(direccion, 'estado')                           // o la celda de una lista
    + `<div class="pie">${K.linea('celda')}</div>`;           // lo último que se cambió en una lista, y su deshacer
```

Un clic en un campo (o ⏎ con el foco en él) abre su editor: el de una lista, una persona o una fecha lo dibuja la página
junto al valor (`window.lienzo.pedir("editar", {editable, campo, valor, titulo, x, y})`, sin permiso: no cambia nada, y
contesta `{valor}` o null); un texto o un número se escribe en el lienzo. Lo elegido se guarda con
`window.lienzo.pedir("campo", {direccion, campo, valor, version})`, que necesita `[permisos] ordenes = ["campo"]` y la
concesión de la persona, como `idea`; un error vuelve con su `codigo` y, en un 409, su `cuerpo` (lo que dice ahora, la
versión y quién). `C.campos` hace lo demás: cómo va, la línea de cambio con deshacer 8 segundos (y ⌘Z), el choque con sus
dos salidas y el teclado. `K.campoFila(props)` arma a mano una fila que no se cambia (`campo.soloLectura`, con su porqué)
en la misma grilla. Con la versión 3 o más; un telar más viejo no trae `campos`, y el lienzo dibuja lo de antes.

**La barra de mensaje.** Lo que se escribe en un lienzo para mandarlo (la respuesta a un chat) se escribe en la barra de
la casa, la misma del pie de foco (`componentes/mensaje.ts`, `media/css/mensaje.css`), sin su destino: el lienzo ya sabe
adónde va. `C.mensaje({ llave, placeholder, texto? })` da su HTML (versión 5 de los componentes), y ella hace lo suyo: el
campo crece hasta ocho líneas, ⏎ envía (y ⌘⏎), ⇧⏎ es una línea nueva, ⎋ suelta el campo, enviar es su ícono y se enciende
con algo escrito, y en el teléfono sus botones miden el blanco táctil. Mandar es del lienzo:

```js
pie.innerHTML = C.mensaje({ llave: 'chat', placeholder: 'escribir…' });
document.addEventListener('mensaje-enviar', async e => {            // ⏎ o enviar, con algo escrito
    const barra = e.target, campo = barra.querySelector('.mensaje-campo');
    barra.classList.add('ocupada');                                  // mientras va, ni se escribe ni se envía encima
    try { await mandar(e.detail.texto); campo.value = ''; } finally { barra.classList.remove('ocupada'); C.mensajeAjustar(campo); }
});
```

No toma el foco sola: si el lienzo quiere el foco en el campo (su atajo, `lienzo-atajo`), lo pone él. Con la versión 5 o
más; un telar más viejo no trae `mensaje`, y el lienzo dibuja su campo.

Desplegar en este orden: primero telar, después el módulo. Un telar sin componentes ignora el campo, y el lienzo que
mira `window.lienzo.componentes` antes de usarlos dibuja lo de antes; un módulo viejo no los pide y queda igual.

**Sus ventanas.** Un módulo puede pedir que salga una ventana en la página cuando ocurre algo, esté donde esté la persona:
la de WhatsApp sale cuando llega un mensaje a un chat de foco, para responder o aplazar sin ir a su pestaña. `[ventanas]
consulta` es una consulta suya que dice qué ventanas quiere abrir **ahora**; la página le pregunta cada 10 s mientras está
a la vista (cada 3 s con una abierta, al volver a ella, al cambiar de mundo, y al tiro cuando otra pestaña de la misma
máquina hace algo), por `GET /ventanas` ([contratos.md](contratos.md)). Recibe `{"mundo": "trabajo"}` (el mundo puesto en
la página; `""` con ambos) y, en silencio, `{"solo_cuantas": true}`, y da:

```json
{ "cuantas": 1,
  "ventanas": [ {
    "id": "56911111111@s.whatsapp.net", "version": "3EB0A1:2", "mundo": "trabajo", "desde": "2026-11-23T10:42:00-03:00",
    "titulo": "Ana Rojas", "ayuda": "", "icono": "persona", "nuevos": 2,
    "lineas": [ { "de": "Ana Rojas", "ts": "2026-11-23T10:42:00-03:00", "texto": "¿Llegaste?", "marca": "", "nueva": true, "mia": false } ],
    "responder": { "verbo": "salida", "params": { "accion": "enviar", "chat": "…" }, "campo": "texto",
                   "placeholder": "responder a Ana…", "largo": 4000, "despues": { "verbo": "hola", "params": { "…": "…" } } },
    "acciones": [ { "texto": "aplazar 15 min", "icono": "aplazar", "corto": "15m", "tecla": "", "verbo": "hola", "params": { "por": "15m" } },
                  { "texto": "aplazar 1 h", "icono": "aplazar", "corto": "1h", "tecla": "1", "verbo": "hola", "params": { "por": "1h" } },
                  { "texto": "abrir el chat", "icono": "externo", "en": "cabecera", "abrir": "pestana:whatsapp", "item": "…" },
                  { "texto": "mandar a…", "icono": "instruccion", "en": "cabecera", "instruccion": { "verbo": "contexto", "params": { "…": "…" } } } ],
    "escape": 0 } ] }
```

- **Lo que muestra**: el título (con su ícono: `persona`, `grupo` o `aviso`), `nuevos` (cuántos llegaron, que pueden ser
  más que las líneas: junto al título, con el punto de no leídos y el número), una `ayuda` tenue si hace falta algo más
  (mejor nada: lo que se dice con un ícono no se escribe) y sus líneas: quién, cuándo y qué (`marca`, lo que va delante
  en otro color: «nota de voz 0:42»), las de antes tenues y las `nueva` bajo una raya con el punto de no leídos. Todo se
  escapa: lo que dicen las líneas lo dijeron otras personas.
- **`borradores`** (opcional): lo que alguien dejó para responder y espera que la persona lo apruebe (el borrador de un
  agente para ese chat): `{id, de, texto, motivo, sale, editable, aprobar: {verbo, params, campo, despues}, descartar:
  {verbo, params}}`. Se ve sobre la caja, con quién lo pidió y por qué; «enviar» (o «aprobar · sale a las 08:30», con
  `sale`) corre `aprobar` con lo editado en `campo` y después `despues` (aprobarlo es responder: la ventana se cierra), y
  «descartar», `descartar` (la ventana queda). ⌘⏎ escribiendo en uno lo aprueba a él. Aprobar es lo que el módulo diga:
  en WhatsApp, la aprobación de siempre de la pestaña, que sale firmada, en su horario y con su tope.
- **`responder`**: una caja de texto; ⌘⏎ (o «enviar») corre esa consulta con lo escrito en `campo`, después `despues`
  (si salió), y, si la respuesta trae `seguir` (`{verbo, params}`), la consulta cada 1,5 s hasta que su `seguimiento.estado`
  sea `hecho` o `falla` (con `error`): la ventana dice «enviando…», «enviado» o por qué no salió, y lo escrito vuelve a
  la caja.
- **`acciones`**: los botones, en el pie con su `tecla` (o en la `cabecera`, junto al título: lo que lleva a otra parte).
  Lo que se entiende por su ícono va como ícono: `icono` es un nombre de los de la página (`pagina/src/web/iconos.ts`:
  `aplazar`, la campana dormida; `externo`, abrir afuera; `instruccion`, mandarlo a un hilo o un agente; `sinFoco`, la
  mira tachada; `enviar`; `descartar`, el basurero), y entonces `texto` pasa a ser su nombre (se lee al pasar el mouse y
  lo lee un lector de pantalla) y se ve el ícono, tras su tecla en el pie; `corto`, lo poco que el ícono no dice, a su
  lado (el plazo: «15m»; hasta 12 letras). Un nombre que la página no conoce deja la palabra, como sin `icono`. Enviar y
  descartar un borrador, y enviar lo escrito, ya van con su ícono.
  Cada uno corre una consulta (`verbo`, `params`), abre una dirección (`abrir`, con `item` para su pestaña) o la ventana de
  la instrucción con lo que da una consulta (`instruccion`: `{texto, titulo}`); `despues`, si salió. Después, la ventana se
  cierra. `escape`: el botón que hacen ⎋ y un clic fuera (aplazar lo más corto: nunca «visto»); la celda lo dice con ⎋.
- **`decision`** (opcional): lo que la ventana pide decidir, en la forma común de toda decisión (contratos.md,
  «telar esperas --json»): `{pregunta, opciones: [{id, texto, nota, verbo, params}], recomendada, libre: {verbo, params,
  campo}, destraba, vence, sobre}`. Cada opción corre su consulta (como un botón); `libre`, si se contesta también con
  texto, la suya con lo escrito en `campo` (de fábrica `texto`); `recomendada`, el `id` de una de ellas. Sin opciones ni
  `libre`, la ventana no sale. Una ventana con `decision` es además una espera, `ventana:<módulo>/<id>` (en la bandeja,
  de todos los mundos y aunque haya silencio), y se contesta con el verbo de toda decisión, `telar contestar`, aquí o
  allá: en la ventana, una fila por opción (la recomendada, marcada; un clic la contesta) y la caja si es `libre`. Lo
  que se contesta va con la `version` que se leyó: si cambió, no corre nada.
- **Solo lo declarado**: cada `verbo` tiene que ser `consulta` o uno de `acciones` de `[ventanas]`; si no, la ventana no
  sale (va a `fallas`). Lo que corre un botón llega por `POST /ventanas/accion`, que revisa lo mismo.
- **El estado es del módulo**: qué espera, lo respondido, lo aplazado. Lo que se hace en una página cierra la ventana en
  las demás cuando vuelven a preguntar; lo que llegó con la página cerrada sale al abrirla, una vez.
- **Los mundos**: el módulo da solo lo del mundo que se le dice (lo de `mundo` "" sale en todos) y telar descarta lo que
  diga ser de otro: lo de otro mundo no llega a la página, ni su nombre ni cuántas.
- **El silencio**: «no molestar» (el ícono de la campana en la banda, o ⌘K), por máquina, y solo durante una reunión del
  calendario en curso (una cita con otras personas que no se rechazó). Mientras, no sale ninguna y se pide solo cuántas
  esperan; al terminar, salen.
- **No roba teclas**: si se está escribiendo (una tecla hace menos de 1,5 s) o el foco está en un campo (una caja, la
  terminal, un lienzo), la ventana sale quieta, sin fondo y sin tomar el teclado; lo toma con un clic en ella, o sola
  cuando el foco sale de los campos y pasa un rato sin teclear.

Las abre `pagina/src/web/ventanas.ts` (sobre `abrirVentana`, con los botones de la casa) y las sirve
`telar.servicios.ventanas`.

Un tipo de objeto con `listar` y `buscador = true` se busca también en ⌘K, en su grupo (con su `plural`), en el mundo
puesto, con lo de otro mundo fuera, como lo demás de ⌘K; abrirlo es su vista, con sus acciones. Un objeto que no
vive en un archivo dice su mundo en `campos.mundo`.

**Su pestaña, como app.** `/pestana/<nombre>/` (en la página de telar) es la página con solo esa pestaña, sin la
cabecera ni la lista de hilos, y con un manifiesto propio: en el teléfono, Chrome la instala aparte de telar
(⋮ › «Instalar app»), con el nombre de la pestaña y el `icono` del módulo. El ícono se usa entero y recortado
(maskable): el dibujo, en el 80% del centro, sobre un fondo que llene el cuadrado. Sin `icono`, el de telar.

## `.telar/catalogo.toml`

El mismo nombre y la misma forma en cualquier repositorio: el oficial
([`nicorivas/telar-modulos`](https://github.com/nicorivas/telar-modulos)), el de un equipo (en el repositorio del
equipo) o cualquier otro.

```toml
version = 1                                       # la del formato

[modulos.saludo]
descripcion = "Saluda, para probar."
fuente = "https://github.com/ana/telar-saludo"    # su repositorio git
version = "v0.1.0"                                # una etiqueta o un commit, nunca una rama
autor = "ana"
etiquetas = ["prueba"]
telar = ">=0.6"                                   # la versión mínima de telar (opcional)

[modulos.saludo.permisos]                         # lo que pide, igual que en su modulo.toml (opcional)
red = ["example.org"]
```

`version` apunta a una etiqueta o a un commit: lo que se instala es lo que se revisó, no lo último de la rama.
`permisos`, si va, tiene que decir lo mismo que el `modulo.toml` de esa versión (`telar modulos revisar --catalogo
… --resolver` lo comprueba).

## De dónde se leen, y cuánto se confía en cada uno

| catálogo | dónde | en la página |
|---|---|---|
| el oficial | `nicorivas/telar-modulos`, con caché de una hora (`↻ buscar ahora` lo baja ya) | «revisado»: se instala con un clic |
| el de un equipo | el `.telar/catalogo.toml` de cada repo de `[repos]` (y de la raíz) | «del equipo»: se instala con un clic |
| otros | `[catalogos] fuentes` (una URL o una ruta) | «sin revisar»: solo desde la terminal |

```toml
[catalogos]
oficial = true                                    # false: no leer el oficial
fuentes = ["https://example.org/.telar/catalogo.toml"]
```

Un nombre que aparece en dos catálogos queda con el primero (el oficial, después los de los repos, después los
otros), y se dice. Un módulo suelto (`telar modulos instalar <url>`) también es «sin revisar».

## Publicar en un catálogo

`telar modulos publicar` revisa el módulo, etiqueta la versión (si no lo está) y la sube, arma su entrada y abre un
PR al repositorio del catálogo con `gh`: el oficial, o el de un repo de `[repos]` (`--catalogo faro`). Si el
módulo ya estaba, la entrada se reemplaza y el PR muestra la de antes. En el oficial, la revisión del PR baja el
módulo en esa versión y comprueba su manifiesto (`telar modulos revisar --catalogo .telar/catalogo.toml
--resolver`); después lo lee quien mantiene telar y lo mergea, o no.

Una versión nueva es otra etiqueta y otro `publicar`. Quien lo tenga instalado ve «actualizar a vX.Y.Z» en ⚙
módulos, y al actualizar, si lo que pide cambió, se lo dice.
