# Las animaciones

Un motor para que telar se mueva con belleza y sin gastar: dibujos de letras animados, en la grilla de la página y con
los colores del tema, para los estados que hoy se dicen con una palabra gris (un hilo dormido, una lista vacía,
«cargando…»). Casi todas viven por ahora en el catálogo, `/componentes#movimiento`, para mirarlas e iterarlas;
llevarlas a las vistas es lo que sigue (al final, «Hacia las vistas», dice cuáles ya están).

## Qué es una animación

Una **función pura**: del tiempo, del tamaño (columnas × filas, en letras) y de sus parámetros, a una grilla de celdas.
Cada celda lleva una letra, una **tinta** (un token del tema: `acento`, `tenue`, `exito`…, nunca un hex) y una **luz**
de cuatro (la entera, 70 %, 45 % y 25 % de esa tinta). Por ser pura:

- la misma semilla da el mismo dibujo, y el mismo instante, el mismo cuadro: se puede probar y fotografiar (`data-t`);
- con «reducir movimiento» se muestra un cuadro quieto elegido por bello (`quieto`), no un hueco;
- se dibuja solo cuando cambia el cuadro, al ritmo de cada una (`fps`: 6 a 20, lo justo para letras; hasta 30 una de
  una sola vez corta que tiene un golpe, como `fiesta`: abajo, «Lo que gasta»).

Va en dos escalas: **una fila** (una línea de alto, la de su fila de lista, y el ancho que le quede) y **un panel**
(lo que mida su caja; se vuelve a dibujar cuando la caja cambia). La misma función dibuja las dos (`h.escala`), o
declara solo las que tienen sentido (`escalas`).

Dónde vive cada cosa:

| archivo | qué |
|---|---|
| `pagina/src/componentes/animacion.ts` | el motor puro: la grilla, los parámetros, el ruido, el registro, `cuadro` |
| `pagina/src/componentes/animaciones/` | la colección de fábrica, una por archivo; `comun.ts`, los trazos de hilo; `iconos.ts`, los juegos de íconos |
| `pagina/src/componentes/campo.ts` | los campos y sus aspectos: `registrarCampo`, `fondoDeCampo` |
| `pagina/src/web/puntero.ts` | dónde está el puntero, un solo oído para toda la página y solo si alguna lo pide |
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
- `data-puntero`: responde al puntero (abajo, «El puntero»); sin él, no se entera;
- `data-cols` y `data-filas`: su tamaño en letras (sin ellos, el de su caja: se mide con su letra y se vuelve a medir
  cuando la caja cambia).

La caja no lleva fondo ni borde (`.animacion`, en `animaciones.css`): se ve lo que hay detrás (el hover de una fila, una
ventana). Es decorativa (`aria-hidden`), salvo que el elemento traiga su `aria-label`: si reemplaza una palabra (como
«cargando»), que la diga ahí.

## La colección

Quince, todas sobre el telar: hilos que se tejen, se bordan, se tensan, se unen, se atan y se cortan, y la tela
terminada. Las que dicen «campo» se dibujan con cualquiera de los nueve aspectos (abajo, «Campos y aspectos») y tienen
además `letras`, `contraste` y `doblez`. Las que dicen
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
| `traspaso` | telar opera la terminal de un hilo por su cuenta (un /relevo): la barra del hilo, mientras dura. Un tramo encendido cruza una urdimbre tenue, frena al llegar y otro ya sale detrás; no llega a ningún nudo. Solo en fila | `pasada` (s), `largo`, `tinta` | 12 |
| `vacio` | una lista sin nada. Un rayo de luz y, flotando en él, las pelusas de los hilos | `densidad`, `rayo`, `tinta`, `letras` (mezcla: puntos, y las raras una semilla, un copo o una chispa); atrás, la luz del rayo, que es un campo (tramado, difusion, semitono, grabado, ascii o iconos) | 8 (atrás, 3) |
| `constelacion` | lo que espera sin apuro. Un cielo que titila y unas estrellas que un hilo punteado va uniendo; una luz corre por la figura y se apaga | `tinta`, `luz`, `letras` (mezcla: estrellas enteras); atrás, el cielo | 12 (atrás, 3) |
| `cortado` | un error, una máquina desconectada. El hilo tiembla, se corta, y sus cabos quedan deshilachados | `corte`, `hebras`, `fibras`, `tinta` | 15 |
| `hecho` | algo que terminó bien. Los hilos se juntan, se atan y una luz corre del nudo a las puntas; una vez, y queda quieta | `hilos`, `tinta` | 20 |
| `fiesta` | una tarea marcada hecha en «tareas» (web/fiesta.ts, con su sonido de cierre): el nudo se recoge, un tajo de luz cruza la línea acelerando y golpea al final; la línea destella, el nudo se ata (✓) y saltan chispas que suben, caen con su peso y se apagan. Una vez (1,05 s), en un panel más alto que la fila que se va; en una fila sola, las chispas corren a lo largo | `chispas`, `linea` y `margen` (dónde va la línea en un panel), `paleta`, `tinta`, `letras` (mezcla: el ✓ y las chispas nuevas, estrellas enteras) | 30 |
| `trama` | el fondo de un panel grande. Un ikat de cara de trama que respira: rombos de bordes corridos que se deforman despacio | `ligamento`, `motivo`, `deriva`, `paleta`, `brillo`, `letras` (mezcla: los rombos son cuentas, alternadas como en un tejido de mostacilla); atrás, la tela lisa, que solo brilla | 6 (atrás, 3) |
| `seda` | el fondo de algo grande. Campo: una tela suelta que ondea, con pliegues anchos que atrapan la luz | `pliegue`, `viento`, `paleta`; de fábrica, tramado | 10 |
| `bastidor` | algo que se procesa largo rato, una portada. Campo: una tela tensa en su aro que suena; la pelusa se junta donde la onda se queda quieta, y la figura cambia con la nota. Solo en panel | `dibujo` (pelusa, tela, bandas), `nota`, `agudo`, `aro`, `tinta`; de fábrica, difusion | 12 |
| `madeja` | una portada, un hilo que todavía no tiene nada. Campo: hilo en tres dimensiones, un ovillo, un nudo o una hélice de dos cordeles, que gira con su luz. Solo en panel | `figura`, `giro`, `inclinacion`, `tamano`, `paleta`; de fábrica, tramado | 12 |

Cada una se ve, con sus controles, en `/componentes#movimiento`; `#animaciones/ver/<clave>` la muestra a pantalla
completa (`/tam=18` agranda la letra; `/t=1.5` la deja en ese instante; `/capas=dos/letras=iconos`, cualquier parámetro),
y `#animaciones/ver/diez`, diez filas a la vez. En la ficha de cada una que tiene con qué, «comparar» muestra una capa
junto a dos y letras junto a íconos, con los mismos controles (en un campo, cada uno de sus aspectos); la pestaña «las capas», las tres mezclas lado a lado.

## Campos y aspectos

Casi todas las de arriba son figuras: cada letra va en una celda elegida. Un **campo** es otra cosa: dice cuánta luz hay
en cada punto, de 0 a 1, y el motor la dibuja. Con qué la dibuja es su **aspecto**, que es el parámetro `letras` de
siempre con más opciones. Los dos son independientes, así que un campo nuevo se ve de nueve maneras sin escribir ninguna.

```ts
import { registrarCampo } from '../campo';

registrarCampo('luna', {
    que: 'una luna que va y viene', para: 'un ejemplo', porque: 'para ver cómo se hace uno',
    fps: 8, letras: 'tramado',
    parametros: { tamano: { tipo: 'numero', de: .4, min: .1, max: .5, paso: .05, que: 'su radio, en altos de la caja' } },
    campo: (t, p, h, caja) => (x, y) => 1 - Math.hypot(x - Math.sin(t) * 4, y) / (caja.alto * p.tamano),
});
```

- `campo(t, p, h, caja)` se llama una vez por cuadro (ahí va lo que se calcula una vez) y devuelve la luz de un punto,
  o `{ luz, tinta }` si quiere elegir la tinta según la luz. Tan pura como `dibujar`.
- El lugar va **en líneas, desde el centro de la caja**: una unidad mide lo mismo hacia el lado que hacia abajo, y un
  círculo sale redondo. `caja` trae `ancho` y `alto` en esa medida.
- Se le agregan solos `letras`, `contraste` y `doblez` (cuánto lo tuerce el puntero; `doblez: .5` en la definición cambia
  el de fábrica). `sin: ['trazos']` quita un aspecto con que no se lee.
- La luz se mide en dos puntos por celda y lo del medio se interpola. Una figura de bordes nítidos dice `fino: true` y se
  mide en todos: cuesta cuatro veces más mediciones.
- La capa de atrás de cualquier animación también puede ser un campo: `fondo: fondoDeCampo({ … })` (la luz de `vacio`).

| `letras` | con qué | celda fina |
|---|---|---|
| `ascii` | letras, de la más tenue a la más llena | no |
| `bloques` | celdas llenas, con cuatro luces | no |
| `iconos` | puntos que crecen, en celdas alternadas, como un tablero de luces | no |
| `mezcla` | letras en la sombra y tramado en la luz | sí |
| `trazos` | el contorno, con una raya por celda en la dirección del borde. No va en `bastidor` ni en `madeja` | no |
| `tramado` | puntos en orden, con la matriz de Bayer de 8 × 8 | sí |
| `difusion` | puntos sueltos: el error de cada punto pasa a los vecinos (Atkinson) | sí |
| `semitono` | puntos de imprenta a 45°, más gordos con más luz | sí |
| `grabado` | líneas de buril, más anchas con más luz, que se curvan con la forma | sí |

**La celda fina.** Los aspectos de imprenta parten la celda en puntos casi cuadrados, y ahí se dejan de ver letras y se
ve luz. En un panel son 2 × 4: la celda lleva una letra braille que nunca se escribe (esa letra se descuadra), sino que
`web/animaciones.ts` la pinta como cuadrados, un píxel por punto en un canvas chico que se agranda sin suavizar, con un
solo dibujo por fila. En una fila son 2 × 2, con las letras de cuadrantes (`▚ ▙ ▐`), que Menlo sí trae. La celda sigue
llevando una sola tinta y una sola luz.

## El puntero

Con `data-puntero` en el elemento, la animación sabe dónde está el mouse o el dedo. A un campo lo tuerce como una lente
(lo gira y lo agranda alrededor), sin que el campo tenga que saberlo; una figura puede leerlo de `h.puntero`: `x`, `y` en
celdas, `fuerza` de 0 a 1 y `lleva`, los segundos que lleva encima.

- **Es un dato, no un evento.** `Puntero` guarda dónde está, desde cuándo y, si se fue, desde cuándo; la fuerza sale de
  ahí y del instante. El mismo puntero en el mismo instante da el mismo cuadro, y así se prueba
  (`cuadro(…, { puntero })`).
- **Vuelve suave**: llega a toda su fuerza en 0,3 s y la pierde en 0,9 s. Si pasa rápido, no alcanza a doblar del todo.
- **Se pide elemento por elemento**, porque en una lista distrae: que ninguna fila de la barra de hilos lo lleve. En el
  catálogo lo llevan los paneles de los campos.
- Mientras el puntero está, se dibuja a 15 cuadros por segundo si la animación va más lento. Con «reducir movimiento» o
  con `data-t` no responde, y si nadie lo pide no se escucha ningún evento.

El arte de los mundos sigue con lo suyo (acelerar con el mouse, la ola): es un gesto por cuadro, no por celda.

## Hilo en tres dimensiones

`madeja` no usa ninguna librería. El nudo y la hélice son una nube de puntos sobre la superficie del cordel, con su
normal, calculada una vez por tamaño; en cada cuadro se gira, se proyecta con un búfer de profundidad y se ilumina. El
ovillo va al revés, porque casi todo su hilo queda tapado: una vez se calcula cómo es su cáscara mirada desde cada
dirección (un mapa de cubo, unos 100 ms la primera vez), y cada punto de la pantalla busca el suyo.

En el catálogo se gira arrastrándola: mueve sus parámetros `giro` e `inclinacion`, en todas sus muestras y en los
controles. En una vista serían `data-giro` y `data-inclinacion`.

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

El parámetro `letras` de una figura (`parametroLetras(de)`; el de un campo está en «Campos y aspectos»): `ascii`, `bloques` (las de la caja y los bloques: las de siempre),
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

**Los campos** (22-dic-2026). En Node, con la máquina a 4 de carga (`MEDIR=1`; las demás, medidas en la misma corrida,
para comparar):

| animación | un panel de 160 × 48 | una fila de 60 |
|---|---|---|
| trama (+ su capa de atrás) | 2,0 ms (+ 0,2) | 14 µs |
| tejiendo | 1,0 ms | 14 µs |
| vacio (+ la luz, que ahora es un campo) | 0,1 ms (+ 1,3) | 2 µs |
| seda | 3,2 ms | 35 µs |
| bastidor | 3,9 ms | solo en panel |
| madeja, el ovillo | 1,9 ms | solo en panel |

En el navegador, a pantalla completa (1440 × 900), en Chrome headless con GPU, sumando la CPU de todos sus procesos
durante 5 a 6 s, con la máquina a 3 a 6 de carga (donde hay dos números, lo menos y lo más de tres corridas). «Con el puntero» es moviéndose sin parar sobre el panel:

| lo que se ve | % de un núcleo | con el puntero |
|---|---|---|
| `trama`, para comparar | 7 a 10,5 | no responde |
| `dormido` / `vacio` / diez filas | 6,0 / 5,6 / 5,9 | no responden |
| `seda` | 8,3 | 14 a 18 |
| `seda` con `ascii` / con `difusion` | 12,0 / 8,5 | sin medir |
| `bastidor` | 11,1 | 17 |
| `madeja` | 6,6 | 12,3 |

Un campo cuesta más de calcular que una figura, pero menos de pintar: los puntos finos van en una imagen por fila, y las
letras, una por una. Por eso `seda` tramada gasta lo mismo que `trama` y en `ascii` gasta más. Con el puntero encima cuesta
cerca del doble que `trama`, y solo mientras está. Tres cosas lo bajaron: 15 cuadros con el puntero en vez de los 30 del
latido (`seda`, de 21 % a unos 15 %, medido una corrida tras otra), los cosenos de `bastidor` en una tabla (de 5,6 a
unos 3,5 ms por cuadro en Node), y la cáscara del ovillo en vez de girar su nube (con el puntero, de 69 % a 12 %).

**Una de una vez con un golpe, a 30.** `fiesta` corre a 30 cuadros por segundo (el tope del motor y del latido, que da
un paso cada 28 ms): a 20, el tajo, que cruza la fila en 0,16 s, se ve en tres cuadros y salta; a 30, en cinco, y se lee
como un golpe. No se nota en lo que gasta, porque dura un segundo y dibujar un cuadro de su panel (150 × 12) toma 15 µs
en Node; lo que pesa es lo que pinta el navegador (la fila que se cierra por CSS, el canvas, el sonido). Medido el
16-dic-2026 en el MacBook Air M2, en el Chrome headless de `medir.py` a 1440 × 900, sumando el tiempo de CPU de todos
sus procesos (`ps`) durante 15 s mientras una fiesta empezaba cada 1,2 s (o sea, siempre una en curso), contra la misma
página quieta:

| lo que se ve | % de un núcleo, sobre la página quieta |
|---|---|
| una fiesta tras otra, a 30 fps | +14 |
| ídem, a 20 fps | +15 |
| ídem, en el ancho de un teléfono (390 × 844, en el mismo laptop) | +5 |

La página quieta gastaba 17 a 29 % en esas corridas (la máquina, con carga 3 a 5), así que hay ±3 puntos de ruido: 30 y
20 fps son lo mismo. En un teléfono de verdad no se midió. Por eso la regla es de 6 a 20 para lo que dura, y hasta 30
para una de una vez corta (`dura` de 1,5 s o menos) que lo pida: `prueba:animaciones` lo revisa.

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

Si lo que se quiere es luz y volumen (humo, tela, agua, una superficie) y no un trazo en su celda, es un campo: el
ejemplo está en «Campos y aspectos».

El contrato (`componentes/animacion.ts`):

- `dibujar(g, t, p, h)` tiene que ser **pura**: lo mismo da siempre lo mismo. Para algo al azar, las herramientas de
  `h`, todas con la semilla: `h.hash(a, b, c)` (un número entre 0 y 1 para unas coordenadas enteras: el azar de esa
  celda o esa partícula, sin estado), `h.azar(sal)` (una serie), `h.ruido(x, y, z)` (Perlin, entre -1 y 1; z suele ser
  el tiempo) y `h.fbm` (ruido en capas). Una partícula no se mueve con estado: su lugar es una función de `t`.
- `g.poner(x, y, letra, tinta, luz)`: se redondea a la celda y lo de afuera no se dibuja. La luz va de 0 a 1 y se
  guarda en una de cuatro.
- `t` son segundos de su reloj, ya con la velocidad. Una de una sola vez dice `dura`: después queda en su último cuadro
  (y su `quieto`, si no dice otro, es ese).
- `h.puntero`, si el elemento lo pide y el puntero está encima o se está yendo.
- `h.escala` es `fila` (una línea: `g.filas` es 1) o `panel`.
- Los parámetros se declaran con su tipo (`numero`, `entero`, `opcion`, `letras`, `tinta`, `si`), su de fábrica, su
  rango y qué son (`que`, el globo del control en el catálogo); su nombre es su `data-*`, en minúsculas.
- Si falla, la grilla queda en blanco: una animación rota no rompe la página.

`npm run prueba:animaciones` revisa cada animación registrada: el tamaño exacto en una fila y en un panel (también
chicos), el mismo cuadro en el mismo instante, que otra semilla dé otro, que se mueva, que la velocidad sea su reloj, el
cuadro quieto, lo de una sola vez y cuánto tarda un cuadro grande. De un campo, además, que cada aspecto dé un dibujo
distinto con más marcas donde hay más luz, que un círculo salga redondo y que el puntero lo doble cerca y no lejos.

## Las letras que se ven bien

Lo aprendido mirándolas en la página (Menlo, interlineado 1,17 en un panel):

- **Lo horizontal es lo más fuerte**: `─` y los bloques de un octavo `▔` `▁` se tocan de una celda a la otra, así que un
  hilo horizontal se ve continuo, y con las tres alturas (arriba, al medio, abajo) se mece con tres veces más finura
  que una fila (`enFila`, `curva`, en `animaciones/comun.ts`). Lo mismo lo vertical, con `▏` `│` `▕`.
- **Las diagonales `╱` `╲` solo se tocan a 63°** (una columna por fila): en otros ángulos quedan como un rayado. Un
  trazo radial elige sus ángulos de `angulosLimpios` (lo horizontal, lo apenas inclinado, esa diagonal y lo vertical).
- **Los puntos no necesitan tocarse**: `˙ · .` a tres alturas dibujan una onda en cualquier ángulo.
- Los bloques (`▒ ▓ █`) y las de la caja (`═ ━ ┃ ╴ ╶ ╵ ╷`) se ven en todos los temas; las braille no (su letra es otra y
  se descuadra): en un campo solo dicen qué puntos van, y se pintan como cuadrados.
- Una tela de `─ │` sueltos (una sarga celda a celda) parece un laberinto: una tela se lee mejor como pasadas
  horizontales con la urdimbre que asoma donde amarra (así es `trama`).
- **Un ícono chico en cada celda es un muro.** Las lunas de `dormido` y las cuentas de `trama` van en celdas alternadas y
  corridas de una fila a la otra (como un tejido de mostacilla): se lee la trama y entre una y otra asoma lo de atrás.
- **Chicos para texturas, enteros para figuras.** A la mitad, un ícono se lee como densidad (una luna llena o nueva, un
  punto más o menos lleno), no como dibujo: una hoja chica es una mancha. Las hojas y las flores del bordado, las
  estrellas de la constelación y la lanzadera van enteras.
- Un hilo en un ángulo cualquiera entre dos puntos sueltos va punteado (`·` en cada celda del trazo), no con `╱ ╲`.
- **Una luz se ve mejor con puntos finos que con letras**: la celda es muy grande para un degradado. Con letras enteras,
  una grilla pareja de puntos más o menos llenos se ve como una pantalla.
- **El contraste importa más que el detalle**: un campo que ocupa todo el rango, con sombras vacías y luces llenas, se
  lee de lejos; uno que se queda en los grises es una textura.
- El cambio de tinta o de luz de una celda a la vecina se nota como un escalón: en un campo va tramado, como los puntos.
- El polvo de tres estrellas (`weather-stars`) a la mitad parece un lápiz: las estrellas chicas son la de cuatro puntas
  de contorno o la chispa.

## El arte de los mundos

El arte de la ventana de mundos (`componentes/arte.ts`, [arte.md](arte.md)) es otro uso de lo mismo: `web/arte-vivo.ts`
anima sus `[data-arte]` con `web/vivo.ts` y el latido de la página, con lo suyo encima (acelerar con el mouse, la ola).
Su API no cambió y su prueba (`npm run prueba:mundos-ventana`) sigue igual.

## Hacia las vistas

En las vistas hay, por ahora, tres: `dormido` y `cortado` de fondo en la terminal de un hilo que duerme o que no está
(componentes/estado-terminal.ts), y `traspaso` en la barra de un hilo mientras telar opera su terminal (componentes/
operando.ts). Lo demás todavía no. Lo que se propone, para decidir mirando el catálogo (`#movimiento/barra`
muestra la barra de hilos hoy y con animaciones, lado a lado):

1. **La vista de un hilo dormido** (hoy, la línea «cerrado: esto es lo que conversó…» de `web/conversacion.ts`): un
   panel `dormido` encima de esa línea. Es donde más se nota y donde no compite con nada.
2. **Las listas vacías** (el archivo sin nada): `vacio` en un panel de tres o cuatro filas, con la frase
   de hoy debajo, tenue.
3. **«cargando…»** de las pestañas que leen datos: `cargando` en una fila, con `aria-label="cargando"`.
4. **Las filas de la barra**, con cuidado: una animación por fila es mucho movimiento en la lista que más se mira.
   Propuesta: solo la fila del hilo que se mira, o solo `esperando` (lo que pide a la persona), y siempre con la opción
   de apagarlas en ⚙ (un ajuste del modo, como el tema).
5. **`hecho`** una vez al cerrar una tarea o al terminar un hilo, en su fila, y vuelve a lo de siempre.
   Al marcar una hecha en «tareas» va `fiesta` (hecho el 14-dic-2026; con más peso el 16-dic): la fila se va al tiro y
   su copia, inerte, hace el gesto en su lugar, con sus chispas en una capa fija encima de la página (`#fiesta-capa`,
   media/css/fiesta.css), que no corta nada ni mueve la lista; con «reducir movimiento», el cuadro quieto (el sonido
   suena igual). Para verla sin marcar nada: `window.telar.ensayoFiesta()` en la consola de la página (sobre la elegida
   de «tareas», o una lista de juguete), `{ quieta: .3 }` la detiene en un instante y `'sonido'` graba el sonido y lo
   mide; en el catálogo, «hecha» y «cinco seguidas» bajo la ficha de `fiesta`.
6. **`trama`** de fondo en la ventana de mundos o en una portada, muy tenue (`--animacion-luz-…` más bajos para ese
   uso).

Para cada una: `data-animacion` en el HTML de la vista y `animarTodas` al montarla (y `releer` al repintar); el ritmo
ya está acotado y lo que no se ve no gasta.
