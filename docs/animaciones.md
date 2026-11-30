# Las animaciones

Un motor para que telar se mueva con belleza y sin gastar: dibujos de letras animados, en la grilla de la página y con
los colores del tema, para los estados que hoy se dicen con una palabra gris (un hilo dormido, una lista vacía,
«cargando…»). Por ahora viven solo en el catálogo, `/componentes#animaciones`, para mirarlas e iterarlas; llevarlas a
las vistas es lo que sigue (al final, «Hacia las vistas»).

## Qué es una animación

Una **función pura**: del tiempo, del tamaño (columnas × filas, en letras) y de sus parámetros, a una grilla de celdas.
Cada celda lleva una letra, una **tinta** (un token del tema: `acento`, `tenue`, `exito`…, nunca un hex) y una **luz**
de cuatro (la entera, 70 %, 45 % y 25 % de esa tinta). Por ser pura:

- la misma semilla da el mismo dibujo, y el mismo instante, el mismo cuadro: se puede probar y fotografiar (`data-t`);
- con «reducir movimiento» se muestra un cuadro quieto elegido por bello (`quieto`), no un hueco;
- se dibuja solo cuando cambia el cuadro, al ritmo de cada una (`fps`: 6 a 20, lo justo para letras).

Va en dos escalas: **una fila** (una línea de alto, la de su fila de lista, y el ancho que le quede) y **un panel**
(lo que mida su caja; se vuelve a dibujar cuando la caja cambia). La misma función dibuja las dos (`h.escala`), o
declara solo las que tienen sentido (`escalas`).

Dónde vive cada cosa:

| archivo | qué |
|---|---|
| `pagina/src/componentes/animacion.ts` | el motor puro: la grilla, los parámetros, el ruido, el registro, `cuadro` |
| `pagina/src/componentes/animaciones/` | la colección de fábrica, una por archivo; `comun.ts`, los trazos de hilo; `iconos.ts`, los juegos de íconos |
| `pagina/src/web/animaciones.ts` | lo vivo: `animacion(el, …)` y `data-animacion`, la medida de su caja |
| `pagina/src/web/vivo.ts`, `latido.ts` | lo que comparte con el arte de los mundos: el reloj, lo que se ve, un solo `requestAnimationFrame` |
| `pagina/media/css/animaciones.css` | las tintas y las luces; tokens `--animacion-…` en `tokens.css` |
| `pagina/src/componentes/catalogo-animaciones.ts` | su página en el catálogo |
| `pagina/pruebas/animaciones.mjs` | `npm run prueba:animaciones` |

## Usarla

En el código:

```ts
import { animacion } from '../web/animaciones';

const a = animacion(el, 'dormido', { semilla: 7 });   // dibuja y anima
a.poner({ velocidad: 2 });                              // otros parámetros, sin cortar su movimiento
a.otraVez();                                            // una de una sola vez, desde el principio
a.parar();                                              // ni un cuadro más (lo dibujado queda)
```

En el HTML, que es lo que usarían las vistas: un elemento con `data-animacion` y un `data-*` por parámetro, y quien
pinta la vista las anima una vez al montarla.

```html
<div data-animacion="dormido" data-semilla="7" data-tinta="acento"></div>
```

```ts
const vivas = animarTodas(contenedor);   // todas las [data-animacion] de adentro
vivas.releer();                          // después de repintar lo de adentro
vivas.parar();                           // al desmontar
```

Además de sus parámetros, el elemento puede decir:

- `data-t="1.5"`: quieta en ese instante (sin pedir cuadros), para fotografiarla;
- `data-bucle`: una de una sola vez se repite (el catálogo);
- `data-escala="fila"` o `"panel"`: la escala, sin medir;
- `data-cols` y `data-filas`: su tamaño en letras (sin ellos, el de su caja: se mide con su letra y se vuelve a medir
  cuando la caja cambia).

La caja no lleva fondo ni borde (`.animacion`, en `animaciones.css`): se ve lo que hay detrás (el hover de una fila, una
ventana). Es decorativa (`aria-hidden`), salvo que el elemento traiga su `aria-label`: si reemplaza una palabra (como
«cargando»), que la diga ahí.

## La colección

Diez, todas sobre el telar: hilos que se tejen, se bordan, se tensan, se unen, se atan y se cortan. Las que dicen
`letras` se dibujan en ASCII, con las de la caja y los bloques, con íconos o con una mezcla; las que dicen «atrás» traen
una capa de atrás (abajo, «Dos capas»), con sus parámetros: `capas`, `mezcla`, `fondotinta`, `fondovelocidad`,
`fondoletras` y `fondoluz`.

| animación | para | sus parámetros (además de semilla y velocidad) | fps |
|---|---|---|---|
| `dormido` | un hilo dormido: su fila, su vista en vez de «dormido». Un hilo de puntos que respira (la inspiración más corta); en un panel, una sábana de esos hilos con relieve | `respiracion` (s), `onda`, `letras` (mezcla: puntos, y lunas que se llenan en las crestas), `tinta`; atrás, la noche (estrellas que titilan; adelante queda solo lo que el aire ilumina) | 6 (atrás, 2) |
| `tejiendo` | un hilo trabajando. La lanzadera cruza frenando en los bordes y deja la pasada nueva; el batán la aprieta. En un panel, el telar entero y la tela que crece | `pasada` (s), `motivo` (rombos, kilim, sarga, bandas), `paleta`, `letras` (mezcla: la lanzadera es una flecha entera) | 12 |
| `bordado` | un trabajo largo que avanza. Una enredadera que se borda punto a punto, con sus hojas y sus flores; entera, queda, se desvanece y empieza otra | `ritmo`, `paleta`, `letras` (mezcla: el tallo en equis, las hojas y las flores íconos enteros); atrás, la tela de bordar, y adelante corrida media celda | 10 (atrás, 2) |
| `esperando` | un hilo que te espera. Un pulso doble corre hasta un nudo que se enciende; en un panel, hilos desde los bordes cuyos pulsos llegan juntos al nudo | `pulso` (s), `hilos`, `tinta` | 15 |
| `cargando` | en vez de «cargando…». Una cuerda de tres cabos que gira; en un panel, una trenza | `hebras`, `paso`, `paleta`, `brillo` | 12 |
| `vacio` | una lista sin nada. Un rayo de luz y, flotando en él, las pelusas de los hilos | `densidad`, `rayo`, `tinta`, `letras` (mezcla: puntos, y las raras una semilla, un copo o una chispa); atrás, la luz del rayo como un grabado de puntos sueltos | 8 (atrás, 3) |
| `constelacion` | lo que espera sin apuro. Un cielo que titila y unas estrellas que un hilo punteado va uniendo; una luz corre por la figura y se apaga | `tinta`, `luz`, `letras` (mezcla: estrellas enteras); atrás, el cielo | 12 (atrás, 3) |
| `cortado` | un error, una máquina desconectada. El hilo tiembla, se corta, y sus cabos quedan deshilachados | `corte`, `hebras`, `fibras`, `tinta` | 15 |
| `hecho` | algo que terminó bien. Los hilos se juntan, se atan y una luz corre del nudo a las puntas; una vez, y queda quieta | `hilos`, `tinta` | 20 |
| `trama` | el fondo de un panel grande. Un ikat de cara de trama que respira: rombos de bordes corridos que se deforman despacio | `ligamento`, `motivo`, `deriva`, `paleta`, `brillo`, `letras` (mezcla: los rombos son cuentas, alternadas como en un tejido de mostacilla); atrás, la tela lisa, que solo brilla | 6 (atrás, 3) |

Cada una se ve, con sus controles, en `/componentes#animaciones`; `#animaciones/ver/<clave>` la muestra a pantalla
completa (`/tam=18` agranda la letra; `/t=1.5` la deja en ese instante; `/capas=dos/letras=iconos`, cualquier parámetro),
y `#animaciones/ver/diez`, diez filas a la vez. En la ficha de cada una que tiene con qué, «comparar» muestra una capa
junto a dos y letras junto a íconos, con los mismos controles; la pestaña «las capas», las tres mezclas lado a lado.

## Íconos como letras

Una celda puede llevar un ícono de la letra de íconos de la página (`media/css/iconos.css`: Codicons y Material Design,
de Nerd Fonts). Hay dos tamaños, porque un ícono mide dos letras de la página:

- **chico**, con `g.poner`: a la mitad de su tamaño, del ancho de una letra. En una fila va en un tramo `<i class="… ic">`
  (`font-size: 50%`, y sube `--animacion-icono-alto` para quedar al medio); ahí un blanco son dos espacios, para que
  mida una letra. En un canvas, centrado en su celda por lo que de verdad se pinta de él (`measureText`).
- **entero**, con `g.ponerAncho`: ocupa su celda y la de la derecha, que queda con `SIGUE` (no se dibuja). Si después se
  escribe algo en esa segunda celda, el ícono vuelve a ser chico; en la última columna, también.

En un canvas la letra de íconos se pide antes de dibujar (`document.fonts.load`); hasta que llega se pinta sin ella, y al
llegar se repintan los paneles. Los juegos están en `animaciones/iconos.ts`, casi todos como rampas (de lo más tenue a lo
más lleno): `PUNTOS`, `ANILLOS`, `LLENADO` (un círculo que se llena de octavo en octavo), `LUNAS` (las fases),
`ESTRELLAS`, `HOJAS` (de la semilla a la hoja de arce), `FLORES`, `TEXTURAS` (puntos en grupo que se espesan), `COPOS`,
`ROMBOS`, `DERECHA` e `IZQUIERDA` (flechas), y `HILO` (el nudo, el eslabón, la aguja, la tijera, la equis de una
puntada). Para usar uno nuevo: su código en `iconos.ts` y `scripts/iconos.py`, que rehace la letra con los que se usan.

El parámetro `letras` (`parametroLetras(de)`): `ascii`, `bloques` (las de la caja y los bloques: las de siempre),
`iconos` o `mezcla`. Cada animación decide qué es cada juego para ella; casi siempre lo mejor es la mezcla: las letras
para lo que se toca (un hilo, una tela) y los íconos para lo que es marca o brilla (una cuenta, una luna, la lanzadera).

## Dos capas

Una animación puede traer `fondo`, su capa de atrás: un campo tenue y lento (la noche, la tela lisa, la luz), con su
propio `dibujar`, sus cuadros por segundo (menos que los de adelante) y sus juegos de letras (`juegos`). Se le agregan
solos los parámetros `capas` (una o dos), `mezcla`, `fondotinta`, `fondovelocidad` (contra la de adelante),
`fondoletras` y `fondoluz`. La de adelante sabe si va la de atrás (`h.capas === 2`) y le deja lugar: `dormido` solo
dibuja lo que el aire ilumina, `trama` solo el dibujo.

```ts
registrarAnimacion('noche', {
    que: '…', para: '…', fps: 10,
    dibujar(g, t, p, h) { /* la figura; si h.capas === 2, solo ella */ },
    fondo: { que: 'el cielo', fps: 2, mezcla: 'encima', juegos: ['puntos', 'estrellas'], dibujar(g, t, p, h) { /* … */ } },
});
```

Tres maneras de juntarlas (`mezcla`), probadas mirando:

- **`encima`**: las dos letras en la misma celda, la de atrás más tenue. Va en dos planos (dos canvas, o dos pilas de
  filas). Es la que mejor se ve cuando adelante hay íconos chicos sobre hilos (las cuentas de `trama`, la luz de
  `vacio`); con dos letras de la caja una encima de la otra se ve un borrón.
- **`mascara`**: la de atrás solo donde la de adelante no tiene nada. Una sola grilla (`componer`), un solo plano: lo
  más barato, y lo mejor cuando la de adelante tapa (la sábana de `dormido` con huecos donde se ve la noche).
- **`corrida`**: la de adelante media celda a la derecha (y media fila abajo, en un panel). Es la del bordado: las
  puntadas caen entre los agujeros de la tela, como en la de verdad. En las demás no agrega nada.

Lo que gasta: en dos planos, el de atrás se dibuja y se pinta solo cuando cambia su cuadro, a su ritmo (2 o 3 por
segundo contra 6 a 12 de adelante); con `mascara`, se dibuja a su ritmo y se junta en cada cuadro.

## Lo que gasta

Un solo `requestAnimationFrame` para toda la página (`web/latido.ts`), el mismo del arte de los mundos, y solo mientras
alguien lo necesite: con la pestaña escondida, con nada a la vista (un `IntersectionObserver` por grupo) o con todo
quieto (una de una vez que terminó, una con `data-t`), ninguno. El DOM se toca solo cuando cambia el cuadro, y solo en
las filas cuyo HTML cambió; cada fila es un puñado de tramos `<i>` (las letras de la misma tinta y luz van juntas, y los
blancos no cortan un tramo).

Lo que tarda un cuadro, en Node en un MacBook Air M2 (`MEDIR=1 npm run prueba:animaciones`):

| animación | un panel de 160 × 48 | una fila de 60 |
|---|---|---|
| dormido | 1,2 ms | 9 µs |
| tejiendo | 1,2 ms | 5 µs |
| esperando | 0,1 ms | 14 µs |
| cargando | 0,6 ms | 18 µs |
| vacio | 0,6 ms | 3 µs |
| cortado | 0,7 ms | 19 µs |
| hecho | 1,1 ms | 9 µs |
| trama | 2,2 ms | 15 µs |

Y en el navegador, el proceso entero (dibujar, estilos, pintar), medido con el tiempo de CPU de Chrome en 20 s:

Medido el 30-nov-2026 en el MacBook Air M2, en Chrome con GPU (Metal), sumando el tiempo de CPU de todos sus procesos
(`SystemInfo.getProcessInfo`) durante 12 a 15 s, a 1440 × 900; dos corridas, con la máquina más y menos cargada:

| lo que se ve | % de un núcleo |
|---|---|
| diez filas animadas a la vez (`#animaciones/ver/diez`) | 7 a 11 |
| «la colección» a la vista: dos filas y dos paneles de 105 × 14 | 12 |
| un panel a pantalla completa (183 × 55) y dos filas: `vacio` | 8 |
| ídem, `esperando` | 7 a 10 |
| ídem, `dormido` | 8 a 12 |
| ídem, `tejiendo`, `cortado` | 10 a 11 |
| ídem, `hecho` (en bucle), `cargando` | 13 a 14 |
| ídem, `trama` | 13 a 17 |
| la misma página sin nada que se mueva | 0 |

Con los íconos y las dos capas (la segunda colección), medido igual el mismo día, con la máquina a 4 a 6 de carga:

| lo que se ve | % de un núcleo |
|---|---|
| diez filas animadas a la vez, de fábrica (íconos y dos capas donde las hay) | 8,2 |
| ídem, con una capa y las letras de siempre | 8,1 |
| ídem, solo dos capas / solo íconos / dos capas en máscara | 8,3 / 8,8 / 9,9 |
| un panel a pantalla completa: `dormido` con una capa y bloques → de fábrica (dos capas, máscara) → encima | 10,9 → 7,7 → 8,7 |
| ídem, `trama` con una capa y bloques → de fábrica (dos capas, encima, cuentas) → una capa con cuentas | 15,7 → 12,4 → 13,5 |
| ídem, `vacio` con una capa y bloques → de fábrica (dos capas: la luz atrás) | 5,2 → 7,6 |
| ídem, `tejiendo` / `bordado` / `constelacion` | 12,6 / 9,2 / 9,7 |

Dos capas no gastan el doble: la de atrás se pinta a 2 o 3 cuadros por segundo, y la de adelante, que deja lugar, tiene
menos que pintar (en `dormido` y `trama` gastan menos que una sola). La que sube es `vacio`, porque la luz del rayo pasa
de casi nada a un grabado de puntos. Entre corridas iguales hay ±1,5 puntos de ruido.

Es un núcleo de ocho: lo más pesado, una animación a pantalla completa, es cerca del 2 % de la máquina. Antes de pasar
los paneles al canvas (en el DOM, un tramo `<i>` por color) el mismo panel de `trama` gastaba 71 %, y antes del latido de
30 pasos diez filas gastaban 8,7 %. Lo que más gasta ya no es calcular (1 a 2 ms por cuadro) sino que el navegador pinte:
lo próximo, si hiciera falta, es que el latido duerma entre cuadros (un temporizador en vez de despertar con cada cuadro
de la pantalla) y bajar los fps de un panel grande.

## Una nueva, en 20 líneas

Un archivo en `pagina/src/componentes/animaciones/` y una línea en su `index.ts`:

```ts
// pagina/src/componentes/animaciones/lluvia.ts
import { fract, registrarAnimacion } from '../animacion';

registrarAnimacion('lluvia', {
    nombre: 'lluvia',
    que: 'gotas que caen, cada una a su ritmo',
    para: 'un ejemplo',
    porque: 'para ver cómo se hace una',
    fps: 10,
    quieto: 1.3,                                  // el cuadro de «reducir movimiento»
    parametros: {
        densidad: { tipo: 'numero', de: .3, min: .05, max: 1, paso: .05, que: 'cuántas columnas llueven' },
        tinta: { tipo: 'tinta', de: 'acento' },
    },
    dibujar(g, t, p, h) {                         // g: la grilla, limpia; t: segundos (ya con la velocidad)
        for (let x = 0; x < g.cols; x++) {
            if (h.hash(x) > p.densidad) continue; // h.hash: el azar de esa columna, el mismo siempre
            const v = 4 + h.hash(x, 1) * 8;       // filas por segundo
            const y = fract(t * v / (g.filas + 3) + h.hash(x, 2)) * (g.filas + 3) - 1;
            g.poner(x, y, '│', p.tinta, 1);       // la gota, y su estela más tenue
            g.poner(x, y - 1, '╵', p.tinta, .45);
        }
    },
});
```

El contrato (`componentes/animacion.ts`):

- `dibujar(g, t, p, h)` tiene que ser **pura**: lo mismo da siempre lo mismo. Para algo al azar, las herramientas de
  `h`, todas con la semilla: `h.hash(a, b, c)` (un número entre 0 y 1 para unas coordenadas enteras: el azar de esa
  celda o esa partícula, sin estado), `h.azar(sal)` (una serie), `h.ruido(x, y, z)` (Perlin, entre -1 y 1; z suele ser
  el tiempo) y `h.fbm` (ruido en capas). Una partícula no se mueve con estado: su lugar es una función de `t`.
- `g.poner(x, y, letra, tinta, luz)`: se redondea a la celda y lo de afuera no se dibuja. La luz va de 0 a 1 y se
  guarda en una de cuatro.
- `t` son segundos de su reloj, ya con la velocidad. Una de una sola vez dice `dura`: después queda en su último cuadro
  (y su `quieto`, si no dice otro, es ese).
- `h.escala` es `fila` (una línea: `g.filas` es 1) o `panel`.
- Los parámetros se declaran con su tipo (`numero`, `entero`, `opcion`, `letras`, `tinta`, `si`), su de fábrica, su
  rango y qué son (`que`, el globo del control en el catálogo); su nombre es su `data-*`, en minúsculas.
- Si falla, la grilla queda en blanco: una animación rota no rompe la página.

`npm run prueba:animaciones` revisa cada animación registrada: el tamaño exacto en una fila y en un panel (también
chicos), el mismo cuadro en el mismo instante, que otra semilla dé otro, que se mueva, que la velocidad sea su reloj, el
cuadro quieto, lo de una sola vez y cuánto tarda un cuadro grande.

## Las letras que se ven bien

Lo aprendido mirándolas en la página (Menlo, interlineado 1,17 en un panel):

- **Lo horizontal es lo más fuerte**: `─` y los bloques de un octavo `▔` `▁` se tocan de una celda a la otra, así que un
  hilo horizontal se ve continuo, y con las tres alturas (arriba, al medio, abajo) se mece con tres veces más finura
  que una fila (`enFila`, `curva`, en `animaciones/comun.ts`). Lo mismo lo vertical, con `▏` `│` `▕`.
- **Las diagonales `╱` `╲` solo se tocan a 63°** (una columna por fila): en otros ángulos quedan como un rayado. Un
  trazo radial elige sus ángulos de `angulosLimpios` (lo horizontal, lo apenas inclinado, esa diagonal y lo vertical).
- **Los puntos no necesitan tocarse**: `˙ · .` a tres alturas dibujan una onda en cualquier ángulo.
- Los bloques (`▒ ▓ █`) y las de la caja (`═ ━ ┃ ╴ ╶ ╵ ╷`) se ven en todos los temas; las braille no (su letra es otra y
  se descuadra).
- Una tela de `─ │` sueltos (una sarga celda a celda) parece un laberinto: una tela se lee mejor como pasadas
  horizontales con la urdimbre que asoma donde amarra (así es `trama`).
- **Un ícono chico en cada celda es un muro.** Las lunas de `dormido` y las cuentas de `trama` van en celdas alternadas y
  corridas de una fila a la otra (como un tejido de mostacilla): se lee la trama y entre una y otra asoma lo de atrás.
- **Chicos para texturas, enteros para figuras.** A la mitad, un ícono se lee como densidad (una luna llena o nueva, un
  punto más o menos lleno), no como dibujo: una hoja chica es una mancha. Las hojas y las flores del bordado, las
  estrellas de la constelación y la lanzadera van enteras.
- Un hilo en un ángulo cualquiera entre dos puntos sueltos va punteado (`·` en cada celda del trazo), no con `╱ ╲`.
- Un grabado (la luz de `vacio`) se ve mejor con puntos sueltos al azar, más donde hay más luz, que con una grilla
  pareja de puntos más o menos llenos: la grilla se ve como una pantalla.
- El polvo de tres estrellas (`weather-stars`) a la mitad parece un lápiz: las estrellas chicas son la de cuatro puntas
  de contorno o la chispa.

## El arte de los mundos

El arte de la ventana de mundos (`componentes/arte.ts`, [arte.md](arte.md)) es otro uso de lo mismo: `web/arte-vivo.ts`
anima sus `[data-arte]` con `web/vivo.ts` y el latido de la página, con lo suyo encima (acelerar con el mouse, la ola).
Su API no cambió y su prueba (`npm run prueba:mundos-ventana`) sigue igual.

## Hacia las vistas

Nada de esto está en las vistas todavía. Lo que se propone, para decidir mirando el catálogo (`#animaciones/barra`
muestra la barra de hilos hoy y con animaciones, lado a lado):

1. **La vista de un hilo dormido** (hoy, la línea «cerrado: esto es lo que conversó…» de `web/conversacion.ts`): un
   panel `dormido` encima de esa línea. Es donde más se nota y donde no compite con nada.
2. **Las listas vacías** (el archivo, «te esperan» sin nada): `vacio` en un panel de tres o cuatro filas, con la frase
   de hoy debajo, tenue.
3. **«cargando…»** de las pestañas que leen datos: `cargando` en una fila, con `aria-label="cargando"`.
4. **Las filas de la barra**, con cuidado: una animación por fila es mucho movimiento en la lista que más se mira.
   Propuesta: solo la fila del hilo que se mira, o solo `esperando` (lo que pide a la persona), y siempre con la opción
   de apagarlas en ⚙ (un ajuste del modo, como el tema).
5. **`hecho`** una vez al cerrar una tarea o al terminar un hilo, en su fila, y vuelve a lo de siempre.
6. **`trama`** de fondo en la ventana de mundos o en una portada, muy tenue (`--animacion-luz-…` más bajos para ese
   uso).

Para cada una: `data-animacion` en el HTML de la vista y `animarTodas` al montarla (y `releer` al repintar); el ritmo
ya está acotado y lo que no se ve no gasta.
