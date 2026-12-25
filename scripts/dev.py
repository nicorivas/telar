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
    README, la máquina «laptop», sin bus, unas 30 tareas de juguete (`sembrar_tareas`), una docena de proyectos
    (`sembrar_proyectos`) y la llave LLAVE_JUGUETE.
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
    sembrar_proyectos(raiz)
    config = sesion / "config.toml"
    config.write_text(f'raiz = "{raiz}"\n\n[bus]\nmaquina = "laptop"\n\n[tipos.tarea]\ncarpeta = "{tareas}"\n\n'
                      f'[proveedores.tareas]\ntipo = "tipo"\ncarpeta = "{tareas}"\n\n'
                      '[mundos.trabajo]\nrutas = ["proyectos/", "negocios/", "mejoras/", "servicios/", "productos/"]\n\n[mundos.personal]\nrutas = ["casa/"]\n\n'
                      '[iniciativas]\nestados = ["idea", "preparación", "en curso", "en pausa", "terminada"]\n\n[repos.huerta]\nruta = "huerta"\n\n'
                      f'[vistas.gantt]\naparece = "pestana"\nnombre = "gantt"\ndentro = "proyectos"\ncomando = {json.dumps(GANTT_DE_JUGUETE)}\n',
                      encoding="utf-8")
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
    ("Pensar el tema del próximo boletín", 2, None, "", "", "", "", "proyectos/informe", "trabajo"),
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

#: quién puede mover algunas de esas tareas: {su número: [quien_la_tiene, impedimento]}. Con un impedimento y sin dueño, es de la
#: persona, y la lista abre con ellas
LA_TIENE_DE_JUGUETE = {
    4: ("persona", "presencia · hay que ir al taller"), 18: ("persona", "firma · el acuerdo"), 21: ("persona", "presencia · la biblioteca"),
    24: ("persona", "firma · los documentos"), 32: ("persona", "solo-ella · lo cuenta quien estuvo"),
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
      responsable: { tipo: persona, valores: [Ines, Leo], en: "{campo:Responsable}", vacio: sin responsable }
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
"""
#: lo que se vende (telar.productos): sus dos tipos, con lo que muestra cada uno
PRODUCTOS_DE_JUGUETE = """productos:
  - arquetipo: servicio
    nombre: servicios
    campos: {area: "{ruta:-2}"}
  - arquetipo: producto
    nombre: productos
"""
#: las fichas de lo que se vende: [carpeta, título, su frontmatter, sus ideas: (título, estado)]
FICHAS_DE_JUGUETE = [
    ("servicios/riego/goteo", "Riego por goteo", {"estado": "vigente", "responsable": "Ines", "repositorios": "[{ruta: huerta, nombre: huerta}, acme/goteo]"},
     [("Sensor de humedad", "idea"), ("Riego nocturno", "priorizada"), ("Manguera de colores", "descartada")]),
    ("servicios/riego/aspersion", "Aspersión de huertos", {"estado": "piloto", "responsable": "Leo"}, [("Boquillas de bajo caudal", "evaluando")]),
    ("servicios/sur/analisis", "Análisis de suelos", {"estado": "vigente"}, []),
    ("productos/almanaque", "Almanaque de siembra", {"estado": "piloto", "area": "Sur", "repositorios": "acme/almanaque"}, [("Versión para imprimir", "en-curso"), ("Edición de invierno", "lanzada")]),
]
#: lo que usa cada uno: la unidad que lo nombra en su campo `producto`
USAN_DE_JUGUETE = {"negocios/vivero": "goteo", "negocios/imprenta": "Almanaque de siembra", "negocios/cooperativa": "servicios/riego/aspersion"}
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
    for ruta, titulo, estado, filas in PROYECTOS_DE_JUGUETE:
        carpeta = raiz / ruta
        carpeta.mkdir(parents=True, exist_ok=True)
        if ruta.startswith("mejoras/"):
            texto = "---\n" + "".join(f"{k}: {v}\n" for k, v in {"estado": estado, **filas}.items()) + f"---\n\n# {titulo}\n"
        else:
            tabla = "".join(f"| **{k}** | {v} |\n" for k, v in {"Estado": estado, **filas}.items())
            texto = f"# {titulo}\n\n## Ficha\n\n| Campo | Detalle |\n|---|---|\n{tabla}\n## Pendientes\n\n- [ ] el primer paso\n"
            if ruta in USAN_DE_JUGUETE:
                texto = f"---\nproducto: {USAN_DE_JUGUETE[ruta]}\n---\n\n{texto}"
            texto += cronograma_de_juguete(ruta)
        (carpeta / "README.md").write_text(texto, encoding="utf-8")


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
        for i, (idea, estado) in enumerate(ideas, 1):
            (carpeta / "backlog").mkdir(exist_ok=True)
            (carpeta / "backlog" / f"I{i:02}.md").write_text(f"---\ntitulo: {idea}\nestado: {estado}\n---\n\nUna idea de juguete.\n\n## Historia\n\n"
                                                             f"- {hoy} [creada] a mano\n", encoding="utf-8")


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
