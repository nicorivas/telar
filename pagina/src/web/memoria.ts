// Lo que la página recuerda en el navegador: cómo dejó la persona cada sección de una lista (componentes/seccion.ts, `Plegado`).

import type { Memoria } from '../componentes/seccion';

export const enNavegador: Memoria = {
    get<T>(clave: string): T | undefined { try { return JSON.parse(localStorage.getItem(clave) ?? 'null') ?? undefined; } catch { return undefined; } },
    update(clave: string, valor: unknown) { try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin almacén: dura lo que la página */ } return Promise.resolve(); },
};
