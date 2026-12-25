// De dónde sale la agenda: Google Workspace (gws), una dirección iCal o ninguno; cuál está en uso y si responde.
// Se cambia con `telar config --calendario` (por la API); conectar uno iCal lo pide la orden telar.conectarCalendario.

import * as cli from '../../../cli';
import { marcaUna } from '../../../componentes/elegir-una';
import { item } from '../../../componentes/item';
import { esc } from '../../../estilo';
import { I } from '../../../web/iconos';
import * as ui from '../../../web/ui';
import { olvidarDia } from '../dia';
import { porque } from './campos-config';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';

export const calendario: FabricaSeccion = ctx => {
    let aviso = '';

    const elegir = async (valor: string) => {
        if (valor === 'ics') {
            await ui.orden('telar.conectarCalendario');
        } else {
            const r = await cli.elegirCalendario(valor);
            if (!r.ok) { aviso = porque(r, 'no pude cambiar el calendario'); seccion.pintar(); return; }
        }
        aviso = '';
        olvidarDia();
        await ctx.releerConfig();
        await ctx.dashboard.actualizar(true);
        seccion.pintar();
    };

    const seccion = {
        clave: 'calendario',
        nombre: 'calendario',
        ayuda: 'de dónde sale la agenda',
        abrir: async () => seccion.pintar(),
        pintar(): void {
            const c = ctx.config()?.calendario;
            if (!c) { ctx.pintar([LEYENDO]); return; }
            const dia = ctx.dashboard.dia();
            const mal = dia?.fallas.find(f => f.startsWith('calendario'));
            const estado = c.tipo === 'ninguno' ? '' : mal ? `no responde: ${mal.split(': ').pop()}` : dia?.agenda ? 'funcionando' : 'todavía sin consultar';
            /** Una fuente: su círculo, lo que es y, si rige, cómo anda; debajo, lo que hay que saber de ella. */
            const opcion = (tipo: string, titulo: string, que: string, notas: string[]): string => {
                const rige = c.tipo === tipo;
                return item({ titulo, inicio: [marcaUna(rige)], sufijo: [{ texto: que, tono: 'tenue' }], ayuda: rige ? 'la que se usa' : 'clic: usar esta',
                    ...rige ? { clases: ['rige'], ...estado ? { meta: { texto: estado, ...mal ? { tono: 'peligro' as const } : {} } } : {} } : { accion: 'calendario', datos: { valor: tipo } },
                    ...rige && tipo === 'ics' ? { fijas: [{ accion: 'calendario', icono: I.editar, ayuda: 'cambiar la dirección', datos: { valor: tipo } }] } : {},
                }) + notas.map(nota).join('');
            };
            ctx.pintar([...falla(aviso),
                opcion('gws', 'Google Workspace', 'con la CLI gws y la cuenta que tenga conectada', [
                    !c.gws ? 'No está instalada en esta máquina.'
                        : c.gws_conectado ? `Conectada como ${esc(c.gws_cuenta || 'una cuenta')}. Sirve aunque el administrador del dominio haya desactivado iCal.`
                        : 'Instalada, pero sin sesión: corre <code>gws auth login</code> en una terminal.']),
                opcion('ics', 'iCal', 'la dirección de un calendario, en formato .ics', [
                    ...(c.tipo === 'ics' && c.fuente ? [`Guardada: <code>${esc(c.fuente)}</code>. La parte secreta no se muestra.`]
                        : ['En Google Calendar está en Configuración › tu calendario › «Dirección secreta en formato iCal».']),
                    ...(c.tipo === 'ics' && c.publica ? ['<span class="tono-peligro">Es la dirección pública: solo funciona si el calendario está publicado para todo '
                        + 'internet. Usa la secreta.</span>'] : [])]),
                ...c.tipo === 'comando' ? [opcion('comando', 'un comando', 'el de la configuración de esta máquina', [])] : [],
                opcion('ninguno', 'ninguno', 'el dashboard no muestra agenda', []),
            ]);
        },
        async accion(accion: string, valor: string): Promise<boolean> {
            if (accion !== 'calendario') return false;
            await elegir(valor);
            return true;
        },
    };
    return seccion;
};
