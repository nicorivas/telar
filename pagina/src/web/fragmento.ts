// Editar un fragmento de un .md donde se lee, en el visor de documentos (web/carpeta.ts): un párrafo, un título, el texto de un
// ítem, un bloque de código o una celda de una tabla. Al pasar el mouse por uno aparece un lápiz a su lado (con el dedo, un
// toque en el texto muestra «editar» debajo); abre ahí mismo un editor chico (el de siempre, CodeMirror: web/editar.ts) con el
// markdown de ese fragmento, y el resto del documento sigue dibujado. ⌘S o «guardar» lo guarda; ⎋ lo deja, y pregunta si hay
// cambios. El doble clic sigue eligiendo una palabra, para comentarla.
//
// Guardar (`PUT /api/archivos/md/fragmento`) manda el texto que se abrió, su versión y el tramo del fragmento, y telar cambia
// solo ese tramo, byte a byte (telar.fragmento). Si el archivo cambió desde entonces y el fragmento no, queda puesto sobre lo
// nuevo, y se dice. Si el fragmento también cambió, no se guarda: aquí mismo se ven los dos, lo que dice ahora en el disco y lo
// de la persona (que se puede seguir editando), y elige. Al guardar, el visor vuelve a leer el archivo sin moverse de donde
// estaba, y los comentarios se anclan en el texto nuevo.
//
// Lo que escribe un programa (un índice, `## Referido por`, lo que se sincroniza: `generados`, de telar.generados) tiene el
// lápiz apagado, que dice por qué. Uno a la vez. Las posiciones son índices de un string de JavaScript (UTF-16).
//
// Sus estilos, en media/css/documento.css (`.frag-…`).

import type { Editor } from '../editor/editor';
import { pieBotones } from '../componentes/boton';
import { esc } from '../estilo';
import { cargarEditor, type FabricaEditor, type Guardado } from './editar';
import * as fuente from './fuente';
import { C, I } from './iconos';
import { TACTIL } from './mensaje-campo';
import * as ui from './ui';

/** Las líneas [desde, hasta) que escribe un programa, y por qué no se editan. */
export interface Generado { desde: number; hasta: number; porque: string }

/** Un fragmento de lo dibujado: su elemento y su tramo en la fuente; `razon`, por qué no se edita. */
interface Fragmento {
    el: HTMLElement; clase: 'bloque' | 'celda'; que: string;
    inicio: number; fin: number;
    razon: string;
}

/** Lo que contesta la API cuando el fragmento también cambió afuera. */
interface Cambiado { afuera: string; actual: string; version: string; inicio: number | null; fin: number | null }

export interface Documento {
    /** lo que se desplaza, y dentro, el documento dibujado (`dibujar` con `fragmentos`) */
    cuerpo: HTMLElement; contenido: HTMLElement;
    /** su ruta como la quiere la API, el texto que se abrió y su versión */
    ruta: string; texto: string; version: string;
    /** los tramos que no se editan; null si telar no los dice (uno de antes, en otra máquina) */
    generados: Generado[] | null;
    maquina?: string;
    /** se guardó (o se eligió lo de afuera): volver a leer el archivo, sin moverse */
    releer: () => void;
}

const NOMBRE: Record<string, string> = { P: 'este párrafo', LI: 'este ítem', PRE: 'este bloque de código', TD: 'esta celda', TH: 'esta celda' };
const nombreDe = (el: HTMLElement): string => NOMBRE[el.tagName] ?? 'este título';
/** Lo de un ítem que no es su texto: su lista de adentro, un bloque de código. */
const BLOQUE = /^(UL|OL|PRE|P|BLOCKQUOTE|TABLE|H[1-6]|HR)$/;

/** Los nodos que son el fragmento: el elemento entero o, de un ítem, solo su texto. */
function nodosDe(el: HTMLElement): ChildNode[] {
    const todos = [...el.childNodes];
    const corte = el.tagName === 'LI' ? todos.findIndex(n => BLOQUE.test(n.nodeName)) : -1;
    return corte < 0 ? todos : todos.slice(0, corte);
}

export class Fragmentos {
    private lapiz?: HTMLElement;
    /** el que tiene el lápiz al lado */
    private mirado?: Fragmento;
    private f?: Fragmento;
    private ed?: Editor;
    private caja?: HTMLElement;
    /** deja lo dibujado como estaba */
    private devolver?: () => void;
    /** contra qué se guarda: lo que se abrió o, si la persona eligió poner lo suyo, lo que hay ahora */
    private contra: { base: string; version: string; inicio: number; fin: number };
    /** lo que decía el fragmento al abrirlo */
    private antes = '';
    private guardando = false;
    private problema = '';
    private choque?: Cambiado;
    private suelto = false;
    private readonly alPasar = (e: MouseEvent) => { if (!e.buttons) this.mirar(e.target as Element); };
    private readonly alSalir = () => this.esconder();
    private readonly alTocar = (e: MouseEvent) => this.tocar(e);
    private readonly antesDeIrse = (e: BeforeUnloadEvent) => { if (this.sucia) { e.preventDefault(); e.returnValue = ''; } };

    constructor(private readonly d: Documento) {
        this.contra = { base: d.texto, version: d.version, inicio: 0, fin: 0 };
        d.cuerpo.addEventListener('mouseover', this.alPasar);
        d.cuerpo.addEventListener('mouseleave', this.alSalir);
        d.cuerpo.addEventListener('click', this.alTocar);
    }

    private get tactil(): boolean { return !!globalThis.matchMedia?.(TACTIL).matches; }

    /** Si hay un fragmento abierto. */
    get abierto(): boolean { return !!this.f; }

    /** Si hay cambios sin guardar. */
    get sucia(): boolean { return !!this.ed && this.escrito() !== this.antes; }

    /** Deja de atender el documento y lo deja como estaba, sin preguntar. */
    soltar(): void {
        this.suelto = true;
        this.cerrar();
        this.esconder();
        this.d.cuerpo.removeEventListener('mouseover', this.alPasar);
        this.d.cuerpo.removeEventListener('mouseleave', this.alSalir);
        this.d.cuerpo.removeEventListener('click', this.alTocar);
    }

    // ── cuál es ─────────────────────────────────────────────────────────────────────────────────────────────────

    /** El fragmento donde está `x`, si es de uno. */
    private de(x: Element | null): Fragmento | undefined {
        const { contenido, texto } = this.d;
        if (!x || !contenido.contains(x)) return undefined;
        const celda = x.closest<HTMLTableCellElement>('td, th');
        if (celda && contenido.contains(celda)) {
            const l = fuente.lineas(celda.closest<HTMLElement>('tr[data-src]')?.dataset.src);
            if (!l) return undefined;
            const [a, b] = fuente.tramoDeBloque(texto, l[0], l[0] + 1);
            // una fila más corta que el encabezado: la celda se dibuja, pero en la fuente no está
            const t = fuente.celdas(texto.slice(a, b))[celda.cellIndex];
            return { el: celda, clase: 'celda', que: nombreDe(celda), inicio: a + (t?.[0] ?? 0), fin: a + (t?.[1] ?? 0),
                razon: this.razon(l[0], l[0] + 1) || (t ? '' : 'a esta fila le falta la celda en la fuente: edita el archivo entero (e)') };
        }
        const pre = x.closest('pre')?.querySelector<HTMLElement>('code[data-frag]');
        const con = pre ?? x.closest<HTMLElement>('[data-frag]');
        const l = fuente.lineas(con?.dataset.frag);
        if (!con || !l || !contenido.contains(con)) return undefined;
        const el = con.closest('pre') ?? con;
        const [inicio, fin] = fuente.tramoDeBloque(texto, l[0], l[1]);
        return { el, clase: 'bloque', que: nombreDe(el), inicio, fin, razon: this.razon(l[0], l[1]) };
    }

    private razon(desde: number, hasta: number): string {
        const { generados, maquina, texto } = this.d;
        if (!generados) return `${maquina ? `${maquina} tiene` : 'la API es de'} un telar de antes, que no sabe guardar un fragmento: edita el archivo entero (e)`;
        // markdown-it cuenta un \r suelto como un salto, y las líneas no calzarían
        if (/\r(?!\n)/.test(texto)) return 'el archivo tiene saltos de línea que no se pueden contar: edita el archivo entero (e)';
        return generados.find(g => g.desde < hasta && desde < g.hasta)?.porque ?? '';
    }

    // ── el lápiz ────────────────────────────────────────────────────────────────────────────────────────────────

    private mirar(x: Element): void {
        if (this.f || this.suelto || this.tactil || this.lapiz?.contains(x)) return;
        const f = this.de(x);
        if (f && f.el !== this.mirado?.el) this.poner(f);
    }

    /** Un toque en el texto muestra el lápiz de ese fragmento (con el dedo no hay pasar por encima); un clic en el lápiz abre. */
    private tocar(e: MouseEvent): void {
        const x = e.target as Element;
        if (this.lapiz?.contains(x)) {
            e.preventDefault(); e.stopPropagation();
            const f = this.mirado;
            if (f?.razon) ui.estado(`${f.que} no se edita aquí: ${f.razon}`, 8000);
            else if (f) void this.abrir(f);
            return;
        }
        if (!this.tactil || this.f || x.closest('a, button, input, mark.coment, sup.coment-n')) return;
        if (!(getSelection()?.isCollapsed ?? true)) return;
        const f = this.de(x);
        if (!f || f.el === this.mirado?.el) this.esconder(); else this.poner(f);
    }

    private poner(f: Fragmento): void {
        this.esconder();
        const { cuerpo } = this.d;
        const ayuda = f.razon ? `${f.que} no se edita aquí: ${f.razon}` : `editar ${f.que}, aquí mismo`;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `frag-lapiz${f.razon ? ' apagada' : ''}${this.tactil ? ' con-dedo' : ''}`;
        b.title = ayuda;
        b.setAttribute('aria-label', ayuda);
        b.innerHTML = `<span class="i">${I.editar}</span>${this.tactil ? `<span>${f.razon ? 'no se edita' : 'editar'}</span>` : ''}`;
        // que apretarlo no se lleve el foco ni la selección
        b.addEventListener('mousedown', e => e.preventDefault());
        cuerpo.appendChild(b);
        this.lapiz = b;
        this.mirado = f;
        f.el.classList.add('frag-mirado');
        const r = document.createRange(), nodos = nodosDe(f.el);
        if (nodos.length) { r.setStartBefore(nodos[0]); r.setEndAfter(nodos.at(-1)!); } else r.selectNodeContents(f.el);
        const caja = cuerpo.getBoundingClientRect(), entero = f.el.getBoundingClientRect(), renglones = r.getClientRects();
        const primero = renglones[0] ?? entero, todo = r.getBoundingClientRect();
        const enX = (x: number) => Math.max(0, Math.min(x - caja.left, cuerpo.clientWidth - b.offsetWidth)) + cuerpo.scrollLeft;
        const enY = (y: number) => y - caja.top + cuerpo.scrollTop;
        if (this.tactil) {
            // con el dedo: debajo, a la derecha, donde cae el pulgar y sin tapar lo que se lee
            b.style.left = `${enX(caja.right)}px`;
            b.style.top = `${enY(Math.max(todo.bottom, f.clase === 'celda' ? entero.bottom : 0)) + 4}px`;
        } else {
            // un bloque, a su izquierda, fuera del texto; una celda, en su esquina
            b.style.left = `${enX(f.clase === 'celda' ? entero.right - b.offsetWidth : entero.left - b.offsetWidth - (f.el.tagName === 'LI' ? 0 : 2))}px`;
            b.style.top = `${enY(f.clase === 'celda' ? entero.top : primero.top + (primero.height - b.offsetHeight) / 2)}px`;
        }
    }

    /** Saca el lápiz. */
    esconder(): void {
        this.lapiz?.remove();
        this.mirado?.el.classList.remove('frag-mirado');
        this.lapiz = this.mirado = undefined;
    }

    // ── el editor chico ─────────────────────────────────────────────────────────────────────────────────────────

    private async abrir(f: Fragmento): Promise<void> {
        let fabrica: FabricaEditor;
        try { fabrica = await cargarEditor(); } catch (e) { void ui.falla(`No se puede editar: ${(e as Error).message}`); return; }
        if (this.suelto || this.f || !f.el.isConnected) return;
        this.esconder();
        this.f = f;
        this.contra = { base: this.d.texto, version: this.d.version, inicio: f.inicio, fin: f.fin };
        this.antes = this.limpio(this.d.texto.slice(f.inicio, f.fin));
        this.problema = '';
        this.choque = undefined;
        const caja: HTMLElement = document.createElement(f.clase === 'celda' || f.el.tagName === 'LI' ? 'span' : 'div');
        caja.className = `frag-caja de-${f.clase}`;
        caja.setAttribute('data-teclas-propias', '');
        caja.innerHTML = '<div class="frag-choque" hidden></div><div class="frag-editor"></div><div class="frag-pie"></div>';
        // las teclas de adentro (el editor, sus botones) no son atajos del visor
        caja.addEventListener('keydown', e => {
            e.stopPropagation();
            if (e.key === 'Escape') { e.preventDefault(); void this.salir(); }
            else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void this.guardar(); }
        });
        caja.addEventListener('click', e => {
            const accion = (e.target as Element).closest<HTMLElement>('[data-accion]')?.dataset.accion;
            if (!accion) return;
            e.preventDefault(); e.stopPropagation();
            if (accion === 'frag-guardar') void this.guardar();
            else if (accion === 'frag-cancelar') void this.salir();
            else if (accion === 'frag-lo-mio') this.ponerLoMio();
            else if (accion === 'frag-lo-de-afuera') { this.antes = this.escrito(); this.d.releer(); }
        });
        this.caja = caja;
        this.meter(f, caja);
        this.ed = fabrica.crear(caja.querySelector<HTMLElement>('.frag-editor')!, { texto: this.antes, chico: true, linea: f.clase === 'celda',
            etiqueta: `el markdown de ${f.que}`, guardar: () => { void this.guardar(); }, salir: () => { void this.salir(); },
            cambio: () => { this.problema = ''; this.pintar(); } });
        window.addEventListener('beforeunload', this.antesDeIrse);
        this.pintar();
        this.ed.enfocar();
        caja.scrollIntoView({ block: 'nearest' });
    }

    /** Pone la caja en el lugar del fragmento, con lo dibujado escondido, y anota cómo devolverlo. */
    private meter(f: Fragmento, caja: HTMLElement): void {
        if (f.clase === 'bloque' && f.el.tagName !== 'LI') {
            f.el.hidden = true;
            f.el.after(caja);
            this.devolver = () => { f.el.hidden = false; caja.remove(); };
            return;
        }
        // una celda o un ítem siguen en su tabla o su lista: se esconde solo lo de adentro
        const envoltorio = document.createElement('span'), nodos = nodosDe(f.el);
        envoltorio.hidden = true;
        f.el.prepend(caja);
        caja.after(envoltorio);
        envoltorio.append(...nodos);
        this.devolver = () => { envoltorio.replaceWith(...envoltorio.childNodes); caja.remove(); };
    }

    private limpio(t: string): string { return t.replace(/\r\n/g, '\n'); }

    /** Lo escrito, como va al archivo: en una celda, con sus | escritos `\|` (si no, partirían la fila). */
    private escrito(): string {
        const t = this.limpio(this.ed?.texto() ?? '');
        return this.f?.clase === 'celda' ? t.trim().replace(/(^|[^\\])\|/g, '$1\\|').replace(/(^|[^\\])\|/g, '$1\\|') : t;
    }

    /** Guarda lo escrito. True si quedó guardado (o no había nada que guardar). */
    async guardar(): Promise<boolean> {
        const f = this.f;
        if (!f || !this.ed || this.guardando || this.choque) return false;
        const texto = this.escrito();
        if (texto === this.antes && this.contra.base === this.d.texto) { this.cerrar(); this.d.cuerpo.focus({ preventScroll: true }); return true; }
        if (f.clase === 'bloque' && !texto.trim() && await ui.aviso(`¿Borrar ${f.que}?`, 'Borrar', { destruye: true }) !== 'Borrar') { this.ed?.enfocar(); return false; }
        this.guardando = true;
        this.problema = '';
        this.pintar();
        try {
            const r = await fetch('/api/archivos/md/fragmento', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ruta: this.d.ruta, ...this.contra, clase: f.clase, texto }) });
            const j = await r.json().catch(() => ({})) as Guardado & Partial<Cambiado>;
            if (this.f !== f) return r.ok;
            if (r.ok && j.version) {
                // ya no hay nada que perder: se vuelve a leer con el editor puesto, y lo nuevo lo reemplaza sin parpadear
                this.antes = this.escrito();
                ui.estado([j.movido ? 'guardado sobre lo nuevo: el archivo había cambiado en otra parte desde que lo abriste' : j.aviso ? '' : 'guardado, en su commit',
                    j.aviso].filter(Boolean).join(' · '), j.movido || j.aviso ? 9000 : 3000);
                this.d.releer();
                return true;
            }
            if (r.status === 409 && typeof j.actual === 'string') this.choque = { afuera: j.afuera ?? '', actual: j.actual, version: j.version ?? '', inicio: j.inicio ?? null, fin: j.fin ?? null };
            else this.problema = typeof j.detail === 'string' ? j.detail : `la API respondió ${r.status}`;
            return false;
        } catch (e) {
            this.problema = `la API no respondió: ${(e as Error).message}. Lo escrito sigue aquí.`;
            return false;
        } finally {
            this.guardando = false;
            this.pintar();
        }
    }

    /** De los dos, lo de la persona: se guarda en el lugar que ocupa ahora lo de afuera (y si cambió otra vez, se vuelve a decir). */
    private ponerLoMio(): void {
        const c = this.choque;
        if (!c || c.inicio === null || c.fin === null) return;
        this.contra = { base: c.actual, version: c.version, inicio: c.inicio, fin: c.fin };
        this.choque = undefined;
        void this.guardar();
    }

    /** Deja de editar el fragmento. Con cambios sin guardar, pregunta. True si salió. */
    async salir(): Promise<boolean> {
        const f = this.f;
        if (!f) return true;
        if (this.sucia) {
            const botones = this.choque ? ['Descartar'] : ['Descartar', 'Guardar'];
            const r = await ui.aviso(`Cambiaste ${f.que} y no lo guardaste.`, ...botones,
                { destruye: true, detalle: this.choque ? 'También cambió en el disco: para guardar lo tuyo, elige entre los dos.' : undefined });
            if (r === 'Guardar') { const ok = await this.guardar(); if (!ok) this.ed?.enfocar(); return ok; }
            if (r !== 'Descartar') { this.ed?.enfocar(); return false; }
        }
        // si afuera cambió, lo dibujado ya no es lo que hay
        const viejo = !!this.choque || this.contra.base !== this.d.texto;
        this.cerrar();
        this.d.cuerpo.focus({ preventScroll: true });
        if (viejo) this.d.releer();
        return true;
    }

    private cerrar(): void {
        window.removeEventListener('beforeunload', this.antesDeIrse);
        this.ed?.destruir();
        this.devolver?.();
        this.ed = this.caja = this.devolver = this.f = this.choque = undefined;
    }

    private pintar(): void {
        const { caja, choque, f } = this;
        if (!caja || !f) return;
        caja.dataset.estado = this.guardando ? 'guardando' : choque ? 'choque' : this.problema ? 'falla' : this.sucia ? 'sucia' : 'limpia';
        const dos = caja.querySelector<HTMLElement>('.frag-choque')!;
        dos.hidden = !choque;
        // lo que dice ahora el disco no se vuelve a dibujar con cada letra: se puede estar copiando
        if (choque && dos.dataset.de !== choque.version) {
            dos.dataset.de = choque.version;
            dos.innerHTML = `<p class="atencion">E${esc(f.que.slice(1))} también cambió en el disco desde que lo abriste. ${choque.inicio === null
                ? 'No sé con certeza en qué lugar quedó: copia lo tuyo antes de volver a leer.' : 'Elige cuál queda.'}</p>`
                + `<p class="tenue">en el disco, ahora</p><pre class="frag-afuera">${choque.afuera.trim() ? esc(this.limpio(choque.afuera)) : '<span class="tenue">(ya no está: lo borraron)</span>'}</pre>`
                + '<p class="tenue">lo tuyo</p>';
        }
        const quieto = this.guardando;
        const pie = caja.querySelector<HTMLElement>('.frag-pie')!;
        const estado = this.guardando ? '<span class="tenue">guardando…</span>' : this.problema ? `<span class="peligro">${esc(this.problema)}</span>` : '';
        const html = (estado ? `<div class="frag-estado" role="status">${estado}</div>` : '') + pieBotones(choque
            ? [{ texto: 'dejar lo de afuera', accion: 'frag-lo-de-afuera', tono: 'callado' },
                ...(choque.inicio === null ? [] : [{ texto: 'poner lo mío', accion: 'frag-lo-mio', color: C.cambiar, ayuda: 'reemplaza lo que dice ahora el disco en este lugar; el resto del archivo no se toca' }])]
            : [{ texto: 'guardar', accion: 'frag-guardar', tecla: '⌘S', color: C.cambiar, estado: quieto ? 'deshabilitado' : undefined,
                ayuda: 'guarda solo esto, en su lugar, y queda en un commit' },
            { texto: 'cancelar', accion: 'frag-cancelar', tecla: '⎋', tono: 'callado', estado: quieto ? 'deshabilitado' : undefined }]);
        if (pie.dataset.html !== html) { pie.dataset.html = html; pie.innerHTML = html; }
    }
}
