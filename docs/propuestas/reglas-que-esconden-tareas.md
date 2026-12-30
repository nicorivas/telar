# Reglas que esconden tareas

Inventario y propuesta, 27 de diciembre de 2026. La persona decidió lo suyo el mismo día, y la primera parte está construida: la consulta única,
«lo mío» y lo que cada vista escondía. Falta la fila: pasa a ser una tabla con columnas.

La regla con que se mide todo ([../principios.md](../principios.md)): **una tarea abierta de la persona no desaparece de una lista por
ninguna razón que ella no pueda ver en su fila**. Lo que una vista deja fuera lo dice ahí mismo, con cuántas son y un clic para verlas. La excepción es el mundo puesto (abajo).

## Lo que decidió la persona

1. **El mundo** filtra y no lo dice: con uno puesto, las tareas de otro no se ven, no se cuentan y no se nombran, tampoco las suyas. El 27
   de diciembre había decidido contarlas («mundo: trabajo · 6 tuyas en el otro»); el 29 lo deshizo: «los otros mundos no se mencionan en
   un mundo». Para verlas se cambia de mundo, o se pone ambos.
2. **«Lo mío»** es lo primero que se ve, en vez de la revisión.
3. **«Algún día»** se cuenta al pie, «4 para algún día», con un clic.

## La vista por defecto: «lo mío»

Una sola lista, sin secciones, con todo lo abierto de la persona, en este orden:

1. las urgentes: prioridad 0 o 1, y las que esperan una decisión suya;
2. las vencidas, la más atrasada primero;
3. las de hoy;
4. el resto, por importancia. Una pospuesta va donde le toca por importancia, con su día en la fila.

Arriba quedan cuatro filtros: **mías** (puesto), **urgentes**, **vencidas** y **todas**, y el responsable. Los demás (mundo, área, estado,
producto, tamaño, clase) van en un solo menú, «filtrar». Se retiraron «por revisar» (está en la revisión), «deuda» (son vencidas), «con estrella», «sin fecha» y «en curso» (la fila lo
dice). La revisión sigue como un orden, para quien ordena la casa: cierres por confirmar, sin dueño y huecos.

## Cada regla que hoy esconde una tarea en la lista

| Regla | Qué esconde | Dónde se decide | Propuesta |
|---|---|---|---|
| Pospuesta (`desde`) | la que todavía no toca | `ordenes/pendientes.py:separar`; `vista.ts` | **Hecho**: está en su lugar, con su día |
| Interruptor «próximas» | lo mismo | `dia.ts` | **Hecho**: eliminado |
| Filtros guardados | lo que no calza con lo elegido otro día | `vista.ts:aplicarTareas` | **Hecho**: pastillas, «esconden N tuyas» y «quedaron puestos de antes» |
| Copia atrasada | lo que no ha llegado a esta máquina | `git`, `repos_al_dia.py` | **Hecho**: aviso sobre la lista, juntar solo y `telar doctor` |
| Mundo | lo del otro mundo | `panel.ts:delMundo`, `web/mundo.ts:seVe` | Queda, y no se dice: es la excepción a la regla (`dia.ts:soloDelMundo`), desde el 29 de diciembre |
| «Mías» | lo que no es de la persona | `dia.ts:esMia`, `telar.mias` | Queda. «Todas» está a un clic, con su cuenta |
| Fuera de formato | una casilla mal escrita, también si es suya | `dia.ts:fueraDe` | **Hecho**: en «todas», con su motivo en la fila. Una casilla nunca es «mía» |
| La revisión | lo de otros que está en orden | `vista.ts:seccionRevision` | **Hecho**: ya no es la vista por defecto |
| Cierres inferidos | la que telar dio por cerrada | `dia.ts:cierres` | **Hecho**: en «lo mío», con «¿se cerró?» en la fila, hasta confirmarla |
| «Algún día» | las de ese estado | `lista_tareas.py:apartar` | **Hecho**: se cuentan al pie, con un clic |
| Pestaña de un proveedor | las de un feed | `dia.ts:pendientes` | **Hecho**: si es de la persona, también en la lista |
| Resueltas en esta visita | la que quedó abierta tras contestar su decisión | `lista-tareas.ts:lista` (`decididas`) | **Hecho**: eliminado; la fila sale cuando la tarea se cierra |
| Tipo o repositorio que esta máquina no lee | las de una carpeta sin `.telar/tareas.yaml` o fuera de `[repos]` | `tareas_de_carpeta.py` | Visible en `telar doctor`, que ya las compara entre máquinas |
| Archivo que no se entiende | la mal nombrada o ilegible | `tareas_de_carpeta.py`, `indice.py` | **Hecho**: la falla sale en cada lista, también en `telar buscar` |

No existe un archivo de tareas (una carpeta de «archivadas»): lo más parecido es `fuera:` en `.telar/tareas.yaml`.

Los filtros esconden solo si se eligen, y se ven como pastillas.

## Cada lugar que listaba tareas, y qué dejaba fuera

Así estaba antes. Todos pasan ahora por la consulta única, menos los que dicen «queda».

### En la página

Casi todas salen de `GET /hoy`, que da las pospuestas aparte, en `proximas`: cada vista que leía solo `pendientes` las perdía.

| Lugar | Función | Qué deja fuera sin decirlo |
|---|---|---|
| Tareas | `lista-tareas.ts`, `vista.ts` | lo de la tabla anterior |
| Tareas › esperando | `esperando.ts:pintar` | pospuestas y fuera de formato |
| Táctica › Hacer | `tactica.ts:quehaceres` | pospuestas, también las urgentes; fuera de formato; la que tiene una decisión que no llegó |
| Táctica › Decidir | `tactica.ts:decidir` | nada: el tope de 3 dice «+N más», y no corta lo urgente |
| Táctica › Ahora | `tactica.ts:detalleAhora` | del plan del día, la que está pospuesta |
| Proyectos, columna «tareas» | `proyectos.ts:cuentasPendientes` | pospuestas |
| Iniciativas, «próximo paso» | `proyectos.ts:proximos` | dice «sin próximo paso» si solo hay pospuestas |
| Un proyecto, su resumen | `proyectos.ts:htmlResumen` | «3 de N» no cuenta las pospuestas |
| Un proyecto, sus pendientes | `proyectos.ts:htmlPendientes` | nada: «N próximas», plegadas |
| Bloques de un módulo (correo) | `bloques.ts:htmlItem` | dice «cerrada» de una que no está en el día |
| Pestaña de un proveedor | `tareas.ts:pintarPestana` | pospuestas |
| Todo | `todo.ts:fuentes` | su número no suma las pospuestas; buscando, sí salen |
| ⌘K | `web/hallados.ts` | corta en 8 por grupo (queda: es un buscador) |
| Un hilo (globo de la barra) | `hilos.ts:tooltip` | nada: son casillas, y dice «+N» |
| Contestar una decisión | `ficha-contestar.ts:otrasDelProyecto` | nada: «N tareas abiertas más» |

El teléfono usa las mismas funciones. En calendario, equipo, agentes y avisos no hay listas de tareas.

### En la terminal y la API

| Lugar | Función | Qué deja fuera sin decirlo |
|---|---|---|
| `telar hoy` | `ordenes/hoy.py` | con `--local`, todas las de archivo |
| `GET /hoy` | `servicios/hoy.py` | «algún día» |
| `telar pendientes` | `servicios/pendientes.py` | sin `--proveedores`, las de archivo; con la lista vacía, no dice las pospuestas; `--limite` no dice cuántas cortó |
| `telar objeto tarea:` | `objetos.py:Tarea.listar` | con `--mias`, las pospuestas; `--limite` no lo dice |
| `telar buscar` | `servicios/buscar.py:_tareas` | las fallas de lectura |
| Primer mensaje a un hilo de proyecto | `ordenes/proyectos.py:tareas_de` | pospuestas y fallas |
| Equipo | `equipo.py:tareas_visibles` | las que no llevan su etiqueta: es para compartir, no una lista de la persona |

## Por qué «mía» cambia de una máquina a otra

Una tarea es de la persona si está abierta y espera una decisión suya; o si la tiene una persona, dice qué se lo impide a un agente y
su dueño es ella; o si es trabajo propio en un repositorio que lo declara (`mias.py`). Eso se calcula en cada máquina con lo que hay en
ella: su copia de los archivos y de las decisiones, su `[repos]`, el nombre de la persona (de la configuración o de git) y
las reglas de `.telar/tareas.yaml` y `.telar/equipo.yaml`. Con una copia atrasada, la misma tarea puede no ser suya.

- **Hecho**: `telar doctor` compara las de cada máquina y dice cuáles faltan y por qué. La página avisa de la copia atrasada.
- **No se hace**: que mande la respuesta de la copia más nueva. Pediría consultar a las demás máquinas cada vez que se abre la lista, y el
  servidor ya se saturó el 27 de diciembre por recorrer tareas de más. La diferencia la dice `telar doctor`.
- **Avisado, sin resolver**: un solo nombre para la persona, en `.telar/equipo.yaml`. `telar doctor` dice cuándo no calza. Hoy «ana» puede ser dueña de una tarea y no quien contesta su decisión.

## El diseño

**Una sola consulta.** `telar.lista_tareas` en Python y `dia.ts` (`todasDe`, `cortar`, `diceResto`) en la página: el mismo orden, la misma forma
de cortar y las mismas razones. No hizo falta una ruta nueva: `GET /hoy` ya trae todo, y se le sumó `algun_dia`.

**Lo que no cabe se dice** con su razón: «12 tareas más (4 pospuestas, 8 sin fecha)». Una urgente de la persona no se corta nunca.

**La prueba.** `pagina/pruebas/tareas-en-cada-vista.mjs` pone una tarea de cada situación en cada vista (tareas en todos los órdenes, esperando,
Táctica, un proyecto, la tabla de proyectos y Todo), y falla si una no se ve ni se cuenta. También falla si un archivo nuevo lee las
tareas del día sin estar en ella. No tiene fallas esperadas. En la terminal, `EnCadaLista`.

**El doctor** compara lo que dan el día, `telar objeto tarea:` y `telar pendientes` con el total de las abiertas de la persona. Lo que dibuja la página lo
cubre la prueba, no el doctor: para compararlo habría que abrirla.

## La fila única

### El responsable, a un clic

Un ícono fijo en la fila, no en el «⋯», que dice quién la tiene (iniciales, o el ícono del agente). Un clic abre un buscador con «yo», el
equipo y los agentes. Se resalta si no tiene dueño o está fuera de formato, y el filtro por responsable va junto a él.

Hoy `asignar` escribe el dueño, borra el impedimento y a veces cambia quién la tiene. No hay cómo deshacerlo. Falta:

| Dónde | Qué falta |
|---|---|
| La acción | una sola que cambie `dueno`, `quien_la_tiene`, `impedimento`, `espera` y `estado`: hoy son `asignar`, `pasar` y `esperar` |
| | revisar las reglas del repositorio al asignar (`exigir.py` lo hace solo al crear) y devolver qué dato falta |
| | devolver los valores de antes, para deshacer, con la versión del archivo |
| El equipo | los candidatos de cada repositorio, con su clase: persona, agente o tercero. Hoy son los dueños que ya aparecen en alguna tarea |
| | el nombre con que ese repositorio llama a la persona |
| La página | el ícono con quién la tiene (hoy se ve solo «→ nombre», si es de otro), el formulario corto y el «deshacer» por unos segundos |

### La unidad, con su tipo

En la segunda línea, antes del nombre, el tipo de la unidad con el ícono y la palabra de la pantalla de proyectos: «[ícono] negocio ·
Molino». Un clic en el tipo filtra por él. Si la carpeta no es de una unidad, «sin unidad».

El mapa de tipo a ícono y nombre ya está en un solo lugar: `web/listas.ts` (`todas`, `enLista`, `iconoDeLista`), con lo que declara la
configuración. Una unidad puede estar en dos tipos si no hay ninguno declarado; ahí falta una función, `tipoDe(unidad)`, que elija el
primero en el orden de las pestañas, y que proyectos también use.

De dónde sale hoy esa línea:

| Vista | Qué muestra | Función |
|---|---|---|
| Tareas | el nombre corto del proyecto; si no es de la casa, su carpeta; sin proyecto, el mundo | `lista-tareas.ts:fila` |
| Un proyecto, proveedor | el nombre corto, en una columna, o nada | `fila-tarea.ts:filaTarea` |
| Táctica | `donde`, un texto, solo si no tiene detalle del impedimento | `componentes/tactica.ts` |
| Todo y ⌘K | la carpeta que devuelve `telar buscar` | `web/hallados.ts` |
| `telar hoy` | nada | `ordenes/hoy.py` |

Falta que todas reciban la unidad, y no un texto: `GET /tareas/lista` la da resuelta (`unidad: {ruta, nombre, tipo}`), y el componente la
dibuja. El filtro por tipo es un grupo más de los que ya hay.

## Lo que falta

1. La fila, como una tabla con columnas que ordenan y celdas que se editan.
2. La unidad con su tipo, y el responsable a un clic: primero la acción única y deshacer; después el ícono.
3. Un solo nombre para la persona en todos los repositorios. Mientras, `telar doctor` avisa cuando una máquina la llama de otro modo.
