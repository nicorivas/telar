// Lo que mira el estado del sistema y lo deja en los avisos (web/avisos.ts, la franja de arriba de la barra): la conexión
// con telar, la sesión del multiplexor, las otras máquinas, los hilos abiertos en dos a la vez y los detenidos en la
// pregunta de confiar en una carpeta (web/detenidos.ts), y lo que telar no respondió a tiempo (web/tarda.ts). Lee lo que ya leen el
// modelo (los hilos, cada pocos segundos) y la página (las fotos de las otras máquinas, `espejos`): no pide nada propio.
//
// Antes, la conexión, la sesión y el aviso del multiplexor eran notas arriba de la lista de hilos, y un hilo abierto en
// dos máquinas, un ícono en su fila. Ahora se dicen solo aquí.

import * as avisos from './avisos';
import { avisoFuera, avisosHechos, type MaquinaAlcance } from './alcance';
import { avisosConfiar } from './detenidos';
import * as cli from '../cli';
import { I } from './iconos';
import { modelo } from '../modelo';
import * as mundo from './mundo';
import { Tarda } from './tarda';
import * as ui from './ui';

/** Una máquina de las otras, como la trae su foto (`GET /espejos`): si está al día, si se sabe que está fuera de línea
 *  (`fuera`, telar.alcance), lo que le espera en cola y sus hilos. */
export interface Maquina extends MaquinaAlcance { hilos: { nombre: string; vivo?: boolean; mundo?: string; agente?: string }[]; archivados?: { nombre: string; mundo?: string }[] }

let maquinas: Maquina[] = [];

/** De cuándo es lo que se ve, cuando telar no contesta: una fila (nada si no alcanzó a leerse). */
const ultimaLectura = (): avisos.DatoAviso[] => (modelo.leidoA
    ? [{ icono: I.reloj, texto: `última lectura a las ${avisos.hora(modelo.leidoA)}`, ayuda: 'lo que se ve es lo último que se supo' }] : []);

/** La conexión con telar y la sesión, de la última lectura de los hilos. */
function revisarModelo(): void {
    // sin respuesta de telar, pasado un rato (un reinicio dura menos: modelo.caido). Si contestó con un error, no es la
    // conexión: es que no pudo leer los hilos
    if (modelo.caido() && !modelo.errorEstado) {
        avisos.poner({ clave: 'conexion', nivel: 'conexion', icono: I.desconectado, texto: 'sin conexión con telar', desde: modelo.fallaDesde,
            datos: [...avisos.datoError(modelo.error), ...ultimaLectura(),
                ...(modelo.aqui ? [{ icono: I.remoto, texto: modelo.aqui, tono: 'remoto' as const, ayuda: `donde corre telar serve: si no vuelve sola, revisa que siga corriendo en ${modelo.aqui} y que haya red` }] : [])],
            acciones: [{ id: 'reintentar', texto: 'reintentar', icono: I.releer, ayuda: 'ahora: sola lo intenta cada pocos segundos, y vuelve si telar se estaba reiniciando', hacer: () => void ui.orden('telar.actualizar') }] });
    } else avisos.quitar('conexion');
    if (modelo.caido() && modelo.errorEstado) {
        avisos.poner({ clave: 'hilos', nivel: 'falla', icono: I.alerta, texto: 'telar no pudo leer los hilos', desde: modelo.fallaDesde,
            datos: [...avisos.datoError(modelo.error), ...ultimaLectura()],
            acciones: [{ id: 'reintentar', texto: 'reintentar', icono: I.releer, ayuda: 'ahora (sola, cada pocos segundos); en un terminal, telar hilos dice lo mismo con más detalle', hacer: () => void ui.orden('telar.actualizar') }] });
    } else avisos.quitar('hilos');
    // la sesión del multiplexor: sin ella, la lista es lo que telar recuerda (y nada se abre hasta tejerla). Si tmux está y
    // telar no lo ve (`ciego`), no es esto: tejerla sería un segundo tmux. Eso lo dice su aviso de archivo (`tmux`)
    if (modelo.leido && !modelo.viva && !modelo.ciego) {
        avisos.poner({ clave: 'sesion', nivel: 'falla', icono: I.alerta, conConexion: true,
            texto: modelo.aviso || `la sesión «${modelo.sesion}» no está ${modelo.hilos.length ? 'viva' : 'tejida'}`,
            datos: modelo.hilos.length ? [{ icono: I.terminal, texto: modelo.hilos.length === 1 ? '1 hilo sin abrir' : `${modelo.hilos.length} hilos sin abrir`,
                ayuda: 'la lista es lo que telar recuerda: sus ventanas no están abiertas' }] : [],
            acciones: [{ id: 'tejer', texto: 'tejerla en un terminal', icono: I.terminal, ayuda: 'abre la sesión en un terminal con sus hilos (telar tejer)', hacer: () => void ui.orden('telar.tejer') }] });
    } else avisos.quitar('sesion');
    // un hilo detenido en la pregunta de confiar en una carpeta: no avisa solo (web/detenidos.ts). La franja está siempre a
    // la vista: uno de otro mundo que el puesto no se nombra (web/mundo.ts, `seVeHilo`)
    avisos.soloEstos('confiar:', avisosConfiar(modelo.hilos.filter(mundo.seVeHilo),
        hilo => void ui.orden('telar.ir', { hilo })));
    revisarDobles();
}

/** Un hilo abierto aquí y vivo en otra máquina: dos conversaciones que se separan (una mudanza a medias). */
function revisarDobles(): void {
    const alla = new Map<string, string>([
        ...maquinas.flatMap(m => m.hilos.filter(x => x.vivo).map(x => [x.nombre, m.nombre] as [string, string])),
        ...modelo.hilos.filter(x => x.remoto && x.remoto !== '?' && x.vivo).map(x => [x.nombre, x.remoto!] as [string, string]),
    ]);
    avisos.soloEstos('dos:', modelo.hilos.filter(h => !h.remoto && h.vivo && alla.has(h.nombre) && mundo.seVeHilo(h)).map(h => ({
        clave: `dos:${h.nombre}`, nivel: 'falla' as const, icono: I.alerta, conConexion: true, cuando: 'nada' as const,
        texto: `«${h.nombre}» abierto aquí y en ${alla.get(h.nombre)}`,
        ir: { texto: `el hilo ${h.nombre}`, icono: I.terminal,
            ayuda: `son dos conversaciones que se separan: cierra una, la de aquí (archivar o descartar, en su ⋯) o la de ${alla.get(h.nombre)}`, hacer: () => void ui.orden('telar.ir', { hilo: h.nombre }) },
    })));
}

/** Una máquina con solo lo del mundo puesto: sus hilos, y lo que espera en su cola o se hizo de ella. */
function delMundo(m: Maquina): Maquina {
    const suyos = [...m.hilos, ...m.archivados ?? []];
    const ve = (x: { hilo: string }) => { const h = suyos.find(y => y.nombre === x.hilo); return h ? mundo.seVeHilo(h) : mundo.seVeNombre(x.hilo); };
    return { nombre: m.nombre, en_linea: m.en_linea, get edad() { return m.edad; }, fuera: m.fuera,
        hilos: m.hilos.filter(mundo.seVeHilo), cola: m.cola?.filter(ve), hechos: m.hechos?.filter(ve) };
}

/** Las otras máquinas (lo que publica cada una): una que se quedó sin noticias, con hilos vivos en su última foto, se
 *  dice como nota (lo normal si está apagada; sus hilos se ven apagados en la barra). Si se sabe que está fuera de línea
 *  (telar.alcance), «laptop fuera de línea desde 14:02», con lo que le espera en cola; y lo que se hizo de esa cola al
 *  volver, en la última media hora. Solo con lo del mundo puesto: ni sus hilos de otro se cuentan, ni lo que les espera se
 *  nombra. Lo llama la página al leerlas y al cambiar de mundo. */
export function espejos(todas: Maquina[]): void {
    maquinas = todas;
    const l = todas.map(delMundo);
    const ir = { texto: 'máquinas', icono: I.maquinas, ayuda: 'apagada o durmiendo es lo normal; si debería estar encendida, revisa su red, su telar serve y el bus', hacer: () => { location.href = '/maquinas'; } };
    avisos.soloEstos('cola:', l.flatMap(m => avisosHechos(m).map(a => ({ ...a, conConexion: true, cuando: 'hace' as const }))));
    avisos.soloEstos('maquina:', l.filter(m => m.fuera || (!m.en_linea && m.hilos.some(x => x.vivo))).map(m => {
        const fuera = m.fuera ? avisoFuera(m) : null;
        if (fuera) return { ...fuera, conConexion: true, cuando: 'nada' as const, ir };
        if (m.fuera) return null;
        const vivos = m.hilos.filter(x => x.vivo).length;
        return {
            clave: `maquina:${m.nombre}`, nivel: 'nota' as const, icono: I.remoto, conConexion: true, cuando: 'hace' as const,
            desde: m.edad === null ? undefined : Date.now() - m.edad * 1000,
            texto: `${m.nombre} sin noticias`,
            datos: [{ icono: I.terminal, texto: vivos === 1 ? '1 hilo vivo' : `${vivos} hilos vivos`, ayuda: 'en su última foto: se ven como estaban' }],
            ir,
        };
    }).filter(a => a !== null));
    revisarDobles();
}

const tarda = new Tarda();

/** Lo que telar no respondió a tiempo, en un solo aviso (web/tarda.ts). */
function revisarTarda(): void {
    const a = tarda.aviso();
    if (a) avisos.poner(a); else avisos.quitar('tarda');
}

/** Empezar a mirar: con cada lectura de los hilos (y cada medio minuto, por lo que depende de la hora: una caída se dice
 *  pasado un rato). */
export function vigilar(): void {
    modelo.cambio.event(revisarModelo);
    mundo.alCambiar(() => { revisarModelo(); espejos(maquinas); });
    cli.alLeerse((ruta, sinRespuesta) => { if (tarda.leida(ruta, sinRespuesta)) revisarTarda(); });
    setInterval(() => { revisarModelo(); revisarTarda(); }, 5000);
    revisarModelo();
}
