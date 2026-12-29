# Rutinas: lo que se repite, con la prueba de que se hizo

Estado: **construida** (29-dic-2026): el tipo, las pruebas que se leen en la máquina, `telar rutinas` y la vista «tareas ›
rutinas». Cómo es de verdad (los campos, las pruebas, la cuenta y las acciones) está en `docs/contratos.md`, «`telar rutinas
--json`»; esto queda como el porqué. Faltan `cita`, `minuta` y `comando` (abajo, «Lo que falta»).

**Qué reemplaza.** Nada en telar seguía si lo que se repite se hizo, así que no hay una pieza que quitar. Reemplaza seguirlo a mano
(«¿se hizo la daily?»), y el catálogo deja de tener la única vista. No suma almacén, motor ni periódico.

## Por qué

Una gerencia, y una vida, tienen cosas que se repiten: el plan del día, la revisión del tablero los lunes, los 1:1
cada dos semanas, el diagnóstico de cada mes. Lo difícil no es acordarse de que existen: es saber, una mañana
cualquiera, cuáles se hicieron y cuáles se están cayendo. Seguir eso a mano es otra tarea más, y se abandona.

La idea: **cada rutina dice con qué prueba se sabe que se hizo**, y la vista lo calcula. El plan del día deja un
archivo; la reunión de líderes, su minuta; el resumen comercial, una tarea cerrada. Si la prueba está, la rutina está
al día sin que nadie marque nada. Lo que no deja prueba se marca a mano, y es la excepción, no la regla.

No es una lista de tareas: una tarea se hace una vez y se cierra; una rutina vuelve. Tampoco es el calendario: el
calendario dice cuándo hay reunión, no si quedó la minuta.

## Qué es una rutina

| campo | qué dice | ejemplo |
| --- | --- | --- |
| `nombre` | cómo se llama | Plan del día |
| `cada` | cada cuánto | `día hábil`, `lunes`, `14 días`, `mes`, `trimestre`, `calendario "Daily del área"` |
| `quien` | quién la hace | `yo`, una persona (`Rafa`), un agente (`agente:Analista`) |
| `prepara` | lo que la deja lista, si hay | `periodico:planear`, `skill:preparar-reunion` |
| `prueba` | con qué se sabe que se hizo; sin esto, se marca a mano | `archivo planes/{fecha}*.md` |
| `mundo` | de qué parte de la vida es (como las tareas) | `trabajo` |
| `desde` | desde cuándo rige: antes no se le pide prueba | 2026-11-01 |

Más abajo, qué es, en prosa, y una `## Historia` que solo crece por el final: las marcas a mano y los cambios.

## El archivo

Un archivo por rutina, como las tareas del tipo `tarea` (`docs/arquitectura.md`, «Los tipos»): arriba una clave por
línea, sin YAML; un campo vacío no se escribe; lo que el formato no reconoce se conserva.

```markdown
---
nombre: 1:1 con Rafa
cada: 14 días
quien: yo
prepara: skill:preparar-reunion
prueba: cita "1:1 Rafa" y nota personas/rafa.md
mundo: trabajo
desde: 2026-11-17
---
Cada dos semanas. La nota de la ficha dice lo conversado y lo que quedó.

## Historia
- 2026-11-17 [creada] desde el método de gerencia
```

Una sin prueba, con sus marcas:

```markdown
---
nombre: Revisión semanal
cada: viernes
quien: yo
---
Mirar la semana entera: qué se cumplió, qué se mueve.

## Historia
- 2026-11-13 [hecha] a mano
- 2026-11-20 [hecha] a mano
```

## Dónde vive

Cada repositorio declara su carpeta de rutinas en `.telar/rutinas.yaml` (como `.telar/registro.yaml` o
`.telar/tablero.yaml`), y telar junta las de todos:

```yaml
carpeta: operacion/rutinas     # un <slug>.md por rutina
```

Lo abierto de un equipo (la daily, la revisión del tablero, el resumen comercial) va en el repositorio del equipo,
que todos ven. Lo de una persona (su plan del día, sus 1:1, su retro) va en el suyo. Un 1:1 es de quien lo lleva: la
rutina vive en el repositorio de esa persona, aunque la cita sea de dos.

## Las pruebas

Cada clase de prueba es un comprobador: dado el texto de `prueba`, la cadencia y un rango de fechas, dice en qué días
hay prueba. La vista se queda con la última. Lo de la máquina se lee donde viven los archivos (como las tareas,
`en`), sin salir de ella; lo de afuera (el calendario) pasa por su proveedor.

| clase | se escribe | cuenta como hecha el día que… |
| --- | --- | --- |
| `archivo` | `archivo planes/{fecha}*.md` | existe un archivo que calza; `{fecha}` es AAAA-MM-DD, `{semana}` AAAA-Wnn, `{mes}` AAAA-MM |
| `minuta` | `minuta reuniones/` | hay una minuta de la reunión de ese día en esa carpeta (por su fecha) |
| `cita` | `cita "1:1 Rafa"` | el calendario tiene un evento pasado que calza, al que la persona fue; con `y nota <archivo>`, además el archivo tiene una línea de ese día |
| `resultado` | `resultado planear-semana` | `telar vista <clave>` tiene el de ese día |
| `tarea` | `tarea #resumen-comercial` | se cerró como hecha una tarea con esa etiqueta |
| `linea` | `linea bitacora.md` | el archivo tiene una línea con esa fecha |
| `comando` | `comando ["horas", "--sello"]` | el programa dice esa fecha (para lo que vive en otro sistema: un sello en una planilla) |

Una prueba puede ser débil, y se dice: que exista el archivo de la semana del tablero no prueba que alguien lo leyó.
La rutina lo anota en su prosa; la vista no lo oculta.

## El estado

De la cadencia sale qué periodos se piden; de las pruebas y la historia, cuáles se cumplieron. La tabla de estados está en
`docs/contratos.md`. Lo que esta propuesta no decía, y se decidió el 29-dic:

- **Lo de una ventana** (`semana`, `mes`, `trimestre`) vence cuando termina. Un mes sin prueba está en «este mes» hasta el último día.
- **Pausar** no esconde lo que ya se debía.
- **Saltar** un periodo pide una razón, no cuenta como atraso y no se ve como una hecha.
- **Una cadencia nueva** rige desde que se cambia; lo anterior se cuenta con la vieja.
- **La hora no cuenta**: toca hoy hasta que termina el día.
- **Las de otros** se ven, con su filtro, y no son un atraso de la persona.
- **Si no se puede mirar la prueba**, no se sabe: lo dice, y no la da por atrasada.
- **Si una edición pide trabajo**, `preparar` crea su tarea (`clase: cadencia`), cuando se le pide.

## Marcar a mano

Solo donde no hay prueba. El ✓ deja `- AAAA-MM-DD [hecha] a mano` en su historia, y esa línea hace de prueba. Una
rutina con prueba no ofrece el ✓: si la prueba no aparece, lo que falta es la prueba (la minuta, el archivo), no la
marca. Si la prueba elegida no sirve, se cambia la prueba.

## La vista y la orden

- **`tareas › rutinas`**: una subpestaña de tareas, tras las pendientes y esperando, con la barra, el buscador y el filtro de quién
  (tuyas, de otros, de agentes). Una sección por estado, solo las que tienen algo; al día, en pausa y las que no empiezan, plegadas.
  Cada fila: el estado en su círculo, quién la hace, el nombre y cada cuánto, la tarea de su edición, cuándo vuelve a tocar y cuándo se
  hizo; debajo, qué falta, su prueba y qué la prepara. Al pasar el mouse: ver la prueba, crear la tarea, saltarla y, si no tiene
  prueba, marcarla. Con rutinas inventadas, en todos sus estados: `/componentes#rutinas`.
- **`telar rutinas [--json]`**: las mismas, con su estado; `telar rutina marcar|saltar|pausar|reanudar|preparar|editar <slug>` y su dirección
  (`rutina:<repo>/<slug>`), para que un agente las lea y Táctica cuente las atrasadas.

## Cómo encaja

Un **tipo** `rutina` (`telar.tipos`, como `tarea`): el modelo, sus acciones (marcar, editar) y su formato, con las dos
promesas de todo formato (leer y escribir sin cambios da los mismos bytes; un cambio toca solo sus líneas). Los
comprobadores, uno por clase, en el núcleo los que leen archivos y en sus proveedores los de afuera. No hace falta una
base aparte: las pruebas ya existen (las minutas, los planes, las tareas); la rutina solo dice dónde mirarlas.

## Lo que falta

1. **Las pruebas de afuera**: `cita` y `minuta`, con el calendario (y con él, `cada: calendario "…"`), y `comando`. Hoy se leen, y la
   vista dice que no se comprueban. Falta decidir si basta con que la cita haya pasado, o hace falta la nota.
2. **Correr lo que la prepara** desde la fila: hoy la fila dice qué la prepara y no lo corre.
3. **Crear una** se hace escribiendo su archivo: no hay una acción `crear`.
4. **El catálogo de cada instancia**: qué rutinas van en cada repositorio, y cuáles de las que no tienen prueba se definen, se marcan a
   mano o se dejan.
