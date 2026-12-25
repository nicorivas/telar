// La lámina de la configuración: los asuntos a la izquierda y el elegido a la derecha.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'SECCIONES', piezas: ['plano-caja'], apiladas: true, ancho: '74ch', escala: 1.15,
    dibujo: () => plano('"barra barra" "menu cabeza" "menu previa" "menu ajustes" "menu guardar"', [
        { clave: 'barra', dice: 'configuración' },
        { clave: 'menu', dice: 'los asuntos', filas: 8 },
        { clave: 'cabeza', dice: 'el elegido · para qué es' },
        { clave: 'previa', dice: 'cómo quedará', filas: 2 },
        { clave: 'ajustes', dice: 'lo que se cambia', filas: 4 },
        { clave: 'guardar', dice: 'guardar · de fábrica' },
    ], '2fr 5fr'),
    secciones: [
        {
            clave: 'arriba', selector: enPlano('barra'), nombre: 'arriba', pregunta: '¿dónde estoy?',
            intencion: 'Se entra por el engranaje de la cabecera, y se vuelve al último asunto mirado.',
            partes: [
                { selector: enPlano('barra'), en: .93, nombre: 'la barra', prop: 'pantalla', intencion: 'solo el nombre: aquí no hay nada que releer' },
            ],
        },
        {
            clave: 'medio', selector: ['menu', 'cabeza', 'previa', 'ajustes', 'guardar'].map(enPlano).join(', '), todas: true, nombre: 'al medio', pregunta: '¿qué cambio, y cómo quedará?',
            intencion: 'Todos los asuntos a la vista y uno abierto, siempre en este orden. En el teléfono, primero la lista; se entra a uno y «‹» vuelve.',
            partes: [
                { selector: enPlano('menu'), en: .6, nombre: 'un asunto', prop: 'SECCIONES', intencion: 'calendario, modos, mundos, temas, personas…; el elegido, encendido' },
                { selector: enPlano('cabeza'), en: .86, nombre: 'la cabeza', prop: 's.nombre, s.ayuda', intencion: 'qué decide, en una línea' },
                { selector: enPlano('previa'), en: .72, nombre: 'cómo quedará', prop: '(si hace falta)', intencion: 'la semana de un horario, un tema con sus colores: se ve mientras se cambia' },
                { selector: enPlano('ajustes'), en: .56, nombre: 'los ajustes', prop: 'componentes', intencion: 'casi todos se escriben al tocarlos; el de fábrica siempre está a un clic' },
                { selector: enPlano('guardar'), en: .4, nombre: 'guardar', prop: '(si es borrador)', intencion: 'solo en lo que se arma de a poco' },
            ],
        },
    ],
};
