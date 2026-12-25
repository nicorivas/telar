# La librería de componentes: el taller

Aquí está lo que se hace y lo que sigue. Lo que rige está en otra parte: cada cosa, con su lámina, en el catálogo
(`/componentes`); cómo se ordena, cómo se escribe y cómo se dibuja, en [el sistema de diseño](../diseno.md). Cuando algo
de aquí se decide y se hace, pasa allá y sale de este documento.

## En qué va

- **Hecho**: el orden (fundamentos, elementos, componentes, conjuntos, vistas, y el taller aparte), con una página para
  cada cosa y una prueba que lo cuida (`npm run prueba:sistema`). Las 64 láminas, una por cada página del orden
  (16-dic).
- **Lo que falta, siempre al día**: `/componentes#por-hacer` (láminas, dibujos y deudas). Sale de los datos: no se copia
  aquí.

## El orden de trabajo

1. ~~**Las láminas que faltan**~~: hechas el 16-dic. Una página nueva trae la suya ([diseno.md](../diseno.md#la-lámina)).
2. **El campo**: hacerlo componente («El campo», abajo).
3. **La acción**: una sola función, y después las palabras sueltas de las hojas, una por noche («La acción», abajo).
4. **Las deudas**: sacar de la ventana «contestar» lo que es de la decisión y de la tarea, y del calendario lo que es de la
   jornada. Cada una, con su razón, en la ficha de quien la tiene.
5. **Los dibujos que faltan**: las páginas que todavía no muestran sus estados.
6. **Los lienzos de los módulos**: cómo les llega el resto de la librería. Hoy reciben las pestañas, el buscador y los
   filtros (`src/lienzo/`, [contratos.md](../contratos.md)).

Cada paso deja la aplicación igual, salvo lo que cambia a propósito, medido antes y después.

## Decidido y por hacer

### El campo

Decidido el 16-dic-2026: un solo componente con la línea abajo, de una o de varias líneas. Cuando es de varias, se nota
hasta dónde se puede escribir. La caja se va: contradice la regla de los marcos. La barra a la izquierda se queda, porque
dice «cuelga de». Las tres formas de hoy y dónde está cada una, en `/componentes#campo/donde`.

### La acción

Decidido el 16-dic-2026: `accion()` de `item.ts` y `accionDePantalla()` pasan a ser una sola; las palabras sueltas llevan
`peligro` donde destruyen, con la confirmación de `DESTRUYE`. Por partes:

1. Unir las dos funciones.
2. Una hoja por noche, con sus pruebas. Primero las que tienen palabras que destruyen: personas, periódicos, modos.

La navegación (`per-mover`, `tarea-siguiente`…) sale de acción y va con las pestañas y el orden. Los separadores « · »
pasan a ser la fila de acciones del componente. `.atajo` queda aparte («Por decidir»).

Rutas relativas a `pagina/`; las cuentas son de ese día (`grep data-accion` en `src/`, sin el catálogo).

Una **acción** es lo que un clic hace; el dashboard la atiende por `data-accion` + `data-valor`. Hoy se dibuja de cuatro maneras:

| Forma | Dónde | Cuántas |
|---|---|---|
| `item.accion()` (`.item-accion`: ícono cuadrado o palabra, tono, peligro) | filas, tarjetas, la fija de una cabecera (`componentes/item.ts:121`) | el componente; lo usan ítem, tarjeta, franja y táctica |
| `accionDePantalla()` (`.pantalla-accion`, cuadrada o palabra) | la barra de una pantalla (`componentes/pantalla.ts:106`) | el componente de la barra: las mismas dos formas, otro CSS |
| `boton()` (la tecla en el pie, con borde, ⏎) | pies de ventana y fallas | el elemento «botón»; es la acción **grave** |
| `<a data-accion>` escrito a mano | las hojas de ⚙ y el dashboard: `config/periodicos.ts` (19), `config/mundos.ts` (12), `config/modos.ts` (11), `config/modulos.ts` (9), `bloques.ts` y `agentes.ts` (8 c/u), `config/glifos.ts` (7), `plan.ts`, `config/personas.ts` (6 c/u) y otras | ≈ 140 enlaces (137 `<a>`, 9 `<span>`, 12 `<div>`, 2 `<button>`) |

La cuarta es la que falta juntar. Sus variantes:

- **Palabra suelta en una fila**, separadas por « · » (`guardar en este modo · descartar`, `encargar · ir a su hilo · rotar`,
  `soltar`, `cancelar`): `config/glifos.ts:94,140-143`, `config/modos.ts:316`, `agentes.ts:185-187`, `config/personas.ts:64-75`.
  Es la mayoría. Cada una dice en `title` qué hace; ninguna dice cuál destruye (`borrar`, `quitar`, `rechazar`, `cancelar`
  se ven igual que `cambiar`), mientras `item.accion` sí tiene `peligro` y `boton()` tiene `DESTRUYE`.
- **Ícono suelto** (`I.releer` en la cabecera de ⚙ agentes, personas y servidor, `config/personas.ts:92`,
  `config/servidor.ts:110`, `agentes.ts:158`): lo mismo que `item.accion` cuadrada, escrito a mano, cuatro veces idéntico (también `config/agentes.ts:59`).
- **Ícono + palabra** (`traer de vuelta`, `el anterior`, `leer.ts:300`).
- **`.atajo`** (`dia.ts:320`, `tareas.ts:827`, `config/periodicos.ts:291`): palabra con su ícono y su tecla; 12 usos, con su CSS en `dia.css`.
- **Navegación entre cosas** (`per-mover`, `tarea-siguiente`, `tarea-anterior`): flechas y «hoy»/«esta semana» con clases propias
  (`.cr-ir`, `.cr-palabra`); eso es más bien de `pestanas()`/«orden» que de acción.
- **Un bloque entero como acción** (`div`/`span` con `data-accion`: `.franja`, `.tac-ficha`, `proy-menu`): no es una acción
  dibujada, es una fila clicable; ya la cubren sus componentes.

## Por decidir

- **Los íconos con dos nombres.** Cuatro dibujos dicen cosas distintas con la misma forma: `agente` y `terminal`,
  `vincular` y `direccion`, `desarchivar` y `bandeja`, `documento` y `libro`. Están en `/componentes#icono/repetidos`, y la
  prueba falla con uno sin declarar. Además, nueve no se usan (`prioridad`, `viaja`, `persona_dot`, `asc`, `desc`, `medio`,
  `marca`, `sinFoco`, `bandeja`), y `web/ventanas.ts` y `componentes/animaciones/fiesta.ts` repiten a mano códigos que ya
  tienen nombre.
- **`.atajo`**: si es el botón con su tecla o una acción con su tecla.
- **La barra de mensaje en otras vistas**: dónde conviene, con el porqué de cada una, en `/componentes#mensaje/donde`.
- **Una sección propia como submenú de HILOS.** Un grupo de hilos de `[secciones]`, o una vista con `aparece = "hilos"`,
  también es un grupo de hilos. Hoy es una sección grande, y nadie la usa.

## Lo que se vio y no se ha hecho

- Las vistas de un módulo viven dentro de su lienzo, no en la barra de la pantalla, donde van las de los demás.
- El resumen de un objeto (`web/objeto.ts`) sigue con «‹ volver» y un recuadro.
- La instrucción (`web/instruccion.ts`) no usa `abrirVentana`. No se migra: la va reemplazando la barra de mensaje. Cuando
  se vaya, se borran `.web-caja`, `.web-op` y `.web-lista` de `web.css`.
- Los botones con palabra que no son de una ventana (la ficha de una tarea, periódicos, equipo) siguen con su forma.

## Lo que se eligió

Lo que se mostró en varias maneras y eligió la persona. Las que tienen su dibujo están en el taller del catálogo, con su
razón; aquí, las que ya no lo tienen.

| cuándo | qué | quedó | no quedó |
|---|---|---|---|
| 13-nov-2026 | la cabecera de un submenú | una fila más de la lista, como una carpeta | una cabecera como las grandes, un paso adentro; un pliegue a la derecha |
| 13-nov-2026 | los filtros de «tareas» | una mezcla: a la vista lo que se cambia seguido, plegado lo demás | todo a la vista (dos renglones); todo plegado |
| 13-nov-2026 | las casillas | una banda | un riel de íconos a la derecha; una columna con ícono y nombre |
| 17-nov-2026 | el día en una línea | una barra fina | una franja con las horas adentro; una en letras de terminal |
| 27-nov-2026 | hasta dónde mira esa línea | de ahora en adelante, con el tiempo en relativo | el día entero, con la hora de ahora marcada |
| 8-dic-2026 | un sí o no | ✓ o punto | un riel; la casilla del navegador |

Decidido sin dibujos: «chip» no es una pieza (8-dic-2026); si aparece un segundo uso, vuelve.

## La noche

La corre el periódico **componentes-noche** del servidor (01:00), en el hilo «◑ componentes», en esta carpeta. Nadie
está mirando: no se pregunta nada, se deja escrito. Antes de empezar se leen `docs/principios.md` y
`docs/diseno.md`: el segundo dice cómo se escribe una ficha y cómo se hace una lámina.

1. **Dónde**: un worktree en `~/worktrees/telar-componentes`, rama `noche/componentes` (si no existe:
   `git worktree add ~/worktrees/telar-componentes -b noche/componentes main`). Al empezar, `git merge main` para
   traer lo del día; si hay conflicto, se para ahí y se reporta. Excepción: un choque solo en un compilado
   (`src/telar/web/*`, `merge=telar-compilado`) no cuenta: se toma el de main y se recompila con `npm run navegador`.
   `npm ci` en `pagina/` si cambió el package-lock.
2. **Qué**: lo siguiente del «Orden de trabajo», según `NOCHE.md`; uno o dos pasos bien hechos, no cinco a medias. Una
   noche de láminas son dos o tres, miradas. Lo que se agrega nace en su nivel, con su ficha y su lámina, en la misma
   noche. Se pueden usar subagentes para la revisión (hay tokens), pero lo que se escribe en el código se lee entero antes
   de commitearlo.
3. **Verificar**: `npm run tipos`, `npm run lint:css`, `npm run prueba:sistema`, `npm run prueba:componentes` (y las demás
   `prueba:*`), `npm run navegador`, y las de Python desde la raíz del repo. Y **mirarlo**, con datos de juguete:
   `python3 scripts/medir.py <pantallas> --captura` desde el worktree ([desarrollar.md](../desarrollar.md), «Comprobar en
   el navegador»), `componentes:<página>` para el catálogo, antes y después, en `~/worktrees/capturas/<fecha>/`. Lo que
   necesita datos se arma de juguete en la carpeta temporal que medir nombra (con `--sesion`). `--datos-reales` **solo si
   la persona lo pide**: sus hilos y sus datos no van en las capturas. En el dashboard **nunca se escribe** (cada letra es un
   atajo): solo clics y JavaScript. Al terminar: `python3 scripts/medir.py --cerrar <sesión>`.
4. **Commits** en la rama, por paso, con mensajes que digan qué cambió. **No** se mergea a main, **no** se despliega,
   **no** se hace push a ningún lado, **no** se reinicia ningún servicio: eso es de día, con la persona.
5. **Al final**: una entrada en `NOCHE.md`, en la raíz del worktree (fuera de git: `.git/info/exclude`; es la
   memoria de una noche a la otra: qué se hizo, qué quedó a medias, qué sigue), y `telar mensaje Telar "…"` con lo
   hecho, lo que se ve distinto, dónde están las capturas, lo que falta decidir y el comando para mirarlo. Lo que
   quedó hecho sale de este documento, en la rama; lo que se encontró y falta, entra. Si el plan está completo,
   `telar periodicos pausar componentes-noche` y decirlo.

## Conexiones

- [El sistema de diseño](../diseno.md) — el orden, la voz y la lámina: se lee antes de tocar nada de aquí.
- [Principios](../principios.md) — el porqué de «una forma, un significado» y de la atención que la página cuida.
- [Desarrollar telar](../desarrollar.md#el-catálogo-los-temas-y-las-densidades-componentes) — cómo se usan el catálogo, los
  temas y las densidades.
- [Campos editables](campos-editables.md) — el valor que se cambia donde se ve.
- [Modos](modos.md) — el tema y la densidad se eligen en un modo.
