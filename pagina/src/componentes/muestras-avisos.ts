// Los avisos de mentira de la franja (componentes/franja.ts): los del catálogo (/componentes#avisos) y los del ensayo de
// la página (`window.telar.ensayoAvisos('<estado>')`, web/franja.ts). Cada estado es una escena: ninguno, sin conexión,
// una fuente que falla, varios a la vez. Los nombres son inventados (los hilos de la barra de mentira: componentes/muestras.ts).

import { C, I } from '../web/iconos';
import { VISTO, datosDe } from '../web/avisos-archivos';
import { botonSincronizar } from '../web/repos-al-dia';
import type { AvisoFranja, DatoAviso } from './franja';

/** Un aviso de archivo, con las filas que le pone la página. */
const deArchivo = (clave: string, medido: string, sugerencias: number | null = null, maquina = ''): Pick<AvisoFranja, 'datos' | 'ayuda' | 'ir' | 'acciones'> => ({
    datos: datosDe({ clave, maquina, informe: 'informe.md', sugerencias }), ayuda: `${clave}, medido a las ${medido}`, ir: 'el informe', acciones: [VISTO],
});
const commits = (icono: string, ...titulos: string[]): DatoAviso[] => titulos.map(texto => ({ icono, texto }));

/** Los avisos de las escenas, uno por clase: lo que dice cada uno, sus filas y sus botones, como los pone la página. */
export const AVISOS: Record<string, AvisoFranja> = {
    conexion: {
        clave: 'conexion', nivel: 'conexion', icono: I.desconectado, texto: 'sin conexión con telar', cuando: 'desde las 11:32',
        datos: [{ icono: I.alerta, texto: 'no contestó en 10 s' }, { icono: I.reloj, texto: 'última lectura a las 11:31', ayuda: 'lo que se ve es lo último que se supo' },
            { icono: I.remoto, texto: 'laptop', tono: 'remoto', ayuda: 'donde corre telar serve: si no vuelve sola, revisa que siga corriendo en laptop y que haya red' }],
        acciones: [{ id: 'reintentar', texto: 'reintentar', icono: I.releer, ayuda: 'ahora: sola lo intenta cada pocos segundos, y vuelve si telar se estaba reiniciando' }],
    },
    calendario: {
        clave: 'fuente:calendario', nivel: 'falla', icono: I.fecha, texto: 'no se pudo leer el calendario', cuando: 'desde las 11:40',
        datos: [{ icono: I.alerta, texto: 'la consulta tardó más de 20 s', ayuda: 'la agenda es la de la última vez' }],
        ir: 'calendario', irIcono: I.config, irAyuda: 'de dónde sale la agenda, en la configuración',
    },
    correo: {
        clave: 'fuente:bloque:correo', nivel: 'falla', icono: I.correo, texto: 'no se pudo leer el correo', cuando: 'desde las 11:41',
        datos: [{ icono: I.alerta, texto: 'la cuenta pidió entrar de nuevo' }],
        ir: 'la pestaña correo', acciones: [{ id: 'releer', texto: 'leerlo de nuevo', icono: I.releer, ayuda: 'ahora (solo, cada cinco minutos); su módulo se revisa en ⚙ módulos' }],
    },
    terminal: {
        clave: 'terminal:faro', nivel: 'falla', icono: I.desconectado, texto: 'la terminal de «faro» se cortó', cuando: 'hace 1 min',
        ir: 'el hilo faro', irIcono: I.terminal,
        acciones: [{ id: 'reconectar', texto: 'reconectar', icono: I.releer, ayuda: 'ahora, sin esperar: sola lo intenta cada vez más espaciado, hasta cada 15 s' }],
    },
    dos: {
        clave: 'dos:Telar', nivel: 'falla', icono: I.alerta, texto: '«Telar» abierto aquí y en servidor',
        ir: 'el hilo Telar', irIcono: I.terminal,
        irAyuda: 'son dos conversaciones que se separan: cierra una, la de aquí (archivar o descartar, en su ⋯) o la de servidor',
    },
    pagina: {
        clave: 'pagina-nueva', nivel: 'aviso', icono: I.releer, texto: 'página nueva', cuando: 'desde las 11:20',
        acciones: [{ id: 'recargar', texto: 'recargar', icono: I.releer, ayuda: 'lo escrito y lo que miras se quedan' }],
    },
    version: {
        clave: 'version', nivel: 'aviso', icono: I.actualizar, texto: 'telar 0.13.1', cuando: 'desde las 9:05',
        datos: [{ icono: I.etiqueta, texto: 'corre la 0.13.0' }],
        acciones: [{ id: 'instalar', texto: 'instalar', icono: I.actualizar, ayuda: 'se instala y se reinicia el servicio: la página vuelve sola y los hilos no se cortan' }],
        ir: 'versión', irIcono: I.config, irAyuda: 'la versión, en la configuración',
    },
    retenido: {
        clave: 'cadena:c-1', nivel: 'aviso', icono: I.pausa, texto: 'cadena cortada: «Vitrina» → «Catálogo»', cuando: 'hace 20 min',
        datos: [{ icono: I.alerta, texto: '6 idas y vueltas entre «Catálogo» y «Vitrina» sin ningún avance',
                ayuda: '6 idas y vueltas entre «Catálogo» y «Vitrina» sin ningún avance: ni un commit, ni un archivo suyo, ni una tarea o una pregunta que cambie' },
            { icono: I.correo, texto: '1 mensaje sin entregar' },
            { icono: I.terminal, texto: 'la retoma «Catálogo»', ayuda: 'lo sabe «Catálogo», que la empezó: no hace falta que hagas nada' }],
        acciones: [{ id: 'reanudar', texto: 'reanudarla', icono: I.correr, color: C.hecho, ayuda: 'entregar lo que quedó retenido a «Catálogo», con la cuenta en cero' }],
    },
    confiar: {
        clave: 'confiar:Catálogo', nivel: 'aviso', icono: I.carpeta, texto: '«Catálogo» espera que confíes en una carpeta', cuando: 'hace 4 min',
        datos: [{ icono: I.carpeta, texto: '~/worktrees/vitrina-catalogo' }],
        ir: 'el hilo Catálogo', irIcono: I.terminal,
        irAyuda: 'contestar ahí la pregunta de Claude Code (si es el worktree de su rama, «Yes, add it»): telar no la contesta, y el hilo espera',
    },
    archivo: {
        clave: 'archivo:equipo', nivel: 'falla', icono: I.campana, texto: 'el disco está al 92%', cuando: 'hace 12 min', ...deArchivo('equipo', '11:33', 2),
    },
    archivoMal: {
        clave: 'archivo:respaldo', nivel: 'problema', icono: I.campana, texto: 'el respaldo de anoche no corrió', cuando: 'hace 40 min',
        ...deArchivo('respaldo', '11:05', null, 'servidor'),
    },
    // los de tmux (telar.ceguera): el servidor de tmux sigue vivo y telar no lo ve. Uno por máquina: el de otra lleva su
    // nombre en la clave (web/avisos-archivos.ts, `claveDe`)
    tmux: {
        clave: 'archivo:tmux', nivel: 'problema', icono: I.campana, texto: 'tmux · no veo laptop desde las 08:42', cuando: 'hace 3 min', ...deArchivo('tmux', '08:45'),
    },
    tmuxOtra: {
        clave: 'archivo:tmux@servidor', nivel: 'problema', icono: I.campana, texto: 'tmux · no veo servidor desde las 08:50', cuando: 'hace 1 min',
        ...deArchivo('tmux', '08:50', null, 'servidor'),
    },
    campo: {
        clave: 'campos:/casa/iniciativas/faro/README.md', nivel: 'falla', icono: I.alerta,
        texto: 'no subió: iniciativas/faro/README.md choca con lo de arriba', cuando: 'hace 2 min',
        datos: [{ icono: I.alerta, texto: 'otro cambió la misma línea' },
            { icono: I.git, texto: 'commiteado en esta máquina', ayuda: 'el cambio no se perdió: falta juntarlo con lo de arriba y subirlo' }],
        ir: 'ver', irIcono: I.ver, irAyuda: 'abrir el archivo',
        acciones: [botonSincronizar('⟳ sincronizar'), { ...VISTO, ayuda: 'ya lo arreglé: deja de salir' }],
    },
    repo: {
        clave: 'repos::equipo', nivel: 'aviso', icono: I.git, texto: 'equipo: 24 atrás', cuando: 'hace 40 min',
        datos: commits(I.traer, 'fichas de los clientes nuevos', 'renombra las iniciativas', 'cierra la propuesta', 'minuta del lunes', '20 más'),
        acciones: [{ id: 'traer', texto: 'traer', icono: I.traer, color: C.hecho,
            ayuda: 'trae los 24 commits de arriba (git merge --ff-only): lo sin commitear no se toca y, si algo se pisaría, no trae nada y lo dice' }],
    },
    repoDiverge: {
        clave: 'repos::notas', nivel: 'falla', icono: I.git, texto: 'notas: 2 atrás · 3 sin subir', cuando: 'hace 2 h',
        datos: [...commits(I.traer, 'agenda de diciembre', 'otra minuta'), ...commits(I.llevar, 'estado de faro', 'plazo de molino', 'responsable de encuesta')],
        acciones: [botonSincronizar('⟳ sincronizar')],
    },
    maquina: {
        clave: 'maquina:servidor', nivel: 'nota', icono: I.remoto, texto: 'servidor sin noticias', cuando: 'hace 3 h',
        datos: [{ icono: I.terminal, texto: '4 hilos vivos', ayuda: 'en su última foto: se ven como estaban' }],
        ir: 'máquinas', irIcono: I.maquinas, irAyuda: 'apagada o durmiendo es lo normal; si debería estar encendida, revisa su red, su telar serve y el bus',
    },
};

/** Las escenas: qué avisos hay en cada una, y cómo se llama. */
export const ESCENAS: readonly { clave: string; nombre: string; nota: string; avisos: AvisoFranja[] }[] = [
    { clave: 'ninguno', nombre: 'sin avisos', avisos: [],
        nota: 'Tranquila: dice en tenue cuándo se leyó la lista por última vez. El lugar queda (su línea calza con la de la pantalla de al lado). En el teléfono, sin avisos, no está.' },
    { clave: 'sin-conexion', nombre: 'sin conexión', avisos: [AVISOS.conexion],
        nota: 'La API no contesta hace más de 15 s (un reinicio, que dura menos, no se dice). Rojo, y solo ella. Lo que necesita a telar (una fuente, una terminal) se calla mientras tanto: la falla es la misma. Vuelve sola.' },
    { clave: 'fuente', nombre: 'una fuente que falla', avisos: [AVISOS.calendario],
        nota: 'El calendario no contestó: el resto del día sí. Antes se decía arriba de cada pantalla del dashboard («caído · calendario»); ahora, aquí. Un clic en el aviso lleva a la configuración del calendario.' },
    { clave: 'campo', nombre: 'un campo que no subió', avisos: [AVISOS.campo],
        nota: 'Un campo cambiado desde la página (el estado de una iniciativa) se commiteó al cerrarse su ventana de deshacer, y al subirlo chocó con lo de arriba (web/campos-subidas.ts). El commit queda en esta máquina; «ver» abre el archivo, «sincronizar» encarga el atajo que junta y sube, y ✓ lo da por visto.' },
    { clave: 'archivo', nombre: 'lo que dice un archivo', avisos: [AVISOS.archivo, AVISOS.correo],
        nota: 'Un programa deja en un JSON cómo está algo (web/avisos-archivos.ts). Sus datos, en filas: las sugerencias de su informe, que un clic abre (y lo da por visto), y la máquina si es otra. La fila ya lleva al informe, así que el pie no lo repite: solo ✓.' },
    { clave: 'tmux', nombre: 'no veo tmux', avisos: [AVISOS.tmux, AVISOS.tmuxOtra],
        nota: 'tmux sigue corriendo y telar no puede hablarle: la limpieza de /tmp se llevó su socket. telar se lo pidió de vuelta (SIGUSR1) y no alcanzó; hasta verlo no crea ni borra nada (ni ventanas, ni lo de los que duermen), y lo dice aquí, una vez por máquina: la franja junta la de aquí y la de las otras. El id no cambia mientras sea la misma vez (✓ lo esconde); se va solo cuando lo vuelve a ver.' },
    { clave: 'repos', nombre: 'repositorios que no están al día', avisos: [AVISOS.repo, AVISOS.repoDiverge],
        nota: 'Un repositorio que va atrás del suyo de arriba (la página muestra una copia vieja), o con commits que no subieron (web/repos-al-dia.ts). Solo atrás, «traer» avanza la rama sin tocar lo sin commitear; si divergió, no se trae: el aviso ofrece el atajo que sincroniza.' },
    { clave: 'varios', nombre: 'varios avisos', avisos: [AVISOS.maquina, AVISOS.version, AVISOS.calendario, AVISOS.terminal, AVISOS.dos, AVISOS.pagina, AVISOS.retenido, AVISOS.confiar, AVISOS.archivo, AVISOS.archivoMal],
        nota: 'Lo más grave a la vista, con «+9»; un clic abre la lista entera, de lo más grave a lo menos, cada uno con sus datos en filas y sus botones al pie. Un hilo abierto aquí y en otra máquina, que antes era un ícono en su fila, también va aquí.' },
];

export const escena = (clave: string) => ESCENAS.find(e => e.clave === clave) ?? ESCENAS[0];
