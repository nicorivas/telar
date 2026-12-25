// La lámina de agentes: la barra y un bloque por agente.

import { enPlano, plano, type Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'agentes.ts', piezas: ['plano-caja'], apiladas: true, ancho: '56ch', escala: 1.2,
    dibujo: () => plano('"barra barra" "nombre estado" "para para" "carga carga" "acciones eliminar" "encargos encargos"', [
        { clave: 'barra', dice: 'agentes' },
        { clave: 'nombre', dice: 'faro · siempre' },
        { clave: 'estado', dice: 'trabajando' },
        { clave: 'para', dice: 'para qué es' },
        { clave: 'carga', dice: 'conversación: 4 de 10 MB' },
        { clave: 'acciones', dice: 'encargar · ir a su hilo · rotar' },
        { clave: 'eliminar', dice: 'eliminar' },
        { clave: 'encargos', dice: 'sus encargos', filas: 2 },
    ], '1fr 14ch'),
    secciones: [
        {
            clave: 'arriba', selector: enPlano('barra'), nombre: 'arriba', pregunta: '¿qué estoy mirando?',
            intencion: 'Todos los agentes residentes, los de cualquier máquina.',
            partes: [
                { selector: enPlano('barra'), en: .92, nombre: 'la barra', prop: 'pantalla', intencion: 'releer; lo demás se hace en cada uno' },
            ],
        },
        {
            clave: 'quien', selector: ['nombre', 'estado', 'para', 'carga'].map(enPlano).join(', '), todas: true, nombre: 'quién es', pregunta: '¿qué está haciendo?',
            intencion: 'Su estado va a la derecha, siempre en el mismo lugar, para recorrerlos de una mirada.',
            partes: [
                { selector: enPlano('estado'), en: .5, nombre: 'qué hace', prop: 'x.atencion', intencion: 'trabajando, en espera, sin sesión, sin noticias' },
                { selector: enPlano('nombre'), en: .88, nombre: 'su presencia', prop: 'a.presencia', intencion: 'si está siempre o solo cuando se le pide' },
                { selector: enPlano('para'), en: .55, nombre: 'para qué es', prop: 'a.para', intencion: 'en una línea' },
                { selector: enPlano('carga'), en: .46, nombre: 'cuánto carga', prop: 'x.conversacion', intencion: 'lo que pesa su conversación y cuánto le queda para renovarla' },
            ],
        },
        {
            clave: 'hacer', selector: ['acciones', 'eliminar', 'encargos'].map(enPlano).join(', '), todas: true, nombre: 'lo suyo', pregunta: '¿qué le pido?',
            intencion: 'Lo que se le hace y lo que ya tiene.',
            partes: [
                { selector: enPlano('acciones'), en: .46, nombre: 'las acciones', prop: 'agente-…', intencion: 'encargarle algo, ir a su hilo, que empiece otra conversación' },
                { selector: enPlano('eliminar'), en: .3, nombre: 'eliminar', prop: 'boton()', intencion: 'apartado de las demás y en rojo; su carpeta queda guardada' },
                { selector: enPlano('encargos'), en: .2, nombre: 'sus encargos', prop: 'x.encargos', intencion: 'los abiertos se cancelan; los cerrados dicen qué resultó' },
            ],
        },
    ],
};
