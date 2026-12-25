// De qué carpetas salen los hilos de la lista (`[hilos] directorios`), y cuántos se abren al tejer la sesión. Una fila por
// carpeta, en el orden en que se abren; el «+» agrega una y el ⋯ la cambia, la mueve o la quita. Sin ninguna, las unidades
// del perfil. Se guarda con `telar config --directorios`; después de agregar una se ofrece abrir los hilos que falten (cada
// uno arranca su agente).

import * as cli from '../../../cli';
import { nuevo } from '../../../componentes/acciones';
import { item, type Accion } from '../../../componentes/item';
import { modelo } from '../../../modelo';
import { C, I } from '../../../web/iconos';
import * as ui from '../../../web/ui';
import type { MensajeDia } from '../vista';
import { porque } from './campos-config';
import { grupo } from './grupos';
import { falla, LEYENDO, nota, type FabricaSeccion } from './seccion';

export const carpetas: FabricaSeccion = ctx => {
    let aviso = '';
    const ahora = (): string[] => ctx.config()?.hilos.directorios ?? [];

    const guardar = async (dirs: string[]): Promise<boolean> => {
        const r = await cli.directoriosHilos(dirs.join(', '));
        aviso = porque(r, 'no pude guardar las carpetas');
        await ctx.releerConfig();
        seccion.pintar();
        return r.ok;
    };

    const pedir = async (titulo: string, valor = ''): Promise<string | undefined> => (await ui.campo({
        titulo, valor, ayuda: 'relativa a la raíz del repositorio: cada carpeta que tenga adentro es un hilo', placeholder: 'operacion/proyectos',
        validar: t => !t.trim() ? 'falta la carpeta' : t.includes(',') ? 'de a una, sin comas' : t.trim() !== valor && ahora().includes(t.trim()) ? 'ya está en la lista' : undefined,
    }))?.trim();

    /** Cada hilo abre un agente: se ofrece, no se hace. */
    const ofrecerAbrir = async (): Promise<void> => {
        const si = await ui.info('Carpeta guardada. ¿Abrir ahora los hilos que falten? Cada uno arranca su agente.', 'Abrir ahora');
        if (si !== 'Abrir ahora') return;
        const t = await cli.tejer(true);
        if (!t.ok) void ui.aviso(`telar: ${porque(t, 'no pude abrirlos')}`);
        await modelo.sondear();
    };

    const poner = async (i: number, valor: string | undefined): Promise<void> => {
        if (!valor || valor === ahora()[i]) return;
        const dirs = [...ahora()];
        dirs[i] = valor;
        if (await guardar(dirs)) await ofrecerAbrir();
    };
    const mover = async (i: number, d: number): Promise<void> => {
        const dirs = [...ahora()], j = i + d;
        if (j < 0 || j >= dirs.length) return;
        [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
        await guardar(dirs);
    };
    const quitar = async (i: number): Promise<void> => {
        const dirs = ahora();
        const si = await ui.aviso(`¿Quitar «${dirs[i]}» de las carpetas?`, 'Quitar', { destruye: true,
            detalle: dirs.length === 1 ? 'Sin ninguna, los hilos salen de las unidades del perfil. Ningún archivo cambia.' : 'Sus hilos dejan de abrirse solos. Ningún archivo cambia.' });
        if (si === 'Quitar') await guardar(dirs.filter((_, k) => k !== i));
    };

    const seccion = {
        clave: 'hilos',
        nombre: 'hilos',
        ayuda: 'de qué carpetas salen los de la lista',
        abrir: async () => seccion.pintar(),
        pintar(): void {
            const hc = ctx.config()?.hilos;
            if (!hc) { ctx.pintar([LEYENDO]); return; }
            const dirs = hc.directorios;
            const hacer = (accion: string, i: number, icono: string, ayuda: string): Accion => ({ accion, icono, ayuda, datos: { valor: String(i) } });
            ctx.pintar([...falla(aviso), grupo({ clave: 'hilos:carpetas', titulo: 'carpetas', cuenta: dirs.length, ayuda: 'en el orden en que se abren sus hilos',
                nuevo: nuevo({ accion: 'dir-nueva' }, 'una carpeta más'),
                filas: () => dirs.map((d, i) => item({ titulo: d, inicio: [{ icono: I.carpeta, tono: 'tenue' }], accion: 'dir-cambiar', datos: { valor: String(i) }, ayuda: 'clic: cambiarla',
                    acciones: [...i > 0 ? [hacer('dir-subir', i, I.subir, 'un lugar antes')] : [], ...i < dirs.length - 1 ? [hacer('dir-bajar', i, I.bajar, 'un lugar después')] : []],
                    menu: hacer('dir-menu', i, I.menu, 'cambiarla, moverla o quitarla') })).join(''),
                vacia: { titulo: 'las unidades del perfil, en su orden', inicio: [null], apagada: true } }),
            nota(`Al tejer la sesión se abren hasta ${hc.tope}, repartidos por turnos: uno de cada carpeta. Los archivados no se reabren solos: `
                + `<span class="i">${I.archivar}</span> en la lista archiva uno y guarda su conversación, <span class="i">${I.retomar}</span> lo retoma.`)]);
        },
        async accion(accion: string, valor: string, m?: MensajeDia): Promise<boolean> {
            if (!accion.startsWith('dir-')) return false;
            const dirs = ahora(), i = Number(valor);
            if (accion === 'dir-nueva') { await poner(dirs.length, await pedir('una carpeta más')); return true; }
            if (!dirs[i]) return true;
            const cambiar = async () => poner(i, await pedir('cambiar la carpeta', dirs[i]));
            if (accion === 'dir-cambiar') await cambiar();
            else if (accion === 'dir-subir') await mover(i, -1);
            else if (accion === 'dir-bajar') await mover(i, 1);
            else {
                const e = await ui.menu([
                    { label: 'cambiarla', icono: I.editar, color: C.cambiar, hacer: cambiar },
                    ...i > 0 ? [{ label: 'un lugar antes', icono: I.subir, color: C.cambiar, hacer: () => mover(i, -1) }] : [],
                    ...i < dirs.length - 1 ? [{ label: 'un lugar después', icono: I.bajar, color: C.cambiar, hacer: () => mover(i, 1) }] : [],
                    { label: 'quitarla', icono: I.descartar, color: C.quitar, hacer: () => quitar(i) },
                ], m?.donde, dirs[i]);
                await e?.hacer();
            }
            return true;
        },
    };
    return seccion;
};
