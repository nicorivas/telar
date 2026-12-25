// Lo que se le dice al agente al abrir un proyecto de la lista (⚙ proyectos › agente; `[agente] proyecto`, que guarda `telar
// config --proyecto`): un texto que se cambia donde se ve (web/campos.ts), con sus marcadores abajo. Vacío, vuelve al de fábrica.
// Es de esta máquina, no de la raíz: depende de las skills que tenga su agente.

import * as cli from '../../../cli';
import { item } from '../../../componentes/item';
import { I } from '../../../web/iconos';
import { camposDeConfig, porque } from './campos-config';
import { grupo } from './grupos';
import type { FabricaParte } from './proyectos';
import { LEYENDO } from './seccion';

const MARCADORES: [string, string][] = [['{nombre}', 'cómo se llama el proyecto'], ['{ruta}', 'su carpeta, desde la raíz'], ['{carpeta}', 'el nombre de su carpeta'],
    ['{documento}', 'el documento que lo describe (su README)']];

export const agenteDeProyectos: FabricaParte = ctx => {
    const campos = camposDeConfig({
        direccion: 'config:agente', titulo: 'al abrir un proyecto', seVe: () => ctx.seVe('agente'), pintar: () => parte.pintar(),
        declarados: () => ({ proyecto: { editable: { tipo: 'texto', nombre: 'se le dice', vacio: 'el de fábrica' }, valor: () => ctx.config()?.agente.proyecto ?? '',
            guardar: async texto => { const r = await cli.plantillaProyecto(texto); await ctx.releerConfig(); return porque(r, 'no pude guardar el mensaje'); } } }),
    });

    const parte = {
        clave: 'agente',
        nombre: 'agente',
        icono: I.agente,
        ayuda: 'qué se le escribe al agente en el hilo que se abre al elegir un proyecto de la lista; es de esta máquina',
        abrir: async () => parte.pintar(),
        pintar(): void {
            const a = ctx.config()?.agente;
            if (!a) { ctx.pintar([LEYENDO]); return; }
            campos.usar();
            ctx.pintar([
                grupo({ clave: 'proyectos:agente', titulo: 'al abrir un proyecto', ayuda: 'se abre un hilo con el nombre de la carpeta, vinculado a ella, y se le escribe esto al agente',
                    acciones: a.proyecto !== a.proyecto_por_defecto ? [{ accion: 'agente-fabrica', icono: I.deshacer, ayuda: `volver al de fábrica: ${a.proyecto_por_defecto}` }] : [],
                    filas: () => campos.filas(['proyecto'])
                        + MARCADORES.map(([m, que]) => item({ titulo: m, inicio: [null], sufijo: [{ texto: que, tono: 'tenue' }], apagada: true, ayuda: `en el texto, ${m} es ${que}` })).join('') }),
            ]);
            campos.enfocar();
        },
        async accion(nombre: string): Promise<boolean> {
            if (nombre !== 'agente-fabrica') return false;
            await campos.poner('proyecto', '');
            return true;
        },
    };
    return parte;
};
