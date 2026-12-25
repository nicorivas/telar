// Los tipos de la pantalla de proyectos (⚙ proyectos › tipos; `[dashboard.listas]`, telar.listas; web/listas.ts): una pestaña
// por tipo. Cada uno es una sección: en su cabecera, su nombre, cuántas unidades tiene, su ícono (un clic abre la grilla:
// web/elegir-icono.ts) y su ⋯ (el nombre, el lugar, borrarlo); abierta, cómo se muestra y las carpetas, con ✓ las que son suyas.
// Una carpeta es de un solo tipo: marcarla la saca del que la tenía. Una unidad que es la excepción lo dice en su documento, y
// se cambia en su detalle (el campo «tipo»), no aquí.
//
// Todo es un clic que se escribe al tiro en la raíz (`<raiz>/.telar/dashboard.toml`), y el servidor lo commitea y lo sube al
// rato: vale en todas las máquinas. Mientras no se toca nada, lo que se ve es lo que dicen los modos, la forma de antes; el
// primer cambio los deja escritos todos. Lo que un modo todavía dice está al final, para quitarlo.

import { esc } from '../../../estilo';
import * as cli from '../../../cli';
import { accion as accionHtml, item, type Accion } from '../../../componentes/item';
import { Plegado, seccion, secciones } from '../../../componentes/seccion';
import { siNo } from '../../../componentes/si-no';
import { elegirIcono } from '../../../web/elegir-icono';
import { C, I } from '../../../web/iconos';
import * as listas from '../../../web/listas';
import { enNavegador } from '../../../web/memoria';
import * as modos from '../../../web/modos';
import * as ui from '../../../web/ui';
import type { MensajeDia } from '../vista';
import type { FabricaParte } from './proyectos';

/** Las cuatro formas de mostrar un tipo, en palabras. */
const FORMAS: { forma: listas.Forma; texto: string; ayuda: string }[] = [
    { forma: 'proyectos', texto: 'por estado y plazo', ayuda: 'por cómo van, con su plazo y su avance; con su tabla a lo ancho' },
    { forma: 'negocios', texto: 'por etapa', ayuda: 'por cerrarse: cuáles están en propuesta o en negociación, con su monto' },
    { forma: 'iniciativas', texto: 'por programa', ayuda: 'agrupadas por su programa, con lo próximo de cada una' },
    { forma: 'productos', texto: 'como lo que se vende', ayuda: 'por su tipo de producto, con lo que lo usa, sus repositorios y sus ideas; con su tabla a lo ancho' },
];

type DeTipo = cli.JsonListas['listas'][number];

const cuantas = (n: number): string => (n === 1 ? '1 unidad' : `${n || 'sin'} unidades`);
const par = (...x: string[]): Record<string, string> => ({ valor: JSON.stringify(x) });

/** Una carpeta en un tipo: ✓ si es suya; si es de otro, dice de cuál. */
export function filaCarpeta(c: cli.JsonCarpetaLista, t: DeTipo, todos: readonly DeTipo[]): string {
    const si = c.lista === t.clave;
    const otro = si ? undefined : todos.find(x => x.clave === c.lista);
    const ayuda = [c.descripcion, `${cuantas(c.unidades)}${c.excepciones ? `; ${c.excepciones} ${c.excepciones === 1 ? 'dice' : 'dicen'} otro tipo en su documento` : ''}`,
        si ? `clic: la saca de «${t.nombre}», y sus unidades dejan de salir en la pantalla de proyectos`
            : `clic: pasa a «${t.nombre}»${otro ? ` (hoy es de «${otro.nombre}»)` : ''}`].filter(Boolean).join('\n');
    const va = par(c.ruta, si ? '' : t.clave);
    return item({ tituloHtml: siNo({ si, texto: c.ruta, accion: 'tipo-carpeta', valor: va.valor }), sufijo: [{ texto: c.nombre, tono: 'tenue' }], ayuda,
        meta: { texto: [otro ? `en ${otro.nombre}` : '', c.unidades ? String(c.unidades) : ''].filter(Boolean).join(' · ') }, accion: 'tipo-carpeta', datos: va });
}

/** Un tipo: su cabecera y, abierto, cómo se muestra y las carpetas. */
export function htmlTipo(d: cli.JsonListas, t: DeTipo, abierta: boolean): string {
    const forma = FORMAS.find(f => f.forma === t.forma) ?? FORMAS[0];
    return seccion({ clave: t.clave, titulo: t.nombre, cuenta: t.unidades, abierta, accion: 'tipo-abrir', datos: { valor: t.clave },
        ayuda: `la pestaña «${t.nombre}»: ${cuantas(t.unidades)}`,
        acciones: [{ accion: 'tipo-icono', icono: listas.iconoDeLista(t), ayuda: 'su ícono: elegir otro', datos: { valor: t.clave } },
            { accion: 'tipo-menu', icono: I.menu, ayuda: 'su nombre, su lugar, borrarlo', datos: { valor: t.clave } }],
        filas: () => item({ titulo: `se muestra ${forma.texto}`, inicio: [{ icono: I.lista, tono: 'tenue' }], ayuda: `${forma.ayuda}\nclic: elegir otra forma`,
            accion: 'tipo-forma', datos: { valor: t.clave } })
            // las que ningún perfil declara ya
            + d.perdidas.filter(p => p.lista === t.clave).map(p => item({ titulo: p.ruta, inicio: [{ icono: I.alerta, tono: 'peligro' }],
                sufijo: [{ texto: 'ningún perfil la declara ya', tono: 'peligro' }], clases: ['perdida'],
                fijas: [{ accion: 'tipo-carpeta', icono: I.cerrar, ayuda: 'sacarla del tipo', datos: par(p.ruta, '') }] })).join('')
            + d.carpetas.map(c => filaCarpeta(c, t, d.listas)).join('') });
}

/** Lo que los modos dicen de los proyectos, la forma de antes: qué es cada tipo (no se lee si están declarados) y por qué se
 *  agrupan las iniciativas (rige mientras no se elija aquí). */
const DE_ANTES = ['proyectos', 'negocios', 'iniciativas', 'agrupar_iniciativas', 'area'];
export const deLosModos = (): { modo: modos.Modo; clave: string }[] =>
    modos.lista().flatMap(modo => DE_ANTES.filter(k => (modo.propios ?? []).includes(k)).map(clave => ({ modo, clave })));

export const tiposDeProyectos: FabricaParte = ctx => {
    let leido: cli.JsonListas | undefined;
    let error = '';
    const plegado = new Plegado(() => enNavegador, 'telar.config.tipos');
    let escribiendo = false;

    /** Un cambio, de a uno: cada uno parte de lo que escribió el anterior. */
    const cambiar = async (pedido: () => cli.CambioListas, dice = ''): Promise<void> => {
        if (escribiendo) return;
        escribiendo = true;
        try {
            const r = await pedido();
            if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
            leido = r.datos;
            error = '';
            if (dice) void ui.estado(`telar: ${dice}`, 3000);
            if (ctx.seVe('tipos')) parte.pintar();
        } finally { escribiendo = false; }
    };

    const pedirNombre = async (titulo: string, valor = '', menos = ''): Promise<string | undefined> => (await ui.campo({
        titulo, valor, ayuda: 'es el nombre de su pestaña en la pantalla de proyectos', placeholder: 'cursos',
        validar: t => !t.trim() ? 'falta el nombre'
            : leido?.listas.some(x => x.clave !== menos && x.nombre.toLowerCase() === t.trim().toLowerCase()) ? 'ya hay un tipo con ese nombre' : undefined,
    }))?.trim();

    const borrar = async (t: DeTipo): Promise<void> => {
        const n = leido?.carpetas.filter(c => c.lista === t.clave).length ?? 0;
        const si = await ui.aviso(`¿Borrar el tipo «${t.nombre}»?`, 'Borrar', { destruye: true,
            detalle: n ? `${n === 1 ? 'Su carpeta queda' : `Sus ${n} carpetas quedan`} sin tipo: sus unidades dejan de salir en la pantalla de proyectos hasta que les des otro. Ningún documento cambia.`
                : 'No tiene carpetas.' });
        if (si === 'Borrar') await cambiar(() => cli.borrarLista(t.clave), `borrado el tipo «${t.nombre}»`);
    };

    const menuDe = async (d: cli.JsonListas, t: DeTipo, donde?: { x: number; y: number }): Promise<void> => {
        const i = d.listas.indexOf(t);
        const mover = (lugar: number) => cambiar(() => cli.cambiarLista(t.clave, { lugar }));
        const e = await ui.menu([
            { label: 'cambiarle el nombre', icono: I.renombrar, color: C.cambiar, hacer: async () => {
                const n = await pedirNombre(`renombrar «${t.nombre}»`, t.nombre, t.clave);
                if (n && n !== t.nombre) await cambiar(() => cli.cambiarLista(t.clave, { nombre: n }));
            } },
            ...i > 0 ? [{ label: 'su pestaña, un lugar antes', icono: I.subir, color: C.cambiar, hacer: () => mover(i - 1) }] : [],
            ...i < d.listas.length - 1 ? [{ label: 'su pestaña, un lugar después', icono: I.bajar, color: C.cambiar, hacer: () => mover(i + 1) }] : [],
            ...d.listas.length > 1 ? [{ label: 'borrarlo', description: 'sus carpetas quedan sin tipo', icono: I.descartar, color: C.quitar, hacer: () => borrar(t) }] : [],
        ], donde, t.nombre);
        await e?.hacer();
    };

    /** La línea de un modo, en palabras. */
    const deModo = ({ modo, clave }: ReturnType<typeof deLosModos>[number]): string => {
        const a = modos.ajustes().find(x => x.clave === clave);
        const quitar: Accion = { accion: 'tipo-de-modo', icono: I.descartar, peligro: true, ayuda: 'quitar esa línea del modo', datos: par(modo.clave, clave) };
        return item({ titulo: `${modo.nombre} · ${a?.nombre ?? clave}`, sufijo: [{ texto: String(modo.valores[clave] ?? ''), tono: 'tenue' }], inicio: [{ icono: modos.iconoDe(modo), tono: 'tenue' }],
            ayuda: clave === 'agrupar_iniciativas' ? 'rige mientras no elijas por qué se agrupan: ⚙ proyectos › columnas' : clave === 'area' ? 'ya ninguna pantalla lo usa'
                : leido?.declaradas ? 'ya no se lee: lo dicen los tipos de arriba' : 'se lee hasta el primer cambio de arriba', fijas: [quitar] });
    };

    const parte = {
        clave: 'tipos',
        nombre: 'tipos',
        icono: I.etiqueta,
        ayuda: 'las pestañas de la pantalla de proyectos: qué carpetas van en cada una, su ícono y cómo se muestran; valen en todas tus máquinas',
        fin: () => accionHtml({ accion: 'tipo-nuevo', icono: I.nuevo, ayuda: 'un tipo nuevo' }),
        async abrir(): Promise<void> {
            parte.pintar();
            await cli.insistir(async () => (await Promise.all([cli.listas(), modos.leer()]))[0], () => ctx.seVe('tipos'), r => {
                leido = r.datos ?? leido;
                error = cli.motivo(r);
                if (ctx.seVe('tipos')) parte.pintar();
            });
        },
        pintar(): void {
            const h: string[] = [];
            if (error) h.push(`<div class="fila falla">no se pudieron leer: ${esc(error)}</div>`);
            if (!leido) { ctx.pintar(error ? h : ['<div class="vacia">leyendo…</div>']); return; }
            const d = leido;
            if (!d.declaradas) h.push('<div class="vacia">hoy son los que dicen los modos; al primer cambio quedan escritos aquí</div>');
            const sin = d.carpetas.filter(c => !c.lista), viejas = deLosModos();
            h.push(secciones([
                ...d.listas.map((t, i) => htmlTipo(d, t, plegado.abierta(t.clave, i === 0))),
                // un tipo no puede llamarse así por dentro (su clave es de letras, números y guiones)
                sin.length ? seccion({ clave: ':sin', titulo: 'sin tipo', cuenta: sin.length, abierta: plegado.abierta(':sin', true), accion: 'tipo-abrir', datos: { valor: ':sin' },
                    ayuda: 'carpetas cuyas unidades no salen en la pantalla de proyectos',
                    filas: () => sin.map(c => item({ titulo: c.ruta, sufijo: [{ texto: c.nombre, tono: 'tenue' }], meta: { texto: c.unidades ? String(c.unidades) : '' }, inicio: [{ icono: I.carpeta, tono: 'tenue' }],
                        ayuda: [c.descripcion, 'clic: darle un tipo'].filter(Boolean).join('\n'), accion: 'tipo-dar', datos: { valor: c.ruta } })).join('') }) : '',
                viejas.length ? seccion({ clave: ':modos', titulo: 'lo que todavía dicen los modos', cuenta: viejas.length, abierta: plegado.abierta(':modos', false), accion: 'tipo-abrir',
                    datos: { valor: ':modos' }, ayuda: 'la forma de antes de decir qué es cada tipo', filas: () => viejas.map(deModo).join('') }) : '',
            ]));
            ctx.pintar(h);
        },
        async accion(nombre: string, valor: string, m?: MensajeDia): Promise<boolean> {
            if (!nombre.startsWith('tipo-')) return false;
            if (nombre === 'tipo-abrir') { plegado.alternar(valor); parte.pintar(); return true; }
            if (nombre === 'tipo-nuevo') {
                const n = await pedirNombre('tipo nuevo');
                if (n) await cambiar(async () => {
                    const r = await cli.crearLista(n);
                    // el nuevo, abierto: le faltan sus carpetas
                    if (r.datos?.clave && !plegado.abierta(r.datos.clave, false)) plegado.alternar(r.datos.clave);
                    return r;
                }, `tipo «${n}»: marca sus carpetas`);
                return true;
            }
            if (nombre === 'tipo-carpeta') {
                const [ruta, lista] = JSON.parse(valor) as [string, string];
                await cambiar(() => cli.ponerCarpeta(ruta, lista));
                return true;
            }
            if (nombre === 'tipo-de-modo') {
                const [modo, clave] = JSON.parse(valor) as [string, string];
                if (await ui.aviso(`¿Quitar «${clave}» del modo «${modo}»?`, 'Quitar', { destruye: true, detalle: 'Se borra esa línea de la configuración de esta máquina.' }) !== 'Quitar') return true;
                const r = await cli.ajustarModo(modo, { [clave]: null });
                if (r.datos) modos.recibir(r.datos.modos);
                else void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`);
                if (ctx.seVe('tipos')) parte.pintar();
                return true;
            }
            const d = leido;
            if (!d) return true;
            if (nombre === 'tipo-dar') {
                const e = await ui.menu(d.listas.map(t => ({ label: t.nombre, icono: listas.iconoDeLista(t), clave: t.clave })), m?.donde, valor);
                if (e) await cambiar(() => cli.ponerCarpeta(valor, e.clave));
                return true;
            }
            const t = d.listas.find(x => x.clave === valor);
            if (!t) return true;
            if (nombre === 'tipo-icono') {
                const icono = await elegirIcono({ titulo: `el ícono de «${t.nombre}»`, elegido: t.icono });
                if (icono && icono !== t.icono) await cambiar(() => cli.cambiarLista(t.clave, { icono }));
            } else if (nombre === 'tipo-forma') {
                const e = await ui.menu(FORMAS.map(f => ({ label: f.texto, description: f.ayuda, forma: f.forma, ...f.forma === t.forma ? { marcada: true } : {} })), m?.donde, `cómo se muestra «${t.nombre}»`);
                if (e && e.forma !== t.forma) await cambiar(() => cli.cambiarLista(t.clave, { forma: e.forma }));
            } else if (nombre === 'tipo-menu') await menuDe(d, t, m?.donde);
            return true;
        },
    };
    return parte;
};
