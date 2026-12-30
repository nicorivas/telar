// La barra de la derecha (#lado), al ver un hilo. Sus hojas, cada una en su pestaña (componentes/pestanas.ts): la
// **ficha** del hilo de un agente residente (quién es: para, modelo, si es residente, dónde vive; cuánto pesa su
// conversación contra el tope de rotación, su último relevo y su CLAUDE.md, para leer), las **decisiones** abiertas que
// planteó (web/decisiones-hilo.ts: la lista de la pestaña «decisiones» del dashboard, filtrada a las suyas; solo si tiene
// alguna, y al abrir un hilo que tiene, la barra parte en ellas), sus **notas** (web/notas-hilo.ts:
// lo que conviene recordar de su conversación, de la persona o de un hilo o un agente; cualquiera se manda como prompt), los
// **códigos** que nombra el hilo (web/codigos.ts: `H3`, `PEN-07`, `T84`, con lo que es cada uno) y lo que carga su
// **contexto** (web/carga.ts: los archivos generales, lo que leyó, lo que se repite, con lo que pesa cada cosa), y los
// **comentarios** de la persona sobre las respuestas de su agente (web/respuestas.ts: los que marcó en la conversación,
// ⌥C, o la lectura, ⌥L, y si ya le llegaron), siempre: vacía, dice cómo se comenta en la vista que se ve. Aparece en todo
// hilo: las notas, los comentarios y el contexto valen para cualquiera.
//
//   ┌ #lado ─────────────────────────────────────────┐
//   │ [◎ ficha] [⚖ decisiones 2] [✎ notas 2•] [⋯] [›] │  las pestañas, del alto de la barra de al lado; las que no caben,
//   ├────────────────────────────────────────────────┤  al «⋯» (web/pestanas.ts). El punto en «notas», violeta: un hilo
//   │ la hoja abierta (se desplaza)                  │  o un agente dejó una que la persona no ha visto
//   └────────────────────────────────────────────────┘
//
// La hoja de las notas no se redibuja con las demás: su caja guarda lo escrito y el foco (web/notas-hilo.ts la arma una
// vez y la mantiene); la de los comentarios, tampoco (web/respuestas.ts, por lo mismo). Se pliega con su flecha (un cambio en el modo puesto, web/modos.ts); el modo también la oculta.
// Plegada, dice cuántas notas tiene (en violeta si hay nuevas); un clic va a la caja. En el celular no está: las notas,
// en su ventana.

import * as cli from '../cli';
import * as notasHilo from './notas-hilo';
import * as respuestas from './respuestas';
import * as carga from './carga';
import * as codigos from './codigos';
import * as decisionesHilo from './decisiones-hilo';
import type { DeBandeja } from '../vistas/hilos-bandeja';
import { esc, fechaCorta } from '../estilo';
import { ayudaOperando, operandoDeFicha, textoOperando } from '../componentes/operando';
import * as glifos from './glifos';
import { caja } from './markdown';
import * as modos from './modos';
import { modelo } from '../modelo';
import * as ui from './ui';
import { I } from './iconos';
import { pestanas, type Pestana } from '../componentes/pestanas';
import { acomodar } from './pestanas';

/** cada cuánto se relee la ficha mientras se ve el mismo hilo. Deuda: el peso de la conversación y su contexto los
 *  escribe el agente en su archivo, que nadie numera (web/cambios.ts) */
const CADA = 30 * 1000;

let actual = '';
/** la máquina del hilo que se ve ("" si es esta): a ella van encargar, rotar y cancelar */
let maquinaActual = '';
let ficha: cli.JsonFichaAgente | undefined;
let leida = 0;
type Hoja = 'ficha' | 'decisiones' | 'notas' | 'comentarios' | 'codigos' | 'contexto';
/** la hoja elegida (si la elegida no está en el hilo que se ve, la primera que haya) */
let hoja: Hoja = 'ficha';
/** la hoja en que partió el hilo que se ve, si no es la elegida: «decisiones», si al abrirlo tenía alguna. La olvida
 *  elegir otra a mano (`elegir`) o abrir otro hilo; mientras tanto la elegida sigue siendo la de antes */
let partida: Hoja | undefined;
/** si ya se decidió en qué hoja parte el hilo que se ve (se decide cuando se sabe su bandeja: al cargar la página, después) */
let partidaDe = '';
const HOJAS: Hoja[] = ['ficha', 'decisiones', 'notas', 'comentarios', 'codigos', 'contexto'];

/** Elegir una hoja (a mano, o porque se pidió algo de ella: un código, una nota): queda para los hilos que siguen. */
function elegir(h: Hoja): void { hoja = h; partida = undefined; }
/** La que se quiere ver: la de partida del hilo, o la elegida. */
const querida = (): Hoja => partida ?? hoja;

/** Lo de la bandeja de un hilo por su clave de la página (vistas/hilos.ts, `bandejaDeClave`): de ahí, sus decisiones. Lo
 *  pone quien arma la página. */
let bandejaDe: (que: string) => DeBandeja | undefined = () => undefined;
export function usarBandeja(f: (que: string) => DeBandeja | undefined): void { bandejaDe = f; }
/** Las líneas de la pestaña «decisiones» del dashboard, para la hoja de las del hilo (web/decisiones-hilo.ts): las pone quien
 *  arma la página. Al cambiar lo que espera, la hoja (y su cuenta) se redibujan. */
export function usarDecisiones(f: decisionesHilo.Fuente): void { decisionesHilo.usar(f, () => { if (actual) pintar(); }); }

const lado = () => document.getElementById('lado') as HTMLElement | null;
/** arriba, las pestañas (o, plegada, nada) */
const cabezaEl = () => document.querySelector<HTMLElement>('#lado > .lado-cabeza');
/** la hoja abierta (ficha, códigos o contexto), que se redibuja y se desplaza; plegada, la franja */
const hojaEl = () => document.querySelector<HTMLElement>('#lado > .lado-hoja');
/** la hoja de las notas: la arma web/notas-hilo.ts una vez, y aquí solo se muestra o se esconde */
const notasEl = () => document.querySelector<HTMLElement>('#lado > .lado-notas');
/** la de los comentarios sobre las respuestas: la arma web/respuestas.ts una vez */
const comentariosEl = () => document.querySelector<HTMLElement>('#lado > .lado-comentarios');
/** las hojas que no se redibujan: se muestran o se esconden */
const FIJAS: Partial<Record<Hoja, () => HTMLElement | null>> = { notas: notasEl, comentarios: comentariosEl };

/** Plegada, abierta u oculta: lo dice el modo puesto (web/modos.ts); plegarla a mano es un cambio en él. */
const plegado = (): boolean => modos.valor('lado') === 'plegado';

function plegar(si: boolean): void {
    modos.poner('lado', si ? 'plegado' : 'abierto');   // avisa, y alCambiar la redibuja
}

const mb = (b: number) => `${(b / (1024 * 1024)).toFixed(b < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',')} MB`;

const PLEGAR = `<a class="lado-pliegue i" data-lado="plegar" title="plegar la barra">${I.plegado}</a>`;

/** Las hojas que tiene el hilo que se ve, en orden. */
function hojasDelHilo(): Hoja[] {
    return HOJAS.filter(h => h === 'ficha' ? !!ficha : h === 'decisiones' ? decisionesHilo.hay() : h === 'notas' ? true
        : h === 'comentarios' ? respuestas.hay() : h === 'codigos' ? codigos.hay() : carga.hay());
}

/** Cada hoja en su pestaña (componentes/pestanas.ts): su ícono, su nombre y, tenue, lo que cuenta (cuántos códigos,
 *  cuántas notas). Las que no caben van al «⋯» (web/pestanas.ts); el peso del contexto lo dice su hoja. Las notas, si un
 *  hilo o un agente dejó una que la persona no ha visto, el punto de algo nuevo en el violeta de los agentes. */
const PESTANA: Record<Hoja, () => Pestana> = {
    ficha: () => ({ valor: 'ficha', nombre: 'ficha', icono: I.ficha, ayuda: 'el agente del hilo: qué es, sus datos, encargarle' }),
    // con el ícono con que la pantalla de mundos dice las decisiones; la cuenta, en el de lo que te espera
    decisiones: () => {
        const n = decisionesHilo.cuantas();
        return { valor: 'decisiones', nombre: 'decisiones', icono: I.criterio, ...n ? { cuenta: n, cuentaAtencion: true } : {},
            ayuda: `${n ? `${n} ${n === 1 ? 'decisión abierta' : 'decisiones abiertas'}` : 'las decisiones abiertas'} que planteó este hilo: contéstalas aquí` };
    },
    notas: () => {
        const n = notasHilo.cuantos(), nuevas = notasHilo.nuevas();
        return { valor: 'notas', nombre: 'notas', icono: I.borrador, cuenta: n || undefined, nuevo: nuevas ? 'agente' : undefined,
            ayuda: `${nuevas ? `${nuevas} ${nuevas === 1 ? 'nueva' : 'nuevas'} de un hilo o un agente · ` : ''}lo que conviene recordar de esta conversación; cualquiera se le manda como prompt (⌥B)` };
    },
    // como en la barra de un documento (web/documento-lado.ts): su ícono, y la cuenta de los que no se entregaron en el de
    // cuidado (lo que espera algo: tu próximo mensaje)
    comentarios: () => {
        const c = respuestas.cuentaPestana();
        return { valor: 'comentarios', nombre: 'comentarios', icono: I.escribir, ayuda: c.ayuda,
            ...(c.n === null ? {} : { cuenta: c.n, cuentaAtencion: !!c.tinta }) };
    },
    codigos: () => ({ valor: 'codigos', nombre: 'códigos', icono: I.codigos, cuenta: codigos.cuantos(), ayuda: 'los códigos que dejó la conversación' }),
    contexto: () => ({ valor: 'contexto', nombre: 'contexto', icono: I.carga, ayuda: 'lo que carga el contexto del hilo' }),
};

/** Plegada, las notas del hilo se dicen debajo del rótulo: cuántas, en violeta si hay nuevas de un hilo o un agente. */
function htmlNotasPlegado(): string {
    const n = notasHilo.cuantos();
    if (!n) return '';
    const nuevas = notasHilo.nuevas();
    return `<a class="lado-notas-cuenta${nuevas ? ' nuevas' : ''}" data-lado="notas" title="${n} ${n === 1 ? 'nota' : 'notas'}`
        + `${nuevas ? `, ${nuevas} ${nuevas === 1 ? 'nueva' : 'nuevas'}` : ''} (⌥B)"><span class="i">${I.borrador}</span>${n}</a>`;
}

/** Las pestañas de arriba: se redibujan solo si cambiaron (el foco con el teclado no se pierde a cada relectura). */
function pintarCabeza(cual: Hoja | undefined, hay: Hoja[]): void {
    const cabeza = cabezaEl();
    if (!cabeza) return;
    const h = cual ? pestanas({ nombre: 'hojas del hilo', dato: 'lado', accion: 'hoja', activa: cual, clases: ['lado-hojas'], fin: PLEGAR,
        pestanas: hay.map(x => ({ ...PESTANA[x](), datos: { hoja: x } })) }) : '';
    if (cabeza.dataset.html !== h) {
        const foco = document.activeElement instanceof HTMLElement && cabeza.contains(document.activeElement)
            ? document.activeElement.dataset.valor ?? (document.activeElement.classList.contains('pestanas-mas') ? '⋯' : '') : '';
        cabeza.innerHTML = h;
        cabeza.dataset.html = h;
        if (foco) cabeza.querySelector<HTMLElement>(foco === '⋯' ? '.pestanas-mas' : `.pestana[data-valor="${CSS.escape(foco)}"]`)?.focus();
    }
    const fila = cabeza.querySelector('.pestanas');
    if (fila) acomodar(fila);
}

function pintar(): void {
    const el = lado(), arriba = hojaEl(), notas = notasEl(), cabeza = cabezaEl();
    if (!el || !arriba || !notas || !cabeza) return;
    const hay = hojasDelHilo();
    if (!actual || modos.valor('lado') === 'oculto') { el.hidden = true; return; }
    el.hidden = false;
    const p = plegado();
    el.classList.toggle('plegado', p);
    const cual = hay.includes(querida()) ? querida() : hay[0];
    if (p) {
        const rotulo = cual === 'ficha' && ficha ? ficha.agente.nombre : cual === 'codigos' ? 'códigos' : cual ?? 'notas';
        cabeza.hidden = true; notas.hidden = true; arriba.hidden = false;
        const com = comentariosEl();
        if (com) com.hidden = true;
        delete arriba.dataset.html;
        arriba.innerHTML = `<div class="lado-barra"><a class="lado-pliegue i" data-lado="abrir" title="mostrar la barra">${I.atras}</a></div>`
            + htmlNotasPlegado() + `<div class="lado-vertical" data-lado="abrir">${esc(rotulo)}</div>`;
        return;
    }
    cabeza.hidden = false;
    pintarCabeza(cual, hay);
    for (const [h, f] of Object.entries(FIJAS)) { const x = f(); if (x) x.hidden = cual !== h; }
    arriba.hidden = !!cual && cual in FIJAS;
    if (cual === 'notas') { notasHilo.alMostrar(); return; }
    if (cual === 'comentarios') return;
    // la caja de buscar de los códigos no pierde el foco ni lo escrito cuando la hoja se redibuja (se relee sola)
    const caja = document.activeElement instanceof HTMLInputElement && arriba.contains(document.activeElement)
        ? { desde: document.activeElement.selectionStart, hasta: document.activeElement.selectionEnd } : undefined;
    if (cual === 'decisiones') {
        decisionesHilo.alMostrar();
        const h = decisionesHilo.html();
        if (arriba.dataset.html !== h) { arriba.innerHTML = h; arriba.dataset.html = h; }
        return;
    }
    delete arriba.dataset.html;
    if (cual === 'codigos') arriba.innerHTML = codigos.html();
    else if (cual === 'contexto') { arriba.innerHTML = `<div class="carga">${carga.html()}</div>`; carga.alPintar(arriba); }
    else { arriba.innerHTML = htmlFicha(); glifos.pintarEn(arriba); }
    if (caja) {
        const input = arriba.querySelector<HTMLInputElement>('.cod-buscar input');
        input?.focus();
        input?.setSelectionRange(caja.desde, caja.hasta);
    }
}

/** La ficha del agente: su sello (con los glifos prendidos), su nombre y lo demás. */
function htmlFicha(): string {
    if (!ficha) return '';
    const a = ficha.agente;
    // con los glifos prendidos, su sello: el glifo del hilo, grande, con su estado (web/glifos)
    const nombre = actual.startsWith('rem:') ? actual.slice(actual.indexOf(':', 4) + 1) : actual;
    const at = modelo.porNombre(nombre)?.atencion ?? 'ninguna';
    const sello = glifos.prendidos() && nombre
        ? `<div class="lado-sello">${glifos.htmlSello(nombre, at === 'termino' || at === 'trabajando' || at === 'espera' ? at : 'ninguna')}</div>` : '';
    const cab = `<div class="lado-cab"><b>${esc(a.nombre)}</b><span class="dim"> · agente:${esc(a.clave)}</span></div>`;
    const h: string[] = [`${sello}${cab}`];
    if (a.para) h.push(`<p class="lado-para">${esc(a.para)}</p>`);
    const datos: [string, string][] = [
        ['residente', { siempre: 'siempre: el nodo lo mantiene abierto', 'a-pedido': 'a pedido: se abre cuando le llega algo',
            no: 'no: lo que le llega espera en su casilla' }[a.presencia ?? (a.residente ? 'a-pedido' : 'no')] ?? ''],
        ...(a.politica && Object.values(a.politica).some(v => v?.length)
            ? [['política', Object.entries(a.politica).filter(([, v]) => v?.length).map(([k, v]) => `${k}: ${v!.join(', ')}`).join(' · ')] as [string, string]] : []),
        ...(a.modelo ? [['modelo', a.modelo] as [string, string]] : []),
        ['vive en', a.en || 'esta máquina'],
        ['carpeta', a.carpeta],
        ...(a.hilos.length > 1 ? [['sus hilos', a.hilos.join(', ')] as [string, string]] : []),
    ];
    h.push('<dl class="lado-datos">' + datos.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('') + '</dl>');
    const c = ficha.conversacion;
    if (c && c.peso) {
        const pct = c.tope ? Math.min(100, Math.round((c.peso / c.tope) * 100)) : 0;
        h.push(`<div class="lado-peso" title="la conversación ${esc(c.id.slice(0, 8))}: al pasar el tope, rota con relevo">`
            + `<span>conversación ${esc(mb(c.peso))}${c.tope ? ` de ${esc(mb(c.tope))}` : ' (sin tope de rotación)'}</span>`
            + (c.tope ? `<span class="barra-peso"><span style="width:${pct}%"${pct >= 90 ? ' class="lleno"' : ''}></span></span>` : '')
            + '</div>');
    }
    // rotando su conversación: las mismas palabras que la barra de su hilo (componentes/operando.ts); un telar de antes
    // dice solo la fase
    const op = operandoDeFicha(ficha);
    if (op) h.push(`<div class="lado-rota" title="${esc(ayudaOperando(op))}">${I.releer} ${esc(textoOperando(op))}</div>`);
    if (!ficha.aqui) h.push('<div class="dim">vive en otra máquina: su relevo y el peso de su conversación están allá</div>');
    h.push('<div class="lado-acciones"><a data-lado="encargar" title="un encargo: queda con su estado, y el resultado te llega">encargar</a>'
        + ' · <a data-lado="rotar" title="que escriba su relevo y empiece otra conversación">rotar con relevo</a></div>');
    const encargos = ficha.encargos ?? [];
    if (encargos.length) {
        const abiertos = encargos.filter(e => !['hecho', 'falló', 'cancelado'].includes(e.estado));
        h.push(`<details class="lado-sec"${abiertos.length ? ' open' : ''}><summary>encargos <span class="dim">${abiertos.length} abiertos</span></summary>`
            + encargos.map(e => {
                const dir = `encargo:${e.id}${maquinaActual ? `@${maquinaActual}` : ''}`;
                const abierto = abiertos.includes(e);
                return `<div class="${abierto ? '' : 'dim'}">${esc(e.estado)} · ${esc((e.texto ?? '').split(/\s+/).join(' ').slice(0, 80))}`
                    + (abierto ? ` · <a data-lado="cancelar" data-dir="${esc(dir)}">cancelar</a>` : '')
                    + (!abierto && e.resultado ? `<div class="dim">→ ${esc(e.resultado.slice(0, 120))}</div>` : '') + '</div>';
            }).join('') + '</details>');
    }
    for (const x of a.problemas) h.push(`<div class="falla">${esc(x)}</div>`);
    if (ficha.relevo) {
        h.push(`<details class="lado-sec" open><summary>último relevo <span class="dim">${esc(fechaCorta(ficha.relevo.cuando))}</span></summary>`
            + `${caja(ficha.relevo.texto, { base: a.carpeta })}</details>`);
    }
    h.push(`<details class="lado-sec" open><summary>CLAUDE.md</summary>${ficha.claude_md ? caja(ficha.claude_md, { base: a.carpeta }) : '<p class="dim">vacío</p>'}</details>`);
    if (ficha.definicion_texto) {
        h.push(`<details class="lado-sec"><summary>agente.toml</summary><pre>${esc(ficha.definicion_texto)}</pre></details>`);
    }
    return h.join('');
}

/** El nombre del hilo en una clave de la página («Faro», o «rem:telar:Secretaría» para uno de otra máquina). */
const nombreDe = (que: string): string => {
    if (!que.startsWith('rem:')) return que;
    const resto = que.slice(4);
    return resto.slice(resto.indexOf(':') + 1);
};

/** Lo que se ve cambió: `que` es la clave de la página («Faro», «rem:telar:Secretaría», «dashboard», «doc:…»). La
 *  barra aparece en todo hilo (su contexto) y se va si no es un hilo. `deFondo`: la relectura de cada tanto, que
 *  redibuja solo si algo cambió (así no se cierra lo que se abrió ni se pierde lo escrito). */
export async function mostrar(que: string, esHilo: boolean, deFondo = false): Promise<void> {
    // el que se deja y el que se abre ya se vieron: la barra lo dice al tiro, sin esperar a que el servidor lo cuente
    if (actual && que !== actual) modelo.ver(nombreDe(actual));
    if (!esHilo) {
        actual = ''; ficha = undefined; partida = undefined; partidaDe = ''; decisionesHilo.poner('', '', '', undefined); void codigos.cargar('', '', ''); void carga.cargar('', '', ''); void notasHilo.cargar('', '', '');
        void respuestas.cargar('', '', '');
        pintar(); return;
    }
    const remoto = que.startsWith('rem:') ? que.slice(4) : '';
    const i = remoto.indexOf(':');
    const hilo = remoto ? remoto.slice(i + 1) : que, maquina = remoto ? remoto.slice(0, i) : '';
    maquinaActual = maquina;
    const nuevo = que !== actual;
    if (nuevo) { ficha = undefined; modelo.ver(hilo); partida = undefined; partidaDe = ''; }
    actual = que;
    const deDecisiones = alDiaDecisiones();
    // los códigos y el contexto, a la par de la ficha: cada uno redibuja al llegar (y cargar olvida al instante los del
    // hilo de antes)
    const deCodigos = codigos.cargar(que, hilo, maquina).then(cambio => { if (actual === que && cambio) pintar(); });
    const deCarga = carga.cargar(que, hilo, maquina).then(cambio => { if (actual === que && cambio) pintar(); });
    void notasHilo.cargar(que, hilo, maquina);
    void respuestas.cargar(que, hilo, maquina);
    if (!deFondo || deDecisiones) pintar();
    if (!nuevo && Date.now() - leida < CADA) { await Promise.all([deCodigos, deCarga]); return; }
    const r = await cli.fichaAgente(hilo, maquina);
    if (actual !== que) return;  // ya se fue a otro
    leida = Date.now();
    const antes = JSON.stringify(ficha ?? null);
    ficha = r.datos ?? undefined;
    if (!deFondo || JSON.stringify(ficha ?? null) !== antes) pintar();
    await Promise.all([deCodigos, deCarga]);
}

/** Las decisiones del hilo que se ve, de su bandeja (la lista de hilos, o la foto de su máquina). La primera vez que se sabe
 *  su bandeja, si tiene alguna, la barra parte en ellas; después no se mueve sola (lo elegido a mano mientras se mira el
 *  mismo hilo queda). Devuelve si cambió lo que la hoja muestra. */
function alDiaDecisiones(): boolean {
    const nombre = nombreDe(actual);
    const b = actual ? bandejaDe(actual) : undefined;
    const cambio = decisionesHilo.poner(actual, nombre, modelo.porNombre(nombre)?.agente ?? '', b);
    if (actual && b && partidaDe !== actual) {
        partidaDe = actual;
        if (decisionesHilo.hay()) partida = 'decisiones';
    }
    return cambio;
}

/** Un código del hilo que se ve, desde su enlace en la terminal o la conversación (web/rutas-agente.ts): la barra se
 *  abre en la hoja de códigos (si estaba plegada, se despliega), con ese código abierto y a la vista. */
export function abrirCodigo(codigo: string): void {
    elegir('codigos');
    codigos.enfocar(codigo);
    if (plegado()) plegar(false);   // alCambiar la redibuja
    else pintar();
    requestAnimationFrame(() => document.querySelector('#lado .cod-fila.sel')?.scrollIntoView({ block: 'nearest' }));
}

/** Encargarle algo al agente del hilo que se ve: la ventana de la instrucción (web/instruccion.ts), solo a él, con
 *  sus skills. Queda como encargo:e-…, y el resultado llega. */
async function encargar(): Promise<void> {
    if (!ficha) return;
    const { abrir } = await import('./instruccion');
    if (!await abrir({ a: ficha.agente.nombre, solo: true })) return;
    leida = 0;
    await mostrar(actual, true);
}

async function rotar(): Promise<void> {
    if (!ficha) return;
    const a = ficha.agente;
    if (await ui.aviso(`¿Rotar la conversación de ${a.nombre} ahora? Escribe su relevo y la siguiente empieza leyéndolo.`, 'Rotar') !== 'Rotar') return;
    const r = await cli.rotarAgente(a.nombre, maquinaActual);
    if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
    void ui.estado(`telar: ${r.datos.hecho ?? 'pedido'}`, 5000);
    leida = 0;
    await mostrar(actual, true);
}

async function cancelar(direccion: string): Promise<void> {
    if (await ui.aviso(`¿Cancelar ${direccion}?`, 'Cancelar el encargo', { destruye: true }) !== 'Cancelar el encargo') return;
    const r = await cli.accionObjeto(direccion, 'cancelar', { motivo: 'lo canceló su persona desde la página' });
    if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
    leida = 0;
    await mostrar(actual, true);
}

/** Los clics de la barra (plegar, abrir, encargar, rotar, cancelar). Una vez, al arrancar. */
export function montar(): void {
    modos.alCambiar(() => pintar());
    const el = lado();
    // arriba las pestañas; debajo la hoja abierta (lo que cambia y se desplaza) o la de las notas (web/notas-hilo.ts),
    // que se arma una vez
    const cabeza = document.createElement('div');
    cabeza.className = 'lado-cabeza';
    const arriba = document.createElement('div');
    arriba.className = 'lado-hoja';
    const notas = document.createElement('section');
    notas.className = 'lado-notas';
    notas.hidden = true;
    const comentarios = document.createElement('section');
    comentarios.className = 'lado-comentarios';
    comentarios.hidden = true;
    el?.replaceChildren(cabeza, arriba, notas, comentarios);
    respuestas.montarEn(comentarios);
    // al comentar (o un clic en un tramo de la lectura): la barra abierta, en los comentarios, con la caja arriba
    respuestas.alPedir(() => {
        elegir('comentarios');
        if (plegado()) plegar(false);
        else pintar();
    });
    respuestas.alCambiarCuenta(() => {
        if (!actual || el?.hidden) return;
        if (plegado()) { pintar(); return; }
        const hay = hojasDelHilo();
        const cual = hay.includes(querida()) ? querida() : hay[0];
        pintarCabeza(cual, hay);
        // la hoja que se veía se fue (se borró el último): la que quede
        if (comentarios.hidden !== (cual !== 'comentarios')) pintar();
    });
    notasHilo.montarEn(notas);
    notasHilo.montar();
    // ⌥B, ⌘K y el botón de la barra del hilo: la barra abierta, en las notas
    notasHilo.alPedir(() => {
        elegir('notas');
        if (plegado()) plegar(false);   // alCambiar la redibuja
        else pintar();
    });
    // la cuenta de las notas y si hay nuevas van en su pestaña (plegada, en la franja): al cambiar, se redibuja eso
    window.addEventListener('telar:notas-hilo', () => {
        if (!actual || el?.hidden) return;
        if (plegado()) { pintar(); return; }
        const hay = hojasDelHilo();
        pintarCabeza(hay.includes(querida()) ? querida() : hay[0], hay);
    });
    cabeza.addEventListener('click', e => {
        const a = (e.target as HTMLElement).closest<HTMLElement>('[data-lado]');
        if (!a) return;
        if (a.dataset.lado === 'plegar') plegar(true);
        else if (a.dataset.lado === 'hoja' && HOJAS.includes(a.dataset.hoja as Hoja)) {
            elegir(a.dataset.hoja as Hoja);
            if (hoja === 'notas') notasHilo.visto();
            pintar();
        }
    });
    // lo de la hoja de códigos: sus clics, su caja de buscar y sus clases que se abren y se pliegan
    arriba.addEventListener('input', e => { codigos.atender(e); });
    arriba.addEventListener('keydown', e => { codigos.atender(e); });
    arriba.addEventListener('toggle', e => { codigos.atender(e); }, true);
    arriba.addEventListener('click', e => {
        // un enlace de un texto (el CLAUDE.md, el relevo, la definición de un código): en telar, desde su carpeta
        const deTexto = (e.target as HTMLElement).closest<HTMLAnchorElement>('.md a[href]');
        if (deTexto) {
            e.preventDefault();
            void ui.abrirDeDocumento(deTexto.getAttribute('href') ?? '', deTexto.closest<HTMLElement>('[data-base]')?.dataset.base);
            return;
        }
        if (decisionesHilo.atender(e) || codigos.atender(e) || carga.atender(e)) return;
        const a = (e.target as HTMLElement).closest<HTMLElement>('[data-lado]');
        if (!a) return;
        const que = a.dataset.lado;
        if (que === 'plegar' || que === 'abrir') plegar(que === 'plegar');
        else if (que === 'encargar') void encargar();
        else if (que === 'rotar') void rotar();
        else if (que === 'cancelar' && a.dataset.dir) void cancelar(a.dataset.dir);
        else if (que === 'notas') notasHilo.enfocar();
    });
    // las decisiones del hilo que se ve: al cambiar la lista de hilos (una contestada, una nueva), y al llegar las enteras
    modelo.cambio.event(() => { if (actual && alDiaDecisiones()) pintar(); });
    // mientras se ve el mismo hilo, la ficha se mantiene al día (el peso de la conversación, la rotación), y su contexto
    setInterval(() => { if (actual && !document.hidden) void mostrar(actual, true, true); }, CADA);
}
