// La lámina de la sección de lista (componentes/seccion.ts). No es un elemento sino varios hermanos: `lamina-entero` los junta.

import { I } from '../../web/iconos';
import * as S from '../senales';
import { item } from '../item';
import { seccion, submenu, type PropsSeccion } from '../seccion';
import type { Lamina, Seccion } from './comun';

const SECCIONES: Seccion[] = [
    {
        clave: 'cabecera', selector: '.item.cabecera', nombre: 'cabecera', pregunta: '¿qué grupo es y qué le hago?',
        intencion: 'Un ítem en la tinta de las cabeceras. Un clic en toda la fila abre o pliega la sección, y así queda: se recuerda como la '
            + 'dejó la persona, también al recargar. Plegada, es lo único que se ve del grupo.',
        partes: [
            { selector: '.item.cabecera .item-ranura', nombre: 'flecha', prop: 'abierta', intencion: 'si está abierta o plegada' },
            { selector: '.item.cabecera .item-titulo', nombre: 'título', prop: 'titulo', intencion: 'como se escribe: las mayúsculas las pone el tema' },
            { selector: '.item.cabecera .item-sufijo', nombre: 'cuenta', prop: 'cuenta', intencion: 'cuántas cosas tiene, tenue; en cero, nada' },
            { selector: '.item.cabecera .item-accion', n: 0, nombre: 'acciones', prop: 'acciones', intencion: 'lo que se hace con el grupo, siempre a la vista' },
            { selector: '.item.cabecera .item-accion', n: 1, nombre: 'nuevo', prop: 'nuevo', intencion: 'el «+», al último: en la misma columna en todas' },
        ],
    },
    {
        clave: 'herramientas', selector: '.herram', nombre: 'herramientas', pregunta: '¿cómo encuentro una?',
        intencion: 'La barra del buscador, con su línea abajo de borde a borde. Es opcional: un grupo corto no la lleva. Con ella viene la fila '
            + '«nada calza», oculta hasta que el filtro no deja nada.',
        partes: [
            { selector: '.herram .buscador', nombre: 'buscador', prop: 'herramientas.placeholder', intencion: 'filtra las filas del grupo, también las de sus submenús' },
            { selector: '.herram .orden', nombre: 'orden', prop: 'herramientas.orden', intencion: 'también el de sus submenús' },
            { selector: '.herram .extra-de-muestra', nombre: 'extra', prop: 'herramientas.extra', intencion: 'lo que sume la lista' },
        ],
    },
    {
        clave: 'filas', selector: '.item:not(.cabecera)', todas: true, nombre: 'filas', pregunta: '¿qué hay?',
        intencion: 'Ítems, en una sola grilla; al final puede venir un submenú, que es una fila más. Sin ninguna, la fila que lo dice. Solo se '
            + 'arman si la sección está abierta.',
        partes: [
            { selector: '.item:not(.cabecera)', n: 0, nombre: 'fila', prop: 'filas()', intencion: 'un ítem; si no hay ninguna, el de `vacia`' },
            { selector: '.item.submenu', nombre: 'submenú', prop: 'submenu()', intencion: 'una sección adentro, con su propio plegado' },
        ],
    },
];

/** El ejemplo de la lámina: con todo lo que puede tener. Las filas son de mentira. */
const EJEMPLO: Omit<PropsSeccion, 'filas'> = {
    clave: 'ejemplo', titulo: 'hilos', cuenta: 2, ayuda: 'los hilos abiertos', abierta: true,
    acciones: [{ accion: 'cmd', id: 'lista', icono: I.lista, ayuda: 'verlos todos' }],
    nuevo: { accion: 'cmd', id: 'nuevo', icono: I.nuevo, ayuda: 'hilo nuevo' },
    herramientas: { grupo: 'muestra', placeholder: 'hilos', ayuda: 'buscar por nombre',
        orden: { activa: 'nombre', opciones: [{ clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre' }, { clave: 'reciente', icono: I.reloj, ayuda: 'reciente' }] },
        extra: `<span class="ord i extra-de-muestra">${I.maquinas}</span>` },
};

export const LAMINA: Lamina = {
    funcion: 'seccion()', apiladas: true, secciones: SECCIONES,
    dibujo: () => `<div class="lamina-entero">${seccion({ ...EJEMPLO,
        filas: () => item({ inicio: [S.prioridad(1), S.atencion('trabajando'), null], titulo: 'faro', meta: { texto: '3m' } })
            + submenu({ clave: 'archivo', titulo: 'archivo', cuenta: 4, ayuda: 'los archivados', abierta: false, filas: () => '' }) })}</div>`,
    piezas: ['cabecera', 'herram', 'buscador', 'orden', 'submenu'], ajenas: ['buscador-', 'orden-'],
};
