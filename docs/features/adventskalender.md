# Ping-Pong-Adventskalender (seit 2026-12-01, 1.108.0)

Community-Wunsch: ein Adventskalender für Ping-Pong. Vom 1. bis 24. Dezember geht jede Nacht um Mitternacht ein Türchen auf (bis 2026-12-06 um 6 Uhr, siehe unten), als Post im **Ping-Pong-Kanal** (`/config`, Bereich Ping-Pong, optional).

## Was ein Türchen ist
- **Werktags eine Aufgabe** („Gewinne ein Taktikduell“, „Verliere knapp 2:3“, …). Wer sie mit einem Spiel schafft, bekommt einen **Stern**, höchstens einen pro Türchen. Die Sterne zählen getrennt von der Season, die Punktewertung bleibt sauber.
- **Am Wochenende eine Regel**, die die Punkte aller Spiele verändert („Doppelt oder nichts“, „Trostpreis“, …). User-Entscheidung: auch kleine Geschenke (Extrapunkte) sind erlaubt, die Dezember-Season verschiebt sich dadurch ein wenig.
- **Am 24. immer die Bescherung**: niemand verliert Punkte, jeder Sieg bringt einen extra, und der Post zeigt den **Endstand der Sterne** mit Gratulation (Gleichstand teilt sich den Platz). Am 24. gibt es deshalb keine Aufgabe mehr, sonst kämen nach dem Endstand noch Sterne dazu.
- Verworfen: „Punkte in Höhe des Tages“ (User: zu unkreativ; außerdem 300 Gratispunkte, die Season ginge an den fleißigsten Türchen-Öffner). Kein eigener Befehl (User-Entscheidung): Hilfe und Tipps bleiben unverändert, alles läuft über den Post und die Ergebniszeilen.

## Wozu die Sterne sind (seit 2026-12-01, 1.109.0)
- **An Heiligabend wird jeder Stern zu einem Punkt in der Dezember-Season** (User-Entscheidung). Vorher zählten die Sterne nur für den Endstand, das trieb nur die Spitze an. Mit Punkten zählt jeder Stern für den Dezember-Champion, der am Monatswechsel ohnehin gekürt wird. Ein Werktags-Fleißiger kommt auf höchstens 17 Punkte; der User hält das für unkritisch (Monatssieger lagen schon bei 80 Punkten).
- Verworfen bzw. offen gelassen: „Adventsmeister“ dauerhaft in der Ruhmeshalle (Anreiz nur für Platz eins), ein Punkt je zwei Sterne.
- Jeder Post ab Türchen 2 sagt, wozu die Sterne da sind (`STERNE_ZWECK`); am ersten Tag steht es in der Einleitung, am 24. im Endstand („Jeder Stern ist jetzt ein Punkt …“).
- **Einlösen** (`tuerchenPost.loeseSterneEin`) läuft am 24. ab Mitternacht **vor** dem Post und **unabhängig vom Kanal** – die Punkte stehen den Leuten auch zu, wenn nichts gepostet wird. Je Person erst markieren (`ADVENTSKALENDER:<jahr>:EINGELOEST`), dann buchen: ein abgebrochener Lauf macht beim nächsten Timer-Lauf weiter, doppelt bedacht wird niemand (im schlimmsten Fall fehlen einer Person die Punkte). Logzeile je Person.
- Gebucht wird über **`pingPongHandler.schreibeGut(userId, punkte)`** – die einzige Stelle, an der der Kalender in den Ping-Pong-Code greift (Gegenrichtung zu `runde.ts`). Sie läuft über `getScore`/`updateScore`, bedient also beide Speicherorte des Scores. `tuerchenPost.ts` darf `pingPong.handler` importieren, weil es nur von `index.ts` geladen wird.
- Bis Heiligabend kommen danach keine Sterne mehr dazu: am 24. gibt es keine Aufgabe, und verlängert wird höchstens bis zum 23.

## Generisch über die Jahre
- Welches Türchen wann dran ist, ergibt sich **nur aus dem Datum**: Werktage ziehen der Reihe nach aus den gemischten Aufgaben, Wochenenden aus den gemischten Regeln. Gemischt wird deterministisch mit dem Jahr als Startwert (`mische`, mulberry32): gleiche Reihenfolge bei jedem Neustart, jedes Jahr eine andere.
- **Jeden Tag etwas anderes** (User-Wunsch): die Türchen 1 bis 23 haben höchstens 17 Werktage und 8 Wochenendtage. Deshalb mindestens 17 Aufgaben und 8 Regeln in `inhalte.ts`; ein Test prüft für 25 Jahre, dass sich kein Türchen wiederholt.
- **Besondere Tage:** Nikolaus (6.12.) und die vier Adventssonntage bekommen eine eigene Zeile im Post. Die Adventssonntage werden berechnet (vierter Advent = Sonntag vor dem 25., ist Heiligabend ein Sonntag, ist er es selbst).
- Gespeichert wird je Jahr in eigenen Keys (`ADVENTSKALENDER:<jahr>:…`, siehe `docs/datenhaltung.md`). Nichts muss zurückgesetzt werden.

## Fallbacks
- **Post scheitert:** das Türchen wird **vor** dem Senden als gepostet markiert und bei gescheitertem `send` wieder freigegeben (`gibMarkerFrei`), der nächste Lauf des 60-s-Timers versucht es erneut. Bis 1.111.1 kam der Marker erst nach dem Senden: fiel Redis genau dazwischen aus, wäre das Türchen ein zweites Mal gekommen (Review 2026-12-06). Lässt sich der Marker nicht entfernen, gilt das Türchen als gepostet, ohne es zu sein; das Log nennt dann das Feld, das von Hand zu löschen ist. Verworfen: weiter erst nach dem Senden markieren (ein Doppelpost fällt allen auf, ein hängender Marker steht wenigstens laut im Log). **Kanaltyp:** `holeKanal` prüft `isSendable()`, statt zu casten. `/config` lässt ohnehin nur Text- und Ankündigungskanäle zu, das hier ist die zweite Linie. Ohne Kanal kein Marker, wird er im Lauf des Tages gesetzt, kommt das Türchen noch.
- **Um Mitternacht, nicht morgens** (User-Entscheidung 2026-12-06): Regel und Aufgabe gelten ab 00:00, also kommt die Ankündigung auch dann. Vorher ging das Türchen um 6 Uhr auf, und ein Rundlauf um 00:03 bekam den Außenseiter-Bonus des 6.12., bevor ihn jemand kannte. Verworfen: Regel und Aufgabe erst ab dem Post gelten lassen (dann hätte nachts die Regel vom Vortag weitergegolten, die laut Post „bis Mitternacht“ gilt).
- **Post kommt spät** (ab `NACHHOL_STUNDE`, 12 Uhr, z.B. Deploy am Nachmittag wie am 2026-12-01): die Aufgabe gilt **am Folgetag noch**, der Post sagt das dazu. Grundlage ist der gespeicherte Post-Zeitpunkt je Türchen (`istVerlaengert`).
- **Ein Tag fällt ganz aus** (Bot down): der nächste Post holt das gestrige Aufgaben-Türchen nach („Nachgeholt: …“), es gilt dann heute noch. Nur das direkt vorherige Türchen, ältere sind verloren; Regel-Tage werden nicht nachgeholt.
- Verlängert wird höchstens bis zum 23., am 24. steht der Endstand.
- Eine verlängerte Aufgabe ist ein **eigenes Türchen**: wer am Folgetag beide schafft, bekommt zwei Sterne (der Stern hängt am Türchen, nicht am Tag).

## Nachvollziehbarkeit
- Im **Spielergebnis** steht, wer welches Türchen geschafft hat, mit dem neuen Stand („bekommt einen Stern, jetzt 4 Sterne“). An Regel-Tagen nennt das Ergebnis die Regel **und was sie bei diesem Spiel bewirkt hat** („Adventsregel heute: **Außenseiter-Tag**, dadurch <@a> **+1** extra.“, bei Verlusten „<@b> verliert nichts“ bzw. „verliert 1 Punkt mehr“ statt eines „+1“ neben unverändertem Stand, sonst „bei diesem Spiel ohne Wirkung“). Bis 1.110.0 stand nur der Name da; am 5./6.12. beschwerten sich die Leute, es gebe keine Bonuspunkte, obwohl jeder gebucht war (nachgerechnet an den Ständen: Ansage mit Großmaul-Tag +3, Außenseiter-Sieg von 0 auf 2). Die Wirkung rechnet `runde.ts` aus `punkteVorher` samt Untergrenze 0, also so, wie sie im Stand ankommt.
- Der **Post am Folgetag** sagt, wer das gestrige Türchen bisher geschafft hat, und zeigt den Zwischenstand (Top 10).
- Jeder Stern schreibt eine Logzeile (`Adventskalender: Stern für Türchen N an <userId>, jetzt M`), nur IDs.

## Kapselung (User-Wunsch: „so gekapselt wie möglich“)
Alles liegt in **`src/adventskalender/`**, der Ping-Pong-Code kennt nur eine Schnittstelle:
- `inhalte.ts`: Texte (Aufgaben, Regeln, Bescherung, besondere Tage). Neue Einträge hier, die Logik dazu in `kalender.ts` – der Typ `Record<AufgabeId, …>` erzwingt sie.
- `kalender.ts`: reine Logik ohne Discord und Redis (Türchen, Regeln, Aufgaben-Prüfung, Fallback-Regeln, Texte).
- `adventskalender.service.ts`: Redis.
- `runde.ts`: **die einzige Schnittstelle für Ping-Pong**. `starteAdventRunde(spiel)` liefert `passeAn(userId, delta)` (vor dem Clamp auf 0) und `abschluss()` (Regel- und Sterne-Zeilen fürs Ergebnis). Außerhalb des Advents wirkungslos. Ohne `client`-Import, weil `pingPong.handler` über `commands/index.js` erreichbar ist (Zirkular-Import-Falle, CLAUDE.md).
- `tuerchenPost.ts`: der tägliche Post, nur von `index.ts` importiert (Minuten-Timer).

Der Ping-Pong-Code beschreibt jedes Spiel als `AdventSpiel` (Art, Teilnehmer, Sieger, Verlierer, Satz, beim Doppel `gelost`, Punkte vor dem Spiel) – in `trageErgebnisEin` (alle drei Duell-Arten), im Rundlauf (Sieger/Verlierer = Finalisten) und im Doppel. Dafür liest Rundlauf und Doppel jetzt **erst alle Stände, dann schreibt es**: der Außenseiter-Vergleich braucht die Stände vor dem Spiel. Ein Taktikduell, das die Aktionen entschieden haben, hat keinen Satz (`satz: null`), zählt also nicht für „zu null“/„knapp“.

Die Ping-Pong-Tests mocken `runde.ts` neutral: sonst würde im Dezember eine Wochenend-Regel ihre erwarteten Punkte verändern. Die Anbindung prüft dort „Adventskalender-Anbindung“, den Kalender selbst `src/adventskalender/*.test.ts`.

## Fehler
- `abschluss()` fängt alles ab und loggt per `console.error`: ein Fehler beim Speichern kostet höchstens die Sterne-Zeile, nie das Spiel.
- Der Stern-Marker (SADD) wird **vor** dem Zähler gesetzt: scheitert der Zähler, fehlt ein Stern, es gibt nie zwei.
