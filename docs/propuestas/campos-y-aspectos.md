# Campos y aspectos: que las animaciones se parezcan a una referencia

22-dic-2026. La persona pidió que el motor de animaciones se parezca a <https://makingitmove.xyz/#studio>, un estudio
que convierte una imagen, un video o un modelo en letras y puntos animados. Aquí está qué se adopta, cómo calza y qué
queda afuera. Lo que se construyó está en [../animaciones.md](../animaciones.md), que es lo que rige.

## Lo que se ve al mirarla

- **Es densa.** Una celda de telar mide unos 8 × 15 px y casi siempre lleva una letra tenue. La referencia pinta
  cuadrados de 4 px, juntos y con mucho contraste, así que se leen luces y volúmenes, no letras.
- **La fuente y el dibujo están separados.** Hay un campo continuo (cuánta luz hay en cada punto) y un aspecto que lo
  convierte en marcas. Por eso cualquier fuente sirve con cualquier aspecto.
- **Responde.** El puntero tuerce el campo como una lente y al irse todo vuelve. El 3D se gira arrastrando.

## Qué se adopta

| de la referencia | en telar |
|---|---|
| fuente + aspecto | `registrarCampo`: una animación da la luz de un punto y el motor la dibuja |
| ASC11: letras, bloques, glifos | `letras`: `ascii`, `bloques`, `iconos`, `trazos` |
| Dither y Print FX | `letras`: `tramado` (Bayer), `difusion` (Atkinson), `semitono`, `grabado` |
| la mezcla de la portada | `letras`: `mezcla`, letras en la sombra y tramado en la luz |
| cuadrados de 4 px | celdas finas: 2 × 4 puntos por celda en un panel, 2 × 2 en una fila |
| «hover to bend» | `data-puntero` en el elemento y `h.puntero` en la función |
| 3D Lab | `madeja`: figuras de hilo paramétricas, sin dependencias, que se giran arrastrándolas |
| Cymatics | `bastidor`: ondas estacionarias en una tela tensa |

**Un solo parámetro para la forma de las letras.** Sigue siendo `letras`. En una animación con campo ofrece más
opciones, con los nombres de siempre donde significan lo mismo. No hay un parámetro `aspecto`.

## Qué reemplaza

- La luz de `vacio` (un grabado de puntos al azar, hecho a mano, con sus propios juegos de letras) pasa a ser un campo.
- El rasgado de letras a mano deja de ser la única manera de hacer un fondo: uno nuevo se escribe como campo.
- Las demás no cambian. Son figuras hechas de hilos (un nudo, una lanzadera, un tallo): cada trazo va en una celda
  elegida, y pasarlas por un campo las borronearía.

## Qué queda afuera

- **El estudio**: exportar, línea de tiempo, subir imágenes o video, webcam, editor de código. telar no es un editor.
- **Las paletas**: todo va con las tintas del tema.
- **Plexus Track**: etiquetas y cajas sobre lo que se mueve. Son datos falsos sobre un dibujo; en telar un número en
  pantalla dice algo.
- **Los glifos de glitch**: un cambio al azar llama la atención sin que haya pasado nada.
- **CMYK y riso**: necesitan varias tintas en el mismo punto, y una celda lleva una.

- **El contorno (`trazos`) en `bastidor` y `madeja`**: se probó y es un enredo; queda solo en `seda`.

## Lo que falta decidir

Llevar alguna a las vistas, mirando el catálogo (`/componentes#movimiento`). La candidata es `seda`, de fondo en una
portada o en un panel vacío.
