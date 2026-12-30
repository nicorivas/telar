// Lo que no subió de un campo cambiado (telar.campos, docs/propuestas/campos-editables.md): el commit de ese archivo se
// hizo al cerrarse la ventana de deshacer, y al subirlo chocó con lo de arriba (otro cambió la misma línea), falló o
// tuvo que apartar lo ajeno. El commit queda en la máquina donde se cambió, y la franja de avisos (web/avisos.ts) lo dice
// hasta que la persona lo da por visto (lo arregla a mano, o con /sincronizar): «no subió: faro/README.md choca con lo de
// arriba · ver». Ver abre el archivo en el visor.
//
// `avisosDeSubidas` arma los avisos sin DOM ni red (lo prueba `npm run prueba:campos`); `vigilar` los lee
// (GET /campos/subidas) al cargar, con cada aviso «campos» de `/eventos` (web/cambios.ts), si la página se ve.

import * as cli from '../cli';
import * as avisos from './avisos';
import { C, I } from './iconos';
import * as repos from './repos-al-dia';
import * as cambios from './cambios';
import * as ui from './ui';

const QUE: Record<string, string> = {
    choque: 'choca con lo de arriba',
    fallo: 'falló al subir',
    apartado: 'tuvo que apartar lo de otros',
    'sin-arriba': 'no tiene rama de arriba',
};

/** Los avisos de la franja, uno por archivo que no subió. `abrir` recibe su ruta; `marcar`, el archivo, para darlo por
 *  visto; `sincronizar`, el atajo que junta y sube, si la configuración tiene uno. */
export function avisosDeSubidas(lista: readonly cli.JsonSubidaCampo[], abrir: (ruta: string) => void,
                                marcar: (archivo: string) => void = () => {},
                                sincronizar?: { nombre: string; hacer: () => void }): avisos.Aviso[] {
    return lista.map(s => {
        const desde = Date.parse(s.cuando);
        return {
            clave: `campos:${s.archivo}`, nivel: 'falla' as const, icono: I.alerta, conConexion: true, cuando: 'hace' as const,
            desde: Number.isNaN(desde) ? undefined : desde,
            texto: `no subió: ${s.relativa} ${QUE[s.estado] ?? s.estado}`,
            datos: [...avisos.datoError(s.detalle), { icono: I.git, texto: 'commiteado en esta máquina', ayuda: 'el cambio no se perdió: falta juntarlo con lo de arriba y subirlo' }],
            ir: { texto: 'ver', icono: I.ver, ayuda: 'abrir el archivo', hacer: () => abrir(s.archivo) },
            acciones: [
                ...(sincronizar ? [{ ...repos.botonSincronizar(sincronizar.nombre), hacer: sincronizar.hacer }] : []),
                { id: 'visto', texto: 'visto', icono: I.hecha, color: C.hecho, cierra: true, ayuda: 'ya lo arreglé: deja de salir', hacer: () => marcar(s.archivo) },
            ],
        };
    });
}

let leyendo: Promise<void> | null = null;
let leido: cambios.Numeros | undefined;
let ultimas: cli.JsonSubidaCampo[] | undefined;

function pintar(): void {
    if (!ultimas) return;
    const atajo = repos.atajo();
    avisos.soloEstos('campos:', avisosDeSubidas(ultimas, ruta => void ui.abrirArchivo(ruta), marcar,
        atajo ? { nombre: atajo.nombre, hacer: repos.sincronizar } : undefined));
}

/** Leerlos ahora. Sin respuesta de telar, lo que se sabía sigue (lo dice el aviso de la conexión). */
export function leer(): Promise<void> {
    leyendo ??= (async () => {
        try {
            const r = await cli.subidasDeCampos();
            if (!r.datos) return;
            leido = r.numeros ?? {};
            ultimas = r.datos.subidas ?? [];
            pintar();
        } finally { leyendo = null; }
    })();
    return leyendo;
}

async function marcar(archivo: string): Promise<void> {
    avisos.quitar(`campos:${archivo}`);
    const r = await cli.subidaVista(archivo);
    if (!r.datos) ui.estado(`no quedó visto: ${r.error ?? 'telar no contestó'}`);
    void leer();
}

/** Al cargar, y cuando cambian («campos», en `/eventos`). */
export function vigilar(): void {
    void leer();
    // el atajo que sincroniza lo dice la lectura de los repositorios, que puede llegar después
    repos.alCambiar(pintar);
    cambios.seguir({ coleccion: 'campos', leido: () => leido, leer });
}
