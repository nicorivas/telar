// Todos los agentes residentes en una página (≡ en AGENTES, en la barra): cada uno con su ícono, su presencia (siempre,
// a pedido, no), si está vivo y qué hace, el peso de su conversación contra el tope de rotación, si está rotando, y sus
// encargos (los abiertos, con cancelar; los últimos cerrados, con su resultado). Desde aquí se le encarga algo, se
// rota su conversación con relevo o se va a su hilo. Los de otra máquina se le piden a esa (GET /agentes).
// Mientras se ve, se pone al día sola (`seguidas`): relee cuando cambia un agente o un encargo, aquí o en otra máquina; si
// cada uno está vivo y qué hace sale de los hilos que la página ya tiene (`conHilos`).

import { I } from '../../web/iconos';
import * as S from '../../componentes/senales';
import { boton } from '../../componentes/boton';
import * as ui from '../../web/ui';
import * as cli from '../../cli';
import { modelo } from '../../modelo';
import * as mundo from '../../web/mundo';
import { fotos } from '../../web/dormidos';
import { type Numeros, type Seguida, atras, deTodo, revisarTodas } from '../../web/cambios';
import { esc, fechaCorta } from '../../estilo';
import { ayudaOperando, operandoDeFicha, textoOperando } from '../../componentes/operando';
import type { Accion, Pantalla, Tablero } from './pantalla';

const PRESENCIA: Record<string, string> = {
    siempre: 'siempre abierto', 'a-pedido': 'se abre cuando le llega algo', no: 'lo abres tú',
};
/** El estado de un agente, en HTML: la señal de su atención (componentes/senales.ts) y en palabras. */
const ATENCION: Record<string, string> = { trabajando: `${S.enLinea(S.atencion('trabajando'))} trabajando`, espera: `${S.enLinea(S.atencion('espera'))} te espera`,
    termino: `${S.enLinea(S.atencion('termino'))} terminó`, ninguna: 'quieto' };
const mb = (b: number) => `${(b / (1024 * 1024)).toFixed(b < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',')} MB`;

/** lo que sigue esta pantalla, en todas las máquinas */
const COLECCIONES = ['agentes', 'encargos'] as const;
/** hasta cuándo vale lo leído sin que cambie un número, al volver a la pantalla: el peso de una conversación, un
 *  agente.toml editado a mano o una máquina que no contestó no los numera nadie */
const VALE = 5 * 60_000;

export class PantallaAgentes implements Pantalla {
    readonly pantallas = ['agentes'] as const;
    readonly conReloj = [] as const;
    private lista?: cli.JsonEstadoAgente[];
    private problemas: string[] = [];
    private error = '';
    /** los números con que se leyó la lista (web/cambios.ts), y cuándo */
    private leido?: Numeros;
    private leidaA = 0;
    /** lo que va ahora mismo (algo que se hizo desde aquí, o una lectura): mientras tanto no se relee por un número, que
     *  puede ser el de eso mismo */
    private ocupada = 0;
    /** cada lectura, la suya: una que llega después de otra más nueva no la pisa */
    private vez = 0;
    private recibida = 0;
    private eliminados: { clave: string; nombre: string; carpeta: string; maquina?: string }[] = [];

    readonly acciones: Record<string, Accion> = {
        'agentes-leer': () => this.leer(),
        'agente-encargar': v => v && this.hacer(() => this.encargar(v)),
        'agente-rotar': v => v && this.hacer(() => this.rotar(v)),
        'agente-ir': v => v && this.ir(v),
        'encargo-cancelar': v => v && this.hacer(() => this.cancelar(v)),
        'encargo-ver': v => v && ui.abrirDireccion(v),
        'agente-archivar-abiertos': v => v && this.hacer(() => this.archivarAbiertos(v)),
        'agente-eliminar': v => this.hacer(async () => {
            const x = v ? this.de(v) : undefined;
            if (!x) return;
            // uno que está solo aquí, sin máquina: el servidor lo elimina donde esté su carpeta
            await ui.orden('telar.agenteEliminar', { clave: x.agente.clave, nombre: x.agente.nombre, maquina: x.solo_aqui ? '' : x.maquina ?? '' });
            await this.leer();
        }),
        'agente-restaurar': v => this.hacer(async () => {
            if (!v) return;
            // en la máquina que lo eliminó, si el movimiento todavía no llega a esta (su marca lo dice)
            const e = this.eliminados.find(x => x.clave === v);
            const r = await cli.restaurarAgente(v, e?.maquina ?? '');
            if (!r.datos?.ok) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
            void ui.estado(`telar: ${v} de vuelta; sus hilos siguen en el archivo`, 5000);
            // y de vuelta en AGENTES: la configuración se relee ahora, no en la próxima ficha
            modelo.invalidar();
            await Promise.all([this.leer(), modelo.sondear(true)]);
        }),
    };

    constructor(private readonly t: Tablero) {}

    async abrir(): Promise<void> {
        this.t.abrir();
        this.t.ir('agentes');
        this.conHilos();
        this.pintar();
        if (!this.alDia()) await this.leer();
    }

    /** Lo que sigue esta pantalla, mientras se ve (`seVe`) y no está haciendo nada. Relee entera: un encargo cambia pocas
     *  veces por hora, y no se sabe de quién es sin preguntarle a su máquina. */
    seguidas(seVe: () => boolean): Seguida[] {
        const leido = () => (seVe() && this.t.pantalla === 'agentes' && !this.ocupada ? this.leido : undefined);
        return COLECCIONES.map(coleccion => ({ coleccion, leido, leer: () => this.leer() }));
    }

    private alDia(): boolean {
        const l = this.leido;
        return !!l && !this.error && !this.problemas.length && Date.now() - this.leidaA < VALE && !COLECCIONES.some(c => atras(l, c).length);
    }

    /** Hacer algo desde aquí, con la lectura con que termina: esa ya lo trae, y no hace falta otra por su número. Si
     *  mientras tanto cambió algo más, se lee después. */
    private async hacer(f: () => Promise<unknown>): Promise<void> {
        this.ocupada++;
        try { await f(); } finally { this.ocupada--; revisarTodas(); }
    }

    private async leer(): Promise<void> {
        const leidoAntes = this.leido;
        let vez = 0, numeros: Numeros = {};
        this.ocupada++;
        try {
            await cli.insistir(() => { vez = ++this.vez; numeros = deTodo(); return cli.agentes(); }, () => this.t.pantalla === 'agentes',
                r => this.recibir(r, vez, r.numeros ?? numeros));
        } finally { this.ocupada--; }
        // lo que cambió mientras se leía; si telar no contestó no se insiste por aquí (`insistir` lo hace, más lento)
        if (this.leido !== leidoAntes) revisarTodas();
    }

    private async recibir(r: Awaited<ReturnType<typeof cli.agentes>>, vez: number, numeros: Numeros): Promise<void> {
        const eliminados = (await cli.agentesEliminados()).datos?.eliminados;
        if (vez < this.recibida) return;
        this.recibida = vez;
        this.eliminados = eliminados ?? this.eliminados;
        if (r.datos) { this.lista = r.datos.agentes; this.leido = numeros; this.leidaA = Date.now(); }
        this.problemas = r.datos?.problemas ?? [];
        this.error = cli.motivo(r, 'no pude leer los agentes');
        if (this.t.pantalla === 'agentes') this.pintar();
    }

    /** Si cada agente está vivo, qué hace y si telar lo está rotando, del hilo suyo que la página ya tiene: los de aquí
     *  (modelo.ts) o la foto de su máquina (web/dormidos.ts). Si algo cambió. */
    private conHilos(): boolean {
        let cambio = false;
        for (const x of this.lista ?? []) {
            if (x.solo_aqui || x.sin_noticias || (x.aqui && !modelo.leido)) continue;
            const h = x.aqui ? modelo.porNombre(x.agente.nombre)
                : fotos.otras.find(m => m.nombre === x.maquina && m.en_linea !== false)?.hilos.find(y => y.nombre === x.agente.nombre);
            if (!h) continue;
            const nuevo = { vivo: !!h.vivo, atencion: h.atencion ?? 'ninguna', operando: h.operando ?? null, rotacion: '' };
            if (nuevo.vivo === x.vivo && nuevo.atencion === x.atencion && JSON.stringify(nuevo.operando) === JSON.stringify(x.operando ?? null)) continue;
            Object.assign(x, nuevo); cambio = true;
        }
        return cambio;
    }

    /** Cambiaron los hilos de aquí o llegó la foto de otra máquina: si algún agente está en otra cosa, se ve. */
    alCambiarHilos(): void { if (this.conHilos() && this.t.pantalla === 'agentes') this.pintar(); }

    private de(clave: string) { return this.lista?.find(x => x.agente.clave === clave); }

    /** Encargarle algo: la ventana de la instrucción (web/instruccion.ts), solo a él, con sus skills. Queda como
     *  encargo:e-…, con su estado, y el resultado llega. */
    private async encargar(clave: string): Promise<void> {
        const x = this.de(clave);
        if (!x) return;
        const { abrir } = await import('../../web/instruccion');
        if (await abrir({ a: x.agente.nombre, solo: true })) await this.leer();
    }

    private async rotar(clave: string): Promise<void> {
        const x = this.de(clave);
        if (!x) return;
        const si = await ui.aviso(`¿Rotar la conversación de ${x.agente.nombre} ahora? Escribe su relevo, y la siguiente `
            + 'conversación empieza leyéndolo.', 'Rotar');
        if (si !== 'Rotar') return;
        const r = await cli.rotarAgente(x.agente.nombre, x.aqui ? '' : x.maquina);
        if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
        void ui.estado(`telar: ${r.datos.hecho ?? 'pedido'}`, 5000);
        await this.leer();
    }

    private async ir(clave: string): Promise<void> {
        const x = this.de(clave);
        if (!x) return;
        await ui.irAHilo(x.agente.nombre, false, x.aqui ? '' : x.maquina);
    }

    /** Archivar (cerrando su tab) los hilos vivos que abrió un agente: su conversación queda, y se retoman cuando
     *  haga falta. */
    private async archivarAbiertos(clave: string): Promise<void> {
        const x = this.de(clave);
        const vivos = (x?.abrio ?? []).filter(h => h.vivo && !h.archivado);
        if (!x || !vivos.length) return;
        const si = await ui.aviso(`¿Archivar los ${vivos.length} hilos que abrió ${x.agente.nombre}? ${vivos.map(h => `«${h.hilo}»`).join(', ')}. `
            + 'Se cierra su tab y queda su conversación, para retomarlos.', 'Archivar');
        if (si !== 'Archivar') return;
        let mal = 0;
        for (const h of vivos) {
            const r = await cli.hilo('archivar', h.hilo, undefined, ['--cerrar']);
            if (!r.ok) mal++;
        }
        void (mal ? ui.falla(`telar: ${mal} no se pudieron archivar`) : ui.estado(`telar: archivados ${vivos.length}`, 4000));
        await this.leer();
    }

    private async cancelar(valor: string): Promise<void> {
        const [direccion, texto] = valor.split('|');
        const si = await ui.aviso(`¿Cancelar ${direccion}? «${(texto ?? '').slice(0, 120)}»`, 'Cancelar el encargo', { destruye: true });
        if (si !== 'Cancelar el encargo') return;
        const r = await cli.accionObjeto(direccion, 'cancelar', { motivo: 'lo canceló su persona desde la página' });
        if (!r.datos) { void ui.falla(`telar: no se pudo: ${r.error ?? 'sin respuesta'}`); return; }
        void ui.estado(`telar: ${direccion} cancelado`, 4000);
        await this.leer();
    }

    private encargo(x: cli.JsonEstadoAgente, e: cli.JsonEncargoCorto): string {
        const direccion = `encargo:${e.id}${x.aqui ? '' : `@${x.maquina}`}`;
        const abierto = !['hecho', 'falló', 'cancelado'].includes(e.estado);
        const texto = (e.texto ?? '').split(/\s+/).join(' ');
        return `<div class="fila${abierto ? '' : ' dim'}"><a data-accion="encargo-ver" data-valor="${esc(direccion)}" title="abrir ${esc(direccion)}">${esc(e.estado)}</a>`
            + ` <span title="${esc(texto)}">${esc(texto.slice(0, 90))}</span>`
            + `<span class="der dim">${esc(e.de || '')}${e.creado ? ` · ${esc(fechaCorta(e.creado))}` : ''}`
            + (abierto ? ` · <a data-accion="encargo-cancelar" data-valor="${esc(`${direccion}|${texto}`)}" title="ya no hace falta">cancelar</a>` : '')
            + '</span></div>'
            + (!abierto && e.resultado ? `<div class="fila dim" style="padding-left:2ch">→ ${esc(e.resultado.slice(0, 160))}</div>` : '');
    }

    private abiertos(x: cli.JsonEstadoAgente): string {
        const abrio = x.abrio ?? [];
        if (!abrio.length) return '';
        const vivos = abrio.filter(h => h.vivo && !h.archivado);
        return `<div class="fila dim">abrió ${abrio.length}: ${abrio.map(h => `${h.vivo && !h.archivado ? I.lleno : I.punto} ${esc(h.hilo)}`).join(', ')}`
            + (vivos.length ? ` · <a data-accion="agente-archivar-abiertos" data-valor="${esc(x.agente.clave)}" title="cerrar sus tabs y guardar su conversación">archivar los ${vivos.length} vivos</a>` : '')
            + '</div>';
    }

    pintar(): void {
        const h: string[] = [`<div class="subcab"><b>Agentes</b><span class="der"><a data-accion="agentes-leer" title="volver a leer">${I.releer}</a></span></div>`];
        if (this.error) h.push(`<div class="fila falla">${esc(this.error)}</div>`);
        for (const p of this.problemas) h.push(`<div class="fila dim">${esc(p)}</div>`);
        if (!this.lista) h.push('<div class="fila dim">leyendo…</div>');
        // los del mundo puesto (web/mundo.ts, `seVeAgente`: lo suyo y lo sin clasificar; con ambos o en todo, todos, salvo
        // uno que pide esconderse fuera de su mundo; y uno que pide verse, siempre): los de otro no se nombran, solo se
        // cuentan, como en la barra
        const visibles = (this.lista ?? []).filter(x => mundo.seVeAgente({ clave: x.agente.clave, mundo: x.mundo }));
        for (const x of visibles) {
            const a = x.agente;
            // su carpeta está solo aquí y vive en otra máquina, donde no está: no se ofrece lo que va allá (encargar, ir a
            // su hilo); la línea dice qué pasa y qué hacer, y eliminarlo funciona aquí
            const solo = !!x.solo_aqui;
            const estado = solo ? `<span style="color: var(--atencion)" title="${esc(x.solo_aqui ?? '')}">${I.alerta} solo en esta máquina</span>`
                : x.sin_noticias ? 'sin noticias de su máquina' : x.vivo ? (ATENCION[x.atencion] ?? esc(x.atencion)) : 'sin sesión';
            const c = x.conversacion;
            const pct = c?.tope ? Math.min(100, Math.round((c.peso / c.tope) * 100)) : 0;
            h.push('<div class="item-pag">'
                + `<div class="fila"><b>${esc(a.icono ?? '')} ${esc(a.nombre)}</b><span class="dim"> · ${esc(PRESENCIA[a.presencia ?? 'a-pedido'] ?? '')}`
                + `${x.maquina && !solo ? ` · en ${esc(x.maquina)}` : ''}${a.publico ? ` · ${S.enLinea(S.publico())} público` : ''}</span>`
                + `<span class="der">${estado}</span></div>`
                + (solo ? `<div class="fila" style="color: var(--atencion); white-space: normal">${esc(x.solo_aqui ?? '')}</div>` : '')
                + (a.para ? `<div class="fila dim">${esc(a.para)}</div>` : '')
                + (c && c.peso ? `<div class="fila dim">conversación ${esc(mb(c.peso))}${c.tope ? ` de ${esc(mb(c.tope))} (${pct} %)` : ''}`
                    + `${operandoDeFicha(x) ? ` · <span style="color: var(--amarillo)" title="${esc(ayudaOperando(operandoDeFicha(x)!))}">${I.releer} ${esc(textoOperando(operandoDeFicha(x)!))}</span>` : ''}`
                    + `${x.relevo ? ` · último relevo ${esc(fechaCorta(x.relevo.cuando))}` : ''}</div>` : '')
                + '<div class="fila">'
                + (solo ? '' : `<a data-accion="agente-encargar" data-valor="${esc(a.clave)}">encargar</a>`
                    + ` · <a data-accion="agente-ir" data-valor="${esc(a.clave)}">ir a su hilo</a>`)
                + (x.vivo ? ` · <a data-accion="agente-rotar" data-valor="${esc(a.clave)}" title="que escriba su relevo y empiece otra conversación">rotar con relevo</a>` : '')
                // lo que destruye, en el de peligro de verdad: el botón con texto (componentes/boton.ts), una celda sola
                + `<span class="der">${boton({ texto: 'eliminar', accion: 'agente-eliminar', valor: a.clave, tono: 'peligro', icono: I.descartar,
                    ayuda: 'sus hilos al archivo y su carpeta aparte; no se borra nada' })}</span>`
                + '</div>'
                + this.abiertos(x)
                + x.encargos.map(e => this.encargo(x, e)).join('')
                + '</div>');
        }
        if (this.lista && !this.lista.length) h.push('<div class="fila dim">no hay agentes: [agentes] carpeta en la configuración</div>');
        const fuera = (this.lista?.length ?? 0) - visibles.length;
        if (fuera) h.push(`<div class="fila dim">${fuera === 1 ? 'uno más, de otro mundo' : `${fuera} más, de otros mundos`}: se ven con ese mundo puesto</div>`);
        if (this.eliminados.length) {
            h.push('<div class="subcab"><b>Eliminados</b><span class="dim"> · su carpeta, aparte; sus hilos, en el archivo</span></div>');
            for (const e of this.eliminados) {
                const donde = e.carpeta || `en ${e.maquina ?? 'otra máquina'}: el movimiento todavía no llega a esta`;
                h.push(`<div class="fila dim">${esc(e.nombre)} · ${esc(donde)}<span class="der">`
                    + `<a data-accion="agente-restaurar" data-valor="${esc(e.clave)}">${I.desarchivar} traer de vuelta</a></span></div>`);
            }
        }
        this.t.pintar(h);
    }
}
