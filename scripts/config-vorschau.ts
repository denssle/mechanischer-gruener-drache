import {writeFileSync} from 'fs';
import path from 'path';
// Import aus dem gebauten dist/ (declaration: true -> voll typisiert). Dev-Werkzeug: rendert die
// /config-Seite mit Beispieldaten in eine HTML-Datei, damit man am Layout iterieren kann, ohne den
// Bot zu deployen. Nutzt die ECHTEN Render-Funktionen + das echte CSS -> keine Drift zur Live-Seite.
import {renderBashSeite, renderConfigSeite, renderMorgengrussEmojiSeite, renderPage} from '../dist/server/config.router.js';

// Absichtlich alle drei Feld-Zustände dabei (ok / leer / warnung), damit die Vorschau zeigt, wie ein
// nicht gesetztes bzw. ein auf einen gelöschten Kanal zeigendes Feld aussieht.
const html = renderConfigSeite({
    kanalFelder: [
        {schluessel: 'protokoll', label: 'Protokoll-Kanal', aktuelleId: '1336646220168433674', status: 'warnung'},
        {schluessel: 'twitch-kanal', label: 'Twitch-Benachrichtigungskanal', aktuelleId: 'c1', status: 'ok'},
        {schluessel: 'sport-kanal', label: 'Sport-Ankündigungskanal', aktuelleId: null, status: 'leer'},
        {schluessel: 'morgengruss-kanal', label: 'Morgengruß-Kanal', aktuelleId: 'c3', status: 'ok'},
        {schluessel: 'geburtstag-kanal', label: 'Geburtstagskanal', aktuelleId: null, status: 'leer'},
        {schluessel: 'spielwelt-kanal', label: 'Spielwelt-Ankündigungskanal', aktuelleId: 'c2', status: 'ok'},
        {schluessel: 'neuigkeiten-kanal', label: 'Neuigkeiten-Kanal', aktuelleId: null, status: 'leer', abschaltbar: true},
    ],
    kanaele: [
        {id: 'c1', name: 'stream-alerts'},
        {id: 'c2', name: 'allgemein'},
        {id: 'c3', name: 'guten-morgen'},
        {id: 'c4', name: 'plausch'},
    ],
    rollen: [
        {id: 'r1', name: 'Abonnenten'},
        {id: 'r2', name: 'Streamer'},
        {id: 'r3', name: 'Zuschauer'},
    ],
    rollenFelder: [
        {schluessel: 'twitch-rolle', label: 'Twitch-Benachrichtigungsrolle', aktuelleId: 'r2', status: 'ok'},
        {schluessel: 'pingpong-champion', label: 'Champion-Rolle', aktuelleId: null, status: 'leer'},
        {schluessel: 'team-feuer', label: 'Team Feuer', aktuelleId: 'r1', status: 'ok'},
        {schluessel: 'team-wasser', label: 'Team Wasser', aktuelleId: 'r3', status: 'ok'},
        {schluessel: 'team-luft', label: 'Team Luft', aktuelleId: null, status: 'leer'},
        {schluessel: 'team-erde', label: 'Team Erde', aktuelleId: 'r9', status: 'warnung'},
    ],
    events: [
        {id: 'vorschau-1', datum: '24.12.2026', uhrzeit: '18:00', titel: 'Weihnachtstreffen'},
        {id: 'vorschau-2', datum: '05.01.2027', uhrzeit: '', titel: 'Neujahrs-Grillen'},
    ],
    mitglieder: [
        {id: 'm1', name: 'Tirsis', kilometer: 128.5},
        {id: 'm2', name: 'Zerix', kilometer: 0},
        {id: 'm3', name: 'Acaine', kilometer: 42},
    ],
    legacyKilometer: 1250,
    meilensteine: [
        {kilometers: 1000, text: 'Yay, gemeinsam 1000 km geschafft!', announced: true},
        {kilometers: 2000, text: 'Auf zur nächsten Etappe – 2000 km!', announced: false},
    ],
    anzahlEmojiEintraege: 4,
    anzahlZitate: 3,
    stilleBlahajKanaele: [
        {id: 'c4', name: 'plausch', status: 'ok'},
        {id: 'f1', name: 'sorgen', art: 'Forum', status: 'ok'},
        {id: '1336646220168433675', name: null, status: 'warnung'},
    ],
    stillbareKanaele: [
        {id: 'c1', name: 'stream-alerts'},
        {id: 'c2', name: 'allgemein'},
        {id: 'c3', name: 'guten-morgen'},
        {id: 'c4', name: 'plausch'},
        {id: 'f1', name: 'sorgen', art: 'Forum'},
        {id: 'v1', name: 'quatschen', art: 'Sprachkanal'},
    ],
    teamEmojis: [
        {id: 'feuer', name: 'Feuer', vorgabe: '🔥', eingabeWert: '', status: 'leer'},
        {id: 'wasser', name: 'Wasser', vorgabe: '💧', eingabeWert: '🌊', status: 'ok'},
        {id: 'luft', name: 'Luft', vorgabe: '💨', eingabeWert: ':wirbel:', status: 'ok'},
        {id: 'erde', name: 'Erde', vorgabe: '🌍', eingabeWert: '', status: 'warnung'},
    ],
    csrfToken: 'vorschau-token',
    meldung: {bereich: 'sport', text: 'Kilometerstand gesetzt.', art: 'ok'},
});

const ziel = path.join(process.cwd(), 'config-vorschau.html');
writeFileSync(ziel, html, 'utf-8');
console.log(`Vorschau geschrieben: ${ziel}`);

// Die ausgelagerte Emoji-Seite als zweite Datei - alle vier Fälle der Übersicht, damit die Vorschau
// zeigt, wie Unicode, Custom-Emoji, abgeleiteter Fallback und ein gelöschtes Emoji aussehen.
const emojiSeite = renderPage(renderMorgengrussEmojiSeite(
    [
        {id: 'm1', name: 'Tirsis', herkunft: 'manuell', emoji: {art: 'unicode', zeichen: '🦊'}, eingabeWert: '🦊'},
        {id: 'm2', name: 'Zerix', herkunft: 'gelernt', emoji: {art: 'custom', url: 'https://cdn.discordapp.com/emojis/123.png', name: 'blahaj'}, eingabeWert: ':blahaj:'},
        {id: 'm3', name: 'Acaine', herkunft: 'abgeleitet', emoji: {art: 'unicode', zeichen: '🌿'}, eingabeWert: '🌿'},
        {id: 'm4', name: 'Verwaist', herkunft: 'gelernt', emoji: {art: 'unbekannt', id: '999'}, eingabeWert: ''},
    ],
    ['☀️', '🌿', '🦊', ':blahaj:'],
    'vorschau-token',
    true
));

const emojiZiel = path.join(process.cwd(), 'config-vorschau-emojis.html');
writeFileSync(emojiZiel, emojiSeite, 'utf-8');
console.log(`Vorschau geschrieben: ${emojiZiel}`);

// Die Zitat-Übersicht als dritte Datei - mit und ohne Herkunftslink sowie mit einem mehrzeiligen
// Zitat, weil genau das (Dialoge) das Layout der Textfelder auf die Probe stellt.
const bashSeite = renderPage(renderBashSeite(
    [
        {
            nummer: 1, text: 'Ich hab da mal was vorbereitet.', person: 'Tirsis', ersteller: 'Zerix',
            kontext: '#plauderei', datum: '2026-03-12',
            quelleUrl: 'https://discord.com/channels/1/2/3',
        },
        {
            nummer: 4, text: 'A: Wer hat den Drachen geweckt?\nB: Nicht ich.', person: 'Acaine', ersteller: 'Tirsis',
            kontext: 'Sprachkanal', datum: '', quelleUrl: null,
        },
    ],
    'vorschau-token',
    'Zitat gespeichert.'
));

const bashZiel = path.join(process.cwd(), 'config-vorschau-bash.html');
writeFileSync(bashZiel, bashSeite, 'utf-8');
console.log(`Vorschau geschrieben: ${bashZiel}`);
