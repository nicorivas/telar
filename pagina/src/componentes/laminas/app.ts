// La lámina de una app: la barra es de telar y el cuerpo, del módulo.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'pagina.ts', piezas: ['plano-caja'], apiladas: true, ancho: '52ch', escala: 1.2,
    dibujo: () => plano('"barra" "cuerpo"', [
        { clave: 'barra', dice: 'huerta' },
        { clave: 'cuerpo', dice: 'lo que dibuja el módulo', filas: 6 },
    ]),
    secciones: [
        {
            clave: 'barra', selector: enPlano('barra'), nombre: 'de telar', pregunta: '¿dónde estoy?',
            intencion: 'La misma de las demás vistas.',
            partes: [
                { selector: enPlano('barra'), en: .8, nombre: 'la barra', prop: 'pantalla', intencion: 'el nombre que el módulo declara, y releer' },
            ],
        },
        {
            clave: 'cuerpo', selector: enPlano('cuerpo'), nombre: 'del módulo', pregunta: '¿qué dice este módulo?',
            intencion: 'De borde a borde. telar le presta los colores, las medidas y, si los pide, los componentes.',
            partes: [
                { selector: enPlano('cuerpo'), en: .5, nombre: 'el cuerpo', prop: 'bloques, lienzo', intencion: 'bloques que dibuja telar, o una página propia' },
                { nombre: 'los colores', prop: 'tokensLienzo()', intencion: 'los del tema puesto; si el tema cambia, cambian con él' },
                { nombre: 'el encierro', prop: 'sandbox', intencion: 'su página corre aparte: lo que quiera de telar, lo pide' },
            ],
        },
    ],
};
