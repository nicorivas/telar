# Tareas por proyecto

Estado: **la primera parte está hecha** (23-dic-2026): leer, escribir, validar y convertir. **La segunda vuelta**
(24-dic-2026) responde lo que se vio al probarla en dos proyectos (abajo, decisiones 15 a 18). Cómo es quedó en
[perfil.md](../perfil.md#las-tareas-de-cada-proyecto-telartareasyaml) (qué declara un repositorio),
[contratos.md](../contratos.md#las-que-viven-junto-a-lo-suyo) (qué entrega) y
[arquitectura.md](../arquitectura.md#las-tareas-que-viven-junto-a-lo-suyo) (cómo está hecho). Aquí queda por qué se
decidió así y lo que falta. No queda nada retenido: cerrar con razón, «mías» y exigir los campos al crear (12, 13 y 14) se
hicieron el 24-dic-2026.

## Por qué

Un repositorio de trabajo que comparten varias personas quiere guardar sus tareas en archivos, cada una en la carpeta
de su proyecto (`proyectos/faro/tareas/far-3f9a.md`), y que cualquiera las lea y las escriba con un editor, tenga
telar o no. Su convención usa el formato de archivo de telar (los mismos estados, la misma historia, los mismos
impedimentos) y le suma cuatro campos: `quien_la_tiene` (agente, persona, tercero o nadie), `cierra_cuando` (qué hecho
la cierra), `sobre` (de qué trata) y `revisada`. Con ellos, una tarea abierta dice siempre quién puede moverla hoy y
por qué.

**Qué reemplaza.** En la carpeta que declara dónde van sus tareas y su prefijo, el archivo reemplaza a la casilla: se
convierte (`a_archivo`) y en su lugar queda el enlace. En las demás no reemplaza nada: el lector de casillas se queda.

## Lo decidido

| | choque | qué se decidió |
|---|---|---|
| 1 | qué significa `dueno` | no cambia: quién la trabaja |
| 2 | `proyecto`, relativo a qué | lo reemplaza `sobre`; el proyecto se deduce |
| 3 | dónde pueden vivir | en cualquier carpeta que el repositorio declare, también `**/tareas` |
| 4 | los ids, con varias carpetas | un prefijo y cuatro cifras al azar; sin prefijo, `T84` |
| 5 | en qué máquina | en la copia de aquí, como las casillas |
| 6 | mover el archivo al cerrar | no se mueve |
| 7 | esperar a otra tarea | `nadie` + `espera` + `tarea:<id>` |
| 8 | quién la tiene después de cada acción | lo pone telar, si el archivo trae el campo |
| 9 | los tipos de línea de la historia | es una lista abierta |
| 10 | el índice del README lo escriben dos | telar toca solo la línea de la tarea que cambia |
| 11 | subir al repositorio de un equipo | commitea; sube solo si se le dice |
| 12 | cerrar con razón | a un agente se le exige siempre; a la persona, nunca |
| 13 | qué cuenta «mías» | un impedimento que le toca a la persona, o una decisión suya abierta |
| 14 | exigir los campos al crear | solo donde el repositorio lo declara (`rige: true`); el rechazo enseña |
| 15 | el trabajo propio de una persona del equipo | una fila más: `persona` + `activa`, sin impedimento |
| 16 | quién la tiene, en una que no trae el campo | en una de proyecto lo pone igual; en la carpeta única, no |
| 17 | la que espera a otra tarea | vuelve sola cuando esa se cierra |
| 18 | el id de una que se mudó | va en `antes`, y `tarea:<id de antes>` lleva a la nueva |

**1. `dueno`** es quien la trabaja, una persona o un agente. Una con impedimento lleva a la persona que la hace, y se
omite si espera a un tercero o a una decisión. `asignar` y `pasar` siguen siendo las de siempre: `pasar` pone además
el nombre de la persona, porque en un repositorio compartido «persona» no dice cuál.

**2. `sobre`** es una lista: rutas, URL o identificadores con tipo (`pmo:98`). La primera ruta fija la carpeta donde
vive el archivo; sin ninguna ruta, es la raíz del repositorio. `proyecto` no se escribe: es la carpeta de proyecto más
cercana hacia arriba, según lo que telar ya reconoce como proyecto (el perfil), y es lo que se muestra y se filtra. En
la carpeta única `sobre` es solo una referencia: el archivo no se muda, y uno de antes que dice `proyecto:` se sigue
leyendo.

**3. Dónde.** `**/tareas` obliga a recorrer el repositorio. Medido en uno de 27.900 archivos y 4.600 carpetas: entre
0,1 s (con el disco en memoria) y 0,9 s (en frío). Por eso no se hace en cada lectura: lo hallado se guarda, y leerlo
cuesta 0,03 ms en el mismo proceso y 0,2 ms en otro. Se recorre de nuevo al minuto o cuando cambia el índice de git.
La alternativa, preguntarle a git (`git ls-files`, 27 ms), no ve la carpeta que alguien creó y no commiteó.

**5. En qué máquina.** Una tarea de proyecto vive en un repositorio clonado en varias máquinas y escrito con un
editor: no tiene una máquina suya. Lo que se paga: la que nació en otra no se ve hasta traerla con git, y dos cambios
a la misma en dos copias chocan en git, como en cualquier documento.

**6. Al cerrarse** se queda donde está. Moverla a `cerradas/` rompía sus enlaces y los de quien la enlaza, y el índice
ya lista solo las abiertas.

**8. Quién la tiene.** Plantear una decisión, `persona`; contestarla, `persona` si la tarea guarda un impedimento o si
su dueño es otra persona del equipo (15), y `agente` si no (quien responde puede cambiarlo con `editar`); esperar a
alguien, `tercero`; a otra tarea o para algún día, `nadie`; cerrarla, se quita. En la carpeta única, el archivo que no
trae el campo no lo recibe; en una de proyecto, sí (16).

**12. Cerrar con razón.** Un agente que cierra dice con qué se sabe que está hecha, o por qué no se hizo; sin eso, telar no la
cierra y le devuelve la orden para repetirla. A la persona no se le exige, tampoco en `caduca` o `descartada` (el primer
diseño sí): su clic es ya la fuente. telar mira que haya algo escrito, no que sea cierto ni que tenga una forma: exigir un
hash o una ruta dejaría fuera «lo dijo Ana el lunes», que es una buena prueba. Lo que se dedujo se acepta si lo dice
(`inferida:`): prohibirlo haría que se escribiera como cierto. Quién cierra se decide al revés que al firmar: ante la duda,
un agente. Si no, un script o un cron cerrarían sin decir nada, que es lo que se quiere evitar.

**13. «Mías».** Era mía la que no decía dueño, la que decía mi nombre y la casilla que heredaba el `responsable:` de su
documento: lo que nadie había mirado se veía como pendiente de la persona. Ahora solo lo es la que ella tiene que mover: con
un impedimento que le toca, o con una decisión suya abierta. La regla no se apoya en `quien_la_tiene`, que las de antes no
traen, sino en `impedimento` y `espera`. «Persona» no dice cuál: en un repositorio hace falta que el `dueno` sea ella; en la
carpeta única, sin dueño también vale, porque ahí `pasar` no lo escribe. Lo calcula telar y no la página, porque hay que
leer la decisión para saber si sigue abierta y quién la contesta. Donde el repositorio dice quiénes trabajan solo así
(`solo_con_impedimento`, abajo), para las demás también es suyo su trabajo propio. Una casilla no lo es: no puede decir ninguna de las dos
cosas. La lista vacía se leería como «no tienes nada que hacer», así que dice quién tiene las demás y las muestra con un
clic.

**14. Exigir al crear.** Validar avisa, y lo que solo avisa se acumula. Con `rige: true` una tarea sin una fila válida no nace.
Lo declara cada repositorio, cuando su equipo conoce la convención: un 422 a quien no sabe de qué le hablan es una pared. Por
eso el rechazo enseña: qué falta, qué vale, y la orden entera, con lo que ya se dijo y un hueco en lo que no. `quien_la_tiene`
se pide aunque telar lo pudiera deducir del dueño: decirlo es parte de aprenderlo, y el ejemplo ya lo trae puesto. A la persona
también se le exige, a diferencia de la razón al cerrar: esto es del repositorio, y lo leen los demás. Mudar una tarea desde
afuera es crearla ahí; dentro del mismo repositorio no, porque ya estaba. Lo escrito a mano sigue siendo de validar.

**15. El trabajo propio.** En un repositorio de equipo, «la tiene una persona del equipo y la hace ella» es lo común, y
la convención lo suma como fila: `persona` + `activa`, sin impedimento, con `dueno` una persona del equipo. Para algunas la
fila no vale: a ellas una tarea se les pasa con lo que se lo impide a un
agente o con una decisión, porque lo que es suyo sin más no se distingue de lo que nadie miró. Quiénes son lo dice el
repositorio (`solo_con_impedimento:` en `.telar/tareas.yaml`): sacarlo de quién es la persona de la instalación daba otra
respuesta en cada máquina, y con `rige` nadie habría podido crear su trabajo en la suya. Si no lo dice, sigue siendo la de la
instalación: la que no dice `dueno`, o lleva su nombre. Un `dueno` que es un agente tampoco vale: si la hace
él, la tiene un agente. Quién es del equipo lo dice el directorio del repositorio (`personas:` en `.telar/equipo.yaml`),
si lo tiene: así un agente que no es de esta máquina no pasa por persona. Sin directorio, es del equipo quien no es la
persona de la instalación ni un agente que se conozca aquí. Cuando una tarea de una persona del equipo vuelve a estar
activa sin impedimento (contestada, reabierta, de vuelta de una espera), la tiene ella y no un agente.

**16. Quién la tiene, sin el campo.** Una de proyecto que escribió una persona puede no traer `quien_la_tiene`. Su
convención lo pide, así que una acción de telar que cambia el estado lo pone. En la carpeta única las tareas son de
antes de estos campos, y una que no lo trae sigue sin él.

**17. Vuelve sola.** Cuando se cierra una tarea, las que la esperaban vuelven a `activa`, con quién la tiene como al
contestar una decisión y una línea en su historia que dice por qué. Cada máquina despierta lo que escribe: la que la
cierra, las de proyecto de su copia; la de la carpeta única, las suyas, también si el cierre le llega por el bus (y
entonces no toca su copia de los proyectos, para que dos copias no escriban el mismo cambio y choquen en git). Unir dos
tareas no despierta a las que esperaban a la que se va: pasan a esperar a la que queda, donde sigue el trabajo.

**18. Los ids de antes.** Una tarea que pasa de la carpeta única a un proyecto cambia de id (`T672` → `far-3f9a`), y lo
que la nombraba por el viejo se rompía. El viejo va en `antes`, y `tarea:T672` lleva a la nueva mientras ninguna otra
tenga ese id. `telar codigos` reconoce los dos. En `tareas/` solo se lee lo que se llama como una tarea del proyecto: un
`T672.md` copiado ahí no se lee, y se dice por qué.

**19. El índice no choca.** Dos copias que crean una tarea cada una escriben la misma zona del README, y git chocaba en
cada sincronizar. Un driver de git propio, `telar-indice`, que el repositorio declara en `.gitattributes` (`README.md
merge=telar-indice`), fusiona las líneas del índice como conjuntos de ids, y solo en los trozos que caen enteros dentro
de él: lo demás del README choca como siempre. No se regenera desde los archivos porque a mitad de un rebase el árbol no
tiene los del otro lado; eso lo hace después `telar tareas indice`, que además resuelve un choque que quedó dentro del
bloque. telar define el driver con `-c` en cada rebase suyo, sin escribir en la configuración de nadie, y no escribe el
`.gitattributes` de un repositorio: `telar doctor` avisa. Una tarea nueva entra en la lista ordenada por id, como pide
la convención: con ids al azar, dos que escriben a la vez casi nunca tocan la misma línea, y si caen en el mismo hueco,
el driver las ordena. Un bloque que no está ordenado no se reordena: la nueva se inserta igual, y el driver, si el de
«nuestro» no lo está, pone lo nuevo del otro lado después. validar no exige el orden. Un README sin la sección no lleva
índice, y validar no lo exige.

**20. Mudar una tarea.** Una tarea que resultó ser de otro proyecto se movía a mano: copiar el archivo, darle un id,
arreglar los dos índices y borrar el viejo. `mover` lo hace de una vez. Lleva el prefijo del destino; si cambia, el id
viejo va a `antes` (18), y si no, conserva el suyo, que ya es único. En el origen no queda nada: dejar una cerrada que
diga adónde fue serían dos archivos de la misma tarea, y `tarea:<viejo>` llevaría a la cerrada en vez de a la viva.
Quien la enlazaba por la ruta del archivo queda con el enlace roto: no se sabe quién la enlaza, y git guarda la
historia. Entre dos repositorios son dos commits; se escribe primero el destino, y si el origen no se puede borrar, se
deshace, para que no queden dos. Desde la carpeta única, la `T###` se borra con el `borrar` de siempre, también por el
bus.

**21. Las casillas que copian una tarea.** Una casilla con el id de una tarea (`<!-- id: T839 -->`, o uno de sus
`antes`), o que empieza con su código, es una copia: dos lugares para lo mismo, y al marcar uno el otro miente. Pasarla
a un archivo haría una tercera, así que `a_archivo` se niega, y esa es la opción conservadora. Lo que se hace es
marcarla, si la tarea ya se cerró, o unirla a la tarea: lo que dice de más va a su historia, y en su lugar queda la
línea del índice o una que la nombra. Nada lo hace solo: ni una pasada ni validar, que solo lo dice. Se marca `[x]`
aunque la tarea haya caducado o se haya descartado, porque los documentos no leen otra marca de cerrada: `[~]` se lee
abierta, y `[-]` no es una casilla.

## Lo retenido

Nada: lo último que se esperaba se hizo el 24-dic-2026 (12, 13 y 14).

## Lo que falta

- **Una de la carpeta única de otra máquina no vuelve sola** cuando lo que se cierra es una de proyecto: la máquina que
  la cierra tendría que preguntarle por el bus, en cada cierre, cuáles la esperan. Vuelve cuando se cierra una `T###`, y
  las de proyecto vuelven siempre.
- **Una decisión contestada donde no está la tarea.** Si la copia de esa máquina todavía no la tiene, la respuesta
  queda en la decisión y no en la tarea, que sigue esperando. Se dice (`[sin tarea]`) y no se corrige. La pasada de
  `telar decisiones caducar` podría anotarlas cuando lleguen.
- **La carpeta única no se valida** con `telar tareas validar`: sus tareas son de antes de estos campos.
- **El visor de documentos** muestra como texto los `<!-- id: f-… -->` que telar pone en las filas de un cronograma.
- **La ficha** no muestra por qué una está fuera de formato (lo dice `telar objeto`).
- **El `.gitattributes` de cada repositorio** lo escribe quien lo administra: `telar doctor` avisa, telar no lo escribe.
- **Un enlace a la ruta del archivo de una tarea que se mudó** queda roto: no se sabe quién la enlaza.
- **El estado de la tarea que copia una casilla** no sale en `fuera_de_formato` («copia la tarea T839», sin «hecha»):
  saberlo pide leer cada tarea copiada al listar, también en otra máquina. Lo dicen `a_archivo`, `completar`, `unir` y
  validar.
- **Una casilla `[x]` que copia una tarea abierta** no se dice: validar mira solo las abiertas.
