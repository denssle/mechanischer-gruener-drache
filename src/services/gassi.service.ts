import sportService from './sport.service.js';
import {formatTag} from './zeit.service.js';
import {SportEntry} from '../types/sport.js';

// Gassi gehen: die Sporteinträge des Besitzers, aus Sicht des Tierchens (Community-Idee vom 2026-12-25).
// Berechnet statt gespeichert, damit Korrekturen und Löschungen sofort stimmen.

export interface Gassi {
    runden: number;
    kilometer: number;
    minuten: number;
}

// Ein Tag mit Sport ist eine Runde, egal ob Kilometer oder Minuten und egal wie viele Einträge: sonst zählte
// "+5 km hin und +5 km zurück" doppelt. Auf 0 korrigierte Einträge sind kein Sport. null = noch nicht draußen.
export function berechneGassi(eintraege: SportEntry[], seit: number): Gassi | null {
    const gemeinsam = eintraege.filter(e => Date.parse(e.createdAt) >= seit && (e.kilometers > 0 || (e.minutes ?? 0) > 0));
    if (gemeinsam.length === 0) return null;
    return {
        runden: new Set(gemeinsam.map(e => formatTag(new Date(e.createdAt)))).size,
        kilometer: gemeinsam.reduce((summe, e) => summe + e.kilometers, 0),
        minuten: gemeinsam.reduce((summe, e) => summe + (e.minutes ?? 0), 0),
    };
}

export async function holeGassi(userId: string, seit: number): Promise<Gassi | null> {
    return berechneGassi(await sportService.getUserEntries(userId), seit);
}
