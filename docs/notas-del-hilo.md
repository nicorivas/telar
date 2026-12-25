# Las notas del hilo

Junto a la terminal de cada hilo, en la barra de la derecha de la página, hay una hoja de notas: lo que conviene recordar
de esa conversación. Una decisión, un dato, un pendiente, una idea. La persona las escribe mientras conversa, y un hilo o
un agente también puede dejarle una. Cualquiera de ellas se le puede mandar después al agente del hilo como prompt.

Hasta la 0.18 esa hoja guardaba los próximos prompts: lo que la persona escribía mientras el agente trabajaba, para
mandárselo cuando le tocara. En la práctica se usaba para más que eso: lo que había que acordarse, lo que no se quería
perder de vista. Las notas son eso mismo con nombre propio, y mandar una como prompt pasó a ser una acción sobre
cualquier nota, en vez de su razón de ser.

## El modelo

Una nota tiene:

| campo | qué es |
| --- | --- |
| `id` | `n` y seis letras (`n1a2b3c`); las que vienen de los borradores conservan el suyo |
| `texto` | lo que dice, entero, con sus líneas (hasta 100 000 caracteres) |
| `autor` | `persona`, `hilo:<nombre>` o `agente:<clave>` |
| `creado`, `editado` | la hora local, ISO; editarla no cambia quién la escribió |
| `nueva` | la dejó (o la editó) un hilo o un agente, y la persona todavía no la ve |
| `al_terminar` | `escribir` o `enviar`: sale como prompt cuando el agente termine su turno |
| `mandada`, `como` | cuándo se mandó como prompt la última vez, y si quedó escrita (`escrito`) o se envió (`enviado`) |

Viven en el estado de la máquina donde vive el hilo (`notas-hilos.json`, telar.estado), no en el navegador: sobreviven a
una recarga, se ven igual desde el teléfono, y otra máquina las pide por el bus. Viajan con el hilo en la mudanza. Un hilo
tiene hasta 50 a la vista; mandada, una nota no se borra: queda entre las mandadas, y se guardan las 30 más nuevas.

El contrato (la CLI, la API, el bus y la compatibilidad con lo de antes) está en `docs/contratos.md`, «telar notas».

## Por qué así

**Quién la escribió, y no de qué tipo es.** Lo único que se distingue es el autor. Una nota no tiene categoría
(decisión, pendiente, idea): ponerle una obligaría a decidirla al escribir, que es justo cuando no se quiere pensar en
eso, y la página tendría que dibujar cada tipo distinto. El texto ya lo dice. El autor sí importa: lo que dejó un agente
se lee con otro cuidado que lo que uno mismo anotó, y la persona tiene que saber qué llegó sin que lo pidiera.

**Lo de un agente se distingue por el ícono y el color, nunca por el tamaño.** La persona, tenue; un hilo, en azul; un
agente, en violeta: los colores de la casa para lo propio, lo de otro hilo y lo de los agentes. Ninguna nota es más
grande ni más gruesa que otra: la hoja se lee como una lista pareja.

**Nueva hasta que se ve.** Lo que deja un hilo o un agente llega marcado: la pestaña, la fila del hilo y su botón en la
barra lo dicen en violeta. Deja de ser nueva cuando la hoja estuvo a la vista un momento (no al pasar por ella), y en la
página sigue resaltada mientras no se deje el hilo, para encontrarla.

**Una nota no es un mensaje.** Para hablarle a la persona, el agente tiene su respuesta; para hablarle a otro hilo,
`telar mensaje`. La nota es memoria: algo que la persona querrá tener a mano después. Por eso el contexto de los agentes
y la skill `/hilos` les dicen que pueden dejarla, sin empujarlos a hacerlo. Y por eso las de la persona no las editan ni
las borran sin que se lo pida.

**Mandar como prompt, sin mezclarse con el turno.** Mandarla deja la nota escrita en la entrada del agente (sin ⏎, para
revisarla) o se la envía. Si el agente está trabajando, o le pregunta algo a la persona, lo que se escribiera caería en
medio: entonces queda en espera y la suelta telar cuando el turno termina, aunque la página esté cerrada. Es lo que hacían
los borradores, y sigue igual.

**Lo que se dejó de hacer.** La hoja de antes avisaba, al terminar un turno, que había borradores guardados («¿le mandas
el siguiente?»). Con notas que son memoria, ese aviso dejó de tener sentido: tener notas no significa tener algo que
mandar. El punto de la pestaña ahora dice otra cosa: que llegó una nota que no se ha visto.

## Lo de antes

Los borradores guardados (`borradores.json`) pasan a `notas-hilos.json` en la primera lectura, como notas de la persona,
sin perder ninguno; el archivo viejo queda al lado como `borradores.json.migrado`. Es la única migración del estado, y es
de juntar, no de reemplazar: si un telar de antes, en la misma máquina, vuelve a escribir `borradores.json`, lo nuevo se
junta en la lectura siguiente. `telar hilo borradores`, `/hilos/borradores` y el verbo `borradores` del bus siguen
respondiendo con su forma de entonces, para las máquinas que todavía no se actualizan.

## Dónde está cada cosa

- `src/telar/notas_hilo.py`: el dominio (revisar, crear, mandar, soltar al terminar el turno).
- `src/telar/estado.py`: dónde se guardan, la migración y las cuentas que lleva la lista de hilos.
- `src/telar/servicios/notas_hilo.py`: el servicio, aquí o en otra máquina por el bus (`hilo-notas`);
  `servicios/borradores.py`, la cáscara de lo de antes.
- `src/telar/ordenes/nota.py`: `telar nota` y `telar notas`.
- `pagina/src/web/notas-hilo.ts`: la hoja; `web/lado.ts`, su pestaña.
- Las pruebas: `pruebas/test_notas_hilo.py` y `npm run prueba:notas-hilo` (`docs/desarrollar.md`).
