// La seda: una tela suelta que ondea, con pliegues que atrapan la luz. No hay hilos dibujados: es un campo (cuánta luz
// devuelve la tela en cada punto), y con puntos finos se lee como volumen. Para el fondo de algo grande.

import { suave } from '../animacion';
import { registrarCampo } from '../campo';
import { NOMBRES_PALETAS, PALETAS } from './comun';

registrarCampo('seda', {
    nombre: 'seda',
    que: 'una tela suelta que ondea: pliegues anchos que atrapan la luz y sombras hondas entre ellos',
    para: 'el fondo de algo grande: una portada, un panel sin nada todavía',
    porque: 'la tela terminada, vista de lejos: ya no se ven los hilos, se ve cómo cae',
    fps: 10,
    quieto: 9,
    letras: 'tramado',
    parametros: {
        pliegue: { tipo: 'numero', de: 1, min: .4, max: 3, paso: .1, que: 'el ancho de los pliegues' },
        viento: { tipo: 'numero', de: 1, min: 0, max: 3, paso: .1, que: 'cuánto la mueve el aire' },
        paleta: { tipo: 'opcion', de: 'telar', opciones: NOMBRES_PALETAS, que: 'las tintas, de la luz a la sombra' },
    },
    campo(t, p, h, caja) {
        const S = (h.escala === 'fila' ? 7 : Math.max(9, caja.alto * .36)) * p.pliegue, tt = t * .045 * p.viento;
        const pal = PALETAS[p.paleta] ?? PALETAS.telar;
        return {
            luz(x, y) {
                // girado un poco: el ruido se arma en una cuadrícula, y derecha se le notan los bordes
                const X = (x * .82 + y * .57) / S, Y = (y * .82 - x * .57) / S;
                // el aire empuja la tela (a), y la tela empujada se pliega (b)
                const a = h.ruido(X * .55, Y * .75, tt), b = h.ruido(X * .5 + a * 1.3 + 5.2, Y * .6 - a + 1.7, tt * 1.3 + 9);
                const s = .5 + .5 * Math.sin((X + Y * .25 + 1.7 * a) * 2.4 + 4 * b - tt * 5);
                // el lomo de un pliegue brilla; el valle se hunde más donde la tela está más junta
                return s * s * (.62 + .5 * b) + .3 * suave(.72, 1, s) + .05;
            },
            tinta: v => (v > .3 ? pal[0] : pal[1]),
        };
    },
});
