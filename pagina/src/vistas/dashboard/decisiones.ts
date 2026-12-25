// La pestaña «decisiones»: todas las que esperan a la persona, una línea cada una, y cómo terminaron las de los últimos
// siete días (componentes/decisiones.ts dibuja). Reemplazó a leer cada decisión entera en Táctica, que se queda con las tres
// primeras y trae aquí con «+N más».
//
// Lo que espera lo lee y lo contesta Táctica (tactica.ts, `PantallaTactica`): una sola lista, con el mismo orden y las mismas
// acciones (`tactica-contestar`, `tactica-no-aplica`, `tactica-ver`…), que valen en las dos pantallas. Lo propio de esta: las
// cerradas (`GET /decisiones/cerradas`) y las franjas de los módulos (`GET /decisiones/franjas`). Se leen al abrirla y cada
// vez que una deja de esperar; las franjas, que corren el comando de un módulo, cada cinco minutos.

import * as cli from '../../cli';
import { barraDecisiones, decisiones, type Cierre, type VistaDecisiones } from '../../componentes/decisiones';
import { DECIDIR, type Clic } from '../../componentes/tactica';
import type { Accion, Pantalla, Tablero } from './pantalla';
import { type PantallaTactica, type Reparto, horaDesde } from './tactica';

/** Los días de las cerradas (telar.decisiones.vista.DIAS_CERRADAS), mientras no los dice telar. */
const DIAS = 7;
const RELEER_CERRADAS = 90 * 1000, RELEER_FRANJAS = 5 * 60 * 1000;

/** El clic que abre una pestaña por su clave, como la dice una franja: la de un bloque, o una de fábrica. */
export function clicDePestana(clave: string): Clic | undefined {
    if (!clave) return undefined;
    if (clave.startsWith('bloque:')) return { accion: 'bloque', valor: clave.slice('bloque:'.length) };
    return { accion: clave === 'tareas' ? 'revisar' : clave };
}

export const cierreDe = (c: cli.JsonCerrada, ahora = Date.now()): Cierre =>
    ({ id: c.direccion, titulo: c.titulo, como: c.como, por: c.por, deElla: c.de_ella, dicho: c.dicho, cuando: horaDesde(c.cuando, ahora) });

/** La pestaña armada, de lo que espera (ya repartido: tactica.ts, `repartir`) y lo leído de telar. */
export function armarDecisiones(o: { reparto: Pick<Reparto, 'decidir' | 'despues'>; abiertas?: readonly string[]; ahora: number;
    cerradas?: cli.JsonCerradas | { error: string }; franjas?: cli.JsonFranjas | { error: string } }): VistaDecisiones {
    const { cerradas: c, franjas: f } = o;
    return {
        abiertas: o.reparto.decidir, despues: o.reparto.despues, desplegadas: o.abiertas ?? [],
        dias: c && 'dias' in c ? c.dias : DIAS,
        ...c ? { cerradas: 'error' in c ? c : c.cerradas.map(x => cierreDe(x, o.ahora)) } : {},
        ...f && 'franjas' in f ? { franjas: f.franjas.map(x => ({ clave: x.clave, nombre: x.nombre, cuantas: x.cuantas, texto: x.texto, clic: clicDePestana(x.pestana) })),
            franjasFallas: Object.entries(f.fallas).map(([nombre, motivo]) => ({ nombre, motivo })) }
            : f && 'error' in f ? { franjasFallas: [{ nombre: 'los módulos', motivo: f.error }] } : {},
    };
}

export class PantallaDecisiones implements Pantalla {
    readonly pantallas = ['decisiones'] as const;
    /** con el reloj: «hace 5 min», lo que vence */
    readonly conReloj = ['decisiones'] as const;
    private cerradas?: cli.JsonCerradas | { error: string };
    private franjas?: cli.JsonFranjas | { error: string };
    private leidas = { cerradas: 0, franjas: 0 };
    private leyendo?: Promise<void>;
    /** las que esperaban en la última pintada: si falta una, se cerró */
    private esperaban: string[] = [];

    readonly acciones: Record<string, Accion> = {
        // desde el ensayo de Táctica, sigue el ensayo
        decisiones: v => this.abrir(v === 'ensayo'),
        'decisiones-releer': () => this.releer(),
    };

    constructor(private readonly t: Tablero, private readonly tactica: PantallaTactica) {
        tactica.alCambiar = () => { if (this.t.pantalla === 'decisiones') this.pintar(); };
    }

    async abrir(ensayo = false): Promise<void> {
        if (!ensayo) this.tactica.deVerdad();
        this.t.montar();
        this.t.ir('decisiones');
        this.tactica.recordado();
        this.pintar();
        this.t.alFrente();
        if (!ensayo) await this.leerTodo();
    }

    private async releer(): Promise<void> {
        this.tactica.deVerdad();
        this.leidas = { cerradas: 0, franjas: 0 };
        this.pintar();
        await this.leerTodo();
    }

    private async leerTodo(): Promise<void> {
        await Promise.all([this.tactica.leer().then(() => this.repintar()), this.leerLoSuyo()]);
    }

    private repintar(): void { if (this.t.pantalla === 'decisiones') this.pintar(); }

    /** Las cerradas y las franjas, cada una si ya tiene un rato (una lectura a la vez); se pinta con la que llega. */
    private leerLoSuyo(): Promise<void> {
        const vieja = (k: 'cerradas' | 'franjas', cada: number) => Date.now() - this.leidas[k] > cada;
        this.leyendo ??= Promise.all([
            vieja('cerradas', RELEER_CERRADAS) ? cli.decisionesCerradas().then(r => {
                this.cerradas = r.datos ?? { error: r.error ?? 'no contestó' };
                this.leidas.cerradas = Date.now();
                this.repintar();
            }) : undefined,
            vieja('franjas', RELEER_FRANJAS) ? cli.decisionesFranjas().then(r => {
                this.franjas = r.datos ?? { error: r.error ?? 'no contestó' };
                this.leidas.franjas = Date.now();
                this.repintar();
            }) : undefined,
        ]).then(() => undefined).finally(() => { this.leyendo = undefined; });
        return this.leyendo;
    }

    pintar(): void {
        if (!this.t.panel) return;
        this.t.teclas.clear();
        const d = this.tactica.lasDecisiones();
        const ensayo = this.tactica.ensayando;
        if (!d) {
            this.t.pintar(['<div class="vacio">leyendo lo que te espera…</div>'], { nombre: 'decisiones', color: 'amarillo', sinReleer: true });
            return;
        }
        if (!ensayo) {
            // una que dejó de esperar: aparece entre las cerradas
            const esperan = [...d.reparto.decidir, ...d.reparto.despues].map(x => x.id);
            if (this.esperaban.some(id => !esperan.includes(id))) this.leidas.cerradas = 0;
            this.esperaban = esperan;
            void this.leerLoSuyo();
        }
        const v = armarDecisiones({ ...d, cerradas: ensayo ? ensayo.cerradas : this.cerradas, franjas: ensayo ? ensayo.franjas : this.franjas });
        this.t.teclas.set(DECIDIR.tecla, () => this.t.accion('tactica-via', DECIDIR.clave));
        this.t.teclas.set('r', () => this.releer());
        const b = barraDecisiones(v);
        this.t.pintar([...ensayo ? ['<div class="fila atencion tac-ensayo">ensayo: decisiones de mentira, nada se contesta · ↻ vuelve a lo de verdad</div>'] : [], decisiones(v)],
            { nombre: b.nombre, color: b.color, ayuda: b.ayuda, acciones: b.acciones, sinReleer: true });
    }
}
