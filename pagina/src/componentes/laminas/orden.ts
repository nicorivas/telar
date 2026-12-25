// La lámina del orden (componentes/orden.ts), con una manera puesta.

import { I } from '../../web/iconos';
import { orden } from '../orden';
import type { Lamina } from './comun';

export const LAMINA: Lamina = {
    funcion: 'orden()', piezas: ['orden', 'ord', 'de-orden'], ancho: '28ch', escala: 1.8,
    dibujo: () => `<div class="lm-regla">${orden({ grupo: 'muestra', activa: 'urgencia', opciones: [
        { clave: 'fecha', icono: I.fecha, ayuda: 'fecha' }, { clave: 'urgencia', icono: I.urgencia, ayuda: 'prioridad' },
        { clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre, alfabético' }] })}</div>`,
    secciones: [
        {
            clave: 'abre', selector: '.corte:first-child, .orden-padre', todas: true, nombre: 'abre', pregunta: '¿qué hacen los que siguen?',
            intencion: 'Ordenan. Lo dice el ícono que va primero, y por eso ninguno de los otros tiene que decirlo.',
            partes: [
                { selector: '.de-orden', n: 0, nombre: 'el corte', prop: 'CORTE_ORDEN', token: '--orden-linea', intencion: 'aparta el grupo de lo que tiene al lado, en su púrpura' },
                { selector: '.orden-padre', nombre: 'el padre', prop: '(siempre)', intencion: '«lo que sigue ordena»; no se aprieta' },
            ],
        },
        {
            clave: 'maneras', selector: '.ord', todas: true, nombre: 'las maneras', pregunta: '¿cuál va primero?',
            intencion: 'Una por celda. Rige una o ninguna; sin ninguna, la lista va como la da telar.',
            partes: [
                { selector: '.ord', n: 0, nombre: 'una manera', prop: 'opciones[0]', intencion: 'por qué se ordena; tenue hasta que el mouse llega' },
                { selector: '.ord.si', nombre: 'la que rige', prop: 'activa', token: '--titulo', intencion: 'la única con color; otro clic la suelta' },
                { nombre: 'el globo', prop: 'ayuda', intencion: 'lo que el ícono no alcanza a decir: «ordenar por nombre, alfabético»' },
            ],
        },
        {
            clave: 'cierra', selector: '.corte:last-child', nombre: 'cierra', pregunta: '¿hasta dónde llega?',
            intencion: 'Lo que viene después del corte ya no ordena.',
            partes: [{ selector: '.de-orden', n: 1, nombre: 'el corte', prop: 'CORTE_ORDEN', intencion: 'el mismo del principio' }],
        },
    ],
};
