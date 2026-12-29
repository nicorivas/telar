// La lámina de «tareas»: sus conjuntos, en el lugar en que van. Lo de adentro de cada uno está en su página.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'lista-tareas.ts', piezas: ['plano-caja'], apiladas: true, ancho: '46ch', escala: 1.2,
    dibujo: () => plano('"barra" "buscar" "lista" "acciones" "mensaje"', [
        { clave: 'barra', dice: 'tareas' }, { clave: 'buscar', dice: 'buscador · orden · filtros' },
        { clave: 'lista', dice: 'una tarjeta por tarea', filas: 4 },
        { clave: 'acciones', dice: 'casillas' }, { clave: 'mensaje', dice: 'barra de mensaje' }]),
    secciones: [
        {
            clave: 'arriba', selector: `${enPlano('barra')}, ${enPlano('buscar')}`, todas: true, nombre: 'arriba', pregunta: '¿qué estoy mirando?',
            intencion: 'Lo que nombra la lista y lo que la reduce. No se va al bajar.',
            partes: [
                { selector: enPlano('barra'), en: .75, nombre: 'la barra', prop: 'pantalla', intencion: 'el nombre y las acciones de la vista' },
                { selector: enPlano('buscar'), en: .8, nombre: 'el buscador', prop: 'buscador, orden, filtros', intencion: 'qué tareas se ven y cuál va primero' },
            ],
        },
        {
            clave: 'medio', selector: enPlano('lista'), nombre: 'al medio', pregunta: '¿qué tengo pendiente?',
            intencion: 'Todas, de la más importante a la menos. Es lo único que corre.',
            partes: [{ selector: enPlano('lista'), en: .6, nombre: 'la lista', prop: 'tarjeta', intencion: 'una por tarea, entera; la elegida, con el fondo de la selección' }],
        },
        {
            clave: 'abajo', selector: `${enPlano('acciones')}, ${enPlano('mensaje')}`, todas: true, nombre: 'abajo', pregunta: '¿qué hago con la elegida?',
            intencion: 'El pie de lo elegido, y la barra de mensaje de la página. Sin nada elegido, queda la barra.',
            partes: [
                { selector: enPlano('acciones'), en: .4, nombre: 'las casillas', prop: 'casillas', intencion: 'lo que se le hace; también reciben la tarjeta que se arrastra' },
                { selector: enPlano('mensaje'), en: .2, nombre: 'el mensaje', prop: 'barra-unica.ts', intencion: 'a quién escribirle, con la elegida de contexto' },
            ],
        },
    ],
};
