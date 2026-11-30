// Los íconos de las animaciones: juegos de símbolos de la letra de íconos de la página (Codicons y Material Design, de
// Nerd Fonts: media/css/iconos.css, que rehace scripts/iconos.py con los códigos que encuentra en src/). Casi todos son
// rampas: de lo más tenue a lo más lleno, para dibujar un gradiente de densidad con una sola tinta (como `rampa`).
//
// En una celda, un ícono se dibuja chico (la mitad de su tamaño: del ancho de una letra); con `g.ponerAncho`, entero,
// en dos celdas. Chicos sirven para texturas y gradientes (lunas, puntos, llenado); enteros, para una figura que se lea
// (una hoja, una estrella, la aguja).

/** Los puntos, del más chico al más lleno: un anillo mínimo, un punto, un anillo con punto, un círculo lleno. */
export const PUNTOS = ['\u{ec07}', '\u{eb8a}', '\u{ebfa}', '\u{ea71}'] as const;
/** Los anillos, de uno a tres (una diana): lo que se enciende de a poco. */
export const ANILLOS = ['\u{ec07}', '\u{ebfa}', '\u{eabc}', '\u{f0e95}', '\u{f05dd}'] as const;
/** Un círculo que se llena como una torta: vacío, de octavo en octavo, lleno. */
export const LLENADO = ['\u{ebb5}', '\u{f0a9e}', '\u{f0a9f}', '\u{f0aa0}', '\u{f0aa1}', '\u{f0aa2}', '\u{f0aa3}', '\u{f0aa4}', '\u{f0aa5}'] as const;
/** Las fases de la luna, de la nueva a la llena (creciente). */
export const LUNAS = ['\u{e38d}', '\u{e38f}', '\u{e391}', '\u{e393}', '\u{e394}', '\u{e396}', '\u{e398}', '\u{e39a}', '\u{e39b}'] as const;
/** Las estrellas, de la de cuatro puntas de contorno a la de cinco (chicas, las de contorno se leen como un destello). */
export const ESTRELLAS = ['\u{f0ae3}', '\u{ec10}', '\u{f0ae2}', '\u{f51b}', '\u{f0674}', '\u{f04ce}'] as const;
/** Lo que crece: semilla (vacía y llena), brote, plantín, hoja, hoja de arce. */
export const HOJAS = ['\u{f0e63}', '\u{f0e62}', '\u{f0e67}', '\u{f0e66}', '\u{eda7}', '\u{f032a}', '\u{f06c}', '\u{f0c93}'] as const;
/** Las flores: la de contorno, la llena, el trébol, el tulipán, la del polen. */
export const FLORES = ['\u{f09f0}', '\u{f024a}', '\u{f0816}', '\u{f09f1}', '\u{f1885}'] as const;
/** Puntos en grupo, de tres a muchos: una trama que se espesa. */
export const TEXTURAS = ['\u{f01d8}', '\u{f15fe}', '\u{f15fd}', '\u{f15fc}', '\u{f15ff}', '\u{f0d7c}', '\u{f00b5}'] as const;
/** Lo que flota: asteriscos y copos, una chispa. */
export const COPOS = ['\u{f069}', '\u{f06c4}', '\u{f0717}', '\u{f0f2a}', '\u{ec10}'] as const;
/** Los rombos: el chico, el de contorno, el lleno, el partido (el motivo de un ikat). */
export const ROMBOS = ['\u{f0a10}', '\u{f070c}', '\u{f070b}', '\u{f0a11}'] as const;
/** Las flechas hacia la derecha, de la más fina a la más gruesa (y las de la izquierda, en el mismo orden). */
export const DERECHA = ['\u{eab6}', '\u{f0142}', '\u{f013e}', '\u{f0054}', '\u{f0055}'] as const;
export const IZQUIERDA = ['\u{eab5}', '\u{f0141}', '\u{f013d}', '\u{f004d}', '\u{f004e}'] as const;

/** Los del hilo: un nudo (el infinito), el eslabón, la aguja, la tijera, el ovillo, la ola y la curva. */
export const HILO = {
    nudo: '\u{f06e4}', eslabon: '\u{f0337}', aguja: '\u{f0391}', tijera: '\u{f0190}', ovillo: '\u{ef75}',
    ola: '\u{f0725}', onda: '\u{f095b}', curva: '\u{f0559}',
    // la puntada de un punto de cruz: la equis (la de Codicons, de trazo fino)
    cruz: '\u{ea76}',
} as const;

/** Las rampas de la capa de atrás, por su nombre (el parámetro `fondoletras`). Las que no son íconos van con letras de
 *  la página: `puntos` de Menlo, y `bloques`. */
export const FONDOS: Readonly<Record<string, readonly string[]>> = {
    puntos: ['˙', '·', '∙', '•'],
    bloques: ['░', '▒', '▓'],
    ascii: ['.', ':', '+', '*'],
    circulos: PUNTOS,
    anillos: ANILLOS,
    llenado: LLENADO,
    lunas: LUNAS,
    estrellas: ESTRELLAS,
    hojas: HOJAS,
    flores: FLORES,
    texturas: TEXTURAS,
    copos: COPOS,
};

/** La letra de una rampa para un valor de 0 a 1 (fuera, la primera o la última). */
export const deRampa = (r: readonly string[], x: number): string => r[Math.min(r.length - 1, Math.max(0, Math.floor(x * r.length)))] ?? ' ';
