// La hoja «contexto» de la barra de la derecha (#lado, web/lado.ts): lo que carga el contexto del hilo que se ve
// (`GET /contexto`, docs/contratos.md «telar hilo contexto»), y lo que dice cada cosa. Para ver cuánto pesan los archivos
// generales —los que todo hilo carga sin pedirlos: los CLAUDE.md, la memoria, los hooks, la lista de skills, los MCP—
// contra lo que el hilo leyó para su trabajo, decidir qué recortar en lo general, y leer qué vio el modelo.
//
//   ┌ hoja «contexto» ──────────────────────────────────────┐
//   │ 84 k tokens ahora · desde la compactación de las 12:10 │  el resumen: el total y desde cuándo
//   │ ▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇▇ │  sus partes (componentes/partes.ts)
//   │ [todo] [CLAUDE.md 3 k] [memoria 2 k] [hooks] [⋯]       │  una pestaña por clase de cosa (componentes/pestanas.ts)
//   │ …                                                      │  lo de la pestaña abierta
//   └────────────────────────────────────────────────────────┘
//
// · «todo»: una fila por grupo (un submenú que se pliega), con cuántas cosas y cuánto pesan; abierto, cada cosa con su
//   ruta, su tamaño y cuántas veces entró, y un clic en una que es un archivo la abre en el visor. Lo que una
//   compactación ya resumió va aparte, tenue.
// · las demás, una por clase de cosa (`PESTANAS`: los CLAUDE.md, la memoria, los hooks, la lista de skills, los MCP, el
//   estado de git, las skills usadas, lo leído, los mensajes de otros hilos, lo de Claude Code y la conversación), con su
//   ícono y su peso. Si la clase tiene una sola cosa (el índice de la memoria, la lista de skills), su texto directo; si
//   tiene varias, una fila por cosa que se despliega con su texto (y un archivo, además, se abre en el visor).
// · el texto es el que el modelo vio, no el archivo como está hoy: lo trae `GET /contexto/pieza` al abrirlo, de a 20 000
//   caracteres («traer más» sigue). El resumen no lo lleva: cada cosa dice dónde está (`piezas`). Lo que no está en la
//   conversación (los esquemas de las herramientas, lo deducido) lo dice: «sin contenido disponible», con por qué.
//
// Lo calcula la máquina donde vive la conversación; de otra, se le pide por el bus (las dos cosas). Lo que se dibuja es
// `vista(estado)`, sin pedir nada: el catálogo (/componentes, componentes/catalogo-carga.ts) la usa con datos de mentira.

import * as cli from '../cli';
import { esc } from '../estilo';
import { item, type Pieza } from '../componentes/item';
import { partes } from '../componentes/partes';
import { pestanas, type Pestana } from '../componentes/pestanas';
import { acomodar } from './pestanas';
import { maquinaDe } from './codigos';
import { I } from './iconos';
import * as ui from './ui';

/** cada cuánto se relee mientras se ve el mismo hilo */
const CADA = 30 * 1000;
/** cuántas cosas de un grupo abierto se ven antes de «más» */
const VISIBLES = 12;

/** el ícono de cada grupo; su color es su token, `--carga-<grupo>` (tokens.css) */
const GRUPO_I: Record<string, string> = {
    claude: I.claude, inicio: I.capas, carpetas: I.carpeta, leido: I.lectura, repetido: I.repite, hilos: I.correo,
    conversacion: I.conversacion,
};
/** el ícono de cada clase de cosa, y cómo se nombra */
const CLASE: Record<string, [string, string]> = {
    claude_md: [I.markdown, 'instrucciones (CLAUDE.md)'], memoria: [I.memoria, 'el índice de la memoria'],
    hook: [I.gancho, 'lo que agrega un hook'], skills: [I.listado, 'una lista de skills'], skill: [I.skill, 'una skill'],
    mcp: [I.mcp, 'las instrucciones de un MCP'], herramientas: [I.herramientas, 'los nombres de herramientas'],
    agentes: [I.subagentes, 'los tipos de subagente'], git: [I.git, 'el estado de git'],
    sistema: [I.claude, 'lo de Claude Code'], aviso: [I.campana, 'un aviso de Claude Code'],
    archivo: [I.archivo, 'un archivo'], imagen: [I.imagen, 'una imagen'], busqueda: [I.buscar, 'una búsqueda'],
    mensaje: [I.correo, 'un mensaje de otro hilo'], sesion: [I.sesion, 'un mensaje de otra sesión'],
    resumen: [I.resumen, 'el resumen de una compactación'], resto: [I.razonamiento, 'deducido de lo medido'],
};
/** las partes de la conversación, por su nombre (carga_claude.py) */
const DIJO: Record<string, string> = {
    'lo que escribió la persona': I.persona, 'lo que respondió el agente': I.escribir, 'las llamadas a herramientas': I.llamada,
};

/** Las pestañas de la hoja, en orden: cada una junta unas clases de cosa (`clases`), con un nombre que se entiende. La
 *  primera, «todo», es la vista por grupo. Una cosa de una clase que no está aquí va a la de su grupo (`DE_GRUPO`). */
export const PESTANAS: { clave: string; nombre: string; icono: string; ayuda: string; clases: string[] }[] = [
    { clave: 'claude_md', nombre: 'CLAUDE.md', icono: I.markdown, clases: ['claude_md'],
        ayuda: 'las instrucciones de cada carpeta: las que carga al empezar y las de una subcarpeta, al leer algo ahí' },
    { clave: 'memoria', nombre: 'memoria', icono: I.memoria, clases: ['memoria'], ayuda: 'el índice de la memoria' },
    { clave: 'hook', nombre: 'hooks', icono: I.gancho, clases: ['hook'],
        ayuda: 'lo que agregan los hooks: el de inicio, y los que se repiten en cada mensaje o herramienta' },
    { clave: 'skills', nombre: 'lista de skills', icono: I.listado, clases: ['skills'], ayuda: 'la lista de skills que puede usar' },
    { clave: 'mcp', nombre: 'MCP', icono: I.mcp, clases: ['mcp'], ayuda: 'las instrucciones de cada MCP y los nombres de sus herramientas' },
    { clave: 'git', nombre: 'git', icono: I.git, clases: ['git'], ayuda: 'el estado de git y los datos de la sesión' },
    { clave: 'skill', nombre: 'skills usadas', icono: I.skill, clases: ['skill'], ayuda: 'las skills que cargó' },
    { clave: 'leido', nombre: 'leídos', icono: I.archivo, clases: ['archivo', 'imagen', 'busqueda'],
        ayuda: 'los archivos que leyó y las búsquedas: lo que le devolvió cada herramienta' },
    { clave: 'hilos', nombre: 'mensajes', icono: I.correo, clases: ['mensaje', 'sesion'], ayuda: 'lo que le llegó de otros hilos y de otras sesiones' },
    { clave: 'claude', nombre: 'Claude Code', icono: I.claude, clases: ['sistema', 'herramientas', 'aviso', 'agentes'],
        ayuda: 'sus instrucciones de sistema, sus herramientas, los tipos de subagente y sus avisos' },
    { clave: 'conversacion', nombre: 'conversación', icono: I.conversacion, clases: ['resumen', 'dijo', 'resto'],
        ayuda: 'lo que se dijo y corrió, y el resumen de una compactación' },
];
const DE_CLASE: Record<string, string> = Object.fromEntries(PESTANAS.flatMap(p => p.clases.map(c => [c, p.clave])));
const DE_GRUPO: Record<string, string> = {
    claude: 'claude', inicio: 'claude', carpetas: 'claude_md', leido: 'leido', repetido: 'hook', hilos: 'hilos', conversacion: 'conversacion',
};
/** la pestaña de una cosa */
export const pestanaDe = (x: cli.JsonItemCarga): string => DE_CLASE[x.clase] ?? DE_GRUPO[x.grupo] ?? 'conversacion';

/** El texto de una cosa, como llegó (o mientras llega). */
export interface Texto { texto: string; falta: number; caracteres: number; cargando?: boolean; error?: string }

/** Todo lo que dibuja la hoja. */
export interface Estado {
    datos?: cli.JsonCarga;
    falla: string;
    /** la pestaña abierta: 'todo' o la clave de una de `PESTANAS` */
    pestana: string;
    /** en «todo»: los grupos abiertos, los que se ven enteros y los que muestran lo ya resumido */
    abiertos: Set<string>;
    enteros: Set<string>;
    resumidos: Set<string>;
    /** en una pestaña con varias cosas: las desplegadas (por `claveCosa`) */
    desplegadas: Set<string>;
    /** los textos que llegaron, por sus piezas (`claveTexto`) */
    textos: Map<string, Texto>;
}

export const nuevoEstado = (): Estado => ({
    falla: '', pestana: 'todo', abiertos: new Set(), enteros: new Set(), resumidos: new Set(), desplegadas: new Set(), textos: new Map(),
});

/** Cómo se distingue una cosa de otra (para desplegarla). */
export const claveCosa = (x: cli.JsonItemCarga): string => `${x.grupo}|${x.clase}|${x.ruta ?? ''}|${x.nombre}`;
/** Cómo se guarda su texto: sus piezas (si cambian, porque entró otra vez, se pide de nuevo). */
export const claveTexto = (x: cli.JsonItemCarga): string => (x.piezas ?? []).join(',');

let clave = '';
let hilo = '', maquina = '';
let leida = 0;
const e: Estado = nuevoEstado();
/** dónde quedó el desplazamiento de cada texto, para que una relectura no lo devuelva arriba */
const desplazado = new Map<string, number>();

/** Si hay algo que mostrar: cualquier hilo (si no tiene una conversación que se sepa leer, la hoja lo dice). */
export function hay(): boolean { return !!clave; }

/** Lo que se ve cambió: carga lo del hilo (`que`, la clave de la página) si no está o está viejo. True si cambió lo que
 *  hay que mostrar. */
export async function cargar(que: string, h: string, m: string): Promise<boolean> {
    if (!que) { const habia = !!clave; clave = ''; e.datos = undefined; e.falla = ''; return habia; }
    if (que !== clave) {
        clave = que; leida = 0;
        Object.assign(e, { ...nuevoEstado(), pestana: e.pestana });
        desplazado.clear();
    }
    if (Date.now() - leida < CADA) return false;
    hilo = h; maquina = maquinaDe(h, m);
    leida = Date.now();
    const r = await cli.carga(hilo, maquina);
    if (clave !== que) return false;  // ya se fue a otro
    const antes = JSON.stringify([e.datos ?? null, e.falla]);
    if (r.datos) { e.datos = r.datos; e.falla = ''; } else if (!e.datos) e.falla = cli.motivo(r, 'sin respuesta');
    return JSON.stringify([e.datos ?? null, e.falla]) !== antes;
}

/** Tokens, cortos: 812, 5,3 k, 284 k. */
export function k(t: number): string {
    if (t < 1000) return String(t);
    return t < 10000 ? `${(t / 1000).toFixed(1).replace('.', ',')} k` : `${Math.round(t / 1000)} k`;
}

/** Caracteres, con su separador de miles: 12.400. */
const n = (x: number): string => x.toLocaleString('es-CL');

/** La hora local de un momento (y el día, si no es hoy). */
function cuando(iso: string | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const hora = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
    const hoy = new Date();
    return d.toDateString() === hoy.toDateString() ? hora
        : `${d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '')} ${hora}`;
}

/** Una ruta, corta: relativa a la carpeta del hilo, o con «~» en su casa. */
function corta(d: cli.JsonCarga, ruta: string): string {
    const c = d.carpeta?.replace(/\/$/, ''), casa = d.casa?.replace(/\/$/, '');
    if (c && ruta.startsWith(`${c}/`)) return ruta.slice(c.length + 1);
    if (casa && ruta.startsWith(`${casa}/`)) return `~/${ruta.slice(casa.length + 1)}`;
    return ruta;
}

/** El ícono de un grupo, en su color. */
const iconoGrupo = (g: string): Pieza => ({ html: `<span class="i" style="color: var(--carga-${esc(g)})">${GRUPO_I[g] ?? I.punto}</span>` });

function desde(d: cli.JsonCarga): string {
    const x = d.desde;
    const hora = cuando(x.hora);
    if (x.que === 'compactacion') {
        const como = x.como === 'manual' ? ' (/compact)' : '';
        return `desde la compactación de las ${hora}${como}` + (x.antes ? ` · tenía ${k(x.antes)}` : '');
    }
    if (x.que === 'clear') return `desde el /clear de las ${hora}`;
    if (x.que === 'retomada') return `desde que se retomó, ${hora}`;
    return `desde que empezó, ${hora}`;
}

/** Lo que pesa una cosa ahora (o, si ya no está, lo que pesaba) y cuántas veces entró. */
const peso = (x: cli.JsonItemCarga): [number, number] => x.veces > 0 ? [x.tokens, x.veces] : [x.antes?.tokens ?? 0, x.antes?.veces ?? 0];

/** Una cosa, en su fila. `como`: lo que hace un clic (en «todo», abrir el archivo; en una pestaña, desplegarla). */
function fila(d: cli.JsonCarga, x: cli.JsonItemCarga, como: 'abrir' | 'desplegar' | 'nada', desplegada = false): string {
    const [icono, que] = CLASE[x.clase] ?? [DIJO[x.nombre] ?? (x.nombre.startsWith('lo que devolvió') ? I.salida : I.punto), 'parte de la conversación'];
    const vigente = x.veces > 0;
    const esRuta = x.nombre.startsWith('/') || x.nombre.startsWith('~');
    const nombre = esRuta ? corta(d, x.nombre) : x.nombre;
    const i = esRuta ? nombre.lastIndexOf('/') : -1;
    const titulo = x.clase === 'skill' ? `/${nombre}` : i > 0 ? nombre.slice(i + 1) : nombre, dir = i > 0 ? nombre.slice(0, i) : '';
    const [tokens, veces] = peso(x);
    const ayuda = [esRuta ? nombre : x.nombre, que,
        x.deducido ? 'no está en la conversación como texto: sale de lo que midió el modelo' : '',
        veces > 1 ? `${veces} veces${x.primera ? `: ${cuando(x.primera)} → ${cuando(x.ultima)}` : ''}` : (x.ultima ? cuando(x.ultima) : ''),
        x.vias?.length ? `por ${x.vias.join(', ')}` : '',
        vigente && x.antes ? `antes de compactar: ${x.antes.veces} ${x.antes.veces === 1 ? 'vez' : 'veces'}, ${k(x.antes.tokens)}` : '',
        !vigente ? 'ya no está en el contexto: lo resumió una compactación' : '',
        como === 'abrir' && x.ruta ? 'clic: abrirlo' : como === 'desplegar' ? `clic: ${desplegada ? 'plegar' : 'ver'} lo que vio el modelo` : ''].filter(Boolean).join('\n');
    const abrir = como === 'desplegar' && x.ruta && x.clase !== 'busqueda'
        ? [{ accion: 'carga-abrir', icono: I.externo, ayuda: 'abrirlo en el visor (como está hoy)', datos: { ruta: x.ruta } }] : undefined;
    return item({
        inicio: como === 'desplegar' ? [{ icono: desplegada ? I.abierto : I.plegado }, { icono, ayuda: que }] : [null, { icono, ayuda: que }],
        titulo, sufijo: dir ? [{ texto: dir, tono: 'tenue' }] : undefined,
        meta: { texto: `${veces > 1 ? `×${veces} ` : ''}${x.deducido ? '≈ ' : ''}${k(tokens)}` },
        apagada: !vigente, ayuda, fijas: abrir, activa: desplegada,
        ...(como === 'abrir' && x.ruta ? { accion: 'carga-abrir', datos: { ruta: x.ruta } } : {}),
        ...(como === 'desplegar' ? { accion: 'carga-cosa', id: claveCosa(x) } : {}),
    });
}

/** Un grupo de «todo»: su fila (un submenú que se pliega) y, abierto, sus cosas. */
function grupo(s: Estado, d: cli.JsonCarga, g: cli.JsonGrupoCarga): string {
    const total = d.total || 1;
    const todas = d.items.filter(x => x.grupo === g.clave);
    const vigentes = todas.filter(x => x.veces > 0), viejas = todas.filter(x => x.veces === 0);
    if (!g.tokens && !viejas.length) return '';
    const abierto = s.abiertos.has(g.clave);
    const pct = Math.round((100 * g.tokens) / total);
    const h = [item({
        variante: 'submenu', accion: 'carga-grupo', id: g.clave, ayuda: `${g.para}\nclic: ${abierto ? 'plegarlo' : 'ver qué es'}`,
        inicio: [iconoGrupo(g.clave), { icono: abierto ? I.abierto : I.plegado }],
        titulo: g.nombre, sufijo: g.cuantos ? [{ texto: String(g.cuantos), tono: 'tenue' }] : undefined,
        meta: { texto: g.tokens ? `${k(g.tokens)} · ${pct < 1 && g.tokens ? '<1' : pct}%` : 'resumido' },
        clases: ['carga-grupo'],
    })];
    if (!abierto) return h.join('');
    const enteras = s.enteros.has(g.clave);
    const vistas = enteras ? vigentes : vigentes.slice(0, VISIBLES);
    h.push(...vistas.map(x => fila(d, x, 'abrir')));
    if (vigentes.length > vistas.length) {
        const resto = vigentes.slice(vistas.length).reduce((a, x) => a + x.tokens, 0);
        h.push(item({ variante: 'enlace', accion: 'carga-todas', id: g.clave, inicio: [null, { icono: I.menu }],
            titulo: `${vigentes.length - vistas.length} más`, meta: { texto: k(resto) }, ayuda: 'ver todas' }));
    }
    if (viejas.length) {
        const ver = s.resumidos.has(g.clave);
        const pesaban = viejas.reduce((a, x) => a + (x.antes?.tokens ?? 0), 0);
        h.push(item({ variante: 'enlace', accion: 'carga-resumidos', id: g.clave, inicio: [null, { icono: ver ? I.abierto : I.plegado }],
            titulo: `${viejas.length} que ya resumió una compactación`, meta: { texto: k(pesaban), tono: 'tenue' },
            ayuda: 'lo que entró antes de la última compactación y ya no está en el contexto (pesaba esto)' }));
        if (ver) h.push(...viejas.slice(0, enteras ? undefined : VISIBLES * 2).map(x => fila(d, x, 'abrir')));
    }
    return h.join('');
}

/** Por qué una cosa no tiene texto que mostrar. */
function sinContenido(x: cli.JsonItemCarga): string {
    if (x.clase === 'sistema') return 'el prompt base de Claude Code y los esquemas de sus herramientas no se guardan en la conversación: '
        + 'de eso solo se sabe lo que pesa, por lo que midió el modelo';
    if (x.clase === 'resto') return 'es lo que el modelo midió y no se anotó: su razonamiento, que no se guarda, y lo que no se alcanza a estimar';
    if (x.deducido) return 'no está en la conversación como texto: sale de lo que midió el modelo';
    return 'la conversación no dice dónde está su texto (la leyó un telar anterior, o su agente no lo guarda)';
}

/** El texto de una cosa: lo que vio el modelo, mientras llega, lo que falta o por qué no hay. */
function texto(s: Estado, x: cli.JsonItemCarga, pedir?: (x: cli.JsonItemCarga) => void): string {
    const notas: string[] = [];
    if (x.veces === 0) notas.push('ya no está en el contexto: es lo que vio antes de la compactación');
    if (x.clase === 'sistema' && x.piezas?.length) notas.push('sus instrucciones de sistema, como las guardó; los esquemas de sus herramientas no se guardan: de eso solo se sabe lo que pesa');
    const nota = notas.map(t => `<div class="carga-nota-texto dim">${esc(t)}</div>`).join('');
    if (!x.piezas?.length) return `<div class="carga-sin dim"><span class="i">${I.punto}</span>sin contenido disponible: ${esc(sinContenido(x))}</div>`;
    const t = s.textos.get(claveTexto(x));
    if (!t) pedir?.(x);
    if (!t || (t.cargando && !t.texto)) return `${nota}<div class="carga-sin dim">leyendo lo que vio…</div>`;
    if (t.error && !t.texto) return `${nota}<div class="carga-sin">no se pudo leer: ${esc(t.error)}</div>`;
    const vacio = !t.texto && !t.falta;
    const h = [nota, `<pre class="carga-texto" data-clave="${esc(claveTexto(x))}" tabindex="0">${vacio ? '<span class="dim">(vacío)</span>' : esc(t.texto)}`
        + `${t.falta ? '<span class="dim">…</span>' : ''}</pre>`];
    if (t.falta) {
        h.push(`<a class="carga-mas" data-accion="carga-mas" data-id="${esc(claveCosa(x))}" title="los siguientes ${n(Math.min(t.falta, 20000))}">`
            + `${t.cargando ? 'trayendo…' : `faltan ${n(t.falta)} caracteres de ${n(t.caracteres)} · traer más`}</a>`);
    }
    return h.join('');
}

/** Las cosas de una pestaña, las vigentes primero (las que más pesan arriba) y después las ya resumidas. */
export function cosasDe(d: cli.JsonCarga, p: string): cli.JsonItemCarga[] {
    const xs = d.items.filter(x => pestanaDe(x) === p);
    return [...xs.filter(x => x.veces > 0), ...xs.filter(x => x.veces === 0)];
}

/** Lo de una pestaña de clase: con una sola cosa, su texto directo; con varias, una fila por cosa que se despliega. */
function deClase(s: Estado, d: cli.JsonCarga, p: string, pedir?: (x: cli.JsonItemCarga) => void): string {
    const xs = cosasDe(d, p);
    const def = PESTANAS.find(x => x.clave === p);
    const h = [`<div class="carga-para dim">${esc(def?.ayuda ?? '')}</div>`];
    if (xs.length === 1) {
        h.push(`<div class="carga-lista">${fila(d, xs[0], 'abrir')}</div>`, `<div class="carga-cuerpo sola">${texto(s, xs[0], pedir)}</div>`);
        return h.join('');
    }
    h.push('<div class="carga-lista">');
    for (const x of xs) {
        const abierta = s.desplegadas.has(claveCosa(x));
        h.push(fila(d, x, 'desplegar', abierta));
        if (abierta) h.push(`<div class="carga-cuerpo">${texto(s, x, pedir)}</div>`);
    }
    h.push('</div>');
    return h.join('');
}

/** La fila de pestañas: «todo» y una por clase que tenga algo, con su peso de ahora. */
function filaPestanas(s: Estado, d: cli.JsonCarga): string {
    const hay: Pestana[] = [{ valor: 'todo', nombre: 'todo', icono: I.carga, ayuda: 'todo, por grupo, con lo que pesa cada cosa' }];
    for (const p of PESTANAS) {
        const xs = d.items.filter(x => pestanaDe(x) === p.clave);
        if (!xs.length) continue;
        const tokens = xs.reduce((a, x) => a + (x.veces > 0 ? x.tokens : 0), 0);
        hay.push({ valor: p.clave, nombre: p.nombre, icono: p.icono, cuenta: tokens ? k(tokens) : '',
            ayuda: `${p.ayuda}${xs.length > 1 ? ` (${xs.length})` : ''}` });
    }
    const activa = hay.some(x => x.valor === s.pestana) ? s.pestana : 'todo';
    return pestanas({ nombre: 'clases del contexto', accion: 'carga-pestana', activa, clases: ['carga-pestanas'], pestanas: hay });
}

/** La hoja, de un estado, sin pedir nada (`pedir`: lo que hace cuando falta un texto; sin él, nada). */
export function vista(s: Estado, pedir?: (x: cli.JsonItemCarga) => void): string {
    if (!s.datos) {
        return s.falla ? `<div class="carga-aviso dim">${esc(s.falla)}</div>` : '<div class="carga-aviso dim">leyendo su conversación…</div>';
    }
    const d = s.datos;
    const visibles = d.grupos.filter(g => g.tokens > 0);
    const h = [
        `<div class="carga-total"><span class="carga-cifra">${d.medido ? '' : '≈ '}${esc(k(d.total))}</span> tokens ahora`
            + `<span class="dim"> · ${esc(desde(d))}</span></div>`,
        partes({ accion: 'carga-grupo', partes: visibles.map(g => ({
            clave: g.clave, valor: g.tokens, tinta: `carga-${g.clave}`, activa: s.pestana === 'todo' && s.abiertos.has(g.clave),
            ayuda: `${g.nombre}: ${k(g.tokens)} (${Math.round((100 * g.tokens) / (d.total || 1))}%)`,
        })) }),
    ];
    const notas = [d.al_empezar ? `${d.desde.que === 'compactacion' ? 'recién compactada' : 'al empezar'} pesaba ${k(d.al_empezar)}` : '',
        d.compactaciones ? `${d.compactaciones} ${d.compactaciones === 1 ? 'compactación' : 'compactaciones'}` : ''].filter(Boolean);
    if (notas.length) h.push(`<div class="carga-nota dim">${esc(notas.join(' · '))}</div>`);
    h.push(filaPestanas(s, d));
    const p = PESTANAS.some(x => x.clave === s.pestana) && cosasDe(d, s.pestana).length ? s.pestana : 'todo';
    if (p !== 'todo') return h.join('') + deClase(s, d, p, pedir);
    h.push(`<div class="carga-lista">${d.grupos.map(g => grupo(s, d, g)).join('')}</div>`);
    h.push(`<div class="carga-pie dim">cada cosa, estimada por sus caracteres (${String(d.caracteres_por_token).replace('.', ',')} por token);`
        + ` el total, ${d.medido ? 'lo mide el modelo en cada pedido' : 'estimado también: la conversación no trae el uso'}`
        + `${d.truncado ? '; de los grupos muy largos, lo que más pesa' : ''}.</div>`);
    return h.join('');
}

/** La hoja entera (sin la cabecera de la barra, que es de web/lado.ts). */
export function html(): string { return vista(e, pedir); }

/** Pedir el texto de una cosa (o lo que sigue, con `mas`); al llegar, repinta. */
function pedir(x: cli.JsonItemCarga, mas = false): void {
    const ct = claveTexto(x), d = e.datos;
    if (!ct || !d) return;
    const t = e.textos.get(ct);
    if (t?.cargando || (t && !mas) || (mas && !t?.falta)) return;
    const desdeAqui = mas && t ? t.texto.length : 0;
    e.textos.set(ct, t ? { ...t, cargando: true } : { texto: '', falta: 0, caracteres: 0, cargando: true });
    const de = clave;
    void cli.cargaPieza(d.hilo || hilo, maquina, d.conversacion, x.piezas ?? [], desdeAqui).then(r => {
        if (clave !== de) return;  // ya se fue a otro hilo
        const antes = e.textos.get(ct);
        if (r.datos) {
            e.textos.set(ct, { texto: (mas && antes ? antes.texto : '') + r.datos.texto, falta: r.datos.falta, caracteres: r.datos.caracteres });
        } else {
            e.textos.set(ct, { texto: antes?.texto ?? '', falta: antes?.falta ?? 0, caracteres: antes?.caracteres ?? 0, error: r.error ?? 'sin respuesta' });
        }
        repintar();
    });
}

/** Después de dibujarla (aquí o en web/lado.ts): sus pestañas se acomodan al ancho y cada texto vuelve a donde estaba. */
export function alPintar(raiz: ParentNode): void {
    const fila = raiz.querySelector('.carga-pestanas');
    if (fila) acomodar(fila);
    for (const pre of raiz.querySelectorAll<HTMLElement>('.carga-texto[data-clave]')) {
        const y = desplazado.get(pre.dataset.clave ?? '');
        if (y) pre.scrollTop = y;
    }
}

// el desplazamiento de cada texto, para devolverlo después de repintar (el evento no sube: se mira al bajar)
document.addEventListener('scroll', ev => {
    const t = ev.target;
    if (t instanceof HTMLElement && t.classList.contains('carga-texto') && t.dataset.clave) desplazado.set(t.dataset.clave, t.scrollTop);
}, true);

/** Los clics de la hoja; true si era suyo. Lo llama web/lado.ts, que redibuja si `true`. */
export function atender(ev: Event): boolean {
    if (ev.type !== 'click') return false;
    const a = (ev.target as HTMLElement).closest<HTMLElement>('[data-accion^="carga-"]');
    if (!a) return false;
    ev.preventDefault();
    const que = a.dataset.accion, id = a.dataset.id ?? '';
    if (que === 'carga-abrir' && a.dataset.ruta) {
        ev.stopPropagation();
        void ui.abrirArchivo(maquina ? `${maquina}:${a.dataset.ruta}` : a.dataset.ruta);
        return true;
    }
    if (que === 'carga-pestana') {
        e.pestana = a.dataset.valor ?? 'todo';
        repintar();
        return true;
    }
    const cosa = (): cli.JsonItemCarga | undefined => e.datos?.items.find(x => claveCosa(x) === id);
    if (que === 'carga-mas') { const x = cosa(); if (x) pedir(x, true); repintar(); return true; }
    if (que === 'carga-grupo' && e.pestana !== 'todo') { e.pestana = 'todo'; e.abiertos.add(id); repintar(); return true; }
    const conjunto = que === 'carga-grupo' ? e.abiertos : que === 'carga-todas' ? e.enteros : que === 'carga-resumidos' ? e.resumidos
        : que === 'carga-cosa' ? e.desplegadas : undefined;
    if (!conjunto || !id) return false;
    if (conjunto.has(id)) conjunto.delete(id); else conjunto.add(id);
    repintar();
    return true;
}

function repintar(): void {
    const el = document.querySelector<HTMLElement>('#lado .carga');
    if (!el) return;
    el.innerHTML = html();
    alPintar(el);
}

/** Para las pruebas y la consola: lo que se cargó. */
export const _datos = (): cli.JsonCarga | undefined => e.datos;
