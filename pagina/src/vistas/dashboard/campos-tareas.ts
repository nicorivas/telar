// Las celdas que se cambian de unas tareas en tabla (tabla-tareas.ts), en cualquier pantalla que las muestre así: la lista de
// «tareas», el detalle de un proyecto y «esperando». Cada pantalla tiene las suyas y le dice a web/campos.ts lo que hay en ellas (`tiene`,
// `objeto`, `guardar`): aquí está lo que es igual en todas, que es casi todo. La fila cambia al tiro (optimista.ts), telar recibe
// lo que le toca (celdas-tarea.ts) y, mientras se ofrece deshacer, se recuerda cómo era.

import * as cli from '../../cli';
import { limpiarMd } from '../../estilo';
import * as campos from '../../web/campos';
import * as proyectosLista from '../../web/proyectos-lista';
import * as ui from '../../web/ui';
import { type Falla, ponerEn, volverA } from './celdas-tarea';
import type { Pendiente } from './dia';
import { valorDe } from './fila-tarea';
import { type Cambio, encolar } from './optimista';
import * as tabla from './tabla-tareas';
import { type Pospuesta, duenosLeidos, precargarDuenos } from './tareas';

export interface DePantalla {
    /** que los campos de la página sean los de esta pantalla (campos.usar) */
    usar: () => void;
    /** lo que se ve cambió: volver a dibujarlo */
    repintar: () => void;
    /** lo que se había leído de ella ya no sirve (su ficha) */
    olvidar: (p: Pendiente) => void;
    /** lo que se le va a cambiar, antes de pedirlo */
    alCambiar?: (p: Pendiente, c: Cambio) => void;
    /** se mudó de carpeta: su valor de antes y el de ahora */
    alMudar?: (era: string, es: string) => void;
    /** una que ya no se ve ahí por lo que se le cambió (pasó a la persona, y no es de otro): para poder deshacerlo */
    otra?: (dir: string) => tabla.FilaTabla | undefined;
}

/** Las que se ven ahora: el círculo de la prioridad y el lápiz del nombre no dicen de qué pantalla son. */
let ahora: CamposDeTareas | undefined;
/** Abrir el editor de un campo de una fila, por su `data-valor`. */
export const editarFila = (valor: string | undefined, campo: string, donde?: { x: number; y: number }): Promise<void> | void => ahora?.editar(valor, campo, donde);

/** Que los campos de la página sean los de una pantalla que es solo tareas en tabla. */
export const usarCampos = (sup: campos.Superficie, celdas: CamposDeTareas): void => {
    campos.usar(sup, { guardar: (d, c, v) => celdas.guardar(d, c, v), avisar: x => { ui.estado(`telar: ${x}`, 6000); },
        menu: async (c, valor, junto, titulo, yo) => (await import('../../web/campos-menu')).elegirValor(c, valor, junto, titulo, yo) });
};

export class CamposDeTareas {
    /** las filas, por su dirección, y sus campos mientras se dibujan (web/campos.ts los pide por celda) */
    private filas = new Map<string, tabla.FilaTabla>();
    private readonly objetos = new Map<string, campos.ObjetoCampos>();
    private dibujando = false;
    /** cómo era la tarea antes de cada cambio que todavía se puede deshacer */
    private readonly vueltas = new Map<string, { valor: string; p: Pendiente; pospuesta?: Pospuesta; hasta: number }>();

    constructor(private readonly de: DePantalla) {}

    /** Las filas que se van a dibujar: desde aquí, las de la pantalla que se ve. */
    poner(filas: readonly tabla.FilaTabla[]): void {
        ahora = this;
        this.filas = new Map(filas.map(f => [f.dir, f]));
        this.objetos.clear();
    }
    private fila(dir: string): tabla.FilaTabla | undefined { return this.filas.get(dir) ?? this.de.otra?.(dir); }
    tiene(dir: string): boolean { return this.filas.has(dir); }
    /** Las personas de cada proveedor, leídas por detrás: elegir quién la hace abre sin esperar (tareas.ts, `opcionesDueno`). */
    precargar(): void {
        const de = new Map<string, string>();
        for (const { p } of this.filas.values()) if (p.fila.ficha && p.fila.proveedor && !de.has(p.fila.proveedor)) de.set(p.fila.proveedor, p.fila.id || p.ref);
        for (const [proveedor, id] of de) precargarDuenos(id, proveedor);
    }
    deValor(valor: string | undefined): tabla.FilaTabla | undefined { return [...this.filas.values()].find(x => x.x.valor === valor); }

    /** Lo que va en una fila, con sus celdas. */
    contenido(f: tabla.FilaTabla, o: Omit<Parameters<typeof tabla.contenidoFila>[1], 'campo' | 'escrito'>): string {
        this.dibujando = true;
        try { return tabla.contenidoFila(f, { ...o, campo: (campo, x) => campos.celda(f.dir, campo, x),
            ...campos.escribiendo(f.dir, 'titulo') ? { escrito: campos.celda(f.dir, 'titulo') } : {} }); } finally { this.dibujando = false; }
    }

    editar(valor: string | undefined, campo: string, donde?: { x: number; y: number }): Promise<void> | void {
        const f = this.deValor(valor);
        if (!f) return;
        this.de.usar();
        return campos.editar(f.dir, campo, 'celda', donde);
    }

    objeto(dir: string): campos.ObjetoCampos | undefined {
        const f = this.fila(dir);
        if (!f) return undefined;
        const ya = this.dibujando ? this.objetos.get(dir) : undefined;
        if (ya) return ya;
        // con lo que se ofrece al abrir una, salvo al dibujar la lista: son cientos por fila
        const o = { direccion: dir, titulo: f.p.fila.ficha ? f.p.fila.id || f.p.ref : limpiarMd(f.p.texto).slice(0, 40), version: '',
            editables: tabla.editablesDe(f, this.dibujando ? undefined : { unidades: proyectosLista.lista() ?? [], personas: duenosLeidos(f.p.fila.proveedor ?? '') }) };
        if (this.dibujando) this.objetos.set(dir, o);
        return o;
    }

    /** Guardar lo que se cambió en una celda (celdas-tarea.ts): al tiro en la fila, y por detrás en telar. Deshacer es guardar lo de
     *  antes: mientras se ofrece, se vuelve desde la fila como era. */
    async guardar(dir: string, campo: string, valor: string): Promise<cli.Respuesta<campos.Cambiado>> {
        const f = this.fila(dir);
        if (!f) return { error: 'esa tarea ya no está en la lista', estado: 404 };
        const { p } = f, id = p.fila.id || p.ref, antes = this.objeto(dir)?.editables[campo]?.valor ?? '', llave = `${dir}\n${campo}`;
        const era = this.vueltas.get(llave), vuelve = era && era.hasta > Date.now() && era.valor === valor ? era : undefined;
        this.vueltas.delete(llave);
        const va = vuelve ? await volverA(p, campo, valor, vuelve.p, vuelve.pospuesta) : await ponerEn(p, campo, valor);
        const queda = (v: string, cambio: boolean, mas: Partial<campos.Cambiado> = {}) => ({ datos: { ...mas, direccion: dir, campo, valor: v, antes, version: '', cambio, deshecho: false, subir: true, espera: 0, archivo: '' } });
        if (!va) return queda(antes, false);
        // no se puede, y otra vez tampoco: se dice sin ofrecer reintentar
        if (typeof va === 'string') return { error: va, estado: 422 };
        this.de.alCambiar?.(p, va.cambio);
        let falla: Falla | undefined;
        const hecho = encolar(p.fila.proveedor ?? '', id, va.cambio, { que: campo, callado: true, tras: va.tras, hacer: async () => (falla = await va.hacer())?.error });
        this.de.olvidar(p);
        this.de.repintar();
        if (!await hecho) return falla ?? { error: 'telar no contestó' };
        // la que se mudó tiene otro id: lo que sigue (la línea, deshacer) es de la nueva
        const nueva = va.tras?.(), es = nueva?.direccion ?? dir;
        if (es !== dir) this.de.alMudar?.(valorDe(p), valorDe({ ...p, ref: nueva!.ref!, fila: { ...p.fila, ...nueva } }));
        if (!vuelve) this.vueltas.set(`${es}\n${campo}`, { valor: antes, p, ...va.pospuesta ? { pospuesta: va.pospuesta } : {}, hasta: Date.now() + campos.DESHACER_MS + 500 });
        return queda(valor, true, es === dir ? {} : { es_ahora: es, orden: `se mudó de carpeta: antes era ${id}` });
    }
}
