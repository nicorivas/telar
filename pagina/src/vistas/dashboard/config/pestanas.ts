// Las pestañas del dashboard (las filas del grupo DASHBOARD de la barra): cuáles se ven y en qué orden, con ✓ para
// mostrar u ocultar y ↑ ↓ para mover (en el teléfono, en su ⋯). Se guarda en `[dashboard]` (`telar config --pestanas`). Vale para todos los modos:
// una oculta aquí no se ve en ninguno, y este es el orden de un modo que las ve todas. Cuáles ve cada modo lo dice su
// fila en ⚙ modos (`filas`, web/modos-pestanas.ts), y un modo que nombra las suyas las muestra en su orden.

import * as cli from '../../../cli';
import { item, type Accion } from '../../../componentes/item';
import { siNo } from '../../../componentes/si-no';
import { C, I } from '../../../web/iconos';
import { elegidas } from '../../../web/modos-pestanas';
import * as ui from '../../../web/ui';
import { ordenarPestanas } from '../orden-pestanas';
import type { MensajeDia } from '../vista';
import { falla, nota, type Contexto, type FabricaSeccion } from './seccion';

/** Las pestañas que hay, en el orden de ⚙ pestañas (`[dashboard] orden`), con su nombre y si ⚙ pestañas la oculta. */
export function pestanasEnOrden(ctx: Contexto): { clave: string; nombre: string; oculta: boolean }[] {
    const { orden, ocultas } = ctx.dashboard.orden();
    return ordenarPestanas(ctx.dashboard.pestanas(), x => x.clave, orden).map(p => ({ ...p, oculta: ocultas.includes(p.clave) }));
}

/** Los nombres de unas pestañas, como se muestran («todas», si son todas). */
export function decirPestanas(valor: unknown, hay: readonly { clave: string; nombre: string }[]): string {
    const e = elegidas(valor);
    if (!e) return 'todas';
    return e.map(k => hay.find(x => x.clave === k)?.nombre ?? k).join(', ');
}

export const pestanas: FabricaSeccion = ctx => {
    let aviso = '';
    // el mismo orden de la barra (orden-pestanas.ts): lo que no se nombra, donde la barra lo pone
    const enOrden = () => ordenarPestanas(ctx.dashboard.pestanas(), x => x.clave, ctx.dashboard.orden().orden);

    /** Mostrar u ocultar una, o moverla un lugar, y guardarlo. */
    const cambiar = async (como: string, clave: string) => {
        const orden = enOrden().map(x => x.clave);
        let ocultas = [...ctx.dashboard.orden().ocultas];
        const i = orden.indexOf(clave);
        if (i < 0) return;
        if (como === 'ver') ocultas = ocultas.includes(clave) ? ocultas.filter(x => x !== clave) : [...ocultas, clave];
        else {
            const j = i + (como === 'subir' ? -1 : 1);
            if (j < 0 || j >= orden.length) return;
            [orden[i], orden[j]] = [orden[j], orden[i]];
        }
        const r = await cli.configPestanas(orden.map(c => (ocultas.includes(c) ? '-' : '') + c).join(','));
        aviso = r.datos ? '' : (r.error ?? 'no pude guardar las pestañas');
        if (r.datos) ctx.dashboard.usarOrden(r.datos.dashboard);
        seccion.pintar();
    };

    const seccion = {
        clave: 'pestanas',
        nombre: 'pestañas',
        ayuda: 'cuáles se ven en la barra y en qué orden; las de un módulo nuevo aparecen solas',
        abrir: async () => seccion.pintar(),
        pintar(): void {
            const ocultas = ctx.dashboard.orden().ocultas;
            const deModulo = new Set((ctx.config()?.modulos ?? []).map(m => `bloque:${m.nombre}`));
            const todas = enOrden();
            const hacer = (accion: string, valor: string, icono: string, ayuda: string): Accion => ({ accion, icono, ayuda, datos: { valor } });
            const h = [...falla(aviso), ...todas.map(({ clave, nombre }, i) => {
                const si = !ocultas.includes(clave);
                return item({ tituloHtml: siNo({ si, texto: nombre, accion: 'pest-ver', valor: clave }), accion: 'pest-ver', datos: { valor: clave },
                    ayuda: si ? 'clic: ocultarla en todos los modos; su tecla sigue respondiendo' : 'clic: mostrarla', apagada: !si,
                    ...deModulo.has(clave) ? { sufijo: [{ texto: 'de un módulo', tono: 'tenue' as const }] } : {},
                    acciones: [...i > 0 ? [hacer('pest-subir', clave, I.subir, 'un lugar antes')] : [],
                        ...i < todas.length - 1 ? [hacer('pest-bajar', clave, I.bajar, 'un lugar después')] : []],
                    menu: hacer('pest-menu', clave, I.menu, 'moverla u ocultarla') });
            })];
            // cómo se combina con los modos: aquí, el orden y lo que no se ve en ninguno; en ⚙ modos, cuáles ve cada uno
            h.push(nota('Vale para todos los modos: una oculta aquí no se ve en ninguno, pero su tecla sigue respondiendo. El orden es el de un modo que '
                + 'las ve todas. Cuáles ve cada modo se elige en <a data-accion="config" data-valor="modos">⚙ modos</a>.'));
            ctx.pintar(h);
        },
        async accion(accion: string, valor: string, m?: MensajeDia): Promise<boolean> {
            if (!accion.startsWith('pest-') || !valor) return false;
            if (accion === 'pest-menu') {
                const todas = enOrden(), i = todas.findIndex(x => x.clave === valor), si = !ctx.dashboard.orden().ocultas.includes(valor);
                const e = await ui.menu([
                    ...i > 0 ? [{ label: 'un lugar antes', icono: I.subir, color: C.cambiar, como: 'subir' }] : [],
                    ...i < todas.length - 1 ? [{ label: 'un lugar después', icono: I.bajar, color: C.cambiar, como: 'bajar' }] : [],
                    { label: si ? 'ocultarla' : 'mostrarla', icono: si ? I.privado : I.ver, color: C.cambiar, como: 'ver' },
                ], m?.donde, todas[i]?.nombre ?? '');
                if (e) await cambiar(e.como, valor);
                return true;
            }
            await cambiar(accion.slice(5), valor);
            return true;
        },
    };
    return seccion;
};
