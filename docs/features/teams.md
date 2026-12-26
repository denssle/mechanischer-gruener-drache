# Teams (Feuer, Wasser, Luft, Erde)

Vier feste Teams, zunächst nur für Ping-Pong (seit 1.133.0, Idee vom 2026-11-07, durchentschieden am 2026-12-18 und 2026-12-25). Wer Ping-Pong-Punkte bekommt, bekommt sie auch für sein Team, am Monatsende kommt das beste Team in die Ruhmeshalle. **Gezählt wird ab Januar 2027** (`TEAM_START`). Beitreten geht schon vorher.

## Entscheidungen

- **Vier feste Teams, vorgegeben statt gegründet:** Feuer, Wasser, Luft, Erde (`TEAMS` in `team.service.ts`). Es kommen keine dazu. Bei einem kleinen Server gäbe es sonst schnell zehn Ein-Personen-Gilden.
- **Freiwillig:** Wer kein Team will, spielt wie bisher.
- **Ein Team ist eine Discord-Rolle, und die Rolle ist die Wahrheit.** Welche Rolle zu welchem Team gehört, steht auf `/config` (Bereich „Teams“). Verworfen: Redis als Wahrheit und die Rolle nur als Anzeige, dann könnten Rolle und Wertung auseinanderlaufen, ohne dass es jemand sieht.
- **Wer mehr als eine Team-Rolle trägt, zählt für kein Team** (`holeTeam` liefert `null`). Das passiert, wenn ein Admin von Hand zwei vergibt oder ein Wechsel mittendrin scheitert. Willkürlich eins zu bevorzugen, wäre schwerer zu durchschauen. `/diagnose` nennt diese Leute.
- **Ein Emoji je Team**, auf `/config` einstellbar (Unicode oder Server-Emoji, gespeichert wie beim Morgengruß über `deuteEmojiEingabe`). **Strenger geprüft als beim Morgengruß** (`istButtonEmoji`): genau ein Zeichen, und das muss ein Bild-Emoji, eine Flagge oder eine Tastenkappe sein. `deuteEmojiEingabe` nimmt auch „🔥🔥“ oder „#🔥“, auf einem Button verwirft Discord das samt der ganzen `/teamwahl`-Nachricht (Review 2026-12-26). Leer heißt Vorgabe (🔥 💧 💨 🌍), ein gelöschtes Server-Emoji fällt ebenfalls auf die Vorgabe zurück (`emojiMarkup`). Das Emoji steht auf den Buttons, in der Team-Zeile der Bestenliste und in der Ruhmeshalle. Das ist eine Item-Icon-Rolle und deshalb eine bewusste Ausnahme von der Emoji-Sparsamkeit (siehe CLAUDE.md). In den ephemeren Antworten der Teamwahl stehen keine Emojis.

## Beitreten und wechseln (`/teamwahl`)

- **`/teamwahl` (Admin) postet die Nachricht mit den vier Team-Buttons und einem fünften zum Austreten** im aktuellen Kanal. Steht in `NUR_ADMIN_BEFEHLE`, also nicht in `/hilfe` und nicht in den Tipps. Verweigert, solange nicht alle vier Rollen gesetzt sind oder der Bot sie nicht vergeben kann (Recht „Rollen verwalten“, Hierarchie), statt Buttons zu posten, die nichts tun. Der Text ist so formuliert, dass er auch nach dem Start noch stimmt („Gezählt wird ab Januar 2027“ steht nur drin, solange es noch nicht so weit ist).
- **Bewusst nicht `/rollenbutton`:** Der ist zustandslos (die Rolle steht in der `customId`, ein Klick schaltet sie an oder aus) und kennt weder „nur ein Team“ noch die Wechselsperre. Die Teamwahl hat eigene Buttons (`team-wahl:<team>`), hängt aber genauso am Verteiler `interaction.handler.ts`, dessen Fehlernetz (`meldeFehler`) Fehler der Teamwahl abfängt.
- **Austreten hat einen eigenen Button** (`team-wahl:austreten`) und geht jederzeit. **Ein Klick aufs eigene Team ändert nichts** („Du bist schon in Team X“). Bis zum Review vom 2026-12-26 hieß der Klick aufs eigene Team „austreten“. Das war genau der Klick, den man nach „Interaktion fehlgeschlagen“ wiederholt: Wer gerade gewechselt hatte, flog raus und kam bis Monatsende nicht wieder rein. Jetzt ist jeder Team-Klick wiederholbar, ohne etwas kaputtzumachen.
- **Der Klick meldet sich sofort zurück** (`deferReply`, ephemer), noch bevor er sich in die Schlange stellt, und antwortet per `editReply`. Rollen setzen kann dauern, wenn viele gleichzeitig klicken, und ohne die Rückmeldung wäre das Token nach 3 Sekunden verfallen.
- **Klick auf ein anderes Team:** neue Rolle dazu, alte weg. Erst die neue, dann die alten: Scheitert etwas dazwischen, hat die Person zwei Rollen (zählt für keins, `/diagnose` meldet es) statt gar keine. Gemerkt wird erst, wenn die Rollen sitzen.
- **Höchstens ein Wechsel pro Kalendermonat** (passend zur Season). **Der erste Beitritt ist frei**, ein Wiedereintritt nach einem Austritt zählt als Wechsel. Damit das unterscheidbar ist, merkt sich der Bot, wer schon einmal über `/teamwahl` beigetreten ist (`TEAM:BEIGETRETEN`). Wer seine Rolle von Hand bekommen hat, gilt beim ersten Klick als neu.
- **Klicks je Person laufen nacheinander** (`nacheinander('team-wahl:<userId>')`): Zwei schnelle Klicks auf verschiedene Teams lasen sonst beide „noch nicht gewechselt“, und die Person hätte zweimal im Monat gewechselt. Die Schlange gilt nur für die eine Person, deshalb sind die Discord-Aufrufe darin unkritisch.

## Wertung

- **Bewusst einfach: Wer Punkte bekommt, bekommt sie auch fürs Team.** Verlorene Punkte ziehen dem Team nichts ab. Gewertet wird die **Summe**, größere und aktivere Teams sind damit im Vorteil. Das ist hingenommen, Rivalität ums Mitspielen ist gewollt.
- **Andockpunkt ist `updateScore`** (`pingPong.handler.ts`), da läuft jede Punktänderung durch: Duell, Ansage, Taktik, Rundlauf, Doppel und die Adventskalender-Sterne (`schreibeGut`). Der alte Stand ist dort ein **Pflichtparameter**: Ein neuer Aufrufer, der ihn nicht mitgibt, scheitert am Typ, statt still keine Teampunkte zu vergeben. Ist der neue Stand höher, geht die Differenz an `teamService.schreibeGut`.
- **Maßgeblich ist das Team im Moment der Buchung.** Wer wechselt, nimmt seine bisherigen Punkte nicht mit.
- **Alle Buchungen laufen schon in der `PUNKTE_SCHLANGE`**, die Gutschrift damit auch, und kann nicht mit dem Season-Reset kollidieren. **`holeTeam` liest deshalb nur aus dem Cache**, nie per `members.fetch`: In der Schlange warteten sonst alle Spiele auf Discord. Der Cache ist vollständig, weil der Bot mit dem `GuildMembers`-Intent alle Mitglieder lädt. Wer nicht im Cache ist (z.B. weg vom Server), hat für die Buchung kein Team.
- **Die Team-Punkte selbst per `ZINCRBY`** (`TEAM:PUNKTE`): Anders als beim persönlichen Score gibt es keine Untergrenze und keine Adventsregel, die den alten Stand bräuchte.
- **Scheitert nur die Gutschrift, zählt das Spiel trotzdem** (Logzeile per `warneUndWeiter`).
- **Bewusst hingenommene Folgen der einfachen Regel:**
  - Spiele innerhalb eines Teams bringen dem Team immer einen Punkt (der 30-Sekunden-Cooldown bremst das).
  - Ein Doppel, in dem beide Sieger im selben Team sind, bringt dem Team zwei Punkte.
  - Beim Rundlauf zählt, wer am Ende Plus gemacht hat (nach der Untergrenze 0).
  - Der Adventskalender zählt mit, sowohl die Regeln, die Punkte im Spiel verändern, als auch die Sterne an Heiligabend. Erstmals im Dezember 2027.
  - **Es kann ein Siegerteam ohne Champion geben:** Wer gewinnt und danach verliert, steht persönlich wieder bei 0, das Team behält den Punkt.

## Anzeige und Abrechnung

- **Der Team-Stand steht in `/pingpong bestenliste`** als eine Zeile, z.B. „Teams: 💧 Wasser 12 · 🔥 Feuer 9 · 💨 Luft 0 · 🌍 Erde 0“, kein eigener Befehl. Das Team-Emoji steht **nur dort, nicht vor jedem Namen**, vor den Namen sitzt schon das persönliche Morgengruß-Emoji. Teams ohne Rolle fehlen, vor `TEAM_START` fehlt die Zeile ganz. Der Schlusssatz nennt dann auch das Siegerteam. Scheitert der Team-Stand, kommt die Bestenliste ohne ihn.
- **Abrechnung im selben Lauf wie der Champion** (`schliesseSeasonAb`, in der `PUNKTE_SCHLANGE`), **und zwar vor dem Champion-Eintrag**: Scheitert die Team-Abrechnung, ist für den Champion noch nichts geschrieben, und der nächste Lauf eine Minute später macht alles von vorn, samt Champion-Rolle. Stand sie dahinter, war der Champion beim zweiten Lauf schon eingetragen und die Rolle fiel aus (Review 2026-12-26). Ablauf: Platz eins kommt in die Team-Ruhmeshalle (`TEAM:RUHMESHALLE`), danach werden die Team-Punkte gelöscht. **Gleichstand wie beim Champion: das Los** (`waehleSieger`). Ohne Punkte gibt es kein Siegerteam. Vor `TEAM_START` wird nichts gekürt, sonst hätte die erste Abrechnung ein Dezember-Siegerteam aus den Tagen zwischen Deploy und Monatswechsel gemacht.
- **Eigener Hash statt Feld im Champion-Eintrag**, weil es Monate mit Siegerteam, aber ohne Champion geben kann. Geschrieben wird per `HSETNX`, nur in einen leeren Monat: Bricht die Abrechnung nach dem Eintrag ab, läuft sie eine Minute später erneut und darf den Sieger nicht durch einen Rest ersetzen.
- **Kein Verkündungspost am Monatsende**, wie beim Champion (dokumentierte Entscheidung, siehe [Ping-Pong](pingpong.md), Seasons). Das Siegerteam steht in `/pingpong ruhmeshalle`, in derselben Zeile wie der Champion des Monats („Januar 2027: Anna mit **12** Punkten · 🔥 Team Feuer mit **40** Punkten“).
- **Keine Siegerrolle:** Die Leute tragen ihr Team ja schon.

## Prüfen

- **`/diagnose`, Abschnitt „Teams“:** ob die Teamwertung schon läuft, je Team Rolle gesetzt/vorhanden samt Mitgliederzahl, Recht „Rollen verwalten“, Hierarchie, und wer mehr als eine Team-Rolle trägt.

## Später

- Die Teams sind als gemeinsamer Baustein angelegt (`team.service.ts`, `holeTeam`), damit andere Features sie nutzen können, etwa die Tierchen-Community-Ideen in `TODO.md`. Verhältnis zu den **Völkern und Klassen** (ebenfalls `TODO.md`), falls die kommen: Das wären zwei Zugehörigkeitssysteme nebeneinander.
