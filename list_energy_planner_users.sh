#!/usr/bin/env bash
# Energy Planner - Registered users (read-only)
# Usage: sudo bash list_energy_planner_users.sh [database-file]
set -euo pipefail

if [[ ${1:-} == "-h" || ${1:-} == "--help" ]]; then
    echo "Usage: sudo bash $0 [database-file]"
    echo "Default: /var/lib/energy-planner/energy.sqlite"
    exit 0
fi
if (( $# > 1 )); then
    echo "Usage: sudo bash $0 [database-file]" >&2
    exit 1
fi

db=${1:-"${ENERGY_DATA_DIR:-${HEATING_DATA_DIR:-/var/lib/energy-planner}}/energy.sqlite"}
if [[ ! -f "$db" ]]; then
    printf 'Energy Planner database not found: %s\n' "$db" >&2
    echo "Run on the application server, with sudo if needed." >&2
    exit 1
fi
db=$(realpath -e -- "$db")
command -v python3 >/dev/null || { echo "Python 3 is required." >&2; exit 1; }

# Open SQLite as the database owner. This avoids creating root-owned
# SQLite WAL/shared-memory sidecar files in a live application directory.
owner_uid=$(stat -c '%u' -- "$db")
runner=(python3)
if (( EUID == 0 && owner_uid != 0 )); then
    owner=$(stat -c '%U' -- "$db")
    command -v runuser >/dev/null || { echo "runuser is required." >&2; exit 1; }
    runner=(runuser -u "$owner" -- python3)
elif (( EUID != owner_uid )); then
    echo "Run with sudo or as the database owner." >&2
    exit 1
fi

"${runner[@]}" - "$db" <<'PYTHON'
import contextlib
import sqlite3
import sys
from pathlib import Path

db = Path(sys.argv[1])
try:
    with contextlib.closing(sqlite3.connect(
        db.as_uri() + '?mode=ro', uri=True, timeout=10
    )) as con:
        con.execute('PRAGMA query_only = ON')
        rows = con.execute("""
            SELECT id, email, created_at, last_login
            FROM users
            ORDER BY id
        """).fetchall()
except (OSError, sqlite3.Error) as exc:
    print(f"Could not read the Energy Planner users database: {exc}", file=sys.stderr)
    sys.exit(1)

def display(value):
    if value is None:
        return '—'
    # Prevent any control characters from affecting the terminal.
    return ''.join(ch if ch.isprintable() else '?' for ch in str(value))

headings = ('ID', 'Email', 'Registered (UTC)', 'Last login (UTC)')
formatted = [tuple(display(value) for value in row) for row in rows]
widths = [
    max([len(heading)] + [len(row[i]) for row in formatted])
    for i, heading in enumerate(headings)
]

def line(values):
    return '  '.join(value.ljust(width) for value, width in zip(values, widths)).rstrip()

print('Energy Planner - Registered users')
print(f'Database: {db}')
print()
print(line(headings))
print(line(tuple('-' * width for width in widths)))
for row in formatted:
    print(line(row))
print()
print(f'Total registered users: {len(rows)}')
PYTHON
