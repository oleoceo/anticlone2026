#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")/.."

if [[ $# != 1 || ( $1 != stop && $1 != update ) ]]; then
  echo 'Uso: bash scripts/control.sh stop|update' >&2
  exit 2
fi

if [[ $1 == update ]]; then
  npm run build
fi

# O pidfd mantém o sinal e a espera associados ao mesmo processo, mesmo com reúso do PID.
python3 - <<'PY'
import os
import re
import select
import signal
from pathlib import Path

try:
    raw = Path(".local/preview.pid").read_bytes()
except FileNotFoundError:
    print("Laboratório sem PID registrado.")
    raise SystemExit(0)

if not re.fullmatch(rb"[1-9][0-9]{0,6}\n?", raw) or int(raw) <= 1:
    raise SystemExit("PID inválido. Nenhum sinal enviado.")

pid = int(raw)
proc = Path(f"/proc/{pid}")
try:
    fd = os.pidfd_open(pid)
    if (not (proc / "cwd").samefile(".")
            or (proc / "cmdline").read_bytes() != b"bash\0scripts/preview.sh\0"
            or not (proc / "fd/9").samefile(".local/preview.lock")):
        raise SystemExit("PID não corresponde ao laboratório. Nenhum sinal enviado.")
    signal.pidfd_send_signal(fd, signal.SIGTERM)
except ProcessLookupError:
    print("Laboratório já encerrado.")
    raise SystemExit(0)
except OSError as error:
    raise SystemExit(f"Não foi possível parar o laboratório com segurança: {error}")

poller = select.poll()
poller.register(fd, select.POLLIN)
if not poller.poll(60000):
    raise SystemExit("O laboratório não encerrou em 60 segundos.")
print("Laboratório encerrado.")
PY

if [[ $1 == update ]]; then
  exec bash scripts/preview.sh
fi
