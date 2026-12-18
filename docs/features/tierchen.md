# Tierchen-Feature (`/tierchen`)

Ein Tamagotchi ohne schlechtes Gewissen (Stufe 1, seit 1.119.0, Idee vom 2026-12-15): Jede Person bekommt ein zufälliges Tier oder Monster, kann es taufen, füttern und streicheln. Training und Kämpfe sind die Stufen 2 und 3 und stehen mit allen Leitplanken in `TODO.md`. **Grundton: super chillig, im Zweifel gewinnt die entspanntere Variante.**

## Entscheidungen

- **Jedes Tier gibt es nur einmal.** Die einzige Quelle ist der Hash `TIERCHEN:VERGEBEN` (Art-ID → User-ID), vergeben wird per `HSETNX`. Greifen zwei Leute gleichzeitig nach derselben Art, entscheidet Redis, und die zweite Person bekommt eine andere. Verworfen: ein zusätzlicher Hash in Gegenrichtung (Person → Art), denn die beiden könnten nach einem Absturz auseinanderlaufen. Das Durchsuchen von ein paar hundert Einträgen kostet nichts.
- **Ein Tier pro Person, kein Tauschen, kein Neuwürfeln.** Gegen den doppelt abgeschickten Befehl hilft ein Lock von 10 Sekunden (`TIERCHEN:SUCHE:<userId>`).
- **Sind alle Arten vergeben, geht die nächste Person leer aus** („Der Wald ist leer"). Die Liste muss deshalb länger sein als der Server Mitglieder hat: 300 Arten bei 222 Mitgliedern (Stand 2026-12-15). Wird es knapp, `TIERCHEN_ARTEN` in `src/data/tierchen.ts` verlängern. Wer den Server verlässt, behält sein Tier, es wird nicht wieder frei.
- **Die Art ist nur Flavor**, die Kellerassel ist genauso stark wie der Drache. In die Liste gehören deshalb keine Werte.
- **Die `id` einer Art bleibt fest**, der `name` darf sich ändern. Fliegt eine vergebene Art aus der Liste, behält die Person „ein Tierchen unbekannter Art".
- **Kein Tier stirbt, und der Bot drängelt nicht:** keine Pings, keine DMs, kein Timer. Der Zustand wird beim Nachschauen aus dem letzten Füttern berechnet (`berechneZustand`): bis 12 Stunden satt, bis 3 Tage zufrieden, bis 14 Tage hungrig, danach beleidigt im Wald. Einmal füttern macht in jedem Zustand alles wieder gut. Auch aus dem Wald kommt das Tier immer zurück, egal wie lange es her ist: Man hat es für immer, und es wird nie an jemand anderen vergeben.
- **Streicheln geht bei allen**, füttern nur beim eigenen. Im Wald lässt sich ein Tier nicht streicheln. Gezählt wird nur die Summe, nicht, wer gestreichelt hat.
- **Antworten sind öffentlich, aber ohne Ping.** Spitznamen sind Freitext: `allowedMentions: {parse: []}`, Markdown wird entschärft. Nur „geht gerade nicht"-Antworten sind ephemer.
- **Jede Art hat eigene Reaktionen** aufs Füttern und Streicheln (`src/data/tierchenReaktionen.ts`). Sie kommen in 60 % der Fälle (`CHANCE_EIGENE_REAKTION`), sonst eine allgemeine Zeile, damit man nicht jedes Mal dasselbe liest. Eine neue Art braucht dort einen Eintrag, ein Test prüft das. Auch die Reaktionen sind nur Flavor.
- **Die allgemeinen Textzeilen müssen zu jeder Art passen**, auch zum Stein und zur Wolke: keine Pfoten, kein Fell.

Daten: siehe `docs/datenhaltung.md`.
