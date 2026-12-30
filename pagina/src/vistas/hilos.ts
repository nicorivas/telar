// La vista «hilos»: lo que hay abierto, con semáforo, prioridad y tiempo del día.
//
// Es la lista de proyectos de la barra, pero se llama como la llama telar: un hilo es una
// unidad de trabajo viva, y qué cuenta como proyecto lo declara el perfil del repositorio,
// no esta página.
//
// HILOS es una bandeja, no un directorio: deja a la vista lo que espera a la persona, lo que trabaja, lo que tuvo actividad
// hace poco y lo que ella mira, y los quietos quedan plegados detrás de un contador.
//
//   ● ●   faro             3 ●  49m   ← trabaja: tenue. Inicio, prioridad · atención · dónde vive; el nombre; fin: los suyos plegados, hace cuánto
//     ◉   ↳ techo                7m   ← un subhilo que espera sale bajo la fila de su proyecto, en el tono pleno; los demás siguen plegados
//     ●   molino                 4m   ← trabaja: tenue, con su punto
//     ○   muelle                20m   ← espera: en el tono pleno. Qué te toca lo dice su círculo (componentes/senales.ts, `espera`):
//     ◐   huerto                 1d     contestarle, decidir, leer su respuesta o mandar lo escrito; el detalle, su globo
//         puente                12m   ← terminó hace poco y ya se vio: tenue, sin nada en la ranura de la atención
//       ▸ quietos 9                   ← ni espera ni trabaja, y lleva 30 minutos sin actividad (`[hilos] quieto_tras`)
//       ▸ sin proyecto 2 ⚠            ← los quietos que no son de ninguna unidad, para vincularlos
//       ▸ archivo 6                   ← los archivados también son hilos
//
// Una fila no cambia de lugar porque cambia su estado: el orden es el que eligió la persona, y entre esperar, trabajar y «terminó
// sin ver» solo cambia su color. El único salto es entrar o salir de los quietos, y uno con el que se está trabajando no entra:
// se pliega a los 30 minutos de lo último que pasó en él, a su hora y sin recargar (`alPlegarse`).
//
// Qué espera, qué trabaja y qué está quieto lo dice telar en cada hilo (`bandeja`, telar.bandeja); cómo se agrupa,
// hilos-bandeja.ts. Un proyecto es una fila, con el número de los suyos; un clic en él los despliega. El hilo que la persona
// tiene abierto (el de la vista, o el de la conversación de un panel) no se pliega mientras lo usa. En AGENTES queda a la vista
// el interlocutor del mundo puesto (`[mundos.<n>] interlocutor`; con ambos, el de cada uno), que es con quien habla la persona,
// y los que la esperan o se miran; los demás, trabajen o no, tras «los demás». El botón de la bandeja, junto a buscar, muestra
// todos, sin plegar (el ajuste `hilos` del modo puesto, web/modos.ts: `bandeja` o `todos`).
//
// Un solo buscador y una sola fila de herramientas, los de HILOS: lo escrito filtra los vivos y también los archivados. Si
// algún archivado calza, ARCHIVO se muestra abierto con solo esos (y su número); al borrarlo, vuelve a como lo dejó la
// persona. En la bandeja, además, los contadores se abren con lo que calza de cada uno.
//
// Cada hilo dice de qué unidad es (telar.hilo_proyecto, que lo decide): el ícono del tipo de la unidad delante del nombre y,
// si el nombre no la nombra ya, el de ella detrás, tenue.
//
// Cada fila es un ítem (componentes/item.ts): las ranuras de íconos al inicio, el texto y, al final, la meta, los
// avisos y las acciones. Los botones de la fila (⋯, archivar, descartar) flotan sobre el borde derecho al pasar el
// mouse y no ocupan lugar, porque si lo ocuparan correrían la columna del tiempo según cuántos hay. El id del
// multiplexor no se muestra: para elegir un hilo basta la prioridad y el nombre.
//
// Se dibuja directo en la columna izquierda de la página (`#barra`), y solo cambia la lista, no lo que la
// rodea: así no se pierde el scroll ni lo escrito en un buscador cada vez que cambia el tiempo de hoy. Lo propio de
// la barra (el buscador, los separadores, plegarla), en media/css/hilos.css; las filas, en item.css. /componentes la
// muestra con hilos de mentira, en cada tema.

import { I } from '../web/iconos';
import { nivelDe, senal as senalPrioridad } from '../componentes/prioridad';
import * as S from '../componentes/senales';
import * as A from '../componentes/acciones';
import { item, type Accion, type Item, type Pieza, type Tono } from '../componentes/item';
import { type OpcionOrden } from '../componentes/orden';
import { Plegado, seccion, secciones, submenu, type Memoria, type PropsHerramientas } from '../componentes/seccion';
import * as entidades from '../web/entidades';
import * as ui from '../web/ui';
import * as cli from '../cli';
import type { Operando } from '../componentes/operando';
import { GLIFO, NOMBRE_ATENCION, PRIORIDAD, duracion, esc, hace, haceCorto, normalizar } from '../estilo';
import * as modos from '../web/modos';
import * as mundo from '../web/mundo';
import * as glifos from '../web/glifos';
import { modelo } from '../modelo';
import { DE_TAREA, anidar, apartar, nombraUnidad, repartir, repetidos } from './hilos-familia';
import { iconoDe } from '../web/listas';
import { ayudaInalcanzable, fueraDe, type MaquinaAlcance } from '../web/alcance';
import { partirVista } from '../web/donde-vive';
import { agrupar, alDia, esTenue, proximoQuieto, queEspera, separar, sigueALaVista, type DeBandeja, type EstadoBandeja, type Grupo, type PorQue } from './hilos-bandeja';
import { filasDe, vecinoDe, type FilaVecina } from './hilos-vecino';
import { LINEA, unaLinea } from '../web/globo';

/** Cuántos pendientes abiertos de su ficha dice el globo de un hilo; los demás, en «+N pendientes». */
const PENDIENTES_GLOBO = 5;

/** Una pestaña del dashboard (su lista y su orden los decide el dashboard, vistas/dashboard/panel.ts): una fila del grupo
 *  DASHBOARD. */
export interface PestanaDashboard { clave: string; accion: string; valor: string; nombre: string;
    /** el atajo de teclado que la abre («⌥W», `atajo` en la configuración): se dice en su globo, no a la derecha */
    atajo?: string;
    /** algo nuevo en ella («3 chats sin leer», el `aviso` de un bloque): un punto al final de su fila */
    aviso?: string }

/** Un hilo de otra máquina, como viene en su foto (`telar.espejo`). */
export interface HiloDeFoto {
    nombre: string; atencion?: string; vivo?: boolean; relativa?: string; prioridad?: number | null; resumen?: string; etiquetas?: string[]; padre?: string;
    /** si duerme allá (telar.dormir): su agente se cerró por estar quieto; abrirlo no lo despierta (su modal sí) */
    dormido?: boolean;
    /** de uno que duerme allá, desde cuándo y por qué, para su modal (web/dormidos.ts, `dormidoAlla`): un telar de antes no
     *  lo manda */
    sueno?: { desde: string; porque?: string; cede?: string };
    /** si terminó y la persona no lo ha visto, y desde cuándo está así: lo dice su máquina (un telar viejo no lo manda) */
    sin_ver?: boolean; atencion_desde?: string | null;
    /** dónde va en la bandeja y por qué (telar.bandeja) */
    bandeja?: DeBandeja | null;
    /** si puede ser el hilo de la unidad de su carpeta: en la bandeja, la fila del proyecto es la suya */
    de_unidad?: boolean;
    /** su mundo, derivado aquí con los `[mundos]` de esta máquina (`GET /espejos`); sin `[mundos]`, no viene */
    mundo?: string;
    /** el agente residente del que es, si lo dice su foto (un telar de antes no lo manda) */
    agente?: string;
    /** de qué unidad es y si va sin ninguna, como lo dice su máquina (telar.hilo_proyecto); un telar de antes no lo manda, y
     *  entonces no se sabe: ni se nombra una ni va entre los sin proyecto */
    proyecto?: cli.JsonProyectoDeHilo | null; sin_proyecto?: boolean;
    /** cuántas notas tiene y cuántas de un hilo o un agente no vio la persona (web/notas-hilo.ts), si lo dice su foto (un
     *  telar de antes dice solo `borradores`) */
    notas?: number; notas_nuevas?: number; borradores?: number;
    /** si telar está operando su terminal allá (componentes/operando.ts), como lo dice su foto (un telar de antes no lo manda) */
    operando?: Operando | null;
}

/** Un archivado de otra máquina, de su foto (`archivados`): lo justo para listarlo en ARCHIVO y retomarlo allá. */
export interface ArchivadoDeFoto {
    nombre: string; relativa?: string; etiquetas?: string[]; padre?: string; agente?: string; prioridad?: number | null;
    visto?: string; actividad?: string;
    /** su mundo, derivado aquí (`GET /espejos`), como el de sus hilos */
    mundo?: string;
}

/** Lo que tiene un hilo: sus notas (web/notas-hilo.ts), el ícono y cuántas, tenues; si un hilo o un agente le dejó alguna
 *  que la persona no ha visto, en el violeta de los agentes. Va al final de su fila, donde un nombre largo no lo corta. */
const avisoNotas = (h: { notas?: number; notas_nuevas?: number; borradores?: number }): Pieza | undefined => {
    const n = h.notas ?? h.borradores ?? 0, nuevas = h.notas_nuevas ?? 0;
    if (!n) return undefined;
    return { icono: I.borrador, texto: String(n), tono: nuevas ? 'agente' : 'tenue',
        ayuda: `${n} ${n === 1 ? 'nota' : 'notas'}${nuevas ? `, ${nuevas} ${nuevas === 1 ? 'nueva' : 'nuevas'} de un hilo o un agente` : ''} (⌥B, con el hilo abierto)` };
};

/** Lo de la bandeja en la fila de un hilo. Sin esto (la lista entera), la fila de siempre. */
interface EnBandeja {
    por: PorQue[];
    /** lo que espera, en palabras cortas (hilos-bandeja.ts, `queEspera`): va en el globo de su círculo y en el de la fila */
    queEspera: string[];
    /** los suyos plegados en esta fila: cuántos, el estado más urgente, si están desplegados y con qué se recuerda */
    suyos?: { cuantos: number; estado: EstadoBandeja; abiertos: boolean; clave: string };
    /** es otro hilo de la misma unidad, no un hijo de la fila de arriba: corrido, sin «↳» */
    suelto?: boolean;
    /** ni espera ni se mira, entre las que están a la vista: en el tono tenue (hilos-bandeja.ts, `esTenue`) */
    tenue?: boolean;
}

/** Lo que espera uno de la bandeja, para un globo: «te espera: ¿De qué color va la puerta? (y 1 más) · algo escrito sin mandar». */
const diceEspera = (b: EnBandeja | undefined): string => (b?.queEspera.length ? `te espera: ${b.queEspera.map(x => unaLinea(x)).join(' · ')}` : '');
const SIGUE = 'su agente sigue trabajando';
/** Cada clase de espera, en el glifo de un hilo (web/glifos/hilo.ts). */
const GLIFO_ESPERA: Record<S.ClaseEspera, glifos.Estado> = { pide: 'espera', decision: 'decision', escrito: 'escrito', respuesta: 'termino' };

type Seccion = 'hilo' | 'archivado';
/** Cómo se ordena un grupo: "" como lo da telar (el orden de ⌘⇧P «ordenar»), o uno de estos. */
type Orden = '' | 'urgencia' | 'nombre' | 'reciente';
// en el grupo de ordenar (la gramática visual: un grupo dentro de la banda de herramientas), tras su ícono padre: cada
// una un ícono en su celda cuadrada (ninguna palabra, que ocuparía otro ancho; ningún círculo, que dice un estado)
const ORDENES = (bandeja: boolean): (OpcionOrden & { clave: Orden })[] => [
    { clave: 'urgencia', icono: I.urgencia,
        ayuda: `urgencia: prioridad alta primero; a igual prioridad, ${bandeja ? '' : 'el que te espera y después '}el más reciente` },
    { clave: 'nombre', icono: I.alfabetico, ayuda: 'nombre, alfabético' },
    { clave: 'reciente', icono: I.reloj, ayuda: 'última modificación: el último prompt a su agente, lo más reciente arriba' },
];

function leerBuscado(): Record<string, string> {
    try {
        const g = JSON.parse(localStorage.getItem('telar.barra.buscado') ?? '{}') ?? {};
        // el archivo tuvo su propio buscador: lo que quedó escrito ahí ya no filtra nada
        delete g.archivo;
        return g;
    } catch { return {}; }
}

/** Si una fila tiene lo buscado (`q`, ya normalizado), sin tildes ni mayúsculas. */
const calza = (q: string, busca: string): boolean => !q || normalizar(busca).includes(q);

/** El estado que dibuja el glifo de un hilo: su atención, con «terminó» partido en sin ver y ya visto. */
const estadoDe = (atencion: string, visto: boolean): glifos.Estado =>
    atencion === 'termino' ? (visto ? 'visto' : 'termino') : atencion === 'trabajando' || atencion === 'espera' ? atencion : 'ninguna';
/** Lo que dice la ayuda de un hilo dormido: desde cuándo (la hora de `desde`, ISO local) y dónde, y qué lo despierta
 *  (abrirlo no: se ve su modal). */
export function ayudaDormido(sinVer: boolean, desde = '', maquina = ''): string {
    const hora = /T(\d\d:\d\d)/.exec(desde)?.[1];
    return `${sinVer ? 'terminó y no lo has visto · ' : ''}duerme${maquina ? ` en ${maquina}` : ''}${hora ? ` desde las ${hora}` : ''}: `
        + 'su agente se cerró por estar quieto; lo despierta el ⏎ de su modal o un mensaje';
}

/** La última modificación de un hilo: cuándo se le pidió algo a su agente. Si telar todavía no lo
 *  anotó (un hilo de antes), lo último que hizo su agente. Mirarlo (`visto`) nunca cuenta: un clic
 *  no es trabajo. */
const ultimaDe = (h: cli.JsonHilo): string => h.actividad || h.atencion_desde || '';

/** Lo que el orden mira de un hilo, sea de la lista de esta máquina o de la foto de otra. */
interface Ordenable { prioridad?: number | null; atencion?: string; nombre: string; ultima: string }

/** Ordenar `l` según `orden`, mirando cada uno por `ver`. Con «urgencia», la prioridad manda sobre todo lo demás
 *  (esté vivo o no, sea de esta máquina o de otra); a igual prioridad, el que te espera y después el más reciente. Con
 *  `sinEstado` (la bandeja), que uno espere no lo adelanta: una fila no cambia de lugar porque cambia su estado. */
function ordenarPor<T>(l: T[], orden: Orden, ver: (x: T) => Ordenable, sinEstado = false): T[] {
    if (!orden) return l;
    const reciente = (a: Ordenable, b: Ordenable) => b.ultima.localeCompare(a.ultima);
    const cmp: Record<Exclude<Orden, ''>, (a: Ordenable, b: Ordenable) => number> = {
        urgencia: (a, b) => ((a.prioridad || 9) - (b.prioridad || 9))
            || (sinEstado ? 0 : Number(b.atencion === 'espera') - Number(a.atencion === 'espera')) || reciente(a, b),
        nombre: (a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }),
        reciente,
    };
    return l.map(x => [x, ver(x)] as const).sort((a, b) => cmp[orden](a[1], b[1])).map(([x]) => x);
}

const deLista = (h: cli.JsonHilo): Ordenable =>
    ({ prioridad: h.prioridad, atencion: h.atencion, nombre: cli.nombreVisible(h), ultima: ultimaDe(h) });

function ordenar(l: cli.JsonHilo[], orden: Orden): cli.JsonHilo[] {
    return ordenarPor(l, orden, deLista);
}

/** Donde se guarda lo que se recuerda entre sesiones (la página: el localStorage del navegador). */
export type Guardado = Memoria;

/** La barra de hilos: arma la lista y responde a sus clics. */
export class BarraHilos {
    /** donde se dibuja la lista (dentro de `#barra`); hasta `montar`, nada */
    private lista?: HTMLElement;
    /** lo escrito en cada buscador: sobrevive a los redibujos (llegan varios por minuto) y a recargar */
    private buscado: Record<string, string> = leerBuscado();
    /** plegada: una franja angosta con «›» y «hilos» en vertical; un clic la abre (en el celular no se pliega). Lo
     *  dice el modo puesto (web/modos.ts); plegarla a mano es un cambio en él */
    private get plegada(): boolean { return modos.valor('barra') === 'plegada'; }
    private ultimoHtml = '';
    private ultimoActivo?: string;
    /** el dashboard tiene el foco: su fila va marcada, y no la del último hilo (que no es lo que se mira) */
    dashboardActivo = false;
    /** la app que el dashboard muestra (si está al frente): ninguna fila del dashboard se marca (la app está en el menú
     *  de la cabecera, no en la barra) */
    appActiva = '';
    /** las pestañas del dashboard, que pone la página (del dashboard), y la que se ve: su fila se marca */
    pestanasDashboard: () => PestanaDashboard[] = () => [];
    pestanaActiva = '';
    /** el hilo cuya terminal se muestra a la derecha. Si se da, manda sobre el foco de tmux para marcar
     *  la fila; si no, la marca el hilo con foco */
    mostrado?: string;
    /** los hilos de otras máquinas que esta no ve en su multiplexor, de la foto que publica cada una
     *  (`telar espejo ver`): van en HILOS, con su máquina en la columna de dónde vive. Lo pone la página web */
    otras: (MaquinaAlcance & { hilos: HiloDeFoto[]; archivados?: ArchivadoDeFoto[] })[] = [];

    /** el hilo cuya conversación se ve en un panel de la página (web/conversar.ts): tampoco se pliega. Lo pone la página web */
    conversando: () => string = () => '';
    /** cómo se ven HILOS y AGENTES, `bandeja` o `todos`: lo dice el modo puesto, y el botón es un cambio en él (/componentes
     *  pone aquí lo suyo: el de la página de verdad no cambia desde el catálogo) */
    comoSeVe = { es: (): string => String(modos.valor('hilos')), poner: (v: 'bandeja' | 'todos'): void => modos.poner('hilos', v) };
    private get enBandeja(): boolean { return this.comoSeVe.es() !== 'todos'; }
    /** las carpetas de los agentes con que se habla en el mundo puesto (web/mundo.ts, `interlocutores`): a la vista siempre */
    interlocutores: () => readonly string[] = mundo.interlocutores;

    /** Si `id` («máquina:hilo») es un archivado de esa otra máquina, según su foto: se mira en su conversación. */
    archivadoAlla(id: string): boolean {
        const i = id.indexOf(':');
        const m = this.otras.find(x => x.nombre === id.slice(0, i));
        return !!m?.archivados?.some(x => x.nombre === id.slice(i + 1)) && !m.hilos.some(x => x.vivo && x.nombre === id.slice(i + 1));
    }
    /** el nombre de esta máquina (la que sirve la página): con la columna ancha, lo muestran sus hilos */
    aqui = '';
    /** la columna de dónde vive cada hilo: ⇄ (o nada, si vive aquí), o el nombre de la máquina */
    private conMaquina(): boolean { return !!this.estado?.get<boolean>('telar.hilos.maquina'); }
    /** el ancho de esa columna con los nombres: el del nombre más largo, hasta 12 */
    private anchoMaquina = 1;
    /** los hilos vivos en otra máquina, por nombre → la máquina (una fila [remotos] o de su foto): lo que se llevó
     *  allá no se repite aquí en el ARCHIVO (uno abierto en las dos lo dice la franja de avisos: web/vigia.ts) */
    private enOtra = new Map<string, string>();
    private irAlArchivo = false;
    /** ARCHIVO mientras se busca: abierto (lo que calza) salvo que la persona lo pliegue ahí mismo. No se recuerda: al
     *  borrar lo escrito, vuelve a como lo dejó (`archivoAbierto`) */
    private archivoBuscando?: boolean;
    /** cuántos archivados calzan con lo escrito en el último dibujo (sin nada escrito, -1) */
    private archivoCalza = -1;
    /** lo escrito en el buscador de HILOS, listo para comparar */
    private buscando(): string { return normalizar((this.buscado.hilos ?? '').trim()); }
    /** dónde guardar el orden elegido de cada grupo */
    estado?: Guardado;
    private ordenDe(grupo: string): Orden { return (this.estado?.get<string>(`telar.orden.${grupo}`) ?? '') as Orden; }
    /** cómo dejó la persona cada cabecera (componentes/seccion.ts): se guarda en `estado` (en la página, este
     *  navegador, también el del teléfono): al recargar, cada una sigue como la dejó */
    private plegado = new Plegado(() => this.estado, 'telar.cabeceras');

    /** El archivo es un submenú de HILOS (`__archivo`); `archivoAbierto` lo deja ver y cambiar desde afuera. */
    get archivoAbierto(): boolean { return this.plegado.abierta('__archivo', false); }
    set archivoAbierto(v: boolean) { if (v !== this.archivoAbierto) this.plegado.alternar('__archivo'); }

    /** La barra ya tiene dónde dibujarse: `raiz` es la columna izquierda de la página. Los clics y lo que
     *  se escribe en los buscadores se atienden ahí, sobre la lista que se redibuja. */
    montar(raiz: HTMLElement): void {
        const lista = document.createElement('div');
        lista.id = 'lista';
        raiz.replaceChildren(lista);
        this.lista = lista;
        this.ultimoHtml = '';
        lista.addEventListener('input', e => {
            const inp = e.target as HTMLInputElement;
            if (!inp.classList.contains('buscar')) return;
            this.buscar(inp.dataset.grupo ?? '', inp.value);
        });
        lista.addEventListener('keydown', e => {
            const inp = e.target as HTMLInputElement;
            if (!inp.classList?.contains('buscar')) return;
            if (e.key === 'Escape') { inp.value = ''; this.buscar(inp.dataset.grupo ?? '', ''); }
            // ⏎: al primero que se ve
            if (e.key === 'Enter') {
                const f = lista.querySelector<HTMLElement>(`.item[data-grupo="${inp.dataset.grupo}"]:not([hidden])`);
                if (f?.dataset.hilo) this.mensaje({ tipo: 'ir', hilo: f.dataset.hilo });
                else if (f?.dataset.accion) this.mensaje({ tipo: f.dataset.accion, id: f.dataset.id });
            }
        });
        lista.addEventListener('click', e => {
            const f = (e.target as HTMLElement).closest<HTMLElement>('[data-hilo],[data-accion]');
            if (!f) return;
            if (f.dataset.accion) this.mensaje({ tipo: f.dataset.accion, id: f.dataset.id, donde: entidades.dondeDe(e, f) });
            else this.mensaje({ tipo: 'ir', hilo: f.dataset.hilo });
        });
        // el clic derecho abre el menú del hilo (⋯)
        // arrastrar un hilo sobre otro lo cuelga de él (`telar hilo padre`); sobre la cabecera de HILOS, lo suelta.
        // Se arrastran los de esta máquina; el destino puede ser de cualquiera
        let arrastrado = '';
        const destinoDe = (t: EventTarget | null): { el: HTMLElement; padre: string } | null => {
            const el = (t as HTMLElement | null)?.closest<HTMLElement>('.item[data-hilo], .item.remota, .item.cabecera[data-id="__hilos"]');
            if (!el) return null;
            const padre = el.dataset.hilo ?? (el.classList.contains('cabecera') ? '' : (el.dataset.id ?? '').split('|').slice(1).join('|'));
            return padre === arrastrado ? null : { el, padre };
        };
        lista.addEventListener('dragstart', e => {
            const f = (e.target as HTMLElement).closest<HTMLElement>('.item[data-hilo]');
            if (!f?.dataset.hilo || !e.dataTransfer) return;
            arrastrado = f.dataset.hilo;
            e.dataTransfer.setData('text/plain', arrastrado);
            e.dataTransfer.effectAllowed = 'move';
            f.classList.add('arrastrando');
        });
        lista.addEventListener('dragend', () => {
            arrastrado = '';
            for (const x of lista.querySelectorAll('.arrastrando, .destino')) x.classList.remove('arrastrando', 'destino');
        });
        lista.addEventListener('dragover', e => {
            if (!arrastrado) return;
            const d = destinoDe(e.target);
            for (const x of lista.querySelectorAll('.destino')) if (x !== d?.el) x.classList.remove('destino');
            if (!d) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
            d.el.classList.add('destino');
        });
        lista.addEventListener('drop', e => {
            const d = destinoDe(e.target);
            const hijo = arrastrado;
            if (!d || !hijo) return;
            e.preventDefault();
            void ui.orden('telar.colgar', hijo, d.padre);
        });
        lista.addEventListener('contextmenu', e => {
            const f = (e.target as HTMLElement).closest<HTMLElement>('[data-hilo]');
            if (!f) return;
            e.preventDefault();
            this.mensaje({ tipo: 'menu', id: f.dataset.hilo, donde: entidades.dondeDe(e) });
        });
        modos.alCambiar(() => this.refrescar(true));
        this.refrescar(true);
    }

    /** Lo escrito en un buscador. En el de HILOS también decide qué archivados se ven: si eso cambia, la lista se
     *  redibuja (sin mover el scroll ni perder el cursor); si no, basta esconder filas. */
    buscar(grupo: string, texto: string): void {
        this.buscado[grupo] = texto;
        if (!this.buscando()) this.archivoBuscando = undefined;
        try { localStorage.setItem('telar.barra.buscado', JSON.stringify(this.buscado)); } catch { /* sin almacén */ }
        const antes = this.ultimoHtml;
        this.refrescar();
        if (this.ultimoHtml === antes) this.filtrar();
    }

    /** Esconde las filas de cada grupo que no tienen lo buscado (sin tildes ni mayúsculas). */
    private filtrar(): void {
        const lista = this.lista;
        if (!lista) return;
        for (const inp of lista.querySelectorAll<HTMLInputElement>('input.buscar')) {
            const g = inp.dataset.grupo ?? '', q = normalizar(inp.value.trim());
            let n = 0;
            for (const f of lista.querySelectorAll<HTMLElement>(`.item[data-grupo="${g}"]`)) {
                const ok = calza(q, f.dataset.busca ?? '');
                f.hidden = !ok;
                if (ok) n++;
            }
            const v = lista.querySelector<HTMLElement>(`.vacia[data-grupo="${g}"]`);
            if (v) v.hidden = !(q && !n);
        }
    }

    /** La lista nueva, sin perder lo escrito en un buscador (ni dónde estaba el cursor). `mostrar`: la fila
     *  que tiene que quedar a la vista (la marcada, o el archivo recién abierto). */
    private pintarLista(html: string, mostrar?: string): void {
        const lista = this.lista;
        if (!lista) return;
        const a = document.activeElement as HTMLInputElement | null;
        const foco = a && lista.contains(a) && a.classList.contains('buscar')
            ? { g: a.dataset.grupo, i: a.selectionStart, j: a.selectionEnd } : undefined;
        lista.innerHTML = html;
        // los glifos de los hilos, si el modo los pone (web/glifos): se pintan sobre sus lienzos ya puestos
        glifos.pintarEn(lista);
        for (const inp of lista.querySelectorAll<HTMLInputElement>('input.buscar')) inp.value = this.buscado[inp.dataset.grupo ?? ''] ?? '';
        if (foco) {
            const inp = lista.querySelector<HTMLInputElement>(`input.buscar[data-grupo="${foco.g}"]`);
            if (inp) { inp.focus(); inp.setSelectionRange(foco.i, foco.j); }
        }
        this.filtrar();
        if (mostrar) { const el = lista.querySelector<HTMLElement>(mostrar); if (el && !el.hidden) el.scrollIntoView({ block: 'nearest' }); }
        // la última foto de la barra con el que se mira en ella: si deja de estar, su lugar dice cuál sigue (`vecino`)
        const hilo = this.mostrado ? partirVista(this.mostrado).hilo : '';
        const filas = hilo ? filasDe(lista) : [];
        if (filas.some(f => f.hilo === hilo)) this.conMostrado = { hilo, filas };
    }

    /** La última foto de la barra en que estaba el que se mira (src/vistas/hilos-vecino.ts). */
    private conMostrado?: { hilo: string; filas: FilaVecina[] };

    /** Adónde ir si `que` (de fábrica, lo que se mira) deja de estar: el hilo que lo sigue en la barra, o el de antes si era
     *  el último (la clave que se le pasa a `mostrar`); undefined si no queda otro. */
    vecino(que = this.mostrado ?? ''): string | undefined {
        if (!this.lista || !que) return undefined;
        const hilo = partirVista(que).hilo;
        return vecinoDe(que, filasDe(this.lista), this.conMostrado?.hilo === hilo ? this.conMostrado.filas : []);
    }

    mensaje(m: { tipo: string; hilo?: string; id?: string; donde?: { x: number; y: number } }): void {
        switch (m.tipo) {
            case 'ir': {
                if (!m.hilo) break;
                // uno archivado o cerrado no tiene tab: pincharlo lo muestra (su conversación, con «retomar»), sin
                // abrir el agente todavía
                const sinTab = modelo.hilos.some(x => x.nombre === m.hilo && (!x.vivo || x.archivado));
                void ui.orden(sinTab ? 'telar.ver' : 'telar.ir', { hilo: m.hilo });
                break;
            }
            case 'archivar': if (m.id) void ui.orden('telar.archivar', { hilo: m.id }); break;
            case 'retomar': if (m.id) void ui.orden('telar.retomar', { hilo: m.id }); break;
            case 'cerrar': if (m.id) void ui.orden('telar.cerrar', { hilo: m.id }); break;
            case 'descartar': if (m.id) void ui.orden('telar.descartar', { hilo: m.id }); break;
            case 'archivo': void ui.orden('telar.archivo'); break;
            case 'vincular': if (m.id) void ui.orden('telar.vincular', { hilo: m.id }, m.donde); break;
            case 'prioridad': if (m.id) void ui.orden('telar.prioridad', { hilo: m.id }, m.donde); break;
            case 'menu': if (m.id) void entidades.menuDe(`hilo:${m.id}`, m.donde); break;
            // la clave de la sección de un agente ya es su dirección (`agente:secretaria`)
            case 'menu-agente': if (m.id) void entidades.menuDe(m.id.startsWith('agente:') ? m.id : `agente:${m.id}`, m.donde); break;
            case 'ir-remoto': if (m.id) void ui.orden('telar.irRemoto', m.id); break;
            case 'menu-remoto': if (m.id) void ui.orden('telar.menuRemoto', m.id); break;
            case 'retomar-remoto': if (m.id) void ui.orden('telar.retomarRemoto', m.id); break;
            case 'abrir-barra': this.plegar(false); break;
            case 'seccion':
                if (m.id === '__archivo') { void ui.orden('telar.archivo'); break; }
                if (m.id) { this.plegado.alternar(m.id); this.refrescar(true); }
                break;
            case 'equipo': void ui.orden('telar.equipoVer', m.id); break;
            case 'colega': if (m.id) void ui.orden('telar.escribirColega', m.id); break;
            case 'home': if (m.id) void ui.orden('telar.seccion', m.id); break;
            case 'abrir-agente': if (m.id) {
                // uno de otra máquina (su carpeta todavía no llega a esta), allá
                const s = modelo.secciones.find(x => x.clave === m.id);
                void ui.orden('telar.agenteAbrir', { clave: m.id, nombre: s?.nombre ?? m.id, ...(s?.maquina ? { maquina: s.maquina } : {}) });
            } break;
            case 'app': if (m.id) void ui.orden('telar.app', m.id); break;
            case 'ver-maquina':
                void this.estado?.update('telar.hilos.maquina', !this.conMaquina()).then(() => this.refrescar(true));
                break;
            case 'ver-bandeja': this.comoSeVe.poner(this.enBandeja ? 'todos' : 'bandeja'); this.refrescar(true); break;
            case 'orden-grupo': if (m.id) {
                const [grupo, orden] = m.id.split(':');
                void this.estado?.update(`telar.orden.${grupo}`, orden === this.ordenDe(grupo) ? '' : orden).then(() => this.refrescar(true));
            } break;
            case 'cmd': if (m.id?.startsWith('telar.')) void ui.orden(m.id); break;
            // una fila del grupo DASHBOARD: ir a esa pestaña
            case 'dash': if (m.id) { const [accion, valor] = JSON.parse(m.id) as string[]; void ui.orden('telar.pestana', accion, valor); } break;
        }
    }

    alternarArchivo(): void {
        // buscando, con archivados que calzan: se pliega o se abre solo mientras dure lo escrito
        if (this.buscando() && this.archivoCalza > 0) {
            this.archivoBuscando = !(this.archivoBuscando ?? true);
            this.irAlArchivo = this.archivoBuscando;
            this.refrescar(true);
            return;
        }
        this.archivoAbierto = !this.archivoAbierto;
        // está dentro de HILOS: para verlo, HILOS abierta
        if (this.archivoAbierto && !this.plegado.abierta('__hilos', true)) this.plegado.alternar('__hilos');
        this.irAlArchivo = this.archivoAbierto;
        this.refrescar(true);
    }

    /** Plegarla o abrirla, y recordarlo. La terminal que se ve se mide de nuevo sola (su ResizeObserver). */
    private plegar(si: boolean): void {
        modos.poner('barra', si ? 'plegada' : 'abierta');   // avisa, y alCambiar la redibuja
    }

    private porPlegarse?: ReturnType<typeof setTimeout>;
    /** Redibujar cuando el próximo hilo cumple su rato sin actividad y pasa a los quietos: la lista se vuelve a dibujar solo si
     *  algo cambió, y que pase la hora no cambia nada de lo que se lee. */
    private alPlegarse(): void {
        clearTimeout(this.porPlegarse);
        const en = this.enBandeja && !this.plegada ? proximoQuieto([...modelo.hilos, ...this.otras.flatMap(m => m.hilos)].map(h => h.bandeja)) : undefined;
        // (a lo más un día: un setTimeout más largo que 2^31 ms corre al tiro)
        this.porPlegarse = en === undefined ? undefined : setTimeout(() => this.refrescar(), Math.min(en + 50, 864e5));
    }

    refrescar(forzar = false): void {
        if (!this.lista) return;
        this.alPlegarse();
        const html = this.plegada
            ? '<div class="plegada" data-accion="abrir-barra" title="mostrar la barra de hilos">'
                + '<span class="pliegue-barra">›</span><span class="vertical">hilos</span></div>'
            : this.html();
        const activo = this.dashboardActivo ? '\u0000dashboard' : this.mostrado ?? modelo.activo?.nombre;
        const seMovio = activo !== this.ultimoActivo;
        if (!forzar && !seMovio && html === this.ultimoHtml) return;
        this.ultimoActivo = activo; this.ultimoHtml = html;
        const mostrar = this.irAlArchivo ? '#archivo' : seMovio || forzar ? '.activa' : undefined;
        this.irAlArchivo = false;
        this.pintarLista(html, mostrar);
    }

    /** La ranura de la prioridad (componentes/prioridad.ts): chica, alta llena, media a medias, baja un aro; sin ella, un
     *  punto. En un hilo de esta máquina (`hilo`), un clic en ella abre su menú; en uno de otra solo se ve: allá se cambia. */
    private ranuraPrioridad(p: number | null | undefined, archivado = false, hilo = ''): Pieza {
        return senalPrioridad(nivelDe(String(p ?? '')), { tenue: archivado, ...hilo ? { hace: { accion: 'prioridad', id: hilo } } : {} });
    }

    /** La ranura de la atención de uno dormido (telar.dormir): un aro tenue, o su diana tenue si terminó y no lo has
     *  visto. O su glifo, tenue, si el modo los pone en la barra. */
    private ranuraDormido(nombre: string, at: string, sinVer: boolean, ayuda: string): Pieza {
        if (!glifos.enLaBarra()) return S.dormido(sinVer, ayuda);
        return { html: glifos.htmlHilo(nombre, estadoDe(at, !sinVer)), tono: 'tenue', ayuda };
    }

    /** La ranura de la atención mientras el hilo se va (se cierra, se archiva): un círculo que se vacía. */
    private ranuraSale(texto: string): Pieza {
        return S.sale(`${texto}…`);
    }

    /** La ranura de la atención (componentes/senales.ts): trabajando lleno, te espera un aro, terminó con algo adentro (ya
     *  visto, tenue); sin atención, vacía. O el glifo del hilo, si el modo los pone en la barra. */
    private ranuraAtencion(nombre: string, at: string, visto: boolean, ayuda: string): Pieza | null {
        if (!glifos.enLaBarra()) return S.atencion(at, visto, ayuda);
        const tono = visto ? 'tenue' : ({ trabajando: 'trabajando', espera: 'espera', termino: 'termino' } as Record<string, Tono>)[at];
        return { html: glifos.htmlHilo(nombre, estadoDe(at, visto)), tono, ayuda };
    }

    /** Si `nombre` es el hilo que la página muestra, visto desde una fila que lo representa en `maquinas` ("" es esta).
     *  `mostrado` es la clave de lo que se mira (navegador/app.ts, `mostrar`): el nombre a secas si vive aquí, o
     *  «rem:<máquina>:<hilo>» si se mira en otra (desde la mudanza, la página sigue al hilo a donde vive: uno llevado al
     *  servidor se mira así, y su fila es la de la foto). Comparar el nombre a secas dejaba sin marcar esas filas. */
    private esMostrado(nombre: string, maquinas: readonly (string | undefined)[]): boolean {
        if (!this.mostrado) return false;
        const { hilo, maquina } = partirVista(this.mostrado);
        if (hilo !== nombre) return false;
        const de = maquina === this.aqui ? '' : maquina;
        return maquinas.some(x => x !== undefined && x !== '?' && x === de);
    }

    /** Si la persona tiene abierto ese hilo: es el que la página muestra (o, sin una, el del foco) o el de la conversación de un panel. */
    private enUso(nombre: string, maquinas: readonly (string | undefined)[], activo = false): boolean {
        return (this.mostrado === undefined ? activo : this.esMostrado(nombre, maquinas)) || this.conversando() === nombre;
    }

    /** Dónde va un hilo de esta máquina en la bandeja, con lo que se acaba de ver aquí. */
    private bandejaDe(h: cli.JsonHilo): DeBandeja {
        return alDia(h, h.atencion === 'termino' && (h.sin_ver === false || this.esMostrado(h.nombre, ['', h.remoto, h.dueno])));
    }
    /** Lo mismo, de uno de la foto de otra. */
    private bandejaRemota(m: (typeof this.otras)[number], x: HiloDeFoto): DeBandeja {
        return alDia(x, x.atencion === 'termino' && (x.sin_ver === false || this.esMostrado(x.nombre, [m.nombre]) || modelo.vistoAqui(x.nombre, x.atencion_desde)));
    }

    /** Lo de la bandeja del hilo que la página llama `que` («Faro», o «rem:servidor:Riego» para uno de otra máquina): de él,
     *  la barra de la derecha saca sus decisiones (web/lado.ts). undefined, si no se sabe de él. */
    bandejaDeClave(que: string): DeBandeja | undefined {
        if (!que.startsWith('rem:')) {
            const h = modelo.porNombre(que);
            return h ? this.bandejaDe(h) : undefined;
        }
        const resto = que.slice(4), i = resto.indexOf(':');
        const m = this.otras.find(x => x.nombre === resto.slice(0, i));
        const x = m?.hilos.find(y => y.nombre === resto.slice(i + 1));
        // una ventana de aquí que mira allá también está en la lista de aquí, con lo de las dos (telar.bandeja.poner)
        if (m && x) return this.bandejaRemota(m, x);
        const aqui = modelo.porNombre(resto.slice(i + 1));
        return aqui ? this.bandejaDe(aqui) : undefined;
    }

    /** Dónde va cada hilo de la bandeja, de aquí y de las otras máquinas, sin mirar el mundo ni el modo puestos: lo que espera en
     *  cada mundo, donde se elige uno (web/partida.ts). */
    bandejas(): { mundo?: string; bandeja: DeBandeja }[] {
        const ya = new Set(modelo.hilos.filter(h => h.remoto).map(h => `${h.remoto}|${h.nombre}`));
        return [...modelo.hilos.filter(h => !h.archivado).map(h => ({ mundo: h.mundo, bandeja: this.bandejaDe(h) })),
            ...this.otras.flatMap(m => m.hilos.filter(x => x.vivo && !ya.has(`${m.nombre}|${x.nombre}`)).map(x => ({ mundo: x.mundo, bandeja: this.bandejaRemota(m, x) })))];
    }

    /** La fila de un hilo de otra máquina, de su foto: un clic va a su terminal allá. `hondo`: cuántos niveles cuelga
     *  (bajo su agente o su padre), con «↳»; `visible`, el nombre que se muestra si no es el suyo. */
    private filaRemota(m: (typeof this.otras)[number], x: HiloDeFoto, hondo = 0, visible = '', bajo = '', b?: EnBandeja): string {
        const at = x.atencion ?? 'ninguna';
        // terminó y ya se vio: lo dice su máquina; o se vio aquí recién (lo local), o es el que la página muestra
        const mirado = this.esMostrado(x.nombre, [m.nombre]);
        const visto = at === 'termino' && (x.sin_ver === false || mirado || modelo.vistoAqui(x.nombre, x.atencion_desde));
        const saliendo = modelo.saliendo.get(x.nombre);
        // fuera de línea (telar.alcance): inalcanzable, ni vivo ni dormido; lo que dijo antes de irse va en la ayuda
        const estadoM = m.fuera ? `\n${ayudaInalcanzable(m, x)}`
            : m.en_linea ? '' : `\n${m.nombre} está apagado${m.edad !== null ? ` hace ${haceCorto(new Date(Date.now() - m.edad * 1000).toISOString())}` : ''}`;
        const id = `${m.nombre}|${x.nombre}`;
        const unidad = this.unidadDe(x, visible || x.nombre, bajo);
        return item({
            clases: ['remota'], activa: mirado && !this.dashboardActivo, apagada: !m.en_linea, tenue: b?.tenue, saliendo: !!saliendo, hondo,
            accion: 'ir-remoto', id,
            datos: { grupo: 'hilos', busca: this.buscaRemota(m.nombre, x) },
            ayuda: `${m.nombre}:${x.nombre}${x.relativa ? `\n${x.relativa}` : ''}${unidad.ayuda ? `\n${unidad.ayuda}` : ''}${this.seNombra(x.padre) ? `\ncuelga de «${x.padre}»` : ''}${x.resumen ? `\n${unaLinea(x.resumen)}` : ''}${estadoM}${b?.queEspera.length ? `\n${diceEspera(b)}` : ''}`,
            // un hijo no dice su prioridad: hereda la de su padre (la ranura queda, vacía)
            inicio: [hondo && !b?.suelto ? null : this.ranuraPrioridad(x.prioridad),
                saliendo ? this.ranuraSale(saliendo.texto)
                    : m.fuera ? this.ranuraEspera(x.nombre, b, true, ayudaInalcanzable(m, x)) ?? S.inalcanzable(ayudaInalcanzable(m, x))
                    : x.dormido && x.vivo ? this.ranuraEspera(x.nombre, b, true, ayudaDormido(false, '', m.nombre))
                        ?? this.ranuraDormido(x.nombre, at, at === 'termino' && !visto, ayudaDormido(at === 'termino' && !visto, '', m.nombre))
                    : this.ranuraEspera(x.nombre, b, false, at === 'trabajando' ? SIGUE : '') ?? this.ranuraAtencion(x.nombre, at, visto, NOMBRE_ATENCION[at] ?? ''),
                this.columnaMaquina(m.nombre, `vive en ${m.nombre}`)],
            prefijo: [...hondo && !b?.suelto ? [{ icono: I.hijo }] : [], ...unidad.prefijo],
            titulo: visible || x.nombre,
            sufijo: unidad.sufijo,
            aviso: this.avisos(x, b),
            meta: saliendo ? { texto: saliendo.texto } : undefined,
            acciones: this.desplegar(b),
            // ⋯: lo que se hace con un hilo de otra máquina desde aquí (traerlo a esta)
            menu: { accion: 'menu-remoto', id, icono: I.menu, ayuda: 'más: verlo, despertarlo, traerlo aquí o llevarlo a otra máquina' },
        });
    }

    /** En la bandeja, la ranura de uno que espera: el círculo de su clase de espera (componentes/senales.ts), o su glifo con la
     *  misma marca; `null` si no espera (o en la vista de todos). Manda sobre su atención: uno que trabaja y además espera dice lo
     *  que espera, y su globo que sigue trabajando. `sinAgente`: duerme o está fuera de línea; `ayuda`, lo demás que dice el globo. */
    private ranuraEspera(nombre: string, b: EnBandeja | undefined, sinAgente = false, ayuda = ''): Pieza | null {
        if (!b?.por.length) return null;
        const clase = S.claseDeEspera(b.por);
        const p = S.espera(clase, sinAgente, [diceEspera(b), ayuda].filter(Boolean).join('\n'));
        return glifos.enLaBarra() ? { html: glifos.htmlHilo(nombre, GLIFO_ESPERA[clase]), tono: p.tono, ayuda: p.ayuda } : p;
    }

    /** Lo que avisa el final de una fila: sus notas y, en la bandeja, los suyos plegados en ella. */
    private avisos(h: Parameters<typeof avisoNotas>[0], b: EnBandeja | undefined): Pieza[] {
        const notas = avisoNotas(h), s = b?.suyos;
        const abrir = s && { ayuda: `${this.diceSuyos(s)}: ${s.abiertos ? 'plegarlos' : 'desplegarlos'}`, hace: { accion: 'seccion', id: s.clave } };
        return [...notas ? [notas] : [],
            ...abrir && s.estado === 'trabaja' ? [{ ...S.atencion('trabajando')!, ...abrir }] : [],
            ...abrir ? [{ icono: I.hijo, texto: String(s.cuantos), tono: 'tenue' as Tono, ...abrir }] : []];
    }
    private diceSuyos(s: NonNullable<EnBandeja['suyos']>): string {
        return `${s.cuantos} ${s.cuantos === 1 ? 'hilo más' : 'hilos más'} de este proyecto${s.estado === 'trabaja' ? ', alguno trabajando' : ''}`;
    }
    /** Lo mismo entre las acciones que aparecen al pasar el mouse, que tapan el final de la fila. */
    private desplegar(b: EnBandeja | undefined): Accion[] {
        const s = b?.suyos;
        return s ? [{ accion: 'seccion', id: s.clave, icono: s.abiertos ? I.abierto : I.plegado, texto: String(s.cuantos),
            ayuda: `${this.diceSuyos(s)}: ${s.abiertos ? 'plegarlos' : 'desplegarlos'}` }] : [];
    }

    /** De qué unidad es un hilo, en su fila: `prefijo`, el ícono de su tipo; `sufijo`, su nombre, si el del hilo (`visible`)
     *  no la nombra ya ni cuelga de uno de la misma (`bajo`, la ruta de la de su padre); `ayuda`, las dos cosas para el globo.
     *  De uno sin proyecto, en qué carpeta está, si alguna. Una unidad de otro mundo no se nombra. */
    private unidadDe(h: { nombre: string; proyecto?: cli.JsonProyectoDeHilo | null; sin_proyecto?: boolean; relativa?: string; vinculado?: boolean },
        visible: string, bajo = ''): { prefijo: Pieza[]; sufijo: Pieza[]; ayuda: string } {
        const p = h.proyecto;
        if (p) {
            if (!mundo.seVe(p.mundo) && !this.familia.has(h.nombre)) return { prefijo: [], sufijo: [], ayuda: '' };
            const ayuda = `${p.tipo}: ${p.nombre}`;
            return { prefijo: [{ icono: iconoDe(p.icono), tono: 'tenue', ayuda }], ayuda,
                sufijo: p.ruta === bajo || nombraUnidad(visible, p) ? [] : [{ texto: p.nombre, tono: 'tenue', ayuda }] };
        }
        if (!h.sin_proyecto) return { prefijo: [], sufijo: [], ayuda: '' };
        // su carpeta, si se lo vinculó a una (de uno de otra máquina, si no es la raíz, donde arranca el que no tiene)
        const en = h.vinculado === false || !h.relativa || h.relativa === '.' ? '' : `en ${h.relativa}`;
        return { prefijo: [], sufijo: en ? [{ texto: en, tono: 'tenue', ayuda: `${en}, que no es una unidad` }] : [],
            ayuda: en ? `${en}, sin proyecto` : 'sin proyecto' };
    }

    /** el hilo que se mira y los suyos (`repartir`): se nombran aunque sean de otro mundo, porque se ven */
    private familia: ReadonlySet<string> = new Set();

    /** Si una ayuda puede nombrar a ese hilo (el padre de otro, quien lo abrió): uno de otro mundo no se nombra. */
    private seNombra(nombre: string | undefined): boolean {
        return !!nombre && (this.familia.has(nombre)
            || mundo.seVeNombre(nombre, this.otras.flatMap(m => [...m.hilos, ...(m.archivados ?? [])])));
    }

    /** Lo mismo con quien abrió un hilo: el hilo y, si es de un agente, el agente. */
    private abridorSeNombra(a: { por: string; agente?: string }): boolean {
        const s = a.agente ? modelo.secciones.find(x => x.clave === `agente:${a.agente}`) : undefined;
        return this.seNombra(a.por) && (!s || this.familia.has(s.nombre) || mundo.seVeAgente(s));
    }

    /** La fila de un archivado de otra máquina, de su foto, en ARCHIVO: tenue como los de aquí, con su máquina en la
     *  columna de dónde vive. Un clic muestra su conversación (allá); al pasar el mouse, «retomar en M», que lo abre allá
     *  con su conversación; su ⋯, el de un hilo de otra máquina. */
    private filaArchivadaAlla(m: (typeof this.otras)[number], x: ArchivadoDeFoto): string {
        const id = `${m.nombre}|${x.nombre}`;
        const retomar: Accion = { accion: 'retomar-remoto', id, icono: I.retomar,
            ayuda: `retomar en ${m.nombre}: su conversación vive allá, y se abre allá` };
        return item({
            clases: ['remota'], activa: this.esMostrado(x.nombre, [m.nombre]) && !this.dashboardActivo, apagada: true, accion: 'ir-remoto', id,
            datos: { grupo: 'hilos', busca: `${x.nombre} ${x.relativa ?? ''} ${m.nombre}` },
            ayuda: [`${m.nombre}:${x.nombre}`, x.relativa, `archivado en ${m.nombre}: retomarlo lo abre allá`,
                this.seNombra(x.padre) ? `cuelga de «${x.padre}»` : ''].filter(Boolean).join('\n'),
            inicio: [this.ranuraPrioridad(x.prioridad, true), null, this.columnaMaquina(m.nombre, `archivado en ${m.nombre}`)],
            titulo: x.nombre,
            meta: { texto: haceCorto(x.actividad || x.visto || '') },
            acciones: [retomar],
            menu: { accion: 'menu-remoto', id, icono: I.menu, ayuda: 'más: verlo, retomarlo allá o llevarlo a otra máquina' },
        });
    }

    /** La fila de un hilo de esta máquina (o de un [remotos] que la lista ya trae). `grupo`: el buscador que la filtra
     *  («hilos», «archivo»), si alguno; `hondo` y `visible`, como en filaRemota; `acciones`, las suyas al pasar el mouse,
     *  antes de las de todo hilo (la casa de un agente); `agente`: es el hilo de siempre de un agente residente (su
     *  nombre en otro color); `bajo`, la unidad del hilo del que cuelga su fila; `bandeja`, lo de la bandeja, si va en ella. */
    private fila(h: cli.JsonHilo, o: { seccion?: Seccion; grupo?: string; hondo?: number; visible?: string; acciones?: Accion[]; agente?: boolean; bajo?: string; bandeja?: EnBandeja } = {}): string {
        const seccion = o.seccion ?? 'hilo', hondo = o.hondo ?? 0, b = o.bandeja;
        // el que la página muestra ahora está a la vista: lo que terminó ahí ya se ve
        // la que se mira: por su nombre, o por la clave de otra máquina si esta fila la representa aquí (una ventana que
        // mira allá, `remoto`, o uno archivado aquí que es de allá, `dueno`)
        const mirado = this.esMostrado(h.nombre, ['', h.remoto, h.dueno]);
        const visto = h.atencion === 'termino' && (!h.sin_ver || mirado);
        const marcada = this.mostrado !== undefined ? mirado : h.activo;
        const archivado = !h.vivo || seccion === 'archivado';
        // lo que está en curso lo dice un círculo que se mueve en su ranura (componentes/circulo.ts), y la meta, quieta:
        // cerrándose o archivándose, se vacía donde va la atención; viajando a otra máquina, gira donde va el lugar
        const saliendo = modelo.saliendo.get(h.nombre);
        const sale = saliendo?.texto ?? modelo.ocupados.get(h.nombre)?.replace(/…$/, '');
        const viaja = modelo.mudando.get(h.nombre);
        // dónde vive: el punto tenue si es en otra máquina y esta ventana solo lo mira (con la columna ancha, su nombre)
        // uno archivado aquí que es de otra máquina (`dueno`: su conversación vive allá) lleva el de esa
        const lugar: Pieza | null = viaja !== undefined ? S.viaja(`viajando a ${viaja}…`)
            : h.dueno ? this.columnaMaquina(h.dueno, `es de ${h.dueno}: su conversación vive allá, y retomarlo lo abre allá`)
            : this.columnaMaquina(h.remoto === '?' ? '?' : h.remoto ?? '',
                h.remoto ? (h.remoto === '?' ? 'conectado a otra máquina' : `vive en ${h.remoto}`) : '');
        // antes del nombre: de qué agente es, o quién lo abrió (salvo que ya cuelgue de él con su «↳»: no se repite)
        const prefijo: Pieza[] = [];
        // El «↳» es solo de un hijo puesto bajo su padre (`hondo`): uno suelto, cuyo padre no está a la vista, no lo lleva
        // (parecía colgar del de arriba, que no era su padre); quién lo abrió y de quién cuelga, en la ayuda. El de un
        // agente lleva su letra: dice de quién es sin dibujarlo como hijo
        if (h.icono) prefijo.push({ texto: h.icono, tono: 'agente', ayuda: `de agente:${h.agente}` });
        else if (h.abierto_por?.icono && !hondo && this.abridorSeNombra(h.abierto_por)) {
            prefijo.push({ texto: h.abierto_por.icono, tono: 'tenue', ayuda: `lo abrió agente:${h.abierto_por.agente} (desde «${h.abierto_por.por}»)` });
        }
        // un hijo en su propia rama: la rama en vez del «↳» (también dice que cuelga), y aunque su padre no esté a la vista
        if (h.rama) prefijo.push({ icono: I.rama, tono: 'tenue', ayuda: `en su rama ${h.rama.rama}, que sale de ${h.rama.base}: la fusiona su padre` });
        else if (hondo && !b?.suelto) prefijo.push({ icono: I.hijo });
        // y justo antes del nombre, el tipo de la unidad de la que es
        const visible = o.visible || cli.nombreVisible(h);
        const unidad = this.unidadDe(h, visible, o.bajo);
        prefijo.push(...unidad.prefijo);
        // uno sin proyecto: vincularlo, siempre a la vista (también en el teléfono) y otra vez entre las que flotan, que tapan
        // el final de la fila
        const vincular: Accion[] = h.sin_proyecto && !archivado && !saliendo ? [{ accion: 'vincular', id: h.nombre, icono: I.vincular,
            ayuda: 'vincular a un proyecto…' }] : [];
        // al pasar el mouse, dos maneras de sacarlo de la lista: archivar lo guarda (en ARCHIVO, con su conversación, para
        // retomarlo después); descartar lo termina y lo saca (la conversación queda en disco, sin botón para volver). Sin
        // tab que cerrar, lo único que cabe es volver a abrirlo. Antes, las de quien la pone (la casa de un agente), que no
        // dependen de cómo está el hilo
        const acciones: Accion[] = [...this.desplegar(b), ...o.acciones ?? [], ...vincular, ...modelo.ocupados.has(h.nombre) || saliendo ? [] : archivado
            ? [{ accion: 'retomar', id: h.nombre, icono: I.retomar, ayuda: 'retomar: abre el agente con su conversación' },
                { accion: 'descartar', id: h.nombre, icono: I.descartar, peligro: true, ayuda: 'descartar: sale del archivo (pregunta antes; su conversación queda en disco)' }]
            : [{ accion: 'archivar', id: h.nombre, icono: I.archivar, ayuda: 'archivar: lo cierra y lo guarda en ARCHIVO, con su conversación, para retomarlo después' },
                { accion: 'cerrar', id: h.nombre, icono: I.descartar, peligro: true, ayuda: 'descartar: lo termina y lo saca de la lista, sin guardarlo en ARCHIVO (pregunta antes; para guardarlo, archivar)' }]];
        return item({
            variante: o.agente ? 'agente' : 'normal',
            activa: marcada && !this.dashboardActivo, apagada: archivado, tenue: b?.tenue, saliendo: !!saliendo, hondo,
            datos: { hilo: h.nombre, ...(o.grupo ? { grupo: o.grupo, busca: this.buscaDe(h) } : {}) },
            arrastrable: true,
            ayuda: [this.tooltip(h, unidad.ayuda), diceEspera(b)].filter(Boolean).join('\n'),
            // al principio, todos los íconos, cada uno en su ranura aunque esté vacía: así los nombres empiezan siempre
            // en el mismo lugar. Prioridad · semáforo · dónde vive. Un hijo no dice su prioridad: hereda la de su padre
            inicio: [hondo && !b?.suelto ? null : this.ranuraPrioridad(h.prioridad, seccion === 'archivado', saliendo ? '' : h.nombre),
                sale !== undefined ? this.ranuraSale(sale)
                    : h.alcanzable === false && h.vivo ? this.ranuraEspera(h.nombre, b, true, this.ayudaFuera(h)) ?? S.inalcanzable(this.ayudaFuera(h))
                    : h.dormido && h.vivo ? this.ranuraEspera(h.nombre, b, true, ayudaDormido(false, h.dormido.desde, h.remoto && h.remoto !== '?' ? h.remoto : ''))
                        ?? this.ranuraDormido(h.nombre, h.atencion, !!h.sin_ver && !visto,
                        ayudaDormido(!!h.sin_ver && !visto, h.dormido.desde, h.remoto && h.remoto !== '?' ? h.remoto : ''))
                    : this.ranuraEspera(h.nombre, b, false, h.atencion === 'trabajando' ? SIGUE : b?.por.includes('respuesta') ? 'terminó y no lo has visto: ⌥S' : '')
                        ?? this.ranuraAtencion(h.nombre, h.atencion, visto, visto ? 'terminó (ya lo viste)' : h.sin_ver ? 'terminó y no lo has visto: ⌥S' : NOMBRE_ATENCION[h.atencion] ?? ''),
                lugar],
            prefijo,
            titulo: visible,
            sufijo: [...unidad.sufijo, ...h.publico ? [S.publico('público: lo ven las otras personas del bus (EQUIPO); ⋯ para hacerlo privado')] : []],
            // lo que tiene: sus notas (web/notas-hilo.ts), el ícono y cuántas (en violeta si hay nuevas de un hilo o un
            // agente); al final, donde un nombre largo no lo corta
            aviso: this.avisos(h, b),
            // al final, solo su última modificación: el último prompt a su agente (un clic no cuenta)
            meta: sale !== undefined ? { texto: sale } : viaja !== undefined ? { texto: `→ ${viaja}`, ayuda: `viajando a ${viaja}…` } : { texto: haceCorto(ultimaDe(h)) },
            // ⋯ el menú del hilo (ordenes.ts): renombrar, vincular, prioridad, llevar…
            menu: { accion: 'menu', id: h.nombre, icono: I.menu, ayuda: 'más: llevar a otra máquina, renombrar, vincular, prioridad…' },
            fijas: vincular,
            acciones,
        });
    }

    /** En qué busca el buscador de un hilo de esta máquina: su nombre, su carpeta, su unidad (la que su fila nombra) y dónde vive. */
    private buscaDe(h: cli.JsonHilo): string {
        return `${cli.nombreVisible(h)} ${h.nombre} ${h.relativa ?? ''} ${this.unidadDe(h, '').ayuda} ${h.remoto || this.aqui}`;
    }
    /** Lo mismo, de uno de otra máquina. */
    private buscaRemota(maquina: string, x: HiloDeFoto): string {
        return `${x.nombre} ${x.relativa ?? ''} ${this.unidadDe(x, '').ayuda} ${maquina}`;
    }

    /** La ranura de dónde vive un hilo: `maquina` vacía es esta. Angosta, el punto tenue para los de otra máquina (vacía si
     *  es de aquí); ancha (el botón de las máquinas junto a buscar), el nombre de la máquina de cada uno, también el de esta. */
    private columnaMaquina(maquina: string, titulo: string): Pieza | null {
        if (!this.conMaquina()) return maquina ? S.remoto(titulo) : null;
        const nombre = maquina === '?' ? '?' : maquina || this.aqui || '·';
        return { texto: nombre, ancho: this.anchoMaquina, tono: maquina ? 'atencion' : 'tenue',
            ayuda: titulo || `vive aquí${this.aqui ? ` (${this.aqui})` : ''}` };
    }

    /** Bajo la cabecera de HILOS: el buscador (filtra los vivos y los archivados) y los órdenes (valen para los dos).
     *  Un clic en el orden que ya rige vuelve al de telar. Además, la bandeja o todos, y ⇄: ver la máquina de cada uno. ARCHIVO no tiene los
     *  suyos: dos buscadores en la misma sección confundían. */
    private herramientas(orden_: Orden): PropsHerramientas {
        const maquina = `<span class="ord i${this.conMaquina() ? ' si' : ''}" data-accion="ver-maquina" title="${this.conMaquina() ? 'ver solo una marca en los hilos de otra máquina' : 'ver en qué máquina vive cada hilo'}">${I.maquinas}</span>`;
        const bandeja = `<span class="ord i${this.enBandeja ? ' si' : ''}" data-accion="ver-bandeja" title="${this.enBandeja ? 'la bandeja: los que te esperan, los que trabajan y los de hace poco, con los quietos plegados y sin el archivo; un clic muestra todos los hilos, sin plegar' : 'se ven todos; un clic deja los que te esperan, los que trabajan y los de hace poco, y pliega los quietos (la bandeja)'}">${I.bandeja}</span>`;
        // la banda de herramientas: la barra del buscador (con su línea abajo, de borde a borde) y a su derecha el grupo de
        // ordenar (su ícono padre y las opciones, entre dos cortes en su púrpura: orden.ts), la bandeja y las máquinas
        return { grupo: 'hilos', placeholder: 'hilos',
            ayuda: 'buscar por nombre, carpeta o máquina, también en el archivo · ⏎ abre el primero · ⎋ borra',
            orden: { opciones: ORDENES(this.enBandeja), activa: orden_ }, extra: bandeja + maquina };
    }

    /** La ayuda de la ventana de aquí de un hilo cuya máquina está fuera de línea (telar.alcance): con su foto si la
     *  hay; si no, con lo que dice la lista. */
    private ayudaFuera(h: cli.JsonHilo): string {
        const desde = h.fuera_de_linea_desde ? Date.parse(h.fuera_de_linea_desde) : NaN;
        const m: MaquinaAlcance = fueraDe(h.remoto ?? '', this.otras)
            ?? { nombre: h.remoto ?? '', en_linea: false, fuera: true, edad: Number.isNaN(desde) ? null : (Date.now() - desde) / 1000 };
        return ayudaInalcanzable(m, { vivo: h.vivo, dormido: h.dormido, atencion: h.atencion });
    }

    /** `unidad`: de qué unidad es, o que no es de ninguna (`unidadDe`). */
    private tooltip(h: cli.JsonHilo, unidad = ''): string {
        const visible = cli.nombreVisible(h);
        const l: string[] = [...(visible !== h.nombre ? [visible] : []),
            `${h.nombre}${h.id !== h.nombre ? ` · ${h.id}` : ''} · ${h.relativa || 'sin carpeta'}`];
        const datos: string[] = [];
        if (unidad) datos.push(unidad);
        else if (h.arquetipo) datos.push(h.arquetipo);
        if (h.remoto) datos.push(h.remoto === '?' ? 'en otra máquina' : `vive en ${h.remoto}`);
        if (h.dueno) datos.push(`es de ${h.dueno}: retomarlo lo abre allá`);
        if (!h.vivo) datos.push('no vivo');
        else if (h.alcanzable === false) datos.push(this.ayudaFuera(h).replace(/\n/g, ' '));
        else if (h.dormido) datos.push(ayudaDormido(false, h.dormido.desde, h.remoto && h.remoto !== '?' ? h.remoto : ''));
        if (h.publico) datos.push('público');
        if (h.abierto_por && this.abridorSeNombra(h.abierto_por)) datos.push(`lo abrió ${h.abierto_por.agente ? `agente:${h.abierto_por.agente}` : `«${h.abierto_por.por}»`}`);
        if (h.padre && h.padre !== h.abierto_por?.por && this.seNombra(h.padre)) datos.push(`cuelga de «${h.padre}»`);
        if (h.rama) datos.push(`rama ${h.rama.rama} (desde ${h.rama.base})`);
        if (GLIFO[h.atencion] && h.alcanzable !== false) datos.push(`${GLIFO[h.atencion]} ${NOMBRE_ATENCION[h.atencion] ?? h.atencion}`);
        if (h.prioridad) datos.push(`prioridad ${PRIORIDAD[h.prioridad]} ${['', 'alta', 'media', 'baja'][h.prioridad]}`);
        if (h.tiempo >= 60) datos.push(`hoy ${duracion(h.tiempo)}`);
        if (h.actividad) datos.push(`último prompt hace ${hace(h.actividad)}`);
        if (h.visto) datos.push(`último foco hace ${hace(h.visto)}`);
        if (datos.length) l.push(datos.join(' · '));
        // de su ficha, cada cosa en una línea del globo, con su marca delante (un pendiente puede tener miles de
        // caracteres): el estado, y los pendientes abiertos, los en curso primero, hasta PENDIENTES_GLOBO; los hechos no
        const f = h.ficha;
        if (f?.estado) l.push('', `› ${unaLinea(f.estado, LINEA - 2)}`);
        else if (f?.nota) l.push('', unaLinea(f.nota));
        const abiertos = (f?.pendientes ?? []).filter(p => !p.hecho);
        const orden = [...abiertos.filter(p => p.en_curso), ...abiertos.filter(p => !p.en_curso)];
        for (const p of orden.slice(0, PENDIENTES_GLOBO)) l.push(`${p.en_curso ? '▣' : '☐'} ${unaLinea(p.texto, LINEA - 2)}`);
        if (orden.length > PENDIENTES_GLOBO) l.push(`+${orden.length - PENDIENTES_GLOBO} pendientes`);
        return l.join('\n');
    }

    private html(): string {
        // sin API, la lista sigue (es lo último que se supo); la caída, la sesión y el multiplexor los dice la franja de
        // avisos, arriba (web/vigia.ts). Sin ninguna lista leída todavía, nada que mostrar
        if (!modelo.leido && !modelo.hilos.length) return `<div class="nota">${modelo.caido() ? 'todavía sin la lista de hilos' : 'leyendo los hilos…'}</div>`;
        // «cerrando…» dura hasta que el hilo ya no se ve (aquí ni en la foto de su máquina), o se vence
        for (const [n, x] of modelo.saliendo) {
            const sigue = modelo.enLista.some(y => y.nombre === n) || this.otras.some(m => m.hilos.some(y => y.vivo && y.nombre === n));
            if (!sigue || Date.now() > x.hasta) modelo.saliendo.delete(n);
        }
        this.enOtra = new Map([
            ...this.otras.flatMap(m => m.hilos.filter(x => x.vivo).map(x => [x.nombre, m.nombre] as [string, string])),
            ...modelo.hilos.filter(x => x.remoto && x.remoto !== '?' && x.vivo).map(x => [x.nombre, x.remoto!] as [string, string]),
        ]);
        // sin hilos (sin la sesión, o sin ninguno todavía), las pestañas del dashboard igual, y debajo por qué no hay más
        const sinHilos = modelo.hilos.length ? ''
            : !modelo.viva ? '<div class="nota">sin hilos</div>'
            : '<div class="aviso">ningún hilo todavía.<br><br><a data-accion="cmd" data-id="telar.nuevo">abrir uno</a></div>';
        // grupos con cabecera plegable, en este orden: DASHBOARD, AGENTES, HILOS (con ARCHIVO adentro, al final: un
        // submenú), las secciones propias y EQUIPO. Los tres primeros empiezan abiertos (es donde se trabaja); los
        // demás y ARCHIVO, cerrados (se miran de vez en cuando). Dentro de cada grupo, los que tienen tab primero
        const vivosPrimero = (l: cli.JsonHilo[]) => [...l.filter(x => x.vivo), ...l.filter(x => !x.vivo)];
        // cada grupo es una sección (componentes/seccion.ts): su cabecera plegable y, abierta, lo suyo. Al final se
        // juntan, con el separador entre ellas. El ‹ que pliega la barra entera es de la barra y no de una sección: va en
        // su primera fila, la franja de avisos (web/franja.ts)
        const grupos: string[] = [];
        const abierta = (clave: string, porDefecto: boolean) => this.plegado.abierta(clave, porDefecto);

        // el dashboard: una fila por pestaña (ahora, tareas, el correo…), en el orden de `[dashboard]`. Es el lugar
        // al que se vuelve varias veces al día: encabeza la lista. Algo nuevo en una (el `aviso` de un bloque: chats sin
        // leer) es un punto al final. Sin la letra que la abría: nadie la usaba y una tecla suelta disparaba algo sin querer. La
        // que tiene atajo (con modificador, «⌥W») lo dice en su globo
        grupos.push(seccion({ clave: '__dashboard', titulo: 'dashboard', abierta: abierta('__dashboard', true),
            ayuda: 'el día: agenda, tareas, correo y lo que traigan los proveedores',
            filas: () => this.pestanasDashboard().map(p => item({ variante: 'enlace',
                activa: this.dashboardActivo && !this.appActiva && p.clave === this.pestanaActiva,
                accion: 'dash', id: JSON.stringify([p.accion, p.valor]),
                ayuda: p.atajo ? `${p.nombre} · ${p.atajo}` : p.nombre,
                inicio: [null], titulo: p.nombre,
                aviso: p.aviso ? S.nuevo(p.aviso) : undefined })).join('') }));
        if (sinHilos) return secciones(grupos) + sinHilos;

        // los agentes residentes: uno por línea (su hilo de siempre, el de su nombre). Su casa (bitácora, memoria,
        // archivos) es una acción de las que aparecen al pasar el mouse, y en el teléfono está en su ⋯. Un agente sin hilo
        // abierto sale igual, tenue, y su línea abre su hilo. Sus otros hilos van en HILOS, con su ícono
        const agentes = modelo.secciones.filter(s => s.grupo === 'agentes');
        const verTodos: Accion = { accion: 'cmd', id: 'telar.agentesVer', icono: I.lista, ayuda: 'todos los agentes: su estado, sus encargos, encargar y rotar' };
        const crear = A.nuevo({ accion: 'cmd', id: 'telar.agenteNuevo' }, 'agente nuevo: un agente residente, su carpeta con CLAUDE.md y agente.toml');
        // los que el modo puesto no muestra (`agentes`, ⚙ modos) no se esconden sin decirlo: la cabecera dice cuántos se
        // ven, y si no se ve ninguno, una fila lo dice y lleva a elegirlos
        // (de los del mundo puesto: los de otro no se cuentan ni en «muestra 2 de 5»)
        const delMundo = mundo.agentesQueSeVen(agentes, modelo.hilos);
        const delModo = delMundo.filter(a => modos.seVeAgente(a.clave)).length;
        // quién se ve y dónde (vistas/hilos-familia.ts): el modo puesto puede filtrar por etiquetas (web/modos.ts; un hijo
        // sin etiquetas propias lleva las de su padre, y así hacia arriba) y el mundo puesto (web/mundo.ts) deja ver lo
        // suyo y lo sin clasificar. El hilo que se está mirando no se esconde, ni su familia: sus padres, para que quede
        // anidado, y sus descendientes, que se ven con él. En todos los modos
        // (`mundo.enElPuesto`): la barra está siempre a la vista, y una pantalla compartida en el trabajo no muestra
        // lo personal, ni cuántos son
        const padreDeNombre = new Map<string, string>([
            ...modelo.hilos.map(y => [y.nombre, y.padre || ''] as [string, string]),
            ...this.otras.flatMap(m => m.hilos.map(y => [y.nombre, y.padre || ''] as [string, string]))]);
        const etiquetasDe = new Map<string, string[]>([...modelo.hilos.map(y => [y.nombre, y.etiquetas ?? []] as [string, string[]]),
            ...this.otras.flatMap(m => m.hilos.map(y => [y.nombre, y.etiquetas ?? []] as [string, string[]]))]);
        const reparto = repartir({ mostrado: this.mostrado ? partirVista(this.mostrado).hilo : this.mostrado, padres: padreDeNombre, etiquetas: etiquetasDe,
            agentes: agentes.map(a => a.nombre), modo: modos.seVe, mundo: mundo.enElPuesto });
        const familia = this.familia = reparto.familia;
        // los hilos abiertos que no reclama nadie: los de esta máquina y, después, los de las otras (de su foto,
        // solo los vivos; un hilo que la lista ya trae, uno de [remotos], no se repite). Cada uno dice dónde vive
        const ordenH = this.ordenDe('hilos');
        // (los de un agente que no son su hilo de siempre también van aquí, con su ícono: son trabajo como cualquiera)
        const deAgente = (y: cli.JsonHilo) => { const s = modelo.seccionDe(y.nombre); return !s || (s.grupo === 'agentes' && s.nombre !== y.nombre); };
        // el hilo de un agente que vive en otra máquina va en AGENTES desde la foto de allá, tenga o no su carpeta aquí
        const esAgente = (n: string) => agentes.some(a => n === a.nombre);
        // lo que el modo y el mundo puestos dejan ver (`reparto`, arriba)
        const { seVe } = reparto;
        const sueltos = vivosPrimero(modelo.enLista.filter(deAgente).filter(y => !esAgente(y.nombre) && seVe(y.nombre, y.etiquetas, y.mundo)));
        const yaEstan = new Set(modelo.hilos.filter(x => x.remoto).map(x => `${x.remoto}|${x.nombre}`));
        const deOtras = this.otras.flatMap(m => m.hilos.filter(x => x.vivo && !esAgente(x.nombre) && !yaEstan.has(`${m.nombre}|${x.nombre}`)
            && seVe(x.nombre, x.etiquetas, x.mundo)).map(x => ({ m, x })));
        // los de esta máquina y los de las otras, en una sola lista: el orden elegido vale para todos (en la página
        // del servidor, los del laptop vienen de su foto, y antes quedaban al final sin ordenar)
        type FilaH = { aqui: cli.JsonHilo } | { m: (typeof deOtras)[number]['m']; x: HiloDeFoto };
        // en la bandeja, sin mirar su estado: ni que espere, ni desde cuándo está así (lo que `ultimaDe` usa de uno sin prompt anotado)
        const enBandeja = this.enBandeja;
        const ordenarH = (l: FilaH[]) => ordenarPor<FilaH>(l, ordenH, f => 'aqui' in f
            ? { ...deLista(f.aqui), ...enBandeja ? { ultima: f.aqui.actividad || '' } : {} }
            : { prioridad: f.x.prioridad, atencion: f.x.atencion, nombre: f.x.nombre, ultima: '' }, enBandeja);
        const todos = ordenarH([...sueltos.map(aqui => ({ aqui })), ...deOtras]);
        // los hijos (los que abrió otro hilo de la lista: `abierto_por`) van justo bajo su padre, sangrados, en el
        // orden elegido entre ellos; el orden manda solo entre los de arriba (vistas/hilos-familia.ts, `anidar`). Del
        // que cuelga: el que se le puso (`telar hilo padre`, o arrastrándolo) o el que lo abrió; de aquí o de otra
        // máquina. Solo si su padre se ve en la misma lista: si no (archivado, de otro mundo, en otra máquina sin
        // ventana aquí), va suelto, sin «↳» ni sangría, y su padre lo dice la ayuda. También uno cuyo padre es un agente:
        // un agente no tiene subhilos, y AGENTES es plano.
        const nombreDe = (f: FilaH) => 'aqui' in f ? f.aqui.nombre : f.x.nombre;
        // el de una tarea de un agente («Secretaría › T454 …») lleva la letra del agente delante: su nombre, sin repetirlo
        const deTarea = (y: cli.JsonHilo) => { const a = y.icono ? agentes.find(x => y.nombre.startsWith(`${x.nombre}${DE_TAREA}`)) : undefined;
            return a ? y.nombre.slice(a.nombre.length + DE_TAREA.length) : ''; };
        const visibleDe = (f: FilaH) => 'aqui' in f ? deTarea(f.aqui) || cli.nombreVisible(f.aqui) : f.x.nombre;
        const padreDe = (f: FilaH) => 'aqui' in f ? f.aqui.padre : f.x.padre;
        const proyectoDe = (f: FilaH) => 'aqui' in f ? f.aqui.proyecto : f.x.proyecto;
        // dos con el mismo título (el de la ficha de su carpeta: dos hilos del mismo proyecto) se confunden: cada uno va
        // con su nombre
        const dobles = repetidos(todos.map(visibleDe));
        const poner = (h: string[], filas: FilaH[]) => {
            for (const { fila: f, hondo, padre } of anidar(filas, nombreDe, padreDe)) {
                // un hijo lleva «↳» delante. Uno que trabaja en la carpeta de su padre se
                // llamaría igual que él (el título de esa carpeta: «telar» bajo «telar»): va con su propio nombre
                const propio = dobles.has(visibleDe(f)) || (padre && visibleDe(f) === visibleDe(padre)) ? nombreDe(f) : '';
                const bajo = padre ? proyectoDe(padre)?.ruta : undefined;
                h.push('aqui' in f ? this.fila(f.aqui, { grupo: 'hilos', hondo, bajo, visible: propio || deTarea(f.aqui) || undefined })
                    : this.filaRemota(f.m, f.x, hondo, propio, bajo));
            }
        };
        // los que no son de ninguna unidad, en su grupo, al final de los de proyecto (vistas/hilos-familia.ts, `apartar`)
        const sinProyecto = (f: FilaH) => !!('aqui' in f ? f.aqui : f.x).sin_proyecto;
        const { de: deProyecto, sin: aparte } = apartar(todos, nombreDe, padreDe, sinProyecto, f => !!proyectoDe(f));
        // (antes de AGENTES, que también dibuja hilos de otra máquina: los de los agentes de allá)
        const nombres = [this.aqui, ...this.otras.map(m => m.nombre), ...sueltos.map(x => x.remoto ?? '')];
        this.anchoMaquina = Math.min(12, Math.max(1, ...nombres.map(n => n.length)));
        // la bandeja (hilos-bandeja.ts): de cada uno, dónde va, descontando lo que se acaba de ver aquí
        const deLaBandeja = (f: FilaH): DeBandeja => 'aqui' in f ? this.bandejaDe(f.aqui) : this.bandejaRemota(f.m, f.x);
        const seUsa = (f: FilaH) => this.enUso(nombreDe(f), 'aqui' in f ? ['', f.aqui.remoto, f.aqui.dueno] : [f.m.nombre], 'aqui' in f && f.aqui.activo);
        // `enVista`: las filas de la vista, donde el color aparta la que espera de la que solo trabaja
        const ponerGrupos = (h: string[], grupos_: readonly Grupo<FilaH>[], todosSuyos = false, enVista = false) => {
            const una = (f: FilaH, hondo: number, padre: FilaH | undefined, cabeza: FilaH | undefined, suyos?: EnBandeja['suyos']) => {
                const de = padre ?? cabeza;
                const propio = dobles.has(visibleDe(f)) || (de && visibleDe(f) === visibleDe(de)) ? nombreDe(f) : '';
                const bajo = de ? proyectoDe(de)?.ruta : undefined;
                const de_ = deLaBandeja(f);
                const b: EnBandeja = { por: de_.por, queEspera: queEspera(de_, 'aqui' in f ? f.aqui.espera : undefined), suyos, suelto: !!hondo && !padre,
                    tenue: enVista && esTenue(de_.estado, seUsa(f)) };
                h.push('aqui' in f ? this.fila(f.aqui, { grupo: 'hilos', hondo, bajo, visible: propio || deTarea(f.aqui) || undefined, bandeja: b })
                    : this.filaRemota(f.m, f.x, hondo, propio, bajo, b));
            };
            for (const g of grupos_) {
                const abiertos = todosSuyos || abierta(g.clave, false);
                una(g.cabeza, 0, undefined, undefined, g.plegadas ? { cuantos: g.plegadas, estado: g.dePlegadas, abiertos, clave: g.clave } : undefined);
                for (const x of g.suyas) if (abiertos || x.aLaVista) una(x.fila, x.hondo, x.padre, g.cabeza);
            }
        };
        const agrupados = (l: readonly FilaH[]) => separar(agrupar(l, { nombre: nombreDe, padre: padreDe, unidad: f => proyectoDe(f)?.ruta ?? '',
            deUnidad: f => !!('aqui' in f ? f.aqui : f.x).de_unidad, estado: f => deLaBandeja(f).estado, abierto: seUsa,
            reciente: f => sigueALaVista(deLaBandeja(f)) }), f => aparte.includes(f));
        const esperan = todos.filter(f => deLaBandeja(f).estado === 'espera').length;
        const elModo = delModo < delMundo.length ? ` · «${modos.puesto().nombre}» muestra ${delModo} de ${delMundo.length} (⚙ modos)` : '';
        // la fila que se ve cuando la sección no tiene ninguna: porque no hay, o porque el modo no muestra ninguno
        const sinAgentes: Item | undefined = !agentes.length
            ? { variante: 'agente', apagada: true, accion: 'cmd', id: 'telar.agenteNuevo', inicio: [null],
                ayuda: 'un agente vive en su carpeta, con su memoria y su bitácora, y le encargas cosas',
                tituloHtml: 'no tienes agentes residentes · <a>crear uno</a>' }
            : !delMundo.length ? { variante: 'agente', apagada: true, inicio: [null], titulo: 'ningún agente en este mundo' }
            : !delModo ? { variante: 'agente', apagada: true, accion: 'dash', id: JSON.stringify(['config', 'modos']), inicio: [null],
                ayuda: 'qué agentes se ven en cada modo: ⚙ modos',
                tituloHtml: `ninguno en «${esc(modos.puesto().nombre)}» · <a>elegir</a>` }
            : undefined;
        const filasDeAgentes = (): { fila: string; estado: EstadoBandeja; aLaVista: boolean }[] => {
            const r: { fila: string; estado: EstadoBandeja; aLaVista: boolean }[] = [];
            const interlocutores = this.interlocutores();
            // primero con quien se habla; los demás, en su orden
            const esInterlocutor = (a: { clave: string }) => interlocutores.includes(a.clave.replace(/^agente:/, ''));
            for (const a of enBandeja ? [...agentes].sort((x, y) => Number(esInterlocutor(y)) - Number(esInterlocutor(x))) : agentes) {
                const h: string[] = [];
                // uno de otra máquina cuya carpeta todavía no llega a esta (`maquina`, por la foto de allá): sin casa aquí
                const casas: Accion[] = a.maquina ? [] : [{ accion: 'home', id: a.clave, icono: I.casa, ayuda: `la casa de ${a.nombre}: bitácora, memoria, archivos` }];
                const suyos = vivosPrimero(modelo.enLista.filter(x => x.nombre === a.nombre));
                // y su hilo, si no viene en la lista de aquí, de la foto de su máquina: la de su sección (uno sin carpeta
                // aquí) o, si no, cualquiera donde esté vivo (uno con su carpeta aquí que vive en otra: el agente del
                // laptop, en la página del servidor, salía gris con su hilo vivo allá)
                const alla = !suyos.length ? [...this.otras].sort((x, y) => Number(y.nombre === a.maquina) - Number(x.nombre === a.maquina))
                    .map(m => ({ m, h: m.hilos.find(y => y.vivo && y.nombre === a.nombre) })).find(x => x.h) : undefined;
                const suyoAlla = alla?.h;
                // un agente cuyo hilo es de otro mundo no se ve; uno sin hilo, tampoco si es de otro mundo por su
                // agente.toml, su carpeta o la etiqueta de su hilo (`mundo.seVeAgente`, lo que dicen las grillas de
                // ⚙ modos y ⚙ mundos; sin saberlo, se ve). Salvo que se esté mirando su hilo: el mostrado no se esconde
                const deOtroMundo = !mundo.seVeAgente(a, suyoAlla ? [suyoAlla.mundo ?? a.mundo] : suyos.map(x => x.mundo));
                if (deOtroMundo && !familia.has(a.nombre)) continue;
                // ni uno que el modo puesto no muestra (`agentes`, la grilla de ⚙ modos), salvo lo mismo (en el dashboard,
                // donde está la grilla, no: lo que se marca se ve al tiro)
                const mirado = !this.dashboardActivo && familia.has(a.nombre);
                if (!mirado && !modos.seVeAgente(a.clave)) continue;
                // en la bandeja: lo que espera o en qué anda su hilo (sin uno vivo, solo una decisión que dejó planteada)
                const recordado = suyos.length || suyoAlla ? undefined : modelo.hilos.find(x => x.nombre === a.nombre);
                const suBandeja: DeBandeja = alla?.h ? this.bandejaRemota(alla.m, alla.h)
                    : suyos.length ? this.bandejaDe(suyos[0])
                    : { estado: recordado?.bandeja?.por.includes('decision') ? 'espera' : 'quieto', por: [] };
                const enUso = suyos.some(x => this.enUso(x.nombre, ['', x.remoto, x.dueno], x.activo)) || !!alla?.h && this.enUso(a.nombre, [alla.m.nombre]);
                const b: EnBandeja | undefined = enBandeja ? { por: suBandeja.por, queEspera: queEspera(suBandeja, suyos[0]?.espera) } : undefined;
                if (alla?.h) h.push(this.filaRemota(alla.m, alla.h, 0, '', '', b));
                else if (!suyos.length && a.solo_aqui) {
                    // su carpeta está solo aquí y vive en otra máquina, donde no está: abrirlo no puede funcionar, así que
                    // no se ofrece. La línea lleva a su casa (que sí está aquí); el globo dice qué pasa y qué hacer, y el
                    // ⚠ lo distingue de uno que solo está cerrado; su ⋯ ofrece eliminarlo, que funciona aquí
                    h.push(item({ variante: 'agente', apagada: true, accion: 'home', id: a.clave,
                        ayuda: `${a.nombre}: ${a.solo_aqui}`, clases: ['solo-aqui'],
                        inicio: [null, null, null], titulo: a.nombre, aviso: { icono: I.alerta, tono: 'atencion', ayuda: a.solo_aqui },
                        acciones: casas,
                        menu: { accion: 'menu-agente', id: a.clave, icono: I.menu, ayuda: 'más: su casa, eliminarlo' } }));
                } else if (!suyos.length) {
                    // sin hilo vivo: si telar recuerda uno (cerrado o archivado), la línea lo retoma; si nunca existió, lo
                    // abre (con su motor; si falta, se ofrece elegirlo)
                    const previo = modelo.hilos.find(x => cli.enSeccion(a, x.nombre));
                    const abrir: Accion = previo
                        ? { accion: 'retomar', id: previo.nombre, icono: I.retomar, ayuda: 'retomar: reabre el hilo con su conversación' }
                        : { accion: 'abrir-agente', id: a.clave, icono: I.correr, ayuda: 'abrir su hilo' };
                    // quieta, el ▷ que lo abre; al pasar el mouse, su casa y el ▷ otra vez (las de a mano flotan sobre el
                    // final y lo tapan); su ⋯, el menú del agente (web/ordenes.ts): su casa, abrir su hilo, encargarle, eliminarlo
                    // (uno recién creado allá, pedido desde aquí: es lo esperado, no algo que arreglar)
                    const alla = !a.maquina ? '' : a.recien ? ` en ${a.maquina}, donde lo acabas de crear (su carpeta llega a esta máquina al sincronizar)`
                        : ` en ${a.maquina} (su carpeta todavía no llega a esta máquina: telar doctor)`;
                    h.push(item({ variante: 'agente', apagada: true, accion: abrir.accion, id: abrir.id,
                        ayuda: `${a.nombre}: sin hilo abierto; pincha para ${previo ? 'retomarlo' : 'abrirlo'}${alla}`,
                        inicio: [null, null, null], titulo: a.nombre, fijas: [abrir], acciones: [...casas, abrir],
                        menu: { accion: 'menu-agente', id: a.clave, icono: I.menu, ayuda: 'más: su casa, abrir su hilo, encargarle, eliminarlo' } }));
                } else suyos.forEach((x, i) => h.push(this.fila(x, { agente: true, acciones: i === 0 ? casas : [], bandeja: b })));
                r.push({ fila: h.join(''), estado: suBandeja.estado,
                    aLaVista: suBandeja.estado === 'espera' || enUso || esInterlocutor(a) });
            }
            return r;
        };
        // la flecha de un submenú, tan ancha como la columna de las máquinas si está a la vista
        const ancho = this.conMaquina() ? this.anchoMaquina : undefined;
        // la sección sale aunque no haya ninguno: es donde se aprende que existen y se arma el primero
        // en la bandeja, a la vista el interlocutor y los que esperan; los demás, tras su contador
        const deAgentes = filasDeAgentes(), demas = enBandeja ? deAgentes.filter(x => !x.aLaVista) : [];
        const juntar = (l: typeof deAgentes) => l.map(x => x.fila).join('');
        const comun = { titulo: 'agentes', ayuda: `los agentes residentes${elModo}`, acciones: [verTodos], nuevo: crear, vacia: sinAgentes };
        const trabajando = demas.some(x => x.estado === 'trabaja') ? S.atencion('trabajando', false, 'alguno trabaja') : null;
        const abiertaA = abierta('__agentes', true), abiertos = abierta('__agentes_demas', false);
        if (abiertaA && demas.length && demas.length === deAgentes.length) {
            // ninguno a la vista: una línea sola, que se abre y se cierra como su contador
            grupos.push(seccion({ ...comun, clave: '__agentes_demas', abierta: abiertos,
                sufijo: [{ texto: `${demas.length} ${demas.length === 1 ? 'plegado' : 'plegados'}`, tono: 'tenue' }, ...trabajando ? [trabajando] : []],
                filas: () => juntar(demas) }));
        } else {
            grupos.push(seccion({ ...comun, clave: '__agentes', abierta: abiertaA,
                cuenta: enBandeja ? deAgentes.filter(x => x.estado === 'espera').length : undefined,
                filas: () => juntar(deAgentes.filter(x => !demas.includes(x))) + (demas.length ? submenu({ clave: '__agentes_demas', titulo: 'los demás',
                    cuenta: demas.length, senal: trabajando, ayuda: 'los agentes que no te esperan', abierta: abiertos, ancho,
                    filas: () => juntar(demas) }) : '') }));
        }

        // + abre un hilo nuevo (ordenes.ts: pide el nombre y la máquina)
        const nuevo = A.nuevo({ accion: 'cmd', id: 'telar.nuevo' }, 'hilo nuevo: un tab con su agente');
        const filtrando = modos.filtro().length ? ` · el modo «${modos.puesto().nombre}» muestra solo los de ${modos.filtro().join(', ')}` : '';
        this.archivoCalza = -1;
        const filasDeHilos = (): string => {
            const h: string[] = [];
            const buscado = this.buscando();
            const calzaF = (f: FilaH) => calza(buscado, 'aqui' in f ? this.buscaDe(f.aqui) : this.buscaRemota(f.m.nombre, f.x));
            const partes = enBandeja ? agrupados(buscado ? todos.filter(calzaF) : todos) : undefined;
            if (partes) {
                // los que esperan, los que trabajan, los de hace poco y el que se mira, en su orden; y, plegados, los quietos. Buscando, cada
                // contador abierto con lo que calza
                ponerGrupos(h, partes.vista, !!buscado, true);
                if (partes.quietos.length) {
                    h.push(submenu({ clave: '__quietos', titulo: 'quietos', cuenta: partes.quietos.length, ancho,
                        ayuda: 'los que ni te esperan ni trabajan, y llevan un rato sin actividad (un proyecto cuenta uno)',
                        abierta: !!buscado || abierta('__quietos', false),
                        filas: () => { const l: string[] = []; ponerGrupos(l, partes.quietos, !!buscado); return l.join(''); } }));
                }
                const n = partes.sueltos.length;
                if (n) {
                    h.push(submenu({ clave: '__sueltos', titulo: 'sin proyecto', ancho,
                        cuenta: partes.sueltos.flatMap(g => [g.cabeza, ...g.suyas.map(x => x.fila)]).filter(sinProyecto).length,
                        sufijo: [{ icono: I.alerta, tono: 'atencion' }],
                        ayuda: 'los hilos quietos que no son de ninguna unidad: vincúlalos a la suya, o archívalos',
                        abierta: !!buscado || abierta('__sueltos', false),
                        filas: () => { const l: string[] = []; ponerGrupos(l, partes.sueltos, !!buscado); return l.join(''); } }));
                }
            } else poner(h, deProyecto);

            // SIN PROYECTO: los que no son de ninguna unidad, con su aviso, abierto hasta que se pliegue. Buscando se ve si
            // alguno calza, abierto y con cuántos son
            const calzan = !buscado ? aparte : aparte.filter(calzaF);
            if (!enBandeja && calzan.length) {
                h.push(submenu({ clave: '__sin_proyecto', titulo: 'sin proyecto', cuenta: calzan.filter(sinProyecto).length, ancho,
                    sufijo: [{ icono: I.alerta, tono: 'atencion' }],
                    ayuda: 'los hilos que no son de ninguna unidad: vincúlalos a la suya, o archívalos',
                    abierta: !!buscado || abierta('__sin_proyecto', true),
                    filas: () => { const l: string[] = []; poner(l, aparte); return l.join(''); } }));
            }

            // ARCHIVO, al final de HILOS: un submenú, porque los archivados también son hilos. Empieza plegado; sus filas
            // van en la grilla de las de arriba, con el orden de HILOS. No tiene buscador propio: lo escrito arriba lo
            // filtra también, y mientras haya algo escrito se ve abierto con solo lo que calza (y esa cuenta); si nada
            // calza, no sale. Lo que se llevó a otra máquina y vive allá no se repite aquí: su fila es la de allá
            const q = this.buscando();
            // Los de aquí y, con ellos, los de las otras máquinas (de su foto: `archivados`), marcados con su máquina:
            // retomarlo lo abre allá. Uno de allá que aquí también está (archivado aquí siendo de allá, o con una
            // ventana) o que vive en alguna máquina no se repite
            const aqui = modelo.archivados.filter(x => (x.remoto || !this.enOtra.has(x.nombre)) && seVe(x.nombre, x.etiquetas, x.mundo)
                && calza(q, this.buscaDe(x)));
            const yaVistos = new Set(modelo.hilos.map(x => x.nombre));
            const alla = this.otras.flatMap(m => (m.archivados ?? []).filter(x => {
                if (yaVistos.has(x.nombre) || this.enOtra.has(x.nombre)) return false;
                yaVistos.add(x.nombre);
                return seVe(x.nombre, x.etiquetas, x.mundo) && calza(q, `${x.nombre} ${x.relativa ?? ''} ${m.nombre}`);
            }).map(x => ({ m, x })));
            type FilaA = { aqui: cli.JsonHilo } | { m: (typeof alla)[number]['m']; x: ArchivadoDeFoto };
            const archivados = ordenarPor<FilaA>([...aqui.map(x => ({ aqui: x })), ...alla], ordenH, f => 'aqui' in f ? deLista(f.aqui)
                : { prioridad: f.x.prioridad, atencion: 'ninguna', nombre: f.x.nombre, ultima: f.x.actividad || f.x.visto || '' });
            this.archivoCalza = q ? archivados.length : -1;
            const ayudaA = q ? 'los hilos archivados que calzan con lo buscado' : 'los hilos archivados, de esta máquina y de las otras';
            // en la bandeja no va: lo que se archivó no espera a nadie. Buscando sí, porque el buscador busca en todos
            if (archivados.length && (!enBandeja || q)) {
                h.push(submenu({ clave: '__archivo', ancla: 'archivo', titulo: 'archivo', cuenta: archivados.length, ayuda: ayudaA, ancho,
                    // buscando, abierto o plegado por lo escrito y no por lo que se recuerda
                    abierta: q ? this.archivoBuscando ?? true : abierta('__archivo', false),
                    filas: () => archivados.map(f => 'aqui' in f ? this.fila(f.aqui, { seccion: 'archivado', grupo: 'hilos' })
                        : this.filaArchivadaAlla(f.m, f.x)).join('') }));
            }

            return h.join('');
        };
        grupos.push(seccion({ clave: '__hilos', titulo: 'hilos', cuenta: enBandeja ? esperan : todos.length, abierta: abierta('__hilos', true),
            ayuda: `${enBandeja ? `los que te esperan: ${esperan} de ${todos.length} hilos abiertos` : 'los hilos abiertos'}, de esta máquina y de las otras${filtrando}`, nuevo,
            herramientas: this.herramientas(ordenH), filas: filasDeHilos }));

        // las secciones propias (las vistas con `aparece = "hilos"`): un grupo de hilos cada una, como HILOS
        for (const s of modelo.secciones.filter(x => x.grupo !== 'agentes')) {
            const suyos = vivosPrimero(modelo.enLista.filter(x => cli.enSeccion(s, x.nombre) && seVe(x.nombre, x.etiquetas, x.mundo)));
            grupos.push(seccion({ clave: s.clave, titulo: s.nombre, cuenta: suyos.length, abierta: abierta(s.clave, true),
                ayuda: `la sección ${s.nombre}`,
                filas: () => (s.home ? item({ variante: 'enlace', accion: 'home', id: s.clave, ayuda: `la página de ${s.nombre}`, inicio: [null], titulo: 'home' }) : '')
                    + suyos.map(x => this.fila(x)).join('') }));
        }

        // lo que el equipo le pide a la persona; pinchar una fila abre sus acciones
        if (modelo.equipoRemoto) {
            const pend = modelo.sugerencias;
            grupos.push(seccion({ clave: '__equipo', titulo: 'pedidos', cuenta: pend.length, abierta: abierta('__equipo', false),
                ayuda: 'lo que el equipo te pide en su página',
                vacia: { apagada: true, inicio: [null], titulo: 'nada esperando' },
                filas: () => pend.map(x => {
                    const pedido = x.tipo === 'tarea';
                    const meta = x.revisando ? 'Gestión' : (x.similares?.length ? '¿ya existe?' : '');
                    return item({ accion: 'equipo', id: x.id, ayuda: `${x.persona}: ${x.titulo}${x.motivo ? `\n«${x.motivo}»` : ''}\nclic: acciones`,
                        inicio: [{ icono: I.pedido }], titulo: `${x.persona} · ${pedido ? x.titulo : `${x.tarea}: subir`}`,
                        meta: meta ? { texto: meta } : undefined });
                }).join('') }));
        }

        // las otras personas del bus, todas las que se conectan (aunque no tengan hilos públicos), con los hilos que
        // publican: de solo lectura; pinchar uno es escribirle
        const colegas = modelo.colegas;
        const filasDeColegas = (): string => {
            const h: string[] = [];
            for (const p of colegas) {
                for (const m of p.maquinas) {
                    h.push(item({ apagada: !m.al_dia,
                        ayuda: `${p.persona} en ${m.maquina} · publicado ${m.publicado.slice(0, 16).replace('T', ' ')}${m.al_dia ? '' : ' · hace rato: puede estar desconectado'}`,
                        inicio: [S.presente(m.al_dia)],
                        titulo: p.persona, sufijo: [{ texto: `· ${m.maquina}${m.al_dia ? '' : ' · sin noticias'}`, tono: 'tenue' }] }));
                    if (!m.hilos.length) h.push(item({ apagada: true, hondo: 1, inicio: [null], titulo: 'sin hilos públicos' }));
                    for (const x of m.hilos) {
                        h.push(item({ accion: 'colega', id: JSON.stringify([p.persona, x.ext, x.nombre]), apagada: !x.vivo,
                            ayuda: [x.resumen, x.carpeta, `${p.persona}+${x.ext}`, 'clic: escribirle'].filter(Boolean).join('\n'),
                            inicio: [S.presente(x.vivo)], titulo: x.nombre }));
                    }
                }
            }
            return h.join('');
        };
        if (colegas.length) {
            grupos.push(seccion({ clave: '__colegas', titulo: 'equipo', cuenta: colegas.length, abierta: abierta('__colegas', false),
                ayuda: 'las otras personas del bus y sus hilos públicos (no su conversación); clic en uno para escribirle', filas: filasDeColegas }));
        }

        // las apps (`aparece = "apps"`: juegos, visores) no van aquí, que es la barra del trabajo: están en el menú de su ícono, en
        // la cabecera (navegador/app.ts)
        return secciones(grupos);
    }
}
