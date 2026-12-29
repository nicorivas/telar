// «tareas › rutinas»: lo que se repite, y si se hizo (componentes/rutinas.ts dibuja). Una subpestaña de «tareas», después de
// pendientes y esperando (pantalla.ts, SUBPESTANAS).
//
// Todo viene de `GET /rutinas`, con el estado ya calculado. Se lee al abrirla, cuando algo cambia una (los cambios numerados) y, mientras
// se ve, cada cinco minutos: una prueba es un archivo que aparece, y de eso no avisa nadie. ↻ (r) la lee ya. Se ven las del mundo puesto y las sin
// mundo, y sus cuentas son de esas.
//
// Lo que se hace con una es lo de su dirección (`rutina:<repo>/<slug>`): pide lo que falte (la razón de saltar) y va sobre la versión
// que se está mirando. Buscar, filtrar y plegar cambian solo la lista: el buscador no pierde el foco.

import * as cli from '../../cli';
import { cuentas, cuerpo, lista, resumen, type Quien } from '../../componentes/rutinas';
import { contarFiltro, marcarFiltros } from '../../componentes/filtros';
import { Plegado } from '../../componentes/seccion';
import { I } from '../../web/iconos';
import { correrDeObjeto } from '../../web/accion-objeto';
import * as cambios from '../../web/cambios';
import * as entidades from '../../web/entidades';
import { enNavegador } from '../../web/memoria';
import * as mundo from '../../web/mundo';
import * as ui from '../../web/ui';
import { esc } from '../../estilo';
import type { Accion, Pantalla, Tablero } from './pantalla';

/** una lectura mira todas las tareas, también las cerradas, y puede preguntarle a otra máquina: no se repite a cada minuto */
const RELEER = 5 * 60 * 1000;

/** Las del mundo puesto, con sus cuentas: lo de otro mundo no se ve ni se cuenta. */
export function delMundo(d: cli.JsonRutinas, seVe: (m: string | undefined) => boolean): cli.JsonRutinas {
    const rutinas = d.rutinas.filter(r => seVe(r.mundo));
    return { ...d, rutinas, atrasadas: rutinas.filter(r => r.atrasada_tuya).length };
}

export class PantallaRutinas implements Pantalla {
    readonly pantallas = ['rutinas'] as const;
    readonly conReloj = ['rutinas'] as const;
    private datos?: cli.JsonRutinas;
    private falla = '';
    private leida = 0;
    private numeros?: cambios.Numeros;
    private leyendo?: Promise<void>;
    private q = '';
    private quien: Quien | '' = '';
    private readonly plegado = new Plegado(() => enNavegador, 'telar.rutinas.plegado');

    readonly acciones: Record<string, Accion> = {
        rutinas: () => this.abrir(),
        'rutinas-releer': () => this.leer(),
        'rutina-abrir': v => ui.abrirDireccion(v),
        'rutina-ver': v => ui.abrirDireccion(v),
        'rutina-menu': async (v, m) => { await entidades.menuDe(v, m.donde); },
        'rutina-preparar': v => this.correr(v, 'preparar'),
        'rutina-saltar': v => this.correr(v, 'saltar'),
        'rutina-marcar': v => this.correr(v, 'marcar', {}),
    };

    constructor(private readonly t: Tablero) {
        cambios.seguir({ coleccion: 'rutinas', leido: () => (this.seVe() ? this.numeros : undefined), leer: () => this.leer() });
    }

    pestanaMarcada(): string { return 'revisar'; }

    private seVe(): boolean { return this.t.pantalla === 'rutinas' && !!this.t.panel?.visible; }

    private async abrir(): Promise<void> {
        this.t.montar();
        this.t.ir('rutinas');
        this.pintar();
        await this.leer();
    }

    /** Leerlas todas; una lectura a la vez. Si no se pudo, queda lo que había y se dice por qué. */
    leer(): Promise<void> {
        this.leyendo ??= cli.rutinas().then(r => {
            this.leida = Date.now();
            if (r.datos) { this.datos = r.datos; this.numeros = cambios.soloDe(r.numeros ?? {}, 'rutinas'); }
            this.falla = cli.motivo(r);
        }).finally(() => { this.leyendo = undefined; if (this.t.pantalla === 'rutinas') this.pintar(); });
        return this.leyendo;
    }

    /** Una acción de una rutina, sobre la versión que se mira. Sin `params`, pregunta lo que lleva. */
    private async correr(direccion: string, accion: string, params?: Record<string, string>): Promise<void> {
        const r = this.datos?.rutinas.find(x => x.direccion === direccion);
        if (!r) return;
        if (params) {
            const h = await cli.accionObjeto(direccion, accion, params, r.version);
            if (h.datos) ui.estado(String((h.datos.resultado as { texto?: string } | undefined)?.texto ?? r.nombre), 6000);
            else void ui.falla(`telar: ${h.error ?? `no pude: ${accion}`}`);
        } else {
            const o = await cli.objeto(direccion), a = o.datos?.acciones?.find(x => x.nombre === accion);
            if (!o.datos || !a) { void ui.falla(`telar: ${o.error ?? `«${r.nombre}» ya no se puede ${accion}`}`); await this.leer(); return; }
            if (await correrDeObjeto(o.datos, a) === undefined) return;
        }
        await this.leer();
    }

    pintar(): void {
        if (this.t.pantalla !== 'rutinas' || !this.t.panel) return;
        this.t.teclas.clear();
        this.t.teclas.set('r', () => this.leer());
        const barra = { sinReleer: true, acciones: [{ accion: 'rutinas-releer', icono: I.releer, ayuda: 'volver a buscar las pruebas (r)', clase: 'familia' }] };
        if (Date.now() - this.leida > RELEER && this.leida && this.seVe()) void this.leer();
        if (!this.datos) {
            this.t.pintar([`<div class="vacio">${this.falla ? esc(`no se pudieron leer las rutinas: ${this.falla}`) : 'leyendo las rutinas…'}</div>`], barra);
            return;
        }
        const d = this.vista(), activo = document.activeElement as HTMLInputElement | null;
        const cursor = activo?.id === 'buscar-rutinas' ? activo.selectionStart ?? 0 : -1;
        this.t.pintar([cuerpo(this.falla ? { ...d, fallas: [`no se pudieron volver a leer: ${this.falla}`, ...d.fallas] } : d, this.como())], { ...barra, ayuda: resumen(d) });
        this.montar(cursor);
    }

    private vista(): cli.JsonRutinas { return delMundo(this.datos!, mundo.seVe); }
    private como() { return { q: this.q, quien: this.quien, abierta: (k: string, d: boolean) => this.plegado.abierta(k, d) }; }

    /** Después de pintar: lo buscado otra vez, y el buscador, el filtro y el plegado, que cambian la lista sin repintar. */
    private montar(cursor: number): void {
        const raiz = document.getElementById('rutinas');
        const b = document.getElementById('buscar-rutinas') as HTMLInputElement | null;
        if (!raiz || !b) return;
        b.value = this.q;
        if (cursor >= 0) { b.focus(); b.setSelectionRange(cursor, cursor); }
        b.addEventListener('input', () => { this.q = b.value; this.aplicar(); });
        b.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            if (b.value) { b.value = ''; this.q = ''; this.aplicar(); } else b.blur();
        });
        raiz.addEventListener('click', e => {
            const t = e.target as HTMLElement;
            const op = t.closest<HTMLElement>('.filtros-op'), cab = t.closest<HTMLElement>('.item.cabecera[data-accion="seccion"]');
            if (!op && !cab) return;
            e.stopPropagation();
            if (op) {
                const k = (op.dataset.id ?? '').replace(/^quien:/, '') as Quien;
                this.quien = this.quien === k ? '' : k;
            } else this.plegado.alternar(cab!.dataset.id ?? '');
            this.aplicar();
        });
        marcarFiltros(raiz, 'quien', this.quien);
    }

    private aplicar(): void {
        const raiz = document.getElementById('rutinas'), donde = document.getElementById('rutinas-lista');
        if (!raiz || !donde || !this.datos) return;
        const d = this.vista(), n = cuentas(d, this.q);
        donde.innerHTML = lista(d, this.como());
        marcarFiltros(raiz, 'quien', this.quien);
        for (const op of raiz.querySelectorAll<HTMLElement>('.filtros-op')) contarFiltro(op, n[(op.dataset.id ?? '').replace(/^quien:/, '') as Quien] ?? 0);
    }
}
