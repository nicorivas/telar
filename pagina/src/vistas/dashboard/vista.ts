// El dashboard en la página: lo que pasa en el navegador con lo que dibuja panel.ts. Filtra y ordena las listas
// (tareas, proyectos), recuerda lo elegido (modo, búsqueda, orden), atiende los clics y las teclas, y le avisa a
// Dashboard (`enviar`, panel.ts) lo que tiene que hacer él: abrir una tarea, cambiar de pestaña, guardar un formulario.
// Todo queda dentro de su elemento (`.v-dia`); sus estilos, en media/css/dia.css, plan.css (el calendario) y proyectos.css
// (con @scope, en `.v-dia`).
//
// Las teclas: el dashboard comparte la página con la barra y las vistas de los hilos, así que sus atajos solo
// valen mientras se ve, y nunca mientras se escribe en un campo de afuera (el buscador de la barra, la terminal).

import { marcado } from '../../web/si-no';
import * as entidades from '../../web/entidades';
import { I } from '../../web/iconos';
import { enNavegador } from '../../web/memoria';
import { circulo } from '../../componentes/circulo';
import { type FiltroPuesto, contarFiltro, filtrosPuestos, leerGrupo, marcarFiltros } from '../../componentes/filtros';
import type { Pieza } from '../../componentes/item';
import { Plegado, cabecera, separador } from '../../componentes/seccion';
import { VUELVE, acomodar as acomodarEncabezados } from '../../componentes/encabezado';
import * as ui from '../../web/ui';
import * as campos from '../../web/tarjeta-campo';
import { enfocarEscrito } from '../../web/campos';
import { marcar, acomodarTodas } from '../../web/pestanas';
import { montar as montarTablas } from '../../web/tabla';
import { ponerUna } from '../../componentes/elegir-una';
import { armarPrompt } from './config/periodicos';
import { seVeEn, vaciaDeMias, type Ver } from './dia';
import { compararPor, marcarColumna } from './orden-columnas';
import { completar, ponerContenido } from './por-partes';

/** Lo que la vista le pide al Dashboard (`Dashboard.mensaje`, panel.ts). */
export interface MensajeDia { tipo: string; accion?: string; valor?: string; nuevo?: boolean; k?: string; url?: string; datos?: string;
    /** dónde se hizo clic: un menú se abre ahí (web/entidades.ts) */
    donde?: { x: number; y: number } }

/** La vista ya montada: el Dashboard le manda lo que hay que dibujar. */
export interface VistaDia {
    /** la pantalla entera: su cuerpo (lo que va dentro de `#dia`) y su barra (componentes/pantalla.ts), arriba */
    pintar(html: string, barra?: string): void;
    /** solo la barra (y lo que va debajo de ella: las pestañas de proyectos), sin tocar el cuerpo */
    barra(barra: string): void;
    /** un pedazo, sin tocar lo escrito en lo demás (el formulario de un periódico, el detalle de un proyecto) */
    parcial(id: string, html: string): void;
    /** cuántos pendientes tiene cada proyecto: llega después de la lista */
    cuentasProyectos(cuentas: Record<string, number>): void;
    /** se ve (es lo que está a la derecha, y la pestaña del navegador está al frente) */
    readonly visible: boolean;
    /** lo que la pantalla muestra ahora: sus filtros puestos, lo buscado y, con `filas`, las primeras filas */
    loVisto(filas?: boolean): Visto;
    /** la respuesta a lo que pidió un lienzo (`window.lienzo.pedir`), a ese lienzo y a ningún otro */
    responderLienzo(id: string, respuesta: { ok: boolean; datos?: unknown; error?: string }): void;
}

/** Lo que se ve de una pantalla, en palabras (`VistaDia.loVisto`): cada filtro puesto («área Norte»), y los mismos de a
 *  uno, su grupo y su valor (`pares`: ['área', 'Norte']), para su dirección (componentes/direccion.ts, `dePestana`). */
export interface Visto { filtros: string[]; pares: [string, string][]; buscado: string; filas: string[]; total: number }

interface Estado {
    modo: string; q: string; todas: boolean; pq: string; po: string; to: string; mundo: string;
    pc: boolean; pf: Record<string, string>; pl?: string[]; pa?: string[]; pd?: string; ordenP?: string; ordenC?: string; ordenT?: string; ordenD?: string; ttp?: string[]; ver?: Ver; tq?: string; tz?: string; tc?: string; tar?: string[]; tes?: string[]; tpr?: string[]; trs?: string[]; cq?: Record<string, string>; tver?: number; pfv?: number;
}

const LLAVE = 'telar.dashboard.estado';

/** Un orden de «tareas» que va en secciones: de qué sección es cada fila (sus `data-*`: lista-tareas.ts, `fila`), cómo se llama la de
 *  las que no tienen, que va al final, y qué dice el globo de cada una. Las secciones van por nombre, o en el orden de `fijas`. Los
 *  proyectos que son un hueco (cobertura.ts) van cada uno en la suya o, con `huecos`, juntos en una con ese nombre. */
interface EnSecciones {
    de: (f: HTMLElement) => { clave: string; nombre: string };
    sin: string; ayuda: (clave: string, nombre: string) => string;
    fijas?: readonly string[]; huecos?: string;
    /** si es la de un proyecto: en sus filas, el proyecto no se repite */
    deProyecto: (clave: string) => boolean;
    /** cuáles empiezan plegadas (sin decirlo, ninguna) */
    plegada?: (clave: string) => boolean;
}
const GRUPOS: Readonly<Record<string, [nombre: string, ayuda: string]>> = {
    persona: ['mías', 'las que me esperan: por un impedimento o por una decisión'],
    agente: ['de un agente', 'las que puede mover un agente'],
    cadencia: ['cadencia', 'las que nacen del ritmo de su proyecto (preparar una sesión, un hito), sean de quien sean'],
};
/** El orden con que abre «tareas», si no se eligió otro: todas seguidas, por importancia (dia.ts, `ordenDeFabrica`); y la revisión, en
 *  secciones. */
const DE_FABRICA = 'importancia', REVISAR = 'revision';
/** Las secciones de la revisión que no son de un proyecto. */
const REVISION: Readonly<Record<string, [nombre: string, ayuda: string]>> = {
    '#mias': ['me esperan', 'las que solo puedo mover yo: por un impedimento o por una decisión'],
    '#cierres': ['cierres por confirmar', 'se cerraron por deducción, sin una fuente directa: confirmarlos (h) o reabrirlas'],
    '#demas': ['las demás', 'calzan con la búsqueda y no tienen nada que revisar'],
};
/** En qué sección de la revisión va una fila: arriba lo que pide a la persona (también lo que pospuso, con su día); por proyecto, lo que está mal (vencida, sin dueño);
 *  y `#demas`, lo que no hay que revisar, que sale solo si se busca. */
function seccionRevision(f: HTMLElement): { clave: string; nombre: string } {
    const x = f.dataset, fija = (clave: string) => ({ clave, nombre: REVISION[clave][0] });
    if (x.cierre) return fija('#cierres');
    if (x.fuera === '1') return fija('#demas');
    if (x.mia === '1') return fija('#mias');
    // una vencida a la que se le corrió el plazo en esta visita sigue en su lugar
    return Number(x.dias || 0) < 0 || x.sindueno || x.movida ? { clave: x.secproy ?? '', nombre: x.secproynombre ?? '' } : fija('#demas');
}
const deProyecto = (clave: string, nombre: string) => (clave ? `proyecto: ${nombre} (${clave})` : 'las que no tienen proyecto');
/** Los órdenes de «tareas» que van en secciones que se pliegan (`aplicarTareas`). */
const SECCIONES: Readonly<Record<string, EnSecciones>> = {
    proy: { de: f => ({ clave: f.dataset.secproy ?? '', nombre: f.dataset.secproynombre ?? '' }), sin: 'sin proyecto',
        ayuda: deProyecto, deProyecto: () => true },
    cla: { de: f => ({ clave: f.dataset.grupo ?? '', nombre: GRUPOS[f.dataset.grupo ?? '']?.[0] ?? '' }), sin: 'de otros',
        ayuda: clave => GRUPOS[clave]?.[1] ?? 'las de otra persona, las que esperan a alguien y las que no dicen quién las tiene',
        fijas: Object.keys(GRUPOS), huecos: 'huecos', deProyecto: () => false },
    resp: { de: f => ({ clave: f.dataset.resp ?? '', nombre: f.dataset.mia === '1' && !f.dataset.dueno ? 'yo' : f.dataset.dueno ?? '' }), sin: 'sin responsable',
        ayuda: (clave, nombre) => (clave ? `las de ${nombre}` : 'las que no dicen quién las hace'), deProyecto: () => false },
    revision: { de: seccionRevision, sin: 'sin proyecto', ayuda: (clave, nombre) => REVISION[clave]?.[1] ?? deProyecto(clave, nombre),
        fijas: ['#mias', '#cierres'], huecos: 'huecos', deProyecto: clave => !clave.startsWith('#'), plegada: clave => !['#mias', '#cierres'].includes(clave) },
};
/** La clave de la sección de los huecos, cuando van juntos. */
const HUECOS = '#huecos';
/** La clave de la sección de las que no tienen. */
const SIN_SECCION = '-';

/** Lo que se recordaba: antes en la llave que compartían el marco del dashboard y el de la barra («telar.srcdoc»),
 *  que se pisaban; la primera vez, si lo de ahí es del dashboard, se trae. */
function leerEstado(): Partial<Estado> {
    try {
        const propio = localStorage.getItem(LLAVE);
        if (propio) return JSON.parse(propio) ?? {};
        const viejo = JSON.parse(localStorage.getItem('telar.srcdoc') ?? 'null');
        return viejo && typeof viejo === 'object' && 'modo' in viejo ? viejo : {};
    } catch { return {}; }
}

const norm = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const escribiendoEn = (el: Element | null) => !!el && (el as HTMLElement).isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName ?? '');

/** `cambio`: se pintó algo o cambió lo que dejan ver los filtros (la barra de mensaje vuelve a preguntar de qué se habla). */
export function montarDia(raiz: HTMLElement, enviar: (m: MensajeDia) => void, cambio: () => void = () => {}): VistaDia {
    raiz.classList.add('v-dia');
    // la barra de la pantalla, quieta arriba mientras el cuerpo corre (dia.css), y el cuerpo
    raiz.innerHTML = '<div id="barra-dia"></div><div id="dia"><div class="aviso">leyendo el día…</div></div>';
    const dia = raiz.querySelector<HTMLElement>('#dia')!;
    const barraDia = raiz.querySelector<HTMLElement>('#barra-dia')!;
    // la barra se rehace solo si cambió: el repintado de cada minuto no le quita el mouse a un botón
    let barraPintada = '';
    /** La barra (y lo que va debajo de ella: las pestañas de proyectos y su fila), si cambió; las pestañas que no caben, al
     *  «⋯» (web/pestanas.ts). */
    const ponerBarra = (barra: string): void => {
        if (barra === barraPintada) return;
        barraDia.innerHTML = barra; barraPintada = barra;
        acomodarTodas(barraDia);
    };
    const $ = <T extends HTMLElement = HTMLElement>(id: string) => raiz.querySelector<T>(`#${id}`);
    const todos = <T extends HTMLElement = HTMLElement>(sel: string) => [...raiz.querySelectorAll<T>(sel)];
    const visible = () => !raiz.hidden && raiz.isConnected && !document.hidden;

    const estado: Estado = Object.assign({ modo: 'urgentes', q: '', todas: false, pq: '', po: 'fecha', to: 'urgencia', mundo: '', pc: false, pf: {} }, leerEstado());
    // antes, «area» filtraba por la carpeta de la raíz (trabajo, personal…); ahora es el área del documento
    // «tareas» abre en lo mío (27-dic-2026): lo guardado de antes (qué mirar, el responsable, el orden) pasa una vez a eso, y lo que la
    // persona elija después se recuerda
    if ((estado.tver ?? 0) < 1) {
        for (const k of ['tm', 'tu', 'dueno', 'tmv', 'tdv'] as const) delete (estado as unknown as Record<string, unknown>)[k];
        estado.ver = 'mias'; estado.ordenC = ''; estado.tver = 1;
    }
    // el orden pasó a los nombres de las columnas (27-dic-2026), y su menú quedó para agrupar: lo que ordenaba se trae una vez
    if ((estado.tver ?? 0) < 2) { if (estado.ordenC && !SECCIONES[estado.ordenC] || estado.ordenC === 'resp') { estado.ordenT = estado.ordenC; estado.ordenC = ''; } estado.tver = 2; }
    // las del otro mundo y las de «algún día», a la vista: dura lo que esta página, y siempre se dice cuántas son
    let verOtro = false, verAlgunDia = false;
    if (!estado.pfv) { estado.pf = { ...(estado.pf || {}) }; if (estado.pf.area) { estado.pf.raiz = estado.pf.area; estado.pf.area = ''; } estado.pfv = 2; }
    // el área ya es un campo más de los que filtran (campos-grupo.ts): lo elegido sigue valiendo
    if (estado.pfv < 3) { const { area, ...pf } = estado.pf ?? {}; estado.pf = area ? { ...pf, 'campo.area': area === 'sin área' ? '-' : area } : pf; estado.pfv = 3; }
    // los filtros de «tareas» se recuerdan entre visitas: hasta que toque uno, se dice que son de antes
    let deAntes = true;
    const guardar = () => { try { localStorage.setItem(LLAVE, JSON.stringify(estado)); } catch { /* sin almacén */ } cambio(); };

    // el mundo y el dueño filtran antes que todo lo demás: lo que queda fuera ni se cuenta
    const pasaMundo = (f: HTMLElement, mundo: string) => !mundo || f.dataset.mundo === mundo;
    const conTodas = (partes: string[]) => (f: HTMLElement) => partes.every(p => (f.dataset.texto ?? '').includes(p));

    // el área y el estado de su proyecto (filtros-tarea.ts): de varias, y rige cualquiera de las elegidas; sin ninguna, todas
    const pasaVarias = (f: HTMLElement, campo: 'tipo' | 'area' | 'estadoproy' | 'resp', elegidas: readonly string[]) => !elegidas.length || elegidas.includes(f.dataset[campo] || '-');
    // el producto: una fila puede ser de varios (su proyecto usa dos), y pasa si es de alguno de los elegidos
    const pasaProducto = (f: HTMLElement, elegidos: readonly string[]) => !elegidos.length
        || (f.dataset.producto || '-').split('|').some(k => elegidos.includes(k));

    // la tabla de «hoy», que filtraba lo mismo, ya no existe: lo que filtra el mundo y el responsable es «tareas»
    const aplicar = (): void => aplicarTareas();
    // la pestaña «tareas»: lo que se elige ver (mías, urgentes, vencidas o todas: dia.ts, `seVeEn`), mundo, área y estado de su proyecto,
    // responsable, tamaño, clase y lo buscado
    const verT = (): Ver => estado.ver ?? 'mias';
    // el tamaño (lo que eran gestión y concentración en foco): rápida, larga, o sin tamaño
    const pasaTamano = (f: HTMLElement, k: string) => !k || (k === 'sin' ? !f.dataset.tamano : f.dataset.tamano === k);
    // de qué nace: contingencia (lo de siempre) o cadencia
    const pasaClase = (f: HTMLElement, k: string) => !k || f.dataset.clase === k;
    // la elegida de «tareas» (lista-tareas.ts): la marca aquí, sin esperar a que se repinte, y se lo dice al Dashboard,
    // que pinta su pie
    let ladoDe = '', tareasEn = 0;  // su detalle, abajo
    const elegirTarea = (f: HTMLElement | undefined, verla = true) => {
        if (!f) return;
        for (const x of todos('#tareas-t .tarea.activa')) if (x !== f) x.classList.remove('activa');
        f.classList.add('activa');
        if (verla) { f.scrollIntoView({ block: 'nearest' }); if (ladoDe) ladoDe = f.dataset.valor ?? ''; }
        // `sola`: la marcó la vista (la primera de lo que se ve), no la persona
        enviar({ tipo: 'accion', accion: 'tareas-elegir', valor: f.dataset.valor, ...verla ? {} : { datos: 'sola' } });
    };
    // su detalle, a la derecha (lado-tarea.ts). En una columna (media pantalla, el teléfono) es una pantalla propia, como el de
    // un proyecto: un clic en su fila lo abre, y «‹» o ⎋ vuelven a la lista donde estaba. `ladoDe`: de qué fila se abrió; si
    // la elegida pasa a ser otra (esa se completó), se vuelve a la lista, para no seguir en la que no se eligió
    const ladoSolo = () => { const l = raiz.querySelector<HTMLElement>('.tareas-dos'); return !!l && getComputedStyle(l).gridTemplateColumns.split(' ').length < 2; };
    const marcarLado = () => {
        const dos = raiz.querySelector<HTMLElement>('.tareas-dos');
        if (!dos) return;
        // recién repintada, la clase todavía no está: que estaba abierto lo dice `ladoDe`
        const abierto = !!ladoDe || dos.classList.contains('viendo-detalle');
        if (ladoDe && dos.querySelector<HTMLElement>('#tareas-t .tarea.activa')?.dataset.valor !== ladoDe) ladoDe = '';
        dos.classList.toggle('viendo-detalle', !!ladoDe);
        if (abierto && !ladoDe && ladoSolo()) { raiz.scrollTop = tareasEn; tablas.restaurar(); }
    };
    const verLado = (f: HTMLElement) => {
        if (!ladoDe) tareasEn = raiz.scrollTop;
        for (const x of todos('#tareas-t .tarea.activa')) if (x !== f) x.classList.remove('activa');
        f.classList.add('activa');
        ladoDe = f.dataset.valor ?? '';
        marcarLado();
        if (ladoSolo()) raiz.scrollTop = 0;
        enviar({ tipo: 'accion', accion: 'tareas-abrir', valor: ladoDe });
    };
    const dejarLado = () => { ladoDe = ''; marcarLado(); };
    // sus secciones (por proyecto, por clase), cada orden como las dejó la persona; las de una búsqueda duran lo que ella: empiezan abiertas, para
    // que se vea dónde hay algo, y al borrarla vuelven a como estaban
    const plegadoDe: Readonly<Record<string, Plegado>> = { proy: new Plegado(() => enNavegador, 'telar.tareas.plegado'),
        cla: new Plegado(() => enNavegador, 'telar.tareas.plegado.clase'), revision: new Plegado(() => enNavegador, 'telar.tareas.plegado.revision'),
        resp: new Plegado(() => enNavegador, 'telar.tareas.plegado.responsable') };
    const plegadoBuscando = new Plegado(() => undefined, '');
    // en qué secciones va: las elegidas, o todas seguidas (`DE_FABRICA`). «mis urgentes» es una lista seguida; al soltarlo vuelven
    const ordenT = () => (verT() === 'urgentes' || !SECCIONES[estado.ordenC ?? ''] ? DE_FABRICA : estado.ordenC!);
    // la columna que ordena, dentro de cada sección; sin una, por importancia
    const columnaT = () => estado.ordenT ?? '';
    const plegadoAhora = () => (estado.tq?.trim() ? plegadoBuscando : plegadoDe[ordenT()] ?? plegadoBuscando);
    /** Si una sección está abierta: como la dejó la persona o, si no la ha tocado, como empieza. */
    const seAbre = (clave: string) => plegadoAhora().abierta(clave, comoEmpieza(clave));
    const comoEmpieza = (clave: string) => !!estado.tq?.trim() || !SECCIONES[ordenT()]?.plegada?.(clave);
    /** Lo que corre hacia abajo: la tabla o, en el teléfono, la pantalla. */
    const corre = (): HTMLElement => { const t = raiz.querySelector<HTMLElement>('.tareas-lista > .tabla'); return t && getComputedStyle(t).overflowY === 'auto' ? t : raiz; };
    /** Un cambio en las secciones, con la cabecera que se apretó quieta bajo el mouse aunque se plieguen las de arriba. */
    const conSeccionQuieta = (id: string, cambio: () => void) => {
        const cab = () => todos('#tareas-t > .item.cabecera').find(x => x.dataset.id === id);
        const antes = cab()?.getBoundingClientRect().top ?? 0;
        cambio();
        aplicarTareas();
        const ahora = cab();
        if (ahora) corre().scrollTop += ahora.getBoundingClientRect().top - antes;
    };
    /** La fila de más arriba de lo que se está leyendo, y a cuánto del borde: al repintar, la lista vuelve a ella. Lo que miden las que
     *  no se ven es estimado (tabla-tareas.css), así que los puntos corridos no bastan. Nada, si está al principio. */
    const queSeLee = (): { valor: string; y: number } | undefined => {
        const t = $('tareas-t') && corre();
        if (!t?.scrollTop) return undefined;
        const borde = t.getBoundingClientRect().top, f = tareasVisibles().find(x => x.getBoundingClientRect().bottom > borde);
        return f && { valor: f.dataset.valor ?? '', y: f.getBoundingClientRect().top - borde };
    };
    let leyendo: ReturnType<typeof queSeLee>;
    const volverALeer = () => {
        const f = leyendo && tareasVisibles().find(x => x.dataset.valor === leyendo!.valor), t = f && corre();
        // en puntos enteros: el navegador corta los decimales, y se correría uno por repintado
        if (f && t?.scrollTop) t.scrollTop = Math.round(t.scrollTop + f.getBoundingClientRect().top - t.getBoundingClientRect().top - leyendo!.y);
        leyendo = undefined;
    };
    const tareasVisibles = () => todos('#tareas-t .tarea').filter(f => !f.hidden);
    const moverTarea = (paso: number) => {
        const vis = tareasVisibles(); if (!vis.length) return;
        const i = vis.findIndex(f => f.classList.contains('activa'));
        elegirTarea(vis[i < 0 ? 0 : Math.max(0, Math.min(vis.length - 1, i + paso))]);
    };
    // el buscador de un bloque con muchas filas (la bandeja de correo): esconde las que no tienen todas las palabras
    function aplicarCorreo(): void {
        for (const i of todos<HTMLInputElement>('input.buscar-c')) {
            const sec = i.closest('section'); if (!sec) continue;
            const partes = norm(estado.cq?.[i.dataset.bloque ?? ''] || '').split(/\s+/).filter(Boolean);
            const filas = [...sec.querySelectorAll<HTMLElement>('.cr')];
            let n = 0;
            for (const f of filas) { f.hidden = !conTodas(partes)(f); if (!f.hidden) n += 1; }
            const cuenta = i.parentElement?.querySelector('.buscar-c-cuenta');
            if (cuenta) cuenta.textContent = partes.length ? `${n} de ${filas.length}` : '';
        }
    }
    function aplicarTareas(): void {
        const c = $('tareas-t'); if (!c) return;
        // el mundo que rige y ya no está entre las opciones (no queda ninguna de ese mundo) se suelta:
        // si no, la lista seguiría filtrada sin que se vea por qué, y sin «todas» no habría cómo soltarlo
        const hay = (g: string, k: string) => !!$('revisar')?.querySelector(`.filtros-op[data-id="${CSS.escape(`${g}:${k}`)}"]`);
        if (estado.mundo && !hay('mundo', estado.mundo)) { estado.mundo = ''; guardar(); }
        if (estado.tz && !hay('tamano', estado.tz)) { estado.tz = ''; guardar(); }
        const tz = estado.tz || '';
        if (estado.tc && !hay('clase', estado.tc)) { estado.tc = ''; guardar(); }
        const tc = estado.tc || '';
        // el área, el estado y el responsable: rigen los que están entre las opciones y no se sueltan los demás. Los
        // proyectos llegan después que las tareas, y al recargar todavía no hay ninguna
        const tipos = (estado.ttp ?? []).filter(k => hay('tipo', k)), areas = (estado.tar ?? []).filter(k => hay('area', k)), estados = (estado.tes ?? []).filter(k => hay('estado', k));
        const productos = (estado.tpr ?? []).filter(k => hay('producto', k)), quienes = (estado.trs ?? []).filter(k => hay('resp', k));
        // «mis urgentes» rige solo: ni la fecha ni los demás filtros esconden una
        const ver = verT(), tu = ver === 'urgentes';
        const lasDeTodas = [...c.querySelectorAll<HTMLElement>('.tarea')];
        const partes = norm(estado.tq || '').split(/\s+/).filter(Boolean);
        const conTexto = conTodas(partes);
        const vacio = $('tareas-t-vacio')!;
        lasDeTodas.sort(compararPor(columnaT()));
        for (const s of todos<HTMLElement>('.orden [data-id^="tareas:"]')) {
            const k = (s.dataset.id ?? '').slice(7), si = k === ordenT();
            s.classList.toggle('si', si);
            s.title = s.title.replace(/ \(clic: sin agrupar\)$/, '') + (si ? ' (clic: sin agrupar)' : '');
        }
        marcarColumna(raiz, 'tareas', columnaT());
        // lo que deja cada filtro: con los que rigen, y con uno cambiado (lo que quedaría si se lo eligiera)
        interface Otro { ver?: string; mundo?: string; tipos?: string[]; areas?: string[]; estados?: string[]; productos?: string[]; quienes?: string[]; tamano?: string; clase?: string }
        // de qué parte del trabajo es: lo que rige en todos los órdenes, también para un hueco
        const pasaParte = (f: HTMLElement, o: Otro = {}) => pasaMundo(f, o.mundo ?? estado.mundo)
            && pasaVarias(f, 'tipo', o.tipos ?? tipos) && pasaVarias(f, 'area', o.areas ?? areas) && pasaVarias(f, 'estadoproy', o.estados ?? estados) && pasaProducto(f, o.productos ?? productos);
        const pasa = (f: HTMLElement, o: Otro = {}) => (o.ver ?? ver) === 'urgentes' ? seVeEn(f.dataset, 'urgentes') && conTexto(f)
            : seVeEn(f.dataset, o.ver ?? ver) && pasaParte(f, o) && pasaVarias(f, 'resp', o.quienes ?? quienes) && pasaTamano(f, o.tamano ?? tz) && pasaClase(f, o.clase ?? tc) && conTexto(f);
        // la pospuesta cuenta como las demás: una tarea abierta no sale de la lista por una razón que no se vea en su fila. Un cierre por
        // confirmar, si es de la persona: puede seguir abierta
        const abierta = (f: HTMLElement) => !f.dataset.cierre || f.dataset.mia === '1';
        // las de otro mundo y las de «algún día» están aparte: se cuentan en su línea, y un clic las trae
        const aparte = (f: HTMLElement) => !!f.dataset.otromundo && !verOtro || !!f.dataset.algundia && !verAlgunDia;
        const seCuenta = (f: HTMLElement) => abierta(f) && !aparte(f);
        // en la revisión rigen el mundo, el área, el estado del proyecto y la búsqueda, y nada más (los otros filtros no se ven:
        // dia.css): arriba es lo de la persona y abajo lo de todos. Buscando sale también lo que no hay que revisar: se busca en todas
        const revisando = ordenT() === REVISAR, seRevisa = (f: HTMLElement) => seccionRevision(f).clave !== '#demas';
        $('revisar')?.setAttribute('data-orden', ordenT());
        const enRevision = (f: HTMLElement, o?: Otro) => pasaParte(f, o) && (partes.length ? conTexto(f) : seRevisa(f));
        const sale = (f: HTMLElement, o?: Otro) => (revisando ? !aparte(f) && enRevision(f, o) : seCuenta(f) && pasa(f, o));
        const pasan = lasDeTodas.filter(f => sale(f));
        const n = pasan.length;
        // los huecos (proyectos activos sin un paso con fecha) son del proyecto y no de una tarea: salen con el responsable que
        // haya, si son del mundo, el área y el estado elegidos, y buscando si su nombre calza. Con otro filtro (vencidas, rápidas…) no: se pidió ver ciertas tareas
        const conHuecos = revisando || !tz && !tc && !quienes.length && (ver === 'mias' || ver === 'todas');
        const { enOrden, sola } = ponerTareas(c, vacio, lasDeTodas, pasan, conHuecos ? x => pasaParte(x) && conTexto(x) : undefined);
        // lo que va en las que se ven: las primeras ya, y las demás enseguida (por-partes.ts)
        const activa = c.querySelector<HTMLElement>('.tarea.activa');
        ponerContenido(enOrden.filter(f => !f.hidden), { leyendo: leyendo?.valor, elegida: activa?.hidden ? undefined : activa ?? undefined,
            listo: () => { if (raiz.contains(document.activeElement) || document.activeElement === document.body) enfocarEscrito(); } });
        // en la revisión, con solo un hueco a la vista, sí hay algo
        vacio.hidden = n > 0 || !lasDeTodas.length || revisando && !!c.querySelector('.item.cabecera');
        // en «mías», si no hay ninguna pero sí de las demás: quién las tiene, y un clic para verlas
        const demas = !revisando && ver === 'mias' && !n ? lasDeTodas.filter(f => seCuenta(f) && pasa(f, { ver: 'todas' })).length : 0;
        const porProyecto = tipos.length > 0 || areas.length > 0 || estados.length > 0 || productos.length > 0;
        const filtrada = !!partes.length || !!estado.mundo || porProyecto || !!tz || !!tc || quienes.length > 0;
        if (demas) vacio.innerHTML = vaciaDeMias(demas, filtrada);
        else vacio.textContent = partes.length ? 'sin resultados' : tu ? 'nada urgente tuyo' : revisando ? `nada por revisar${porProyecto || estado.mundo ? ' con esos filtros' : ''}` : 'nada aquí';
        // la elegida, si un filtro o la búsqueda la escondieron (o no hay): la primera que se ve. Si quedó en una sección
        // plegada, la que se ve más cerca: la primera de más abajo o, si no hay, la última de más arriba; con una sola
        // sección abierta, la primera de ella. La supuesta (nadie ha elegido: lista-tareas.ts), también por la primera que se ve
        const elegida = c.querySelector<HTMLElement>('.tarea.activa'), supuesta = !!elegida?.dataset.supuesta;
        if (!elegida || elegida.hidden || supuesta) {
            elegida?.removeAttribute('data-supuesta');
            const i = elegida && !sola && !supuesta ? enOrden.indexOf(elegida) : -1;
            elegirTarea(enOrden.slice(i + 1).find(f => !f.hidden) ?? enOrden.slice(0, Math.max(0, i)).reverse().find(f => !f.hidden), false);
        }
        marcarLado();
        const lista = $('revisar') ?? raiz;
        // con «mis urgentes» los demás no rigen, y no se ven puestos
        marcarFiltros(lista, 'ver', revisando ? '' : ver, 'mias');
        marcarFiltros(lista, 'mundo', !tu && estado.mundo || '');
        marcarFiltros(lista, 'tipo', tu ? [] : tipos);
        marcarFiltros(lista, 'area', tu ? [] : areas);
        marcarFiltros(lista, 'estado', tu ? [] : estados);
        marcarFiltros(lista, 'producto', tu ? [] : productos);
        marcarFiltros(lista, 'resp', tu ? [] : quienes);
        marcarFiltros(lista, 'tamano', tu ? '' : tz);
        marcarFiltros(lista, 'clase', tu ? '' : tc);
        pintarPuestos(lista, estado.tq?.trim() ?? '', lasDeTodas.filter(f => seCuenta(f) && f.dataset.mia === '1' && !sale(f)).length);
        // cada opción dice cuántas quedarían si se la eligiera, con lo demás que está filtrado (la búsqueda y los
        // otros grupos): la de la que rige es lo que se ve. En un grupo de varias, cada una dice las suyas, y las de las elegidas
        // suman lo que se ve
        const deja: Record<string, (f: HTMLElement, k: string) => boolean> = {
            ver: (f, k) => seCuenta(f) && pasa(f, { ver: k }), mundo: (f, k) => sale(f, { mundo: k }),
            tipo: (f, k) => sale(f, { tipos: [k] }), area: (f, k) => sale(f, { areas: [k] }), estado: (f, k) => sale(f, { estados: [k] }), producto: (f, k) => sale(f, { productos: [k] }),
            resp: (f, k) => seCuenta(f) && pasa(f, { ver: 'todas', quienes: [k] }), tamano: (f, k) => seCuenta(f) && pasa(f, { tamano: k }),
            clase: (f, k) => seCuenta(f) && pasa(f, { clase: k }),
        };
        for (const b of lista.querySelectorAll<HTMLElement>('.filtros-op')) {
            const id = b.dataset.id ?? '', i = id.indexOf(':'), cumple = deja[id.slice(0, i)];
            if (cumple) contarFiltro(b, lasDeTodas.filter(f => cumple(f, id.slice(i + 1))).length);
        }
        // la cuenta del buscador, sobre lo que se eligió ver (con «mías», de las mías): sin otro filtro, nada; con uno, «5 de 26»
        const cuenta = $('tareas-t-cuenta'), deVer = lasDeTodas.filter(f => seCuenta(f) && (revisando || seVeEn(f.dataset, ver))).length;
        if (cuenta) cuenta.textContent = partes.length || !revisando && !tu && filtrada ? `${n} de ${deVer}` : '';
        // lo que está aparte, con su cuenta: las que saldrían aquí con un clic (docs/principios.md)
        const saldrian = (campo: 'otromundo' | 'algundia') => lasDeTodas.filter(f => f.dataset[campo] && (revisando ? enRevision(f) : abierta(f) && pasa(f))).length;
        const linea = (id: string, campo: 'otromundo' | 'algundia', si: boolean) => {
            const el = $(id), k = saldrian(campo);
            if (!el) return;
            el.hidden = !k;
            el.setAttribute('aria-pressed', String(si));
            const c = el.querySelector('.tareas-aparte-n'); if (c) c.textContent = String(k);
            const h = el.querySelector('.tareas-aparte-hacer'); if (h) h.textContent = si ? 'esconderlas' : 'verlas';
        };
        linea('tareas-otro-mundo', 'otromundo', verOtro);
        linea('tareas-algun-dia', 'algundia', verAlgunDia);
    }
    /** Las filas en su lugar (`lasDeTodas`, ya ordenadas; `pasan`, las que dejan los filtros y la búsqueda): seguidas o, si el
     *  orden que rige va en secciones, cada una bajo la suya, con lo que su proyecto dice además (cobertura.ts) y, con `hueco`,
     *  los proyectos que son un hueco y no tienen ninguna a la vista (los que calzan por su nombre). Devuelve las que pasan, de arriba abajo, y si hay una sola sección abierta entre
     *  varias. */
    function ponerTareas(c: HTMLElement, vacio: HTMLElement, lasDeTodas: HTMLElement[], pasan: HTMLElement[], hueco?: (x: HTMLElement) => boolean): { enOrden: HTMLElement[]; sola: boolean } {
        for (const x of [...c.children]) if (x.matches('.item.cabecera, .sep, .hito')) x.remove();
        const deja = new Set(pasan);
        for (const f of lasDeTodas) f.hidden = !deja.has(f);
        const poner = (xs: Iterable<Node>) => { for (const x of xs) c.insertBefore(x, vacio); };
        const por = SECCIONES[ordenT()];
        for (const f of lasDeTodas) f.toggleAttribute('data-en-proyecto', !!por?.deProyecto(por.de(f).clave));
        if (!estado.tq?.trim()) plegadoBuscando.olvidar();
        if (!por) { poner(lasDeTodas); return { enOrden: pasan, sola: false }; }
        const grupos = new Map<string, { clave: string; nombre: string; filas: HTMLElement[] }>();
        for (const f of pasan) {
            const s = por.de(f), clave = s.clave || SIN_SECCION;
            const g = grupos.get(clave) ?? { clave, nombre: s.clave ? s.nombre : por.sin, filas: [] };
            g.filas.push(f);
            grupos.set(clave, g);
        }
        // lo que cada proyecto dice en la suya; y los huecos: cada uno en la suya, o juntos en una
        const suyas = new Map(por.huecos ? [] : [...c.querySelectorAll<HTMLTemplateElement>('template.cobertura')].map(x => [x.dataset.clave ?? '', x]));
        for (const [clave, x] of suyas) {
            if (x.dataset.hueco && !grupos.has(clave) && hueco?.(x)) grupos.set(clave, { clave, nombre: x.dataset.nombre ?? clave, filas: [] });
        }
        const juntos = por.huecos && hueco ? [...c.querySelectorAll<HTMLTemplateElement>('template.hueco')].filter(hueco)
            .sort((a, b) => norm(a.dataset.nombre ?? '').localeCompare(norm(b.dataset.nombre ?? ''))) : [];
        if (juntos.length) grupos.set(HUECOS, { clave: HUECOS, nombre: por.huecos!, filas: [] });
        // las fijas, en su orden; después las de cada proyecto, por nombre; y al final lo que salió solo por buscarlo
        const lugar = (g: { clave: string }) => { const i = por.fijas?.indexOf(g.clave) ?? -1; return g.clave === '#demas' ? 1e3 : i < 0 ? 1e2 : i; };
        const sin = (g: { clave: string }) => Number(g.clave === SIN_SECCION);
        // los huecos vacíos, al final: donde muchos proyectos no tienen un paso escrito, no tapan los que tienen tareas
        const vacia = (g: { filas: unknown[] }) => Number(!g.filas.length);
        const lista = [...grupos.values()].sort((a, b) => vacia(a) - vacia(b) || Number(a.clave === '#demas') - Number(b.clave === '#demas') || sin(a) - sin(b) || lugar(a) - lugar(b) || norm(a.nombre).localeCompare(norm(b.nombre)) || a.clave.localeCompare(b.clave));
        const abiertas = lista.filter(g => seAbre(g.clave));
        // con una sola abierta porque así empieza, no hay nada que devolver
        const elegidaSola = abiertas.length === 1 && lista.some(g => seAbre(g.clave) !== comoEmpieza(g.clave));
        // las que se ven van juntas, cada una bajo su cabecera, y las escondidas al final: así el separador sabe si la sección
        // de arriba termina en filas o está plegada (seccion.css)
        for (const g of lista) {
            const abierta = abiertas.includes(g), vencidas = g.filas.filter(f => Number(f.dataset.dias || 0) < 0).length;
            const sola = abierta && elegidaSola, suya = suyas.get(g.clave);
            const sinDueno = por.plegada && por.deProyecto(g.clave) ? g.filas.filter(f => f.dataset.sindueno).length : 0;
            // las de cadencia son de todos: cuántas de ellas son mías, si no son todas
            const mias = g.clave === 'cadencia' ? g.filas.filter(f => f.dataset.mia === '1').length : 0;
            const cab = document.createElement('template');
            cab.innerHTML = separador() + cabecera({ clave: g.clave, titulo: g.nombre, cuenta: g.clave === HUECOS ? juntos.length : g.filas.length, abierta, accion: 'tareas-seccion',
                sufijo: [...vencidas ? [{ texto: `${vencidas} vencida${vencidas === 1 ? '' : 's'}`, tono: 'peligro' as const }] : [],
                    ...sinDueno ? [{ texto: `${sinDueno} sin dueño`, tono: 'atencion' as const }] : [],
                    ...mias && mias < g.filas.length ? [{ texto: `${mias} ${mias === 1 ? 'mía' : 'mías'}`, tono: 'tenue' as const }] : [],
                    ...suya ? JSON.parse(suya.dataset.cabecera ?? '[]') as Pieza[] : []],
                ayuda: g.clave === HUECOS ? 'proyectos activos sin ninguna tarea con fecha de hoy en adelante'
                    : por.ayuda(g.clave === SIN_SECCION ? '' : g.clave, g.nombre),
                // con una sola sección no hay de qué apartarla
                acciones: lista.length < 2 ? [] : [{ accion: 'tareas-solo', id: g.clave, icono: I.foco, ...sola ? { tono: 'acento' as const } : {},
                    ayuda: sola ? (por.plegada ? 'como empieza: lo de arriba abierto y lo demás plegado' : 'abrir todas') : 'solo esta: abrirla y plegar las demás' }] });
            poner([cab.content]);
            if (abierta) { if (suya) poner([suya.content.cloneNode(true)]); if (g.clave === HUECOS) poner(juntos.map(x => x.content.cloneNode(true))); poner(g.filas); } else for (const f of g.filas) f.hidden = true;
        }
        poner(lasDeTodas.filter(f => f.hidden));
        return { enOrden: lista.flatMap(g => g.filas), sola: lista.length > 1 && abiertas.length === 1 };
    }
    /** Lo que hace la cabecera de una sección: abrirla o plegarla, o dejarla sola (si ya lo está, abrir todas). */
    function tocarSeccion(id: string, solo: boolean): void {
        const plegado = plegadoAhora(), cabs = todos('#tareas-t > .item.cabecera').map(x => x.dataset.id ?? '');
        const abiertas = () => cabs.filter(seAbre);
        conSeccionQuieta(id, () => {
            if (!solo) plegado.alternar(id);
            else if (abiertas().length === 1 && abiertas()[0] === id && cabs.some(k => seAbre(k) !== comoEmpieza(k))) plegado.olvidar();
            else plegado.soloEsta(id);
            // todas abiertas, una por una: ya no hay foco en ninguna, y un proyecto nuevo llega abierto
            if (abiertas().length === cabs.length && cabs.every(comoEmpieza)) plegado.olvidar();
        });
    }
    /** El renglón de los filtros que rigen, cada uno con su ✕ (componentes/filtros.ts, `filtrosPuestos`). `tuyas`: cuántas de la persona
     *  esconden. «mías» no va: es como abre la lista, y no puede esconder una suya; «todas» tampoco. */
    function pintarPuestos(lista: ParentNode, buscado: string, tuyas: number): void {
        const caja = $('tareas-puestos');
        if (!caja) return;
        const puestos: FiltroPuesto[] = [];
        for (const g of lista.querySelectorAll<HTMLElement>('.filtros-grupo')) {
            const clave = g.dataset.grupo ?? '';
            if (ordenT() === REVISAR && !EN_REVISION.includes(clave)) continue;  // en la revisión no rige
            const nombre = clave === 'ver' ? '' : `${leerGrupo(g).nombre}: `;
            for (const o of leerGrupo(g).opciones) if (o.si && o.id !== 'ver:todas' && o.id !== 'ver:mias') puestos.push({ id: o.id, texto: nombre + o.nombre });
        }
        if (buscado) puestos.push({ id: 'buscar:', texto: `buscar: ${buscado}` });
        caja.innerHTML = filtrosPuestos({ puestos, tuyas, ...deAntes ? { nota: 'quedaron puestos de antes' } : {} });
        caja.hidden = !puestos.length;
    }
    /** Vaciar la búsqueda, también en su campo. */
    const olvidarBuscado = () => { estado.tq = ''; const b = $<HTMLInputElement>('buscar-t'); if (b) b.value = ''; };
    function quitarFiltros(): void {
        deAntes = false;
        olvidarBuscado();
        // vuelve a «mías», como abre la lista; «todas» no escondía nada, y queda
        Object.assign(estado, { mundo: '', ttp: [], tar: [], tes: [], tpr: [], trs: [], tz: '', tc: '', ver: verT() === 'todas' ? 'todas' : 'mias' });
        guardar(); aplicar();
    }
    // los que rigen también en la revisión: de qué parte del trabajo es (dia.css los deja a la vista)
    const EN_REVISION = ['mundo', 'tipo', 'area', 'estado', 'producto'];
    // un filtro de «tareas»: rige la opción elegida, y si ya regía se suelta. En los de varias, se suma a las elegidas
    function elegirFiltro(id: string): void {
        deAntes = false;
        const i = id.indexOf(':'), g = id.slice(0, i), k = id.slice(i + 1);
        const alternar = (xs: string[] = []) => (xs.includes(k) ? xs.filter(x => x !== k) : [...xs, k]);
        // con «urgentes» puesto no se ve qué más estaba elegido: elegir otro lo suelta, y si ese ya regía vuelve a regir
        const rige: Record<string, unknown> = { tamano: estado.tz === k, clase: estado.tc === k, mundo: estado.mundo === k,
            resp: estado.trs?.includes(k), tipo: estado.ttp?.includes(k), area: estado.tar?.includes(k), estado: estado.tes?.includes(k), producto: estado.tpr?.includes(k) };
        const conUrgentes = verT() === 'urgentes';
        if (conUrgentes && g !== 'ver') { estado.ver = 'mias'; if (rige[g]) { guardar(); aplicarTareas(); return; } }
        // la revisión no lleva los demás: elegir uno es pedir la lista
        const revisando = ordenT() === REVISAR;
        if (!EN_REVISION.includes(g) && revisando) estado.ordenC = '';
        if (g === 'ver') { estado.ver = verT() === k && !revisando ? 'mias' : k as Ver; if (estado.ver === 'mias' || estado.ver === 'vencidas') estado.trs = []; }
        // por responsable se mira entre todas: «mías» ya es uno
        else if (g === 'resp') { estado.trs = alternar(estado.trs); if (estado.trs.length) estado.ver = 'todas'; }
        else if (g === 'tamano') estado.tz = estado.tz === k ? '' : k;
        else if (g === 'clase') estado.tc = estado.tc === k ? '' : k;
        else if (g === 'mundo') estado.mundo = estado.mundo === k ? '' : k;
        else if (g === 'tipo') estado.ttp = alternar(estado.ttp);
        else if (g === 'area') estado.tar = alternar(estado.tar);
        else if (g === 'estado') estado.tes = alternar(estado.tes);
        else if (g === 'producto') estado.tpr = alternar(estado.tpr);
        else return;
        guardar(); aplicar();
    }
    // «filtrar»: el menú de los grupos que se tocan poco, cada uno con lo que rige; el elegido abre el suyo
    async function abrirGuardados(caja: HTMLElement, donde: { x: number; y: number }): Promise<void> {
        const grupos = [...caja.querySelectorAll<HTMLElement>('.filtros-guardados .filtros-grupo')].filter(g => ordenT() !== REVISAR || EN_REVISION.includes(g.dataset.grupo ?? ''));
        const elegido = await ui.menu(grupos.map(g => {
            const { nombre, opciones } = leerGrupo(g), si = opciones.filter(o => o.si).map(o => o.nombre).join(', ');
            return { id: g.dataset.grupo ?? '', label: nombre, description: si, ...si ? { marcada: true } : {} };
        }), donde, 'filtrar por');
        const g = elegido && grupos.find(x => x.dataset.grupo === elegido.id);
        if (g) await abrirFiltro(g, donde);
    }
    // un grupo plegado (el área, el responsable): sus opciones en un menú bajo él, cada una con su cuenta; la que rige,
    // con la ✓ de la de ahora (`marcada`), y elegirla la suelta. En uno de varias el menú sigue abierto y la lista de atrás se
    // filtra con cada clic; se cierra con ⎋ o un clic afuera
    async function abrirFiltro(g: HTMLElement, donde: { x: number; y: number }): Promise<void> {
        const { nombre, varias } = leerGrupo(g);
        const clave = g.dataset.grupo ?? '';
        // el de proyectos tiene su estado (vista.ts, `elegirFiltroProy`); los demás son de «tareas»
        const elegir = g.querySelector('.filtros-op[data-accion="proy-filtro"]') ? elegirFiltroProy : elegirFiltro;
        // el grupo de ahora: con el menú abierto la lista se puede haber repintado
        const ahora = () => (g.isConnected ? g : raiz.querySelector<HTMLElement>(`#revisar .filtros-grupo[data-grupo="${CSS.escape(clave)}"]`) ?? g);
        const opciones = () => leerGrupo(ahora()).opciones.map(o => ({
            id: o.id, label: o.nombre, description: [o.cuenta ?? '', o.si ? 'clic: soltarlo' : ''].filter(x => x !== '').join(' · '),
            ...o.marca ? { icono: o.marca } : {}, ...o.si ? { marcada: true } : {},
        }));
        const deEntrada = opciones();
        const elegida = await ui.menu(deEntrada, donde, varias ? `${nombre}: una o varias` : nombre, varias ? { alternar: i => {
            elegir(deEntrada[i].id);
            // las mismas y en su orden, aunque la lista haya cambiado entre medio
            const hoy = new Map(opciones().map(o => [o.id, o]));
            return deEntrada.map(o => hoy.get(o.id) ?? { id: o.id, label: o.label });
        } } : {});
        if (elegida) elegir(elegida.id);
    }
    // un filtro de proyectos: un campo (el área, quién) elige un valor, y otro clic en el que rige lo suelta; «ver
    // cerrados» y «no calza con el PMO» se prenden y apagan
    function elegirFiltroProy(id: string): void {
        const i = id.indexOf(':'), g = id.slice(0, i), v = id.slice(i + 1);
        if (g === 'ver' && v === 'cerrados') estado.pc = !estado.pc;
        else if (g === 'desacuerdo' || g === 'papel' || g === 'proximo' || g.startsWith('campo.')) { const pf = { ...(estado.pf || {}) }; pf[g] = pf[g] === v ? '' : v; estado.pf = pf; }
        else return;
        guardar(); aplicarProyectos();
    }
    // los campos que filtran una lista (campos-grupo.ts): cada grupo `campo.<clave>` que ofrece, con lo elegido; «-» deja las que
    // no dicen nada. Lo elegido en otra lista que aquí nadie dice no rige: la dejaría vacía, sin una opción marcada que lo
    // explique. `menos`: sin ese grupo (para contar sus opciones)
    const camposQueRigen = (lista: ParentNode) => {
        const rigen = [...lista.querySelectorAll<HTMLElement>('.filtros-grupo[data-grupo^="campo."]')].map(gr => {
            const g = gr.dataset.grupo ?? '', v = (estado.pf || {})[g] || '';
            return [g, [...gr.querySelectorAll<HTMLElement>('.filtros-op')].some(o => o.dataset.id === `${g}:${v}`) ? v : ''] as const;
        });
        const pasa = (f: HTMLElement, g: string, v: string) => !v || (f.getAttribute(`data-f-${g.slice('campo.'.length)}`) ?? '') === (v === '-' ? '' : v);
        return { rigen, pasa, pasan: (f: HTMLElement, menos = '') => rigen.every(([g, v]) => g === menos || pasa(f, g, v)), alguno: rigen.some(([, v]) => v) };
    };
    // la pantalla de proyectos: las filas llegan en su orden de siempre (`data-orden`), por estado, cada sección con su
    // cabecera (seccion(): en ejecución, por partir…, o una por valor del campo elegido) y su separador. Aquí se filtran por todas las
    // palabras y por sus campos, los cerrados se esconden salvo que se pidan o se busquen, las secciones plegadas esconden sus filas (salvo
    // buscando: ahí se abre lo que calza), y se ordenan por la opción elegida: entonces van sin secciones, y lo vacío
    // siempre al final; empatadas, en su orden de siempre
    const proyectosVisibles = () => todos('#proyectos .proy, #iniciativas .proy').filter(f => !f.hidden);
    // y lo que viene (lo próximo, la próxima reunión, la próxima clase), que ordena desde los nombres de la tabla
    const COLS_P = ['nombre', 'fase', 'plazo', 'pend', 'proximo', 'reunion', 'clase', 'prioridad'];
    const compararProy = (k: string) => (a: HTMLElement, b: HTMLElement) => {
        const siempre = Number(a.dataset.orden) - Number(b.dataset.orden);
        if (!k) return siempre;
        const x = a.dataset[k] || '', y = b.dataset[k] || '';
        if (x === y) return siempre;
        if (!x || !y) return x ? -1 : 1;
        if (k === 'pend') return Number(y) - Number(x);
        if (k === 'fase') return Number(x) - Number(y);
        return x.localeCompare(y);
    };
    // una sección se pliega y se recuerda: las que empiezan abiertas, en `pl` si se plegaron; las que empiezan plegadas
    // (`data-plegada`: las ideas de las iniciativas), en `pa` si se abrieron. Solo se guarda lo que cambió la persona
    const plegada = (clave: string, porDefecto = false) => porDefecto ? !(estado.pa ?? []).includes(clave) : (estado.pl ?? []).includes(clave);
    // la flecha de una cabecera (la primera ranura de una sección, la última de un submenú): abierta o plegada
    const flecha = (cab: HTMLElement, abierta: boolean) => {
        const r = cab.querySelectorAll<HTMLElement>('.item-ranura .i');
        const i = cab.classList.contains('submenu') ? r[r.length - 1] : r[0];
        if (i) i.textContent = abierta ? I.abierto : I.plegado;
    };
    // el separador antes de una cabecera se va si ella no se ve, o si la sección de arriba no muestra filas (plegada o
    // vacía): la línea de abajo de esa cabecera ya las aparta (proyectos.css, como seccion.css en la barra)
    // (`arriba`: si lo de antes, en otra lista, termina con filas). Devuelve si esta termina con filas
    const separadores = (c: HTMLElement | null, arriba = true): boolean => {
        let filasArriba = arriba;
        for (const el of c?.children ?? []) {
            if (!(el instanceof HTMLElement)) continue;
            if (el.classList.contains('sep')) {
                const cab = el.nextElementSibling as HTMLElement | null;
                el.hidden = !cab || cab.hidden || !filasArriba;
            } else if (el.classList.contains('cabecera')) { if (!el.hidden) filasArriba = false; }
            else if (!el.hidden && (el.classList.contains('proy') || el.classList.contains('submenu'))) filasArriba = true;
        }
        return filasArriba;
    };
    // las iniciativas (proyectos › interno: iniciativas.ts): lo buscado y los filtros («me toca», «sin próximo paso»),
    // como en los proyectos; un grupo se ve si le queda alguna, y la que lo encabeza se ve con él aunque no calce (dice
    // de qué grupo son). Sus ideas, en su submenú, empiezan plegadas. Buscando o filtrando, se abre lo que calza.
    // Devuelve [las que se ven, todas]
    const aplicarIniciativas = (partes: string[]): [number, number] => {
        const c = $('iniciativas'); if (!c) return [0, 0];
        const lista = c.closest('.proy-lista') ?? raiz;
        const pf = estado.pf || {};
        const hay = (g: string) => !!lista.querySelector(`.filtros-grupo[data-grupo="${g}"]`);
        const papel = hay('papel') ? pf.papel || '' : '', proximo = hay('proximo') ? pf.proximo || '' : '';
        const texto = conTodas(partes);
        const cf = camposQueRigen(lista);
        const pasa = (f: HTMLElement, p = papel, x = proximo, menos = '') => texto(f) && cf.pasan(f, menos) && (!p || f.dataset.papel === p) && (!x || f.dataset.proximo === x);
        const filas = [...c.querySelectorAll<HTMLElement>('.ini')];
        const abrir = partes.length > 0 || !!papel || !!proximo || cf.alguno;
        const conAlguna = new Set(filas.filter(f => !f.classList.contains('ini-cabeza') && pasa(f)).map(f => f.dataset.grupo ?? ''));
        const ideasCon = new Set(filas.filter(f => f.dataset.idea === '1' && pasa(f)).map(f => f.dataset.grupo ?? ''));
        let n = 0;
        for (const f of filas) {
            const g = f.dataset.grupo ?? '';
            const ve = pasa(f) || (f.classList.contains('ini-cabeza') && conAlguna.has(g));
            f.hidden = !ve || (!abrir && (plegada(`ini:${g}`) || (f.dataset.idea === '1' && plegada(`ideas:${g}`, true))));
            if (pasa(f)) n += 1;
        }
        for (const cab of c.querySelectorAll<HTMLElement>('.ini-grupo')) {
            const g = cab.dataset.grupo ?? '';
            cab.hidden = !conAlguna.has(g) && ![...filas].some(f => f.dataset.grupo === g && !f.hidden);
            flecha(cab, abrir || !plegada(`ini:${g}`));
        }
        for (const sub of c.querySelectorAll<HTMLElement>('.ini-ideas')) {
            const g = sub.dataset.grupo ?? '';
            sub.hidden = !ideasCon.has(g) || (!abrir && plegada(`ini:${g}`));
            flecha(sub, abrir || !plegada(`ideas:${g}`, true));
        }
        // los filtros: el que rige y cuántas deja cada uno, con lo demás que está filtrado
        marcarFiltros(lista, 'papel', papel);
        marcarFiltros(lista, 'proximo', proximo);
        for (const [g, v] of cf.rigen) marcarFiltros(lista, g, v);
        for (const b of lista.querySelectorAll<HTMLElement>('.filtros-op[data-accion="proy-filtro"]')) {
            const id = b.dataset.id ?? '', i = id.indexOf(':'), g = id.slice(0, i), v = id.slice(i + 1);
            if (g === 'papel') contarFiltro(b, filas.filter(f => pasa(f, v, proximo)).length);
            else if (g === 'proximo') contarFiltro(b, filas.filter(f => pasa(f, papel, v)).length);
            else if (g.startsWith('campo.')) contarFiltro(b, filas.filter(f => pasa(f, papel, proximo, g) && cf.pasa(f, g, v)).length);
        }
        return [n, filas.length];
    };
    // el tablero de un tipo (tablero-campo.ts): sus tarjetas, en sus columnas, por todas las palabras y por los filtros de su
    // barra (los de la lista de su forma: sus campos, «ver cerrados», «no calza con …», mi papel, «sin próximo paso»), y en
    // cada columna por el orden elegido (sin elegir, el de siempre: por nombre); cada columna cuenta las que se ven, y queda
    // aunque no le quede ninguna: es donde se suelta
    const aplicarTablero = (c: HTMLElement, partes: string[]): void => {
        const lista = c.closest('.proy-lista') ?? raiz;
        const buscando = partes.length > 0;
        const texto = conTodas(partes);
        const cf = camposQueRigen(lista);
        const pf = estado.pf || {};
        const hay = (g: string) => !!lista.querySelector(`.filtros-grupo[data-grupo="${g}"]`);
        const cerrados = !!estado.pc && hay('ver');
        const otro = hay('desacuerdo') ? pf.desacuerdo || '' : '';
        const papel = hay('papel') ? pf.papel || '' : '', proximo = hay('proximo') ? pf.proximo || '' : '';
        // lo que deja pasar todo lo que rige; `r`, con uno cambiado (para contar las opciones de ese grupo)
        type Regla = { cerr?: boolean; otro?: string; papel?: string; proximo?: string; menos?: string };
        const pasa = (f: HTMLElement, r: Regla = {}): boolean => {
            const o = r.otro ?? otro, pa = r.papel ?? papel, px = r.proximo ?? proximo;
            return texto(f) && cf.pasan(f, r.menos ?? '') && (f.dataset.cerrado !== '1' || (r.cerr ?? cerrados) || buscando || !!o)
                && (!o || f.dataset.desacuerdo === '1') && (!pa || f.dataset.papel === pa) && (!px || f.dataset.proximo === px);
        };
        const k = COLS_P.includes(estado.ordenP ?? '') && lista.querySelector(`.ord[data-id="proyectos:${estado.ordenP}"]`) ? estado.ordenP! : '';
        const tarjetas = [...c.querySelectorAll<HTMLElement>('.tarjeta-t')];
        let n = 0;
        for (const col of c.querySelectorAll<HTMLElement>('.tablero-col')) {
            const cuerpo = col.querySelector<HTMLElement>('.tablero-cuerpo');
            if (!cuerpo) continue;
            let m = 0;
            for (const t of [...cuerpo.querySelectorAll<HTMLElement>(':scope > .tarjeta-t')].sort(compararProy(k))) {
                cuerpo.appendChild(t);
                const si = pasa(t);
                t.hidden = !si;
                t.classList.toggle('primera', si && n === 0 && buscando);
                if (si) { m += 1; n += 1; }
            }
            const cuenta = col.querySelector('.tablero-cuenta'); if (cuenta) cuenta.textContent = String(m);
        }
        for (const s of todos<HTMLElement>('.orden [data-accion="proy-orden"]')) {
            const si = (s.dataset.id ?? '').slice('proyectos:'.length) === k;
            s.classList.toggle('si', si);
            s.title = s.title.replace(/ \(clic: volver.*\)$/, '') + (si ? ' (clic: volver al orden de siempre)' : '');
        }
        const vacio = $('proyectos-vacio');
        if (vacio) { vacio.hidden = n > 0 || !tarjetas.length; vacio.textContent = 'sin resultados'; }
        const cuenta = $('proyectos-cuenta');
        if (cuenta) cuenta.textContent = buscando ? `${n} de ${tarjetas.length}` : '';
        marcarFiltros(lista, 'ver', cerrados ? 'cerrados' : '');
        marcarFiltros(lista, 'desacuerdo', otro);
        marcarFiltros(lista, 'papel', papel);
        marcarFiltros(lista, 'proximo', proximo);
        for (const [g, v] of cf.rigen) marcarFiltros(lista, g, v);
        for (const b of lista.querySelectorAll<HTMLElement>('.filtros-op[data-accion="proy-filtro"]')) {
            const id = b.dataset.id ?? '', i = id.indexOf(':'), g = id.slice(0, i), v = id.slice(i + 1);
            const cuantas = (f: (t: HTMLElement) => boolean) => contarFiltro(b, tarjetas.filter(f).length);
            if (g.startsWith('campo.')) cuantas(t => pasa(t, { menos: g }) && cf.pasa(t, g, v));
            else if (g === 'ver') cuantas(t => pasa(t, { cerr: true }) && t.dataset.cerrado === '1');
            else if (g === 'desacuerdo') cuantas(t => pasa(t, { otro: v }));
            else if (g === 'papel') cuantas(t => pasa(t, { papel: v }));
            else if (g === 'proximo') cuantas(t => pasa(t, { proximo: v }));
        }
    };
    function aplicarProyectos(): void {
        const partes = norm(estado.pq).split(/\s+/).filter(Boolean);
        const buscando = partes.length > 0;
        const c0 = $('proyectos');
        if (c0?.classList.contains('tablero')) { aplicarTablero(c0, partes); return; }
        const [ni, totalI] = aplicarIniciativas(partes);
        const c = c0;
        if (!c) {
            // las iniciativas (interno): lo buscado se cuenta igual
            separadores($('iniciativas'));
            const cuenta = $('proyectos-cuenta'); if (cuenta) cuenta.textContent = buscando ? `${ni} de ${totalI}` : '';
            return;
        }
        // un filtro y el orden rigen si la lista los ofrece (los negocios no ordenan por fase): lo elegido queda recordado
        // para la lista que sí
        const lista = c.closest('.proy-lista') ?? raiz;
        // rige si la lista lo ofrece: en el orden de su barra, o en el nombre de una columna de la tabla
        const k = COLS_P.includes(estado.ordenP ?? '')
            && lista.querySelector(`.ord[data-id="proyectos:${estado.ordenP}"], .encabezado [data-orden-p="${estado.ordenP}"]`) ? estado.ordenP! : '';
        const filas = [...c.querySelectorAll<HTMLElement>(':scope > :is(.proy, .proy-sec-cab, .sep)')].sort(compararProy(k));
        const vacio = $('proyectos-vacio');
        for (const f of filas) c.insertBefore(f, vacio);
        // el encabezado (componentes/encabezado.ts): la que rige, en el color del orden puesto (sin ninguna, «estado»: el de
        // siempre); su globo dice que otro clic vuelve
        for (const s of todos<HTMLElement>('.encabezado [data-orden-p]')) {
            const si = s.dataset.ordenP === (k || (c.dataset.agrupada ? '' : 'estado'));
            s.classList.toggle('si', si);
            s.title = s.title.replace(VUELVE, '') + (si && k ? VUELVE : '');
        }
        for (const s of todos<HTMLElement>('.orden [data-accion="proy-orden"]')) {
            const si = (s.dataset.id ?? '').slice('proyectos:'.length) === k;
            s.classList.toggle('si', si);
            s.title = s.title.replace(/ \(clic: volver.*\)$/, '') + (si ? ' (clic: volver al orden de siempre)' : '');
        }
        const proys = filas.filter(f => f.classList.contains('proy'));
        // lo que deja pasar cada filtro (componentes/filtros.ts): la búsqueda, los campos y los cerrados
        const pasaCerrado = (f: HTMLElement, si: boolean) => f.dataset.cerrado !== '1' || si || buscando;
        // «no calza con el PMO»: solo los de estado propio distinto del de su fuente (proyectos.ts, `desacuerdo`), cerrados
        // también: uno cerrado a mano que su fuente no cerró es de los que hay que corregir allá
        const otro = lista.querySelector('.filtros-grupo[data-grupo="desacuerdo"]') ? (estado.pf || {}).desacuerdo || '' : '';
        const pasaOtro = (f: HTMLElement, si: string) => !si || f.dataset.desacuerdo === '1';
        // «ver cerrados» rige si la lista tiene ese filtro: sin él no habría cómo apagarlo
        const cerrados = !!estado.pc && !!lista.querySelector('.filtros-grupo[data-grupo="ver"]');
        const pasaCerradoU = (f: HTMLElement) => pasaCerrado(f, cerrados || !!otro);
        const cf = camposQueRigen(lista);
        let n = 0;
        const porSec = new Map<string, number>();
        for (const f of proys) {
            const pasa = conTodas(partes)(f) && pasaCerradoU(f) && pasaOtro(f, otro) && cf.pasan(f);
            if (pasa) porSec.set(f.dataset.sec ?? '', (porSec.get(f.dataset.sec ?? '') ?? 0) + 1);
            f.hidden = !pasa || (!k && !buscando && plegada(f.dataset.sec ?? ''));
            f.classList.toggle('primera', !f.hidden && n === 0 && buscando);
            if (pasa) n += 1;
        }
        // la cabecera de una sección: solo en el orden de siempre, y si le queda alguna fila; su cuenta, las que calzan
        for (const cab of filas.filter(f => f.classList.contains('proy-sec-cab'))) {
            const kk = porSec.get(cab.dataset.sec ?? '') ?? 0;
            cab.hidden = !!k || kk === 0;
            flecha(cab, buscando || !plegada(cab.dataset.sec ?? ''));
            const cuenta = cab.querySelector('.item-sufijo'); if (cuenta) cuenta.textContent = String(kk);
        }
        if (k) for (const sep of filas.filter(f => f.classList.contains('sep'))) sep.hidden = true;
        separadores($('iniciativas'), k ? n > 0 : separadores(c));
        if (vacio) { vacio.hidden = n > 0 || ni > 0; vacio.textContent = 'sin resultados'; }
        const cuenta = $('proyectos-cuenta');
        if (cuenta) cuenta.textContent = buscando ? `${n + ni} de ${proys.length + totalI}` : '';
        // los filtros: el que rige y cuántas deja cada opción, con lo demás que está filtrado
        marcarFiltros(lista, 'ver', cerrados ? 'cerrados' : '');
        marcarFiltros(lista, 'desacuerdo', otro);
        for (const [g, v] of cf.rigen) marcarFiltros(lista, g, v);
        const texto = conTodas(partes);
        for (const b of lista.querySelectorAll<HTMLElement>('.filtros-op[data-accion="proy-filtro"]')) {
            const id = b.dataset.id ?? '', i = id.indexOf(':'), g = id.slice(0, i), v = id.slice(i + 1);
            if (g.startsWith('campo.')) {
                contarFiltro(b, proys.filter(f => texto(f) && pasaCerradoU(f) && pasaOtro(f, otro) && cf.pasan(f, g) && cf.pasa(f, g, v)).length);
                continue;
            }
            contarFiltro(b, proys.filter(f => texto(f) && cf.pasan(f) && (g === 'desacuerdo' ? pasaOtro(f, v)
                : pasaOtro(f, otro) && f.dataset.cerrado === '1')).length);
        }
    }
    // un texto del resumen de un proyecto, cortado a seis líneas sin partir ninguna: al final del último bloque que
    // cabe, o en la última línea entera del que no cabe (un párrafo, un ítem); una tabla que no cabe queda para «más».
    // false si cabe entero
    const cortar = (r: HTMLElement): boolean => {
        const lh = parseFloat(getComputedStyle(r).lineHeight) || 20;
        const tope = 6 * lh;
        r.style.maxHeight = '';
        if (r.scrollHeight <= tope + 2) { r.style.maxHeight = 'none'; return false; }
        const base = r.getBoundingClientRect().top;
        let corte = 0;
        const bajar = (el: Element): boolean => {
            for (const c of el.children) {
                const b = c.getBoundingClientRect(), arriba = b.top - base, abajo = b.bottom - base;
                if (abajo <= tope) { corte = abajo; continue; }
                if (arriba >= tope) return true;
                if (/^(UL|OL|BLOCKQUOTE|DIV)$/.test(c.tagName) && c.children.length && bajar(c)) return true;
                if (/^(P|LI|H\d|DT|DD)$/.test(c.tagName)) {
                    const cs = getComputedStyle(c), lc = parseFloat(cs.lineHeight) || lh, pt = parseFloat(cs.paddingTop) || 0;
                    const n = Math.floor((tope - arriba - pt) / lc);
                    if (n > 0) corte = arriba + pt + n * lc;
                }
                return true;
            }
            return false;
        };
        bajar(r);
        r.style.maxHeight = `${Math.max(corte, lh)}px`;
        return true;
    };
    // el detalle de un proyecto: la pestaña que se ve (la misma al elegir otro), y «más» bajo lo recortado del
    // resumen solo si no cabe (proyectos.ts)
    const aplicarDetalle = () => {
        const det = $('proy-det'); if (!det) return;
        const pest = estado.pd === 'pendientes' || estado.pd === 'documento' ? estado.pd : 'resumen';
        det.dataset.ver = pest;
        // sus tareas, por la columna elegida: las de «algún día», entre ellas
        const k = estado.ordenD ?? '';
        for (const c of det.querySelectorAll<HTMLElement>('[data-pane="pendientes"] .tareas-t')) c.append(...[...c.querySelectorAll<HTMLElement>(':scope > .tarea')].sort(compararPor(k)));
        marcarColumna(raiz, 'detalle', k);
        const fila = det.querySelector('.pestanas.det-pest');
        if (fila) marcar(fila, pest);
        for (const r of det.querySelectorAll<HTMLElement>(`.det-pane[data-pane="${pest}"] .recorte:not(.entero)`)) {
            const mas = r.nextElementSibling;
            const corto = cortar(r);
            if (mas instanceof HTMLElement && mas.classList.contains('mas')) mas.hidden = !corto;
        }
    };
    // en una columna (media pantalla, el teléfono) el detalle es una pantalla propia (proyectos.css): elegir uno lo abre
    // (`viendo-detalle`) arriba de todo, y «‹» o ⎋ vuelven a la lista donde estaba. Se pone de nuevo en cada repintado;
    // si no hay un detalle que ver (otra subvista), se ve la lista igual
    let detalleAbierto = false, listaEn = 0;
    // las listas con columnas corren de lado, y en el escritorio también hacia abajo, en su marco (web/tabla.ts)
    const tablas = montarTablas(raiz);
    const unaColumna = () => { const l = raiz.querySelector<HTMLElement>('.proy-lista'); return !!l && getComputedStyle(l.parentElement!).gridTemplateColumns.split(' ').length < 2; };
    const marcarDetalle = () => raiz.querySelector<HTMLElement>('.proy-dos')?.classList.toggle('viendo-detalle', detalleAbierto);
    const abrirDetalle = () => {
        if (!detalleAbierto) listaEn = raiz.scrollTop;
        detalleAbierto = true; marcarDetalle();
        if (unaColumna()) raiz.scrollTop = 0;
    };
    const volverALista = () => {
        detalleAbierto = false; marcarDetalle();
        raiz.scrollTop = listaEn; tablas.restaurar();
    };
    // elegir un proyecto: se marca al tiro y se pide su detalle (la derecha la cambia el Dashboard)
    const elegirProy = (f: HTMLElement | undefined) => {
        if (!f) return;
        abrirDetalle();
        for (const x of todos('.proy.activa')) x.classList.remove('activa');
        f.classList.add('activa');
        f.scrollIntoView({ block: 'nearest' });
        enviar({ tipo: 'accion', accion: 'proy-sel', valor: f.dataset.valor });
    };
    const moverProy = (paso: number) => {
        const vis = proyectosVisibles(); if (!vis.length) return;
        const i = vis.findIndex(f => f.classList.contains('activa'));
        elegirProy(vis[i < 0 ? 0 : Math.max(0, Math.min(vis.length - 1, i + paso))]);
        marcarCelda();
    };
    // las celdas que se cambian de la fila elegida (el estado, quién la lleva, su plazo: web/campos.ts), con el teclado de
    // una grilla: → entra a ellas y ← → pasan de una a otra (← desde la primera sale); ⏎ o espacio abre su editor (lo
    // abre web/campos.ts, con el clic de siempre); ⎋ la suelta; ↑ ↓ cambian de fila en la misma columna. Ninguna letra
    let celdaP: number | null = null;
    const celdasDe = (f: Element | null) => (f ? [...f.querySelectorAll<HTMLElement>('.celda[data-accion="campo-editar"]')] : []);
    /** `verla`: con el teclado, que la elegida no quede tapada por el nombre fijo ni fuera del borde (un repintado no mueve nada) */
    function marcarCelda(verla = false): void {
        for (const c of todos('.proy .celda.elegida')) { c.classList.remove('elegida'); c.removeAttribute('aria-selected'); }
        const cs = celdasDe(raiz.querySelector('.proy.activa'));
        if (celdaP === null || !cs.length) return;
        const c = cs[Math.min(celdaP, cs.length - 1)];
        c.classList.add('elegida'); c.setAttribute('aria-selected', 'true');
        if (verla) tablas.aLaVista(c);
    }
    function teclaCelda(k: string): boolean {
        const cs = celdasDe(raiz.querySelector('.proy.activa'));
        if (!cs.length) { celdaP = null; return false; }
        if (k === 'ArrowRight') { celdaP = celdaP === null ? 0 : Math.min(cs.length - 1, celdaP + 1); marcarCelda(true); return true; }
        if (celdaP === null) return false;
        if (k === 'ArrowLeft') { celdaP = celdaP === 0 ? null : celdaP - 1; marcarCelda(true); return true; }
        if (k === 'Escape') { celdaP = null; marcarCelda(); return true; }
        if (k === 'Enter' || k === ' ') { cs[Math.min(celdaP, cs.length - 1)].click(); return true; }
        return false;
    }

    // el globo de lo que tiene `title` es el de toda la página (web/globo.ts, lo monta navegador/app.ts)
    // y si cambia su ancho, los encabezados de las tablas se acomodan (componentes/encabezado.ts)
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => acomodarEncabezados(raiz)).observe(raiz);
    /** lo que pidieron los lienzos y espera respuesta: a qué iframe va, y con qué id suyo */
    const esperanLienzo = new Map<string, { fuente: Window; suyo: string }>();

    // un lienzo que pide guardar su memoria: solo se acepta de un iframe de lienzo de este dashboard, y el Dashboard
    // decide el archivo (el que declaró la página), nunca el lienzo
    // un lienzo que pide algo (`window.lienzo.pedir`): igual, solo de un lienzo de aquí; la respuesta vuelve a ese iframe
    window.addEventListener('message', e => {
        const d = e.data as { lienzo?: string; llave?: unknown; datos?: unknown; id?: unknown; orden?: unknown } | null;
        if (!d || typeof d.llave !== 'string' || !todos<HTMLIFrameElement>('iframe.lienzo').some(f => f.contentWindow === e.source)) return;
        if (d.lienzo === 'guardar' && typeof d.datos === 'string') enviar({ tipo: 'lienzo-guardar', valor: d.llave, datos: d.datos });
        if (d.lienzo === 'aviso' && typeof d.datos === 'string') enviar({ tipo: 'lienzo-aviso', valor: d.llave, datos: d.datos.slice(0, 120) });
        if (d.lienzo === 'pedir' && typeof d.id === 'string' && typeof d.orden === 'string') {
            const id = `${d.llave}:${d.id}`;
            esperanLienzo.set(id, { fuente: e.source as Window, suyo: d.id });
            // lo que el lienzo dice en sus coordenadas (dónde se hizo clic, para un menú) pasa a las de la página
            const marco = todos<HTMLIFrameElement>('iframe.lienzo').find(f => f.contentWindow === e.source)?.getBoundingClientRect();
            const datos = d.datos as { x?: unknown; y?: unknown } | undefined;
            const donde = marco && typeof datos?.x === 'number' && typeof datos?.y === 'number'
                ? { x: marco.left + datos.x, y: marco.top + datos.y } : undefined;
            enviar({ tipo: 'lienzo-pedir', valor: d.llave, accion: d.orden, datos: JSON.stringify({ id, datos: d.datos }), donde });
        }
    });

    // ── el formulario de un proceso periódico ──
    let esperaHorario = 0;
    const filtrarSkills = () => {
        const f = $<HTMLInputElement>('per-skill-filtro');
        if (!f) return;
        const q = norm(f.value || '').trim();
        // «sin skill» siempre se ve
        for (const x of todos('#per-skills .skill')) x.hidden = !!q && !!x.dataset.skill && !(x.dataset.texto ?? '').includes(q);
    };
    const formPer = () => {
        const v = (id: string) => $<HTMLInputElement>(id)?.value ?? '';
        const form = $('form-per')!;
        return { nombre: v('per-nombre'), descripcion: v('per-desc'), tipo: form.classList.contains('tipo-comando') ? 'comando' : 'mensaje',
            skill: v('per-skill'), texto: v('per-mensaje'), destino: form.dataset.destino ?? 'hilo',
            comando: v('per-comando'), hilo: v('per-hilo'), max: v('per-max'), args: v('per-args'),
            cuando: v('per-cuando'), al: v('per-al'), que: v('per-que'), direccion: v('per-direccion'), quien: v('per-quien'), carpeta: v('per-carpeta'), activo: marcado($('per-activo')),
            despues: todos('[data-per-tras]').filter(marcado).map(x => x.dataset.perTras ?? '').filter(Boolean),
            padre: raiz.querySelector<HTMLElement>('[data-per-padre][aria-pressed="true"]')?.dataset.perPadre ?? '' };
    };
    /** Lo que le va a llegar al agente: la skill y lo que va después, a la vista mientras se escribe. */
    const decirPrompt = () => {
        const d = $('per-dice');
        if (d) d.textContent = armarPrompt($<HTMLInputElement>('per-skill')?.value ?? '', $<HTMLTextAreaElement>('per-mensaje')?.value ?? '') || '—';
    };
    /** Las skills de quien lo hace: las de la carpeta del agente elegido, o las de la carpeta del hilo nuevo. */
    const pedirSkills = () => {
        const f = $('form-per');
        if (!f) return;
        const destino = f.dataset.destino ?? 'hilo';
        const carpeta = destino === 'hilo' ? ($<HTMLInputElement>('per-carpeta')?.value ?? '').trim()
            : raiz.querySelector<HTMLElement>(`[data-per-destino="${CSS.escape(destino)}"]`)?.dataset.carpeta ?? '';
        enviar({ tipo: 'per-skills', valor: carpeta, accion: destino });
    };
    const guardarPer = () => enviar({ tipo: 'accion', accion: 'per-guardar', valor: JSON.stringify(formPer()) });
    raiz.addEventListener('input', e => {
        const t = e.target as HTMLInputElement;
        if (t.id === 'per-cuando') { clearTimeout(esperaHorario); const c = t.value; esperaHorario = window.setTimeout(() => enviar({ tipo: 'per-horario', valor: c }), 350); return; }
        if (t.id === 'per-al') { $('form-per')!.classList.toggle('con-al', !!t.value.trim()); return; }
        if (t.id === 'per-skill-filtro') { filtrarSkills(); return; }
        if (t.id === 'per-mensaje') { decirPrompt(); return; }
        if (t.id === 'buscar-p') { estado.pq = t.value; guardar(); aplicarProyectos(); return; }
        if (t.id === 'buscar-t') { deAntes = false; estado.tq = t.value; guardar(); aplicarTareas(); return; }
        if (t.classList.contains('buscar-c')) { estado.cq = { ...estado.cq, [t.dataset.bloque ?? '']: t.value }; guardar(); aplicarCorreo(); return; }
    });
    raiz.addEventListener('change', e => {
        const t = e.target as HTMLInputElement;
        if (t.id === 'per-carpeta' && $('form-per')?.dataset.destino === 'hilo') pedirSkills();
    });
    raiz.addEventListener('click', e => {
        const t = e.target as HTMLElement;
        // guardar lleva lo escrito: se adelanta al manejador general, que mandaría la acción vacía
        if (t.closest('[data-accion="per-guardar"]')) { e.preventDefault(); e.stopPropagation(); guardarPer(); return; }
        const tipo = t.closest<HTMLElement>('[data-per-tipo]');
        if (tipo) {
            const f = $('form-per')!; f.classList.remove('tipo-mensaje', 'tipo-comando'); f.classList.add(`tipo-${tipo.dataset.perTipo}`);
            for (const x of todos('[data-per-tipo]')) ponerUna(x, x === tipo);
            return;
        }
        // a quién: un agente (sus skills, su casilla) o un hilo nuevo (con su nombre, su carpeta y sus argumentos)
        const destino = t.closest<HTMLElement>('[data-per-destino]');
        if (destino) {
            e.preventDefault();
            const f = $('form-per')!;
            f.dataset.destino = destino.dataset.perDestino ?? 'hilo';
            f.classList.toggle('destino-hilo', f.dataset.destino === 'hilo');
            f.classList.toggle('destino-agente', f.dataset.destino !== 'hilo');
            for (const x of todos('[data-per-destino]')) ponerUna(x, x === destino);
            pedirSkills();
            return;
        }
        // de quién cuelga cada hilo que abre: uno solo (o nadie)
        const padre = t.closest<HTMLElement>('[data-per-padre]');
        if (padre) { e.preventDefault(); for (const x of todos('[data-per-padre]')) ponerUna(x, x === padre); return; }
        const h = t.closest<HTMLElement>('[data-per-horario]');
        if (h) { const c = $<HTMLInputElement>('per-cuando')!; c.value = h.dataset.perHorario ?? ''; enviar({ tipo: 'per-horario', valor: c.value }); return; }
        const sk = t.closest<HTMLElement>('[data-skill]');
        if (sk && $('form-per')) {
            e.preventDefault();
            const skill = sk.dataset.skill ?? '';
            $<HTMLInputElement>('per-skill')!.value = skill;
            for (const x of todos('#per-skills .skill')) x.classList.toggle('activa', x === sk);
            const hilo = $<HTMLInputElement>('per-hilo'), nombre = $<HTMLInputElement>('per-nombre');
            if (skill && nombre && !nombre.value && !nombre.disabled) nombre.value = skill.replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
            if (skill && hilo && !hilo.value) hilo.placeholder = skill;
            decirPrompt();
            const m = $<HTMLTextAreaElement>('per-mensaje')!;
            m.focus(); m.setSelectionRange(m.value.length, m.value.length);
        }
    }, true);
    // arrastrar una tarjeta (`data-arrastra`, una fila de «tareas») a una casilla (`data-suelta`): la acción de la casilla, con
    // «<casilla>|<tarjeta>» como valor
    let arrastrada = '';
    raiz.addEventListener('dragstart', e => {
        const c = (e.target as HTMLElement).closest<HTMLElement>('[data-arrastra]');
        if (!c) return;
        arrastrada = c.dataset.arrastra ?? '';
        c.classList.add('arrastrando');
        e.dataTransfer?.setData('text/plain', arrastrada);
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    raiz.addEventListener('dragend', e => {
        (e.target as HTMLElement).closest('[data-arrastra]')?.classList.remove('arrastrando');
        for (const x of todos('[data-suelta].encima')) x.classList.remove('encima');
        arrastrada = '';
    });
    raiz.addEventListener('dragover', e => {
        if (!arrastrada) return;
        // donde caería: la casilla de abajo, y ninguna si se salió de ellas
        const z = (e.target as HTMLElement).closest<HTMLElement>('[data-suelta]');
        for (const x of todos('[data-suelta].encima')) if (x !== z) x.classList.remove('encima');
        if (!z) return;
        e.preventDefault();
        z.classList.add('encima');
    });
    raiz.addEventListener('drop', e => {
        const z = (e.target as HTMLElement).closest<HTMLElement>('[data-suelta]');
        for (const x of todos('[data-suelta].encima')) x.classList.remove('encima');
        if (!z || !arrastrada) return;
        e.preventDefault();
        enviar({ tipo: 'accion', accion: z.dataset.accion, valor: `${z.dataset.suelta}|${arrastrada}` });
        arrastrada = '';
    });
    raiz.addEventListener('click', e => {
        const t = e.target as HTMLElement;
        const u = t.closest<HTMLElement>('[data-url]');
        if (u) { e.preventDefault(); e.stopPropagation(); enviar({ tipo: 'url', url: u.dataset.url }); return; }
        // en qué secciones va «tareas» (componentes/orden.ts): la opción que rige, otra vez, la deja seguida
        const oc = t.closest<HTMLElement>('.orden [data-accion="orden-grupo"][data-id^="tareas:"]');
        if (oc) { const k = (oc.dataset.id ?? '').slice(7), era = ordenT(); if (verT() === 'urgentes') estado.ver = 'mias'; estado.ordenC = k === DE_FABRICA || era === k ? '' : k; guardar(); aplicarTareas(); return; }
        // el nombre de una columna de «tareas»: ordena por ella, y otra vez vuelve a la importancia
        const ot = t.closest<HTMLElement>('[data-orden-tareas]');
        if (ot) { const k = ot.dataset.ordenTareas ?? ''; estado.ordenT = estado.ordenT === k ? '' : k; guardar(); aplicarTareas(); return; }
        const od = t.closest<HTMLElement>('[data-orden-detalle]');
        if (od) { const k = od.dataset.ordenDetalle ?? ''; estado.ordenD = estado.ordenD === k ? '' : k; guardar(); aplicarDetalle(); return; }
        const tp = t.closest<HTMLElement>('#tareas-t [data-accion="tareas-tipo"]');
        if (tp) { elegirFiltro(tp.dataset.id ?? ''); return; }
        // una sección de «tareas» (por proyecto): su ◎ la deja sola o abre todas; lo demás de su cabecera la abre o la pliega
        const ts = t.closest<HTMLElement>('#tareas-t [data-accion="tareas-solo"], #tareas-t [data-accion="tareas-seccion"]');
        if (ts) { tocarSeccion(ts.dataset.id ?? '', ts.dataset.accion === 'tareas-solo'); return; }
        // los filtros de «tareas» (componentes/filtros.ts): uno plegado abre su menú; una opción rige, y otro clic en la
        // que rige la suelta (el modo vuelve a «todas»; el mundo y el responsable, a ninguno)
        const fa = t.closest<HTMLElement>('.filtros [data-accion="filtro-abrir"]');
        if (fa) { void abrirFiltro(fa, entidades.dondeDe(e, fa)); return; }
        const fm = t.closest<HTMLElement>('.filtros [data-accion="filtro-mas"]');
        if (fm) { void abrirGuardados(fm.parentElement!, entidades.dondeDe(e, fm)); return; }
        // las que están aparte: las del otro mundo y las de «algún día»
        if (t.closest('#tareas-otro-mundo')) { verOtro = !verOtro; aplicarTareas(); return; }
        if (t.closest('#tareas-algun-dia')) { verAlgunDia = !verAlgunDia; aplicarTareas(); return; }
        const fq = t.closest<HTMLElement>('#tareas-puestos [data-accion="filtro-quitar"]')?.dataset.id;
        if (fq === 'buscar:') { deAntes = false; olvidarBuscado(); guardar(); aplicarTareas(); return; }
        if (fq) { elegirFiltro(fq); return; }  // rige: elegirlo otra vez lo suelta
        if (t.closest('#tareas-puestos [data-accion="filtros-quitar"]')) { quitarFiltros(); return; }
        const fo = t.closest<HTMLElement>('.filtros [data-accion="filtro"]');
        if (fo) { elegirFiltro(fo.dataset.id ?? ''); return; }
        // «verlas», en la lista vacía de «mías» (dia.ts, `vaciaDeMias`); y desde Táctica, la lista se abre con ellas
        if (t.closest('[data-accion="ver-demas"]')) { estado.ver = 'todas'; guardar(); aplicar(); return; }
        const rv = t.closest<HTMLElement>('[data-accion="revisar"][data-valor]')?.dataset.valor;
        if (rv === 'otro-mundo') verOtro = true;
        if (rv === 'algun-dia') verAlgunDia = true;
        if (rv === 'otros' || rv === 'todas' || rv === 'mias' || rv === 'otro-mundo' || rv === 'algun-dia') { estado.ver = rv === 'otros' || rv === 'todas' ? 'todas' : 'mias'; estado.ordenC = ''; guardar(); }
        const pfo = t.closest<HTMLElement>('.filtros [data-accion="proy-filtro"]');
        if (pfo) { elegirFiltroProy(pfo.dataset.id ?? ''); return; }
        // el orden de proyectos (componentes/orden.ts): la opción que rige, otra vez, vuelve al orden de siempre
        const po = t.closest<HTMLElement>('.orden [data-accion="proy-orden"]');
        if (po) { const k = (po.dataset.id ?? '').slice('proyectos:'.length); estado.ordenP = estado.ordenP === k ? '' : k; guardar(); aplicarProyectos(); return; }
        // una sección de proyectos (o de iniciativas, o un programa): se abre o se pliega aquí, sin ir y volver, y se
        // recuerda; una acción de su cabecera (el → de las iniciativas) es suya
        const ps = t.closest<HTMLElement>('.proy-lista .item[data-accion="proy-seccion"]');
        if (ps && !t.closest('.item-accion')) {
            const k = ps.dataset.sec ?? ps.dataset.id ?? '';
            const cual = ps.dataset.plegada === '1' ? 'pa' : 'pl';
            const xs = new Set(estado[cual] ?? []);
            if (xs.has(k)) xs.delete(k); else xs.add(k);
            estado[cual] = [...xs]; guardar(); aplicarProyectos(); return;
        }
        // una pestaña del detalle de un proyecto (o «los N pendientes» del resumen): se cambia aquí, sin ir y volver
        const pd = t.closest<HTMLElement>('#proy-det [data-pest]');
        if (pd) { estado.pd = pd.dataset.pest; guardar(); aplicarDetalle(); const det = $('proy-det'); if (det) det.scrollTop = 0; return; }
        const mas = t.closest<HTMLElement>('#proy-det .mas');
        if (mas) {
            const r = mas.previousElementSibling;
            if (r instanceof HTMLElement) { r.classList.add('entero'); r.style.maxHeight = ''; }
            mas.hidden = true; return;
        }
        // el nombre de una columna de proyectos: ordena por ella; otra vez, o «estado», vuelve al orden de siempre
        const op = t.closest<HTMLElement>('[data-orden-p]');
        if (op) { const k = op.dataset.ordenP ?? ''; estado.ordenP = k === 'estado' || estado.ordenP === k ? '' : k; guardar(); aplicarProyectos(); return; }
        if (t.closest('#proy-det [data-accion="proy-volver"]')) { volverALista(); return; }
        // su ✕: el Dashboard lo deja sin elegir y repinta (lo manda el manejador general); aquí, que no quede abierto
        if (t.closest('#proy-det [data-accion="proy-cerrar"]')) { detalleAbierto = false; marcarDetalle(); }
        // un proyecto lo abre solo su nombre: el resto de la fila es de sus celdas, y un clic al lado de una vacía no abre
        // otra cosa. Con el dedo no se apunta fino: en el teléfono lo abre todo lo que no sea una celda, una columna o una acción. Su ⋯, su prioridad y el estado de
        // una iniciativa abren su menú sin elegirla (el manejador general)
        const fp = t.closest<HTMLElement>('.proy');
        if (fp && (t.closest('[data-accion="proy-sel"]') || (document.body.classList.contains('angosto')
            && !t.closest('.item-fin, .col-p, .celda, .menu-fila, .item-ranura.cambia, .ini-estado[data-accion]')))) {
            e.preventDefault(); celdaP = null; elegirProy(fp); marcarCelda(); return;
        }
        // una columna que solo se lee dice lo de su globo (el clic lo esconde, y con el dedo no hay); una celda, web/campos.ts
        const solo = fp && !t.closest('.celda, .enc-celda, [data-accion]') ? t.closest<HTMLElement>('.col-p, .item-meta > *') : null;
        if (solo?.title) { ui.estado(solo.title.replace(/\s*\n\s*/g, ' · '), 6000); return; }
        // un enlace del README: lo abre el Dashboard (un archivo del repositorio o una pestaña)
        const ln = t.closest<HTMLAnchorElement>(':is(.proy-readme, .det-md, .det-campos, .det-doc) a[href]');
        if (ln) {
            e.preventDefault();
            const base = ln.closest<HTMLElement>('[data-base]')?.dataset.base || '';
            enviar({ tipo: 'accion', accion: 'proy-enlace', valor: ln.getAttribute('href') ?? '', datos: base });
            return;
        }
        // el detalle de la tarea elegida: «‹» vuelve a la lista (en una columna); un clic en una fila lo abre
        if (t.closest('#tarea-lado [data-accion="lado-volver"]')) { dejarLado(); return; }
        const a = t.closest<HTMLElement>('[data-accion]');
        // una tarea la abre su nombre; con el dedo, toda la fila. Un clic donde no hay nada solo la elige
        const ft = t.closest<HTMLElement>('#tareas-t .tarea');
        if (ft && a?.dataset.accion === 'tareas-elegir') { verLado(ft); return; }
        if (ft && !a && !t.closest('.celda')) { if (document.body.classList.contains('angosto')) verLado(ft); else elegirTarea(ft); return; }
        // con el dedo no se apunta fino: en el detalle de un proyecto, en «esperando» y en un correo, toda la fila de una tarea hace lo que su nombre
        const fd = !a && !t.closest('.celda') && document.body.classList.contains('angosto') && t.closest<HTMLElement>(':is(#proy-det, #esperando, #tareas-sueltas) .tarea')?.querySelector<HTMLElement>('.tarea-nombre > [data-accion]');
        if (fd) { fd.click(); return; }
        // el ✓ tacha la fila al tiro, en cualquier lista (la de tareas, Hacer de Táctica, un bloque): hecha, sale cuando el
        // proveedor termina (tareas.ts); si no, vuelve como estaba y se dice por qué
        // (también los ✓ de la columna de acciones: la fila se tacha y el ✓ es un círculo que se llena mientras el
        // proveedor trabaja: componentes/circulo.ts)
        if (a && (a.dataset.accion === 'hecha' || a.dataset.accion === 'hecha-fila' || a.dataset.accion === 'hecha-vineta')) {
            a.closest('.tarea, .item')?.classList.add('marcada');
            if (a.classList.contains('rap') || a.classList.contains('item-accion')) { a.classList.add('girando'); a.innerHTML = circulo({ mov: 'llena' }); }
        }
        // un botón que manda lo escrito en un campo (el de escribirle al agente sobre una reunión)
        const campo = a?.dataset.campo ? $<HTMLTextAreaElement>(a.dataset.campo) : null;
        if (campo && !campo.value.trim()) { campo.focus(); return; }
        if (a) enviar({ tipo: 'accion', accion: a.dataset.accion, valor: a.dataset.valor, nuevo: e.metaKey || e.ctrlKey, datos: campo ? campo.value : undefined,
            donde: entidades.dondeDe(e, a) });
        if (campo) campo.value = '';
    });

    // el clic derecho sobre una fila que tiene menú (su ⋯: un proyecto, una tarea, un pendiente) lo abre ahí mismo
    raiz.addEventListener('contextmenu', e => {
        const fila = (e.target as HTMLElement).closest('.proy, .tarea, .fila, .rutina, .est-u');
        const menu = fila?.querySelector<HTMLElement>('.menu-fila[data-accion], .item-menu[data-accion]');
        if (!menu?.dataset.accion) return;
        e.preventDefault();
        enviar({ tipo: 'accion', accion: menu.dataset.accion, valor: menu.dataset.valor, donde: entidades.dondeDe(e) });
    });

    // las teclas: solo mientras el dashboard se ve, y no si se escribe en un campo de afuera (la barra, una terminal)
    // ni hay un diálogo abierto (un campo, un menú: web/interfaz.ts), que se queda con las suyas
    // buscar en la página con el navegador: que esté todo el texto
    window.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') completar(); }, true);
    window.addEventListener('keydown', e => {
        if (!visible() || document.querySelector('dialog[open]')) return;
        const activo = document.activeElement;
        if (activo && activo !== document.body && !raiz.contains(activo) && escribiendoEn(activo)) return;
        tecla(e, activo);
    });
    function tecla(e: KeyboardEvent, activo: Element | null): void {
        // en un «sí o no» con el foco, ⏎ y espacio son suyos (es un <button>): si no, el espacio sería un atajo
        if ((e.key === ' ' || e.key === 'Enter') && !e.metaKey && !e.ctrlKey && activo?.matches('button.si-no')) return;
        // escribiendo en el formulario de un periódico: las letras son del campo, no atajos
        if ($('form-per')) {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); guardarPer(); return; }
            const escribiendo = escribiendoEn(activo);
            if (e.key === 'Escape') { e.preventDefault(); if (escribiendo) { (activo as HTMLElement).blur(); return; } enviar({ tipo: 'accion', accion: 'per-cancelar' }); return; }
            if (escribiendo) return;
        }
        const bp = $<HTMLInputElement>('buscar-p');
        if (bp && activo === bp) {         // en proyectos: ⏎ abre el primero que calza
            // sin nada escrito, → entra a las celdas de la fila elegida (y con una elegida, las teclas son de ella)
            if (!bp.value && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'ArrowRight' || celdaP !== null) && teclaCelda(e.key)) { e.preventDefault(); return; }
            if (e.key === 'Escape') { e.preventDefault(); if (bp.value) { bp.value = ''; estado.pq = ''; guardar(); aplicarProyectos(); } else enviar({ tipo: 'accion', accion: 'dia' }); }
            else if (e.key === 'Enter') { e.preventDefault(); const vis = proyectosVisibles(); const f = vis.find(x => x.classList.contains('activa')) || vis[0]; if (f) enviar({ tipo: 'accion', accion: 'proyecto', valor: f.dataset.valor }); }
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); moverProy(e.key === 'ArrowDown' ? 1 : -1); }
            return;
        }
        if (bp && !e.metaKey && !e.ctrlKey && !e.altKey && !escribiendoEn(activo) && teclaCelda(e.key)) { e.preventDefault(); return; }
        if (bp && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'j' || e.key === 'k')) { e.preventDefault(); moverProy(e.key === 'ArrowDown' || e.key === 'j' ? 1 : -1); return; }
        if (bp && e.key === 'Enter') { const f = raiz.querySelector<HTMLElement>('.proy.activa'); if (f && !f.hidden) { e.preventDefault(); enviar({ tipo: 'accion', accion: 'proyecto', valor: f.dataset.valor }); return; } }
        if (bp && e.key === 'Escape' && detalleAbierto && unaColumna()) { e.preventDefault(); volverALista(); return; }
        // en dos columnas, ⎋ cierra el detalle como su ✕ (la lista a todo el ancho); sin detalle, sale a «día»
        if (bp && e.key === 'Escape' && !unaColumna() && raiz.querySelector('#proy-det .det-cab')) { e.preventDefault(); enviar({ tipo: 'accion', accion: 'proy-cerrar' }); return; }
        if (bp && e.key === 'Escape') { e.preventDefault(); enviar({ tipo: 'accion', accion: 'dia' }); return; }
        if (bp && e.key === '/') { e.preventDefault(); bp.focus(); return; }
        // la ficha de una tarea: ⏎ la acción principal, ← → la propuesta anterior o siguiente, ⎋ vuelve a hoy
        // escribiendo en la ficha (el porqué de una lectura): las teclas son del campo, y ⎋ sale de él
        if ($('ficha-tarea') && escribiendoEn(activo) && raiz.contains(activo)) {
            if (e.key === 'Escape') { e.preventDefault(); (activo as HTMLElement).blur(); }
            return;
        }
        if ($('ficha-tarea') && !e.metaKey && !e.ctrlKey && !e.altKey) {
            const acc = ({ Enter: 'tarea-principal', ArrowRight: 'tarea-siguiente', ArrowLeft: 'tarea-anterior', Escape: 'volver-ficha' } as Record<string, string>)[e.key];
            if (acc) { e.preventDefault(); enviar({ tipo: 'accion', accion: acc }); return; }
        }
        // en la ficha de un proceso periódico: ⏎ lo corre ahora, ⎋ vuelve a la lista
        if ($('ficha-per') && !e.metaKey && !e.ctrlKey && !e.altKey) {
            if (e.key === 'Enter') { e.preventDefault(); enviar({ tipo: 'tecla', k: '⏎' }); return; }
            if (e.key === 'Escape') { e.preventDefault(); enviar({ tipo: 'accion', accion: 'periodicos' }); return; }
        }
        // en el calendario, ← → cambian de día
        if ($('cal-dia') && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault(); enviar({ tipo: 'accion', accion: 'cal-dia', valor: e.key === 'ArrowLeft' ? '-1' : '1' }); return;
        }
        // en «tareas»: escribir en la búsqueda; ⏎ abre la primera que se ve; / va a buscar
        // el buscador de la bandeja: ⎋ lo vacía, y otra vez lo suelta; / lo enfoca
        const bc = raiz.querySelector<HTMLInputElement>('input.buscar-c');
        if (bc && activo instanceof HTMLInputElement && activo.classList.contains('buscar-c')) {
            if (e.key === 'Escape') {
                e.preventDefault();
                if (activo.value) { activo.value = ''; estado.cq = { ...estado.cq, [activo.dataset.bloque ?? '']: '' }; guardar(); aplicarCorreo(); } else activo.blur();
            }
            return;
        }
        if (bc && e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !escribiendoEn(activo)) { e.preventDefault(); bc.focus(); return; }
        const bt = $<HTMLInputElement>('buscar-t');
        // en «tareas», ↑ ↓ eligen otra (también desde el buscador): sus acciones, abajo
        if ($('tareas-t') && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
            && (activo === bt || !escribiendoEn(activo))) { e.preventDefault(); moverTarea(e.key === 'ArrowDown' ? 1 : -1); return; }
        if (bt && activo === bt) {
            if (e.key === 'Escape') { e.preventDefault(); if (bt.value) { bt.value = ''; estado.tq = ''; guardar(); aplicarTareas(); } else bt.blur(); return; }
            if (e.key !== 'Enter') return;
        }
        if (bt && e.key === '/') { e.preventDefault(); bt.focus(); return; }
        // en «tareas», ⏎ abre la elegida: su ficha (o su hilo, si no tiene). En la pestaña de un proveedor, la primera
        if ($('tareas-t') && e.key === 'Enter') {
            const f = tareasVisibles().find(x => x.classList.contains('activa')) ?? tareasVisibles()[0];
            if (f) { e.preventDefault(); enviar({ tipo: 'accion', accion: 'tareas-soltar', valor: `ver|${f.dataset.valor}` }); return; }
        } else if ($('revisar') && e.key === 'Enter') {
            const f = raiz.querySelector<HTMLElement>('#revisar .tarea:not([hidden])');
            if (f) { e.preventDefault(); enviar({ tipo: 'accion', accion: f.dataset.accion, valor: f.dataset.valor }); return; }
        }
        if (e.metaKey || e.ctrlKey || e.altKey) return;    // los atajos con modificador son del navegador
        // lo que queda (una letra, ⎋) es un atajo del dashboard: no si se está escribiendo en otro campo suyo
        if (escribiendoEn(activo)) return;
        // el detalle de la tarea elegida: ⎋ vuelve a la lista (en una columna) o lo cierra, como su ✕
        if (e.key === 'Escape' && $('tarea-lado')?.querySelector('.det-cab')) {
            if (ladoSolo()) { if (ladoDe) { e.preventDefault(); dejarLado(); return; } }
            else { e.preventDefault(); enviar({ tipo: 'accion', accion: 'lado-cerrar' }); return; }
        }
        // un correo abierto al lado de la lista: ⎋ lo cierra y deja la lista
        if (e.key === 'Escape' && raiz.querySelector('.dividido')) { enviar({ tipo: 'accion', accion: 'item-volver' }); return; }
        if (e.key === 'Escape') { enviar({ tipo: 'accion', accion: 'volver' }); return; }
        if (e.key.length === 1) { e.preventDefault(); enviar({ tipo: 'tecla', k: e.key }); }
    }

    /** Lo abierto en una parte que se va a repintar y hasta dónde se leía: lo que devuelve lo repone si sigue siendo del mismo
     *  (`data-mismo`: llegaron sus pendientes, su README); de otro, parte de arriba. */
    function lugarEn(id: string): () => void {
        const el = $(id);
        const mismo = el?.querySelector<HTMLElement>('[data-mismo]')?.dataset.mismo;
        const abiertos = [...el?.querySelectorAll<HTMLElement>('details[open][data-k], .entero[data-k]') ?? []].map(x => x.dataset.k ?? '');
        const arriba = el?.scrollTop ?? 0;
        return () => {
            const ahora = $(id);
            if (!ahora) return;
            if (!mismo || ahora.querySelector<HTMLElement>('[data-mismo]')?.dataset.mismo !== mismo) { ahora.scrollTop = 0; return; }
            for (const k of abiertos) {
                const x = ahora.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`);
                if (x instanceof HTMLDetailsElement) x.open = true; else if (x) { x.classList.add('entero'); x.style.maxHeight = ''; }
            }
            ahora.scrollTop = arriba;
        };
    }

    // lo que se ve, leído de la página: vale para cualquier pantalla con filtros, buscador y filas
    const seVe = (el: HTMLElement) => !el.hidden && (el.checkVisibility?.() ?? true);
    /** Una fila en palabras: su dirección (si es de una tarea o un proyecto), y lo que dice, sin sus íconos ni sus acciones. */
    const enPalabras = (f: HTMLElement): string => {
        const x = f.cloneNode(true) as HTMLElement;
        for (const b of x.querySelectorAll('.i, .item-acciones, .item-accion, .item-menu, .menu-fila, .circulo, template')) b.remove();
        const partes = [...x.children].map(c => (c.textContent ?? '').replace(/[\uE000-\uF8FF]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
        const texto = partes.join(' · ') || (x.textContent ?? '').replace(/\s+/g, ' ').trim();
        const v = f.dataset.valor ?? '', d = f.dataset.dias;
        const direccion = f.dataset.direccion || (f.matches('.tarea') && v.startsWith('[') ? (([, id, ref]) => id || ref)(JSON.parse(v) as string[]) : f.matches('.proy') ? `proyecto:${v}` : '');
        return [direccion && !texto.includes(direccion) ? direccion : '', texto.length > 200 ? `${texto.slice(0, 199)}…` : texto,
            f.matches('.tarea') && d && Number(d) < 0 ? `vencida hace ${-Number(d)} días` : ''].filter(Boolean).join(' · ');
    };
    const FILAS = ':is(.tarea, .proy, .item, .est-u):not(.cabecera, .encabezado, .proy-sec-cab)';
    const vista: VistaDia = {
        get visible() { return visible(); },
        loVisto(filas = false) {
            const pares: [string, string][] = [];
            const filtros = [...raiz.querySelectorAll<HTMLElement>('.filtros-grupo')].filter(seVe).flatMap(g => {
                // solo lo que se puso: la que rige de fábrica («todas») no filtra, y su globo no ofrece soltarla
                const puestas = [...g.querySelectorAll<HTMLElement>('.filtros-op.si')].filter(b => /\(clic: soltarlo\)$/.test(b.title));
                const { nombre, opciones } = leerGrupo(g), si = opciones.filter(o => o.si && puestas.some(b => b.dataset.id === o.id)).map(o => o.nombre);
                for (const v of si) pares.push([nombre || 'filtro', v]);
                return si.length ? [[nombre, si.join(', ')].filter(Boolean).join(' ')] : [];
            });
            const buscado = [...raiz.querySelectorAll<HTMLInputElement>('#dia input.buscar-c, #buscar, #buscar-p, #buscar-t')].find(seVe)?.value.trim() ?? '';
            const vistas = filas ? [...dia.querySelectorAll<HTMLElement>(FILAS)].filter(f => seVe(f) && !f.parentElement?.closest(FILAS) && !f.closest('aside, #proy-det, #tarea-lado, .pie-elegido')) : [];
            return { filtros, pares, buscado, filas: vistas.slice(0, 30).map(enPalabras), total: vistas.length };
        },
        responderLienzo(id, respuesta) {
            const quien = esperanLienzo.get(id);
            if (!quien) return;
            esperanLienzo.delete(id);
            quien.fuente.postMessage({ lienzo: 'respuesta', id: quien.suyo, ...respuesta }, '*');
        },
        barra: ponerBarra,
        pintar(html, barra = '') {
            ponerBarra(barra);
            const activo = document.activeElement as HTMLInputElement | null;
            // el foco se recupera solo si estaba en el dashboard: si no, es de la barra o de un hilo
            const adentro = !!activo && raiz.contains(activo);
            const id = adentro ? activo!.id : '';
            const enCorreo = adentro && activo!.classList.contains('buscar-c') ? activo!.dataset.bloque ?? '' : undefined;
            const pos = id === 'buscar' || id === 'buscar-p' || id === 'buscar-t' || enCorreo !== undefined ? activo!.selectionStart ?? 0 : 0;
            // lo de un campo de una tarjeta de Táctica (web/tarjeta-campo.ts): el texto lo pinta Táctica; el foco, aquí
            const enCampo = campos.foco(dia);
            // y en el detalle de un proyecto, lo abierto y hasta dónde se iba leyendo
            // (y en el de la tarea elegida)
            const volver = [lugarEn('proy-det'), lugarEn('tarea-lado')];
            leyendo = queSeLee();
            dia.innerHTML = html;
            for (const v of volver) v();
            campos.alPintar(dia, enCampo);
            // pestañas que no caben: al «⋯», y la abierta a la vista (web/pestanas.ts)
            acomodarTodas(dia);
            const nt2 = $<HTMLInputElement>('buscar-t');
            if (nt2) { nt2.value = estado.tq || ''; if (id === 'buscar-t') { nt2.focus(); nt2.setSelectionRange(pos, pos); } }
            const np = $<HTMLInputElement>('buscar-p');
            // en proyectos, el buscador toma el foco al llegar (si nadie más lo tiene: la barra, un hilo); en el teléfono,
            // solo si ya lo tenía: ahí el foco abre el teclado, y el buscador vacío es su lupa junto a los filtros (buscador.css)
            const libre = adentro || !activo || activo === document.body;
            const llegar = id !== 'buscar' && !document.body.classList.contains('angosto');
            if (np) { np.value = estado.pq; if (libre && (id === 'buscar-p' || llegar) && visible()) { np.focus(); np.setSelectionRange(pos || np.value.length, pos || np.value.length); } }
            for (const i of todos<HTMLInputElement>('input.buscar-c')) {
                i.value = estado.cq?.[i.dataset.bloque ?? ''] ?? '';
                if (enCorreo !== undefined && i.dataset.bloque === enCorreo) { i.focus(); i.setSelectionRange(pos, pos); }
            }
            aplicar(); aplicarProyectos(); aplicarCorreo(); aplicarDetalle(); marcarDetalle(); tablas.restaurar(); volverALeer(); marcarCelda();
            // lo que se escribe en la celda de una fila, o en un dato del detalle (web/campos.ts), sigue con el foco
            if (adentro) enfocarEscrito();
            // los encabezados de las tablas: el ícono de la columna donde su nombre no cabe
            acomodarEncabezados(raiz);
            cambio();
        },
        parcial(id, html) {
            const el = $(id);
            if (!el) return;
            const volver = lugarEn(id);
            const escribia = el.contains(document.activeElement);
            el.innerHTML = html; filtrarSkills();
            volver();
            if (id === 'proy-det') { aplicarDetalle(); marcarDetalle(); tablas.restaurar(); acomodarEncabezados(el); }
            if (id === 'tareas-sueltas') tablas.restaurar();
            if (escribia) enfocarEscrito();
            cambio();
        },
        cuentasProyectos(cuentas) {
            // cuántos pendientes tiene cada proyecto: llegan después de la lista, a su columna
            for (const f of todos('.proy')) {
                const k = cuentas[f.dataset.valor ?? ''] || 0;
                f.dataset.pend = k ? String(k) : '';
                const celda = f.querySelector('.tareas-p'); if (celda) celda.textContent = k ? String(k) : '';
            }
            aplicarProyectos();
        },
    };
    return vista;
}
