// Un día, escrito corto: «2026-10-22» → «22-oct». Puro, sin la página.

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** «2026-10-22» → «22-oct»; lo que no es una fecha, tal cual. */
export const diaCorto = (iso: string): string => {
    const [, m, d] = iso.split('-').map(Number);
    return d && m ? `${d}-${MESES[m - 1]}` : iso;
};
