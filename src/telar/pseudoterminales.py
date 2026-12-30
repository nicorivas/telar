"""Las terminales de la máquina: cuántas hay abiertas, cuántas caben y qué programas las tienen.

Cada ventana de tmux, cada pestaña de Terminal y cada `telar mirar` de la página usa una pseudo-terminal, y el sistema da
un número fijo (en macOS, `kern.tty.ptmx_max`: 511 de fábrica). Cuando se acaban, todo lo que pide una falla con ENXIO,
«Device not configured» en macOS, que no dice nada a quien lo lee. Esto lo dice con su causa: lo usan `telar mirar`, la
terminal de la página (`telar.terminal`), lo que abre ventanas (`telar.mux.tmux`, `telar.movil`) y `telar doctor`.

Contar cuesta nada (los `/dev/ttysNNN` de macOS aparecen al abrirse una y se van al soltarse; en Linux, `/proc`). Saber de
quién son, unas décimas: `lsof` sobre `/dev/ptmx` solo, no sobre toda la máquina, y un `ps`. Se pregunta solo cuando ya
faltan. Una terminal sigue ocupada mientras cualquiera de sus dos lados esté abierto: el del programa que la creó (tmux,
Terminal, un agente), que es a quien se le cuenta, o el de lo que corre adentro. Si quien la creó ya la soltó y su
shell sigue vivo, nadie la mira y sigue contando: va como «sin dueño».
"""

from __future__ import annotations

import errno
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

#: hasta dónde deja subir el tope el núcleo de macOS (PTMX_MAX_HARD, en bsd/kern/tty_ptmx.c)
TOPE_MACOS = 999

#: desde qué parte del tope avisa `telar doctor`
UMBRAL = 0.8

#: lo que se le agrega al nombre de un programa que sigue vivo en una terminal que ya nadie tiene
SIN_DUENO = "sin dueño"

#: los que cuentan como shell en `shells_sueltos`
SHELLS = frozenset({"sh", "bash", "zsh", "fish", "ksh", "tcsh", "csh", "dash"})

#: desde cuántos shells sueltos avisa `telar doctor`: uno o dos no le quitan nada a nadie
MUCHOS_SUELTOS = 10

_TTY_MACOS = re.compile(r"ttys\d{3}")


@dataclass(frozen=True, slots=True)
class Uso:
    en_uso: int
    tope: int

    @property
    def parte(self) -> float:
        return self.en_uso / self.tope


@dataclass(frozen=True, slots=True)
class Programa:
    """Un programa y las terminales que tiene. `pid` es el proceso que tiene más, y `del_pid`, cuántas."""

    nombre: str
    cuantas: int
    pid: int = 0
    del_pid: int = 0

    def __str__(self) -> str:
        if self.pid and self.del_pid == self.cuantas:
            return f"{self.nombre} {self.cuantas} (pid {self.pid})"
        if self.pid and self.del_pid > 1:
            return f"{self.nombre} {self.cuantas} ({self.del_pid} en el pid {self.pid})"
        return f"{self.nombre} {self.cuantas}"


# ── cuántas ──────────────────────────────────────────────────────────────────

def abiertas_macos(carpeta: str = "/dev") -> set[str]:
    """Las terminales abiertas («ttys003»). Los `ttys0`…`ttysf`, de un dígito, son los viejos y están siempre."""
    return {n for n in os.listdir(carpeta) if _TTY_MACOS.fullmatch(n)}


def uso() -> Uso | None:
    """Cuántas hay en uso y cuántas caben; None si no se puede saber."""
    try:
        if sys.platform == "darwin":
            tope = int(subprocess.run(["/usr/sbin/sysctl", "-n", "kern.tty.ptmx_max"], capture_output=True, text=True,
                                      timeout=5).stdout)
            u = Uso(len(abiertas_macos()), tope)
        else:
            nucleo = Path("/proc/sys/kernel/pty")
            u = Uso(int((nucleo / "nr").read_text()), int((nucleo / "max").read_text()))
    except (OSError, ValueError, subprocess.SubprocessError):
        return None
    return u if u.tope > 0 else None


# ── de quién ─────────────────────────────────────────────────────────────────

@dataclass(slots=True)
class _Foto:
    """Lo que dijeron `lsof -F pr /dev/ptmx` (quién tiene el lado de afuera de cada terminal; solo se ven los procesos de
    la cuenta que pregunta) y `ps -axo tty=,pid=,ppid=,uid=,comm=` (qué corre adentro)."""

    nombres: dict[int, str]
    padres: dict[int, int]
    cuentas: dict[int, str]
    adentro: dict[str, list[int]]
    duenos: dict[str, int]

    def primero(self, tty: str) -> int:
        """El primer proceso de adentro: el que no tiene a su padre en la misma terminal. 0 si no hay ninguno."""
        aqui = self.adentro.get(tty, [])
        return next((p for p in aqui if self.padres[p] not in aqui), 0)

    def suelta(self, tty: str) -> bool:
        """Si algo corre adentro y quien la tenía ya la soltó. Que el padre siga vivo no dice lo contrario: tmux mata la
        ventana, y el shell que no se enteró sigue siendo hijo suyo. Si el padre es de otra cuenta (sshd, de root), la
        tiene él, y no se ve."""
        p = self.primero(tty)
        if tty in self.duenos or not p:
            return False
        padre = self.padres[p]
        return padre <= 1 or self.cuentas.get(padre) in (None, self.cuentas[p])


def _leer(lsof: str, ps: str) -> _Foto:
    f = _Foto({}, {}, {}, defaultdict(list), {})
    for renglon in ps.splitlines():
        p = renglon.split(None, 4)
        if len(p) != 5 or not (p[1].isdigit() and p[2].isdigit()):
            continue
        pid = int(p[1])
        # el shell de entrada se llama «-zsh», y macOS da la ruta entera del programa
        f.nombres[pid] = p[4].strip().rsplit("/", 1)[-1].lstrip("-") or p[4].strip()
        f.padres[pid], f.cuentas[pid] = int(p[2]), p[3]
        f.adentro[p[0]].append(pid)
    pid = 0
    for renglon in lsof.splitlines():
        if renglon.startswith("p") and renglon[1:].isdigit():
            pid = int(renglon[1:])
        elif renglon.startswith("r0x") and pid:
            # el número del dispositivo: el menor (los 24 bits de abajo) es el de su /dev/ttysNNN
            f.duenos.setdefault(f"ttys{int(renglon[1:], 16) & 0xFFFFFF:03d}", pid)
    return f


def repartir(abiertas: set[str], lsof: str, ps: str) -> list[Programa]:
    """Las terminales `abiertas` por programa, del que tiene más al que tiene menos (las salidas, en `_Foto`). Puro."""
    f = _leer(lsof, ps)
    cuenta: dict[str, Counter[int]] = defaultdict(Counter)
    for tty in abiertas:
        primero = f.primero(tty)
        if tty in f.duenos:
            pid = f.duenos[tty]
            cuenta[f.nombres.get(pid, f"pid {pid}")][pid] += 1
        elif not primero:
            cuenta["sin programa a la vista"][0] += 1
        elif f.suelta(tty):
            cuenta[f"{f.nombres[primero]} {SIN_DUENO}"][0] += 1
        else:
            cuenta[f.nombres[f.padres[primero]]][f.padres[primero]] += 1
    lista = []
    for nombre, por_pid in cuenta.items():
        pid, del_pid = por_pid.most_common(1)[0]
        lista.append(Programa(nombre, sum(por_pid.values()), pid, del_pid if pid else 0))
    return sorted(lista, key=lambda x: (-x.cuantas, x.nombre))


def shells_sueltos(abiertas: set[str], lsof: str, ps: str, cuenta: str) -> list[int]:
    """Los shells de `cuenta` (su uid) que quedaron solos en una terminal que ya nadie tiene: sin nada más corriendo
    adentro ni un hijo en otra parte, así que cerrarlos no pierde nada. Puro."""
    f = _leer(lsof, ps)
    con_hijos = set(f.padres.values())
    return sorted(p for tty in abiertas if f.suelta(tty) and len(f.adentro[tty]) == 1
                  and f.nombres[p := f.primero(tty)] in SHELLS and p not in con_hijos and f.cuentas[p] == cuenta)


def _preguntar(que: Callable[[set[str], str, str], list]) -> list:
    """`que` con las terminales de esta máquina y las dos salidas; vacío si no se pudo saber, y en Linux, donde no se
    pregunta. En ese orden: una terminal que se abra entremedio no está en la primera lista, y no se cuenta."""
    if sys.platform != "darwin":
        return []

    def salida(*orden: str) -> str:
        # lsof sale con 1 si algo no lo pudo mirar: lo que alcanzó a decir sirve igual
        return subprocess.run(orden, capture_output=True, text=True, errors="replace", timeout=5).stdout

    try:
        abiertas = abiertas_macos()
        lsof = salida("/usr/sbin/lsof", "-n", "-P", "-w", "-F", "pr", "/dev/ptmx")
        # sin la salida de lsof, todas parecerían sueltas
        return que(abiertas, lsof, salida("/bin/ps", "-axo", "tty=,pid=,ppid=,uid=,comm=")) if lsof else []
    except (OSError, subprocess.SubprocessError):
        return []


def programas() -> list[Programa]:
    """Qué programas tienen las terminales de esta máquina."""
    return _preguntar(repartir)


def sueltos() -> list[int]:
    """Los shells de esta persona que quedaron vivos sin su ventana (`shells_sueltos`)."""
    return _preguntar(lambda a, lsof, ps: shells_sueltos(a, lsof, ps, str(os.getuid())))


# ── decirlo ──────────────────────────────────────────────────────────────────

def quienes(lista: list[Programa], cuantos: int = 3) -> str:
    """«tmux 39 (pid 83), zsh sin dueño 12 (su terminal ya se cerró y siguen vivos)», los que tienen más."""
    return ", ".join(f"{p} (su terminal ya se cerró y siguen vivos)" if p.nombre.endswith(SIN_DUENO) else str(p)
                     for p in lista[:cuantos])


def que_hacer(u: Uso | None) -> str:
    mac = sys.platform == "darwin"
    hasta = TOPE_MACOS if mac else (u.tope * 2 if u else 8192)
    base = "cierra o reinicia lo que las acumula (lo que quedó sin dueño, con kill)"
    if u and u.tope >= hasta:
        return base
    return (f"{base}; para subir el tope hasta el próximo reinicio: sudo sysctl -w "
            f"{'kern.tty.ptmx_max' if mac else 'kernel.pty.max'}={hasta}")


def mensaje(u: Uso | None, lista: list[Programa]) -> str:
    """La falla, en una línea y con la causa primero: el cierre de un WebSocket lleva solo el comienzo."""
    cuantas = f": {u.en_uso} de {u.tope} en uso" if u else ""
    tienen = f" Las que más tienen: {quienes(lista)}." if lista else ""
    hacer = que_hacer(u)
    return f"esta máquina se quedó sin terminales{cuantas}.{tienen} {hacer[0].upper()}{hacer[1:]}"


def falla(que: str | OSError) -> str:
    """Si `que` (lo que dijo tmux, o el error de `os.openpty`) es que la máquina se quedó sin terminales, el mensaje que
    lo dice; si no, ''."""
    if isinstance(que, OSError):
        # ENXIO en macOS, ENOSPC en Linux: pedir una terminal no da ENOSPC por el disco
        es = que.errno in (errno.ENXIO, errno.ENOSPC)
        u = uso() if es else None
    else:
        dijo = que.lower()
        es = "device not configured" in dijo
        u = uso() if es else None
        if "fork failed" in dijo and "no space left on device" in dijo:
            u = uso()
            es = u is not None and u.en_uso >= u.tope
    return mensaje(u, programas()) if es else ""
