// El sonido de la página: hoy, uno solo, el de una tarea hecha. Es el cierre de algo, no una campanita: va con la
// animación `fiesta` (componentes/animaciones/fiesta.ts) y golpea en su mismo instante (TIEMPOS.GOLPE). Sintetizado con
// Web Audio, sin archivos de afuera, en cuatro partes (`partitura`, pura, para probarla):
//
// · **el aire**: mientras el tajo cruza la fila, un soplo de ruido cuya banda sube y crece, de izquierda a derecha;
// · **el golpe**: un cuerpo grave y seco (un seno que cae de 150 a 48 Hz en un instante) y una madera encima (un
//   triángulo corto), como una tapa que cierra;
// · **el cerrojo**: dos chasquidos de ruido muy cortos, el pestillo que entra y el que asienta;
// · **el brillo**: cinco toques agudos y suaves de la escala (campanitas de FM que se apagan rápido), abiertos en el
//   estéreo, que acompañan a las chispas mientras saltan y caen.
//
// Todo pasa por un filtro (lo agudo bajo 6,5 kHz, el golpe bajo 900 Hz) y por un compresor suave, uno solo para todos los
// que suenan: no chilla ni se satura, tampoco con cinco seguidas. Llega a -8,6 dBFS en el golpe (medido con
// `window.telar.ensayoFiesta('sonido')`) y dura 0,74 s.
//
// **La racha**: marcar varias seguidas (menos de 8 s entre una y otra) sube el brillo un grado de la escala cada vez, y el
// golpe medio grado, hasta la octava; la pausa lo vuelve al principio. Encadenar se oye.
//
// Se silencia en ⚙ sonido (vistas/dashboard/config/sonido.ts): lo guarda este navegador (`telar.sonido`), como el tema
// a mano o el mundo. «Reducir movimiento» no lo calla: no es movimiento. Sin Web Audio (las pruebas, un navegador
// viejo), no suena y no falla.

const CLAVE = 'telar.sonido';

/** Si suena (de fábrica, sí). */
export function activo(): boolean {
    try { return localStorage.getItem(CLAVE) !== 'no'; } catch { return true; }
}

/** Que suene o no, en este navegador. */
export function poner(si: boolean): void {
    try { if (si) localStorage.removeItem(CLAVE); else localStorage.setItem(CLAVE, 'no'); } catch { /* sin almacén: solo ahora */ }
}

import { TIEMPOS } from '../componentes/animaciones/fiesta';

export { TIEMPOS };

type Ctx = BaseAudioContext;
let ctx: AudioContext | undefined;
/** El contexto de audio, creado la primera vez que suena (siempre después de una tecla o un clic: el navegador lo pide). */
function contexto(): AudioContext | undefined {
    if (ctx) return ctx;
    const C = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
        ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return undefined;
    try { ctx = new C(); } catch { return undefined; }
    return ctx;
}

/** Los grados de la escala mayor, en semitonos: la racha sube de a uno. */
const GRADOS = [0, 2, 4, 5, 7, 9, 11, 12];
const RACHA_MS = 8000;
let racha = { n: -1, ultima: 0 };

/** El grado que toca ahora: el siguiente si la anterior fue hace poco, si no el primero. */
export function grado(ahora = Date.now()): number {
    racha = { n: ahora - racha.ultima < RACHA_MS ? Math.min(GRADOS.length - 1, racha.n + 1) : 0, ultima: ahora };
    return GRADOS[racha.n];
}

/** Una parte del sonido de una tarea hecha: cuándo empieza (s, desde que suena), qué es, su frecuencia (Hz; la central,
 *  en el ruido), cuánto suena (s) y su volumen (0 a 1, antes de la salida). */
export interface Toque { cuando: number; que: 'aire' | 'golpe' | 'madera' | 'cerrojo' | 'brillo'; f: number; dura: number; vol: number }

/** Lo que suena, desde una tónica en Hz y el instante del golpe (s): pura, para probarla. El brillo son la tónica, la
 *  quinta, la octava, la décima y la duodécima, de a una y cada vez más suaves. */
export function partitura(tonica: number, golpe: number = TIEMPOS.GOLPE, grado = 0): Toque[] {
    const desde = Math.max(0, golpe - (TIEMPOS.GOLPE - TIEMPOS.RECOGE));
    const cuerpo = 150 * 2 ** (grado / 24);
    return [
        // el aire, si queda tiempo para él (quien llega tarde al golpe, golpea sin soplo)
        ...(golpe - desde >= .06 ? [{ cuando: desde, que: 'aire' as const, f: 3500, dura: golpe - desde + .03, vol: .3 }] : []),
        { cuando: golpe, que: 'golpe', f: cuerpo, dura: .26, vol: .9 },
        { cuando: golpe, que: 'madera', f: cuerpo * 2.15, dura: .08, vol: .45 },
        { cuando: golpe, que: 'cerrojo', f: 2600, dura: .012, vol: .4 },
        { cuando: golpe + .022, que: 'cerrojo', f: 1700, dura: .014, vol: .28 },
        ...[[.03, 1, .26], [.08, 1.5, .22], [.15, 2, .2], [.24, 2.52, .18], [.36, 3, .2]].map(([d, k, dura], i) =>
            ({ cuando: golpe + d, que: 'brillo' as const, f: tonica * k, dura, vol: .12 * (1 - i * .15) })),
    ];
}

/** Suena «hecha». No hace nada si está silenciado (salvo `aunCallado`: «probar» en ⚙ sonido) o no hay audio. `golpe`:
 *  en cuántos segundos golpea (de fábrica, el de la animación: quien la empezó hace un rato da lo que falta). */
export function hecha(aunCallado = false, o: { golpe?: number } = {}): void {
    if (!aunCallado && !activo()) return;
    const c = contexto();
    if (!c) return;
    // la página pudo haberlo dormido (una pestaña de fondo): despertarlo es parte del gesto que lo pide
    if (c.state === 'suspended') void c.resume();
    const g = grado();
    try { tocar(c, partitura(523.25 * 2 ** (g / 12), Math.max(.03, o.golpe ?? TIEMPOS.GOLPE), g)); } catch { /* un nodo que este navegador no tiene: en silencio */ }
}

/** El sonido grabado sin que suene (OfflineAudioContext), en estéreo a 44,1 kHz: para medirlo y escucharlo aparte (el
 *  ensayo, `window.telar.ensayoFiesta('sonido')`). `grado`: el de la racha, en semitonos. */
export async function grabar(grado = 0, golpe: number = TIEMPOS.GOLPE): Promise<AudioBuffer | undefined> {
    const O = (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
    if (!O) return undefined;
    const c = new O(2, Math.ceil(44100 * 1.1), 44100);
    tocar(c, partitura(523.25 * 2 ** (grado / 12), golpe, grado));
    return c.startRendering();
}

/** Un ruido blanco de `dura` segundos (el aire, el cerrojo). */
function ruido(c: Ctx, dura: number, caida = 0): AudioBuffer {
    const largo = Math.max(1, Math.floor(c.sampleRate * dura));
    const b = c.createBuffer(1, largo, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < largo; i++) d[i] = (Math.random() * 2 - 1) * (caida ? (1 - i / largo) ** caida : 1);
    return b;
}

// la salida de cada contexto, una sola para todos los sonidos: un compresor suave (cinco seguidas, encimadas, no
// saturan: lo junta y lo baja) y un volumen moderado
const salidas = new WeakMap<Ctx, AudioNode>();
function salidaDe(c: Ctx): AudioNode {
    const ya = salidas.get(c);
    if (ya) return ya;
    const salida = c.createGain();
    salida.gain.value = .5;
    salida.connect(c.destination);
    const comp = c.createDynamicsCompressor?.();
    if (comp) {
        comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = .002; comp.release.value = .15;
        comp.connect(salida);
    }
    const entrada = comp ?? salida;
    salidas.set(c, entrada);
    return entrada;
}

function tocar(c: Ctx, toques: Toque[]): void {
    const t0 = c.currentTime + .005;
    // lo agudo y lo grave, cada uno por su filtro, a la salida común
    const entrada = salidaDe(c);
    const agudo = c.createBiquadFilter();
    agudo.type = 'lowpass'; agudo.frequency.value = 6500; agudo.Q.value = .4;
    agudo.connect(entrada);
    const grave = c.createBiquadFilter();
    grave.type = 'lowpass'; grave.frequency.value = 900; grave.Q.value = .5;
    grave.connect(entrada);

    const nodos: AudioScheduledSourceNode[] = [];
    const empezar = (s: AudioScheduledSourceNode, t: number, fin: number) => { s.start(t); s.stop(fin); nodos.push(s); };
    const paneo = (x: number, a: AudioNode): AudioNode => {
        const p = c.createStereoPanner?.();
        if (!p) return a;
        p.pan.value = x;
        p.connect(a);
        return p;
    };
    toques.forEach((x, i) => {
        const t = t0 + x.cuando, fin = t + x.dura;
        if (x.que === 'aire') {
            // un soplo que sube de 500 Hz a la frecuencia del toque y crece hasta el golpe, de izquierda a derecha
            const s = c.createBufferSource();
            s.buffer = ruido(c, x.dura + .02);
            const bp = c.createBiquadFilter();
            bp.type = 'bandpass'; bp.Q.value = 1.4;
            bp.frequency.setValueAtTime(500, t);
            bp.frequency.exponentialRampToValueAtTime(x.f, fin - .03);
            const g = c.createGain();
            g.gain.setValueAtTime(x.vol * .08, t);
            g.gain.exponentialRampToValueAtTime(x.vol, fin - .035);
            g.gain.linearRampToValueAtTime(.0001, fin);
            const p = c.createStereoPanner?.();
            if (p) { p.pan.setValueAtTime(-.6, t); p.pan.linearRampToValueAtTime(.6, fin - .03); p.connect(agudo); }
            s.connect(bp).connect(g).connect(p ?? agudo);
            empezar(s, t, fin + .01);
        } else if (x.que === 'golpe' || x.que === 'madera') {
            // el cuerpo: un seno que cae de golpe (la tapa); la madera: un triángulo corto encima
            const o = c.createOscillator();
            o.type = x.que === 'golpe' ? 'sine' : 'triangle';
            o.frequency.setValueAtTime(x.f, t);
            o.frequency.exponentialRampToValueAtTime(x.que === 'golpe' ? 48 : x.f * .45, t + (x.que === 'golpe' ? .12 : .05));
            const g = c.createGain();
            g.gain.setValueAtTime(.0001, t);
            g.gain.exponentialRampToValueAtTime(x.vol, t + .003);
            g.gain.exponentialRampToValueAtTime(.0001, fin);
            o.connect(g).connect(grave);
            empezar(o, t, fin + .02);
        } else if (x.que === 'cerrojo') {
            const s = c.createBufferSource();
            s.buffer = ruido(c, x.dura, 3);
            const bp = c.createBiquadFilter();
            bp.type = 'bandpass'; bp.frequency.value = x.f; bp.Q.value = 3;
            const g = c.createGain();
            g.gain.value = x.vol;
            s.connect(bp).connect(g).connect(agudo);
            empezar(s, t, fin + .01);
        } else {
            // el brillo: una campanita de FM que se apaga rápido, cada una en otro lugar del estéreo
            const o = c.createOscillator();
            o.type = 'sine';
            o.frequency.value = x.f;
            const mod = c.createOscillator();
            mod.type = 'sine';
            mod.frequency.value = x.f * 3.5;
            const indice = c.createGain();
            indice.gain.setValueAtTime(x.f * .9, t);
            indice.gain.exponentialRampToValueAtTime(x.f * .01, t + x.dura * .5);
            mod.connect(indice).connect(o.frequency);
            const g = c.createGain();
            g.gain.setValueAtTime(.0001, t);
            g.gain.exponentialRampToValueAtTime(x.vol, t + .004);
            g.gain.exponentialRampToValueAtTime(.0001, fin);
            o.connect(g).connect(paneo([-.5, .45, -.2, .6, .1][i % 5], agudo));
            empezar(o, t, fin + .02);
            empezar(mod, t, fin + .02);
        }
    });
    // al terminar (menos de un segundo), se suelta todo
    let quedan = nodos.length;
    for (const n of nodos) n.onended = () => {
        if (--quedan) return;
        try { agudo.disconnect(); grave.disconnect(); } catch { /* ya suelto */ }
    };
}
