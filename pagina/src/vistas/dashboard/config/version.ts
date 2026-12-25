// La versión de telar: la que corre, la última en PyPI y cuándo se preguntó; «buscar ahora» le pregunta a PyPI sin
// esperar la hora, e «instalar» hace lo mismo que el aviso de arriba (web/version.ts). Para una instalación que no
// se actualiza desde aquí (la del repositorio), qué hacer a mano. Y cómo le fue a la última actualización.

import type * as cli from '../../../cli';
import { pieBotones } from '../../../componentes/boton';
import { circulo } from '../../../componentes/circulo';
import { item } from '../../../componentes/item';
import { esc, fechaCorta } from '../../../estilo';
import { I } from '../../../web/iconos';
import * as version from '../../../web/version';
import { grupo } from './grupos';
import { falla, nota, type FabricaSeccion } from './seccion';

const COMO: Record<string, string> = {
    uv: 'instalado con uv tool: se actualiza desde aquí',
    repo: 'instalado desde el repositorio (editable): se actualiza con git pull',
    otro: 'instalado con pip u otra cosa: se actualiza a mano',
};

export const versionSeccion: FabricaSeccion = ctx => {
    let buscando = false;

    const buscar = async (forzar: boolean) => {
        buscando = forzar;
        if (ctx.seVe('version')) seccion.pintar();
        await version.revisar(forzar);
        buscando = false;
        if (ctx.seVe('version')) seccion.pintar();
    };

    const corta = (t: number) => fechaCorta(new Date(t * 1000).toISOString());

    /** Cómo le fue a la última actualización. */
    const progreso = (p: cli.JsonProgreso): string => {
        const cuando = p.hasta ?? p.desde;
        return grupo({ clave: 'version:ultima', titulo: 'la última actualización', ayuda: 'cómo le fue, y lo que dijo', filas: () =>
            item({ titulo: p.version ?? '', inicio: [null], sufijo: [{ texto: p.estado ?? '', tono: 'tenue' }], ...cuando ? { meta: { texto: corta(cuando) } } : {} })
            + falla(p.error ?? '').join('') + (p.log ? `<pre class="config-nota config-log">${esc(p.log)}</pre>` : '') });
    };

    const seccion = {
        clave: 'version',
        nombre: 'versión',
        ayuda: 'qué versión de telar corre, si hay una nueva, y buscar o instalar',
        abrir: () => buscar(false),
        pintar(): void {
            const v = version.lo();
            const h: string[] = [];
            if (!v) h.push(nota(buscando ? 'preguntando…' : 'no sé todavía'));
            else {
                h.push(item({ titulo: `corre la ${v.corre}`, inicio: [null], sufijo: [{ texto: COMO[v.como] ?? v.como, tono: 'tenue' }] }),
                    item({ titulo: v.hay_nueva ? `hay una nueva: la ${v.ultima}` : v.ultima ? 'está al día' : 'no sé cuál es la última', inicio: [null],
                        ...v.ultima ? { sufijo: [{ texto: `la última en PyPI es la ${v.ultima}`, tono: 'tenue' as const }] } : {},
                        ...v.consultado ? { meta: { texto: corta(v.consultado), ayuda: 'cuándo se preguntó' } } : {} }),
                    ...falla(v.error ?? ''));
                if (v.hay_nueva && v.notas) h.push(nota(`<a href="${esc(v.notas)}" target="_blank" rel="noopener">qué trae la ${esc(v.ultima)}</a>`));
                if (v.hay_nueva && !v.puede && v.a_mano) h.push(nota(esc(v.a_mano)));
            }
            h.push(pieBotones([
                ...v?.puede ? [{ texto: `instalar la ${v.ultima}`, accion: 'version-instalar', icono: I.actualizar, ayuda: 'instalarla y reiniciar el servicio' }] : [],
                { texto: 'buscar ahora', accion: 'version-buscar', icono: I.releer, ayuda: 'preguntarle a PyPI ahora, sin esperar la hora',
                    ...buscando ? { enCurso: circulo({ tam: 'chico', mov: 'gira' }) } : {} },
            ]));
            if (v?.progreso?.estado) h.push(progreso(v.progreso));
            ctx.pintar(h);
        },
        async accion(accion: string): Promise<boolean> {
            if (accion === 'version-buscar') { await buscar(true); return true; }
            if (accion === 'version-instalar') { await version.actualizar(); return true; }
            return false;
        },
    };
    return seccion;
};
