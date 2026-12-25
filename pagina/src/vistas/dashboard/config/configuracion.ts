// La configuración (⚙, arriba a la derecha de la página): a la izquierda sus asuntos, una lista como la barra de hilos, y a la
// derecha el elegido. En el teléfono no caben los dos: ⚙ abre la lista, sola; tocar un asunto entra a él, y el «‹» de la
// barra vuelve a la lista. Son más de diez: una fila de pestañas mostraba cuatro y escondía los demás. Las secciones son las del registro (SECCIONES), cada una en su archivo de
// esta carpeta (ver seccion.ts). La configuración se lee una vez al entrar (`/config`) y se le pasa a todas.

import { item } from '../../../componentes/item';
import * as cli from '../../../cli';
import { esc } from '../../../estilo';
import { I } from '../../../web/iconos';
import type { EnBarra } from '../pantalla';
import type { MensajeDia } from '../vista';
import { agente } from './agente';
import { agentes } from './agentes';
import { calendario } from './calendario';
import { carpetas } from './carpetas';
import { modulos } from './modulos';
import { glifosSeccion } from './glifos';
import { PLEGAR, alternar } from './grupos';
import { modosSeccion } from './modos';
import { mundosSeccion } from './mundos';
import { temasSeccion } from './temas';
import { periodicos } from './periodicos';
import { proyectosSeccion } from './proyectos';
import { personas } from './personas';
import { servidor } from './servidor';
import { sonidoSeccion } from './sonido';
import { terminal } from './terminal';
import { versionSeccion } from './version';
import { pestanas } from './pestanas';
import { falla, type Contexto, type FabricaSeccion, type Seccion } from './seccion';

/** Las secciones, en el orden del menú. */
const SECCIONES: FabricaSeccion[] = [pestanas, calendario, carpetas, modosSeccion, mundosSeccion, proyectosSeccion, temasSeccion, glifosSeccion, sonidoSeccion, terminal, agente, periodicos, agentes, modulos, personas, servidor, versionSeccion];

/** Las que se juntaron en otra: su dirección de antes (un enlace guardado) lleva a donde quedó. */
const DE_ANTES: Record<string, string> = { tipos: 'proyectos:tipos' };

/** Lo que la configuración necesita del dashboard: dónde dibujar y lo que sus secciones miran. */
export type Base = Pick<Contexto, 'parcial' | 'teclas' | 'dashboard' | 'paginas'> & { pintar(h: string[], barra?: EnBarra): void };

/** Lo que lleva a la lista de los asuntos, en el teléfono (en el escritorio está siempre a la vista). */
const LISTA = ':lista';

export class Configuracion {
    private readonly secciones: Seccion[];
    private actual = '';
    /** en el teléfono: si se ve la lista de los asuntos, y no el elegido */
    private enLista = false;
    private leida?: cli.JsonConfig;
    private error = '';

    constructor(private readonly base: Base) {
        const ctx: Contexto = {
            pintar: (cuerpo, barra) => this.dibujar(cuerpo, barra),
            parcial: (id, html) => base.parcial(id, html),
            teclas: base.teclas,
            seVe: clave => this.actual === clave,
            config: () => this.leida,
            releerConfig: () => this.releer(),
            dashboard: base.dashboard,
            paginas: base.paginas,
        };
        this.secciones = SECCIONES.map(f => f(ctx));
    }

    private visibles(): Seccion[] { return this.secciones.filter(s => s.visible?.() ?? true); }
    /** Las secciones que se ven, con su nombre, y las pestañas de las que tienen (para el buscador: web/buscador.ts). */
    lista(): { clave: string; nombre: string; ayuda: string }[] {
        return this.visibles().flatMap(s => [{ clave: s.clave, nombre: s.nombre, ayuda: s.ayuda },
            ...(s.partes?.() ?? []).map(p => ({ clave: `${s.clave}:${p.clave}`, nombre: `${s.nombre} › ${p.nombre}`, ayuda: p.ayuda }))]);
    }
    private seccion(): Seccion | undefined { return this.visibles().find(s => s.clave === this.actual); }

    /** Entrar a ⚙: a `clave`, si se da (y existe); si no, a la última que se miró, o a la primera. `clave:sub` entra
     *  a algo de adentro de la sección (`modulos:whatsapp`, la configuración de ese módulo). */
    async abrir(clave = ''): Promise<void> {
        this.enLista = !clave || clave === LISTA;
        if (clave === LISTA && this.seccion()) { this.pintar(); return; }
        clave = DE_ANTES[clave] ?? clave;
        const [cual, sub] = [clave.split(':')[0], clave.includes(':') ? clave.slice(clave.indexOf(':') + 1) : undefined];
        clave = cual;
        const visibles = this.visibles();
        const nueva = visibles.find(s => s.clave === clave)?.clave
            ?? (visibles.some(s => s.clave === this.actual) ? this.actual : visibles[0]?.clave ?? '');
        if (nueva !== this.actual) this.base.teclas.clear();
        this.actual = nueva;
        if (!this.leida) await this.releer();
        await this.seccion()?.abrir(sub);
    }

    /** Redibujar lo que se ve (el refresco de cada minuto). */
    pintar(): void { this.seccion()?.pintar(); }

    /** Un mensaje de la página mientras se ve ⚙: el menú, o lo de la sección. true si era de aquí. */
    async atender(m: MensajeDia): Promise<boolean> {
        if (m.tipo === 'accion' && m.accion === 'config') { await this.abrir(m.valor ?? ''); return true; }
        const s = this.seccion();
        if (!s) return false;
        if (m.tipo === 'accion' && m.accion === PLEGAR) { alternar(m.valor ?? ''); s.pintar(); return true; }
        if (m.tipo === 'accion' && m.accion) return (await s.accion?.(m.accion, m.valor ?? '', m)) ?? false;
        return (await s.mensaje?.(m)) ?? false;
    }

    private async releer(): Promise<void> {
        let primera = true;
        await cli.insistir(() => cli.config(), () => !this.leida, r => {
            this.leida = r.datos ?? this.leida;
            this.error = cli.motivo(r, 'telar config no contestó');
            // la que llega después, cuando telar vuelve: la sección que se ve quedó leyendo
            if (!primera && r.datos) this.seccion()?.pintar();
            primera = false;
        });
    }

    /** El marco de toda sección: la lista de los asuntos, y a la derecha su título y su cuerpo (una lista de secciones). */
    private dibujar(cuerpo: string[], barra: EnBarra = {}): void {
        const s = this.seccion();
        if (!s) return;
        const menu = this.visibles().map(x => item({ titulo: x.nombre, activa: x.clave === s.clave, accion: 'config', datos: { valor: x.clave },
            ayuda: x.ayuda, clases: ['config-op'] })).join('');
        this.base.pintar([`<div class="config${this.enLista ? ' en-lista' : ''}"><nav class="config-menu">${menu}</nav>`,
            `<div class="config-cuerpo"><div class="config-cab"><b>${esc(s.nombre)}</b><span class="dim">${esc(s.ayuda)}</span></div>`,
            '<div class="config-lista">', ...falla(this.error), ...cuerpo, '</div></div></div>'],
        // en el teléfono, la lista de los asuntos va sola: sin lo de la sección que está detrás
        this.enLista ? document.body.classList.contains('angosto') ? {} : barra : { volver: { accion: 'config', valor: LISTA, icono: I.atras, ayuda: 'volver a la lista de la configuración', clase: 'solo-angosto' }, ...barra });
    }
}
