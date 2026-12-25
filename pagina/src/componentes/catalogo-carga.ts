// La hoja «contexto» de la barra de la derecha en el catálogo (/componentes#contexto): lo que carga el contexto de un hilo
// y lo que dice cada cosa (web/carga.ts, `vista`), en cada estado y tema. Con una conversación inventada: nada se pide,
// y un clic dice qué haría.

import { esc } from '../estilo';
import type { JsonCarga, JsonItemCarga } from '../cli';
import { nuevoEstado, vista, claveCosa, claveTexto, type Estado, type Texto } from '../web/carga';

/** una muestra del catálogo, con el tema y la densidad de su columna (catalogo.ts, `celda`) */
type Celda<C> = (c: C, html: string, clase?: string) => string;

const CASA = '/casa/ana', CARPETA = `${CASA}/faro`;
const it = (grupo: string, clase: string, nombre: string, tokens: number, o: Partial<JsonItemCarga> = {}): JsonItemCarga =>
    ({ grupo, clase, nombre, veces: 1, tokens, caracteres: Math.round(tokens * 2.6), ultima: '2026-10-01T12:05:00Z', ...o });

/** Un hilo inventado («Faro»): lo general, lo que leyó, un hook que se repite, un mensaje de otro hilo. */
const DATOS: JsonCarga = {
    hilo: 'Faro', maquina: '', agente: 'claude-code', conversacion: 'cccccccc-1111-2222-3333-444444444444', carpeta: CARPETA, casa: CASA,
    desde: { que: 'inicio', hora: '2026-10-01T12:00:00Z' }, compactaciones: 0, total: 61200, medido: true, hora: '2026-10-01T12:40:00Z',
    modelo: 'modelo', al_empezar: 38400, caracteres_por_token: 2.6, truncado: false,
    grupos: [
        { clave: 'claude', nombre: 'Claude Code', para: 'sus instrucciones de sistema, sus herramientas y sus avisos', cuantos: 3, tokens: 21300 },
        { clave: 'inicio', nombre: 'al empezar', para: 'lo que todo hilo carga sin pedirlo', cuantos: 6, tokens: 14100 },
        { clave: 'carpetas', nombre: 'al entrar a carpetas', para: 'el CLAUDE.md y las skills de una subcarpeta', cuantos: 1, tokens: 400 },
        { clave: 'leido', nombre: 'lo que leyó', para: 'archivos, búsquedas, comandos que leen y skills que cargó', cuantos: 4, tokens: 12300 },
        { clave: 'repetido', nombre: 'lo que se repite', para: 'lo que un hook agrega en cada mensaje', cuantos: 1, tokens: 1200 },
        { clave: 'hilos', nombre: 'de otros hilos', para: 'mensajes de otros hilos', cuantos: 1, tokens: 300 },
        { clave: 'conversacion', nombre: 'la conversación', para: 'lo que se dijo y lo que corrió', cuantos: 3, tokens: 11600 },
    ],
    items: [
        it('claude', 'sistema', 'sus instrucciones de sistema y sus herramientas', 20100, { deducido: true }),
        it('claude', 'aviso', 'la fecha', 40, { piezas: ['210'] }),
        it('claude', 'herramientas', 'los nombres de sus herramientas a pedido', 1160, { piezas: ['230.t'] }),
        it('inicio', 'claude_md', `${CARPETA}/CLAUDE.md`, 3100, { ruta: `${CARPETA}/CLAUDE.md`, piezas: ['400.f0'] }),
        it('inicio', 'memoria', `${CASA}/.claude/memoria/MEMORY.md`, 2600, { ruta: `${CASA}/.claude/memoria/MEMORY.md`, piezas: ['400.f1'] }),
        it('inicio', 'skills', 'la lista de skills', 4200, { piezas: ['900'] }),
        it('inicio', 'hook', 'telar agente contexto claude-code', 1900, { piezas: ['120'] }),
        it('inicio', 'mcp', 'el MCP calendario', 1500, { piezas: ['1000.b0', '1100.tcalendario'], vias: ['sus instrucciones', 'los nombres de sus herramientas'] }),
        it('inicio', 'git', 'el estado de git', 800, { piezas: ['1300'] }),
        it('carpetas', 'claude_md', `${CARPETA}/docs/CLAUDE.md`, 400, { ruta: `${CARPETA}/docs/CLAUDE.md`, piezas: ['5200'] }),
        it('leido', 'archivo', `${CARPETA}/docs/plan.md`, 7400, { ruta: `${CARPETA}/docs/plan.md`, piezas: ['6100.c0'], vias: ['Read'] }),
        it('leido', 'archivo', `${CARPETA}/README.md`, 3300, { ruta: `${CARPETA}/README.md`, piezas: ['5000.c0'], vias: ['Read'] }),
        it('leido', 'busqueda', `grep «proveedor» en ${CARPETA}`, 200, { piezas: ['7000.c1'] }),
        it('leido', 'skill', 'revisar', 1400, { ruta: `${CASA}/.claude/skills/revisar/SKILL.md`, piezas: ['7400'], vias: ['Skill'] }),
        it('repetido', 'hook', 'UserPromptSubmit', 1200, { veces: 12, piezas: ['3000', '4000'] }),
        it('hilos', 'mensaje', 'la casilla de telar', 300, { piezas: ['8000'] }),
        it('conversacion', 'dijo', 'lo que escribió la persona', 900, { veces: 6, piezas: ['300', '8100'] }),
        it('conversacion', 'dijo', 'lo que respondió el agente', 2700, { veces: 9, piezas: ['8200.c0'] }),
        it('conversacion', 'resto', 'el razonamiento y lo que no se alcanza a estimar', 8000, { deducido: true }),
    ],
};

/** Lo que el modelo vio de cada cosa (inventado). */
const MEMORIA = '# Memoria\n\nÍndice: una línea por recuerdo; el detalle vive en su archivo.\n\n## Trabajo\n'
    + '- [Proveedor de papel](proveedor-papel.md) — cotiza los lunes; pedir con una semana.\n'
    + '- [Acta del comité](acta-comite.md) — la firma quien preside; se sube al Drive del área.\n'
    + '- [Rutas largas](rutas-largas.md) — /casa/ana/faro/docs/informes/2026/segundo-semestre/precios-por-canal-digital-y-margenes.md\n';
const PLAN = Array.from({ length: 40 }, (_, i) => `${String(i + 1).padStart(5)}→${i % 7 === 0 ? `## Paso ${i / 7 + 1}` : `- una línea del plan, la ${i + 1}, que dice qué falta y cuándo`}`).join('\n');
const SISTEMA = 'Instrucciones de sistema de ejemplo.\n\n# Sección\n - una línea\n - otra línea';

const textoDe = (texto: string, caracteres = texto.length): Texto => ({ texto, caracteres, falta: caracteres - texto.length });

/** Un estado de la hoja: los datos de arriba (con lo que se cambie), la pestaña abierta y lo que llegó. */
function estado(o: { pestana?: string; datos?: Partial<JsonCarga>; desplegar?: string[]; textos?: [string, Texto][]; abiertos?: string[] } = {}): Estado {
    const s = nuevoEstado();
    s.datos = { ...DATOS, ...o.datos };
    s.pestana = o.pestana ?? 'todo';
    for (const g of o.abiertos ?? []) s.abiertos.add(g);
    for (const nombre of o.desplegar ?? []) {
        const x = s.datos.items.find(y => y.nombre === nombre);
        if (x) s.desplegadas.add(claveCosa(x));
    }
    for (const [nombre, t] of o.textos ?? []) {
        const x = s.datos.items.find(y => y.nombre === nombre);
        if (x) s.textos.set(claveTexto(x), t);
    }
    return s;
}

const MEM = `${CASA}/.claude/memoria/MEMORY.md`, PLAN_MD = `${CARPETA}/docs/plan.md`, README = `${CARPETA}/README.md`;

/** Las escenas: [nombre, nota, estado]. */
export function escenas(): [string, string, Estado][] {
    const sinSnapshot = DATOS.items;
    const conSnapshot = sinSnapshot.map(x => x.clase === 'sistema' ? { ...x, piezas: ['20.s'] } : x);
    const resumida = sinSnapshot.map(x => x.nombre === README ? { ...x, veces: 0, antes: { veces: 1, tokens: 3300 } } : x);
    return [
        ['todo', 'el resumen de arriba (el total, desde cuándo, las partes) y, debajo, las pestañas: «todo» es la vista por grupo de siempre',
            estado({ abiertos: ['inicio'] })],
        ['una sola cosa', 'la clase tiene una (el índice de la memoria): su fila y su texto directo, como lo vio el modelo, con su propio desplazamiento',
            estado({ pestana: 'memoria', textos: [[MEM, textoDe(MEMORIA)]] })],
        ['varias', 'una fila por cosa (lo leído): se despliega con su texto, y un archivo conserva su clic al visor (el ícono del final)',
            estado({ pestana: 'leido', desplegar: [PLAN_MD], textos: [[PLAN_MD, textoDe(PLAN)]] })],
        ['falta', 'un texto largo llega de a 20 000 caracteres: «…» y cuánto falta; «traer más» pide lo que sigue',
            estado({ pestana: 'leido', desplegar: [PLAN_MD], textos: [[PLAN_MD, textoDe(PLAN.slice(0, 600), 48200)]] })],
        ['leyendo', 'recién abierta: mientras llega su texto', estado({ pestana: 'memoria' })],
        ['no se pudo', 'lo que dijo telar (la conversación ya no está, la máquina no contestó)',
            estado({ pestana: 'memoria', textos: [[MEM, { texto: '', falta: 0, caracteres: 0, error: '«Faro» no tiene esa conversación en esta máquina' }]] })],
        ['sin contenido', 'lo que no está en la conversación: el prompt base de Claude Code y los esquemas de sus herramientas; de eso solo se sabe el peso',
            estado({ pestana: 'claude', desplegar: ['sus instrucciones de sistema y sus herramientas'] })],
        ['instrucciones guardadas', 'una versión de Claude Code que guarda sus instrucciones de sistema: su texto, y la nota de lo que sigue sin estar',
            estado({ pestana: 'claude', datos: { items: conSnapshot }, desplegar: ['sus instrucciones de sistema y sus herramientas'],
                textos: [['sus instrucciones de sistema y sus herramientas', textoDe(SISTEMA)]] })],
        ['ya resumida', 'lo que una compactación ya resumió: tenue, y su texto es el que vio antes',
            estado({ pestana: 'leido', datos: { items: resumida }, desplegar: [README], textos: [[README, textoDe('# Faro\n\nEl proyecto del faro.')]] })],
        ['sin datos', 'mientras lee la conversación', { ...nuevoEstado() }],
        ['sin conversación', 'el hilo no tiene una conversación que telar sepa leer', { ...nuevoEstado(), falla: '«Faro» no tiene una conversación que telar sepa leer' }],
    ];
}

export function seccionEstados<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section>',
        '<p class="dim">Cada cosa muestra lo que vio el modelo, no el archivo como está hoy: su texto se pide al abrirla. Todo inventado; nada se pide.</p>',
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    for (const [nombre, nota, s] of escenas()) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, `<div class="cat-carga"><div class="carga">${vista(s)}</div></div>`));
    }
    h.push('</div></section>');
    return h.join('');
}
