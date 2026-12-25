// Lo que se dicen los agentes de los hilos por el bus (`telar mensaje --registro`): lo más nuevo arriba, y lo
// retenido (un freno cortó su cadena: telar.cadenas), que la persona puede soltar. Solo con más de una
// máquina: sin bus no hay registro.

import * as cli from '../../../cli';
import { item } from '../../../componentes/item';
import { secciones } from '../../../componentes/seccion';
import * as senales from '../../../componentes/senales';
import { esc, fechaCorta } from '../../../estilo';
import { modelo } from '../../../modelo';
import * as ui from '../../../web/ui';
import { grupo } from './grupos';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';
import { I } from '../../../web/iconos';

export const agentes: FabricaSeccion = ctx => {
    let lista: cli.JsonMensajeBus[] | undefined;
    let error = '';
    /** los que se ven enteros */
    const abiertos = new Set<string>();

    const recibir = (r: cli.Respuesta<{ mensajes: cli.JsonMensajeBus[] }>, dice: string) => {
        lista = r.datos?.mensajes ?? lista;
        error = dice;
        if (ctx.seVe('agentes')) seccion.pintar();
    };
    /** Releer porque la persona lo pidió: lo que no se pudo se dice siempre. */
    const releer = async () => {
        const r = await cli.mensajesBus();
        recibir(r, r.datos ? '' : r.error ?? 'no pude leer el registro del bus');
    };

    const soltar = async (id: string) => {
        // con el verbo de siempre (`telar contestar mensaje:<id> soltar`)
        const r = await cli.contestar(`mensaje:${id}`, { opcion: 'soltar' });
        if (!r.datos) { void ui.falla(`telar: no se soltó: ${r.error ?? 'sin respuesta'}`); return; }
        void ui.estado(`telar: ${r.datos.dice || 'soltado'}`, 4000);
        await releer();
    };

    /** Un mensaje: de quién a quién y cómo empieza; un clic lo muestra entero. El retenido dice por qué, y se suelta ahí. */
    const fila = (m: cli.JsonMensajeBus, retenido: boolean) => {
        const abierto = abiertos.has(m.id);
        return item({ titulo: `${m.de} → ${m.para}`, inicio: [retenido ? senales.atencion('espera', false, 'retenido: no se entregó') : null],
            sufijo: [{ texto: m.tipo, tono: 'tenue' }, ...abierto ? [] : [{ texto: m.texto.split(/\s+/).join(' ').slice(0, 140), tono: 'tenue' as const }]],
            meta: { texto: fechaCorta(m.creado), ...m.saltos ? { ayuda: `mensaje ${m.saltos} de su cadena` } : {} },
            fijas: retenido ? [{ accion: 'soltar-msg', icono: I.enviar, ayuda: 'soltarlo: reanuda su cadena', datos: { valor: m.id } }] : [],
            accion: 'ver-msg', datos: { valor: m.id }, ayuda: `${m.de} → ${m.para} · ${m.tipo} · clic: ${abierto ? 'acortar' : 'el texto entero'}` })
            + (retenido && m.motivo ? falla(m.motivo).join('') : '')
            + (abierto ? `<p class="config-nota config-log">${esc(m.texto)}</p>` : '');
    };

    const seccion = {
        clave: 'agentes',
        nombre: 'mensajes',
        ayuda: 'lo que se dicen los hilos por el bus, y lo retenido (los agentes residentes: en AGENTES, en la barra)',
        visible: () => modelo.hayBus,
        abrir: async () => {
            seccion.pintar();
            await cli.insistir(() => cli.mensajesBus(), () => ctx.seVe('agentes'), r => recibir(r, cli.motivo(r, 'no pude leer el registro del bus')));
        },
        pintar(): void {
            if (!lista) { ctx.pintar([...falla(error), ...error ? [] : [LEYENDO]]); return; }
            const soltados = new Set(lista.filter(m => m.estado !== 'retenido').map(m => m.id));
            const retenidos = lista.filter(m => m.estado === 'retenido' && !soltados.has(m.id));
            const mandados = [...lista].reverse().filter(m => m.estado !== 'retenido');
            ctx.pintar([...falla(error), secciones([
                retenidos.length ? grupo({ clave: 'mensajes:retenidos', titulo: 'retenidos', cuenta: retenidos.length,
                    ayuda: 'los que telar no mandó (sin avance, una cadena muy larga, demasiados en una hora): la retoma quien la empezó, o la reanudas tú',
                    filas: () => retenidos.map(m => fila(m, true)).join('') }) : '',
                grupo({ clave: 'mensajes:ultimos', titulo: 'los últimos', cuenta: mandados.length, ayuda: 'lo que se dijeron los hilos, lo más nuevo arriba',
                    acciones: [{ accion: 'agentes-leer', icono: I.releer, ayuda: 'volver a leer' }],
                    filas: () => mandados.map(m => fila(m, false)).join('') || nota('Nada todavía.') }),
            ])]);
        },
        async accion(accion: string, valor: string): Promise<boolean> {
            switch (accion) {
                case 'agentes-leer': await releer(); return true;
                case 'soltar-msg': if (valor) await soltar(valor); return true;
                case 'ver-msg':
                    if (valor) { if (abiertos.has(valor)) abiertos.delete(valor); else abiertos.add(valor); seccion.pintar(); }
                    return true;
            }
            return false;
        },
    };
    return seccion;
};
