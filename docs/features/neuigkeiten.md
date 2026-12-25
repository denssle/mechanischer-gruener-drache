# Bot-Neuigkeiten (seit 2026-12-25, 1.125.0, User-Wunsch)

- Zweck: Nach einem Update erzählt der Bot in einem auf `/config` gesetzten Kanal, was es Neues gibt. Optional und abschaltbar, ohne Kanal passiert nichts. Kein Slash-Command.
- **Texte von Hand in `src/data/neuigkeiten.ts`, nicht aus Commits oder PR-Titeln:** die sind für Entwickler geschrieben („Lobby-Klicks früh bestätigen“) und sagen den Leuten auf dem Server nichts.
- **Jede neue Funktion (x.y.0) braucht einen Eintrag**, ein Test vergleicht mit der Version in `package.json`, das Gate wird sonst rot. Gibt es nichts zu erzählen (Admin, Technik), steht dort bewusst `punkte: []`, dann bleibt der Bot still. Fehlerbehebungen (x.y.1 …) nur eintragen, wenn sie jemandem auffallen.
- **Ablauf** (`neuigkeiten.handler.ts`): Der 60-s-Timer in `index.ts` vergleicht `NEUIGKEITEN:LETZTE_VERSION` mit der laufenden Version und postet alle Einträge dazwischen, mehrere Versionen zusammen. Timer statt einmalig beim Start, damit ein frisch gesetzter Kanal sofort zählt und ein gescheiterter Post nachgeholt wird. Normale Neustarts lösen nichts aus.
- **Beim allerersten Mal nur der neueste Eintrag**, sonst käme die ganze Geschichte auf einmal.
- **Abgeschaltet zieht der Marker mit:** Wer den Kanal entfernt und später wieder setzt, bekommt nur, was danach kommt.
- **Versionen werden je Stelle als Zahl verglichen**, als Text wäre `1.99.0` neuer als `1.125.0`. Beim Zurückrollen auf eine ältere Version bleibt der Marker stehen.
- **Erst markieren, dann senden** (wie das Adventstürchen). Kommt gar nichts an, wird der Marker zurückgesetzt. Scheitert erst eine spätere Teilnachricht, wird nicht wiederholt.
- **Feste Kennung je Nachricht (`nonce` mit `enforceNonce`):** Bei Timeout oder 5xx kann der Post trotzdem angekommen sein. Beim Nachholen erkennt Discord die Kennung und legt keine zweite Nachricht an, das gilt aber nur für einige Minuten.
- **Ohne neue Versionsnummer keine Ankündigung:** Der Bot erkennt ein Update nur an `package.json`. Eine vergessene Erhöhung fängt die CI ab (`scripts/version-pruefen.sh`). Nehmen zwei offene PRs dieselbe Nummer, kann der grüne Check des zweiten veraltet sein, dann wird er nie erzählt. Beim Zusammenführen also eine eigene Nummer samt eigenem Eintrag vergeben.
- Niemand wird gepingt (`allowedMentions: {parse: []}`).
