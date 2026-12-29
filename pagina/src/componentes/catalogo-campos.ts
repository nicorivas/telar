// «campo editable» (prototipo, /componentes#campo-editable; docs/propuestas/campos-editables.md): un valor que se cambia
// donde se ve, en un detalle (una fila «etiqueta · valor») y en una tabla (la celda de su columna), con un solo editor
// por tipo. Iniciativas inventadas, el jueves 26 de noviembre de 2026. Nada se escribe: guardar es de mentira (tarda,
// y puede fallar o chocar con otro, a pedido), y lo que no es del campo dice qué haría.
//
// Las pestañas: estados (cada uno, en las dos formas, en cada tema), editores (cada tipo, abierto), probar (de verdad:
// el menú de la casa, el teclado, deshacer), teclado, la declaración y dónde está hoy (el catastro).

import { esc } from '../estilo';
import { I } from '../web/iconos';
import * as CE from './campo-editable';
import { barraBuscar } from './buscador';
import { item, type Pieza } from './item';
import { barra as barraPantalla } from './pantalla';
import { cabecera as cabeceraDeSeccion } from './seccion';
import { ESTADO_INICIATIVA, type ClaseEstado } from './senales';
import { ventana } from './ventana';

export type Celda<C> = (c: C, html: string, clase?: string) => string;

/** El día del prototipo: jueves 26 de noviembre de 2026. */
export const HOY = '2026-11-26';
CE.ponerHoy(HOY);

// ── los campos de una iniciativa, como los declararía su tipo ──

const ESTADOS: [ClaseEstado, string][] = [['idea', 'idea'], ['preparacion', 'en preparación'], ['curso', 'en curso'], ['pausa', 'en pausa'],
    ['terminada', 'terminada'], ['descartada', 'descartada']];
export const ESTADO: CE.Campo = { clave: 'estado', nombre: 'estado', plural: 'estados', tipo: 'lista',
    opciones: ESTADOS.map(([k, n]) => ({ valor: n, senal: ESTADO_INICIATIVA[k], ...(k === 'curso' ? { sinonimos: ['activo'] } : {}) })) };
export const AREA: CE.Campo = { clave: 'area', nombre: 'área', plural: 'áreas', tipo: 'lista', opciones: [
    { valor: 'trabajo', senal: { icono: I.carpeta, tono: 'acento' } }, { valor: 'personal', senal: { icono: I.casa, tono: 'exito' } },
    { valor: 'estudio', senal: { icono: I.libro, tono: 'agente' } }] };
/** una lista abierta: sus valores son los que ya se usan, y se puede escribir otro */
const ZONA: CE.Campo = { clave: 'zona', nombre: 'zona', plural: 'zonas', tipo: 'lista', abierta: true, largo: 60, vacio: 'sin zona',
    opciones: [{ valor: 'Costa' }, { valor: 'Norte' }] };
export const PERSONAS: [string, string][] = [['ana', 'Ana'], ['bruno', 'Bruno'], ['carla', 'Carla'], ['diego', 'Diego'], ['eva', 'Eva']];
/** quien mira: «tú» en el menú de las personas */
export const YO = 'ana';
export const RESPONSABLE: CE.Campo = { clave: 'responsable', nombre: 'responsable', plural: 'personas', tipo: 'persona',
    opciones: PERSONAS.map(([valor, nombre]) => ({ valor, nombre })), vacio: 'sin responsable' };
export const PLAZO: CE.Campo = { clave: 'plazo', nombre: 'plazo', tipo: 'fecha', vacio: 'sin plazo' };
export const HORAS: CE.Campo = { clave: 'horas', nombre: 'horas', tipo: 'numero', unidad: 'h', min: 0, max: 400 };
export const PASO: CE.Campo = { clave: 'paso', nombre: 'próximo paso', tipo: 'texto', largo: 80, vacio: 'sin próximo paso' };
export const CLIENTE: CE.Campo = { clave: 'cliente', nombre: 'cliente', tipo: 'texto', soloLectura: 'lo dice su carpeta (clientes/alero/…): se cambia moviéndola' };
/** uno en capas (telar.capas): lo dicho a mano manda sobre lo que baja de la agenda de ventas, que se ve igual */
const CAPAS = (mano: string, asignado: string, a_proposito?: boolean): CE.Capas => {
    const pila = [{ campo: 'asignado', nombre: 'agenda: asignado a', valor: asignado }, { campo: 'propietario', nombre: 'agenda: propietario', valor: 'carla' }];
    const cs = CE.conMano({ mano: '', de: '', origen: '', pila }, mano);
    return a_proposito === undefined ? cs : { ...cs, conflicto: { ...CE.capaQueSigue(cs)!, actualiza: 'asignado', a_proposito } };
};
/** el plazo de un proyecto que viene del PMO: se ve, no se cambia aquí */
const PLAZO_PMO: CE.Campo = { ...PLAZO, soloLectura: 'lo manda el PMO (telar fechas, clase plazo): se cambia allá' };

export const CAMPOS_DETALLE: CE.Campo[] = [ESTADO, AREA, RESPONSABLE, PLAZO, HORAS, PASO, CLIENTE];
/** las columnas de la tabla, en orden: las que se eligen con ← → */
export const COLUMNAS: CE.Campo[] = [ESTADO, RESPONSABLE, PLAZO, HORAS];

export interface Iniciativa { id: string; nombre: string; valores: Record<string, string>; pmo?: boolean }
const INICIATIVAS: Iniciativa[] = [
    { id: 'faro', nombre: 'Faro', valores: { estado: 'en curso', area: 'trabajo', responsable: 'ana', plazo: '2026-12-04', horas: '12', paso: 'mandarle el borrador a Bruno', cliente: 'Alero' } },
    { id: 'molino', nombre: 'Molino', valores: { estado: 'en pausa', area: 'trabajo', responsable: 'bruno', plazo: '2026-11-20', horas: '30', paso: '', cliente: 'Alero' } },
    { id: 'cosecha', nombre: 'Cosecha', valores: { estado: 'idea', area: 'personal', responsable: '', plazo: '', horas: '4', paso: 'ver si vale la pena', cliente: '' } },
    { id: 'huerto', nombre: 'Huerto', valores: { estado: 'activo', area: 'personal', responsable: 'carla', plazo: '2026-11-27', horas: '8', paso: 'comprar el riego', cliente: '' } },
    { id: 'puente', nombre: 'Puente', valores: { estado: 'terminada', area: 'estudio', responsable: 'diego', plazo: '2026-11-26', horas: '40', paso: '', cliente: '' } },
    { id: 'riego', nombre: 'Riego', pmo: true, valores: { estado: 'revisión', area: 'trabajo', responsable: 'eva', plazo: '2027-01-15', horas: '2.5', paso: 'esperar la planilla del comité', cliente: 'Alero' } },
];
const copia = (): Iniciativa[] => INICIATIVAS.map(x => ({ ...x, valores: { ...x.valores } }));
const campoDe = (o: Iniciativa, c: CE.Campo): CE.Campo => (c.clave === 'plazo' && o.pmo ? PLAZO_PMO : c);

/** La señal del estado de una iniciativa, para la ranura de su fila (el círculo, que también lo cambia de un clic). */
function senalEstado(o: Iniciativa): Pieza {
    const op = CE.opcionDe(ESTADO, o.valores.estado);
    return op?.senal ?? { circulo: { tam: 'chico', lleno: 0 }, tono: 'atencion' };
}

// ── el menú de la casa, dibujado quieto (como lo arma web/interfaz.ts `menu`) ──

/** Las filas del menú (campo-editable.ts, `filasMenu`), aquí con su nombre de siempre. */
export const filasMenu = CE.filasMenu;

/** El menú junto a un campo, quieto: su título, el filtro (con lo escrito) y las opciones, la marcada (↑ ↓) en `sel`. */
export function menuDeMuestra(titulo: string, placeholder: string, ops: CE.OpcionEditor[], o: { sel?: number; escrito?: string; problema?: string } = {}): string {
    const sel = o.sel ?? Math.max(0, ops.filter(x => !x.separador).findIndex(x => x.marcada));
    return ventana({ lugar: 'junto', titulo, clase: 'ventana-menu cat-ce-menu',
        campo: barraBuscar({ placeholder, valor: o.escrito, enfocado: true, ayuda: '↑ ↓ elegir · ⏎ esa · ⎋ cerrar' }),
        cuerpo: `<div class="ventana-lista m-lista">${filasMenu(ops, sel, o.problema)}</div>` });
}

const tituloEditor = (c: CE.Campo, o: Iniciativa) => `${c.nombre} de ${o.nombre}`;
const editorDe = (c: CE.Campo, o: Iniciativa, escrito = ''): string => {
    const valor = o.valores[c.clave] ?? '';
    if (c.tipo === 'fecha') {
        const f = CE.opcionesFecha(c, valor, escrito);
        return menuDeMuestra(tituloEditor(c, o), 'para cuándo', f.opciones, { escrito, problema: f.problema, sel: 0 });
    }
    if (c.abierta) return menuDeMuestra(tituloEditor(c, o), c.plural ?? c.nombre, CE.opcionesAbierta(c, valor, escrito).opciones, { escrito, ...(escrito ? { sel: 0 } : {}) });
    const ops = CE.opcionesEditor(c, valor, { yo: YO });
    const q = escrito.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const filtradas = q ? ops.filter(x => !x.separador && x.label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(q)) : ops;
    return menuDeMuestra(tituloEditor(c, o), c.plural ?? c.nombre, filtradas, { escrito, ...(q ? { sel: 0 } : {}) });
};

// ── las dos formas, con las iniciativas inventadas ──

/** El detalle de una iniciativa: su barra (el nombre) y sus datos, cada uno un campo; `estados` pone uno en el que se
 *  quiere mostrar, y `extra`, lo que va debajo de esa fila (su editor abierto). */
function detalle(o: Iniciativa, p: { estados?: Record<string, CE.PropsCampo['estado']>; cambios?: Record<string, CE.Cambio>; escrito?: Record<string, { texto: string; problema?: string }>;
    extra?: Record<string, string>; campos?: CE.Campo[]; barra?: boolean } = {}): string {
    const filas = (p.campos ?? CAMPOS_DETALLE).map(c0 => {
        const c = campoDe(o, c0);
        const e = p.escrito?.[c.clave];
        return CE.campoFila({ campo: c, valor: o.valores[c.clave] ?? '', estado: p.estados?.[c.clave], cambio: p.cambios?.[c.clave], de: `iniciativa:${o.id}`,
            ...(e ? { escrito: e.texto, problema: e.problema } : {}) })
            + (p.extra?.[c.clave] ? `<div class="cat-ce-junto">${p.extra[c.clave]}</div>` : '');
    });
    const cab = p.barra === false ? '' : barraPantalla({ nombre: o.nombre, ayuda: `iniciativa:${o.id}`,
        acciones: [{ accion: 'ce-nada', icono: I.documento, ayuda: 'abrir su README' }, { accion: 'ce-nada', icono: I.menu, ayuda: 'acciones' }] });
    // sin barra (las muestras quietas), tampoco la cabecera de la sección: solo los campos
    const datos = p.barra === false ? '' : cabeceraDeSeccion({ clave: 'ce-datos', titulo: 'datos', ayuda: 'los campos de su ficha', abierta: true });
    return `${cab}<div class="cat-ce-detalle">${datos}${CE.campos(filas)}</div>`;
}

/** La tabla: la cabecera con los nombres de las columnas y una fila por iniciativa (la ranura con el círculo del estado,
 *  el nombre, una celda por columna y el ⋯). `elegida`: la fila y la celda del teclado. */
function tabla(xs: Iniciativa[], p: { elegida?: CE.Posicion | null; estados?: Record<string, CE.PropsCampo['estado']>; cambios?: Record<string, CE.Cambio>;
    escrito?: Record<string, { texto: string; problema?: string }>; extra?: { fila: number; html: string }; pie?: string; foco?: boolean; hover?: string } = {}): string {
    const cab = `<div class="cat-ce-fila cat-ce-cab"><span></span><span>nombre</span>${COLUMNAS.map(c => `<span>${esc(c.nombre)}</span>`).join('')}<span></span></div>`;
    const filas = xs.map((o, i) => {
        const fila = p.elegida?.fila === i;
        const celdas = COLUMNAS.map((c0, j) => {
            const c = campoDe(o, c0), k = `${o.id}:${c.clave}`;
            const e = p.escrito?.[k];
            const html = CE.campoCelda({ campo: c, valor: o.valores[c.clave] ?? '', estado: p.estados?.[k], cambio: p.cambios?.[k], de: `iniciativa:${o.id}`,
                elegida: fila && p.elegida?.celda === j, ...(e ? { escrito: e.texto, problema: e.problema } : {}) });
            return p.hover === k ? html.replace('class="celda ', 'class="celda hover ') : html;
        }).join('');
        const senal = senalEstado(o);
        const circulo = `<span class="cat-ce-circulo" data-accion="ce-circulo" data-de="${o.id}" title="estado: ${esc(o.valores.estado)} (clic: cambiarlo)">${CE.senalHtml(senal)}</span>`;
        return `<div class="cat-ce-fila${fila ? ' activa' : ''}" role="row" data-obj="${o.id}">${circulo}<span class="cat-ce-nombre">${esc(o.nombre)}</span>${celdas}`
            + `<span class="cat-ce-menu-fila" data-accion="ce-menu" data-de="${o.id}" title="cambiar sus campos"><span class="i">${I.menu}</span></span></div>`
            + (p.extra?.fila === i ? `<div class="cat-ce-junto en-tabla">${p.extra.html}</div>` : '');
    }).join('');
    // cada columna, del ancho de su valor más largo posible (la declaración lo dice) y el lugar de su marca: un cambio no
    // corre las demás
    const anchos = COLUMNAS.map(c => `calc(${CE.anchoColumna(c)}ch + var(--item-alto) * 1em)`).join(' ');
    return `<div class="cat-ce-tabla${p.foco ? ' con-foco' : ''}" role="grid" tabindex="0" aria-label="iniciativas"`
        + ` style="grid-template-columns: var(--item-ranura) minmax(8ch, 1fr) ${anchos} calc(var(--item-alto) * 1em)">${cab}${filas}</div>${p.pie ?? ''}`;
}

/** En el teléfono, la tabla no cabe: la lista de ítems (el círculo cambia el estado; el ⋯, los demás campos). */
/** El ⋯ de una fila: cada campo, con su valor (o por qué no se cambia, apagado) y el ícono de su editor. */
function opcionesCampos(o: Iniciativa): CE.OpcionEditor[] {
    return CAMPOS_DETALLE.map(c0 => {
        const c = campoDe(o, c0);
        return { label: `${c.nombre}…`, valor: c.clave, description: c.soloLectura ? c.soloLectura : CE.valorTexto(c, o.valores[c.clave] ?? ''),
            icono: c.tipo === 'persona' ? I.persona : c.tipo === 'fecha' ? I.fecha : c.tipo === 'lista' ? I.etiqueta : I.editar, apagada: !!c.soloLectura };
    });
}

function listaTelefono(xs: Iniciativa[], sel = ''): string {
    return xs.map(o => item({ clases: ['cat-ce-item'], accion: 'ce-sel', id: o.id, activa: o.id === sel, titulo: o.nombre,
        inicio: [{ ...senalEstado(o), ayuda: `estado: ${o.valores.estado} (tócalo: cambiarlo)` }],
        meta: { html: o.valores.plazo ? CE.valorHtml(PLAZO, o.valores.plazo, { celda: true }) : '' },
        menu: { accion: 'ce-menu', id: o.id, icono: I.menu, ayuda: 'cambiar sus campos' } })).join('');
}

// ── la pestaña «estados»: cada uno, en las dos formas, en cada tema ──

const parrafo = (html: string) => `<p class="dim">${html}</p>`;
const problemaDe = (c: CE.Campo, escrito: string): string => { const v = CE.validar(c, escrito); return 'problema' in v ? v.problema : ''; };
const xs = (): Iniciativa[] => copia();
const faro = (): Iniciativa => xs()[0];
const con = (o: Iniciativa, v: Record<string, string>): Iniciativa => ({ ...o, valores: { ...o.valores, ...v } });

/** Uno en capas en un detalle, y en la celda de una lista. */
const enCapas = (cs: CE.Capas, p: Partial<CE.PropsCampo> = {}): string =>
    `<div class="cat-ce-detalle">${CE.campos([CE.campoFila({ campo: RESPONSABLE, valor: CE.loQueRige(cs), capas: cs, de: 'iniciativa:faro', ...p })])}</div>`;

/** Las escenas del detalle: [nombre, nota, html]. */
function escenasDetalle(): [string, string, string][] {
    const f = faro();
    const tres = [ESTADO, RESPONSABLE, HORAS];
    const d = (p: Parameters<typeof detalle>[1], o = f) => detalle(o, { barra: false, campos: tres, ...p });
    const choque: CE.Cambio = { antes: 'en curso', ahora: 'en pausa', choque: { valor: 'terminada', quien: 'Bruno', cuando: 'hace 2 min' } };
    return [
        ['quieto', 'la etiqueta tenue y el valor: nada dice todavía que se cambia', d({})],
        ['al pasar el mouse', 'el fondo del hover y, al final, la pista: ⌄ abre una lista junto a él, ✎ se escribe aquí',
            d({ campos: [ESTADO, HORAS], estados: { estado: 'hover', horas: 'hover' } })],
        ['con el foco', '⇥ (o ↑ ↓) llega a cada campo: el mismo fondo, y la pista en el acento', d({ estados: { responsable: 'foco' } })],
        ['editando una lista', '⏎ o un clic: el menú de la casa junto al valor, con la de ahora marcada (✓) y su filtro; la fila queda elegida',
            d({ estados: { estado: 'editando' }, extra: { estado: editorDe(ESTADO, f) } })],
        ['editando un número', 'aquí mismo: la línea de abajo en el acento; ⏎ guarda; ⎋, ⇥ o un clic afuera dejan lo de antes',
            d({ estados: { horas: 'editando' }, escrito: { horas: { texto: '14' } } })],
        ['lo escrito no sirve', 'no se guarda: dice por qué, debajo, y sigue escribiéndose', d({ estados: { horas: 'editando' }, escrito: { horas: { texto: '500', problema: problemaDe(HORAS, '500') } } })],
        ['guardando', 'ya dice lo nuevo; el círculo que gira, al final, mientras va a telar', d({ estados: { estado: 'guardando' } }, con(f, { estado: 'en pausa' }))],
        ['guardado', '✓ al final y, debajo, «cambiado · deshacer» por 8 segundos (⌘Z también)',
            d({ estados: { estado: 'guardado' }, cambios: { estado: { antes: 'en curso', ahora: 'en pausa' } } }, con(f, { estado: 'en pausa' }))],
        ['no se guardó', 'vuelve a lo de antes; ⚠ al final y, debajo, el porqué y «reintentar», hasta que se atienda',
            d({ estados: { estado: 'error' }, cambios: { estado: { antes: 'en curso', ahora: 'en pausa', falla: 'telar no contestó (sin conexión con el servidor)' } } })],
        ['otro lo cambió', 'el archivo cambió mientras se miraba (409): lo de ahora, de quién, y las dos salidas; nada se pisó',
            d({ estados: { estado: 'error' }, cambios: { estado: choque } }, con(f, { estado: 'terminada' }))],
        ['solo lectura', 'sin fondo ni clic; al pasar el mouse, el candado, y en su globo por qué y dónde se cambia',
            detalle({ ...f, pmo: true }, { barra: false, campos: [CLIENTE, PLAZO] }).replace('class="campo tipo-texto solo-lectura"', 'class="campo tipo-texto solo-lectura hover"')],
        ['vacío', 'lo que dice `vacio`, tenue; el editor ofrece «quitar» solo si tiene valor', d({ campos: [RESPONSABLE, PLAZO, PASO] }, con(f, { responsable: '', plazo: '', paso: '' }))],
        ['en capas', 'vacío, vale lo que dice otra fuente: su valor y, tenue, de dónde sale; todas, en su globo', enCapas(CAPAS('', 'bruno'))],
        ['en capas, a mano', 'lo dicho a mano manda sobre la otra fuente', enCapas(CAPAS('bruno', 'bruno'))],
        ['en capas, en conflicto', 'lo dicho a mano y la otra fuente difieren: qué dice ella, y llevarle lo dicho (pregunta antes) o dejarlo así', enCapas(CAPAS('ana', 'bruno', false))],
        ['en capas, a propósito', 'se dejó así: no avisa más mientras ninguno de los dos cambie', enCapas(CAPAS('ana', 'bruno', true))],
        ['fuera de la lista', 'lo que el archivo dice y no está entre sus valores: tal cual, en el de cuidado (su globo lo dice)', d({ campos: [ESTADO] }, con(f, { estado: 'revisión' }))],
    ];
}

/** Las escenas de la lista en el teléfono, donde la tabla no cabe: [nombre, nota, html]. */
function escenasLista(): [string, string, string][] {
    const ys = xs().slice(0, 3);
    const junto = (html: string) => `<div class="cat-ce-junto">${html}</div>`;
    const [a, ...resto] = ys;
    const pie = CE.lineaCambio(ESTADO, { antes: 'en curso', ahora: 'en pausa' }, { titulo: 'Faro' }).replace('class="campo-linea', 'class="campo-linea al-pie');
    return [
        ['quieto', 'la tabla no cabe: la lista de ítems, con el círculo del estado y el plazo', listaTelefono(ys)],
        ['el círculo', 'un toque abre el menú del estado junto a él (no cicla)', listaTelefono([a], 'faro') + junto(editorDe(ESTADO, a)) + listaTelefono(resto)],
        ['el ⋯', 'cada campo, con su valor; los que no se cambian, apagados con su porqué. Elegir uno abre su editor',
            listaTelefono([a], 'faro') + junto(menuDeMuestra(`cambiar · ${a.nombre}`, 'campos', opcionesCampos(a), { sel: 0 })) + listaTelefono(resto)],
        ['guardado', 'la línea de cambio, al pie de la lista', listaTelefono([con(a, { estado: 'en pausa' }), ...resto]) + pie],
    ];
}

/** Las escenas de la tabla: [nombre, nota, html]. */
function escenasTabla(): [string, string, string][] {
    const ys = xs().slice(0, 3);
    const t = (p: Parameters<typeof tabla>[1], zs = ys) => tabla(zs, p);
    const enPausa = ys.map((o, i) => (i === 0 ? con(o, { estado: 'en pausa' }) : o));
    const pie = (c: CE.Campo, cambio: CE.Cambio) => CE.lineaCambio(c, cambio, { titulo: 'Faro' }).replace('class="campo-linea', 'class="campo-linea al-pie');
    return [
        ['quieto', 'el círculo del estado en su ranura; las celdas, en palabras', t({})],
        ['al pasar el mouse', 'la fila, su fondo; la celda que se cambia, su línea de abajo tenue', t({ hover: 'faro:responsable' }).replace('class="cat-ce-fila" role="row" data-obj="faro"', 'class="cat-ce-fila hover" role="row" data-obj="faro"')],
        ['la fila elegida', '↑ ↓ eligen la fila (su fondo); ⏎ la abre, → entra a sus celdas', t({ elegida: { fila: 0, celda: null }, foco: true })],
        ['la celda elegida', '← → entre las que se cambian: su línea abajo en el acento; ⏎ o espacio abre su editor', t({ elegida: { fila: 0, celda: 1 }, foco: true })],
        ['editando', 'el mismo editor del detalle, junto a la celda', t({ elegida: { fila: 0, celda: 0 }, estados: { 'faro:estado': 'editando' }, extra: { fila: 0, html: editorDe(ESTADO, ys[0]) } })],
        ['en capas', 'el nombre y, tenue, de dónde sale (se corta primero); ⚠ si hay un conflicto abierto; todo, en su globo',
            [CAPAS('ana', 'bruno', false), CAPAS('', 'bruno'), CAPAS('ana', 'bruno', true)].map(cs => `<div class="cat-ce-celda">${CE.campoCelda({ campo: RESPONSABLE,
                valor: CE.loQueRige(cs), capas: cs, de: 'iniciativa:faro' })}</div>`).join('')],
        ['editando un número', 'aquí mismo, en la celda', t({ elegida: { fila: 0, celda: 3 }, estados: { 'faro:horas': 'editando' }, escrito: { 'faro:horas': { texto: '14' } } })],
        ['guardando', 'la celda ya dice lo nuevo, con el círculo que gira', t({ estados: { 'faro:estado': 'guardando' } }, enPausa)],
        ['guardado', '✓ en la celda; la línea de cambio, al pie de la tabla: debajo de la fila correría las de abajo',
            t({ estados: { 'faro:estado': 'guardado' }, pie: pie(ESTADO, { antes: 'en curso', ahora: 'en pausa' }) }, enPausa)],
        ['no se guardó', '⚠ en la celda (lo de antes); el porqué y «reintentar», al pie',
            t({ estados: { 'faro:estado': 'error' }, pie: pie(ESTADO, { antes: 'en curso', ahora: 'en pausa', falla: 'telar no contestó (sin conexión con el servidor)' }) })],
        ['solo lectura', 'una celda que no se cambia no tiene línea ni clic; su globo dice por qué (el plazo de Riego, del PMO)',
            tabla([xs()[5]], { hover: 'riego:plazo' })],
    ];
}

export function seccionEstados<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string, tel = false): string {
    const grupo = (titulo: string, escenas: [string, string, string][]) => {
        const h = [`<h3 class="cat-ce-h">${esc(titulo)}</h3><div class="cat-grilla" style="${grilla}">${titulos}`];
        for (const [nombre, nota, html] of escenas) {
            h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
            for (const c of columnas) h.push(celda(c, `<div class="cat-campos">${html}</div>`));
        }
        h.push('</div>');
        return h.join('');
    };
    return '<section class="cat-ce">'
        + parrafo('Un valor de un objeto que se cambia donde se ve (<code>componentes/campo-editable.ts</code>, <code>media/css/campo.css</code>, tokens '
            + '<code>--campo-…</code>; la propuesta, <code>docs/propuestas/campos-editables.md</code>). <b>Dos formas, un editor</b>: en un detalle, una fila '
            + '«etiqueta · valor», como los datos del detalle de un proyecto; en una tabla, la celda de su columna. Al pasar el mouse o con el foco, el fondo '
            + 'del hover y una pista al final: <b>⌄</b> abre una lista junto al valor (una lista cerrada, una persona, una fecha), <b>✎</b> se escribe ahí mismo '
            + '(un texto, un número). <b>Al elegir se guarda al tiro</b>: el campo ya dice lo nuevo y su final cuenta cómo va (gira, ✓, ⚠); lo que pasó, con '
            + 'su salida (deshacer, reintentar), lo dice la línea de cambio. Lo que no se cambia lleva un candado y dice por qué. Iniciativas inventadas; '
            + 'nada se escribe.')
        + grupo('en un detalle', escenasDetalle())
        + (tel ? grupo('en una lista (el teléfono)', escenasLista()) : grupo('en una tabla', escenasTabla())) + '</section>';
}

// ── la pestaña «editores»: cada tipo, abierto ──

function escenasEditores(): [string, string, string][] {
    const f = faro();
    const junto = (c: CE.Campo, html: string, o = f) => detalle(o, { barra: false, campos: [c], estados: { [c.clave]: 'editando' }, extra: { [c.clave]: html } });
    return [
        ['lista cerrada, con señal', 'el estado: cada valor con su círculo (el de la fila); la de ahora, ✓ en el acento, y el menú abre en ella', junto(ESTADO, editorDe(ESTADO, f))],
        ['lista cerrada, con ícono', 'el área: su ícono en su color (`--c` tiñe la ranura y el nombre)', junto(AREA, editorDe(AREA, f))],
        ['lista abierta', 'los valores que ya se usan; al final, cómo se escribe otro', junto(ZONA, editorDe(ZONA, f))],
        ['lista abierta, buscando', 'lo que calza y, al final, lo escrito como valor nuevo (si ya está, no se ofrece otra vez)', junto(ZONA, editorDe(ZONA, f, 'no'))],
        ['persona', 'quien mira primero («tú»), las demás en orden; «quitar» al último, en rojo, si se puede dejar sin nadie', junto(RESPONSABLE, editorDe(RESPONSABLE, f))],
        ['persona, buscando', 'el filtro es el buscador de la casa: «car» deja a Carla; ⏎ la elige', junto(RESPONSABLE, editorDe(RESPONSABLE, f, 'car'))],
        ['fecha', 'las rápidas con su día (las mismas de las tareas y de foco: hoy, mañana, el viernes, el lunes, en una semana, fin de mes)', junto(PLAZO, editorDe(PLAZO, f))],
        ['fecha escrita', 'lo escrito se lee como fecha y va primero, con cuánto falta: «3 dic», «3/12», «vie», «+2d», «+1s», «2026-12-03»', junto(PLAZO, editorDe(PLAZO, f, '9 dic'))],
        ['fecha que no existe', 'lo escrito no es una fecha: dice por qué y cómo se escribe; ⏎ no hace nada', junto(PLAZO, editorDe(PLAZO, f, '31 nov'))],
        ['texto', 'aquí mismo, en una línea, hasta su largo', detalle(f, { barra: false, campos: [PASO], estados: { paso: 'editando' }, escrito: { paso: { texto: 'mandarle el borrador a Bruno' } } })],
        ['número', 'con su unidad al lado; ↑ ↓ suben y bajan de a uno', detalle(f, { barra: false, campos: [HORAS], estados: { horas: 'editando' }, escrito: { horas: { texto: '12' } } })],
    ];
}

export function seccionEditores<C>(columnas: C[], celda: Celda<C>, titulos: string, grilla: string): string {
    const h = ['<section class="cat-ce">',
        parrafo('El editor sale del tipo del campo, no de la pantalla. <b>Lista cerrada y persona</b>: el menú de la casa (<code>ui.menu</code>, filas '
            + '<code>item()</code>), junto al valor, con su filtro, su ícono o su señal y su color; la de ahora, ✓ en el acento (<code>marcada</code>, nuevo en '
            + '<code>OpcionMenu</code>), y abre marcada. <b>Fecha</b>: el mismo menú, con las rápidas, y lo escrito leído como fecha. <b>Texto y número</b>: '
            + 'aquí mismo. En todos, ⎋ deja lo de antes.'),
        `<div class="cat-grilla" style="${grilla}">${titulos}`];
    for (const [nombre, nota, html] of escenasEditores()) {
        h.push(`<div class="cat-nombre" title="${esc(nota)}">${esc(nombre)}<span class="dim"> · ${esc(nota)}</span></div>`);
        for (const c of columnas) h.push(celda(c, `<div class="cat-campos">${html}</div>`));
    }
    h.push('</div></section>');
    return h.join('');
}

// ── la pestaña «probar»: el detalle y la tabla de verdad, con el menú de la casa y guardar de mentira ──

type Proximo = 'bien' | 'falla' | 'choque';
interface Vivo {
    datos: Iniciativa[];
    sel: string;
    pos: CE.Posicion;
    estados: Map<string, CE.EstadoCampo>;
    /** lo último que pasó (la línea de cambio), de qué campo, desde dónde se cambió (la línea va ahí: en el detalle, bajo
     *  el campo; en la tabla, al pie) y hasta cuándo se ve */
    ultimo: { k: string; cambio: CE.Cambio; hasta: number; forma: 'fila' | 'celda' } | null;
    editando: { k: string; escrito: string; problema?: string; forma: 'fila' | 'celda' } | null;
    proximo: Proximo;
}
const vivo: Vivo = { datos: copia(), sel: 'faro', pos: { fila: 0, celda: null }, estados: new Map(), ultimo: null, editando: null, proximo: 'bien' };
const DESHACER_MS = 8000;
/** cuántas veces se guardó: el reloj de una vieja no apaga el ✓ de una nueva */
let guardados = 0;
const GUARDAR_MS = 700;

let entorno: { tel: boolean; celda: (html: string) => string; avisar: (t: string) => void } | null = null;

const porId = (id: string) => vivo.datos.find(x => x.id === id);
const clave = (id: string, campo: string) => `${id}:${campo}`;
const partir = (k: string): [Iniciativa, CE.Campo] => {
    const [id, c] = k.split(':');
    const o = porId(id)!;
    return [o, campoDe(o, [...CAMPOS_DETALLE].find(x => x.clave === c)!)];
};

/** El cuerpo de la pestaña viva: lo que pasa al guardar, el detalle de la elegida y la tabla (en el teléfono, la lista). */
function cuerpoVivo(): string {
    const chip = (k: Proximo, texto: string, ayuda: string) => `<a class="chip${vivo.proximo === k ? ' si' : ''}" data-ce-proximo="${k}" title="${esc(ayuda)}">${esc(texto)}</a>`;
    const control = `<div class="cat-ce-control"><span class="dim">lo próximo que guardes</span>`
        + chip('bien', 'se guarda', 'guarda, con 8 segundos para deshacer')
        + chip('falla', 'no se guarda', 'telar no contesta: vuelve a lo de antes y dice por qué')
        + chip('choque', 'otro lo cambió', 'el archivo cambió mientras lo mirabas (un 409): no pisa nada')
        + `<a class="chip" data-ce-reiniciar title="los datos inventados de nuevo">de nuevo</a></div>`;
    const o = porId(vivo.sel) ?? vivo.datos[0];
    const de = (k: string) => k.startsWith(`${o.id}:`) ? k.slice(o.id.length + 1) : '';
    const estadosDetalle: Record<string, CE.EstadoCampo> = {};
    const estadosTabla: Record<string, CE.EstadoCampo> = {};
    for (const [k, e] of vivo.estados) { estadosTabla[k] = e; if (de(k)) estadosDetalle[de(k)] = e; }
    const ed = vivo.editando;
    if (ed) { (ed.forma === 'fila' ? estadosDetalle : estadosTabla)[ed.forma === 'fila' ? de(ed.k) : ed.k] = 'editando'; }
    const u = vivo.ultimo && vivo.ultimo.hasta > Date.now() ? vivo.ultimo : null;
    // la línea, donde se cambió (en el teléfono, siempre en el detalle: la lista no tiene pie)
    const enDetalle = !!u && u.forma === 'fila';
    const cambiosDetalle: Record<string, CE.Cambio> = u && enDetalle && de(u.k) ? { [de(u.k)]: u.cambio } : {};
    const det = detalle(o, { estados: estadosDetalle, cambios: cambiosDetalle,
        escrito: ed?.forma === 'fila' && de(ed.k) ? { [de(ed.k)]: { texto: ed.escrito, problema: ed.problema } } : {} });
    let lista: string;
    const [uo, uc] = u ? partir(u.k) : [null, null];
    const pie = u && !enDetalle && uo && uc ? CE.lineaCambio(uc, u.cambio, { titulo: uo.nombre, de: `iniciativa:${uo.id}` }).replace('class="campo-linea', 'class="campo-linea al-pie') : '';
    if (entorno?.tel) lista = listaTelefono(vivo.datos, vivo.sel) + pie;
    else {
        lista = tabla(vivo.datos, { elegida: vivo.pos, estados: estadosTabla, pie,
            escrito: ed?.forma === 'celda' ? { [ed.k]: { texto: ed.escrito, problema: ed.problema } } : {} });
    }
    const izq = entorno?.celda(`<div class="cat-campos cat-ce-pantalla">${barraPantalla({ nombre: 'iniciativas', ayuda: 'inventadas' })}${lista}</div>`) ?? '';
    const der = entorno?.celda(`<div class="cat-campos cat-ce-pantalla">${det}</div>`) ?? '';
    return control + `<div class="cat-ce-vivo">${izq}${der}</div>`;
}

/** Repinta solo la pestaña viva (no el catálogo entero: perdería el foco), y deja el foco donde iba. */
function repintar(foco?: string): void {
    const raiz = document.getElementById('cat-ce-vivo');
    if (!raiz) return;
    const antes = foco ?? focoActual();
    raiz.innerHTML = cuerpoVivo();
    if (antes) {
        const el = raiz.querySelector<HTMLElement>(antes);
        if (el) { el.focus({ preventScroll: true }); if (el instanceof HTMLInputElement) el.setSelectionRange(el.value.length, el.value.length); }
    }
}
/** Dónde está el foco ahora, como un selector que sobrevive al repintado. */
function focoActual(): string | undefined {
    const a = document.activeElement as HTMLElement | null;
    if (!a?.closest('#cat-ce-vivo')) return undefined;
    if (a.classList.contains('campo-input')) return '.campo-input';
    if (a.classList.contains('cat-ce-tabla')) return '.cat-ce-tabla';
    const f = a.closest<HTMLElement>('.campo[data-campo]');
    return f ? `.campo[data-campo="${f.dataset.campo}"]` : undefined;
}

/** Guardar, de mentira: lo nuevo se ve al tiro, girando; a los 700 ms, guardado (con deshacer), o falla, o chocó con otro,
 *  según lo que se pidió arriba (y vuelve a «se guarda»). */
function guardar(k: string, valor: string, antes: string, foco?: string, forma: 'fila' | 'celda' = foco === '.cat-ce-tabla' ? 'celda' : 'fila'): void {
    const [o, c] = partir(k);
    if (valor === antes) return;
    o.valores[c.clave] = valor;
    // lo último es uno solo: el ✓ o el ⚠ de lo de antes se va con su línea (lo que no se guardó ya volvió a lo de antes)
    for (const [k2, e] of vivo.estados) if (e === 'guardado' || e === 'error') vivo.estados.delete(k2);
    const vez = ++guardados;
    vivo.estados.set(k, 'guardando');
    vivo.ultimo = null;
    repintar(foco);
    const como = vivo.proximo;
    vivo.proximo = 'bien';
    setTimeout(() => {
        if (como === 'falla') {
            o.valores[c.clave] = antes;
            vivo.estados.set(k, 'error');
            vivo.ultimo = { k, forma, cambio: { antes, ahora: valor, falla: 'telar no contestó (sin conexión con el servidor)' }, hasta: Infinity };
        } else if (como === 'choque') {
            const suyo = otroValor(c, antes, valor);
            o.valores[c.clave] = suyo;
            vivo.estados.set(k, 'error');
            vivo.ultimo = { k, forma, cambio: { antes, ahora: valor, choque: { valor: suyo, quien: 'Bruno', cuando: 'hace 2 min' } }, hasta: Infinity };
        } else {
            vivo.estados.set(k, 'guardado');
            vivo.ultimo = { k, forma, cambio: { antes, ahora: valor }, hasta: Date.now() + DESHACER_MS };
            setTimeout(() => {
                if (vez !== guardados) return;
                if (vivo.estados.get(k) === 'guardado') vivo.estados.delete(k);
                if (vivo.ultimo?.k === k && vivo.ultimo.hasta <= Date.now()) vivo.ultimo = null;
                repintar();
            }, DESHACER_MS + 50);
        }
        repintar();
    }, GUARDAR_MS);
}
/** Lo que «otro» dejó escrito: uno que no es ni el de antes ni el elegido. */
function otroValor(c: CE.Campo, antes: string, mio: string): string {
    const ops = (c.opciones ?? []).map(x => x.valor).filter(v => v !== antes && v !== mio);
    if (ops.length) return ops[ops.length - 1];
    if (c.tipo === 'fecha') return CE.sumarDias(HOY, 21);
    if (c.tipo === 'numero') return String(Number(mio || 0) + 5);
    return `${mio} (otra versión)`;
}

function deshacer(): void {
    const u = vivo.ultimo;
    if (!u || u.cambio.falla || u.cambio.choque || u.cambio.deshecho) return;
    const [o, c] = partir(u.k);
    o.valores[c.clave] = u.cambio.antes;
    vivo.estados.delete(u.k);
    vivo.ultimo = { ...u, cambio: { ...u.cambio, deshecho: true }, hasta: Date.now() + 3000 };
    setTimeout(() => { if (vivo.ultimo?.cambio.deshecho && vivo.ultimo.hasta <= Date.now()) { vivo.ultimo = null; repintar(); } }, 3050);
    repintar();
}

/** Abre el editor de un campo: el menú de la casa para una lista, una persona o una fecha, junto a `ancla` (un selector:
 *  repintar cambia los elementos; sin él, el valor en el detalle o la celda en la tabla); aquí mismo para un texto o un
 *  número. `forma`: desde dónde se cambia (el detalle o la lista), que dice dónde va la línea de cambio. Un texto o un
 *  número que no tiene columna en la lista (o en el teléfono, que no tiene columnas) se escribe en el detalle. */
async function editar(k: string, forma: 'fila' | 'celda', ancla?: string): Promise<void> {
    const [o, c] = partir(k);
    if (c.soloLectura) { entorno?.avisar(`${c.nombre}: ${c.soloLectura}`); return; }
    const antes = o.valores[c.clave] ?? '';
    const conColumna = !entorno?.tel && COLUMNAS.some(x => x.clave === c.clave);
    if ((c.tipo === 'texto' || c.tipo === 'numero') && forma === 'celda' && !conColumna) { vivo.sel = o.id; forma = 'fila'; }
    const foco = forma === 'fila' ? `.campo[data-campo="${c.clave}"]` : entorno?.tel ? undefined : '.cat-ce-tabla';
    if (c.tipo === 'texto' || c.tipo === 'numero') {
        vivo.editando = { k, escrito: antes, forma };
        repintar('.campo-input');
        document.querySelector<HTMLInputElement>('#cat-ce-vivo .campo-input')?.select();
        return;
    }
    vivo.editando = { k, escrito: '', forma };
    repintar(foco);
    const sel = ancla ?? (forma === 'fila' ? `.campo[data-campo="${c.clave}"] .campo-valor` : `.cat-ce-fila[data-obj="${o.id}"] .celda.col-${c.clave}`);
    const junto = document.querySelector(`#cat-ce-vivo ${sel}`) ?? document.getElementById('cat-ce-vivo')!;
    const m = await import('../web/interfaz');
    let elegido: string | undefined;
    if (c.tipo === 'fecha') elegido = await editorFecha(c, antes, junto, tituloEditor(c, o));
    else {
        const ops = CE.opcionesEditor(c, antes, { yo: YO });
        const i = await m.menu(ops, junto, { titulo: tituloEditor(c, o), placeholder: c.plural ?? c.nombre });
        elegido = i === undefined ? undefined : ops[i].valor;
    }
    vivo.editando = null;
    if (elegido === undefined || elegido === antes) { repintar(foco); return; }
    guardar(k, elegido, antes, foco, forma);
}

/** El editor de una fecha: el menú de la casa (sus clases, su filtro, sus teclas), con lo escrito leído como fecha. */
async function editorFecha(c: CE.Campo, valor: string, junto: Element, titulo: string): Promise<string | undefined> {
    const { abrirVentana } = await import('../web/ventana');
    return abrirVentana<string>({ lugar: 'junto', titulo, clase: 'ventana-menu',
        campo: barraBuscar({ placeholder: 'para cuándo', ayuda: '3 dic, 3/12, vie, +2d, +1s o 2026-12-03 · ⏎ esa · ⎋ cerrar' }),
        cuerpo: '<div class="ventana-lista m-lista"></div>' }, {
        junto, foco: 'input.buscar', clase: 'ventana-menu',
        montar: (d, responder) => {
            const filtro = d.querySelector<HTMLInputElement>('input.buscar')!;
            const lista = d.querySelector<HTMLElement>('.m-lista')!;
            let vis: CE.OpcionEditor[] = [], sel = 0;
            const pintar = (inicio = false) => {
                const f = CE.opcionesFecha(c, valor, filtro.value);
                vis = f.opciones.filter(x => !x.separador);
                if (inicio) sel = Math.max(0, vis.findIndex(x => x.marcada));
                sel = Math.min(sel, Math.max(0, vis.length - 1));
                lista.innerHTML = filasMenu(f.opciones, sel, f.problema);
                lista.querySelector('.activa')?.scrollIntoView({ block: 'nearest' });
            };
            filtro.addEventListener('input', () => { sel = 0; pintar(); });
            filtro.addEventListener('keydown', e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, vis.length - 1); pintar(); }
                if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); pintar(); }
                if (e.key === 'Enter') { e.preventDefault(); if (vis[sel]) responder(vis[sel].valor); }
                if (e.key === 'Escape') { e.preventDefault(); responder(undefined); }
                e.stopPropagation();
            });
            lista.addEventListener('click', e => { const f = (e.target as HTMLElement).closest<HTMLElement>('.item[data-k]'); if (f) responder(vis[Number(f.dataset.k)].valor); });
            pintar(true);
        },
    });
}

/** Guarda lo escrito en un texto o un número (si sirve); si no, lo dice y sigue. `salir`: un clic afuera o ⇥, que dejan
 *  lo de antes (lo decidió la persona el 26-nov: no se guarda a medias). */
function terminarEscrito(salir = false): void {
    const ed = vivo.editando;
    if (!ed) return;
    const [o, c] = partir(ed.k);
    // una lista, una persona o una fecha se eligen en su menú: aquí no hay nada escrito que guardar
    if (c.tipo !== 'texto' && c.tipo !== 'numero') return;
    if (salir) { vivo.editando = null; repintar(); return; }
    const v = CE.validar(c, ed.escrito);
    if ('problema' in v) {
        ed.problema = v.problema;
        repintar('.campo-input');
        return;
    }
    vivo.editando = null;
    const foco = ed.forma === 'fila' ? `.campo[data-campo="${c.clave}"]` : '.cat-ce-tabla';
    if (v.valor === (o.valores[c.clave] ?? '')) { repintar(salir ? undefined : foco); return; }
    guardar(ed.k, v.valor, o.valores[c.clave] ?? '', salir ? undefined : foco);
}

/** Lo que va en la pestaña: la pide el catálogo con su primer tema, y se arma de nuevo con cada repintado. */
export function seccionProbar(celda: (html: string) => string, tel: boolean, avisar: (t: string) => void): string {
    entorno = { tel, celda, avisar };
    return '<section class="cat-ce">'
        + parrafo('<b>De verdad</b>, con iniciativas inventadas: el menú de la casa, el teclado y deshacer. Un clic en un dato del detalle o en una celda '
            + 'de la tabla abre su editor; el círculo de una fila, el de su estado (un clic abre el menú: no cicla). En la tabla, ⇥ llega a ella, ↑ ↓ '
            + 'eligen la fila (su detalle, a la derecha), → entra a sus celdas y ⏎ abre la elegida. Guardar es de mentira y tarda 700 ms; arriba se pide '
            + 'qué pasa con lo próximo. Con «teléfono» (arriba), la tabla pasa a ser la lista.')
        + `<div id="cat-ce-vivo">${cuerpoVivo()}</div></section>`;
}

/** Un clic en la pestaña viva (o en las quietas, que dicen qué harían): true si era suyo. */
export function atender(t: HTMLElement, avisar: (texto: string) => void): boolean {
    if (!t.closest('.cat-ce, .cat-ce-vivo')) return false;
    const enVivo = !!t.closest('#cat-ce-vivo');
    const px = t.closest<HTMLElement>('[data-ce-proximo]');
    if (px) { vivo.proximo = px.dataset.ceProximo as Proximo; repintar(); return true; }
    if (t.closest('[data-ce-reiniciar]')) { Object.assign(vivo, { datos: copia(), sel: 'faro', pos: { fila: 0, celda: null }, estados: new Map(), ultimo: null, editando: null, proximo: 'bien' }); repintar(); return true; }
    if (!enVivo) {
        const a = t.closest<HTMLElement>('[data-accion]');
        if (a) avisar(a.dataset.accion === 'campo-editar' ? `abriría el editor de «${a.dataset.campo}» (en «probar», de verdad)` : `haría «${a.dataset.accion}»`);
        return true;
    }
    if (t.closest('.campo-input')) return true;
    if (vivo.editando && (vivo.editando.forma === 'fila' || !t.closest('.celda.editando'))) terminarEscrito(true);
    // uno que no se cambia: un clic dice por qué (en el teléfono no hay globo)
    const ro = t.closest<HTMLElement>('.campo.solo-lectura, .celda.solo-lectura');
    if (ro) { avisar(ro.title); return true; }
    const a = t.closest<HTMLElement>('[data-accion]');
    const accion = a?.dataset.accion ?? '';
    const k = vivo.ultimo?.k ?? '';
    if (accion === 'campo-deshacer') { deshacer(); return true; }
    if (accion === 'campo-reintentar' || accion === 'campo-mio') {
        const u = vivo.ultimo;
        if (u) { const [o, c] = partir(u.k); vivo.estados.delete(k); guardar(u.k, u.cambio.ahora, o.valores[c.clave] ?? '', undefined, u.forma); }
        return true;
    }
    if (accion === 'campo-suyo') { vivo.estados.delete(k); vivo.ultimo = null; repintar(); return true; }
    if (accion === 'campo-editar') {
        const fila = a!.closest<HTMLElement>('.cat-ce-fila');
        const id = fila?.dataset.obj ?? vivo.sel;
        if (fila) { vivo.sel = id; vivo.pos = { fila: vivo.datos.findIndex(x => x.id === id), celda: COLUMNAS.findIndex(c => c.clave === a!.dataset.campo) }; }
        void editar(clave(id, a!.dataset.campo ?? ''), fila ? 'celda' : 'fila');
        return true;
    }
    if (accion === 'ce-circulo') {
        const id = a!.dataset.de ?? vivo.sel;
        vivo.sel = id;
        void editar(clave(id, 'estado'), 'celda', `.cat-ce-fila[data-obj="${id}"] .cat-ce-circulo`);
        return true;
    }
    // en el teléfono, el círculo de la fila de la lista (una ranura de item(), sin acción propia)
    const ranura = t.closest<HTMLElement>('.cat-ce-item .item-ranura');
    if (ranura) {
        const id = ranura.closest<HTMLElement>('.cat-ce-item')!.dataset.id ?? vivo.sel;
        vivo.sel = id;
        void editar(clave(id, 'estado'), 'celda', `.cat-ce-item[data-id="${id}"] .item-ranura`);
        return true;
    }
    if (accion === 'ce-menu') { void menuCampos(a!.dataset.de ?? a!.dataset.id ?? vivo.sel, a!); return true; }
    if (accion === 'ce-sel') { vivo.sel = a!.dataset.id ?? vivo.sel; repintar(); return true; }
    const fila = t.closest<HTMLElement>('.cat-ce-fila[data-obj]');
    if (fila) { vivo.sel = fila.dataset.obj!; vivo.pos = { fila: vivo.datos.findIndex(x => x.id === vivo.sel), celda: null }; repintar('.cat-ce-tabla'); return true; }
    if (a) avisar(`haría «${accion}»`);
    return true;
}

/** El ⋯ de una fila: cada campo que se cambia, y lo elegido abre su editor (en el teléfono, la única puerta a los que no
 *  caben en la fila). */
async function menuCampos(id: string, junto: Element): Promise<void> {
    const anclaMenu = entorno?.tel ? `.cat-ce-item[data-id="${id}"] .item-menu` : `.cat-ce-fila[data-obj="${id}"] .cat-ce-menu-fila`;
    const o = porId(id);
    if (!o) return;
    vivo.sel = id;
    const cs = CAMPOS_DETALLE.map(c => campoDe(o, c));
    const ops = opcionesCampos(o);
    const m = await import('../web/interfaz');
    const i = await m.menu(ops, junto, { titulo: `cambiar · ${o.nombre}`, placeholder: 'campos' });
    if (i === undefined) return;
    repintar();
    await editar(clave(id, cs[i].clave), 'celda', anclaMenu);
}

/** Las teclas de la pestaña viva (el catálogo no deja pasar las de sus muestras a la página: esto corre antes, en captura). */
function tecla(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (!t.closest?.('#cat-ce-vivo')) {
        // ⌘Z, con lo último a la vista y sin escribir en otra parte
        if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !/INPUT|TEXTAREA/.test(t.tagName ?? '') && document.getElementById('cat-ce-vivo')
            && vivo.ultimo && vivo.ultimo.hasta > Date.now() && !vivo.ultimo.cambio.falla) { e.preventDefault(); deshacer(); }
        return;
    }
    if (t.classList.contains('campo-input')) {
        const ed = vivo.editando;
        if (!ed) return;
        if (e.key === 'Enter') { e.preventDefault(); ed.escrito = (t as HTMLInputElement).value; terminarEscrito(); return; }
        if (e.key === 'Tab') { e.preventDefault(); terminarEscrito(true); return; }
        if (e.key === 'Escape') { e.preventDefault(); vivo.editando = null; const [, c] = partir(ed.k); repintar(ed.forma === 'fila' ? `.campo[data-campo="${c.clave}"]` : '.cat-ce-tabla'); return; }
        const [, c] = partir(ed.k);
        if (c.tipo === 'numero' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            const n = Number((t as HTMLInputElement).value.replace(',', '.')) || 0;
            (t as HTMLInputElement).value = String(n + (e.key === 'ArrowUp' ? 1 : -1));
            ed.escrito = (t as HTMLInputElement).value;
        }
        return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); deshacer(); return; }
    const fila = t.closest<HTMLElement>('.campo[data-campo]');
    if (fila) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void editar(clave(vivo.sel, fila.dataset.campo!), 'fila'); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const todas = [...fila.closest('.campos')!.querySelectorAll<HTMLElement>('.campo[tabindex]')];
            todas[Math.max(0, Math.min(todas.length - 1, todas.indexOf(fila) + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
        }
        return;
    }
    if (t.classList.contains('cat-ce-tabla')) {
        const editables = COLUMNAS.length;
        const r = CE.teclaTabla(vivo.pos, e.key, vivo.datos.length, editables);
        if (!r) return;
        e.preventDefault();
        vivo.pos = r.pos;
        vivo.sel = vivo.datos[r.pos.fila].id;
        if (r.hacer === 'editar' && r.pos.celda !== null) {
            const c = COLUMNAS[r.pos.celda];
            repintar('.cat-ce-tabla');
            void editar(clave(vivo.sel, c.clave), 'celda');
            return;
        }
        if (r.hacer === 'abrir') entorno?.avisar(`abriría «${vivo.datos[r.pos.fila].nombre}» (aquí, su detalle ya está a la derecha)`);
        repintar('.cat-ce-tabla');
    }
}

/** Lo escrito en un texto o un número, a medida (el catálogo no deja pasar el `input` de sus muestras: esto corre antes). */
function escrito(e: Event): void {
    const t = e.target as HTMLElement;
    if (t.classList?.contains('campo-input') && t.closest('#cat-ce-vivo') && vivo.editando) {
        vivo.editando.escrito = (t as HTMLInputElement).value;
        if (vivo.editando.problema) { vivo.editando.problema = undefined; t.closest('.campo')?.querySelector('.campo-problema')?.remove(); }
    }
}

let montado = false;
/** Las teclas y lo escrito, una vez (antes que los del catálogo, que los paran en sus muestras). */
export function montar(): void {
    if (montado) return;
    montado = true;
    document.addEventListener('keydown', tecla, true);
    document.addEventListener('input', escrito, true);
    // un clic fuera de la pestaña mientras se escribe: guarda lo que sirve (adentro lo atiende `atender`, con el clic)
    document.addEventListener('pointerdown', e => {
        const t = e.target as HTMLElement;
        if (vivo.editando && !t.closest?.('#cat-ce-vivo')) setTimeout(() => terminarEscrito(true), 0);
    }, true);
}

// ── la pestaña «teclado» ──

export const TECLAS: { donde: string; teclas: [string, string][] }[] = [
    { donde: 'en un detalle', teclas: [
        ['⇥ · ⇧⇥', 'de un campo al siguiente (cada uno es un botón)'], ['↑ ↓', 'lo mismo, en la lista de campos'],
        ['⏎ · espacio', 'abre su editor'], ['⎋', 'cierra el editor sin cambiar nada'], ['⌘Z', 'deshace lo último, mientras su línea se ve']] },
    { donde: 'en una tabla', teclas: [
        ['⇥', 'llega a la tabla (una sola parada; adentro se mueve con las flechas)'], ['↑ ↓ · Inicio Fin', 'la fila elegida'],
        ['⏎', 'sin celda: abre la fila (su detalle)'], ['→ · ←', 'entra a sus celdas y pasa de una a otra (← desde la primera, sale)'],
        ['⏎ · espacio', 'en una celda: abre su editor junto a ella'], ['⎋', 'cierra el editor; sin editor, suelta la celda']] },
    { donde: 'en un editor de lista (el menú)', teclas: [
        ['escribir', 'filtra (y en una fecha, se lee como fecha)'], ['↑ ↓', 'la opción marcada (abre en la de ahora)'], ['⏎', 'elige y guarda'], ['⎋', 'cierra']] },
    { donde: 'escribiendo un texto o un número', teclas: [
        ['⏎ · ⌘⏎', 'guarda (si sirve; si no, dice por qué y sigue)'], ['⎋ · ⇥', 'deja lo de antes'], ['clic afuera', 'deja lo de antes: no se guarda a medias'],
        ['↑ ↓', 'en un número, de a uno']] },
];

export function seccionTeclado(): string {
    const filas = TECLAS.map(g => `<tr><th colspan="2">${esc(g.donde)}</th></tr>`
        + g.teclas.map(([k, que]) => `<tr><td class="cat-ce-tecla">${esc(k)}</td><td>${esc(que)}</td></tr>`).join('')).join('');
    return '<section class="cat-ce">'
        + parrafo('Todo se cambia sin mouse. <b>Ninguna letra</b>: en el dashboard las letras son atajos que encargan trabajo de verdad, así que '
            + 'una tabla no se apropia de «e» para el estado. Las flechas, ⏎, espacio y ⎋ solo valen con el foco adentro; lo demás sigue de largo.')
        + `<table class="cat-ce-teclas">${filas}</table></section>`;
}

// ── la pestaña «declaración» ──

export function seccionDeclaracion(): string {
    const bloque = (titulo: string, codigo: string) => `<h3 class="cat-ce-h">${esc(titulo)}</h3><pre class="cat-ce-codigo">${esc(codigo)}</pre>`;
    return '<section class="cat-ce">'
        + parrafo('Qué se puede cambiar lo declara <b>el tipo de objeto</b>, con sus valores, no cada pantalla. telar ya lo hace a medias en tres lugares '
            + '(los <code>estados</code> y <code>opciones</code> de las ideas en <code>.telar/productos.yaml</code>, el vocabulario de <code>[iniciativas]</code> y '
            + 'el <code>editable</code> de cada fecha); la propuesta los junta en una forma, <code>campos</code>, que se lee igual de un perfil, de un YAML de '
            + 'producto y del manifiesto de un módulo, y que telar entrega con el objeto. El detalle, en <code>docs/propuestas/campos-editables.md</code>.')
        + bloque('un campo', `campos:
  estado:
    tipo: lista                 # lista · persona · fecha · texto · numero
    valores: [idea, en preparación, en curso, en pausa, terminada, descartada]
    sinonimos: { activo: en curso }
    en: "{frontmatter:estado}"  # dónde vive: una clave del frontmatter, o {campo:Estado}, la celda de su tabla
  responsable:
    tipo: persona               # las del equipo, y quienes ya son responsables de algo
    vacio: sin responsable      # se puede quitar; sin esto, es obligatorio
  plazo:
    tipo: fecha
    vacio: sin plazo
    manda: pmo                  # otra fuente lo manda: se ve, no se cambia (su porqué en el globo)
  horas: { tipo: numero, min: 0, max: 400, unidad: h }
  fase:
    tipo: lista
    confirmar: true             # un repositorio compartido: queda propuesto hasta que quien manda lo confirma`)
        + bloque('proyectos: en el perfil del repositorio (.telar/perfil.yaml), por arquetipo', `arquetipos:
  iniciativa:
    unidad: "iniciativas/*"
    campos: { estado: …, responsable: …, plazo: … }   # como arriba`)
        + bloque('productos: las ideas (.telar/productos.yaml), lo que ya dice crecido', `ideas:
  estados: [idea, evaluando, priorizada, en-curso, lanzada]   # sigue valiendo: es campos.estado
  campos:
    valor: { tipo: lista, valores: [alto, medio, bajo] }                 # antes, opciones.valor
    responsable: { tipo: persona, vacio: sin responsable }               # antes, texto libre`)
        + bloque('un módulo: su manifiesto (modulo.toml), por tipo de objeto', `[objetos.idea.campos.estado]
tipo = "lista"
valores = ["idea", "evaluando", "priorizada"]
escribir = "cambiar"            # la consulta del módulo que lo escribe; sin ella, de solo lectura`)
        + bloque('lo que telar entrega con el objeto (telar objeto <dirección> --json)', `{ "direccion": "iniciativa:trabajo/faro", "version": "sha1:…",
  "campos": { "estado": "en curso", "responsable": "ana", "plazo": "2026-12-04" },
  "editables": {
    "estado": { "tipo": "lista", "nombre": "estado",
                "valores": [{ "valor": "idea", "clase": "idea" }, …] },
    "responsable": { "tipo": "persona", "vacio": "sin responsable",
                     "valores": [{ "valor": "ana", "nombre": "Ana" }, …] },
    "plazo": { "tipo": "fecha", "solo_lectura": "lo manda el PMO: se cambia allá" } } }
# cambiar uno: POST /objetos/<dirección>/campos/<campo> { "valor", "version" }
#   200 lo escrito · 409 cambió (con lo de ahora y de quién) · 422 no es un valor · 403 no es tuyo`)
        + '</section>';
}

// ── la pestaña «dónde está»: el catastro ──

/** Lo que hoy cambia un valor en la página, cómo lo hace y qué pasaría a usar el campo editable (docs/propuestas/
 *  campos-editables.md, «El catastro»). */
export const CATASTRO: { que: string; donde: string; gesto: string; escribe: string; deshacer: string; pasa: string }[] = [
    { que: 'el estado de una iniciativa', donde: 'vistas/dashboard/iniciativas.ts, proyectos.ts `cambiarEstado` → web/campos.ts', gesto: 'clic en el círculo → el menú de su campo junto a él, la de ahora con ✓ (hecho: etapa 2)',
        escribe: 'POST /objetos/proyecto:…/campos/estado, con versión → `estado:` y `estado_desde:`; commit al cerrarse la ventana', deshacer: 'sí: 8 s, ⌘Z; la línea al pie de la lista o bajo «cómo va»', pasa: 'ya pasó' },
    { que: 'prioridad, fecha, responsable, espera, tamaño de una tarea', donde: 'vistas/dashboard/tareas.ts (`camposDeFicha`) → web/campos.ts; su ⋯, `elegirPorRol`',
        gesto: 'en su ficha, cada uno un campo, con el editor junto al valor (hecho: etapa 5); desde el ⋯, ui.elegir al centro con la ✓ de `marcada`',
        escribe: 'POST /tareas/<id>/accion con versión (409) → su archivo; commit y subida aparte', deshacer: 'sí, en la ficha: 8 s, ⌘Z', pasa: 'ya pasó en la ficha; el ⋯ de una fila, pendiente' },
    { que: 'fecha y tamaño desde «tareas»', donde: 'vistas/dashboard/lista-tareas.ts, componentes/casillas.ts', gesto: 'casilla o arrastre; rápidas +1, viernes, lunes (otras que las de la ficha)',
        escribe: 'la acción de la tarea', deshacer: 'no', pasa: 'las rápidas de la fecha, las mismas en todas partes' },
    { que: 'la estrella y hecha de una tarea', donde: 'vistas/dashboard/fila-tarea.ts', gesto: 'un clic alterna (✓ sin confirmar en la fila, con confirmar en la ficha)',
        escribe: 'la acción de la tarea', deshacer: '«reabrir» en su ficha', pasa: 'no: es un interruptor, no un campo; sí la línea de cambio con deshacer' },
    { que: 'una casilla de un README', donde: 'proyectos.ts (⋯), tareas.ts (✓)', gesto: '⋯ → confirma; ✓ de la fila, no', escribe: 'su acción completar → su línea; sin commit',
        deshacer: 'no', pasa: 'la línea de cambio con deshacer' },
    { que: 'prioridad, etiquetas y nombre de un hilo', donde: 'web/ordenes.ts, componentes/prioridad.ts', gesto: 'un clic en su señal: el menú de una lista (hecho); en el ⋯, las mismas; ui.campo (etiquetas, nombre)',
        escribe: 'POST /hilo/<verbo>, estado de telar', deshacer: 'no; la prioridad vuelve sola si falla (la única optimista)', pasa: 'lista; el optimista de la prioridad es el modelo' },
    { que: 'estado y campos de una idea (productos)', donde: 'el módulo (su lienzo, fuera de este repo)', gesto: 'arrastrar a una columna; botones de palabra; <select> e <input> nativos',
        escribe: 'lienzo.pedir("idea") → productos.cambiar, con versión; sin commit', deshacer: 'sí, en su aviso (el único de la página)', pasa: 'lista y persona, por window.lienzo.componentes' },
    { que: '⚙ mundos: fuera de su mundo, tema, arte, modos', donde: 'vistas/dashboard/config/mundos.ts', gesto: 'palabras en fila, la que rige con ✓; el color, ui.elegir con `inicial`',
        escribe: 'agente.toml (commit y subida al rato, temas.subir_luego) o [mundos.<n>] de la máquina', deshacer: 'no', pasa: 'lista (palabras en fila cuando son tres o menos)' },
    { que: 'el horario de un mundo', donde: 'componentes/horario-editor.ts', gesto: 'clic en días; <select> nativo para las horas', escribe: '.telar/mundos.toml, commit y subida',
        deshacer: 'el borrador: «guardar» y «deshacer»', pasa: 'no: es un borrador, se queda; las horas, el editor de número o de lista' },
    { que: '⚙ modos, terminal, pestañas, calendario, glifos, periódicos', donde: 'vistas/dashboard/config/*.ts', gesto: 'celdas con ✓, ui.campo, <select> y range nativos, formularios',
        escribe: 'la configuración de la máquina (algunos, localStorage)', deshacer: 'descartar, en algunos', pasa: 'texto, número y lista donde son un valor suelto' },
    { que: 'filtros y orden', donde: 'componentes/filtros.ts, orden.ts', gesto: 'una palabra o un ícono; otro clic suelta; plegado, ui.menu con ✓', escribe: 'localStorage',
        deshacer: 'otro clic', pasa: 'no: eligen qué se ve, no cambian un dato. Su ✓ es el de `marcada`' },
    { que: 'las notas de un hilo', donde: 'web/notas-hilo.ts', gesto: 'se escribe; se guarda sola a los 600 ms; ⏎ la anota', escribe: 'POST|PATCH /hilos/notas',
        deshacer: '—', pasa: 'no; su «guardando… / guardado / no se guardó» es el modelo del estado del campo' },
    { que: 'los datos del detalle de un proyecto', donde: 'proyectos.ts `htmlDatos` → web/campos.ts', gesto: 'cada dato, un campo: los declarados se cambian; los de su README, con su candado (hecho: etapa 2)',
        escribe: 'POST /objetos/proyecto:…/campos/<campo>, con versión; commit al cerrarse la ventana', deshacer: 'sí: 8 s, ⌘Z; la línea bajo el campo', pasa: 'ya pasó' },
];

/** Un texto con `código` entre comillas invertidas: escapado, y lo de adentro en <code>. */
const conCodigo = (t: string): string => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>');

export function seccionDonde(): string {
    const c = conCodigo;
    const filas = CATASTRO.map(x => `<tr><td>${c(x.que)}</td><td class="dim">${c(x.donde)}</td><td>${c(x.gesto)}</td><td class="dim">${c(x.escribe)}</td>`
        + `<td>${c(x.deshacer)}</td><td>${c(x.pasa)}</td></tr>`).join('');
    return '<section class="cat-ce">'
        + parrafo('Dónde la página cambia un valor hoy y cómo (el catastro de la propuesta). <b>Lo repetido</b>: palabras en fila con ✓ escritas a mano '
            + 'en cada sección de ⚙; menú → acción → releer en las tareas. <b>Lo inconsistente</b>: la de ahora se marca de cinco maneras («ahora», '
            + '«← ahora», «la que tiene», ✓ como ícono, ✓ en HTML); un menú junto al valor (iniciativas) o al centro (tareas, aun después de un ⋯ junto); '
            + 'dos juegos de fechas rápidas; <code>&lt;select&gt;</code> nativos al lado de ui.elegir; unos commitean y otros no; deshacer solo en el '
            + 'módulo de productos y en el borrador del horario; y cómo va lo guardado, casi nunca a la vista.')
        + `<table class="cat-ce-catastro"><tr><th>qué</th><th>dónde</th><th>gesto y forma</th><th>dónde escribe</th><th>deshacer</th><th>con el campo editable</th></tr>${filas}</table></section>`;
}
