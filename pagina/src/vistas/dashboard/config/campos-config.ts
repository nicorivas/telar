// Los campos de una sección de ⚙: un valor de la configuración que se cambia donde se ve, con el campo editable de la casa
// (componentes/campo-editable.ts; web/campos.ts). Quien arma la sección declara cada uno: de qué tipo es, qué vale ahora y
// cómo se guarda (la misma orden de siempre). De aquí salen el valor nuevo a la vista mientras se guarda, «cambiado ·
// deshacer» y el porqué si no se pudo.

import type { Editable } from '../../../componentes/campo-editable';
import * as campos from '../../../web/campos';
import * as ui from '../../../web/ui';

export interface CampoConfig {
    editable: Omit<Editable, 'valor'>;
    /** lo que vale ahora, según lo leído */
    valor(): string;
    /** guardarlo y releer; '' si quedó, o por qué no */
    guardar(valor: string): Promise<string>;
}

export interface CamposConfig {
    /** los campos que hay ahora, en la grilla que comparten */
    filas(claves: string[]): string;
    /** antes de dibujarlos: es la pantalla que los muestra */
    usar(): void;
    /** después de dibujarlos: el cursor vuelve a donde se escribía */
    enfocar(): void;
    /** abrir el editor de uno, o ponerle un valor (volver al de fábrica) */
    editar(clave: string): Promise<void>;
    poner(clave: string, valor: string): Promise<void>;
}

export function camposDeConfig(o: { direccion: string; titulo: string; declarados(): Record<string, CampoConfig>; seVe(): boolean; pintar(): void }): CamposConfig {
    /** lo que se acaba de cambiar, mientras se guarda */
    const puestos = new Map<string, string>();
    const superficie: campos.Superficie = {
        objeto: d => d !== o.direccion ? undefined : { direccion: d, titulo: o.titulo, version: '',
            editables: Object.fromEntries(Object.entries(o.declarados()).map(([k, c]) => [k, { ...c.editable, valor: puestos.get(k) ?? c.valor() }])) },
        // guardado (viene con su versión) o de vuelta a lo de antes: manda lo leído
        poner: (_d, clave, valor, version) => {
            if (version !== undefined || valor === o.declarados()[clave]?.valor()) puestos.delete(clave); else puestos.set(clave, valor);
        },
        repintar: () => { if (o.seVe()) o.pintar(); },
    };
    const guardar: campos.Guardar = async (direccion, campo, valor) => {
        const c = o.declarados()[campo];
        if (!c) return { error: 'ese campo ya no está' };
        const antes = c.valor();
        const problema = await c.guardar(valor);
        if (problema) return { error: problema };
        return { datos: { direccion, campo, valor: o.declarados()[campo]?.valor() ?? valor, antes, version: '', cambio: true, deshecho: false, subir: true, espera: 0, archivo: '' } };
    };
    return {
        filas: claves => campos.detalle(o.direccion, claves),
        usar: () => campos.usar(superficie, { guardar, avisar: t => ui.estado(`telar: ${t}`, 6000),
            menu: async (c, valor, junto, titulo, yo) => (await import('../../../web/campos-menu')).elegirValor(c, valor, junto, titulo, yo) }),
        enfocar: () => campos.enfocarEscrito(),
        editar: clave => campos.editar(o.direccion, clave, 'fila'),
        poner: (clave, valor) => campos.guardar(o.direccion, clave, valor, 'fila'),
    };
}

/** Cómo le fue a una orden de `telar config`: '' si quedó, o la última línea de lo que dijo. */
export const porque = (r: { ok: boolean; err: string }, siNo: string): string => r.ok ? '' : r.err.trim().split('\n').pop() || siNo;
