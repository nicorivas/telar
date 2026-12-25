// Con qué se abren los hilos y los agentes (el motor) y qué se le dice al agente al pinchar una reunión (`[agente] reunion`):
// un texto que se cambia donde se ve, con sus marcadores abajo; vacío, vuelve al de fábrica. Se guarda con `telar config --reunion`. Lo que se le dice al abrir un proyecto está en
// ⚙ proyectos › agente (proyectos-agente.ts).

import * as cli from '../../../cli';
import { elegirUna } from '../../../componentes/elegir-una';
import { item } from '../../../componentes/item';
import { secciones } from '../../../componentes/seccion';
import { I } from '../../../web/iconos';
import { camposDeConfig, porque } from './campos-config';
import { grupo } from './grupos';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';

const MARCADORES: [string, string][] = [['{titulo}', 'el título de la reunión'], ['{hora}', 'a qué hora parte'], ['{fecha}', 'su día'], ['{enlace}', 'la videollamada'],
    ['{proyecto}', 'la carpeta que comparte palabras con el título; sin ninguna, la cola «· proyecto:» se quita']];

export const agente: FabricaSeccion = ctx => {
    let aviso = '';

    const campos = camposDeConfig({
        direccion: 'config:reunion', titulo: 'al pinchar una reunión', seVe: () => ctx.seVe('agente'), pintar: () => seccion.pintar(),
        declarados: () => ({ reunion: { editable: { tipo: 'texto', nombre: 'se le dice', vacio: 'el de fábrica' }, valor: () => ctx.config()?.agente.reunion ?? '',
            guardar: async texto => { const r = await cli.plantillaReunion(texto); await ctx.releerConfig(); return porque(r, 'no pude guardar el mensaje'); } } }),
    });

    const seccion = {
        clave: 'agente',
        nombre: 'agente',
        ayuda: 'con qué se abren los hilos y los agentes (el motor), y qué se le dice al pinchar una reunión',
        abrir: async () => seccion.pintar(),
        pintar(): void {
            const a = ctx.config()?.agente;
            if (!a) { ctx.pintar([...falla(aviso), LEYENDO]); return; }
            campos.usar();
            const propia = a.reunion !== a.reunion_por_defecto;
            ctx.pintar([...falla(aviso), secciones([
                grupo({ clave: 'agente:motor', titulo: 'motor', ayuda: 'con qué se abren los hilos y los agentes', filas: () =>
                    elegirUna({ nombre: 'motor', elegida: a.nombre || 'ninguno', accion: 'motor', opciones: [{ valor: 'claude-code', texto: 'claude-code' },
                        { valor: 'ninguno', texto: 'ninguno', ayuda: 'los hilos quedan con una shell y los agentes no se abren' }] })
                    + (a.nombre ? '' : falla('Sin motor, los hilos quedan con una shell y los agentes no se abren.').join(''))
                    + nota('Al elegirlo, los agentes que están para siempre se abren solos. A uno que quedó en una shell, ⋯ › abrir el agente lo abre ahí.') }),
                grupo({ clave: 'agente:reunion', titulo: 'al pinchar una reunión', ayuda: 'se abre un tab con su hora y su nombre, y se le escribe esto al agente',
                    acciones: propia ? [{ accion: 'reunion-fabrica', icono: I.deshacer, ayuda: `volver al de fábrica: ${a.reunion_por_defecto}` }] : [],
                    filas: () => campos.filas(['reunion'])
                        + MARCADORES.map(([m, que]) => item({ titulo: m, inicio: [null], sufijo: [{ texto: que, tono: 'tenue' }], apagada: true, ayuda: `en el texto, ${m} es ${que}` })).join('')
                        + (propia ? '' : nota('Es el de fábrica: supone la skill <code>/preparar-reunion</code> instalada en Claude Code.')) }),
            ])]);
            campos.enfocar();
        },
        async accion(accion: string, valor: string): Promise<boolean> {
            if (accion === 'reunion-fabrica') { await campos.poner('reunion', ''); return true; }
            if (accion !== 'motor') return false;
            if (valor === (ctx.config()?.agente.nombre || 'ninguno')) return true;
            aviso = porque(await cli.motorAgentes(valor), 'no pude guardar el motor');
            await ctx.releerConfig();
            seccion.pintar();
            return true;
        },
    };
    return seccion;
};
