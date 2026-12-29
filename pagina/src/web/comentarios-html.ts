// Los comentarios de un .html dibujado, en el visor (web/carpeta.ts): lo mismo que los de un .md (web/comentarios.ts: la
// barra, la caja para comentar, responder, resolver), pero lo que se ve está en un iframe aislado, que la página no puede
// tocar. Lo de adentro lo hace el script que `/api/archivos/ver` le inyecta (src/incrustado/comentar-html.ts), y se hablan
// por `postMessage` (web/html-protocolo.ts):
//
// · lo que la persona selecciona en el .html llega con su cita, su vecindario y dónde se ve: el botón «comentar» aparece
//   junto a eso, encima del iframe, y la tecla c (con el foco en el iframe, la atiende el script) hace lo mismo;
// · las marcas: la página le manda cada hilo con lo que dice hoy y su vecindario, y el script lo busca y lo resalta sin
//   tocar el DOM del .html (sus scripts siguen andando), con su número; un clic en uno abre su hilo aquí, y pasar el mouse
//   lo enciende en la barra. Uno resuelto no se manda, salvo mientras está abierto en la barra (`Capa.enElTexto`);
// · ⎋ con el foco en el iframe es de la página: cierra lo abierto, y la siguiente, el visor.
//
// Solo se atiende lo que viene del iframe de este visor (`event.source`) y con el origen de un iframe aislado ("null"); y
// cada mensaje se revisa (`delHtml`): el .html mismo podría mandar cualquier cosa, y lo peor que logra es que aparezca la
// caja de comentar con una cita que la persona no eligió.

import { Capa, type CajaSeleccion, type Nuevo, type PartesCapa } from './comentarios';
import { delHtml, MARCA, type SinMarca, type AlHtml, type ColoresHtml, type MarcaHtml, type SeleccionHtml } from './html-protocolo';

const recorte = (s: string, n = 200): string => { const l = s.replace(/\s+/g, ' ').trim(); return l.length > n ? `${l.slice(0, n - 1)}…` : l; };

/** Los colores de las marcas, de los tokens de la página (los del tema que se ve): el script los ajusta al fondo del .html. */
function colores(el: Element): ColoresHtml {
    const c = getComputedStyle(el);
    const v = (n: string, si: string) => c.getPropertyValue(n).trim() || si;
    return { abierto: v('--coment-abierto', '#df8e1d'), resuelto: v('--coment-resuelto', '#40a02b'), nuevo: v('--coment-nuevo', '#1e66f5') };
}

export class CapaHtml extends Capa {
    /** lo último seleccionado en el .html (sin nada: no hay selección) */
    private sel?: SeleccionHtml;
    private readonly alMensaje = (e: MessageEvent) => this.mensaje(e);
    /** el tema de la página cambió (☀/☾, otro modo): las marcas, con los colores nuevos */
    private readonly tema = new MutationObserver(() => { if (!this.suelta) this.marcar(); });

    constructor(p: PartesCapa, private readonly marco: HTMLIFrameElement, private readonly teclas: { escape(): void }) {
        super(p);
        window.addEventListener('message', this.alMensaje);
        this.tema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'style'] });
    }

    soltar(): void {
        window.removeEventListener('message', this.alMensaje);
        this.tema.disconnect();
        super.soltar();
    }

    private alIframe(m: SinMarca<AlHtml>): void {
        try { this.marco.contentWindow?.postMessage({ telar: MARCA, ...m }, '*'); } catch { /* el iframe se fue */ }
    }

    private mensaje(e: MessageEvent): void {
        if (this.suelta || e.source !== this.marco.contentWindow || e.origin !== 'null') return;
        const m = delHtml(e.data);
        if (!m) return;
        switch (m.tipo) {
            case 'listo': this.marcar(); break;
            case 'seleccion': this.sel = m.seleccion; this.mirarSeleccion(); break;
            case 'comentar': this.sel = m.seleccion; this.comentarSeleccion(); break;
            case 'abrir': if (this.hilos.some(h => h.id === m.hilo)) this.abrirDesdeTexto(m.hilo); break;
            case 'encender': this.encender(m.hilo); break;
            case 'tecla': this.teclas.escape(); break;
        }
    }

    // ── lo que en un .md se hace en el DOM, aquí se le pide al iframe ──

    protected marcar(): void {
        const ayuda = (id: string, c?: { autor: string; cuerpo: string }) => `${this.numero(id)} · ${c?.autor ?? ''}: ${recorte(c?.cuerpo ?? '')}`;
        const marcas: MarcaHtml[] = this.hilos.filter(h => this.enElTexto(h) && h.anclado && h.inicio !== null && h.fin !== null && h.fin > h.inicio)
            .map(h => ({ id: h.id, n: this.numero(h.id), estado: h.estado === 'resuelto' ? 'resuelto' : 'abierto',
                texto: h.actual ?? h.cita, antes: h.antes, despues: h.despues, inicio: h.inicio ?? 0, ayuda: ayuda(h.id, h.comentarios[0]) }));
        if (this.nuevo && this.abierta === '+') {
            const n = this.nuevo;
            marcas.push({ id: '+', n: 0, estado: 'nuevo', texto: n.cita, antes: n.antes, despues: n.despues, inicio: n.inicio, ayuda: '' });
        }
        this.alIframe({ tipo: 'marcas', marcas, activa: this.abierta === '+' ? '' : this.abierta, colores: colores(this.p.visor) });
        this.activar();
    }

    protected activar(): void {
        super.activar();
        this.alIframe({ tipo: 'activa', hilo: this.abierta === '+' ? '' : this.abierta });
    }

    protected encender(id: string): void {
        super.encender(id);
        this.alIframe({ tipo: 'encender', hilo: id });
    }

    protected irA(id: string): void { this.alIframe({ tipo: 'ir', hilo: id }); }

    protected cajaSeleccion(): CajaSeleccion | undefined {
        if (!this.sel || this.marco.hidden) return undefined;
        const m = this.marco.getBoundingClientRect(), c = this.sel.caja;
        // lo seleccionado que ya no se ve (se desplazó fuera del iframe): el botón, en su borde
        return { right: m.left + Math.min(Math.max(c.derecha, 0), m.width), bottom: m.top + Math.min(Math.max(c.abajo, 0), m.height - 8) };
    }

    protected tomarSeleccion(): Nuevo | null | undefined {
        const s = this.sel;
        if (!s || this.marco.hidden) return undefined;
        return { inicio: s.inicio, fin: s.fin, cita: s.cita, antes: s.antes, despues: s.despues };
    }

    protected soltarSeleccion(): void {
        this.sel = undefined;
        this.alIframe({ tipo: 'soltar' });
    }
}
