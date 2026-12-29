// Editar un .md en el visor de documentos (web/carpeta.ts): un modo del visor, no una vista aparte. El lápiz de su barra
// (o la tecla e) cambia el documento dibujado por su texto fuente, en un editor de verdad (CodeMirror 6,
// src/editor/editor.ts: editor.js, que se baja la primera vez); el disquete (o ⌘S) lo guarda; el lápiz otra vez (o ⎋)
// vuelve a leer, ya con lo guardado. La barra de la derecha (los comentarios, las conexiones) sigue al lado mientras se
// edita.
//
// Guardar (`PUT /api/archivos/md`) lleva la versión de lo que se abrió (la que dio `GET /hilos/documento`): si el archivo
// cambió en el disco desde entonces (un agente, otro editor), no se guarda, y abajo lo dice; lo escrito sigue en el
// editor, para copiarlo, y «releer» trae el del disco (preguntando antes de tirar lo escrito). Se guarda en su lugar, queda
// en un commit de ese archivo solo y el hilo dueño del documento se entera (telar.ediciones_visor); si no se pudo commitear,
// abajo dice por qué.
//
// Para cambiar una palabra no hace falta esto: un párrafo, un título, un ítem o una celda se edita en su lugar, sobre lo
// dibujado (web/fragmento.ts).
//
// Lo que no se guardó no se pierde sin preguntar: salir (⎋, el lápiz, la ✕, un clic fuera, otro archivo, ‹) con cambios
// pregunta si descartarlos o guardarlos; cerrar la pestaña del navegador, también (`beforeunload`).
//
// Abajo, una línea dice cómo está: sin cambios, cambios sin guardar, guardado a qué hora, o lo que falló. Sus estilos, en
// media/css/documento.css (`.doc-editor`, `.doc-editor-pie`).

import type { Editor, OpcionesEditor } from '../editor/editor';
import { esc } from '../estilo';
import * as ui from './ui';

/** Lo que se abrió para editar: su ruta como la quiere la API (de la raíz, o con «máquina:» delante), su texto, su
 *  versión y cómo se llama. */
export interface Abierto { ruta: string; texto: string; version: string; nombre: string }

/** Lo que contesta la API al guardar (`PUT /api/archivos/md` y `/api/archivos/md/fragmento`): la versión nueva y, del commit, lo
 *  que la persona tiene que saber; o el error. */
export interface Guardado { version?: string; aviso?: string; movido?: boolean; detail?: unknown }

export interface FabricaEditor { crear: (lugar: HTMLElement, o: OpcionesEditor) => Editor }

let cargando: Promise<FabricaEditor> | undefined;

/** El editor (editor.js), bajado una vez: la página no carga con él. */
export function cargarEditor(): Promise<FabricaEditor> {
    if (window.telarEditor) return Promise.resolve(window.telarEditor);
    cargando ??= new Promise<FabricaEditor>((ok, mal) => {
        const s = document.createElement('script');
        s.src = '/estatico/editor.js';
        s.onload = () => (window.telarEditor ? ok(window.telarEditor) : mal(new Error('editor.js no dejó el editor')));
        s.onerror = () => { cargando = undefined; s.remove(); mal(new Error('no pude bajar el editor (estatico/editor.js)')); };
        document.head.appendChild(s);
    });
    return cargando;
}

const hora = (d: Date) => d.toTimeString().slice(0, 5);

export class Edicion {
    private ed?: Editor;
    private base: string;
    private version: string;
    /** si algo se guardó: al salir, el visor vuelve a leer el archivo */
    guardo = false;
    private guardando = false;
    private guardadoA?: Date;
    /** lo que hay que saber del commit de lo guardado (que no lo hubo, y por qué) */
    private delCommit = '';
    /** lo que falló al guardar (`choque`: cambió en el disco) */
    private problema?: { texto: string; choque: boolean };
    private caja?: HTMLElement;
    private pie?: HTMLElement;
    /** lo del cuerpo que se escondió para poner el editor (lo que ya estaba escondido, queda así) */
    private escondidos: HTMLElement[] = [];
    private readonly antesDeIrse = (e: BeforeUnloadEvent) => { if (this.sucia) { e.preventDefault(); e.returnValue = ''; } };

    constructor(private readonly cuerpo: HTMLElement, private readonly a: Abierto,
        private readonly o: { alSalir: (guardo: boolean) => void; releer: () => void }) {
        this.base = a.texto;
        this.version = a.version;
    }

    /** Pone el editor en el lugar del documento. False si no se pudo (el editor no bajó). */
    async abrir(): Promise<boolean> {
        let f: FabricaEditor;
        try { f = await cargarEditor(); } catch (e) { void ui.falla(`No se puede editar: ${(e as Error).message}`); return false; }
        if (!this.cuerpo.isConnected) return false;
        this.cuerpo.classList.add('editando');
        this.escondidos = [...this.cuerpo.children].filter((x): x is HTMLElement => x instanceof HTMLElement && !x.hidden);
        for (const x of this.escondidos) x.hidden = true;
        this.caja = document.createElement('div');
        this.caja.className = 'doc-editor';
        this.pie = document.createElement('div');
        this.pie.className = 'doc-editor-pie';
        this.pie.setAttribute('role', 'status');
        this.cuerpo.append(this.caja, this.pie);
        this.ed = f.crear(this.caja, { texto: this.base, guardar: () => { void this.guardar(); }, salir: () => { void this.salir(); },
            cambio: () => { if (!this.problema?.choque) this.problema = undefined; this.pintarPie(); } });
        window.addEventListener('beforeunload', this.antesDeIrse);
        this.pintarPie();
        this.ed.enfocar();
        return true;
    }

    /** Si hay cambios sin guardar. */
    get sucia(): boolean { return !!this.ed && this.ed.texto() !== this.base; }

    enfocar(): void { this.ed?.enfocar(); }

    /** Guarda lo escrito, si sigue siendo el archivo que se abrió. True si quedó guardado (o no había nada que guardar). */
    async guardar(): Promise<boolean> {
        if (!this.ed || this.guardando) return false;
        const texto = this.ed.texto();
        if (texto === this.base) { this.pintarPie(); return true; }
        this.guardando = true;
        this.pintarPie();
        try {
            const r = await fetch('/api/archivos/md', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ruta: this.a.ruta, texto, version: this.version }) });
            const j = await r.json().catch(() => ({})) as Guardado;
            if (r.ok && j.version) {
                this.version = j.version;
                this.base = texto;
                this.guardo = true;
                this.guardadoA = new Date();
                this.delCommit = j.aviso ?? '';
                this.problema = undefined;
                return true;
            }
            const detalle = typeof j.detail === 'string' ? j.detail : `la API respondió ${r.status}`;
            this.problema = { texto: detalle, choque: r.status === 409 };
            return false;
        } catch (e) {
            this.problema = { texto: `la API no respondió: ${(e as Error).message}. Lo escrito sigue aquí.`, choque: false };
            return false;
        } finally {
            this.guardando = false;
            this.pintarPie();
        }
    }

    /** Vuelve a leer (lo pide la persona: el lápiz, ⎋, la ✕, otro archivo). Con cambios sin guardar, pregunta antes:
     *  descartarlos, guardarlos, o seguir editando. True si salió. */
    async salir(): Promise<boolean> {
        if (!this.ed) return true;
        if (this.sucia) {
            const r = await ui.aviso(`«${this.a.nombre}» tiene cambios sin guardar.`, 'Descartar', 'Guardar',
                { destruye: true, detalle: this.problema?.choque ? 'Guardarlos no se puede: el archivo cambió en el disco desde que lo abriste.' : undefined });
            if (r === 'Guardar') {
                if (!await this.guardar()) { this.enfocar(); return false; }
            } else if (r !== 'Descartar') { this.enfocar(); return false; }
        }
        this.soltar();
        this.o.alSalir(this.guardo);
        return true;
    }

    /** Después de un choque: tirar lo escrito (preguntando, si hay) y leer el del disco. */
    async releer(): Promise<void> {
        if (this.sucia && await ui.aviso(`¿Descartar lo que escribiste en «${this.a.nombre}» y abrir el del disco?`, 'Descartar',
            { destruye: true, detalle: 'Si quieres conservar algo, cópialo antes: no queda en ninguna otra parte.' }) !== 'Descartar') { this.enfocar(); return; }
        this.soltar();
        this.o.releer();
    }

    /** Saca el editor sin preguntar y deja el documento como estaba. */
    soltar(): void {
        window.removeEventListener('beforeunload', this.antesDeIrse);
        this.ed?.destruir();
        this.ed = undefined;
        this.caja?.remove();
        this.pie?.remove();
        this.cuerpo.classList.remove('editando');
        for (const x of this.escondidos) x.hidden = false;
        this.escondidos = [];
    }

    private pintarPie(): void {
        if (!this.pie) return;
        const sucia = this.sucia;
        let estado: string;
        if (this.guardando) estado = '<span class="tenue">guardando…</span>';
        else if (this.problema) {
            estado = `<span class="peligro">${esc(this.problema.texto)}</span>`
                + (this.problema.choque ? ' Lo tuyo sigue aquí: cópialo antes de <a data-accion="doc-releer" title="tirar lo escrito y abrir el archivo como está en el disco">releer el del disco</a>.' : '');
        } else if (sucia) estado = `<span class="atencion">cambios sin guardar</span>${this.guardadoA ? `<span class="tenue"> · lo último, guardado a las ${hora(this.guardadoA)}</span>` : ''}`;
        else if (this.guardadoA) estado = `<span class="exito">guardado a las ${hora(this.guardadoA)}</span>`
            + (this.delCommit ? `<span class="tenue"> · ${esc(this.delCommit)}</span>` : '');
        else estado = '<span class="tenue">sin cambios</span>';
        this.pie.dataset.estado = this.guardando ? 'guardando' : this.problema ? (this.problema.choque ? 'choque' : 'falla') : sucia ? 'sucia' : this.guardadoA ? 'guardado' : 'limpia';
        this.pie.innerHTML = `<span class="doc-editor-estado">${estado}</span>`
            + '<span class="doc-editor-teclas tenue">⌘S guarda · ⎋ vuelve a leer</span>';
    }
}
