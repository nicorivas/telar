// Dónde queda una imagen en su caja al acercarla, alejarla y correrla (web/imagen-grande.ts): solo cuentas, sin DOM (las
// prueba `npm run prueba:capturas`). Un encuadre es su escala (1: un píxel de la imagen por uno de la página, su tamaño real) y
// dónde cae su esquina de arriba a la izquierda, en píxeles de la caja.

export interface Medida { ancho: number; alto: number }
export interface Punto { x: number; y: number }
export interface Encuadre { escala: number; x: number; y: number }

/** Cuánto se acerca a lo más, en veces su tamaño real (una chica, hasta que llene la caja y tres veces eso). */
const TOPE = 4;

/** La escala con que se ve entera: nunca más grande que su tamaño real. */
export const entera = (i: Medida, c: Medida): number =>
    (i.ancho > 0 && i.alto > 0 ? Math.min(1, c.ancho / i.ancho, c.alto / i.alto) : 1);

/** El encuadre, sin salirse: si la imagen cabe a lo ancho (o a lo alto), al medio; si no, sin dejar un hueco en un borde. */
export function acotar(e: Encuadre, i: Medida, c: Medida): Encuadre {
    const eje = (pos: number, largo: number, caja: number) => (largo <= caja ? (caja - largo) / 2 : Math.min(0, Math.max(caja - largo, pos)));
    return { escala: e.escala, x: eje(e.x, i.ancho * e.escala, c.ancho), y: eje(e.y, i.alto * e.escala, c.alto) };
}

/** Entera y al medio: como se abre. */
export const alAbrir = (i: Medida, c: Medida): Encuadre => acotar({ escala: entera(i, c), x: 0, y: 0 }, i, c);

/** Si está más cerca que entera (se puede correr). */
export const acercada = (e: Encuadre, i: Medida, c: Medida): boolean => e.escala > entera(i, c) * 1.001;

/** A otra escala, con lo que hay bajo `p` quieto en su lugar (el dedo, el puntero). */
export function escalar(e: Encuadre, escala: number, p: Punto, i: Medida, c: Medida): Encuadre {
    const minima = entera(i, c);
    const llena = i.ancho > 0 && i.alto > 0 ? Math.min(c.ancho / i.ancho, c.alto / i.alto) : 1;
    const k = Math.max(minima, Math.min(Math.max(TOPE, llena * 3), escala));
    const r = k / e.escala;
    return acotar({ escala: k, x: p.x - (p.x - e.x) * r, y: p.y - (p.y - e.y) * r }, i, c);
}

/** Un toque: de entera a su tamaño real donde se tocó (o al doble, si entera ya es casi su tamaño real), y de vuelta. */
export function alternar(e: Encuadre, p: Punto, i: Medida, c: Medida): Encuadre {
    if (acercada(e, i, c)) return alAbrir(i, c);
    const minima = entera(i, c);
    return escalar(e, minima < .8 ? 1 : minima * 2, p, i, c);
}

/** Qué fue un gesto de un dedo sobre la imagen entera, por cuánto se movió: pasar a la de al lado, cerrar (hacia abajo) o nada. */
export function gesto(dx: number, dy: number): 'antes' | 'despues' | 'cerrar' | '' {
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) return dx < 0 ? 'despues' : 'antes';
    return dy > 90 && dy > Math.abs(dx) * 1.5 ? 'cerrar' : '';
}
