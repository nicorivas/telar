// ⚙ sonido: si la página suena. Hoy suena una sola cosa, una tarea marcada hecha en «tareas» (web/sonido.ts: un arpegio
// corto de campanas, sintetizado, sin archivos). Lo guarda este navegador, no la configuración de telar: el teléfono
// puede callar y el escritorio sonar. «Reducir movimiento» no lo calla.

import { item } from '../../../componentes/item';
import { siNo } from '../../../componentes/si-no';
import { I } from '../../../web/iconos';
import * as sonido from '../../../web/sonido';
import { nota, type FabricaSeccion } from './seccion';

export const sonidoSeccion: FabricaSeccion = ctx => {
    const seccion = {
        clave: 'sonido',
        nombre: 'sonido',
        ayuda: 'si suena al marcar una tarea hecha; vale en este navegador',
        abrir: async () => seccion.pintar(),
        pintar(): void {
            const si = sonido.activo();
            ctx.pintar([
                item({ tituloHtml: siNo({ si, texto: 'sonar al marcar una tarea hecha', accion: 'son-activo', valor: si ? 'no' : 'si' }), ayuda: si ? 'clic: callarlo' : 'clic: que suene',
                    accion: 'son-activo', datos: { valor: si ? 'no' : 'si' },
                    fijas: [{ accion: 'son-probar', icono: I.correr, ayuda: 'probarlo: marcar varias seguidas lo sube un tono cada vez' }] }),
                nota('Dura menos de un segundo. Se guarda en este navegador: el teléfono y el escritorio deciden cada uno.'),
            ]);
        },
        async accion(accion: string, valor: string): Promise<boolean> {
            if (accion === 'son-activo') { sonido.poner(valor === 'si'); if (valor === 'si') sonido.hecha(); seccion.pintar(); return true; }
            if (accion === 'son-probar') { sonido.hecha(true); return true; }
            return false;
        },
    };
    return seccion;
};
