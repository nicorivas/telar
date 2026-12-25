// La muestra de la tabla que corre de lado (componentes/tabla.ts), para su lámina y el catálogo: datos inventados.

import { esc } from '../estilo';
import { I } from '../web/iconos';
import { encabezado, type ColumnaEncabezado } from './encabezado';
import { item } from './item';
import { seccion } from './seccion';
import { tabla } from './tabla';

const COLUMNAS: (ColumnaEncabezado & { dice: string[] })[] = [
    { clave: 'estado', nombre: 'estado', ancho: '12ch', dice: ['en ejecución', 'en ejecución', 'por partir'] },
    { clave: 'responsable', nombre: 'responsable', ancho: '12ch', dice: ['Ana Rivas', 'Luis Soto', 'Eva Mora'] },
    { clave: 'plazo', nombre: 'plazo', ancho: '8ch', dice: ['→ 4-dic', '→ 9-ene', ''] },
    { clave: 'area', nombre: 'área', ancho: '8ch', dice: ['Norte', 'Huerto', 'Sur'] },
];
const NOMBRES = ['Faro de la costa', 'Molino', 'Bodega del puerto, segunda etapa'];

/** Una lista en su marco, con sus últimas `n` columnas (todas: no caben en la de muestra). */
export function MUESTRA_TABLA(n = COLUMNAS.length): string {
    const cols = COLUMNAS.slice(-n);
    const fila = (i: number) => item({ inicio: [{ icono: I.etapa, tono: 'tenue' }], titulo: NOMBRES[i],
        meta: { html: cols.map(c => `<span class="cat-enc-celda" style="width: ${c.ancho}">${esc(c.dice[i])}</span>`).join('') },
        menu: { accion: 'x', icono: I.menu, ayuda: 'acciones' } });
    return tabla({ clave: 'muestra', forma: 'item', ranuras: 1,
        filas: encabezado({ forma: 'item', ranuras: 1, titulo: { clave: 'nombre', nombre: 'proyecto' }, columnas: cols })
            + seccion({ clave: 'muestra', titulo: 'proyectos', cuenta: 3, ayuda: 'los proyectos', abierta: true, filas: () => NOMBRES.map((_, i) => fila(i)).join('') }) });
}
