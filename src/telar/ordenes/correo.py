"""`telar correo enviar` — escribirle a un hilo de otra persona. **Alias** de `telar mensaje usuario+hilo@servidor -s
"asunto" -`: hace lo mismo y avisa por stderr. Lo que exige (`enviar`) es lo mismo por los dos caminos.

    echo "cuerpo" | telar mensaje usuario+hilo@servidor -s "asunto" - [--responde "<id>"]
    telar --otra-persona mensaje …         desde un hilo: lo aprueba la persona (telar.servicios.mandar)

A un hilo propio (de esta persona, en cualquier máquina) va por el bus, como `telar mensaje`. A otra
persona, también por el bus si esa persona tiene cuenta y nodo en él (telar.entre_personas): su nodo lo deja
en la casilla del hilo y lo entrega como cualquier mensaje. Si nadie lo atiende por el bus, por el correo del
servidor, que entrega su `cartero`. Leer la Maildir por ssh se retiró.
"""

from __future__ import annotations

import shlex

from telar.ordenes import _comun

AYUDA = "Alias de telar mensaje usuario+hilo@servidor -s \"asunto\" (escribirle a otra persona)."


_DIRECCION = r"[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+"


def es_propio(ctx, direccion: str) -> bool:
    """Si esa dirección es la de un hilo de esta misma persona, al que se llega por el bus: no es otra persona."""
    from telar import bus as mod_bus

    usuario, _, ext = direccion.rsplit("@", 1)[0].partition("+")
    return bool(ext) and mod_bus.hay_bus(ctx.config) and usuario == mod_bus.persona(ctx.config)


def enviar(ctx, direccion: str, asunto: str, cuerpo: str, *, responde: str = "", remoto: str = "",
           modo: str = "pedido") -> tuple[str, str]:
    """Manda un correo entre agentes. Devuelve (por dónde salió, error o ""). `modo` es el del mensaje a un hilo propio: a
    otra persona no viaja.

    Desde una máquina con cartero, con `mail`; desde otra, por ssh a la máquina de la
    dirección (su remitente queda verificado como el usuario de ssh). Lo que va en las
    cabeceras no puede traer saltos de línea: con uno se inyectan cabeceras nuevas.
    """
    import re
    import subprocess

    from telar.ordenes.agente import _cartero_aqui

    if not re.fullmatch(_DIRECCION, direccion):
        return "", f"«{direccion}» no es una dirección usuario[+hilo]@servidor"
    if not asunto.strip() or any(c in asunto for c in "\r\n"):
        return "", "el asunto va en una sola línea, y no vacío"
    if responde and not re.fullmatch(r"<[^<>\s]+>", responde.strip()):
        return "", f"«{responde}» no es un Message-Id (<algo@servidor>)"
    from telar import bus as mod_bus

    usuario, _, ext = direccion.rsplit("@", 1)[0].partition("+")
    if es_propio(ctx, direccion):
        # entre hilos de una misma persona, el correo es un mensaje del bus: sin Postfix ni cartero
        from telar.ordenes import mensaje

        try:
            m = mensaje.enviar(ctx, ext, f"Asunto: {asunto.strip()}\n\n{cuerpo.strip()}", modo=modo)
        except mod_bus.ErrorDeBus as e:
            return "", str(e)
        if m.get("estado") == "retenido":
            return "", f"retenido, no se entregó ({m['motivo']}); tu persona puede reanudarla con: telar contestar mensaje:{m['id']} soltar"
        return f"el bus (id {m['id']})", ""
    if ext and mod_bus.hay_bus(ctx.config):
        # a otra persona: por su cuenta del bus, si tiene nodo (telar.entre_personas); si no, el correo del
        # servidor, como antes
        try:
            r = mod_bus.escribir_a(ctx.config, usuario, ext, cuerpo.strip(), asunto=asunto.strip(), de=_quien(ctx))
            return f"el bus, a {usuario} (id {r.get('id', '?')})", ""
        except mod_bus.ErrorDeBus as e:
            if "no lo aceptó" in str(e):
                return "", str(e)
            # nadie lo atiende por el bus: sigue por el correo del servidor
    # sin charset declarado, quien lo lee asume us-ascii y cada tilde llega como «��»
    orden = ["mail", "-s", asunto.strip(), "-a", "MIME-Version: 1.0",
             "-a", "Content-Type: text/plain; charset=UTF-8", "-a", "Content-Transfer-Encoding: 8bit"]
    if responde:
        orden += ["-a", f"In-Reply-To: {responde.strip()}", "-a", f"References: {responde.strip()}"]
    orden.append(direccion)
    servidor = direccion.rsplit("@", 1)[1].split(".")[0]
    elegido = next((r for r in ctx.config.remotos if r.nombre == remoto), None) if remoto else next(
        (r for r in ctx.config.remotos if r.destino.rpartition("@")[2].split(".")[0] == servidor), None)
    if remoto and elegido is None:
        return "", f"no hay remoto «{remoto}»"
    if elegido is None and not _cartero_aqui():
        return "", f"no sé cómo llegar a {servidor}: ninguna máquina de [remotos] se llama así"
    comando = orden if elegido is None else ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8",
                                              elegido.destino, shlex.join(orden)]
    try:
        r = subprocess.run(comando, input=cuerpo, capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.TimeoutExpired) as e:
        return "", str(e)
    via = "aquí" if elegido is None else elegido.destino
    return via, "" if r.returncode == 0 else (r.stderr.strip() or f"mail salió con {r.returncode}")[-300:]


def _quien(ctx) -> str:
    """El hilo que escribe, para que quien recibe sepa a quién contestarle."""
    import os

    return os.environ.get("TELAR_HILO", "").strip()


def main(argv: list[str], ctx) -> int:
    p = _comun.analizador("correo", AYUDA)
    p.epilog = __doc__
    p.add_argument("verbo", choices=("enviar",), help="enviar: escribirle a un hilo de otra persona")
    p.add_argument("direccion", nargs="?", default="", help="usuario+hilo@servidor")
    p.add_argument("-s", "--asunto", default="", help="el asunto")
    p.add_argument("--responde", default="", help="el Message-Id al que se responde")
    p.add_argument("--remoto", default="", help="por esa máquina de [remotos]")
    p.add_argument("--json", action="store_true", help="el resultado, en una línea")
    o, codigo = _comun.parsear(p, argv)
    if o is None:
        return codigo
    import sys

    if not o.direccion:
        return _comun.queja("¿a quién? telar correo enviar usuario+hilo@servidor -s \"asunto\" (el cuerpo por stdin)")
    import shlex

    from telar.ordenes import mensaje
    from telar.servicios.mandar import OTRA_PERSONA

    propio = es_propio(ctx, o.direccion)
    desde = f"--{OTRA_PERSONA} " if not propio and mensaje.desde_un_agente() else ""
    _comun.alias("telar correo enviar", f"telar {desde}mensaje {shlex.quote(o.direccion)} -s \"…\" -" + (" --modo pedido" if propio else ""))
    if not propio and not mensaje.permite(ctx, OTRA_PERSONA):
        # lo mismo que por `telar mensaje`: ningún camino llega a otra persona sin que la de aquí lo apruebe
        nueva = [o.direccion, "-s", o.asunto, *(["--responde", o.responde] if o.responde else []),
                 *(["--remoto", o.remoto] if o.remoto else []), *(["--json"] if o.json else []), "-"]
        return _comun.queja(f"«{o.direccion}» es de otra persona, y escribirle desde un hilo lo aprueba la tuya. No lo "
                            f"mandé. Así, tu motor se lo pregunta (el cuerpo, por la entrada):\n  "
                            f"{mensaje.con_bandera(OTRA_PERSONA, nueva)}")
    cuerpo = "" if sys.stdin.isatty() else sys.stdin.read()
    via, problema = enviar(ctx, o.direccion, o.asunto, cuerpo, responde=o.responde, remoto=o.remoto)
    if problema:
        return _comun.queja(f"no se envió: {problema}")
    if o.json:
        return _comun.escribir_json({"enviado": True, "a": o.direccion, "via": via})
    print(f"enviado a {o.direccion} (por {via})")
    return 0
