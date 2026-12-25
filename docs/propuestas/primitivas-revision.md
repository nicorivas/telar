# Revisión de las primitivas

Estado: **decidido** (15-dic-2026). La persona tomó las siete recomendaciones de abajo, y cambió la 2: una decisión
tiene una sola forma y un solo verbo, pero no un solo lugar. Dónde se muestra y se contesta lo decide cada vista. El
núcleo y el orden de aquí reemplazan a los de [primitivas.md](primitivas.md) (17-oct, commit `ded7a778`). El
documento mide esa ontología contra el código de hoy y contra [../principios.md](../principios.md) (4-dic). Las
cifras de uso son de una instalación de uso diario.

## Veredicto

La ontología tiene sentido como despiece técnico, pero no como plan de consolidación. Lo que acertó sigue en uso:
la dirección `tipo:id`, el objeto con su tipo y sus acciones, el agente separado del hilo, el mensaje con modos, el
encargo con su ciclo y el lugar propio, que volvió como hijo con rama. Falló en dos cosas. Se ejecutó traduciendo la
forma nueva a la vieja sin retirar ninguna, así que cada «primer paso» sumó una forma. Y está centrada en la máquina:
lo que los principios ponen al centro, la decisión que espera a la persona, se construyó después por fuera de ella
([lo-que-espera-a-la-persona.md](lo-que-espera-a-la-persona.md), 17-nov). Se conservan objeto, tipo, hilo, mensaje,
encargo y dirección. Se corrigen dos cosas: el cambio, que no se construyó y es lo que más falta, y el permiso, que
pasa a ser un caso de la decisión. Se descartan el sujeto, el modo consulta (ya retirado) y el disparador como pieza.
Nodo, lugar, vista y módulo quedan como infraestructura.

## Inventario

Once piezas y dos reglas. «Hecha»: anda y se usa. «Primer paso»: escrita y traducida a lo de antes.

| pieza | estado | evidencia | lo que falta |
|---|---|---|---|
| 1. Objeto | hecha | `telar objeto`, `/objetos/…`; once tipos de fábrica (`objetos.py:1319`), más los de los módulos | que las conexiones de una tarea nombren a la otra por su dirección |
| 2. Tipo | hecha | `ver`, acciones con parámetros y opciones, `listar` y `esperando` (`objetos.py:15-45`); `@máquina` lo resuelve allá | declarar qué campos se editan ([campos-editables.md](campos-editables.md)) |
| 3. Cambio | hecha | cada nodo numera lo que escribe, por colección (`telar.cambios`); `GET /cambios?desde=`, `/eventos` con el número, y el bus con el de origen (`telar.reparto`); la página pide solo lo que le falta (`pagina/src/web/cambios.ts`) | la historia de un objeto sacada de ahí; la vista de «qué cambió desde que miraste»; lo que se escribe por fuera de telar (paso 3) |
| 4. Sujeto | nada | «sujeto» no aparece en `src/`. La persona es una cuenta del bus (`telar bus`, `personas.py`) y el agente, un `agente.toml`; quién pidió algo lo guarda solo el encargo (`encargo.py:163-167`) | nada: se descarta (abajo) |
| 5. Hilo | hecha | existía; anota su agente (`de_agente.json`, `estado.py:18`) y tiene un solo dueño | — |
| 6. Mensaje | hecha | una orden, `telar mensaje`, a una dirección, una intención u otra persona (`servicios/mandar.py`); tres modos, y el que no lo dice avisa o se niega (`[mensaje] sin_modo`); el encargo es objeto y se usa: 136 en una máquina, 127 hechos | poner `sin_modo = "negar"` cuando la casa lo diga siempre; el estado por destinatario está a medias (`casilla.py:552-592`) |
| 7. Disparador | retirada | lo que corre solo es un periódico, a una hora o al cambiar algo (`al`, con filtro y freno: `al_cambiar.py`); la tecla es un mensaje guardado (`telar mensaje --guardado`). `[disparadores]` se traduce al leerse, y `telar doctor` escribe el que reemplaza a cada uno (paso 6) | borrar el alias |
| 8. Nodo | primer paso | publica su foto; `deseado.py` avisa del residente sin sesión y no reconcilia (sin cambios desde el 22-oct) | reconciliar |
| 9. Lugar | hecha para hijos | `telar hilo hijo --rama`, `fusionar`, `descartar` (`ramas.py`, 13-nov); aplazado para los demás hilos | — |
| 10. Vista | hecha | `[vistas]` en la configuración y en un `modulo.toml` (`telar.vistas`), y `telar vista`; la forma de antes se lee traducida a ella, avisa y se migra con una orden (paso 5) | retirar la forma de antes; las vistas de un objeto ([vistas.md](vistas.md), «Lo que queda») |
| 11. Módulo | hecha | dieciséis instalados; declaran órdenes, objetos, pestaña, app, periódicos, ventanas, fechas, contexto y permisos (`modulos.py:132`) | agentes y skills; la forma nueva de vistas y disparadores |
| Dirección | hecha | `direcciones.py`, el contexto de cada agente y la skill `/hilos` | conviven otras cuatro: `pendiente:faro:2` (retirada el 16-dic, paso 2), `rem:` en la página (`navegador/app.ts:121`), `usuario+hilo@servidor` y el enlace `[T228](T228.md)` |
| Permiso | primer paso | `permiso:<hilo>`, de solo lectura (`objetos.py:809-816`); `[permisos]` de un módulo, mostrado y no exigido; `[politica]` del `agente.toml` va al motor, pero ninguno de los cinco `agente.toml` en uso la declara | contestar fuera de la terminal |

## Lo que creció por fuera

**Las órdenes.** 43 en `ded7a778` (`ORDENES`, `cli.py:32`), 51 el 23-oct y 67 hoy: entraron 27 y salieron 3
(`remotos`, `enlace`, `web`). De las 27, solo cinco son piezas de la ontología (`tipo`, `objeto`, `serve`,
`disparadores`, `agentes`). Las nueve que primitivas.md mandaba fundir siguen todas (`encargar`, `atajo`,
`pendientes`, `pendiente`, `accion`, `seccion`, `bloque`, `app` y `resultado`), y también `correo`, que se iba. La
única fusión terminada es la del modo `consulta`, con alias que avisa (17-nov).

**Formas de hacer lo mismo**, contadas hoy:

| caso | formas | cuáles |
|---|---|---|
| mandarle algo a un hilo | 13 órdenes, 3 entregas | `mensaje`, `encargar`, `correo enviar`, `actuar`, `compartir --a`, `pendiente`, `nota` (mandarla), `atajo`, `reunion`, `proyectos abrir`, `periodicos --mensaje`, `disparadores`, `hilo hijo --texto`. Debajo hay tres entregas: la casilla, un hilo nuevo con su prompt y escribir sin mandar |
| listar o tocar tareas | 9 órdenes, 2 tipos | `pendientes`, `pendiente`, `tarea`, `tipo`, `objeto`, `fecha`, `hoy`, `buscar`, `esperas`; los tipos `tarea` y `pendiente`. Tres de ellas muestran la ficha de una tarea y corren sus acciones: `tarea`, `tipo tarea` y `objeto tarea:` |
| poner algo en la página | 14 | en la configuración `[vistas]`, `[bloques]`, `[apps]`, `[secciones]` y `[resultados]`; en un módulo `[pestana]`, `[app]`, `[resultado]` y `[ventanas]`; las órdenes `bloque`, `app`, `seccion`, `resultado` y `abrir` |
| lo que espera a la persona | 9 fuentes, 5 lugares | en la bandeja (`telar esperas`, `servicios/esperas.py:61`) entran el permiso, la pregunta en vivo, el `avance` de una tarea, el retenido y la pregunta del repositorio, y el permiso no se contesta desde ahí. Fuera de ella quedan la concesión de un módulo (su diálogo), el borrador de mensajería y las ventanas de un módulo (su pestaña) y el hilo que terminó sin que nadie lo viera (la barra) |

«Pendiente» nombra tres cosas: el tipo de una casilla, la orden que lleva algo a un hilo sin mandarlo y la lista de
todo lo que falta.

## La crítica, punto por punto

**Lo que estuvo bien.**

- *Las direcciones.* **Se sostiene.** Las usan las salidas JSON, las plantillas y el contexto de cada agente. Pero
  la regla decía «una sola forma» y conviven cinco (inventario).
- *El agente separado del hilo.* **Se sostiene.** El hilo anota su agente, y `telar agentes` lee los `agente.toml`.
  No se usan `instrucciones`, `memoria` ni `capacidades`, y ningún agente en uso declara su política.
- *Los modos y el encargo.* **Se sostiene.** 127 de 136 encargos terminaron hechos. Dos reparos. El modo por defecto
  es `pedido`, y por eso «un mensaje que no dice su modo despierta» figura en lo que todavía no cumple. Y la tabla de
  intenciones, la mitad más útil del mensaje, quedó en otra orden (`actuar`).
- *El lugar propio.* **Se sostiene.** Volvió acotado a los hijos de una funcionalidad, por una buena razón escrita en
  primitivas.md: los hilos de semanas alejarían su rama de la principal.
- *El cambio.* **Se sostiene, y es lo más fuerte de la crítica.** `/eventos` dice «vuelve a leer X» cuando cambia la
  hora de una carpeta. La página relee la colección entera y se defiende con un contador propio, porque «una tarea
  recién cerrada volvía» (`dia.ts:55-58`). El catálogo de avisos anota que la página «mostraba la copia vieja sin
  decirlo» (`pagina/src/componentes/catalogo-avisos.ts:82`). Sin el cambio, telar no puede decir *qué* cambió, que es
  la mitad de lo que el principio 5 pide de un vistazo.

**Lo que está mal.**

1. *Escrita antes de los principios y nunca medida contra ellos.* **Se sostiene.** Ninguno de los seis documentos
   de la ontología nombra a principios.md, y principios.md no nombra a ninguno. La atención aparece solo como campo
   del hilo; la decisión, solo como permiso. El modo consulta leía el estado de otro hilo y se retiró el 17-nov.
2. *El sujeto iguala a la persona y al agente.* **A medias.** primitivas.md los iguala solo «ante los permisos», y un
   modelo común de permisos puede expresar la asimetría (la política del agente pregunta lo que la de la persona
   permite). Pero nunca se construyó. La parte que sirve, registrar quién pidió y quién hace, vive en el encargo y en
   la historia de una tarea, sin sujeto. Se descarta por innecesario, no por contradictorio.
3. *Tarea y pendiente, dos tipos para una cosa.* **Se sostiene**, con un matiz: las dos fuentes son buenas. La
   casilla vive en el documento donde está el trabajo y la tarea en su archivo. La página ya las muestra en una sola
   lista (14-dic). Sobran el segundo tipo, el segundo juego de acciones (`pendiente --hecho` frente a `tarea
   completar`) y las tres órdenes de ficha. El arreglo cabe en la ontología: un tipo con dos lugares, que era lo que
   el «proveedor» de primitivas.md prometía.
4. *Once piezas en tres niveles.* **A medias.** primitivas.md ya las separa en tres títulos: «Datos», «Actores» y
   «Sistema». Lo que se sostiene es que las once se llaman igual «primitivas», que el tercer nivel es infraestructura
   y no vocabulario, y que el disparador está mal puesto entre los actores. Su forma «tecla» es la persona mandando
   un mensaje guardado: la letra del atajo «ya no se aprieta» (`ordenes/atajo.py:7`).
5. *Pensada para varias personas que no existen.* **No se sostiene en el hecho.** Al 17-oct ya estaban `persona`,
   `equipo`, `directorio` y `correo`. Hoy el bus tiene tres cuentas y otras dos personas publicaron su directorio
   en el día, además de una persona alojada en el servidor. Lo que sí se sostiene: a ellas no las sirvió la
   ontología, sino las cuentas del bus con sus roles. El sujeto y la política común no se necesitaron.
6. *Se implementó sumando capas.* **Se sostiene.** Hubo cinco primeros pasos el 22-oct (`d4d83fab`, `89efd90e`,
   `fec2d23b`, `61d1b3bf` y `4bb03ea3`). Vistas y disparadores traducen a lo de antes. Las órdenes pasaron de 43 a
   67 (primitivas.md decía «unas 45»). En una máquina de uso diario, la forma nueva de vistas tiene un uso y la
   de disparadores ninguno. Hay que corregir la cifra de caminos: no son ocho sino trece.

**Del núcleo propuesto.** *Cosa*: bien, con su historia, pero sin renombrar `objeto`. La persona nunca dice «objeto»
ni «cosa», dice «tarea» o «correo»: la palabra genérica es de los agentes y del código, y cambiarla agrega una forma.
*Persona, la única que decide*: demasiado fuerte. El principio 2 deja al agente decidir lo de su oficio que se puede
deshacer, y en el bus hay más de una persona, cada una sobre lo suyo. *Conversación por hilo*: no. Un hilo tiene
varias conversaciones en su vida (`/relevo`, la rotación, la mudanza), y muchos no son de la persona: residentes,
hijos, efímeros, periódicos. «Hilo» es la palabra de la barra y de los principios. *Decisión*: sí, y ya existe a
medias como `Espera` (`objetos.py:134`), una proyección que cada tipo da con `esperando`. Le faltan la recomendada,
qué destraba, un solo verbo para contestar y cuatro fuentes. *Infraestructura*: sí. Faltan dos piezas: el **cambio**,
que no cabe dentro de «cosa» porque la página necesita su número por colección, y el **proyecto**, el lugar que
recuerda (principio 3), del que cuelgan hilos, tareas, decisiones y mundos.

## El núcleo

Ocho piezas y una regla. Lo demás es infraestructura. De las ocho, la persona nombra siete: «objeto» no lo dice,
dice el tipo.

| pieza | qué es | de dónde sale | principio |
|---|---|---|---|
| **Persona** | decide lo irreversible, lo importante y lo de otra persona, y conversa | la cuenta del bus | 2 |
| **Agente** | prepara y recuerda; una definición con su política: qué hace solo y qué pregunta | `agente.toml` | 2 |
| **Hilo** | un agente trabajando en un lugar, con sus conversaciones; la persona entra cuando quiere | lo de hoy | 3 |
| **Proyecto** | el lugar que recuerda un trabajo: su carpeta, su README, su HANDOFF | el tipo `proyecto:` y el perfil | 3 |
| **Objeto** | lo que hay, con dirección y tipo. La tarea es un tipo con dos lugares, su archivo o una casilla | objeto + tipo | 5 |
| **Cambio** | lo que le pasó a un objeto, numerado por colección: su historia, y «qué cambió desde que miraste» | nuevo | 4, 5 |
| **Mensaje** | aviso, pedido o encargo, a una dirección o a una intención («trabajar en `tarea:T84`») | `mensaje` + `actuar` | 1 |
| **Decisión** | un objeto que espera a la persona: la pregunta, las opciones, la recomendada, qué destraba y cuándo vence; se contesta con un verbo. Su revés es la contestada, que espera al agente | `Espera` | 2 |

**La regla de la dirección** se queda. **La del permiso** se vuelve **la de quién decide**: el agente hace lo suyo
y lo reversible; lo demás es una decisión. El permiso del motor, la concesión de un módulo y el borrador que se aprueba
son clases de decisión. Tipo y proveedor, nodo, lugar (el worktree), vista, módulo y periódico son infraestructura.

## Orden de fusión

Primero lo que más le cuesta a la persona. Cada paso deja todo andando y retira con un alias que avisa en una línea
([../desarrollar.md](../desarrollar.md), «Lo nuevo dice qué reemplaza»).

1. **Una decisión, una forma.** La concesión de un módulo, el borrador de mensajería y la ventana que pide decidir
   entran a `esperando`: lo cambia cada módulo, no el núcleo. `Espera` suma `recomendada`, `destraba` y `vence`, y
   dice de qué trata (su dirección, o la del objeto que toca), para que la vista de ese objeto la encuentre. Un solo
   verbo, `contestar`, reemplaza a `responder` (tarea y pregunta), a `soltar` (retenido) y a la respuesta en vivo, que
   quedan como alias. La página tiene un solo componente que muestra y contesta una decisión. La bandeja lo usa, y
   cualquier otra vista puede usarlo después (la lista de tareas, la de un proyecto). El diálogo propio de concesiones
   (`concesiones.py`) y las ventanas de un módulo que piden decidir no se retiran por estar en otro lugar: dejan de
   ser otra forma. El permiso del motor va al final del paso, porque contestarlo fuera de la terminal sigue por
   decidir en [permisos.md](permisos.md). Fuentes fuera de la forma común: de **4 a 0**; verbos para contestar: de
   **varios a 1**. Lo piden el principio 2 («una decisión lista para tomarse, con sus opciones y la que el agente
   recomienda») y dos faltas escritas: «Los agentes producen más de lo que una persona revisa» y «Callar tiene un
   costo». Tamaño mediano. Riesgo medio: el permiso toca los ganchos del motor.

   **Hecho el 15-dic-2026**, salvo lo que sigue. `Espera` trae la forma común (`opciones`, `recomendada`, `libre`,
   `destraba`, `vence`, `sobre`, `contestable`; [../contratos.md](../contratos.md), «telar esperas --json»): de qué
   trata va en `sobre`, un campo propio, porque `enlaces` mezcla dónde se ve con de qué trata. `telar contestar` y
   `POST /objetos/<dir>/contestar` contestan todas; `responder`, `soltar` y `POST /hilos/responder` quedan como alias
   que avisan. La concesión (`concesion:<módulo>/<orden>`) y la ventana que pide decidir (`ventana:<módulo>/<id>`,
   con `decision`) entran a `esperando` en el núcleo; su diálogo y su ventana quedan donde estaban, con la forma común
   y el verbo común. La página tiene el componente «decisión» (`componentes/decision.ts`, en el catálogo), y Táctica lo
   usa. El contexto de cada agente y la skill `/hilos` dicen que lo que la persona decide va como decisión.
   Quedó afuera:
   - **El permiso del motor.** Sigue `contestable: false`: se contesta en su terminal. Para contestarlo afuera falta
     que el gancho del motor espere una respuesta que llegue por otro camino (hoy el diálogo es del motor y el gancho
     solo avisa), qué hacer si la terminal y la página contestan a la vez, y decidir en [permisos.md](permisos.md) qué
     permisos se pueden dar desde lejos.
   - **El borrador de mensajería.** Es del módulo de WhatsApp: le falta su `esperando` y su `contestar` (que niegue a
     un agente: el núcleo ya le pasa `por`).
   - **El módulo de preguntas.** Le faltan `destraba`, `vence` con hora, la acción `contestar` y que un hilo (no solo
     un agente residente) pueda preguntar sin declarar su carpeta.
   - **Las otras vistas.** La lista de tareas y la de un proyecto todavía no muestran sus decisiones: el componente se
     puede poner en cualquiera (`sobre` dice cuáles son suyas).
2. **Una tarea, un tipo.** La casilla pasa a ser un lugar del tipo `tarea`: `tarea:c-1a2b3c` (las de archivo son
   `T84`, así que no chocan), con `pendiente:` como alias. Lo que un lugar no tiene, como la historia en una
   casilla, el tipo lo dice en vez de esconderlo. `telar objeto` acepta una colección (`telar objeto tarea:
   --mundo trabajo`) y absorbe `tipo`. Se retiran `pendientes`, `pendiente` (es `actuar tarea:X --escribir`), `tarea`
   y `tipo`, con su contrato JSON como alias un tiempo. Formas: de **11 a 6** (`objeto`, `fecha`, `hoy`, `buscar`,
   `esperas` y un tipo). «Pendiente» deja de nombrar tres cosas. Lo piden el principio 5 y el «fuera de formato» del
   14-dic. Tamaño mediano. Riesgo medio: las skills y los contextos que llaman a esas órdenes.

   **Hecho el 16-dic-2026**, salvo lo que sigue. El tipo `pendiente` ya no existe: una casilla es `tarea:c-1a2b3c`, con
   `lugar: casilla`, los mismos nombres de campo y de acción que una con su archivo (`completar`, `asignar`) y, en `sin`,
   lo que su lugar no guarda. `telar objeto tarea:` (y `GET /objetos/tarea:`) da los dos lugares en una lista, con los
   filtros de `pendientes` y de `tipo` ([../contratos.md](../contratos.md), «Las tareas: dos lugares, un tipo»). La ficha
   de un proveedor y sus botones son la acción `ficha`. Formas: de **11 a 6**. `pendientes`, `pendiente`, `tarea` y
   `tipo` son alias con su mismo JSON que avisan por stderr, y las rutas de antes, con la cabecera `X-Telar-Alias`. El
   código, la página, el contexto de cada agente, las skills y los documentos usan la forma nueva.
   Quedó afuera:
   - **Retirar los alias.** Los llaman skills y contextos que no son de telar: cuando nadie los nombre, se borran.
   - **Los pedidos del bus** siguen llamándose `tarea` y `tipo`, y allá corren los alias (callados), para que dos máquinas
     con distinta versión se entiendan. Cambian cuando se retiren los alias.
   - **Nombres por dentro.** La fila de `telar hoy` sigue en la clave `pendientes`, la plantilla se llama `[agente]
     pendiente` y los módulos de Python, `pendiente.py` y `pendientes.py`. No son formas de hacer algo, y cambiarlos
     rompe a quien los lee.
   - **Una casilla con fecha se cambia en su documento.** `reagendar`, `priorizar` y las demás contestan 409 en una
     casilla, aunque el formato ya tiene `@deadline`: escribirlo desde telar es otro paso.
   - **La lista del día de la página** junta las filas de los proveedores (`telar hoy`) con las casillas
     (`GET /objetos/tarea:?lugar=casilla`): todavía son dos pedidos, porque un proveedor también trae eventos y lecturas.
3. **El cambio.** Cada nodo numera lo que escribe, por colección (`<estado>/cambios/<colección>.jsonl`: número,
   dirección, qué, quién). `GET /cambios?desde=N` entrega lo nuevo, `/eventos` avisa «tareas:812» y el bus lleva los
   números como hoy lleva el tema. `telar cambio <tema>` queda para quien escribe por fuera de telar (la CLI de un
   proveedor) y ahora numera. Se retiran la firma de carpetas de `_eventos`, el contador de `dia.ts` y los sondeos de
   respaldo. No baja ninguna cifra de formas, pero deja de mentir la copia vieja, la página puede decir qué cambió y
   el periódico «al cambiar» puede filtrar. Lo piden los principios 4 («nada se adivina») y 5 («qué cambió y qué la
   espera»). Tamaño grande. Riesgo medio: los escritores externos y el orden entre máquinas. Puede ir en paralelo
   con el paso 2, en otro hijo, porque toca otros archivos.

   **Hecho el 16-dic-2026**, salvo lo que sigue. Se numera en los puntos por donde escriben los tipos, las casillas y los
   servicios (`telar.cambios`), y una prueba falla si un archivo nuevo escribe y nadie dijo si se numera. Lo demás, en
   [../contratos.md](../contratos.md), «Los cambios»: la API, el aviso, el bus, y qué pasa cuando un nodo reinicia, cuando
   se borra `cambios/` y cuando una página trae un número que el nodo no conoce. Marcar hecha una tarea pedía el día
   entero; ahora pide esa fila (de 5 pedidos y 2,4 KB a 3 y 0,6 KB, con datos de juguete). La que cierra otro proceso se va
   de la lista en medio segundo; antes, a los cinco minutos. Salieron la firma de carpetas, el contador de `dia.ts` y
   cinco sondeos: las otras máquinas, la lista de hilos cada pocos segundos, la sesión que no está, lo que no subió de un
   campo y el pulso.
   Quedó afuera:
   - **Lo que nadie numera sigue con su sondeo**, anotado como deuda donde está. Cada minuto: la ficha de los hilos y las
     casillas (un documento editado a mano), los repositorios (un commit hecho con git), los archivos de aviso y los
     bloques con aviso (los escriben otros programas). Cada 5 minutos, los proveedores (el calendario, el correo). Cada
     10 segundos, las ventanas de los módulos; cada 90, lo que te espera, que junta varias fuentes; cada 30, la
     conversación de al lado, que la escribe el agente.
   - **Los hilos se releen enteros** cuando su número sube: solo las tareas piden las filas que cambiaron.
   - **La vista de «qué cambió desde que miraste».** Está en `GET /cambios`, con quién y cuándo; ninguna pantalla lo dice.
   - **Filtrar un disparador** por lo que trae el cambio: es el paso 6. Desde ahora `al = "cambio:tareas"` sale con todo
     cambio de una tarea, no solo con `telar cambio`; el freno de siempre (30 s, 12 por hora) lo contiene.
   - **La historia de un objeto** sacada de sus cambios: una tarea sigue escribiendo la suya en su archivo, y el registro
     guarda solo lo último.
4. **Un mensaje.** `telar mensaje` absorbe a `actuar`: el destino puede ser una dirección o una intención, con
   `--nuevo` y `--escribir`. Se retiran, como alias, `encargar` (es `--modo encargo`), `actuar`, `correo enviar` (una
   dirección de otra persona), `compartir --a <hilo>`, el mandar de `nota`, `reunion` y `proyectos abrir`
   (`mensaje proyecto:X --nuevo`). Formas: de **12 a 5**, tras el paso 2 (quedan `mensaje`, `atajo`, `periodicos`,
   `disparadores` y `hilo hijo`, que crea un lugar). La persona ya tiene una sola ventana, la instrucción
   ([instruccion.md](instruccion.md)): el costo de hoy cae sobre todo en los agentes. Lo piden los principios 5 y 6.
   Tamaño grande. Riesgo alto: el contexto de arranque, las skills y los ganchos de cada agente enseñan esas órdenes,
   y el correo cruza personas. El modo por defecto (pregunta 5) puede adelantarse como paso chico.

   **Hecho el 16-dic-2026**, salvo lo que sigue. `telar mensaje` le escribe a un hilo, a un agente, a una dirección
   (`tarea:T84`, `proyecto:…`), a una intención («trabajar en `tarea:T84`») o a otra persona, con `--nuevo`, `--escribir` y
   `--donde` (`telar.servicios.mandar`; [../contratos.md](../contratos.md), «`telar mensaje <destino>`»). Formas: de **12 a
   5**. `encargar`, `actuar`, `correo enviar`, `compartir --a <hilo>`, el mandar de `nota`, `reunion` y `proyectos abrir`
   son alias con su mismo JSON que avisan por stderr. Lo de una tarea con hilo abierto ya no se teclea en su entrada: va a
   su casilla, con su modo, su remitente y los frenos. Un mensaje sin modo avisa, y con `[mensaje] sin_modo = "negar"` se
   niega. Todo lo que telar le enseña a un agente dice el modo, y una prueba lo revisa. A otra persona se exige lo mismo
   que antes. Como el agente tiene permiso para correr `telar mensaje` sin preguntar, lo que llega a otra persona o abre
   un hilo pide, desde un agente, una bandera antes de la orden (`--otra-persona`, `--abrir`), que no calza con ese
   permiso: sin ella se niega, y dice la forma exacta.
   Quedó afuera:
   - **Negar por omisión.** De fábrica avisa. Se cambia cuando las skills y los programas de cada casa digan el modo.
   - **Retirar los alias.** Los llaman skills y programas que no son de telar. Una máquina con otra versión pide por ssh
     `telar encargar`, callado.
   - **`proyectos abrir` es `mensaje proyecto:X`, sin `--nuevo`.** Va al hilo del proyecto si ya lo tiene, que es lo que
     hacía la orden; `--nuevo` abre otro aunque tenga el suyo.
   - **La página sigue en sus rutas** (`POST /actuar`, `/encargos`, `/proyectos/abrir`, `/reunion`): ahí manda la persona,
     con un clic, y lo suyo se teclea en la entrada del hilo. Juntarlas en `POST /mensajes` es otro paso.
   - **Deducir el proyecto de una reunión** por su título, y recordarlo para la serie, quedó en la orden `reunion`.
     Hecho el 17-dic-2026: es un destino de `telar mensaje` (`reunion:"<título>"`), y el alias y la página usan el mismo
     servicio (`telar.servicios.reuniones`).

   De paso, **un agente ya no suelta ni descarta un retenido**: el permiso que instala telar cubría `telar mensaje
   --soltar`. Lo decide la persona, y telar se lo niega a un agente por cualquier camino, sin bandera. Tampoco puede
   mandar con `--tipo persona`, que llega como escrito por ella y reinicia la cadena de mensajes.
5. **Una vista.** `modulo.toml` declara `[vistas]` y deja de leer `[pestana]`, `[app]` y `[resultado]`; la
   configuración deja de leer las cuatro tablas de antes, de las que `telar doctor` ya avisa. `telar vista` reemplaza
   a `bloque`, `app`, `seccion` y `resultado`. Formas: de **14 a 5**. Lo pide el principio 6. Tamaño mediano. Riesgo
   bajo: la traducción ya existe, y lo que falta es borrar. Va tarde porque se configura rara vez.

   **Hecho el 16-dic-2026**, salvo lo que sigue. telar parte de `[vistas]`, en la configuración y en un `modulo.toml`
   (`telar.vistas`), y lo de antes se traduce a eso, no al revés. Un módulo puede traer varias: la principal de cada
   lugar se llama como él, y otra, `<módulo>-<clave>`. `telar vista` lista y muestra cualquiera; `bloque`, `app`,
   `seccion` y `resultado` son alias con su mismo JSON que avisan por stderr. `telar vista --migrar` pasa una
   configuración o un `modulo.toml` a la forma nueva: muestra la diferencia, escribe solo con `--si`, conserva los
   comentarios y el orden, y comprueba antes que se vea lo mismo. Las formas que se enseñan bajan de **14 a 5**: `[vistas]`
   en la configuración, `[vistas]` y `[ventanas]` en un módulo, y las órdenes `vista` y `abrir`.
   Quedó afuera:
   - **Retirar la forma de antes.** Va en dos tiempos, como el mensaje: hoy se lee y avisa en `telar doctor` y en `telar
     modulos`. Cuando nada la use, `[vistas] antes = "no"` deja de leerla, y después se borran su lectura, la migración y
     los cuatro alias, que todavía llaman skills de afuera.
   - **Las cuatro listas y las cuatro rutas.** `telar config --json` sigue dando `bloques`, `apps`, `secciones` y
     `resultados`, y la API, una ruta por lugar: las leen la página y las otras máquinas. `telar vista --json` ya da una
     sola lista.
   - **La segunda pestaña de un módulo** se ve y anda, pero en la página el ⚙ de su título y la marca «módulo» de ⚙
     pestañas siguen siendo solo de la principal.
   - **Las vistas de un objeto** ([vistas.md](vistas.md)).
6. **Los periódicos, sin disparadores.** Al revés de primitivas.md: queda la palabra que se usa. Un periódico gana
   `al = "cambio:tareas"` además del horario. El atajo es un mensaje guardado con su botón. Se retiran
   `[disparadores]` y `telar disparadores`, con alias, y `telar atajo` (es `mensaje` con lo guardado). Formas para
   mandar: de **5 a 3**. Lo pide el principio 6. Tamaño chico. Riesgo bajo. Necesita el paso 3 para filtrar.

   **Hecho el 16-dic-2026**, salvo lo que sigue. Un periódico con `al = "cambio:<colección>"` corre al cambiar algo, solo o
   además de su horario, con tres filtros (`que`, `direccion`, `quien`) y el freno de antes (30 s, 12 por hora), que ahora
   se declara (`pausa`, `por_hora`). Lo que escribe él mismo no lo hace correr, sin declararlo: su comando, el hilo que
   abre y el agente al que le encarga firman el cambio ([../configuracion.md](../configuracion.md), «Al cambiar algo»).
   Crearlo, editarlo o pausarlo rige al tiro, también desde la página. `[disparadores]` se lee y se traduce, y `telar
   doctor` escribe el que reemplaza a cada uno; `telar disparadores` es un alias con su mismo JSON. El atajo se manda con
   `telar mensaje --guardado <clave>`, y `telar atajo` es su alias; su botón sigue igual. Formas para mandar: de **5 a 3**
   (`mensaje`, `periodicos` y `hilo hijo`).
   Quedó afuera:
   - **Lo que no se reconoce como propio.** Dos periódicos que se disparan uno al otro, un comando que escribe por la API,
     o uno que le encarga a un agente desde adentro de un programa: los contiene el freno, no la firma.
   - **Pasarle el cambio al comando o al mensaje** (`{direccion}`). Hoy corre sin saber cuál fue; queda dicho en su última
     corrida. Con varios cambios juntos en una corrida habría que pasar la lista, y nadie lo ha pedido.
   - **Lo que cambió con el nodo apagado** no lo hace correr después. Para eso se le pone también un horario.
   - **La tabla sigue llamándose `[atajos]`**, y la página, `POST /atajos/{tecla}`. Es el nombre de un botón, no otra forma de
     mandar, y cambiarlo rompe la configuración de cada máquina.
   - **Borrar el alias** de `[disparadores]`: cuando ninguna máquina lo declare.

En total, mandar baja de 13 a 3, las tareas de 11 a 6, la página de 14 a 5, y una decisión tiene una sola forma.
Con los seis pasos hechos (16-dic-2026), salieron 14 órdenes, que quedan como alias, y entraron dos (`contestar`, del paso
1, y `vista`, del 5): de 67 a 55. Salieron cuatro con el paso 2 (`pendientes`, `pendiente`, `tarea` y `tipo`), cuatro con
el 4 (`encargar`, `actuar`, `correo` y `reunion`), cuatro con el 5 (`bloque`, `app`, `seccion` y `resultado`) y dos con el
6 (`disparadores` y `atajo`).

## Lo que esto le pide a principios.md

Aplicado el 15-dic, al decidirse. Le propuso:

- en «Lo que todavía no cumple», **una cosa, varias formas**: trece maneras de mandarle algo a un hilo, dos tipos
  para una tarea y cinco lugares donde algo espera;
- en «Lo que todavía no cumple», **la página no sabe qué cambió**: relee y adivina, y una copia vieja no lo dice;
- en el mecanismo de «La resta»: *traducir la forma nueva a la vieja no es restar*, hasta que la vieja se retira;
- en «Conexiones», esta revisión o el núcleo que salga de ella.

## Decisiones para la persona

1. **¿Qué pasa con primitivas.md?** (a) *Recomendada, elegida*: adoptar el núcleo de aquí; primitivas.md queda con una línea
   arriba que apunta a este documento y su lista de pasos se cierra. (b) Corregir primitivas.md por dentro.
   (c) Dejar las dos.
2. **¿Hasta dónde se unifica la decisión?** (a) *Recomendada*: la superficie y el verbo; cada fuente sigue viviendo
   donde vive, como ya recomendó lo-que-espera-a-la-persona.md. (b) También el almacenamiento: un tipo `decision`
   con archivo propio, al que migran todas. (c) Solo meter en la bandeja lo que falta, sin verbo común.
   **Elegida (15-dic): la forma y el verbo, no el lugar.** Para la persona, el lugar único es una decisión de
   interfaz, demasiado fuerte para un principio. Puede querer decidir en la lista de tareas o en la vista de un
   proyecto. Cada decisión sigue guardada donde vive. Tiene una sola forma y se contesta con un solo verbo. Cada vista
   decide si la muestra, y la bandeja es una de esas vistas.
3. **¿Cómo queda la tarea?** (a) *Recomendada, elegida*: un tipo con dos lugares, el archivo o la casilla (`tarea:c-…`).
   (b) Dos tipos con una lista común, como hoy. (c) Una sola fuente: las casillas pasan a ser tareas.
4. **¿Con qué orden se listan las tareas?** (a) *Recomendada, elegida*: `telar objeto tarea:`, una orden para todo objeto.
   (b) `telar tareas`, más fácil de adivinar, con una palabra más. (c) Seguir con `telar pendientes`.
5. **¿Qué hace un mensaje entre hilos que no dice su modo?** (a) *Recomendada, elegida*: se niega y pide el modo; telar no
   adivina. (b) Es `aviso` y no despierta. (c) Sigue siendo `pedido`, como hoy.
6. **¿El orden de arriba?** (a) *Recomendada, elegida*: decisión, tarea, cambio (en paralelo con la tarea), mensaje, vista y
   periódicos. (b) El cambio primero, porque es lo que más pidió el trabajo de la página este mes. (c) El mensaje
   primero, porque es lo que más órdenes retira.
7. **¿Se descartan el sujeto y la política común de personas y agentes?** (a) *Recomendada, elegida*: sí. A las otras
   personas las sirven las cuentas del bus, y quién pidió y quién hace queda en el mensaje, el encargo y el cambio.
   (b) Se guardan para [telar-para-otros.md](telar-para-otros.md).

## Conexiones

- [primitivas.md](primitivas.md): lo que se revisa, con sus cinco diseños por paso.
- [../principios.md](../principios.md): contra lo que se mide; «Lo que esto le pide» dice qué le cambiaría.
- [lo-que-espera-a-la-persona.md](lo-que-espera-a-la-persona.md): la bandeja y `Espera`, de donde sale la decisión.
- [instruccion.md](instruccion.md): `actuar`, de donde sale el destino por intención del mensaje.
- [mensajes-con-modos.md](mensajes-con-modos.md), [vistas.md](vistas.md), [disparadores.md](disparadores.md) y
  [permisos.md](permisos.md): los pasos 4, 5 y 6 y el permiso como clase de decisión.
- [telar-para-otros.md](telar-para-otros.md): a quién servía el sujeto.
