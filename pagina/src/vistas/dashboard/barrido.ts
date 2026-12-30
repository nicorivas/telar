// «tareas › barrido»: que toda tarea que tiene un agente la revise su agente cada día (componentes/barrido.ts dibuja). Una
// subpestaña de «tareas», después de rutinas (pantalla.ts, SUBPESTANAS).
//
// Todo viene de `GET /barrido` (telar.barrido), que puede pedírselo a la máquina donde viven las tareas. Se lee al abrirla, cuando
// cambia una tarea y, mientras se ve, cada cinco minutos: los turnos que quedan cambian con la hora. ↻ (r) la lee ya. Se ven las del
// mundo puesto y las sin mundo, y las cuentas son de esas. Aquí no se cambia nada: revisar es de los agentes.

import * as cli from '../../cli';
import { cuerpo, delMundo, duenos, lista, resumen, type Vista } from '../../componentes/barrido';
import { Plegado } from '../../componentes/seccion';
import { esc } from '../../estilo';
import * as cambios from '../../web/cambios';
import { I } from '../../web/iconos';
import { enNavegador } from '../../web/memoria';
import * as mundo from '../../web/mundo';
import * as ui from '../../web/ui';
import type { Accion, Pantalla, Tablero } from './pantalla';

const RELEER = 5 * 60 * 1000;

export class PantallaBarrido implements Pantalla {
    readonly pantallas = ['barrido'] as const;
    readonly conReloj = ['barrido'] as const;
    private datos?: cli.JsonBarrido;
    private falla = '';
    private leida = 0;
    private numeros?: cambios.Numeros;
    private leyendo?: Promise<void>;
    private q = '';
    private dueno?: string;
    private readonly plegado = new Plegado(() => enNavegador, 'telar.barrido.plegado');

    readonly acciones: Record<string, Accion> = {
        barrido: () => this.abrir(),
        'barrido-releer': () => this.leer(),
        'barrido-abrir': v => ui.abrirDireccion(v),
        'barrido-dueno': v => { this.dueno = this.dueno === v ? undefined : v; this.aplicar(); },
    };

    constructor(private readonly t: Tablero) {
        cambios.seguir({ coleccion: 'tareas', leido: () => (this.seVe() ? this.numeros : undefined), leer: () => this.leer() });
    }

    pestanaMarcada(): string { return 'revisar'; }

    private seVe(): boolean { return this.t.pantalla === 'barrido' && !!this.t.panel?.visible; }

    private async abrir(): Promise<void> {
        this.t.montar();
        this.t.ir('barrido');
        this.pintar();
        await this.leer();
    }

    /** Leerlo; una lectura a la vez. Si no se pudo, queda lo que había y se dice por qué. */
    leer(): Promise<void> {
        this.leyendo ??= cli.barrido().then(r => {
            this.leida = Date.now();
            if (r.datos) { this.datos = r.datos; this.numeros = cambios.soloDe(r.numeros ?? {}, 'tareas'); }
            this.falla = cli.motivo(r);
        }).finally(() => { this.leyendo = undefined; if (this.t.pantalla === 'barrido') this.pintar(); });
        return this.leyendo;
    }

    pintar(): void {
        if (this.t.pantalla !== 'barrido' || !this.t.panel) return;
        this.t.teclas.clear();
        this.t.teclas.set('r', () => this.leer());
        const barra = { sinReleer: true, acciones: [{ accion: 'barrido-releer', icono: I.releer, ayuda: 'volver a contarlas (r)', clase: 'familia' }] };
        if (Date.now() - this.leida > RELEER && this.leida && this.seVe()) void this.leer();
        if (!this.datos) {
            this.t.pintar([`<div class="vacio">${this.falla ? esc(`no se pudo leer el barrido: ${this.falla}`) : 'leyendo las tareas de los agentes…'}</div>`], barra);
            return;
        }
        const d = this.vista(), activo = document.activeElement as HTMLInputElement | null;
        const cursor = activo?.id === 'buscar-barrido' ? activo.selectionStart ?? 0 : -1;
        this.t.pintar([cuerpo(this.falla ? { ...d, fallas: [`no se pudo volver a leer: ${this.falla}`, ...d.fallas] } : d, this.como())], { ...barra, ayuda: resumen(d) });
        this.montar(cursor);
    }

    private vista(): cli.JsonBarrido { return delMundo(this.datos!, mundo.seVe); }
    private como(): Vista { return { q: this.q, dueno: this.dueno, abierta: (k, d) => this.plegado.abierta(k, d) }; }

    /** Después de pintar: lo buscado otra vez, y el buscador y el plegado, que cambian la lista sin repintar. */
    private montar(cursor: number): void {
        const raiz = document.getElementById('barrido');
        const b = document.getElementById('buscar-barrido') as HTMLInputElement | null;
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
            const cab = (e.target as HTMLElement).closest<HTMLElement>('.item.cabecera[data-accion="seccion"]');
            if (!cab) return;
            e.stopPropagation();
            this.plegado.alternar(cab.dataset.id ?? '');
            this.aplicar();
        });
    }

    private aplicar(): void {
        const arriba = document.getElementById('barrido-duenos'), donde = document.getElementById('barrido-lista');
        if (!arriba || !donde || !this.datos) return;
        const d = this.vista();
        arriba.innerHTML = duenos(d, this.como());
        donde.innerHTML = lista(d, this.como());
    }
}
