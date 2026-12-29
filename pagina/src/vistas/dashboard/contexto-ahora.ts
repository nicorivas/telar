// Lo que Ahora de táctica muestra desplegada de un bloque, y que hay que leer: su proyecto (el que dice el plan; el de
// una reunión, como lo deduce `POST /reunion`; o el que nombra el título), su «## Estado» y sus pendientes, y en una
// reunión la última preparación y lo que la minuta anterior dejó «para la próxima». Era de la pestaña «ahora», que se
// fue el 3-dic-2026 (docs/propuestas/orden-por-modos.md, paso 2): lo dibuja componentes/tactica.ts (`DetalleAhora`) con lo
// que arma vistas/dashboard/tactica.ts (`detalleAhora`).
//
// Arriba, lo que se prueba en Node (npm run prueba:componentes); abajo, `cargarContexto`, que lee el disco y la API.

import * as ui from '../../web/ui';
import * as cli from '../../cli';
import { disco } from '../../disco';
import { esc, normalizar } from '../../estilo';
import { modelo } from '../../modelo';
import * as rutas from '../../rutas';
import type { Pendiente } from './dia';
import { claseDe } from './clases';
import type { EventoCal } from './eventos';
import { esProducto } from './proyectos';
import type { Tablero } from './pantalla';

/** Lo leído de un bloque: lo que Ahora muestra desplegada además de lo que ya da el plan. */
export interface ContextoAhora {
    proyecto?: { nombre: string; ruta: string };
    /** el «## Estado» del README, ya en html; "" si no tiene */
    estado: string;
    pendientes: Pendiente[];
    preparacion?: { ruta: string; html: string };
    /** de la minuta anterior, lo que dejó «para la próxima preparación» */
    minuta?: { ruta: string; html: string };
    /** si el proyecto de una reunión no se pudo deducir */
    sinProyecto?: string;
}

/** El proyecto de un bloque propio sin `proyecto` en el plan: el que nombra su título por el cliente
 *  («Comercial: Acme 2.0» → el de Acme). Si dos calzan, ninguno. */
export function proyectoDelTitulo(titulo: string, proyectos: cli.JsonProyecto[]): string {
    const t = ` ${normalizar(titulo.replace(/^[^:]*:\s*/, ''))} `;
    const calzan = proyectos.filter(p => !/cerrad/i.test(p.arquetipo) && p.cliente && p.cliente.length >= 4
        && t.includes(` ${normalizar(p.cliente)} `));
    // con varios del mismo cliente, el que tiene hilo, y si no, el tocado más recientemente
    calzan.sort((a, b) => Number(!!b.hilo) - Number(!!a.hilo) || (b.modificado ?? '').localeCompare(a.modificado ?? ''));
    return calzan[0]?.ruta ?? '';
}

/** Lo de una sección «Para la próxima preparación» (o «para la próxima») de una minuta, en markdown. */
export function paraLaProxima(md: string): string {
    const lineas = md.split('\n');
    const i = lineas.findIndex(l => /^#{2,4}\s+.*para la pr[oó]xima/i.test(l));
    if (i < 0) return '';
    const nivel = (lineas[i].match(/^#+/) ?? ['##'])[0].length;
    const fin = lineas.findIndex((l, k) => k > i && new RegExp(`^#{1,${nivel}}\\s`).test(l));
    return lineas.slice(i + 1, fin < 0 ? undefined : fin).join('\n').trim();
}

/** El «## Estado» de un README (no el «## Estado PMO»), en markdown; "" si no tiene. */
export function estadoDe(md: string): string {
    const lineas = md.split('\n');
    const i = lineas.findIndex(l => /^##\s+Estado\s*$/.test(l));
    if (i < 0) return '';
    const fin = lineas.findIndex((l, k) => k > i && /^##?\s/.test(l));
    return lineas.slice(i + 1, fin < 0 ? undefined : fin).join('\n').trim().slice(0, 1500);
}

const markdown = async (texto: string): Promise<string> => {
    try { return await ui.markdown(texto) ?? ''; } catch { return esc(texto); }
};

/** El .md más reciente de una carpeta (hasta tres niveles) que cumple `elegir`, prefiriendo los que comparten alguna
 *  palabra con el título de la reunión (su serie) sobre los demás. */
async function masReciente(carpeta: string, elegir: (nombre: string, ruta: string) => boolean, titulo: string,
    ademas: (ruta: string) => Promise<boolean> = async () => true): Promise<string> {
    const hallados = (await disco().buscarMd(carpeta, 3)).filter(h => elegir(rutas.nombre(h.ruta), h.ruta));
    const palabras = normalizar(titulo).split(/\s+/).filter(w => w.length > 3);
    const deLaSerie = (r: string) => palabras.some(w => normalizar(rutas.nombre(r)).includes(w));
    hallados.sort((a, b) => Number(deLaSerie(b.ruta)) - Number(deLaSerie(a.ruta)) || b.mtime - a.mtime);
    for (const h of hallados) if (await ademas(h.ruta)) return h.ruta;
    return '';
}

/** Leer lo de un bloque: su proyecto (el del plan; el de la reunión, como lo deduce `POST /reunion`; o el que nombra el
 *  título), su Estado y sus pendientes, y en una reunión la última preparación y lo que la minuta anterior dejó para la
 *  próxima. Lo que no se pudo leer no está: el bloque y lo que dice el plan igual se ven. */
export async function cargarContexto(e: EventoCal, t: Tablero): Promise<ContextoAhora> {
    const clase = claseDe(e);
    const p = (e.plan ?? {}) as Record<string, unknown>;
    const ctx: ContextoAhora = { estado: '', pendientes: [] };
    try {
        await Promise.all([t.proyectos.asegurar(), t.proyectos.asegurarPendientes()]);
        let ruta = String(p.proyecto ?? '');
        if (!ruta && clase === 'reunion' && !e.soloPlan) {
            const hm = new Date(e.inicio).toTimeString().slice(0, 5);
            const r = await cli.reunion(e.titulo, hm, e.url, e.id, { asistentes: e.asistentes, preguntar: true, donde: true });
            if (r.datos?.destino && r.datos.destino !== 'gestion') ruta = r.datos.destino;
            else ctx.sinProyecto = r.datos?.candidatos?.length
                ? `no sé de qué proyecto es: quizás ${r.datos.candidatos.slice(0, 3).map(c => c.nombre).join(', ')}`
                : 'no sé de qué proyecto es esta reunión';
        }
        const lista = t.proyectos.lista;
        if (!ruta && clase !== 'reunion' && lista) ruta = proyectoDelTitulo(e.titulo, lista.filter(x => !esProducto(x)));
        const proyecto = lista?.find(x => x.ruta === ruta);
        if (!proyecto) return ctx;
        ctx.proyecto = { nombre: proyecto.nombre, ruta: proyecto.ruta };
        ctx.pendientes = [...t.proyectos.pendientesDe(proyecto.ruta) ?? [], ...t.proyectos.proximasDe(proyecto.ruta)];
        if (!modelo.raiz) return ctx;
        const carpeta = rutas.unir(modelo.raiz, proyecto.ruta);
        const readme = await disco().leer(rutas.unir(carpeta, 'README.md'));
        const est = readme !== undefined ? estadoDe(readme) : '';
        if (est) ctx.estado = await markdown(est);
        if (clase === 'reunion') {
            const prep = await masReciente(carpeta, n => /preparaci[oó]n/i.test(n), e.titulo);
            const textoPrep = prep ? await disco().leer(prep) : undefined;
            if (prep && textoPrep !== undefined) ctx.preparacion = { ruta: rutas.relativa(modelo.raiz, prep), html: await markdown(textoPrep.slice(0, 12000)) };
            const leidas = new Map<string, string>();
            const minuta = await masReciente(carpeta, (n, r) => /minuta/i.test(n) || (/\/reuniones\//.test(r) && !/preparaci/i.test(n)), e.titulo,
                async f => { const x = await disco().leer(f) ?? ''; leidas.set(f, x); return !!paraLaProxima(x); });
            if (minuta) ctx.minuta = { ruta: rutas.relativa(modelo.raiz, minuta), html: await markdown(paraLaProxima(leidas.get(minuta) ?? '')) };
        }
    } catch { /* sin contexto: el bloque y lo que dice el plan igual se ven */ }
    return ctx;
}
