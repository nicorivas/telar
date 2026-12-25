// La lámina de los filtros (componentes/filtros.ts): un grupo a la vista, uno plegado y uno de íconos.

import { I } from '../../web/iconos';
import { filtros } from '../filtros';
import type { Lamina } from './comun';

const grupo = (clave: string): string => `.filtros-grupo[data-grupo="${clave}"]`;

export const LAMINA: Lamina = {
    funcion: 'filtros()', piezas: ['filtros', 'plegado', 'con-icono'], ancho: '80ch', escala: 1.4,
    dibujo: () => filtros({ grupos: [
        { clave: 'cuando', nombre: 'cuándo', activa: 'vencidas', siempre: 'todas', opciones: [
            { clave: 'todas', nombre: 'todas', cuenta: 48 }, { clave: 'vencidas', nombre: 'vencidas', cuenta: 6 }, { clave: 'hoy', nombre: 'hoy', cuenta: 0 }] },
        { clave: 'area', nombre: 'área', activa: 'taller', plegado: true, opciones: [
            { clave: '', nombre: 'todas', cuenta: 6 }, { clave: 'taller', nombre: 'taller', cuenta: 4 }] },
        { clave: 'quien', nombre: 'de quién', activa: '', plegado: true, opciones: [{ clave: 'mias', nombre: 'mías', cuenta: 5 }] },
        { clave: 'ver', nombre: 'ver', activa: '', opciones: [
            { clave: 'cerradas', nombre: 'cerradas', cuenta: 12, icono: I.hecha, tinta: 'verde', ayuda: 'ver también las cerradas' }] }] }),
    secciones: [
        {
            clave: 'vista', selector: grupo('cuando'), nombre: 'a la vista', pregunta: '¿qué filas quiero ver?',
            intencion: 'Lo que se cambia seguido. Todas sus opciones están puestas, y elegir otra es un clic.',
            partes: [
                { selector: '.filtros-padre', nombre: 'el padre', prop: '(siempre)', intencion: '«lo que sigue filtra»; no se aprieta' },
                { selector: `${grupo('cuando')} .filtros-op-nombre`, n: 0, nombre: 'la opción', prop: 'opciones[0].nombre', intencion: 'qué filas deja, en una palabra' },
                { selector: `${grupo('cuando')} .filtros-cuenta`, n: 0, nombre: 'la cuenta', prop: 'cuenta', intencion: 'cuántas quedarían, con lo demás que ya está filtrado' },
                { selector: `${grupo('cuando')} .filtros-op.si`, nombre: 'la que rige', prop: 'activa', intencion: 'en el acento; otro clic la suelta' },
                { selector: `${grupo('cuando')} .filtros-op.cero`, nombre: 'en cero', prop: 'cuenta: 0', intencion: 'apagada: no dejaría ninguna' },
            ],
        },
        {
            clave: 'plegado', selector: '.filtros-grupo.plegado', todas: true, nombre: 'plegado', pregunta: '¿y lo que elijo una vez?',
            intencion: 'Muestra solo lo que rige. Sin nada elegido, dice el nombre del grupo. Un clic en cualquier parte abre el menú.',
            partes: [
                { selector: '.plegado .filtros-op.si', nombre: 'lo que rige', prop: 'plegado, activa', intencion: 'una lista filtrada siempre dice por qué' },
                { selector: '.filtros-abrir', nombre: 'el ⌄', prop: 'plegado', intencion: 'hay más opciones, en un menú' },
                { selector: `${grupo('quien')} .filtros-nombre`, nombre: 'el nombre', prop: 'nombre', intencion: 'lo que dice el grupo cuando no rige ninguna' },
            ],
        },
        {
            clave: 'iconos', selector: grupo('ver'), nombre: 'de ícono', pregunta: '¿y si no caben las palabras?',
            intencion: 'Solo si el ícono se entiende sin la palabra. Si no, en palabras o plegado.',
            partes: [
                { selector: '.filtros-op.con-icono', en: .25, nombre: 'el ícono', prop: 'icono, tinta', intencion: 'reemplaza a la palabra, que va en el globo' },
                { selector: '.filtros > .filtros-grupo:last-child', en: 0, nombre: 'el aire', prop: '(siempre)', intencion: 'separa un grupo de otro; si no cabe, baja el grupo entero' },
            ],
        },
    ],
};
