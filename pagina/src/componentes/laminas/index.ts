// Todas las láminas, por la clave de su página: una por archivo. Agregar una página es agregar su lámina aquí; hacerla es
// escribir solo su archivo. pruebas/sistema.mjs revisa que la carpeta, esta lista y las páginas digan lo mismo.

import type { Lamina, PorHacer } from './comun';
import { LAMINA as accion } from './accion';
import { LAMINA as agentes } from './agentes';
import { LAMINA as app } from './app';
import { LAMINA as avisos } from './avisos';
import { LAMINA as bandeja } from './bandeja';
import { LAMINA as barra } from './barra';
import { LAMINA as botones } from './botones';
import { LAMINA as buscador } from './buscador';
import { LAMINA as cabecera } from './cabecera';
import { LAMINA as calendario } from './calendario';
import { LAMINA as campo } from './campo';
import { LAMINA as campoEditable } from './campo-editable';
import { LAMINA as casillas } from './casillas';
import { LAMINA as circulo } from './circulo';
import { LAMINA as color } from './color';
import { LAMINA as comentariosRespuestas } from './comentarios-respuestas';
import { LAMINA as configuracion } from './configuracion';
import { LAMINA as contestar } from './contestar';
import { LAMINA as contexto } from './contexto';
import { LAMINA as decision } from './decision';
import { LAMINA as decisiones } from './decisiones';
import { LAMINA as documento } from './documento';
import { LAMINA as dormido } from './dormido';
import { LAMINA as eleccion } from './eleccion';
import { LAMINA as elegirIcono } from './elegir-icono';
import { LAMINA as encabezado } from './encabezado';
import { LAMINA as esperando } from './esperando';
import { LAMINA as filaTarea } from './fila-tarea';
import { LAMINA as filtros } from './filtros';
import { LAMINA as forma } from './forma';
import { LAMINA as fuente } from './fuente';
import { LAMINA as hilo } from './hilo';
import { LAMINA as hoja } from './hoja';
import { LAMINA as horario } from './horario';
import { LAMINA as icono } from './icono';
import { LAMINA as item } from './item';
import { LAMINA as jornada } from './jornada';
import { LAMINA as letra } from './letra';
import { LAMINA as medida } from './medida';
import { LAMINA as mensaje } from './mensaje';
import { LAMINA as modoMundo } from './modo-mundo';
import { LAMINA as modosVentana } from './modos-ventana';
import { LAMINA as movimiento } from './movimiento';
import { LAMINA as mundos } from './mundos';
import { LAMINA as nuevo } from './nuevo';
import { LAMINA as objeto } from './objeto';
import { LAMINA as orden } from './orden';
import { LAMINA as pantalla } from './pantalla';
import { LAMINA as partes } from './partes';
import { LAMINA as pestanas } from './pestanas';
import { LAMINA as pie } from './pie';
import { LAMINA as irHilo } from './ir-hilo';
import { LAMINA as prioridad } from './prioridad';
import { LAMINA as proyectos } from './proyectos';
import { LAMINA as pulso } from './pulso';
import { LAMINA as recto } from './recto';
import { LAMINA as redondo } from './redondo';
import { LAMINA as rutinas } from './rutinas';
import { LAMINA as barrido } from './barrido';
import { LAMINA as seccion } from './seccion';
import { LAMINA as senal } from './senal';
import { LAMINA as siNo } from './si-no';
import { LAMINA as direccion } from './direccion';
import { LAMINA as elegirUna } from './elegir-una';
import { LAMINA as tabla } from './tabla';
import { LAMINA as tactica } from './tactica';
import { LAMINA as tarea } from './tarea';
import { LAMINA as tareas } from './tareas';
import { LAMINA as tarjeta } from './tarjeta';
import { LAMINA as tecla } from './tecla';
import { LAMINA as todo } from './todo';
import { LAMINA as ventana } from './ventana';
import { LAMINA as ventanaModulo } from './ventana-modulo';
import { LAMINA as vincular } from './vincular';

export const LAMINAS: Record<string, Lamina | PorHacer> = {
    accion,
    agentes,
    app,
    avisos,
    bandeja,
    barra,
    botones,
    buscador,
    cabecera,
    calendario,
    campo,
    'campo-editable': campoEditable,
    casillas,
    circulo,
    color,
    'comentarios-respuestas': comentariosRespuestas,
    configuracion,
    contestar,
    contexto,
    decision,
    documento,
    dormido,
    eleccion,
    'elegir-icono': elegirIcono,
    encabezado,
    esperando,
    'fila-tarea': filaTarea,
    filtros,
    forma,
    fuente,
    hilo,
    hoja,
    horario,
    icono,
    item,
    jornada,
    letra,
    medida,
    mensaje,
    'modo-mundo': modoMundo,
    'modos-ventana': modosVentana,
    movimiento,
    mundos,
    nuevo,
    objeto,
    orden,
    pantalla,
    partes,
    pestanas,
    pie,
    'ir-hilo': irHilo,
    prioridad,
    proyectos,
    pulso,
    recto,
    redondo,
    rutinas,
    barrido,
    seccion,
    senal,
    'si-no': siNo,
    direccion,
    'elegir-una': elegirUna,
    tabla,
    tactica,
    decisiones,
    tarea,
    tareas,
    tarjeta,
    tecla,
    todo,
    ventana,
    'ventana-modulo': ventanaModulo,
    vincular,
};
