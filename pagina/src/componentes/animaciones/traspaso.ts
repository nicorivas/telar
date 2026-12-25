// Traspaso: un hilo que cambia de mano. Por una urdimbre tenue corre un tramo encendido, la lanzadera de telar, que sale
// despacio de la izquierda, cruza y frena al llegar a la derecha; cuando se va apagando allá, otro ya salió de este lado.
// No llega a un nudo ni se ata: no promete cuándo termina, dice que telar está pasando algo de un lado al otro por su
// cuenta (un /relevo: la conversación vieja le pasa el hilo a la nueva). Solo en una fila: la de la barra de un hilo.

import { acotar, fract, registrarAnimacion, suave } from '../animacion';

registrarAnimacion('traspaso', {
    nombre: 'traspaso',
    que: 'un tramo encendido que cruza una urdimbre tenue, frena al llegar y otro ya sale detrás',
    para: 'telar opera la terminal de un hilo por su cuenta (un /relevo, una rotación): la barra del hilo, mientras dura',
    porque: 'en curso, sin gritar: se mueve parejo y en una sola dirección, no llega a ningún nudo (no promete cuándo) y es de telar, no del agente (no teje)',
    fps: 12,
    escalas: ['fila'],
    quieto: 1.4,
    parametros: {
        pasada: { tipo: 'numero', de: 3.2, min: 1.5, max: 8, paso: .1, que: 'segundos que tarda un tramo en cruzar' },
        largo: { tipo: 'entero', de: 7, min: 3, max: 16, que: 'el largo del tramo encendido, en letras' },
        tinta: { tipo: 'tinta', de: 'acento', que: 'el color del tramo' },
    },
    dibujar(g, t, p, h) {
        const ancho = g.cols;
        // la semilla corre el ciclo: dos barras a la vez no van al paso
        const fase = h.hash(1);
        // la urdimbre: tenue de lado a lado
        for (let x = 0; x < ancho; x++) g.poner(x, 0, '─', 'tenue', .45);
        // dos tramos, medio ciclo uno del otro: cada uno cruza y se apaga al llegar
        for (const atraso of [0, .5]) {
            const s = fract(t / p.pasada + atraso + fase);
            const frente = suave(0, 1, s) * (ancho + p.largo * .5);
            const apaga = 1 - acotar((s - .82) / .18);
            for (let k = 0; k < p.largo; k++) {
                const x = Math.round(frente) - k;
                if (x < 0 || x >= ancho) continue;
                // la punta brilla más; la cola se apaga hacia atrás
                const luz = (k === 0 ? .9 : .7 - .5 * (k / p.largo)) * apaga;
                if (luz > .12) g.poner(x, 0, '━', p.tinta, luz);
            }
        }
    },
});
