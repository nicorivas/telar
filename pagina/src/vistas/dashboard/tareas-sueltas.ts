// Unas tareas donde no hay una lista de ellas: las que nacieron de un correo, en su ficha (bloques.ts). Las pendientes van en la
// tabla de «tareas» (tabla-tareas.ts), sin encabezado ni tipo y con la fecha junto al nombre: se responde en Gmail y se vuelve aquí a
// cerrarla, o a cambiarla en su celda (campos-tareas.ts). La que ya no está pendiente lo dice en una línea, a su ficha.
//
// La pantalla que las muestra pone `html` donde van y no sabe más: al cambiar una se dibujan solo ellas, y lo que se lee queda
// donde estaba. Se la pide al tablero (`Tablero.sueltas`).

import { tabla as marcoTabla } from '../../componentes/tabla';
import { esc } from '../../estilo';
import * as campos from '../../web/campos';
import { CamposDeTareas, usarCampos } from './campos-tareas';
import { cierres, deAlgunDia, delOtroMundo, todasDe } from './dia';
import { datosFila, piezasTarea } from './fila-tarea';
import { alCambiar as alCambiarPendiente } from './optimista';
import type { Tablero } from './pantalla';
import * as tabla from './tabla-tareas';
import { rolesLeidos } from './tareas';

/** Con qué se nombra una: su proveedor y su id. */
export interface Suelta { proveedor: string; id: string }

const ID = 'tareas-sueltas';

export class TareasSueltas implements campos.Superficie {
    /** las que se muestran */
    private suyas: readonly Suelta[] = [];
    private readonly celdas = new CamposDeTareas({ usar: () => usarCampos(this, this.celdas), repintar: () => this.repintar({ lista: true }),
        olvidar: p => this.t.tareas.olvidarFicha(p.fila.proveedor ?? '', p.fila.id || p.ref) });

    constructor(private readonly t: Tablero) {
        // lo que se cambió en una tarea, al tiro; si no se pudo, su fila vuelve
        alCambiarPendiente(() => { if (this.suyas.length) this.repintar({ lista: true }); });
    }

    html(suyas: readonly Suelta[]): string {
        this.suyas = suyas;
        return `<div id="${ID}">${this.filas()}</div>`;
    }

    private filas(): string {
        if (!this.suyas.length) return '<div class="fila dim">ninguna</div>';
        // también las que otras listas dejan aparte: siguen abiertas, y su fila dice por qué (algún día, su mundo, ¿se cerró?)
        const d = this.t.dia(), vivas = d ? [...todasDe(d), ...delOtroMundo(d), ...deAlgunDia(d), ...cierres(d)] : [], otras = new Set(d?.otroMundo);
        const de = this.suyas.map(t => ({ t, p: vivas.find(q => q.fila.proveedor === t.proveedor && (q.fila.id === t.id || q.ref === t.id)) }));
        const filas = de.flatMap(({ p }): tabla.FilaTabla[] => (p ? [{ p, x: piezasTarea(p), dir: tabla.dirDe(p), deOtroMundo: otras.has(p.fila), proy: this.t.proyectos.deFila(p.fila), roles: rolesLeidos(p.fila.proveedor ?? '') }] : []));
        const cerradas = de.filter(({ p }) => !p).map(({ t }) => `<div class="fila clic" data-accion="tarea" data-valor="${esc(JSON.stringify([t.proveedor, t.id, t.id]))}" title="clic: su ficha">`
            + `<span class="dim">${esc(t.id)}</span>&nbsp; <span class="dim">ya no está pendiente</span></div>`).join('');
        if (!filas.length) return cerradas;
        const cuales: tabla.Cuales = { conHilo: filas.some(f => f.p.trabajo), primera: 'vence', sin: ['tipo'] };
        this.celdas.poner(filas);
        usarCampos(this, this.celdas);
        this.celdas.precargar();
        return marcoTabla({ clave: ID, forma: 'grilla', filas: tabla.tablaTareas(filas, { cuales, datos: ({ p }, i) => datosFila(p, { orden: i }),
            contenido: f => this.celdas.contenido(f, { ...cuales, abre: tabla.abreTarea(f.p) }) }) })
            + `<div id="campos-pie">${campos.linea('celda')}</div>${cerradas}`;
    }

    // ── sus campos (web/campos.ts) ──
    objeto(dir: string): campos.ObjetoCampos | undefined { return this.celdas.objeto(dir); }
    /** Nada que poner aparte: lo que cambia una celda va en el día (optimista.ts), y de ahí se dibuja. */
    poner(): void {}
    /** Solo ellas, si se ven. */
    repintar(o: { lista: boolean }): void {
        if (!document.getElementById(ID)) return;
        if (o.lista) this.t.parcial(ID, this.filas()); else this.t.parcial('campos-pie', campos.linea('celda'));
    }
}
