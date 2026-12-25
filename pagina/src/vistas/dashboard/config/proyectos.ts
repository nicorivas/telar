// ⚙ proyectos: todo lo que se decide de la pantalla de proyectos, en un solo lugar y en pestañas. Cada pestaña es una sección
// como las del menú (seccion.ts), en su archivo: qué tipos hay (proyectos-tipos.ts), qué columnas se ven y por qué se agrupa,
// qué filtros tiene su barra (las dos, proyectos-listas.ts), qué campos tiene cada carpeta (proyectos-campos.ts) y qué
// se le dice al agente al abrir uno (proyectos-agente.ts). Se entra a una con su dirección: `proyectos:filtros`.
//
// Las columnas, la agrupación y los filtros también se eligen en la pantalla misma, mirando la lista (los íconos de su barra):
// es lo mismo, con las mismas funciones (elegir-lista.ts). Los mundos no están aquí: rigen también los hilos, los agentes, las
// tareas y el calendario (⚙ mundos).

import { pestanas } from '../../../componentes/pestanas';
import { agenteDeProyectos } from './proyectos-agente';
import { camposDeProyectos } from './proyectos-campos';
import { columnasDeProyectos, filtrosDeProyectos } from './proyectos-listas';
import { tiposDeProyectos } from './proyectos-tipos';
import type { FabricaSeccion, Seccion } from './seccion';

/** Una pestaña: una sección, con su ícono y lo que se pone al final de la fila de pestañas (el «+» de crear). */
export interface Parte extends Seccion { readonly icono: string; fin?(): string }
export type FabricaParte = (ctx: Parameters<FabricaSeccion>[0]) => Parte;

const PARTES: FabricaParte[] = [tiposDeProyectos, columnasDeProyectos, filtrosDeProyectos, camposDeProyectos, agenteDeProyectos];

export const proyectosSeccion: FabricaSeccion = ctx => {
    const partes = PARTES.map(f => f({ ...ctx, config: () => ctx.config(), dashboard: ctx.dashboard,
        seVe: clave => ctx.seVe('proyectos') && actual().clave === clave,
        pintar: cuerpo => ctx.pintar([fila(), ...cuerpo]) }));
    let elegida = partes[0].clave;
    const actual = (): Parte => partes.find(p => p.clave === elegida) ?? partes[0];
    const fila = (): string => pestanas({ nombre: 'lo de proyectos', accion: 'config', activa: `proyectos:${actual().clave}`, clases: ['config-partes'],
        pestanas: partes.map(p => ({ valor: `proyectos:${p.clave}`, nombre: p.nombre, icono: p.icono, ayuda: p.ayuda })), fin: actual().fin?.() });
    return {
        clave: 'proyectos',
        nombre: 'proyectos',
        ayuda: 'la pantalla de proyectos: sus tipos, lo que muestra cada lista, sus campos y lo que se le dice al agente',
        partes: () => partes.map(p => ({ clave: p.clave, nombre: p.nombre, ayuda: p.ayuda })),
        async abrir(sub?: string): Promise<void> {
            if (sub && partes.some(p => p.clave === sub)) elegida = sub;
            await actual().abrir();
        },
        pintar: () => actual().pintar(),
        accion: async (accion, valor, m) => (await actual().accion?.(accion, valor, m)) ?? false,
    };
};
