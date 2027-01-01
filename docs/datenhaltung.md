# Datenhaltung

Was der Bot speichert, warum, wie lange – und was er bewusst **nicht** speichert.

Gedacht als ehrliche Antwort auf die Frage „was weiß der Bot eigentlich über mich?" und als
Entscheidungsgrundlage, bevor ein neues Feature anfängt, Daten zu horten.

Alles liegt in **Redis** auf dem Uberspace (Unix-Socket, nur lokal erreichbar). Keine Replikation, keine
Verschlüsselung im Ruhezustand – ein privater Hobby-Server, kein Enterprise-Setup. Das tägliche Backup
steht in [Betrieb](betrieb.md); es enthält dieselben Daten und landet in `~/backups/drache/`, 14 Tage lang.

## Leitplanken

1. **Nichts speichern, was wir nicht brauchen.** Alles, was live abrufbar ist (Spieldaten von
   lotgd.de, Discord-Profile, Twitch-Status), wird bei Bedarf geholt, nicht auf Vorrat gehalten.
2. **Keine fremden Zugangsdaten.** Siehe unten – das ist die härteste Regel.
3. **Inhalte nur befristet.** Nachrichteninhalte laufen per TTL ab und werden gelöscht, sobald sie
   ihren Zweck erfüllt haben.
4. **Kein Feature schreibt an einer Stelle, die nicht hier steht.** Neue Redis-Keys gehören in diese
   Tabelle – sonst weiß in drei Monaten niemand mehr, was da liegt.

## Was gespeichert wird

| Key | Inhalt | Lebensdauer | Wofür |
|---|---|---|---|
| `<discord-user-id>` (roh, ohne Prefix – Legacy-Format) | `StoredUser`: ID, Username, Tag, Displayname, Rollen-IDs, Beitrittsdatum | bis zum Überschreiben | Mitglieder-Tracking (`member.handler.ts`) |
| `LOGGING:CHANNEL` | Channel-ID des Audit-Logs | bis zum Überschreiben | Audit-Log (Kanal via `/config` gesetzt) |
| `FEHLER:CHANNEL` | Channel-ID für gesammelte Bot-Fehler | bis zum Überschreiben | Fehlermeldung (optional, via `/config` gesetzt) |
| `LOGGING:MESSAGE:<messageId>` | **Nachrichtentext + Autor-Tag + Dateinamen der Anhänge** | **7 Tage** (TTL), beim Löschen der Nachricht sofort weg | alter Inhalt im Lösch-/Bearbeitungs-Log (s.u.) |
| `CHARACTER:LINK:<userId>`, `CHARACTER:ALL_LINKS` | öffentlicher LotGD-Charaktername | bis `/charakter entfernen` | `/charakter`, Hervorhebung in `/online`/`/ereignisse` |
| `TWITCH:USER:*`, `TWITCH:MAPPING:*`, `TWITCH:SUBSCRIPTION:*`, `TWITCH:ALL_LINKS` | Twitch-Login ↔ Discord-User, EventSub-Subscription-IDs | bis `/twitch entfernen` (oder Revocation) | Live-Benachrichtigungen |
| `TWITCH:NOTIFICATION_CHANNEL`, `TWITCH:NOTIFICATION_ROLE` | Admin-Konfiguration | bis zum Überschreiben | Live-Benachrichtigungen |
| `SPORT:ENTRY:<id>`, `SPORT:USER:<userId>` | Sport-Einträge: Distanz, optionale Aktivitätsminuten, Aktivität, Datum, optionale Notiz | dauerhaft (bis `/sport loeschen`) | `/sport statistik`, Gassirunden auf der Karte von `/tierchen` |
| `SPORT:ENTRIES` | Globaler Index der Sporteintrags-IDs als Sorted Set; Erfassungszeitpunkt (`createdAt`) als Score | dauerhaft | Zeitlich begrenzte Auswertungen, insbesondere Ressourcenberechnung ab Staffel 2; Prüfung, ob der Mitternachts-Post fällig ist (nur nach Tagen mit Eingabe) |
| `SPORT:HIGHSCORE`, `SPORT:MILESTONES`, `SPORT:ANNOUNCEMENT_CHANNEL` | Kilometer je User, Meilensteine, Ankündigungskanal | dauerhaft | `/sport gesamt`, Meilenstein-Ankündigungen |
| `SPORT:MINUTEN` | Aktivitätsminuten je User | dauerhaft | `/sport gesamt` (ab Schritt 2) |
| `SPORT:LAST_DAILY_POST` | Tag (YYYY-MM-DD), an dem der tägliche Kilometerstand zuletzt erledigt wurde – gepostet **oder** mangels Eingabe ausgelassen | bis zum Überschreiben | Doppelpost-Schutz der Mitternachts-Meldung |
| `CAMP:START_DATE` | Zeitpunkt, ab dem Sporteinträge für Camp-Ressourcen zählen | dauerhaft nach `/camp starten` | Startpunkt der Camp-/Staffel-Auswertung |
| `CAMP:CURRENT_LEVEL` | Anzahl der insgesamt abgeschlossenen Einträge aus `CAMP_STUFEN`; nicht die phaseninterne Stufennummer | bis zum nächsten Camp-Aufstieg | Aktueller Camp-Fortschritt und Berechnung bereits verbrauchter Ressourcen |
| `<userId>PING_PONG`, `PING_PONG` (Sorted Set) | Ping-Pong-Punktestand der laufenden Season | bis zum Monatsende (Season-Reset) | `/pingpong bestenliste` |
| `PING_PONG:LAST_SEASON` | Monat (YYYY-MM) der zuletzt abgerechneten Season | bis zum Überschreiben | Doppelabrechnungs-Schutz am Monatswechsel |
| `PING_PONG:RUHMESHALLE` (Hash) | je Monat: User-ID des Champions + sein Punktestand | dauerhaft | `/pingpong ruhmeshalle` |
| `PING_PONG:CHAMPION_ROLE` | Admin-Konfiguration: Rolle des amtierenden Champions | bis zum Überschreiben | Auszeichnung am Monatswechsel |
| `PING_PONG:COOLDOWN:<userId>` | Marker, dass gerade herausgefordert wurde | 30 Sekunden (TTL) | Anti-Spam |
| `PING_PONG:SERIE:<userId>`, `PING_PONG:REKORD:<userId>` | Laufende Siegesserie (bei Niederlage gelöscht) und längste je erreichte Serie | dauerhaft | Duell-Ergebnis, `/pingpong bestenliste` |
| `PING_PONG:REKORD_HIGHSCORE` (Sorted Set) | Dieselben Serien-Rekorde nochmal ranglistenfähig (Quelle bleibt `PING_PONG:REKORD:<userId>`) | dauerhaft, **nicht** vom Season-Reset betroffen | `/pingpong serienrekorde` |
| `PING_PONG:PECHSTRAEHNE:<userId>`, `PING_PONG:PECHREKORD:<userId>` | Laufende Niederlagenserie (bei einem Sieg gelöscht) und längste je erlittene | dauerhaft | Duell-Ergebnis |
| `PING_PONG:PECHREKORD_HIGHSCORE` (Sorted Set) | Dieselben Pech-Rekorde ranglistenfähig (Quelle bleibt `PING_PONG:PECHREKORD:<userId>`) | dauerhaft, **nicht** vom Season-Reset betroffen | `/pingpong pechstraehnen` |
| `PING_PONG:ERFOLGE:<userId>` (Set) | IDs der freigeschalteten Ping-Pong-Erfolge | dauerhaft, **nicht** vom Season-Reset betroffen | Ergebnis-Zeile, `/pingpong erfolge` |
| `PING_PONG:TAKTIKSIEGE:<userId>` (Set) | Mit welchen Aktionen die Person je ein Taktikduell gewonnen hat | dauerhaft | Erfolg „Taktikfuchs“ |
| `PING_PONG:SEASONS_100:<userId>` (Set) | Monatsschlüssel der Seasons, in denen die Person 100 Punkte erreicht hat (seit 1.122.0) | dauerhaft, **nicht** vom Season-Reset betroffen | Erfolg „Wiederholungstäter“ |
| `PING_PONG:RUNDLAUF_OFFEN` (Sorted Set) | Wo offene Rundlauf-Lobbys liegen (`guildId:channelId:messageId`, Score = Eröffnungszeit) – nur IDs, Teilnehmer stehen in der Nachricht | bis Start/Absage der Runde, sonst bis zur nächsten Abfrage nach 7 Tagen oder nachdem die Nachricht gelöscht wurde | `/pingpong rundlaeufe` |
| `PING_PONG:SPIELE:<jahr>` (Hash) | je Spiel (Feld = Nachrichten-ID): Zeitpunkt, Spielart, User-IDs der Sieger und Verlierer, Satz, bei Ansage wer angesagt hat, bei Taktik die Aktionen – keine Namen, keine Texte | dauerhaft (je Jahr eigener Key), **nicht** vom Season-Reset betroffen | `/pingpong rueckblick`, Verlaufs-Erfolge (seit 1.122.0, bei jedem Spiel gelesen) |
| `PING_PONG:RUECKBLICK_ANGEKUENDIGT` | Jahr des zuletzt angekündigten Jahresrückblicks | bis zum Überschreiben | Doppelpost-Schutz, Nachholen |
| `PING_PONG:KANAL` | Admin-Konfiguration: Ping-Pong-Kanal (dort posten der Adventskalender und die Ankündigung des Jahresrückblicks) | bis zum Überschreiben/Entfernen | `/config` |
| `TEAM:ROLLE:<team>` | Admin-Konfiguration: Rolle eines der vier Teams (`feuer`, `wasser`, `luft`, `erde`) | bis zum Überschreiben/Entfernen | `/config`, Teamwahl, Wertung |
| `TEAM:EMOJI:<team>` | Admin-Konfiguration: Emoji eines Teams (Unicode oder Server-Emoji-ID), fehlt = Vorgabe | bis zum Überschreiben/Entfernen | Buttons, Bestenliste, Ruhmeshalle |
| `TEAM:PUNKTE` (Sorted Set) | Punkte je Team im laufenden Monat, nur Team-IDs | bis zum Season-Reset am Monatsende | Team-Zeile in `/pingpong bestenliste`, Abrechnung |
| `TEAM:RUHMESHALLE` (Hash) | je Monat: Siegerteam + Punkte | dauerhaft | `/pingpong ruhmeshalle` |
| `TEAM:BEIGETRETEN` (Set) | User-IDs, die schon einmal über `/teamwahl` einem Team beigetreten sind (welchem steht in der Rolle, nicht hier) | dauerhaft | erster Beitritt frei, Wiedereintritt zählt als Wechsel |
| `TEAM:WECHSEL` (Hash) | je User-ID der Monat des letzten Wechsels | dauerhaft (wird beim nächsten Wechsel überschrieben) | ein Wechsel pro Monat |
| `ADVENTSKALENDER:<jahr>:GEPOSTET` (Hash) | je Türchennummer der Zeitpunkt des Posts | dauerhaft (je Jahr eigener Key) | Doppelpost-Schutz, Nachholen/Verlängern |
| `ADVENTSKALENDER:<jahr>:GESCHAFFT` (Set) | `<Türchen>:<userId>`: wer welches Türchen geschafft hat | dauerhaft (je Jahr eigener Key) | ein Stern je Türchen, „geschafft haben bisher“ im Post |
| `ADVENTSKALENDER:<jahr>:STERNE` (Sorted Set) | Sterne je User-ID | dauerhaft (je Jahr eigener Key), **nicht** vom Season-Reset betroffen | Zwischenstand und Endstand im Post |
| `ADVENTSKALENDER:<jahr>:EINGELOEST` (Set) | User-IDs, deren Sterne an Heiligabend schon zu Season-Punkten wurden | dauerhaft (je Jahr eigener Key) | Schutz gegen doppeltes Einlösen |
| `PING_PONG:SPIEL_START:{messageId}` | Lock, dass das Spiel dieser Nachricht schon läuft (alle Spielarten, gegen Doppelklicks und gleichzeitige Klicks) | 60 Sekunden (TTL) | `spieleEinmal` |
| `TIPP:COOLDOWN:<userId>` | Marker, dass die Person heute schon einen Tipp gesehen hat | 24 Stunden (TTL) | gelegentliche Tipps/Nettigkeiten |
| `TIPP:USED_COMMANDS:<userId>` | Set der Slash-Command-**Namen**, die die Person je benutzt hat (keine Argumente, keine Inhalte, keine Zeitpunkte) | dauerhaft | Tipps nur zu noch nie benutzten Befehlen |
| `DRACHE:LEVELS` (Hash Kern-Name→Stufe) | zuletzt gesehene Spielstufe je **verknüpftem** Charakter (nur die Zahl, keine Historie) | bis zum Entfernen der Verknüpfung (`/charakter entfernen`) | Drachentötungs-Gratulation (Stufen-Rücksturz erkennen) |
| `DRACHE:GEMELDET:<name>` | Marker, dass für diesen Charakter gerade gratuliert wurde | 24 Stunden (TTL) | Schutz gegen Doppel-Gratulation aus dem gecachten Roster |
| `SPIELWELT:ANNOUNCEMENT_CHANNEL` | Channel-ID des Spielwelt-Ankündigungskanals | bis zum Überschreiben | Drachentötungs-Gratulation (gesetzt über `/config`) |
| `MEMBER:JOIN_COUNT:<userId>` | Zahl: wie oft die Person dem Server schon beigetreten ist | dauerhaft | Beitritts-Meldung im Audit-Log |
| `BLAHAJ:TOTAL_EUR` | eine einzige Zahl (Summe aller je erwähnten Euro-Beträge) | dauerhaft | `/blahaj` |
| `BLAHAJ:STILLE_KANAELE` | Set von Kanal-IDs, in denen der Blåhaj nur still mitrechnet | dauerhaft (bis auf `/config` entfernt) | Blåhaj-Listener, `/config` |
| `EVENT:ALLE` (Hash, Feld = Event-ID) | Timestamp + optionaler Titel je geplantem Community-Event | bis zum Entfernen über `/config`, spätestens am Tag nach dem Termin (beim Lesen gelöscht) | `/event countdown`, `/config`, `/diagnose` |
| `EVENT:NEXT` | **Alt (bis 1.120.0):** das eine Event von früher, wird beim ersten Lesen nach `EVENT:ALLE` übernommen und gelöscht | – | – |
| `GREETING:CHANNEL` | Channel-ID des Morgengruß-Kanals | bis zum Überschreiben | Morgengruß-Tradition (gesetzt über `/config`) |
| `GREETING:LAST_DAY_BY_USER` (Hash userId→Tag) | Tag (YYYY-MM-DD) der zuletzt begrüßten ersten Nachricht **je Person** | bis zum Überschreiben | Doppelgruß-Schutz (jede Person einmal pro Tag). *(Vorgänger `GREETING:LAST_DAY` war ein String-Marker; umbenannt, um die WRONGTYPE-Kollision beim Wechsel auf einen Hash zu vermeiden.)* |
| `GREETING:EMOJI` (Hash userId→Emoji) | persönliches Morgengruß-Emoji, aus der Chat-Historie gelernt (nur die Emoji-Kennung, keine Nachrichten) | bis zum Überschreiben (Lern-Button auf `/config`) | persönlicher Morgengruß (Zuordnung dort auch einsehbar) |
| `GREETING:EMOJI_MANUELL` (Hash userId→Emoji) | persönliches Morgengruß-Emoji, auf `/config` **von Hand** gesetzt (nur die Emoji-Kennung) | bis zum Überschreiben (nur über das Formular auf `/config`) | persönlicher Morgengruß – schlägt das Gelernte, damit der Lern-Button eine Handeingabe nicht überschreibt |
| `ROLLENHINWEIS:CHANNEL` | Channel-ID des Rollenhinweis-Kanals | bis zum Überschreiben | Rollenhinweis (gesetzt über `/config`) |
| `ROLLENHINWEIS:ROLLENKANAL` | Channel-ID des Kanals mit dem Rollen-Button, auf den der Hinweis verlinkt | bis zum Überschreiben | Rollenhinweis (optional, gesetzt über `/config`) |
| `ROLLENHINWEIS:WILLKOMMENSKANAL` | Channel-ID des Kanals für den Willkommensgruß | bis zum Überschreiben | Rollenhinweis (optional, gesetzt über `/config`) |
| `ROLLENHINWEIS:HAUPTROLLE` | Rollen-ID der Rolle, die den Server öffnet | bis zum Entfernen | Zählung in `/diagnose` (optional, gesetzt über `/config`) |
| `ROLLENHINWEIS:DM_WARTESCHLANGE` (Set) | User-IDs, die in der laufenden Rollen-Erinnerung noch dran sind | bis zum Versand oder Abbruch | Einmalige DM-Runde |
| `ROLLENHINWEIS:DM_ANGESCHRIEBEN` (Set) | User-IDs, die die Rollen-Erinnerung schon bekommen haben | dauerhaft | „höchstens einmal pro Person" |
| `ROLLENHINWEIS:DM_NICHT_ZUGESTELLT` (Set) | User-IDs, bei denen die DM nicht ankam | dauerhaft | Anzeige auf `/config` |
| `ROLLENHINWEIS:HINGEWIESEN` (Set) | User-IDs, die den Rollenhinweis schon bekommen haben | dauerhaft | „nur einmal pro Person" |
| `GEBURTSTAG:DATEN` (Hash userId→Datum) | **Geburtstag**, ausschließlich selbst eingetragen (`/geburtstag setzen`): Tag + Monat, **Jahr nur, wenn die Person es freiwillig angibt** (`TT.MM` bzw. `TT.MM.JJJJ`) | bis `/geburtstag entfernen` | Glückwunsch am Tag, `/geburtstag liste` |
| `GEBURTSTAG:CHANNEL` | Channel-ID des Geburtstagskanals | bis zum Überschreiben | Glückwunsch-Post (gesetzt über `/config`) |
| `GEBURTSTAG:LAST_DAY` | Tag (YYYY-MM-DD) der zuletzt geposteten Glückwunsch-Runde | bis zum Überschreiben | Doppelpost-Schutz |
| `NEUIGKEITEN:CHANNEL` | Channel-ID des Neuigkeiten-Kanals | bis zum Überschreiben oder Entfernen | Ankündigung von Bot-Updates (optional, gesetzt über `/config`) |
| `NEUIGKEITEN:LETZTE_VERSION` | Bot-Version, bis zu der alles erzählt ist | bis zum Überschreiben | jede Neuigkeit nur einmal |
| `BASH:ZITATE` (Hash Nummer→JSON) | **Zitat im Wortlaut** samt Discord-ID der zitierten Person, Ersteller-ID, optionalem Kontext/Datum und der Herkunftsnachricht (Kanal- + Nachrichten-ID) | dauerhaft (bis es entfernt wird) | `/bash zitat`, Übersicht auf `/config/bash` |
| `BASH:NAECHSTE_NUMMER` | Zähler der zuletzt vergebenen Zitat-Nummer | dauerhaft | Nummernvergabe (gelöschte Nummern werden nie neu vergeben) |
| `RP:SUCHENDE` (Hash userId→Art) | wer aktuell Roleplay sucht und welche Art (`pbp`/`live`/`beides`) – nur User-ID + Art, kein Zeitstempel, kein Inhalt | bis `/rollenspiel beenden` (kein automatisches Ablaufen) | `/rollenspiel suchende` |
| `TIERCHEN:VERGEBEN` (Hash Art-ID→User-ID) | wem welches Tierchen gehört | dauerhaft | `/tierchen`, jede Art nur einmal |
| `TIERCHEN:SPITZNAME` (Hash userId→Text) | selbst gewählter Spitzname des Tierchens | bis zum Überschreiben | `/tierchen` |
| `TIERCHEN:GEFUETTERT` (Hash userId→Zeitpunkt) | letztes Füttern, keine Historie | bis zum Überschreiben | Hunger berechnen |
| `TIERCHEN:GESTREICHELT` (Hash userId→Zahl) | wie oft das Tierchen gestreichelt wurde | dauerhaft | `/tierchen anzeigen`, Kennenlernen der Persönlichkeit |
| `TIERCHEN:FUETTER_ZAHL` (Hash userId→Zahl) | wie oft jemand das eigene Tierchen gefüttert hat (die Vergabe zählt nicht) | dauerhaft, ab 1.124.0 | Kennenlernen der Persönlichkeit, spätere Erfolge |
| `TIERCHEN:STREICHEL_ZAHL` (Hash userId→Zahl) | wie oft jemand gestreichelt hat (gezählte, also höchstens einmal pro Stunde und Tier) | dauerhaft, ab 1.124.0 | spätere Erfolge |
| `TIERCHEN:GESTREICHELTE:<userId>` (Set) | wessen Tierchen die Person schon gestreichelt hat (User-IDs, das eigene inklusive) | dauerhaft, ab 1.124.0 | spätere Erfolge („50 fremde Tiere“) |
| `TIERCHEN:SPIEL_ZAHL` (Hash userId→Zahl) | wie oft das Tierchen mit anderen gespielt hat | dauerhaft, ab 1.129.0 | `/tierchen anzeigen`, Kennenlernen der Persönlichkeit |
| `TIERCHEN:SPIELGEFAEHRTEN:<userId>` (Hash userId→Zahl) | mit wessen Tierchen das eigene wie oft gespielt hat | dauerhaft, ab 1.129.0 | Lieblingsspielgefährte auf der Karte, spätere Freundschaften und Erfolge |
| `TIERCHEN:PINGPONG_SIEGE` (Hash userId→Zahl) | wie oft das Tierchen im Tierchen-Ping-Pong gewonnen hat (Duell und Rundlauf) | dauerhaft, ab 1.132.0 | `/tierchen anzeigen` |
| `TIERCHEN:FUNDSTUECK` (Hash userId→Fundstück-ID) | was das Tierchen gerade hütet, nur das neueste | bis zum nächsten Fundstück, ab 1.131.0 | `/tierchen anzeigen` |
| `TIERCHEN:FUNDSTUECK_ZAHL` (Hash userId→Zahl) | wie viele Fundstücke es insgesamt mitgebracht hat | dauerhaft, ab 1.131.0 | spätere Erfolge |
| `TIERCHEN:PROTOKOLL:<jahr>` (Liste) | je Ereignis Zeitpunkt, Aktion (gefunden, gefüttert, zurückgelockt, satt, gestreichelt, gespielt, getauft, mitgebracht, Ping-Pong mit Sieger und Verlierer, Rundlauf mit allen Beteiligten), wer geklickt hat, wessen Tier, beim Finden die Art, beim Mitbringen das Fundstück – **keine** Namen, **keine** Spitznamen | dauerhaft (je Jahr eigener Key), ab 1.124.0 | späterer Jahresrückblick |
| `TIERCHEN:ADOPTIERT` (Hash userId→Zeitpunkt) | wann das Tierchen zugelaufen ist | dauerhaft, wird nie überschrieben | Alter und Adoptionstag auf der Karte |
| `TIERCHEN:SUCHE:<userId>` | Marker, dass die Person gerade ein Tierchen sucht | 10 Sekunden (TTL) | Schutz gegen doppelte Vergabe |
| `TIERCHEN:SATT_GEMERKT:<userId>` | Marker, dass ein satter Fütterversuch schon im Protokoll steht | 1 Stunde (TTL) | Protokoll nicht per Dauerklick aufblähen |
| `TIERCHEN:GESTREICHELT_VON:<besitzerId>:<userId>` | Marker, dass diese Person dieses Tierchen gerade gestreichelt hat | 1 Stunde (TTL) | Streichelzahl nicht per Dauerklick hochtreiben |
| `TIERCHEN:HERAUSGEFORDERT:<vonId>:<anId>` | Marker, dass diese Person jene gerade zum Tierchen-Ping-Pong herausgefordert hat | 10 Minuten (TTL), nach einem Match für beide Richtungen sofort weg | Ping-Bremse |
| `TIERCHEN:PINGPONG_PAUSE:<userId>` | Marker, dass diese Person gerade irgendwen zum Tierchen-Ping-Pong herausgefordert oder einen Tierchen-Rundlauf eröffnet hat | 30 Sekunden (TTL) | Ping-Bremse, damit niemand den halben Server der Reihe nach anpingt |
| `TIERCHEN:RUNDLAUF:<id>` | offene Runde: wer sie eröffnet hat und wer mitspielt (User-IDs) | bis zum Spielen oder Absagen, sonst bis 7 Tage nach der letzten Änderung (TTL) | Tierchen-Rundlauf |
| `TIERCHEN:PINGPONG_LOCK:<messageId>` | Marker, dass diese Herausforderung schon beantwortet ist | 60 Sekunden (TTL) | Schutz gegen doppelt gespielte Matches |
| `TIERCHEN:GESPIELT_MIT:<userId>:<userId>` | Marker, dass diese beiden Tierchen gerade miteinander gespielt haben (IDs sortiert) | 1 Stunde (TTL) | Spielzahl nicht per Dauerklick hochtreiben |

## Geburtstage (seit 2026-07-29)

Ein Geburtsdatum ist die persönlichste Angabe im ganzen Bot – deshalb drei bewusste Grenzen:

- **Nur selbst eingetragen.** Es gibt keinen Admin-Weg, fremde Geburtstage zu hinterlegen; auf
  `/config` lässt sich ausschließlich der **Kanal** setzen. Wer nichts einträgt, ist nirgends erfasst.
- **Das Jahr ist freiwillig.** Ohne Jahr weiß der Bot nur „Tag und Monat" und nennt beim Gratulieren
  auch kein Alter. Das Jahr anzugeben heißt zugleich, dass das Alter im Kanal genannt werden darf –
  der Befehl sagt das beim Eintragen ausdrücklich.
- **Jederzeit widerrufbar**: `/geburtstag entfernen` löscht den Eintrag sofort und vollständig.

## Nachrichteninhalte (seit 2026-07-11)

Bis dahin speicherte der Bot **keinen** Nachrichteninhalt: das Lösch-/Bearbeitungs-Log zeigte den
alten Text nur, wenn discord.js ihn zufällig noch im RAM-Cache hatte – nach jedem Neustart war der
leer, und ältere Nachrichten waren grundsätzlich „nicht verfügbar".

Damit das Log seinen Zweck erfüllt, schreibt der Bot Nachrichten jetzt in einen eigenen Cache. Die
bewussten Grenzen:

- **Nur wenn ein Log-Channel konfiguriert ist** (gesetzt über `/config`). Ohne Logging speichert der Bot
  weiterhin gar nichts – das Feature abschalten heißt, dass nichts mehr anfällt.
- **7 Tage TTL.** Reicht, um nachzuvollziehen, was gerade gelöscht/geändert wurde. Kein Archiv.
- **Beim Löschen sofort weg**: Ist die Nachricht geloggt, wird der Cache-Eintrag entfernt.
- **Keine Bot-Nachrichten, keine DMs.**
- **Anhänge nur als Dateiname** („Anhang: bild.png"). Die Dateien werden nicht gespiegelt, die
  CDN-Links nicht gespeichert (die sterben ohnehin mit der Nachricht).

Das ist trotzdem eine qualitative Änderung: für 7 Tage liegt der Klartext der Server-Nachrichten in
Redis. Auf einem privaten Server mit einem Audit-Log, von dem alle wissen, ist das vertretbar – aber
es ist eine Entscheidung, keine Nebensache. Wer sie zurücknehmen will: `MESSAGE_CACHE_SECONDS` in
`logging.service.ts` senken oder die `MessageCreate`-Registrierung in `index.ts` entfernen.

## Zitatsammlung (seit 2026-08-25)

Die einzige Stelle, an der Nachrichteninhalt **dauerhaft** gespeichert wird – die Leitplanke
„Inhalte nur befristet" gilt hier bewusst nicht. Warum das vertretbar ist:

- **Ein Mensch löst es aus.** Nichts wird automatisch mitgeschrieben; jemand muss eine Nachricht
  auswählen und ein Formular abschicken. Der Bot beobachtet dafür keinen Kanal.
- **Es ist sichtbar.** Das Speichern erzeugt eine öffentliche Antwort im Kanal – wer zitiert wurde,
  bekommt es mit, statt es irgendwann zufällig zu entdecken.
- **Die zitierte Person darf löschen.** `/bash entfernen` steht ihr genauso offen wie dem Ersteller
  und den Admins (Details: `docs/features/bash.md`). Ändern darf sie es nicht – das wäre
  Worte-in-den-Mund-legen; wer mit dem Wortlaut nicht einverstanden ist, löscht.
- Gespeichert wird nur der ausgewählte Text, nicht die Umgebung: keine vorherigen/folgenden
  Nachrichten, keine Anhänge, keine Bearbeitungshistorie.

## Web-Konfigurationsseite / Discord-Login (seit 2026-07-23)

Die Verwaltungsseite `/config` schützt sich per **Discord OAuth2** (Scope nur `identify` –
Benutzername/ID, sonst nichts; keine DMs, keine anderen Server, keine E-Mail). Bewusst
datensparsam und **komplett ohne serverseitigen Zustand**:

- **Kein Redis, keine Datenbank.** Die Session ist ein **signiertes Cookie im Browser des Admins**
  (`config_session` = `<discord-user-id>.<ablauf>.<HMAC>`, 7 Tage gültig, `HttpOnly`/`SameSite=Lax`,
  `Secure` bei https). Der Server speichert davon nichts – er verifiziert das Cookie bei jedem
  Aufruf per HMAC (`CONFIG_SESSION_SECRET`). Gleiche zustandslose Philosophie wie die Button-`customId`s.
- **Das Discord-Access-Token wird nicht gespeichert.** Es wird im Callback **einmal transient**
  benutzt, um die User-ID abzufragen (`GET /users/@me`), und danach verworfen. Kein Refresh-Token,
  keine Persistenz.
- **Die Admin-Prüfung macht der eigene Bot**, nicht Discord: `guild.members.fetch(id)` →
  `permissions.has(Administrator)` auf der ohnehin gecachten Guild. Es wird nichts Zusätzliches
  über die Person geholt oder abgelegt.
- **Secrets** (`DISCORD_CLIENT_SECRET`, `CONFIG_SESSION_SECRET`) liegen wie alle anderen in der
  `config.json`, **nicht in Redis**. Fehlen sie, bleibt die Seite gesperrt (fail-closed).

## Was bewusst NICHT gespeichert wird

- **Keine LotGD-Zugangsdaten.** lotgd.de hasht das Passwort client-seitig per md5 und akzeptiert
  diesen Hash am `login.php` → der **Hash ist login-äquivalent**. „Wir speichern ja nur den Hash"
  bringt also keinen Sicherheitsgewinn. Gehortete Login-Geheimnisse Dritter sind für einen Hobby-Bot
  unverhältnismäßige Haftung. `/charakter` speichert deshalb nur den **öffentlichen Charakternamen**.
- **Auch keine Session-Tokens.** Der naheliegende Ausweg („dann hinterlegt der User halt ein Token
  statt des Passworts") wurde am 2026-07-11 geprüft und **verworfen**: `lgi` ist nur eine
  Browser-Kennung (keine Session), und `PHPSESSID` verfällt nach 15 Minuten Leerlauf. Es gibt bei
  lotgd.de nichts, das hinterlegbar, langlebig *und* harmlos wäre. Herleitung:
  `spiel-interaktion-idee.md`.
- **Keine Twitch-Tokens von Usern.** Der Bot nutzt nur seine eigenen App-Credentials (aus der
  `config.json`, nicht in Redis).
- **Keine Discord-OAuth-Tokens serverseitig.** Der `/config`-Login hält keinen Access-/Refresh-Token
  vor und keine Session in Redis – nur ein signiertes Cookie beim Admin selbst (siehe Abschnitt oben).
- **Keine Spieldaten auf Vorrat.** Roster, News, Online-Liste werden live gescrapt; das Roster liegt
  maximal 10 Minuten im RAM (nicht in Redis), damit `/charakter` nicht 7 Seiten pro Aufruf lädt.
- **Kein Verlauf beim Blåhaj-Zähler.** Nur die Gesamtsumme, nicht wer wann wie viel erwähnt hat.
- **Keine Nachrichteninhalte in den Prozess-Logs.** Die `console.log`-Ausgaben des Bots werden vom
  Hoster (Uberspace/Supervisor) persistiert – dorthin gehören deshalb keine Chat-Inhalte. Ein alter
  Debug-Handler, der jede Nachricht samt Inhalt und Autor loggte, wurde am 2026-07-19 genau deshalb
  ersatzlos entfernt; neue Message-Listener dürfen kein pauschales Content-Logging einführen.
- **Log-Ansicht auf `/config` (seit 2026-07-26).** Zusätzlich zur persistierten Hoster-Datei spiegelt
  der Bot die letzten ~500 `console.log/warn/error`-Zeilen in einen **In-Memory-Ringpuffer**
  (`logBuffer.service.ts`), damit ein Admin sie im Browser (`/config/logs`) einsehen kann.
  **Nicht in Redis, nicht auf Platte** – nach jedem Neustart leer. Es gelten dieselben Grenzen wie für
  die Prozess-Logs (keine Nachrichteninhalte); zusätzlich werden bekannte Secrets aus der `config.json`
  (Tokens/Secrets ≥ 8 Zeichen) beim Puffern durch `***` ersetzt, falls sie doch mal in eine
  Fehlermeldung geraten. Nur für eingeloggte Admins sichtbar (`requireConfigAuth`).
