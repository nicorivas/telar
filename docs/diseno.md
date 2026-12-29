# El sistema de diseño

telar se construye de abajo arriba. Cada nivel se hace con los de abajo y no sabe nada de los de arriba. Lo que rige está
en el catálogo, `/componentes`: una página por cosa, con su lámina, de qué está hecha y dónde se usa. Este documento dice
cómo se ordena, cómo se escribe y cómo se dibuja. Lo lee quien agrega una página o hace una lámina, de día o de noche.

## El orden

| nivel | qué es | de qué se hace |
|---|---|---|
| **fundamentos** | la materia: la forma, el color, la letra, la medida, el movimiento, el ícono | de nada |
| **elementos** | lo más chico que tiene función: un círculo, una señal, una acción, un campo, una dirección | de fundamentos |
| **componentes** | elementos que juntos dicen una sola cosa: un ítem, una tarjeta, un buscador | de elementos |
| **conjuntos** | lo que sostiene a los componentes: una sección, una pantalla, una ventana, una hoja | de componentes |
| **vistas** | lo que la persona abre para contestar una pregunta: táctica, tareas, un hilo | de conjuntos |

El **taller** va aparte. Ahí está lo que se prueba, lo que se descartó y lo que falta. No rige, y nada del orden lo usa.

Tres reglas sostienen el orden, y `npm run prueba:sistema` las revisa:

1. **Nada usa algo de un nivel más alto.** Entre iguales se puede, si no hay vuelta: la tarjeta se hace del ítem; el ítem
   no sabe de la tarjeta.
2. **Cada componente del código tiene una página, y una sola.** Un archivo de `pagina/src/componentes/` sin dueño es una
   falla. También una pantalla del dashboard que no está en ninguna vista.
3. **Lo que una página usa, lo dice.** La prueba lee los `import` y los compara con `hecho`. Dónde se usa no se escribe:
   se calcula.

Una regla rota que se conoce es una **deuda**. Se escribe en la ficha, con su razón, y el catálogo la muestra. Cuando se
paga, la prueba pide borrarla.

## Dónde está cada cosa

| qué | dónde |
|---|---|
| los textos: cada nivel y cada página | `pagina/src/componentes/sistema/<nivel>.ts` |
| la forma de un nivel y de una ficha | `pagina/src/componentes/sistema/tipos.ts` |
| las láminas, una por archivo | `pagina/src/componentes/laminas/<clave>.ts` |
| lo que se muestra en cada página | `DIBUJOS`, en `pagina/src/componentes/catalogo.ts` (y los `catalogo-*.ts`) |
| las direcciones de antes | `ANTES`, en el mismo archivo |
| la prueba | `pagina/pruebas/sistema.mjs` |
| lo que se está haciendo y lo que sigue | [propuestas/componentes.md](propuestas/componentes.md) |

Cada texto vive en un lugar. Lo que es una cosa y cómo se usa, en su ficha. Cómo está hecha por dentro, en el comentario
con que abre su archivo. Lo que falta, en la propuesta. Si dos lo dicen, uno sobra.

## Cómo se escribe aquí

Se escribe como escribe quien construye. Primero el principio, después la regla. Cada cosa se justifica por su función.

- **Frases cortas y afirmativas.** Una idea en cada una. Si una frase pide dos comas, son dos frases.
- **Sustantivos y verbos.** «El borde separa», no «un borde que ayuda a separar visualmente».
- **Se dice lo que la cosa es.** «La tarjeta es un ítem que no se corta.» Después, qué se sigue de eso.
- **La razón va junto a la regla.** «Una ranura vacía ocupa su lugar. Por eso los nombres empiezan en la misma columna.»
- **Lo que no puede hacer se dice tan claro como lo que puede.**
- **Nada se vende.** Ni «potente», ni «intuitivo», ni «elegante». Si es bueno, se ve en la lámina.
- **Español claro.** Una palabra de la técnica entra solo si nombra algo que se escribe en el código, y va en `código`.
- **Sin nombres ni citas.** No se invoca a nadie. La regla se sostiene sola.
- **Sin historia.** Ni fechas, ni quién lo pidió, ni cómo era antes. La ficha dice lo que rige hoy; lo demás lo sabe git.
- **Los ejemplos son inventados.** telar es público: ni personas ni lugares de verdad.

Así no: «El buscador es un componente versátil que permite al usuario encontrar rápidamente lo que necesita en
cualquier lista, gracias a su diseño limpio y consistente.»

Así sí: «Se busca siempre igual. Una lupa, lo escrito y, al final, cuánto quedó. El campo no explica nada adentro: la
lupa basta.»

### Cuánto

El largo también es una regla. La prueba lo mide.

| texto | cuánto |
|---|---|
| `que`, la línea del índice | 18 palabras como mucho, sin punto |
| `abre`, el párrafo con que empieza | de 20 a 70 palabras |
| `reglas` | cinco como mucho, de 32 palabras cada una, con punto |
| `pregunta`, solo en una vista | una, la que haría la persona |
| `descarte`, solo en el taller | por qué no quedó (`por`) y qué quedó en su lugar (`quedo`) |
| el nivel | dos párrafos, de qué se hace, qué puede y qué no |
| la `intencion` de una pieza en la lámina | una frase, sin punto |

Si no cabe, la cosa hace demasiado o el texto repite.

### Qué lleva cada página

En este orden, y nada más:

1. **El párrafo con que abre.** Qué es y por qué es así.
2. **Las reglas**, si las tiene. Lo que hay que cumplir al usarla.
3. **De qué está hecha y dónde se usa**, con enlaces, y sus archivos.
4. **La lámina.** Sus partes, nombradas.
5. **Los estados**, en cada tema y en cada densidad. Y lo que le sea propio: dónde está, cómo responde al teclado.

Encima de cada dibujo va una línea, y solo si el dibujo no se entiende sin ella.

## La lámina

La lámina es el dibujo grande de una cosa, con cada parte nombrada. Arriba, las secciones con la pregunta que contestan.
Abajo, las piezas: su nombre, la prop que las pone y para qué están. Es el plano. Quien la mira tiene que poder armarla.

Cada una vive en su archivo, `pagina/src/componentes/laminas/<clave>.ts`. Una página nueva puede nacer con la suya por
hacer, con una línea que dice qué piezas tendrá (`porHacer('…')`). **Hacerla es reescribir ese archivo y no tocar otro**:
así varias se hacen a la vez sin chocar. Las que falten están en `/componentes#por-hacer`.

```ts
// La lámina de la cosa (componentes/cosa.ts).

import { cosa } from '../cosa';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'cosa()',                   // con qué se dibuja
    piezas: ['cosa-'],                   // con qué empiezan sus clases: cada una que se dibuje tiene que tener nombre
    ajenas: ['item-'],                   // las que son de otra página, y se nombran allá
    dibujo: () => cosa({ titulo: 'Revisar el presupuesto', cuenta: 4 }),
    secciones: [{
        clave: 'inicio', selector: '.cosa-inicio', nombre: 'inicio', pregunta: '¿cómo está?',
        intencion: 'Lo que se ve sin leer.',
        partes: [{ selector: '.cosa-cuenta', nombre: 'la cuenta', prop: 'cuenta', intencion: 'cuántas hay, tenue: se mira después del nombre' }],
    }],
};
```

1. **El dibujo es la cosa de verdad**, con todas sus partes puestas a la vez. Se llama a la función del componente con
   datos inventados. No se copia su HTML.
2. **Un fundamento no tiene función que lo dibuje.** Se dibuja a mano con las clases `lm-` de `media/css/catalogo.css`.
3. **Una vista se dibuja como un plano**: `plano(areas, cajas, columnas?)` pone sus conjuntos como rectángulos, y
   `enPlano('clave')` es el selector de cada uno. No se repite lo de adentro: está en su página. El modelo es
   `laminas/tareas.ts`. Un conjunto que sostiene cosas ajenas, como una pantalla, puede ir igual.
4. **Las secciones dicen una pregunta** que la persona haría: «¿qué es?», «¿qué le hago?». Dos a cuatro.
5. **Las guías no tachan texto.** `en` dice de qué punto de la pieza sale la suya, de 0 a 1: se elige uno con el camino
   libre. Donde no lo hay, la guía se corta en lo escrito y sigue después. `apiladas`, si las secciones van una debajo de
   otra; dos que van lado a lado se nombran como una, o sus corchetes se montan. Un dibujo de varios elementos sueltos va
   envuelto en `<div class="lamina-entero">`. `ancho` y `escala`, si el dibujo no cabe o queda chico.
6. **Lo que no se ve en el dibujo** (un globo, una tecla) va como una parte sin `selector`.
7. **La prueba la revisa** (`npm run prueba:sistema`): cada selector está en el dibujo y cada pieza que se dibuja tiene
   nombre. Si el componente gana una pieza, la lámina la pide.
8. **Se mira.** En oscuro y en claro, en un computador y en un teléfono:
   `python3 scripts/medir.py componentes:<clave>/anatomia --captura --sesion <rama>`.

Las que sirven de modelo: `item.ts` y `tarjeta.ts` para un componente, `seccion.ts` para un conjunto, `tareas.ts` para una
vista, `forma.ts` para un fundamento.

## Agregar una página

1. **Elegir el nivel** por lo que la cosa es, no por su tamaño. Si tiene una función y no se puede partir, es un elemento.
   Si dice algo entero, un componente. Si sostiene a otros, un conjunto. Si contesta una pregunta, una vista. Si no se sabe
   todavía, va al taller.
2. **Escribir su ficha** en `sistema/<nivel>.ts`, en el lugar donde se leería, después de lo que usa. `padre` la cuelga de
   otra de su nivel.
3. **Agregar su lámina**: el archivo en `laminas/` y su línea en `laminas/index.ts`, hecha o por hacer.
4. **Mostrarla**: su entrada en `DIBUJOS` (`catalogo.ts`), con sus estados. Los datos inventados van en `muestras*.ts`.
5. **Si cambió de nombre**, la dirección vieja va en `ANTES`. Un enlace guardado tiene que seguir llevando a su página.
6. **Correr** `npm run prueba:sistema`, `npm run prueba:componentes` y `npm run navegador`.

Lo que se prueba en el taller termina de una de dos maneras. Si se aprueba, la ficha sube a su nivel. Si no, se queda con
su `descarte`: por qué no, y qué quedó. Un prototipo que nadie elige se retira.

## Conexiones

- [Principios](principios.md) — «La forma» (una forma, un significado) es la regla de la que sale este orden.
- [La librería de componentes](propuestas/componentes.md) — el taller: en qué va, qué sigue y cómo se trabaja de noche.
- [Desarrollar telar](desarrollar.md#el-catálogo-los-temas-y-las-densidades-componentes) — cómo se abre el catálogo, cómo
  se hace un tema o una densidad y cómo se sacan las capturas.
- [Las animaciones](animaciones.md) — el motor del movimiento, que es un fundamento.
- [El arte de los mundos](arte.md) — cómo se hace un dibujo de la ventana de mundos.
