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
import { I } from './iconos';
import * as cambios from './cambios';
import * as ui from './ui';

const QUE: Record<string, string> = {
    choque: 'choca con lo de arriba',
    fallo: 'falló al subir',
    apartado: 'tuvo que apartar lo de otros',
    'sin-arriba': 'no tiene rama de arriba',
};

/** Los avisos de la franja, uno por archivo que no subió. `abrir` recibe su ruta; `marcar`, el archivo, para darlo por
 *  visto. */
export function avisosDeSubidas(lista: readonly cli.JsonSubidaCampo[], abrir: (ruta: string) => void,
                                marcar: (archivo: string) => void = () => {}): avisos.Aviso[] {
    return lista.map(s => {
        const desde = Date.parse(s.cuando);
        return {
            clave: `campos:${s.archivo}`, nivel: 'falla' as const, icono: I.alerta, conConexion: true, cuando: 'hace' as const,
            desde: Number.isNaN(desde) ? undefined : desde,
            texto: `no subió: ${s.relativa} ${QUE[s.estado] ?? s.estado}`,
            detalle: s.detalle ? `${s.detalle}.` : undefined,
            hacer: 'El cambio quedó commiteado en esta máquina. Ábrelo, júntalo con lo de arriba (o /sincronizar) y dalo por visto.',
            ir: { texto: 'ver', hacer: () => abrir(s.archivo) },
            acciones: [{ id: 'visto', texto: '✓ visto', ayuda: 'ya lo arreglé: deja de salir', hacer: () => marcar(s.archivo) }],
        };
    });
}

let leyendo: Promise<void> | null = null;
let leido: cambios.Numeros | undefined;

/** Leerlos ahora. Sin respuesta de telar, lo que se sabía sigue (lo dice el aviso de la conexión). */
export function leer(): Promise<void> {
    leyendo ??= (async () => {
        try {
            const r = await cli.subidasDeCampos();
            if (!r.datos) return;
            leido = r.numeros ?? {};
            avisos.soloEstos('campos:', avisosDeSubidas(r.datos.subidas ?? [], ruta => void ui.abrirArchivo(ruta), marcar));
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
    cambios.seguir({ coleccion: 'campos', leido: () => leido, leer });
}
