// El interlocutor de un mundo (`[mundos.<n>] interlocutor`): el agente residente con que la persona habla en él, y la dirección que
// lo abre, `interlocutor:` (o `interlocutor:trabajo`). En el teléfono se llega a él desde la pantalla de mundos
// (web/partida.ts). Es otro nombre de su hilo; telar resuelve la misma dirección fuera de la página
// (telar.mundos.interlocutor), donde no se sabe qué mundo está puesto.
//
// Aquí se decide, sin tocar la página (lo prueba `npm run prueba:interlocutor`): de quién se trata y qué se muestra.
// Lo usa navegador/app.ts.

import type { Mundo } from '../componentes/modos-mundos';
import { abiertoEn, type FotoMaquina, type HiloAqui } from './donde-vive';

type Agente = { clave: string; nombre: string };
export interface Interlocutor { mundo: string; clave: string; nombre: string }
const con = (mundos: readonly Mundo[]) => mundos.filter(m => m.interlocutor);
const deAgentes = (agentes: readonly Agente[], clave: string) => agentes.find(a => a.clave === `agente:${clave}`);

/** Con quién se habla. `pedido`, el mundo que dice la dirección; sin decirlo, el puesto; con ambos, el que rige por horario
 *  (`rige`) o, si ese no tiene, el primero que tenga. Si no hay, una frase que dice qué falta. */
export function elegir(mundos: readonly Mundo[], agentes: readonly Agente[], o: { pedido?: string; puesto: string; rige: string }): Interlocutor | string {
    if (!mundos.length) return 'no hay mundos declarados, así que ninguno tiene interlocutor';
    const m = o.pedido ? mundos.find(x => x.clave === o.pedido)
        : mundos.find(x => x.clave === o.puesto) ?? con(mundos).find(x => x.clave === o.rige) ?? con(mundos)[0];
    if (!m) return o.pedido ? `no hay un mundo «${o.pedido}»` : 'ningún mundo tiene interlocutor: se elige en ⚙ mundos';
    if (!m.interlocutor) return `«${m.nombre}» no tiene interlocutor: se elige en ⚙ mundos`;
    const a = deAgentes(agentes, m.interlocutor);
    return a ? { mundo: m.clave, clave: m.interlocutor, nombre: a.nombre }
        : `el interlocutor de «${m.nombre}» es «${m.interlocutor}», y no hay un agente que se llame así: se cambia en ⚙ mundos`;
}

/** Lo que se muestra de él (`mostrar`): su hilo de aquí, si está abierto; el de otra máquina, si lo está allá; el de aquí
 *  cerrado (su conversación, con «retomar»); y si nunca tuvo uno, el agente. */
export function queMostrar(q: Interlocutor, hilos: readonly HiloAqui[], otras: readonly FotoMaquina[]): string {
    const suyo = hilos.find(h => h.nombre === q.nombre);
    if (suyo?.vivo && !suyo.archivado) return q.nombre;
    const [alla] = abiertoEn(q.nombre, otras);
    return alla ? `rem:${alla}:${q.nombre}` : suyo ? q.nombre : `obj:agente:${q.clave}`;
}
