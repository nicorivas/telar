// El dashboard en la página: lo que pasa en el navegador con lo que dibuja panel.ts. Filtra y ordena las listas
// (tareas, proyectos), recuerda lo elegido (modo, búsqueda, orden), atiende los clics y las teclas, y le avisa a
// Dashboard (`enviar`, panel.ts) lo que tiene que hacer él: abrir una tarea, cambiar de pestaña, guardar un formulario.
// Todo queda dentro de su elemento (`.v-dia`); sus estilos, en media/css/dia.css, plan.css (el calendario), proyectos.css y
// ahora.css (con @scope, en `.v-dia`).
//
// Las teclas: el dashboard comparte la página con la barra y las vistas de los hilos, así que sus atajos solo
// valen mientras se ve, y nunca mientras se escribe en un campo de afuera (el buscador de la barra, la terminal).

import * as entidades from '../../web/entidades';
import { I } from '../../web/iconos';
import { circulo } from '../../componentes/circulo';
import { contarFiltro, leerGrupo, marcarFiltros } from '../../componentes/filtros';
import { VUELVE, acomodar as acomodarEncabezados } from '../../componentes/encabezado';
import * as ui from '../../web/ui';
import * as mensajes from '../../web/mensaje';
import { marcar, acomodarTodas } from '../../web/pestanas';
import { armarPrompt } from './config/periodicos';
import { esDeuda } from './dia';

/** Lo que la vista le pide al Dashboard (`Dashboard.mensaje`, panel.ts). */
export interface MensajeDia { tipo: string; accion?: string; valor?: string; nuevo?: boolean; k?: string; url?: string; datos?: string;
    /** dónde se hizo clic: un menú se abre ahí (web/entidades.ts) */
    donde?: { x: number; y: number } }

/** La vista ya montada: el Dashboard le manda lo que hay que dibujar. */
export interface VistaDia {
    /** la pantalla entera: su cuerpo (lo que va dentro de `#dia`) y su barra (componentes/pantalla.ts), arriba */
    pintar(html: string, barra?: string): void;
    /** un pedazo, sin tocar lo escrito en lo demás (el formulario de un periódico, el detalle de un proyecto) */
    parcial(id: string, html: string): void;
    /** cuántos pendientes tiene cada proyecto: llega después de la lista */
    cuentasProyectos(cuentas: Record<string, number>): void;
    /** se ve (es lo que está a la derecha, y la pestaña del navegador está al frente) */
    readonly visible: boolean;
    /** la respuesta a lo que pidió un lienzo (`window.lienzo.pedir`), a ese lienzo y a ningún otro */
    responderLienzo(id: string, respuesta: { ok: boolean; datos?: unknown; error?: string }): void;
    /** dejar puesto un filtro de «tareas» (`deuda`, `vencidas`…), sin lo buscado: para abrirla así desde otra pantalla */
    filtrarTareas(modo: string): void;
}

interface Estado {
    modo: string; q: string; todas: boolean; pq: string; po: string; to: string; area: string; dueno: string;
    pc: boolean; pf: Record<string, string>; pl?: string[]; pa?: string[]; pd?: string; ordenP?: string; ordenC?: string; tm?: string; tq?: string; cq?: Record<string, string>; tmv?: number; pfv?: number;
}

const LLAVE = 'telar.dashboard.estado';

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

export function montarDia(raiz: HTMLElement, enviar: (m: MensajeDia) => void): VistaDia {
    raiz.classList.add('v-dia');
    // la barra de la pantalla, quieta arriba mientras el cuerpo corre (dia.css), y el cuerpo
    raiz.innerHTML = '<div id="barra-dia"></div><div id="dia"><div class="aviso">leyendo el día…</div></div>';
    const dia = raiz.querySelector<HTMLElement>('#dia')!;
    const barraDia = raiz.querySelector<HTMLElement>('#barra-dia')!;
    // la barra se rehace solo si cambió: el repintado de cada minuto no le quita el mouse a un botón
    let barraPintada = '';
    const $ = <T extends HTMLElement = HTMLElement>(id: string) => raiz.querySelector<T>(`#${id}`);
    const todos = <T extends HTMLElement = HTMLElement>(sel: string) => [...raiz.querySelectorAll<T>(sel)];
    const visible = () => !raiz.hidden && raiz.isConnected && !document.hidden;

    const estado: Estado = Object.assign({ modo: 'urgentes', q: '', todas: false, pq: '', po: 'fecha', to: 'urgencia', area: '', dueno: '', pc: false, pf: {} }, leerEstado());
    // antes, «area» filtraba por la carpeta de la raíz (trabajo, personal…); ahora es el área del documento
    // «tareas» abre en «esta semana» (8-oct): lo que estaba guardado como «todas» pasa una vez a ese modo
    if (!estado.tmv) { if (!estado.tm || estado.tm === 'todas') estado.tm = 'semana'; estado.tmv = 1; }
    if (!estado.pfv) { estado.pf = { ...(estado.pf || {}) }; if (estado.pf.area) { estado.pf.raiz = estado.pf.area; estado.pf.area = ''; } estado.pfv = 2; }
    const guardar = () => { try { localStorage.setItem(LLAVE, JSON.stringify(estado)); } catch { /* sin almacén */ } };

    // el área y el dueño filtran antes que todo lo demás: lo que queda fuera ni se cuenta
    const pasaArea = (f: HTMLElement, area: string) => !area || f.dataset.area === area;
    const pasaDueno = (f: HTMLElement, dueno: string) => {
        if (dueno === 'mias' && f.dataset.mia === '0') return false;
        if (dueno === 'otros' && (f.dataset.mia !== '0' || f.dataset.sin === '1')) return false;
        if (dueno === 'sin' && f.dataset.sin !== '1') return false;
        return true;
    };
    const pasa = (f: HTMLElement) => pasaArea(f, estado.area) && pasaDueno(f, estado.dueno);
    // código de mayor a menor, con los números como números (T130 antes que T81): lo más nuevo
    // arriba, como el orden «número descendente» de flow. El texto, sin tildes.
    const comparar = (a: HTMLElement, b: HTMLElement) => {
        if (estado.to === 'codigo') return (b.dataset.ref ?? '').localeCompare(a.dataset.ref ?? '', undefined, { numeric: true });
        if (estado.to === 'alfa') return (a.dataset.alfa ?? '').localeCompare(b.dataset.alfa ?? '');
        return Number(a.dataset.orden) - Number(b.dataset.orden);
    };
    const filas = () => { const c = $('tareas'); return c ? [...c.querySelectorAll<HTMLElement>('.tarea')] : []; };
    const visibles = () => filas().filter(f => !f.hidden);
    const conTodas = (partes: string[]) => (f: HTMLElement) => partes.every(p => (f.dataset.texto ?? '').includes(p));

    function aplicar(): void {
        aplicarTareas();   // el área y el responsable filtran también la de «tareas», donde se eligen
        const c = $('tareas'); if (!c) return;
        // el área filtra antes que todo lo demás: lo de otra área ni se cuenta
        const lasDeHoy = filas().filter(pasa);
        for (const f of filas()) if (!lasDeHoy.includes(f)) f.hidden = true;
        const partes = norm(estado.q).split(/\s+/).filter(Boolean);
        let lista = lasDeHoy;
        if (partes.length) lista = lasDeHoy.filter(conTodas(partes));
        else if (estado.modo === 'urgentes') lista = lasDeHoy.filter(f => f.dataset.urgente === '1');
        else if (estado.modo === 'propuestas') lista = lasDeHoy.filter(f => f.dataset.propuesta === '1');
        lista.sort(comparar);
        const limite = partes.length || estado.todas || estado.modo === 'propuestas' ? lista.length : (estado.modo === 'urgentes' ? 8 : 15);
        for (const f of lasDeHoy) f.hidden = true;
        const mas = $('tareas-mas')!;
        lista.forEach((f, i) => { c.insertBefore(f, mas); f.hidden = i >= limite; });
        const resto = lista.length - Math.min(limite, lista.length);
        mas.hidden = resto <= 0;
        mas.textContent = `+ ${resto} más`;
        const vacio = $('tareas-vacio')!;
        vacio.hidden = lista.length > 0;
        vacio.textContent = partes.length ? 'sin resultados' : estado.modo === 'propuestas' ? 'nada que decidir' : 'nada urgente';
        for (const b of todos('[data-orden-t]')) b.classList.toggle('activo', b.dataset.ordenT === estado.to);
        for (const b of todos('[data-modo-tareas]')) b.classList.toggle('activo', !partes.length && b.dataset.modoTareas === estado.modo);
        const cuenta = $('tareas-cuenta');
        if (cuenta) cuenta.textContent = partes.length ? `${lista.length} de ${lasDeHoy.length}` : '';
    }
    // la pestaña «tareas»: todas, filtradas por modo (por revisar, vencidas…), área, dueño y lo buscado
    const enModo = (f: HTMLElement, modo?: string) => {
        const m = modo || estado.tm || 'semana', d = f.dataset.dias ? Number(f.dataset.dias) : null;  // sin fecha, el ítem no lleva data-dias
        if (m === 'revisar') return f.dataset.rev === '1';
        if (m === 'vencidas') return d !== null && d < 0;
        if (m === 'deuda') return esDeuda(d);
        if (m === 'semana') return f.dataset.sem === '1';
        if (m === 'estrella') return f.dataset.estrella === '1';
        if (m === 'encurso') return f.dataset.encurso === '1';
        if (m === 'sinfecha') return d === null;
        return true;
    };
    // el orden de la columna elegida en «tareas»; sin elegir, la urgencia. Lo vacío siempre al final
    const compararColumna = (a: HTMLElement, b: HTMLElement) => {
        const k = estado.ordenC || '';
        if (!k) return Number(a.dataset.orden) - Number(b.dataset.orden);
        const x = a.dataset[k] || '', y = b.dataset[k] || '';
        if (x !== y) {
            if (!x || !y) return x ? -1 : 1;
            if (k === 'dias') return Number(x) - Number(y);
            // el código, de mayor a menor con los números como números (lo más nuevo arriba)
            if (k === 'ref') return y.localeCompare(x, undefined, { numeric: true });
            return x.localeCompare(y);
        }
        return Number(a.dataset.orden) - Number(b.dataset.orden);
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
        // el área o el responsable que rige y ya no está entre las opciones (no queda ninguna de esa área) se suelta:
        // si no, la lista seguiría filtrada sin que se vea por qué, y sin «todas» no habría cómo soltarlo
        const hay = (g: string, k: string) => !!$('revisar')?.querySelector(`.filtros-op[data-id="${CSS.escape(`${g}:${k}`)}"]`);
        if (estado.area && !hay('area', estado.area)) { estado.area = ''; guardar(); }
        if (estado.dueno && !hay('dueno', estado.dueno)) { estado.dueno = ''; guardar(); }
        const lasDeTodas = [...c.querySelectorAll<HTMLElement>('.tarea')];
        const partes = norm(estado.tq || '').split(/\s+/).filter(Boolean);
        const conTexto = conTodas(partes);
        const vacio = $('tareas-t-vacio')!;
        lasDeTodas.sort(compararColumna);
        for (const s of todos<HTMLElement>('.orden [data-id^="tareas:"]')) {
            const k = (s.dataset.id ?? '').slice(7), si = k === (estado.ordenC || '');
            s.classList.toggle('si', si);
            s.title = s.title.replace(/ \(clic: volver.*\)$/, '') + (si ? ' (clic: volver al orden de telar)' : '');
        }
        let n = 0;
        for (const f of lasDeTodas) {
            c.insertBefore(f, vacio);
            f.hidden = !(pasa(f) && enModo(f) && conTexto(f));
            if (!f.hidden) n += 1;
        }
        vacio.hidden = n > 0 || !lasDeTodas.length;
        vacio.textContent = partes.length ? 'sin resultados' : 'nada aquí';
        // en «esta semana», lo demás queda plegado detrás de «ver todas»: cuántas más hay con los otros filtros
        const mas = $('tareas-t-mas');
        if (mas) {
            const resto = (estado.tm || 'semana') === 'semana' ? lasDeTodas.filter(f => f.hidden && pasa(f) && conTexto(f)).length : 0;
            mas.hidden = resto === 0;
            mas.textContent = `ver todas (${resto} más)`;
            c.appendChild(mas);
        }
        const lista = $('revisar') ?? raiz;
        marcarFiltros(lista, 'modo', estado.tm || 'semana', 'semana');
        marcarFiltros(lista, 'area', estado.area || '');
        marcarFiltros(lista, 'dueno', estado.dueno || '');
        // cada opción dice cuántas quedarían si se la eligiera, con lo demás que está filtrado (la búsqueda y los
        // otros grupos): la de la que rige es lo que se ve
        const cuantas = (cond: (f: HTMLElement) => boolean) => lasDeTodas.filter(f => conTexto(f) && cond(f)).length;
        const deja: Record<string, (f: HTMLElement, k: string) => boolean> = {
            modo: (f, k) => enModo(f, k) && pasaArea(f, estado.area) && pasaDueno(f, estado.dueno),
            area: (f, k) => enModo(f) && pasaArea(f, k) && pasaDueno(f, estado.dueno),
            dueno: (f, k) => enModo(f) && pasaArea(f, estado.area) && pasaDueno(f, k),
        };
        for (const b of lista.querySelectorAll<HTMLElement>('.filtros-op')) {
            const id = b.dataset.id ?? '', i = id.indexOf(':'), cumple = deja[id.slice(0, i)];
            if (cumple) contarFiltro(b, cuantas(f => cumple(f, id.slice(i + 1))));
        }
        for (const b of todos('[data-orden-t]')) b.classList.toggle('activo', b.dataset.ordenT === estado.to);
        const cuenta = $('tareas-t-cuenta');
        if (cuenta) cuenta.textContent = partes.length || (estado.tm || 'semana') !== 'todas' ? `${n} de ${lasDeTodas.length}` : '';
    }
    // un filtro de «tareas»: rige la opción elegida, y si ya regía se suelta. El área y el responsable filtran también
    // la lista de hoy: `aplicar` rehace las dos
    function elegirFiltro(id: string): void {
        const i = id.indexOf(':'), g = id.slice(0, i), k = id.slice(i + 1);
        if (g === 'modo') estado.tm = (estado.tm || 'semana') === k ? 'semana' : k;
        else if (g === 'area') estado.area = estado.area === k ? '' : k;
        else if (g === 'dueno') estado.dueno = estado.dueno === k ? '' : k;
        else return;
        guardar(); aplicar();
    }
    // un grupo plegado (el área, el responsable): sus opciones en un menú bajo él, cada una con su cuenta; la que rige,
    // con la ✓ de la de ahora (`marcada`), y elegirla la suelta
    async function abrirFiltro(g: HTMLElement, donde: { x: number; y: number }): Promise<void> {
        const { nombre, opciones } = leerGrupo(g);
        const elegida = await ui.menu(opciones.map(o => ({
            id: o.id, label: o.nombre, description: [o.cuenta ?? '', o.si ? 'clic: soltarlo' : ''].filter(x => x !== '').join(' · '),
            ...o.si ? { marcada: true } : {},
        })), donde, nombre);
        // el de proyectos tiene su estado (vista.ts, `elegirFiltroProy`); los demás son de «tareas»
        if (elegida) (g.querySelector('.filtros-op[data-accion="proy-filtro"]') ? elegirFiltroProy : elegirFiltro)(elegida.id);
    }
    // un filtro de proyectos: el área elige una («todas» las suelta, y otro clic en la que rige, también); «ver
    // cerrados» y «no calza con el PMO» se prenden y apagan
    function elegirFiltroProy(id: string): void {
        const i = id.indexOf(':'), g = id.slice(0, i), v = id.slice(i + 1);
        if (g === 'ver' && v === 'cerrados') estado.pc = !estado.pc;
        else if (g === 'desacuerdo' || g === 'area' || g === 'papel' || g === 'proximo') { const pf = { ...(estado.pf || {}) }; pf[g] = pf[g] === v ? '' : v; estado.pf = pf; }
        else return;
        guardar(); aplicarProyectos();
    }
    // la pantalla de proyectos: las filas llegan en su orden de siempre (`data-orden`), por estado, cada sección con su
    // cabecera (seccion(): en ejecución, por partir…) y su separador. Aquí se filtran por todas las palabras y por el
    // área, los cerrados se esconden salvo que se pidan o se busquen, las secciones plegadas esconden sus filas (salvo
    // buscando: ahí se abre lo que calza), y se ordenan por la opción elegida: entonces van sin secciones, y lo vacío
    // siempre al final; empatadas, en su orden de siempre
    const proyectosVisibles = () => todos('#proyectos .proy, #iniciativas .proy').filter(f => !f.hidden);
    // y lo que viene (lo próximo, la próxima reunión, la próxima clase), que ordena desde los nombres de la tabla
    const COLS_P = ['nombre', 'fase', 'plazo', 'pend', 'proximo', 'reunion', 'clase'];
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
        const pasa = (f: HTMLElement, p = papel, x = proximo) => texto(f) && (!p || f.dataset.papel === p) && (!x || f.dataset.proximo === x);
        const filas = [...c.querySelectorAll<HTMLElement>('.ini')];
        const abrir = partes.length > 0 || !!papel || !!proximo;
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
        for (const b of lista.querySelectorAll<HTMLElement>('.filtros-op[data-accion="proy-filtro"]')) {
            const id = b.dataset.id ?? '', i = id.indexOf(':'), g = id.slice(0, i), v = id.slice(i + 1);
            if (g === 'papel') contarFiltro(b, filas.filter(f => pasa(f, v, proximo)).length);
            else if (g === 'proximo') contarFiltro(b, filas.filter(f => pasa(f, papel, v)).length);
        }
        return [n, filas.length];
    };
    function aplicarProyectos(): void {
        const partes = norm(estado.pq).split(/\s+/).filter(Boolean);
        const buscando = partes.length > 0;
        const [ni, totalI] = aplicarIniciativas(partes);
        const c = $('proyectos');
        if (!c) {
            // las iniciativas (interno): lo buscado se cuenta igual
            separadores($('iniciativas'));
            const cuenta = $('proyectos-cuenta'); if (cuenta) cuenta.textContent = buscando ? `${ni} de ${totalI}` : '';
            return;
        }
        // el área y el orden rigen si la lista los ofrece (los negocios no filtran por área ni ordenan por fase): lo
        // elegido queda recordado para la lista que sí
        const lista = c.closest('.proy-lista') ?? raiz;
        const area = lista.querySelector('.filtros-grupo[data-grupo="area"]') ? (estado.pf || {}).area || '' : '';
        // rige si la lista lo ofrece: en el orden de su barra, o en el nombre de una columna de la tabla
        const k = COLS_P.includes(estado.ordenP ?? '')
            && lista.querySelector(`.ord[data-id="proyectos:${estado.ordenP}"], .encabezado [data-orden-p="${estado.ordenP}"]`) ? estado.ordenP! : '';
        const filas = [...c.querySelectorAll<HTMLElement>(':scope > :is(.proy, .proy-sec-cab, .sep)')].sort(compararProy(k));
        const vacio = $('proyectos-vacio');
        for (const f of filas) c.insertBefore(f, vacio);
        // el encabezado (componentes/encabezado.ts): la que rige, en el color del orden puesto (sin ninguna, «estado»: el de
        // siempre); su globo dice que otro clic vuelve
        for (const s of todos<HTMLElement>('.encabezado [data-orden-p]')) {
            const si = s.dataset.ordenP === (k || 'estado');
            s.classList.toggle('si', si);
            s.title = s.title.replace(VUELVE, '') + (si && k ? VUELVE : '');
        }
        for (const s of todos<HTMLElement>('.orden [data-accion="proy-orden"]')) {
            const si = (s.dataset.id ?? '').slice('proyectos:'.length) === k;
            s.classList.toggle('si', si);
            s.title = s.title.replace(/ \(clic: volver.*\)$/, '') + (si ? ' (clic: volver al orden de siempre)' : '');
        }
        const proys = filas.filter(f => f.classList.contains('proy'));
        // lo que deja pasar cada filtro (componentes/filtros.ts): la búsqueda, el área y los cerrados
        const pasaArea = (f: HTMLElement, a: string) => !a || f.dataset.unidad === a;
        const pasaCerrado = (f: HTMLElement, si: boolean) => f.dataset.sec !== 'cerrado' || si || buscando;
        // «no calza con el PMO»: solo los de estado propio distinto del de su fuente (proyectos.ts, `desacuerdo`), cerrados
        // también: uno cerrado a mano que su fuente no cerró es de los que hay que corregir allá
        const otro = lista.querySelector('.filtros-grupo[data-grupo="desacuerdo"]') ? (estado.pf || {}).desacuerdo || '' : '';
        const pasaOtro = (f: HTMLElement, si: string) => !si || f.dataset.desacuerdo === '1';
        const pasaCerradoU = (f: HTMLElement) => pasaCerrado(f, !!estado.pc || !!otro);
        let n = 0;
        const porSec = new Map<string, number>();
        for (const f of proys) {
            const pasa = conTodas(partes)(f) && pasaArea(f, area) && pasaCerradoU(f) && pasaOtro(f, otro);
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
        marcarFiltros(lista, 'area', area);
        marcarFiltros(lista, 'ver', estado.pc ? 'cerrados' : '');
        marcarFiltros(lista, 'desacuerdo', otro);
        const texto = conTodas(partes);
        for (const b of lista.querySelectorAll<HTMLElement>('.filtros-op[data-accion="proy-filtro"]')) {
            const id = b.dataset.id ?? '', i = id.indexOf(':'), g = id.slice(0, i), v = id.slice(i + 1);
            contarFiltro(b, proys.filter(f => texto(f) && (g === 'area' ? pasaArea(f, v) && pasaCerradoU(f) && pasaOtro(f, otro)
                : g === 'desacuerdo' ? pasaArea(f, area) && pasaOtro(f, v)
                    : pasaArea(f, area) && pasaOtro(f, otro) && f.dataset.sec === 'cerrado')).length);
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
    const unaColumna = () => { const l = raiz.querySelector<HTMLElement>('.proy-lista'); return !!l && getComputedStyle(l.parentElement!).gridTemplateColumns.split(' ').length < 2; };
    const marcarDetalle = () => raiz.querySelector<HTMLElement>('.proy-dos')?.classList.toggle('viendo-detalle', detalleAbierto);
    const abrirDetalle = () => {
        if (!detalleAbierto) listaEn = raiz.scrollTop;
        detalleAbierto = true; marcarDetalle();
        if (unaColumna()) raiz.scrollTop = 0;
    };
    const volverALista = () => {
        detalleAbierto = false; marcarDetalle();
        raiz.scrollTop = listaEn;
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
    function marcarCelda(): void {
        for (const c of todos('.proy .celda.elegida')) { c.classList.remove('elegida'); c.removeAttribute('aria-selected'); }
        const cs = celdasDe(raiz.querySelector('.proy.activa'));
        if (celdaP === null || !cs.length) return;
        const c = cs[Math.min(celdaP, cs.length - 1)];
        c.classList.add('elegida'); c.setAttribute('aria-selected', 'true');
    }
    function teclaCelda(k: string): boolean {
        const cs = celdasDe(raiz.querySelector('.proy.activa'));
        if (!cs.length) { celdaP = null; return false; }
        if (k === 'ArrowRight') { celdaP = celdaP === null ? 0 : Math.min(cs.length - 1, celdaP + 1); marcarCelda(); return true; }
        if (celdaP === null) return false;
        if (k === 'ArrowLeft') { celdaP = celdaP === 0 ? null : celdaP - 1; marcarCelda(); return true; }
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
            cuando: v('per-cuando'), carpeta: v('per-carpeta'), activo: !!$<HTMLInputElement>('per-activo')?.checked,
            despues: todos('[data-per-tras].activa').map(x => x.dataset.perTras ?? '').filter(Boolean),
            padre: raiz.querySelector<HTMLElement>('[data-per-padre].activa')?.dataset.perPadre ?? '' };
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
        if (t.id === 'per-skill-filtro') { filtrarSkills(); return; }
        if (t.id === 'per-mensaje') { decirPrompt(); return; }
        if (t.id === 'buscar-p') { estado.pq = t.value; guardar(); aplicarProyectos(); return; }
        if (t.id === 'buscar-t') { estado.tq = t.value; guardar(); aplicarTareas(); return; }
        if (t.classList.contains('buscar-c')) { estado.cq = { ...estado.cq, [t.dataset.bloque ?? '']: t.value }; guardar(); aplicarCorreo(); return; }
        if (t.id !== 'buscar') return;
        estado.q = t.value; estado.todas = false; guardar(); aplicar();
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
            for (const x of todos('[data-per-tipo]')) x.classList.toggle('activa', x === tipo);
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
            for (const x of todos('[data-per-destino]')) x.classList.toggle('activa', x === destino);
            pedirSkills();
            return;
        }
        // de quién cuelga cada hilo que abre: uno solo (o nadie)
        const padre = t.closest<HTMLElement>('[data-per-padre]');
        if (padre) { e.preventDefault(); for (const x of todos('[data-per-padre]')) x.classList.toggle('activa', x === padre); return; }
        const tras = t.closest<HTMLElement>('[data-per-tras]');
        if (tras) { e.preventDefault(); tras.classList.toggle('activa'); return; }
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
    // arrastrar una tarjeta (`data-arrastra`, la de «foco») a una casilla (`data-suelta`): la acción de la casilla, con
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
        const ot = t.closest<HTMLElement>('[data-orden-t]');
        if (ot) { estado.to = ot.dataset.ordenT ?? ''; guardar(); aplicar(); return; }
        // el orden de «tareas» (componentes/orden.ts): la opción que rige, otra vez, vuelve a la urgencia
        const oc = t.closest<HTMLElement>('.orden [data-accion="orden-grupo"][data-id^="tareas:"]');
        if (oc) { const k = (oc.dataset.id ?? '').slice(7); estado.ordenC = estado.ordenC === k ? '' : k; guardar(); aplicarTareas(); return; }
        if (t.closest('#tareas-t-mas')) { estado.tm = 'todas'; guardar(); aplicarTareas(); return; }
        // los filtros de «tareas» (componentes/filtros.ts): uno plegado abre su menú; una opción rige, y otro clic en la
        // que rige la suelta (el modo vuelve a «esta semana»; el área y el responsable, a ninguno)
        const fa = t.closest<HTMLElement>('.filtros [data-accion="filtro-abrir"]');
        if (fa) { void abrirFiltro(fa, entidades.dondeDe(e, fa)); return; }
        const fo = t.closest<HTMLElement>('.filtros [data-accion="filtro"]');
        if (fo) { elegirFiltro(fo.dataset.id ?? ''); return; }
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
        const fp = t.closest<HTMLElement>('.proy[data-accion="proy-sel"]');
        // el ⋯ de una fila, o el estado de una iniciativa que se cambia aquí: la elige y abre su menú (las acciones, o el
        // vocabulario de estados: lo manda el manejador general)
        if (fp && t.closest('.menu-fila, .item-menu, .ini-estado[data-accion]')) elegirProy(fp);
        // elegir uno (en la tabla extendida, que no muestra el detalle, vuelve a la lista: proyectos.ts)
        else if (fp) { e.preventDefault(); if (!t.closest('.celda')) celdaP = null; elegirProy(fp); marcarCelda(); return; }
        // un enlace del README: lo abre el Dashboard (un archivo del repositorio o una pestaña)
        const ln = t.closest<HTMLAnchorElement>(':is(.proy-readme, .det-md, .det-campos, .det-doc) a[href]');
        if (ln) {
            e.preventDefault();
            const base = ln.closest<HTMLElement>('[data-base]')?.dataset.base || '';
            enviar({ tipo: 'accion', accion: 'proy-enlace', valor: ln.getAttribute('href') ?? '', datos: base });
            return;
        }
        const m = t.closest<HTMLElement>('[data-modo-tareas]');
        if (m) { estado.modo = m.dataset.modoTareas ?? ''; estado.q = ''; estado.todas = false; guardar(); const b = $<HTMLInputElement>('buscar'); if (b) b.value = ''; aplicar(); return; }
        if (t.closest('#tareas-mas')) { estado.todas = true; guardar(); aplicar(); return; }
        const a = t.closest<HTMLElement>('[data-accion]');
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
        const fila = (e.target as HTMLElement).closest('.proy, .tarea, .fila, .est-u');
        const menu = fila?.querySelector<HTMLElement>('.menu-fila[data-accion], .item-menu[data-accion]');
        if (!menu?.dataset.accion) return;
        e.preventDefault();
        if (fila?.classList.contains('proy')) elegirProy(fila as HTMLElement);
        enviar({ tipo: 'accion', accion: menu.dataset.accion, valor: menu.dataset.valor, donde: entidades.dondeDe(e) });
    });

    // las teclas: solo mientras el dashboard se ve, y no si se escribe en un campo de afuera (la barra, una terminal)
    // ni hay un diálogo abierto (un campo, un menú: web/interfaz.ts), que se queda con las suyas
    window.addEventListener('keydown', e => {
        if (!visible() || document.querySelector('dialog[open]')) return;
        const activo = document.activeElement;
        if (activo && activo !== document.body && !raiz.contains(activo) && escribiendoEn(activo)) return;
        tecla(e, activo);
    });
    function tecla(e: KeyboardEvent, activo: Element | null): void {
        // escribiéndole al agente sobre una reunión: las letras son del campo; ⌘⏎ envía, ⎋ sale del campo
        if (activo?.id === 'ev-texto') {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); $('ev-enviar')?.click(); return; }
            if (e.key === 'Escape') { e.preventDefault(); (activo as HTMLElement).blur(); }
            return;
        }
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
        const b = $<HTMLInputElement>('buscar');
        if (b && activo === b) {           // escribiendo: las letras son de la búsqueda
            if (e.key === 'Escape') { e.preventDefault(); if (b.value) { b.value = ''; estado.q = ''; guardar(); aplicar(); } else b.blur(); }
            else if (e.key === 'Enter') { e.preventDefault(); const f = visibles()[0]; if (f) enviar({ tipo: 'accion', accion: f.dataset.accion, valor: f.dataset.valor, nuevo: e.metaKey || e.ctrlKey }); }
            return;
        }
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
        if (bt && activo === bt) {
            if (e.key === 'Escape') { e.preventDefault(); if (bt.value) { bt.value = ''; estado.tq = ''; guardar(); aplicarTareas(); } else bt.blur(); return; }
            if (e.key !== 'Enter') return;
        }
        if (bt && e.key === '/') { e.preventDefault(); bt.focus(); return; }
        if ($('revisar') && e.key === 'Enter') {
            const f = raiz.querySelector<HTMLElement>('#revisar .tarea:not([hidden])');
            if (f) { e.preventDefault(); enviar({ tipo: 'accion', accion: f.dataset.accion, valor: f.dataset.valor }); return; }
        }
        if (e.metaKey || e.ctrlKey || e.altKey) return;    // los atajos con modificador son del navegador
        // lo que queda (una letra, ⎋) es un atajo del dashboard: no si se está escribiendo en otro campo suyo
        if (escribiendoEn(activo)) return;
        if (e.key === '/') { e.preventDefault(); b?.focus(); return; }
        // un correo abierto al lado de la lista: ⎋ lo cierra y deja la lista
        if (e.key === 'Escape' && raiz.querySelector('.dividido')) { enviar({ tipo: 'accion', accion: 'item-volver' }); return; }
        if (e.key === 'Escape') { enviar({ tipo: 'accion', accion: 'volver' }); return; }
        if (e.key.length === 1) { e.preventDefault(); enviar({ tipo: 'tecla', k: e.key }); }
    }

    const vista: VistaDia = {
        get visible() { return visible(); },
        responderLienzo(id, respuesta) {
            const quien = esperanLienzo.get(id);
            if (!quien) return;
            esperanLienzo.delete(id);
            quien.fuente.postMessage({ lienzo: 'respuesta', id: quien.suyo, ...respuesta }, '*');
        },
        pintar(html, barra = '') {
            if (barra !== barraPintada) { barraDia.innerHTML = barra; barraPintada = barra; }
            const activo = document.activeElement as HTMLInputElement | null;
            // el foco se recupera solo si estaba en el dashboard: si no, es de la barra o de un hilo
            const adentro = !!activo && raiz.contains(activo);
            const id = adentro ? activo!.id : '';
            const enCorreo = adentro && activo!.classList.contains('buscar-c') ? activo!.dataset.bloque ?? '' : undefined;
            const pos = id === 'buscar' || id === 'buscar-p' || id === 'buscar-t' || enCorreo !== undefined ? activo!.selectionStart ?? 0 : 0;
            // lo que se está escribiendo sobre una reunión sobrevive al repintado de cada minuto
            const ta = $<HTMLTextAreaElement>('ev-texto');
            const previo = ta ? { ev: ta.dataset.evento, v: ta.value, foco: (activo as Element | null) === ta, s: ta.selectionStart } : null;
            // lo que se escribe en una barra de mensaje (web/mensaje.ts) sale igual al repintar; el foco y el cursor, también
            const enMensaje = mensajes.foco(dia);
            dia.innerHTML = html;
            mensajes.alPintar(dia, enMensaje);
            // pestañas que no caben: al «⋯», y la abierta a la vista (web/pestanas.ts)
            acomodarTodas(dia);
            const nt = $<HTMLTextAreaElement>('ev-texto');
            if (previo && nt && nt.dataset.evento === previo.ev) { nt.value = previo.v; if (previo.foco) { nt.focus(); nt.setSelectionRange(previo.s, previo.s); } }
            const nb = $<HTMLInputElement>('buscar');
            if (nb) { nb.value = estado.q; if (id === 'buscar') { nb.focus(); nb.setSelectionRange(pos, pos); } }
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
            aplicar(); aplicarProyectos(); aplicarCorreo(); aplicarDetalle(); marcarDetalle(); marcarCelda();
            // los encabezados de las tablas: el ícono de la columna donde su nombre no cabe
            acomodarEncabezados(raiz);
        },
        parcial(id, html) {
            const el = $(id);
            if (!el) return;
            // el mismo proyecto que se repinta (llegaron sus pendientes, su README): queda abierto lo que estaba abierto,
            // y donde se estaba leyendo; otro proyecto parte de arriba
            const mismo = el.querySelector<HTMLElement>('[data-mismo]')?.dataset.mismo;
            const abiertos = [...el.querySelectorAll<HTMLElement>('details[open][data-k], .entero[data-k]')].map(x => x.dataset.k ?? '');
            const arriba = el.scrollTop;
            // lo que se escribe en una barra de mensaje (la del detalle de un proyecto) sigue, con su foco y su cursor
            const enMensaje = mensajes.foco(el);
            el.innerHTML = html; filtrarSkills();
            mensajes.alPintar(el, enMensaje);
            if (mismo && el.querySelector<HTMLElement>('[data-mismo]')?.dataset.mismo === mismo) {
                for (const k of abiertos) {
                    const x = el.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`);
                    if (x instanceof HTMLDetailsElement) x.open = true; else if (x) { x.classList.add('entero'); x.style.maxHeight = ''; }
                }
                el.scrollTop = arriba;
            } else el.scrollTop = 0;
            if (id === 'proy-det') { aplicarDetalle(); marcarDetalle(); }
        },
        filtrarTareas(modo) {
            estado.tm = modo;
            estado.tq = '';
            guardar();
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
