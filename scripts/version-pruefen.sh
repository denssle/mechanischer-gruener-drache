#!/usr/bin/env bash
# Prüft in der CI, ob ein PR mit Änderungen am Bot eine höhere Version trägt als main. Ohne neue Nummer
# kündigt der Bot das Update nicht an. Tests zählen nicht, sie ändern am laufenden Bot nichts.
# Aufruf: scripts/version-pruefen.sh <Vergleichsstand>, z.B. origin/main
set -euo pipefail

basis="$1"
geaendert=$(git diff --name-only "$basis" HEAD -- src ':(exclude,glob)src/**/*.test.ts')
if [ -z "$geaendert" ]; then
    echo "Keine Änderung am Bot, die Version darf bleiben."
    exit 0
fi

lies='JSON.parse(require("fs").readFileSync(0, "utf8")).version'
alt=$(git show "$basis:package.json" | node -p "$lies")
neu=$(git show HEAD:package.json | node -p "$lies")

if node -e '
    const [alt, neu] = process.argv.slice(1).map(version => version.split(".").map(Number));
    const i = neu.findIndex((zahl, stelle) => zahl !== alt[stelle]);
    process.exit(i >= 0 && neu[i] > alt[i] ? 0 : 1);
' "$alt" "$neu"; then
    echo "Version $alt -> $neu, passt."
else
    echo "::error file=package.json::Der PR ändert den Bot, aber die Version $neu ist nicht höher als $alt auf main."
    echo "Bitte erhöhen: 'npm version minor --no-git-tag-version' (neue Funktion) oder 'patch' (Fehlerbehebung)."
    exit 1
fi
