#!/usr/bin/env python3
"""Desarrollar la página de telar viendo los cambios al tiro, sin desplegar.

    python3 scripts/dev.py                   en http://<ip de tailscale>:18780, con tu llave de siempre
    python3 scripts/dev.py --puerto 18790
    python3 scripts/dev.py --juguete         con datos de juguete (lo de fábrica de scripts/medir.py)

Corre dos cosas hasta ⌃C:

- `npm run navegador:watch` (en pagina/): esbuild rehace src/telar/web/app.js y marco.css con cada cambio
  en el TypeScript o el CSS, en menos de un segundo;
- un `telar serve --web --dev` aparte, en su propio puerto y su propio socket, uno por puerto (el `serve` de
  siempre, con el bus y el nodo, no se toca), que se reinicia cuando cambia un .py de src/telar.

La página (con --dev) se recarga sola cuando cambian sus archivos y cuando el servidor vuelve de reiniciarse.
Usa la configuración y los datos de verdad: lo que se aprieta ahí, pasa. Solo cambia el código.

Con `--juguete`, nada de la persona: el servidor corre aislado como las pruebas (pruebas/comun.py, `aislar_sesion`:
el hogar, la configuración, el estado y el tmux en una carpeta temporal que se borra al salir), con una raíz de juguete
(solo un README), una máquina que se llama «laptop» y la llave LLAVE_JUGUETE. Es lo que levanta scripts/medir.py para
medir y fotografiar la página: sin sus hilos, sus agentes, su pulso ni sus archivos.

Necesita telar instalado (`uv tool install --editable .`), y corre el código de esta copia aunque la instalación
apunte a otra (un worktree). Si hay más de uno a la vez, cada uno en su --puerto. Para llevarlo a las máquinas cuando esté listo y en main: telar desplegar.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
FUENTE = RAIZ / "src" / "telar"
#: la llave de la página de juguete (la misma de pagina/pruebas/pagina_de_juguete.py): no abre nada de nadie
LLAVE_JUGUETE = "llave-de-juguete"


def juguete() -> Path:
    """Este proceso (y lo que lance) aislado como las pruebas, con una configuración de juguete: una raíz con un
    README, la máquina «laptop», sin bus, unas 40 tareas de juguete (`sembrar_tareas`), una docena de proyectos
    (`sembrar_proyectos`), dos agentes con su conversación (`sembrar_agentes`), unas capturas (`sembrar_capturas`) y la llave LLAVE_JUGUETE.
    Devuelve la raíz. Lo borra todo al salir."""
    sys.path.insert(0, str(RAIZ / "pruebas"))
    sys.path.insert(0, str(RAIZ / "src"))
    from comun import aislar_sesion

    sesion = aislar_sesion()
    raiz = sesion / "raiz"
    raiz.mkdir(exist_ok=True)
    (raiz / "README.md").write_text("# Raíz de juguete\n\nLa de `scripts/dev.py --juguete`: nada de nadie.\n",
                                    encoding="utf-8")
    tareas = sesion / "tareas"
    sembrar_tareas(tareas)
    sembrar_barrido(tareas)
    sembrar_proyectos(raiz)
    sembrar_en_carpeta(raiz)
    sembrar_agentes(raiz)
    sembrar_capturas(sesion)
    config = sesion / "config.toml"
    config.write_text(f'raiz = "{raiz}"\n\n[bus]\nmaquina = "laptop"\n\n[tipos.tarea]\ncarpeta = "{tareas}"\n\n'
                      f'[proveedores.tareas]\ntipo = "tipo"\ncarpeta = "{tareas}"\n\n'
                      '[mundos.trabajo]\nrutas = ["proyectos/", "negocios/", "mejoras/", "servicios/", "productos/"]\ninterlocutor = "oficina"\n\n'
                      '[mundos.personal]\nrutas = ["casa/"]\ninterlocutor = "hogar"\n\n[agentes]\ncarpeta = "agentes"\n\n'
                      '[iniciativas]\nestados = ["idea", "preparación", "en curso", "en pausa", "terminada"]\n\n[repos.huerta]\nruta = "huerta"\n\n'
                      f'[vistas.gantt]\naparece = "pestana"\nnombre = "gantt"\ndentro = "proyectos"\ncomando = {json.dumps(GANTT_DE_JUGUETE)}\n',
                      encoding="utf-8")
    # el barrido de cada agente (sembrar_barrido): de aquí salen los turnos que le quedan hoy
    (sesion / "periodicos.toml").write_text("".join(
        f'[barrido-{clave}]\ncuando = "{minuto} 8-22/2 * * *"\nmensaje = "/barrido {nombre}"\nde = "{clave}"\nmax_abiertos = 1\n\n'
        for minuto, (clave, nombre, *_) in zip((10, 40), AGENTES_DE_JUGUETE)), encoding="utf-8")
    os.environ["TELAR_CONFIG"] = str(config)
    llave = Path(os.environ["XDG_CONFIG_HOME"]) / "telar" / "panel.llave"
    llave.parent.mkdir(parents=True, exist_ok=True)
    llave.write_text(LLAVE_JUGUETE + "\n", encoding="utf-8")
    llave.chmod(0o600)
    return raiz


#: un módulo de juguete que va dentro de proyectos (`dentro`, como el gantt): una página con una línea, para ver su vista en
#: la fila de proyectos sin el módulo de verdad
GANTT_DE_JUGUETE = [sys.executable, "-c", "import json; print(json.dumps({'titulo': 'gantt', 'bloques': [{'texto': "
                    "'El gantt de juguete: una vista de proyectos que da un módulo (`dentro = \"proyectos\"`).'}]}))"]


#: las tareas de juguete: [título, prioridad, días a su fecha (None: sin fecha), tamaño, dueño, etiquetas, avance, proyecto,
#: mundo]. Hay vencidas (y una de deuda), de hoy, con estrella, de otras personas, sin fecha, de los dos tamaños y sin
#: tamaño, y una que dejó un agente para decidir: lo que la pestaña «tareas» tiene que mostrar bien
TAREAS_DE_JUGUETE = [
    ("Pagar la cuenta de la luz antes de que la corten", 0, -2, "rapida", "", "", "", "", "personal"),
    ("Responder al proveedor de semillas por el pedido de primavera", 1, -1, "rapida", "", "", "", "proyectos/huerto", "trabajo"),
    ("Revisar el borrador del informe trimestral y dejar comentarios en las secciones dos y tres", 1, 0, "larga", "", "estrella", "",
     "proyectos/informe", "trabajo"),
    ("Llamar al taller para retirar la bicicleta", 2, 0, "rapida", "", "", "", "", "personal"),
    ("Preparar la presentación del jueves con las cifras nuevas", 1, 2, "larga", "", "", "", "proyectos/informe", "trabajo"),
    ("Confirmar la sala para el taller de los martes", 2, 1, "rapida", "Leo", "", "", "proyectos/taller", "trabajo"),
    ("Ordenar las fotos del viaje en carpetas por día", 3, None, "larga", "", "", "", "", "personal"),
    ("Escribir el índice del manual de riego", 2, 5, "", "", "", "preparado: el índice, en el borrador del manual", "proyectos/huerto",
     "trabajo"),
    ("Renovar el seguro del auto", 1, 9, "rapida", "", "estrella", "", "", "personal"),
    ("Mandar las notas de la reunión de equipo", 2, -45, "rapida", "", "", "", "proyectos/taller", "trabajo"),
    ("Diseñar el formulario de inscripción del taller", 2, 3, "larga", "Ines", "", "", "proyectos/taller", "trabajo"),
    ("Comprar regalo de cumpleaños", 2, 6, "rapida", "", "", "", "", "personal"),
    ("Leer el capítulo cuatro del libro del club", 3, 12, "larga", "", "", "", "", "personal"),
    ("Actualizar la planilla de gastos del mes", 2, -5, "", "", "", "", "", "personal"),
    ("Probar la nueva versión del sistema de riego en el invernadero chico", 1, 4, "larga", "", "", "", "proyectos/huerto", "trabajo"),
    ("Pedir presupuesto para pintar la fachada", 3, None, "rapida", "", "", "", "", "personal"),
    ("Agendar control con el dentista", 2, 7, "rapida", "", "", "", "", "personal"),
    ("Cerrar el acuerdo de precios con la imprenta", 0, 1, "", "", "", "", "proyectos/informe", "trabajo"),
    ("Revisar las fichas de los participantes nuevos", 2, None, "", "Leo", "", "", "proyectos/taller", "trabajo"),
    ("Escribir la propuesta del curso de compostaje", 1, 14, "larga", "", "", "", "proyectos/huerto", "trabajo"),
    ("Devolver los libros a la biblioteca", 2, -3, "rapida", "", "", "", "", "personal"),
    ("Hacer la lista de invitados de la cena", 3, 20, "rapida", "", "estrella", "", "", "personal"),
    ("Migrar las notas viejas al cuaderno nuevo", 3, None, "larga", "", "", "", "", "personal"),
    ("Firmar los documentos del arriendo", 1, 2, "rapida", "", "", "", "", "personal"),
    ("Contestar la encuesta del colegio", 2, 0, "", "", "", "", "", "personal"),
    ("Coordinar la entrega de plantines con la cooperativa", 2, 8, "", "Ines", "", "", "proyectos/huerto", "trabajo"),
    ("Corregir los ejercicios de la segunda sesión del taller", 2, 3, "larga", "", "", "", "proyectos/taller", "trabajo"),
    ("Cambiar la clave del wifi de la casa", 3, None, "rapida", "", "", "", "", "personal"),
    ("Juntar los comprobantes para la declaración anual", 1, 25, "larga", "", "", "", "", "personal"),
    ("Pensar el tema del próximo boletín", 2, None, "", "", "", "", "mejoras/boletin", "trabajo"),
]

#: las de un negocio, que heredan su responsable si no dicen de quién son (telar.herencia): [título, dueño, quien_la_tiene, negocio]
DE_UN_NEGOCIO = [
    ("Mandar la propuesta corregida al vivero", "", "persona", "negocios/vivero"),
    ("Llamar a la cooperativa por la fecha de inicio", "", "persona", "negocios/cooperativa"),
    ("Pedir los papeles que faltan a la cooperativa", "Leo", "persona", "negocios/cooperativa"),
]

#: las que nacen del ritmo de un proyecto (`clase: cadencia`), y las que todavía no se muestran (`desde`): [título, prioridad, días
#: a que se muestre (None, ya), días a que venza, proyecto, la fecha del cronograma de su proyecto que prepara ("", ninguna)]
CADENCIA_DE_JUGUETE = [
    ("Preparar la sesión 4 del huerto: riego", 2, -2, 2, "proyectos/huerto", "f-04"),
    ("Mandar el resumen de la semana del huerto", 2, None, 1, "proyectos/huerto", ""),
    ("Preparar la sesión 5 del huerto: cosecha", 2, 6, 9, "proyectos/huerto", "f-05"),
    ("Preparar el cierre con los vecinos", 2, 30, 38, "proyectos/huerto", "f-07"),
    ("Ensayar la presentación al directorio", 1, 3, 5, "proyectos/informe", "f-02"),
    ("Mandar la invitación del taller de enero", 2, 11, 15, "proyectos/taller", ""),
]

#: las que están en «algún día», de la persona: la lista las cuenta al pie
ALGUN_DIA_DE_JUGUETE = [("Aprender a injertar frutales", "personal"), ("Visitar el jardín botánico con el equipo", "trabajo"),
                        ("Tomar el curso de cerámica", "personal"), ("Escribir la historia del huerto con quienes lo empezaron", "trabajo")]

#: quién puede mover algunas de esas tareas: {su número: [quien_la_tiene, impedimento]}. Con un impedimento y sin dueño, es de la
#: persona, y la lista abre con ellas
LA_TIENE_DE_JUGUETE = {
    2: ("persona", "solo-ella · es su proveedor"), 10: ("persona", "acceso · están en su cuaderno"), 27: ("persona", "solo-ella · los corrige ella"),
    4: ("persona", "presencia · hay que ir al taller"), 18: ("persona", "firma · el acuerdo"), 21: ("persona", "presencia · la biblioteca"),
    24: ("persona", "firma · los documentos"), 32: ("persona", "solo-ella · lo cuenta quien estuvo"),
    33: ("persona", "presencia · la sesión"), 35: ("persona", "solo-ella · la presenta ella"),  # estas dos, pospuestas
    8: ("agente", ""), 15: ("agente", ""), 20: ("agente", ""), 31: ("agente", ""),
}


#: el perfil de juguete: proyectos, negocios y mejoras, con campos de cada tipo (lo que filtra, agrupa y se ve en una columna)
PERFIL_DE_JUGUETE = """version: 1
nombre: juguete
areas: { de: docs/vocabularios.yaml, lista: areas }
arquetipos:
  proyecto:
    descripcion: Un encargo con carpeta propia.
    ruta: "proyectos/*/"
    secciones: &secciones
      titulo: { tipo: linea, encabezado: '^#\\s+(.+)$' }
      campos: { tipo: tabla, encabezado: '^##\\s+Ficha' }
      pendientes: { tipo: casillas, encabezado: '^##\\s+Pendientes' }
    campos: &campos
      area: { tipo: lista, nombre: área, valores: { de: docs/vocabularios.yaml, lista: areas }, en: "{campo:Área}", vacio: sin área }
      responsable: { tipo: persona, valores: [Ines, Leo], en: "{campo:Responsable}", vacio: sin responsable }
      codigo: { tipo: texto, nombre: código, en: "{campo:Código}" }
  casa:
    descripcion: Lo de la casa.
    ruta: "casa/*/"
    secciones: *secciones
    campos: *campos
  suelto:
    descripcion: Lo que no es de ningún mundo.
    ruta: "sueltos/*/"
    secciones: *secciones
    campos: *campos
  negocio:
    descripcion: Una venta por cerrar.
    ruta: "negocios/*/"
    secciones: *secciones
    campos:
      # en capas: lo escrito a mano manda; vacío, vale lo que dice la agenda de ventas (telar.capas)
      responsable: { tipo: persona, valores: [Ines, Leo], en: "{campo:Responsable}", vacio: sin responsable, capas: [asignado, propietario], de_sus_tareas: true }
      asignado: { tipo: persona, nombre: "agenda: asignado a", valores: [Ines, Leo], vacio: sin asignar, al_cambiar: [echo, "la agenda de juguete lo tomó"] }
      propietario: { tipo: persona, nombre: "agenda: propietario", vacio: sin propietario, manda: la agenda de ventas }
      urgencia: { tipo: lista, valores: { de: docs/vocabularios.yaml, lista: urgencias, excepto: [ninguna] }, en: "{campo:Urgencia}", vacio: sin urgencia }
      producto: { tipo: referencia, a: [servicio, producto], vacio: sin producto }
  mejora:
    descripcion: El trabajo propio, sin cliente.
    ruta: "mejoras/*/"
    secciones: *secciones
    campos:
      dueno: { tipo: persona, nombre: responsable, valores: [Ines, Leo], vacio: sin responsable }
      horas: { tipo: numero, unidad: h, vacio: sin estimar }
      fase: { tipo: lista, valores: { de: docs/vocabularios.yaml, lista: fases }, vacio: sin fase }
  servicio:
    descripcion: Lo que se vende, por área (dos niveles abajo, servicios/<área>/<servicio>/).
    ruta: "servicios/*/*/"
    secciones: *secciones
    campos:
      estado: &estado { tipo: lista, valores: [piloto, vigente, retirado], en: "{frontmatter:estado}", vacio: sin estado }
      responsable: &responsable { tipo: persona, valores: [Ines, Leo], en: "{frontmatter:responsable}", vacio: sin responsable }
      # su área es su carpeta: se ve, se filtra y se agrupa, y no se cambia; la carpeta «riego» es del Norte, «sur» es Sur
      area: { tipo: lista, nombre: área, valores: { de: docs/vocabularios.yaml, lista: areas }, en: "{ruta:-2}", sinonimos: { riego: Norte }, vacio: sin área }
  producto:
    descripcion: Un producto propio. Su área, la de todo el perfil (`areas`), en su frontmatter.
    ruta: "productos/*/"
    secciones: *secciones
    campos:
      estado: *estado
      responsable: *responsable
  charla:
    descripcion: Una charla que se da en un taller. No declara campos, para declarárselos en ⚙ proyectos › campos.
    ruta: "taller/charlas/*/"
    secciones: *secciones
  juego:
    descripcion: Un juego propio, sin cliente. Su tipo, «juegos», tiene sus columnas (las de los proyectos no le sirven).
    ruta: "juegos/*/"
    secciones: *secciones
    campos:
      estado: { tipo: lista, valores: [idea, prototipo, jugable], en: "{frontmatter:estado}", vacio: sin estado }
      repositorio: { tipo: texto, en: "{frontmatter:repositorio}", vacio: sin repositorio }
      publico: { tipo: lista, nombre: público, valores: [{valor: "true", nombre: "sí"}, {valor: "false", nombre: "no"}], en: "{frontmatter:publico}", vacio: sin decir }
"""
#: las listas que el perfil de juguete toma de un archivo (telar.vocabularios): mapas, textos, sinónimos y una con excepciones
VOCABULARIOS_DE_JUGUETE = """# Las listas de este repositorio. Sus scripts las validan, y telar las lee de aquí.
areas:
  - valor: Norte
    descripcion: lo de los cerros
  - valor: Sur
    nombre: Sur y costa
    descripcion: del río al mar
urgencias:
  - { valor: alta, sinonimos: [urgente, ya], dias: 2 }
  - { valor: media, dias: 10 }
  - { valor: baja, dias: 30 }
  - { valor: ninguna }   # la de una tarea; un negocio no la ofrece
fases:
  - prueba
  - { valor: uso, fijo: lo usan los scripts de índices por su nombre }
  - { valor: retiro, nombre: en retiro, fijo: true }
"""
#: los tipos de la pantalla de proyectos: uno por cada forma de mostrarse
TIPOS_DE_JUGUETE = """[dashboard.listas.encargos]
carpetas = ["proyectos/*/", "casa/*/", "sueltos/*/"]

[dashboard.listas.ventas]
forma = "negocios"
carpetas = ["negocios/*/"]

[dashboard.listas.mejoras]
forma = "iniciativas"
carpetas = ["mejoras/*/"]

[dashboard.listas.charlas]
carpetas = ["taller/charlas/*/"]

[dashboard.listas.vende]
nombre = "lo que se vende"
forma = "productos"
carpetas = ["servicios/*/*/", "productos/*/"]

[dashboard.listas.juegos]
icono = "estrella"
carpetas = ["juegos/*/"]

# un tipo con sus columnas: los juegos se muestran como proyectos, pero no con las de los proyectos
[dashboard.columnas.tipos.juegos]
lista = ["estado", "campo:repositorio", "campo:publico", "pendientes"]
"""
#: lo que se vende (telar.productos): sus dos tipos, con lo que muestra cada uno
PRODUCTOS_DE_JUGUETE = """productos:
  - arquetipo: servicio
    nombre: servicios
    campos: {area: "{ruta:-2}"}
  - arquetipo: producto
    nombre: productos
"""
#: las fichas de lo que se vende: [carpeta, título, su frontmatter, sus ideas: (título, estado[, su valor y su esfuerzo])]
FICHAS_DE_JUGUETE = [
    ("servicios/riego/goteo", "Riego por goteo", {"estado": "vigente", "responsable": "Ines", "repositorios": "[{ruta: huerta, nombre: huerta}, acme/goteo]"},
     [("Sensor de humedad", "idea", "alto", "medio"), ("Riego nocturno", "priorizada", "medio", "bajo"), ("Manguera de colores", "descartada"),
      ("Aviso de heladas", "idea", "alto", "bajo"), ("Riego por zonas", "idea", "bajo", "alto")]),
    ("servicios/riego/aspersion", "Aspersión de huertos", {"estado": "piloto", "responsable": "Leo", "prioridad": "alta"}, [("Boquillas de bajo caudal", "evaluando", "medio", "medio")]),
    ("servicios/sur/analisis", "Análisis de suelos", {"estado": "vigente"}, []),
    ("productos/almanaque", "Almanaque de siembra", {"estado": "piloto", "area": "Sur", "repositorios": "acme/almanaque"}, [("Versión para imprimir", "en-curso"), ("Edición de invierno", "lanzada")]),
]
#: lo que usa cada uno: la unidad que lo nombra en su campo `producto`
USAN_DE_JUGUETE = {"negocios/vivero": "goteo", "negocios/imprenta": "Almanaque de siembra", "negocios/cooperativa": "servicios/riego/aspersion"}
#: la prioridad de cada una, en su frontmatter (telar.campos, `PRIORIDAD`): con la palabra, y una con el número, que se lee
#: igual. Las demás, sin prioridad
PRIORIDADES_DE_JUGUETE = {"proyectos/huerto": "media", "proyectos/informe": "alta", "casa/mudanza": "baja", "negocios/imprenta": "1",
                          "negocios/cooperativa": "baja", "mejoras/plantillas": "media"}
#: lo que dice de cada negocio la agenda de ventas (las capas de su responsable), en su frontmatter: en el vivero no coincide
#: con lo dicho a mano, y en la cooperativa nadie dijo nada a mano
AGENDA_DE_JUGUETE = {"negocios/vivero": {"asignado": "Leo", "propietario": "Ines"}, "negocios/imprenta": {"asignado": "Leo", "propietario": "Ines"},
                     "negocios/cooperativa": {"propietario": "Ines"}}
#: los proyectos de juguete: [carpeta, título, estado, sus demás filas]
PROYECTOS_DE_JUGUETE = [
    ("proyectos/huerto", "Huerto comunitario", "Activo", {"Área": "Norte", "Responsable": "Ines", "Código": "P-01"}),
    ("proyectos/informe", "Informe trimestral", "Activo", {"Área": "Sur", "Responsable": "Leo", "Código": "P-02"}),
    ("proyectos/taller", "Taller de los martes", "Por partir", {"Área": "Sur", "Responsable": "Ines"}),
    ("proyectos/mapa", "Mapa de senderos", "Cerrado", {"Área": "Norte", "Responsable": "Leo", "Código": "P-03"}),
    ("casa/mudanza", "Mudanza", "Activo", {"Responsable": "Leo"}),
    ("casa/jardin", "Jardín de atrás", "Pausado", {"Área": "Sur"}),
    ("sueltos/archivo", "Archivo de fotos", "Activo", {}),
    ("negocios/vivero", "Vivero del valle", "Propuesta enviada", {"Responsable": "Ines", "Urgencia": "alta"}),
    ("negocios/imprenta", "Imprenta central", "Negociación", {"Responsable": "Leo", "Urgencia": "urgente"}),
    ("negocios/cooperativa", "Cooperativa de riego", "Prospecto", {}),
    ("mejoras/boletin", "Boletín mensual", "en curso", {"dueno": "Ines", "horas": "12"}),
    ("mejoras/plantillas", "Plantillas de informes", "idea", {"dueno": "Leo"}),
    ("taller/charlas/compost", "Compost en el balcón", "Activo", {}),
    ("taller/charlas/lluvia", "Juntar agua de lluvia", "Activo", {}),
    ("juegos/trompo", "Trompo de madera", "jugable", {"repositorio": "acme/trompo", "publico": "true"}),
    ("juegos/cometa", "Cometa de papel", "prototipo", {"repositorio": "acme/cometa", "publico": "false"}),
    ("juegos/casitas", "Casitas", "idea", {}),
]


#: los cronogramas de juguete: de cada proyecto, [título, días a su fecha, estado]. Hay cerradas, pasadas sin cerrar y por venir
CRONOGRAMAS_DE_JUGUETE = {
    "proyectos/huerto": [("Sesión 1: preparar la tierra", -20, "✅"), ("Sesión 2: almácigos", -13, "⬜"), ("Sesión 3: trasplante", -6, "⬜"),
                         ("Sesión 4: riego", 3, "⬜"), ("Sesión 5: cosecha", 10, "⬜"), ("Visita de la escuela", 12, "⬜"), ("Cierre con los vecinos", 40, "⬜")],
    "proyectos/informe": [("Entrega del borrador", -2, "⬜"), ("Presentación al directorio", 6, "⬜")],
    "casa/mudanza": [(f"Visita {n}", -30 + 3 * n, "⬜") for n in range(1, 7)],
}


def cronograma_de_juguete(ruta: str) -> str:
    """La sección `## Cronograma` de un proyecto de juguete, con sus fechas contadas desde hoy; "" si no tiene."""
    import datetime as dt

    clase = lambda que: next((c for p, c in (("Sesión", "sesión"), ("Entrega", "entrega"), ("Cierre", "hito")) if que.startswith(p)), "evento")
    # cada fila, con el id con que la nombra la tarea que la prepara (CADENCIA_DE_JUGUETE): f-01, f-02…
    filas = [f"| {que} | {(dt.date.today() + dt.timedelta(days=dias)).isoformat()} | {estado} | {clase(que)} <!-- id: f-{i:02} --> |\n"
             for i, (que, dias, estado) in enumerate(CRONOGRAMAS_DE_JUGUETE.get(ruta, ()), 1)]
    return "\n## Cronograma\n\n| Actividad | Fecha | Estado | Clase |\n|---|---|---|---|\n" + "".join(filas) if filas else ""


#: los proyectos de juguete con sus tareas en su carpeta (telar.tareas_de_carpeta), cada uno con el prefijo de sus ids, y las que
#: tienen: [ruta, id, título, prioridad, tamaño, dueño]. A los demás no se muda ninguna: no dicen su prefijo
CON_TAREAS_DE_JUGUETE = {"proyectos/huerto": "hue", "proyectos/taller": "tal"}
EN_SU_CARPETA_DE_JUGUETE = [
    ("proyectos/huerto", "hue-3f9a", "Comprar las semillas de otoño y anotar cuáles prendieron", 0, "rapida", "Leo"),
    ("proyectos/huerto", "hue-07c2", "Medir el agua que gasta cada cantero en una semana", 2, "larga", "Ines"),
]


def sembrar_en_carpeta(raiz: Path) -> None:
    """La declaración de las tareas que viven junto a lo suyo y las de EN_SU_CARPETA_DE_JUGUETE, en la carpeta de su proyecto."""
    (raiz / ".telar" / "tareas.yaml").write_text('version: 1\ncarpetas: ["proyectos/*/tareas"]\n', encoding="utf-8")
    for ruta, id, titulo, pri, tamano, dueno in EN_SU_CARPETA_DE_JUGUETE:
        carpeta = raiz / ruta / "tareas"
        carpeta.mkdir(parents=True, exist_ok=True)
        (carpeta / f"{id}.md").write_text(
            f"---\ntitulo: {titulo}\nestado: activa\nquien_la_tiene: persona\ncierra_cuando: está anotado\ndueno: {dueno}\nsobre: {ruta}\n"
            f"creada: 2026-10-01\nprioridad: {pri}\ntamano: {tamano}\n---\n\nUna tarea de juguete.\n\n## Historia\n\n- 2026-10-01 [creada] a mano\n",
            encoding="utf-8")


def sembrar_proyectos(raiz: Path) -> None:
    """Los proyectos de juguete (PROYECTOS_DE_JUGUETE), cada uno con su README, el perfil que los declara y sus tipos. Y un
    repositorio adentro, sin perfil."""
    (raiz / ".telar").mkdir(exist_ok=True)
    (raiz / ".telar" / "perfil.yaml").write_text(PERFIL_DE_JUGUETE, encoding="utf-8")
    (raiz / ".telar" / "dashboard.toml").write_text(TIPOS_DE_JUGUETE, encoding="utf-8")
    (raiz / "docs").mkdir(exist_ok=True)
    (raiz / "docs" / "vocabularios.yaml").write_text(VOCABULARIOS_DE_JUGUETE, encoding="utf-8")
    (raiz / "huerta").mkdir(exist_ok=True)
    (raiz / "huerta" / "README.md").write_text("# Huerta\n\nUn repositorio de juguete.\n", encoding="utf-8")
    sembrar_productos(raiz)
    sembrar_rutinas(raiz)
    for ruta, titulo, estado, filas in PROYECTOS_DE_JUGUETE:
        carpeta = raiz / ruta
        carpeta.mkdir(parents=True, exist_ok=True)
        suyo = {k: v for k, v in (("producto", USAN_DE_JUGUETE.get(ruta)), ("prioridad", PRIORIDADES_DE_JUGUETE.get(ruta))) if v} | AGENDA_DE_JUGUETE.get(ruta, {})
        if ruta in CON_TAREAS_DE_JUGUETE:
            suyo["prefijo_tareas"] = CON_TAREAS_DE_JUGUETE[ruta]
        if ruta.startswith(("mejoras/", "juegos/")):
            texto = "---\n" + "".join(f"{k}: {v}\n" for k, v in {"estado": estado, **filas, **suyo}.items()) + f"---\n\n# {titulo}\n"
        else:
            tabla = "".join(f"| **{k}** | {v} |\n" for k, v in {"Estado": estado, **filas}.items())
            texto = f"# {titulo}\n\n## Ficha\n\n| Campo | Detalle |\n|---|---|\n{tabla}\n## Pendientes\n\n- [ ] el primer paso\n"
            if suyo:
                texto = "---\n" + "".join(f"{k}: {v}\n" for k, v in suyo.items()) + f"---\n\n{texto}"
            texto += cronograma_de_juguete(ruta)
        (carpeta / "README.md").write_text(texto, encoding="utf-8")


#: los agentes de juguete: [carpeta, nombre, mundo, para qué es, su conversación (lo de la persona y lo del agente, por turnos)]
AGENTES_DE_JUGUETE = [
    ("oficina", "Oficina", "trabajo", "ordenar el día de trabajo", [
        "¿Qué me espera hoy?", "Dos cosas:\n\n1. El presupuesto del huerto: la versión nueva está lista para que la mires.\n"
        "2. La visita del jueves: falta confirmar la hora.\n\nLo demás avanza solo.",
        "Confirma la hora para las 10", "Quedó a las 10, y está en el calendario."]),
    ("hogar", "Hogar", "personal", "las cosas de la casa", [
        "¿Qué falta para el fin de semana?", "La lista de las compras está armada. Falta elegir entre la caminata y el museo: el sábado "
        "anuncian lluvia, así que propongo el **museo**.", "El museo", "Anotado: el sábado a las 11, el museo."]),
]


def sembrar_agentes(raiz: Path) -> None:
    """Dos agentes residentes de juguete (AGENTES_DE_JUGUETE), el interlocutor de cada mundo, cada uno con su hilo cerrado y la
    conversación que tuvo: en el estado y en la carpeta del agente de este hogar aislado, como los dejaría telar."""
    import datetime as dt

    from telar import rutas

    vinculos, sesiones, de_agente = {}, {}, {}
    antes = dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=40)
    for n, (clave, nombre, mundo, para, turnos) in enumerate(AGENTES_DE_JUGUETE, 1):
        carpeta = raiz / "agentes" / clave
        carpeta.mkdir(parents=True, exist_ok=True)
        (carpeta / "CLAUDE.md").write_text(f"# {nombre}\n\nUn agente de juguete.\n", encoding="utf-8")
        (carpeta / "agente.toml").write_text(f'nombre = "{nombre}"\npara = "{para}"\nmundo = "{mundo}"\n', encoding="utf-8")
        sid = f"00000000-0000-4000-8000-{n:012}"
        lineas, padre = [], None
        for i, texto in enumerate(turnos):
            suyo, uuid = i % 2 == 0, f"{n:08}-0000-4000-8000-{i:012}"
            mensaje = {"role": "user", "content": texto} if suyo else {
                "id": f"msg_{n}_{i}", "type": "message", "role": "assistant", "model": "juguete", "stop_reason": "end_turn",
                "content": [{"type": "text", "text": texto}], "usage": {"input_tokens": 10, "output_tokens": 10}}
            lineas.append({"type": "user" if suyo else "assistant", "uuid": uuid, "parentUuid": padre, "sessionId": sid, "cwd": str(carpeta),
                           "timestamp": (antes + dt.timedelta(minutes=i)).strftime("%Y-%m-%dT%H:%M:%S.000Z"), "message": mensaje})
            padre = uuid
        donde = rutas.claude() / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(carpeta))
        donde.mkdir(parents=True, exist_ok=True)
        (donde / f"{sid}.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lineas), encoding="utf-8")
        vinculos[nombre], sesiones[nombre], de_agente[nombre] = f"agentes/{clave}", [sid], clave
    estado = Path(os.environ["XDG_STATE_HOME"]) / "telar"
    estado.mkdir(parents=True, exist_ok=True)
    for archivo, datos in (("vinculos", vinculos), ("sesiones", sesiones), ("de_agente", de_agente)):
        (estado / f"{archivo}.json").write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")


def sembrar_productos(raiz: Path) -> None:
    """Lo que se vende de juguete (FICHAS_DE_JUGUETE): la declaración, cada ficha con su frontmatter y su backlog de ideas."""
    import datetime as dt

    (raiz / ".telar" / "productos.yaml").write_text(PRODUCTOS_DE_JUGUETE, encoding="utf-8")
    hoy = dt.date.today().isoformat()
    for ruta, titulo, frontmatter, ideas in FICHAS_DE_JUGUETE:
        carpeta = raiz / ruta
        carpeta.mkdir(parents=True, exist_ok=True)
        fm = "".join(f"{k}: {v}\n" for k, v in frontmatter.items())
        (carpeta / "README.md").write_text(f"---\n{fm}---\n\n# {titulo}\n\nLo que se vende, de juguete.\n\n## Pendientes\n\n- [ ] revisar el precio\n",
                                           encoding="utf-8")
        for i, (idea, estado, *nivel) in enumerate(ideas, 1):
            (carpeta / "backlog").mkdir(exist_ok=True)
            mas = f"valor: {nivel[0]}\nesfuerzo: {nivel[1]}\n" if nivel else ""
            (carpeta / "backlog" / f"I{i:02}.md").write_text(f"---\ntitulo: {idea}\nestado: {estado}\n{mas}---\n\nUna idea de juguete: lo que "
                                                             "propone y **por qué**.\n\n## Historia\n\n"
                                                             f"- {hoy} [creada] a mano\n", encoding="utf-8")


#: (nombre, cada, quién, prueba, los días de sus pruebas contados desde hoy, desde, más campos, historia): una de cada estado
RUTINAS_DE_JUGUETE = [
    ("Plan del día", "1 día", "yo", "archivo planes/{fecha}.md", [-2, -1, 0], -20, "prepara: periodico:planear\n", []),
    ("Regar los almácigos", "2 días", "yo", "linea riego.md", [-6], -20, "", []),
    ("Boletín a los vecinos", "14 días", "yo", "archivo boletines/{fecha}.md", [-14], -60, "prepara: skill:boletin\n", []),
    ("Afilar las herramientas", "7 días", "yo", "archivo filo/{fecha}.md", [-14], -60, "", ["-2 [saltada] {-7} · llovió toda la semana"]),
    ("Balance de la caja", "trimestre", "yo", "archivo cajas/{fecha}.md", [], 0, "", []),
    ("Cuentas del mes", "mes", "yo", "archivo cuentas/{fecha}.md", [], 0, "", []),
    ("Revisar los canteros", "3 días", "Leo", "archivo canteros/{fecha}.md", [-9], -30, "", []),
    ("Medir la humedad", "1 día", "agente:Oficina", "archivo humedad/{fecha}.csv", [-1], -10, "", []),
    ("Mirar la semana entera", "viernes", "yo", "", [], -30, "", ["-9 [hecha] a mano"]),
    ("Reunión del taller", "martes", "yo", "minuta reuniones/", [], -30, "", []),
    ("Clase de cerámica", "7 días", "yo", "archivo clases/{fecha}.md", [-12], -60, "", ["-10 [pausada] vuelve en marzo"]),
    ("Revisión del huerto", "lunes", "yo", "archivo huerto/{fecha}.md", [], 20, "", []),
]


def sembrar_rutinas(raiz: Path) -> None:
    """Lo que se repite, de juguete (RUTINAS_DE_JUGUETE): la declaración, un archivo por rutina y sus pruebas, contadas desde hoy."""
    import datetime as dt
    import re

    en = lambda n: (dt.date.today() + dt.timedelta(days=int(n))).isoformat()  # noqa: E731
    (raiz / ".telar" / "rutinas.yaml").write_text("carpeta: rutinas\n", encoding="utf-8")
    (raiz / "rutinas").mkdir(exist_ok=True)
    for nombre, cada, quien, prueba, dias, desde, mas, historia in RUTINAS_DE_JUGUETE:
        slug = re.sub(r"[^a-z]+", "-", nombre.lower().translate(str.maketrans("áéíóú", "aeiou")))
        pasado = [f"- {en(x.split(' ', 1)[0])} " + re.sub(r"\{(-?\d+)\}", lambda m: en(m[1]), x.split(" ", 1)[1]) for x in historia]
        (raiz / "rutinas" / f"{slug}.md").write_text(
            f"---\nnombre: {nombre}\ncada: {cada}\nquien: {quien}\n{mas}" + (f"prueba: {prueba}\n" if prueba else "") + f"desde: {en(desde)}\n---\n"
            "Una rutina de juguete: qué es y qué no dice su prueba.\n\n## Historia\n" + "\n".join([f"- {en(min(desde, 0))} [creada] a mano", *pasado]) + "\n",
            encoding="utf-8")
        clase, _, donde = prueba.partition(" ")
        for n in dias:
            f = raiz / donde.replace("{fecha}", en(n))
            f.parent.mkdir(exist_ok=True)
            with f.open("a", encoding="utf-8") as a:
                a.write(f"- {en(n)}: hecho\n" if clase == "linea" else "Una prueba de juguete.\n")


#: las capturas de juguete, siempre con la misma dirección: `scripts/medir.py obj:capturas:20260101-ca97a5`
CAPTURAS_DE_JUGUETE = "20260101-ca97a5"


def png_de_juguete(ancho: int, alto: int, tinta: tuple[int, int, int]) -> bytes:
    """Un dibujo de una pantalla: una barra arriba y filas de distinto largo, para ver si se corta, se estira o se corre."""
    import struct
    import zlib

    fondo, barra, tenue = b"\x1e\x1e\x2e", b"\x31\x32\x44", b"\x58\x5b\x70"
    filas = []
    for y in range(alto):
        if y < 44:
            fila = barra * ancho
        elif y % 30 < 14 and 60 < y < alto - 30:
            k = y // 30
            uno, largo = 90 + k * 37 % 60, min(ancho - 40, 160 + k * 97 % (ancho * 2 // 3))
            fila = fondo * 20 + bytes(tinta) * uno + fondo * 12 + tenue * max(0, largo - uno - 12)
        else:
            fila = b""
        filas.append(b"\0" + (fila + fondo * ancho)[:ancho * 3])
    trozo = lambda t, x: struct.pack(">I", len(x)) + t + x + struct.pack(">I", zlib.crc32(t + x))  # noqa: E731
    return (b"\x89PNG\r\n\x1a\n" + trozo(b"IHDR", struct.pack(">IIBBBBB", ancho, alto, 8, 2, 0, 0, 0))
            + trozo(b"IDAT", zlib.compress(b"".join(filas))) + trozo(b"IEND", b""))


def sembrar_capturas(sesion: Path) -> None:
    """Cuatro capturas de juguete (`telar mostrar`): dos de escritorio, una de teléfono y una sin pie."""
    from types import SimpleNamespace

    from telar.config import Capturas
    from telar.servicios import capturas

    carpeta = sesion / "dibujos"
    carpeta.mkdir(exist_ok=True)
    dibujos = [("antes.png", 1440, 900, (137, 180, 250)), ("despues.png", 1440, 900, (166, 227, 161)),
               ("telefono.png", 390, 844, (249, 226, 175)), ("sin-pie.png", 700, 260, (245, 194, 231))]
    for nombre, ancho, alto, tinta in dibujos:
        (carpeta / nombre).write_bytes(png_de_juguete(ancho, alto, tinta))
    g = capturas.guardar(SimpleNamespace(capturas=Capturas()), [carpeta / n for n, *_ in dibujos], "La barra nueva, antes y después",
                         ["Antes: cada fila corta su texto donde caiga, y no se sabe cuánto falta por leer",
                          "Después: la fila corta en la última palabra entera", "Lo mismo en el teléfono"], hilo="Faro", maquina="laptop")
    de = capturas.carpeta()
    (de / g.id).rename(de / CAPTURAS_DE_JUGUETE)
    capturas._anotar(de / CAPTURAS_DE_JUGUETE, g.model_copy(update={"id": CAPTURAS_DE_JUGUETE}))


def sembrar_tareas(carpeta: Path) -> None:
    """Las tareas de juguete (TAREAS_DE_JUGUETE y CADENCIA_DE_JUGUETE), una por archivo (T1.md…), con sus fechas contadas desde hoy."""
    import datetime as dt

    carpeta.mkdir(parents=True, exist_ok=True)
    hoy = dt.date.today()
    for i, (titulo, pri, dias, tamano, dueno, etiquetas, avance, proyecto, mundo) in enumerate(TAREAS_DE_JUGUETE, 1):
        campos = [("titulo", titulo), ("estado", "activa"), ("prioridad", str(pri)),
                  ("vence", "" if dias is None else (hoy + dt.timedelta(days=dias)).isoformat()), ("tamaño", tamano),
                  ("dueño", dueno), ("proyecto", proyecto), ("mundo", mundo), ("etiquetas", etiquetas),
                  ("creada", (hoy - dt.timedelta(days=30)).isoformat()), ("avance", avance)]
        campos += zip(("quien_la_tiene", "impedimento"), LA_TIENE_DE_JUGUETE.get(i, ("", "")))
        cuerpo = "\n".join(f"{k}: {v}" for k, v in campos if v)
        (carpeta / f"T{i}.md").write_text(f"---\n{cuerpo}\n---\n\nUna tarea de juguete.\n\n## Historia\n\n"
                                          f"- {(hoy - dt.timedelta(days=30)).isoformat()} [creada] a mano\n", encoding="utf-8")
    for i, (titulo, dueno, quien, proyecto) in enumerate(DE_UN_NEGOCIO, 95):
        cuerpo = "\n".join(f"{k}: {v}" for k, v in (("titulo", titulo), ("estado", "activa"), ("prioridad", "1"), ("proyecto", proyecto),
                           ("mundo", "trabajo"), ("tamaño", "rapida"), ("dueño", dueno), ("quien_la_tiene", quien), ("vence", hoy.isoformat())) if v)
        (carpeta / f"T{i}.md").write_text(f"---\n{cuerpo}\n---\n\nUna tarea de juguete.\n", encoding="utf-8")
    for i, (titulo, mundo) in enumerate(ALGUN_DIA_DE_JUGUETE, 101):
        (carpeta / f"T{i}.md").write_text(f"---\ntitulo: {titulo}\nestado: algun-dia\nmundo: {mundo}\nquien_la_tiene: persona\n"
                                          "impedimento: presencia · hay que ir\n---\n\nUna tarea de juguete.\n", encoding="utf-8")
    # una que se cerró por deducción y nadie ha confirmado (docs/contratos.md, «Quién cierra»)
    hace = lambda dias: (hoy - dt.timedelta(days=dias)).isoformat()
    (carpeta / "T90.md").write_text(f"---\ntitulo: Avisar a los vecinos del corte de agua\nestado: hecha\nproyecto: proyectos/huerto\nmundo: trabajo\n"
                                    f"creada: {hace(12)}\ncerrada: {hace(2)}\n---\n\nUna tarea de juguete.\n\n## Historia\n\n- {hace(12)} [creada] a mano\n"
                                    f"- {hace(2)} [cierre] hecha: inferida: el corte ya pasó y nadie reclamó\n", encoding="utf-8")
    en = lambda dias: "" if dias is None else (hoy + dt.timedelta(days=dias)).isoformat()
    for i, (titulo, pri, desde, vence, proyecto, prepara) in enumerate(CADENCIA_DE_JUGUETE, len(TAREAS_DE_JUGUETE) + 1):
        campos = [("titulo", titulo), ("estado", "activa"), ("prioridad", str(pri)), ("desde", en(desde)), ("vence", en(vence)),
                  ("clase", "cadencia"), ("sobre", prepara and f"fecha:{proyecto}/README.md#{prepara}"), ("proyecto", proyecto), ("mundo", "trabajo"), ("creada", en(-30))]
        campos += zip(("quien_la_tiene", "impedimento"), LA_TIENE_DE_JUGUETE.get(i, ("", "")))
        cuerpo = "\n".join(f"{k}: {v}" for k, v in campos if v)
        (carpeta / f"T{i}.md").write_text(f"---\n{cuerpo}\n---\n\nUna tarea de juguete.\n\n## Historia\n\n"
                                          f"- {en(-30)} [creada] a mano\n", encoding="utf-8")


#: las de los agentes, para «tareas › barrido»: [título, dueño, prioridad, días a que venza (None: sin fecha), mundo, las horas que
#: hace de su última revisión (None: nunca; 0: hoy), su desenlace y su texto, su última nota ("": ninguna)]
BARRIDO_DE_JUGUETE = [
    ("Juntar los precios de tres viveros", "oficina", 1, 3, "trabajo", 0, "avanzo", "están los tres, en la planilla del huerto", ""),
    ("Armar la lista de los que faltan por contestar la encuesta", "oficina", 2, None, "trabajo", 0, "avanzo", "van 14 de 20", ""),
    ("Seguir la respuesta de la cooperativa", "oficina", 2, 6, "trabajo", 0, "nada", "la contestan después de su reunión", ""),
    ("Elegir la imprenta del manual", "oficina", 1, 2, "trabajo", 0, "decision", "", ""),
    ("Pasar a la planilla las medidas del invernadero", "oficina", 0, 5, "trabajo", None, "", "", ""),
    ("Comparar los seguros del galpón", "oficina", 2, None, "trabajo", None, "", "", "¿Prefieres el que cubre granizo, aunque cueste más?"),
    ("Actualizar las fichas de las especies", "oficina", 3, None, "trabajo", 75, "nada", "falta la lista del segundo semestre", ""),
    ("Ordenar los correos del taller en una sola carpeta", "oficina", 2, -4, "trabajo", 50, "avanzo", "la mitad está movida", ""),
    ("Medir cuánta agua gasta el riego nuevo", "oficina", 2, 9, "trabajo", 27, "nada", "el medidor se instala esta semana", ""),
    ("Revisar las cuentas de la casa del mes", "hogar", 2, None, "personal", 0, "avanzo", "calzan todas menos la del agua", ""),
    ("Buscar un curso de natación para el verano", "hogar", 3, None, "personal", None, "", "", ""),
    ("Seguir el pedido de los libros", "hogar", 2, 1, "personal", 30, "nada", "llega el fin de semana", ""),
]


def sembrar_barrido(carpeta: Path) -> None:
    """Las tareas de los dos agentes de juguete (BARRIDO_DE_JUGUETE): revisadas hoy con cada desenlace, hace días y nunca."""
    import datetime as dt

    ahora = dt.datetime.now()
    for i, (titulo, dueno, pri, dias, mundo, horas, desenlace, texto, nota) in enumerate(BARRIDO_DE_JUGUETE, 110):
        vence = "" if dias is None else (ahora.date() + dt.timedelta(days=dias)).isoformat()
        # las de hoy, de este día aunque sea de madrugada
        cuando = ahora - dt.timedelta(hours=horas or 0)
        vuelve = f" · vuelve {(ahora.date() + dt.timedelta(days=4)).isoformat()}" if desenlace == "nada" else ""
        dice = {"avanzo": f"avanzó · {texto}", "nada": f"nada hoy · {texto}{vuelve}", "decision": "decisión · pregunta:raiz/imprenta"}
        historia = [f"- {(ahora - dt.timedelta(days=20 + i % 7)).date().isoformat()} [creada] a mano",
                    *([f"- {cuando:%Y-%m-%d %H:%M} [revision] {dice[desenlace]}"] if desenlace else []),
                    *([f"- {ahora - dt.timedelta(days=2):%Y-%m-%d %H:%M} [nota] {nota}"] if nota else [])]
        campos = (("titulo", titulo), ("estado", "activa"), ("prioridad", str(pri)), ("vence", vence), ("dueño", dueno), ("mundo", mundo),
                  ("quien_la_tiene", "agente"), ("creada", historia[0][2:12]))
        (carpeta / f"T{i}.md").write_text("---\n" + "".join(f"{k}: {v}\n" for k, v in campos if v) + "---\n\nUna tarea de juguete.\n\n## Historia\n\n"
                                          + "\n".join(historia) + "\n", encoding="utf-8")


def firma() -> dict[Path, int]:
    """La fecha de cada .py de src/telar: si cambia una, el servidor se reinicia."""
    return {p: p.stat().st_mtime_ns for p in FUENTE.rglob("*.py") if "__pycache__" not in p.parts}


def arrancar(puerto: int, socket: Path) -> subprocess.Popen:
    telar = shutil.which("telar") or "telar"
    # el código de esta copia, no el de la instalación: desde un worktree (un hijo con rama propia), el `telar`
    # instalado editable apunta a la carpeta principal, y serviría su página y su Python
    entorno = {**os.environ, "PYTHONPATH": os.pathsep.join(filter(None, [str(RAIZ / "src"), os.environ.get("PYTHONPATH", "")]))}
    return subprocess.Popen([telar, "serve", "--socket", str(socket), "--web", "--web-puerto", str(puerto), "--dev"],
                            start_new_session=True, env=entorno)


def parar(p: subprocess.Popen | None) -> None:
    if p is None or p.poll() is not None:
        return
    try:
        os.killpg(p.pid, signal.SIGTERM)
        p.wait(5)
    except (ProcessLookupError, subprocess.TimeoutExpired):
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    a.add_argument("--puerto", type=int, default=18780, help="el de la página de desarrollo (el de siempre es 8780)")
    a.add_argument("--juguete", action="store_true", help="con datos de juguete, aislado: nada de la persona (su "
                   "configuración, sus hilos, sus archivos), y la llave de juguete")
    o = a.parse_args()
    if not shutil.which("npm"):
        print("dev: falta npm (Node), para empaquetar la página", file=sys.stderr)
        return 1
    # en una carpeta propia (`telar serve` la deja solo para su dueño) y uno por puerto: dos worktrees con su dev.py a la
    # vez, cada uno en su --puerto, no se pisan el socket
    socket = Path(tempfile.gettempdir()) / f"telar-dev-{os.getuid()}" / f"telar-{o.puerto}.sock"

    # ⌃C, cerrar la terminal o un kill: igual se apagan los dos (corren en su propio grupo, no se enteran solos)
    def salir(*_):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, salir)
    signal.signal(signal.SIGHUP, salir)
    esbuild = subprocess.Popen(["npm", "run", "-s", "navegador:watch"], cwd=RAIZ / "pagina", start_new_session=True)
    # esbuild no lee nada de la persona; el servidor, con --juguete, sí que no: se aísla después de lanzar esbuild
    if o.juguete:
        print(f"dev: datos de juguete, la raíz en {juguete()}", flush=True)
    servidor = arrancar(o.puerto, socket)
    antes = firma()
    try:
        while True:
            time.sleep(0.5)
            if esbuild.poll() is not None:
                print("dev: esbuild terminó; salgo", file=sys.stderr)
                return 1
            ahora = firma()
            if ahora != antes:
                cambiados = sorted(str(p.relative_to(RAIZ)) for p in ahora.keys() | antes.keys() if ahora.get(p) != antes.get(p))
                antes = ahora
                print(f"{time.strftime('%H:%M:%S')} cambió {', '.join(cambiados[:3])}{'…' if len(cambiados) > 3 else ''}: reinicio el servidor", flush=True)
                parar(servidor)
                servidor = arrancar(o.puerto, socket)
            elif servidor.poll() is not None:
                # se cayó solo (un error al importar, típicamente): se reintenta con el próximo cambio
                time.sleep(0.5)
    except KeyboardInterrupt:
        return 0
    finally:
        parar(servidor)
        parar(esbuild)


if __name__ == "__main__":
    sys.exit(main())
