// La lámina de decisiones: lo que un módulo tiene para mirar, las que esperan y cómo terminaron las últimas.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'decisiones()', piezas: ['plano-caja'], apiladas: true, ancho: '74ch', escala: 1.15,
    dibujo: () => plano('"barra" "franja" "abiertas" "cerradas"', [
        { clave: 'barra', dice: 'decisiones' },
        { clave: 'franja', dice: '3 por mirar · lo de un módulo' },
        { clave: 'abiertas', dice: '● terceros · ¿sale así la carta? · su tarea · vence hoy', filas: 6 },
        { clave: 'cerradas', dice: '6 cerradas en los últimos 7 días', filas: 1 },
    ], '1fr'),
    secciones: [
        {
            clave: 'esperan', selector: ['barra', 'franja', 'abiertas'].map(enPlano).join(', '), todas: true, nombre: 'lo que espera', pregunta: '¿qué tengo que decidir?',
            intencion: 'Todas, sin tope: lo que se esconde sigue deteniendo un trabajo.',
            partes: [
                { selector: enPlano('barra'), en: .92, nombre: 'la barra', prop: 'barraDecisiones()', intencion: 'el nombre y volver a leer' },
                { selector: enPlano('franja'), en: .8, nombre: 'la franja', prop: 'v.franjas', intencion: 'lo que un módulo quiere que se mire; lleva a su pestaña' },
                { selector: enPlano('abiertas'), en: .5, nombre: 'las abiertas', prop: 'filaDecision()', intencion: 'una línea cada una; un clic la abre en «Contestar»' },
            ],
        },
        {
            clave: 'terminaron', selector: enPlano('cerradas'), nombre: 'lo que terminó', pregunta: '¿qué pasó con las otras?',
            intencion: 'Plegadas. Dice cómo: contestada, anotada desde una conversación, retirada o vencida.',
            partes: [
                { selector: enPlano('cerradas'), en: .12, nombre: 'las cerradas', prop: 'filaCerrada()', intencion: 'quién la cerró, qué se eligió y cuándo' },
            ],
        },
    ],
};
