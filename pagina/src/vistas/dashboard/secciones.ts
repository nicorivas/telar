// La página de una sección, un agente o una app (`telar vista`): la abre su fila en la barra, y se
// dibuja como cualquier página de bloques (pagina.ts). Un ítem con conversación la abre entera, aquí mismo.

import * as ui from '../../web/ui';
import * as cli from '../../cli';
import type { Abierto } from '../../web/barra-unica';
import { esc } from '../../estilo';
import { modelo } from '../../modelo';
import { caja } from '../../web/markdown';
import type { Accion, EnBarra, Pantalla, Tablero } from './pantalla';
import type { AccionDePantalla } from '../../componentes/pantalla';
import { I } from '../../web/iconos';

/** Una hora ISO en la hora local, HH:MM. */
function horaLocal(iso: string): string {
    const t = Date.parse(iso);
    return Number.isNaN(t) ? '' : new Date(t).toTimeString().slice(0, 5);
}

export class PantallaSecciones implements Pantalla {
    readonly pantallas = ['seccion', 'conversacion'] as const;
    /** no dependen del reloj: el refresco del día no las pisa */
    readonly conReloj = [] as const;
    /** la sección abierta y su página; la conversación que se está leyendo */
    private clave = '';
    private pagina?: cli.JsonPagina;
    private charla?: cli.JsonConversacion;

    readonly acciones: Record<string, Accion> = {
        'seccion': v => v && this.abrir(v),
        'recargar-seccion': () => { this.pagina = undefined; if (this.clave) return this.abrir(this.clave); },
        'volver-seccion': () => {
            if (!this.clave || !this.pagina) return this.t.accion('tactica');
            this.t.ir('seccion');
            this.pintarSeccion();
        },
        'conversacion': v => v && this.abrirConversacion(v),
        'retomar-charla': () => {
            if (!this.charla?.hilo) return;
            const vivo = modelo.porNombre(this.charla.hilo)?.vivo;
            return ui.orden(vivo ? 'telar.ir' : 'telar.retomar', { hilo: this.charla.hilo });
        },
    };

    constructor(private readonly t: Tablero) {}

    /** La app que se ve («app:<clave>»), o "": la barra marca su fila. */
    get app(): string {
        return this.t.pantalla === 'seccion' && this.clave.startsWith('app:') ? this.clave.slice(4) : '';
    }

    /** La página de un agente: se le escribe a él. */
    abierto(): Abierto | undefined {
        const s = modelo.secciones.find(x => x.clave === this.clave);
        return s?.grupo === 'agentes' ? { llave: `agente:${s.clave}`, direccion: `agente:${s.clave}`, sobre: `agente:${s.clave}`, titulo: s.nombre, clase: 'cosa' } : undefined;
    }

    /** Una conversación es de su sección: se marca la de ella. */
    pestanaMarcada(): string { return `seccion:${this.clave}`; }

    /** La página, con lo que ya se leyó (un panel recién montado pierde lo que se le mandó antes de estar listo). */
    pintar(): void { if (this.t.pantalla === 'seccion') this.pintarSeccion(); }

    /** La página de una sección: la pide a `telar vista`, que corre su `home`. Abre el
     *  panel si hace falta; el refresco del día no la pisa (ver `render`). */
    async abrir(clave: string): Promise<void> {
        this.t.abrir();
        const antes = this.app;
        this.t.ir('seccion');
        if (this.clave !== clave) { this.clave = clave; this.pagina = undefined; }
        if (antes !== this.app) this.t.alCambiarFoco?.(true);
        // «app:<clave>» es una app; lo demás, una sección o un agente
        const app = clave.startsWith('app:') ? clave.slice(4) : '';
        const nombre = (app ? modelo.apps.find(a => a.clave === app)?.nombre : modelo.secciones.find(s => s.clave === clave)?.nombre) ?? clave;
        if (!this.pagina) this.t.pintar(['<div class="fila dim">leyendo…</div>'], { nombre, color: app ? 'cian' : 'violeta', sinReleer: true });
        const sigue = () => this.t.pantalla === 'seccion' && this.clave === clave;
        await cli.insistir(() => app ? cli.app(app) : cli.seccion(clave), sigue, r => this.recibir(r, sigue, nombre, app ? 'cian' : 'violeta'));
    }

    /** Lo que llegó de una sección o una app. Si telar no respondió, queda lo que se veía (o «leyendo…»): lo dice la franja. */
    private async recibir(r: cli.Respuesta<cli.JsonPagina>, sigue: () => boolean, nombre: string, color: string): Promise<void> {
        await this.t.paginas.precargar(r.datos?.bloques);
        if (!sigue() || r.sinRespuesta) return;
        if (!r.datos) {
            this.t.pintar([`<div class="fila falla">${esc(r.error ?? 'el home no contestó')}</div>`],
                { nombre, color, acciones: [this.recargar()], sinReleer: true });
            return;
        }
        this.pagina = r.datos;
        this.pintarSeccion();
    }

    private pintarSeccion(): void {
        const p = this.pagina;
        if (!p) return;
        // la barra: su nombre (su subtítulo, en el globo); los atajos que van en ella, los enlaces de la página (una app servida:
        // abrirla en el navegador) y ↻, que vuelve a pedir la página
        const barra: EnBarra = {
            nombre: p.titulo, color: this.clave.startsWith('app:') ? 'cian' : 'violeta', ayuda: p.subtitulo || undefined, sinReleer: true,
            acciones: [...this.t.atajosEnBarra(`seccion:${this.clave}`),
                ...(p.acciones ?? []).filter(a => a.tipo === 'abrir' && a.enlace).map(a =>
                    ({ accion: 'abrir-enlace', valor: a.enlace!, icono: I.externo, tono: 'azul', ayuda: `${a.nombre}: ${a.enlace}` })),
                this.recargar()],
        };
        this.t.pintar(this.t.paginas.html(p.bloques, this.clave.startsWith('app:') ? this.clave : ''), barra);
    }

    /** ↻ de una sección o una app: volver a pedir su página (no el día: el ↻ del núcleo relee el día). */
    private recargar(): AccionDePantalla { return { accion: 'recargar-seccion', icono: I.releer, ayuda: 'volver a pedir la página (r)' }; }

    /** Una conversación entera: lo que se dijo, y una línea por herramienta. */
    private async abrirConversacion(id: string): Promise<void> {
        this.t.ir('conversacion');
        this.t.pintar(['<div class="fila dim">leyendo la conversación…</div>'], { nombre: 'conversación', color: 'violeta', sinReleer: true });
        const r = await cli.conversacion(id);
        if (this.t.pantalla !== 'conversacion') return;
        if (!r.datos) {
            this.t.pintar([`<div class="fila falla">${esc(r.error ?? 'no pude leerla')}</div>`],
                { volver: { accion: 'volver-seccion', icono: I.atras, ayuda: 'volver' }, nombre: 'conversación', color: 'violeta', sinReleer: true });
            return;
        }
        this.charla = r.datos;
        const c = r.datos;
        const hilo = c.hilo && modelo.porNombre(c.hilo);
        const h: string[] = [];
        const de = this.clave ? modelo.secciones.find(x => x.clave === this.clave)?.nombre ?? 'volver' : '';
        const barra: EnBarra = {
            volver: this.clave ? { accion: 'volver-seccion', icono: I.atras, ayuda: `volver a ${de}` } : undefined,
            nombre: 'conversación', color: 'violeta', sinReleer: true,
            ayuda: `${c.conversacion.slice(0, 8)}${c.hilo ? ` · ${c.hilo}` : ''} · ${c.mensajes.length} mensajes`,
            acciones: hilo ? [{ accion: 'retomar-charla', icono: I.retomar, tono: 'violeta', ayuda: 'retomar: volver a esta conversación en su hilo' }] : [],
        };
        for (const m of c.mensajes) {
            const hora = m.hora ? horaLocal(m.hora) : '';
            if (m.quien === 'herramienta') {
                h.push(`<div class="herr dim">› ${esc(m.texto)}</div>`);
            } else {
                h.push(`<div class="msg ${m.quien}"><div class="quien">${m.quien === 'usuario' ? 'tú' : 'agente'}`
                    + `<span class="dim"> ${esc(hora)}</span></div>${caja(m.texto, { ajeno: true, saltos: true })}</div>`);
            }
        }
        this.t.pintar(h, barra);
    }
}
