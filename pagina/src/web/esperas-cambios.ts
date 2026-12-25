// Lo que espera a la persona (`GET /esperas`: Táctica y la pestaña «decisiones») se relee cuando sube el número de una
// colección de la que sale (web/cambios.ts), sin esperar el reloj de Táctica (RELEER_ESPERAS). Sin DOM al cargar: lo
// prueba `npm run prueba:esperas-cambios`.

import * as cambios from './cambios';

/** Las colecciones de lo que espera que se leen de archivos de esta máquina: las decisiones. Una que escribió otra máquina
 *  llega aquí con un pull, que numera `preguntas` aquí (telar.repos_al_dia, al aviso): con ese número se relee, no con
 *  el de allá (`preguntas@servidor`), que llega antes que el archivo. */
export const DE_LAS_ESPERAS: readonly string[] = ['preguntas'];

/** Seguir esas colecciones: `leido`, los números con que se leyó lo que espera (la cabecera de `GET /esperas`; undefined
 *  hasta leerlo); `leer`, releerlo. Devuelve cómo dejar de seguirlas. */
export function seguirEsperas(leido: () => cambios.Numeros | undefined, leer: () => Promise<unknown>): () => void {
    const dejar = DE_LAS_ESPERAS.map(coleccion => cambios.seguir({ coleccion, soloAqui: true, leido, leer }));
    return () => { for (const d of dejar) d(); };
}
