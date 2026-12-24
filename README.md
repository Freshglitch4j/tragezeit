# Tragezeit

Eine kleine PWA, um die Tragezeit von Zahnschienen (Alignern) zu tracken:
ein Tipp auf „Schiene raus“, ein Tipp auf „Schiene rein“. Die App zeigt,
wie viel Puffer bis zum Tagesziel noch bleibt, wie lange die aktuelle
Schiene schon drin ist und wann der nächste Wechsel ansteht.

**Alle Daten bleiben auf dem Gerät.** Es gibt kein Backend und keine
Anmeldung. Gespeichert wird im `localStorage` des Browsers. Wer die App
deinstalliert oder die Website-Daten löscht, verliert die Daten – vorher
also eine Sicherung speichern.

Läuft über GitHub Pages aus `main`: https://freshglitch4j.github.io/tragezeit/

## Funktionen

- **Heute** – großer Knopf zum Umschalten, Timer der laufenden Pause bzw.
  Stunden am Stück mit Schiene, Ring mit dem verbleibenden Puffer bis zum
  Tagesziel, Tagesleiste 0–24 Uhr, Liste der Pausen (antippen zum
  Bearbeiten), Pausen nachtragen, Rückgängig nach jedem Umschalten
- **Schiene** – aktuelle Schiene „x von n“, Tag im Wechselintervall,
  geplanter Wechsel, „Schiene gewechselt“ (auch neue Serie, z. B.
  Feinschliff), Countdown zum nächsten Termin
- **Verlauf** – Ø 7 und 30 Tage, Tage mit erreichtem Ziel, Balken je Tag
  (antippen für Details und Korrekturen), Ø Tragezeit je Schiene
- **Einstellungen** – Tagesziel, Schienen je Serie, Wechselintervall,
  nächster Termin, Hell/Dunkel, Export für Excel (CSV mit Semikolon und
  Dezimalkomma), Sicherung speichern und laden
- **Schnellzugriff** – App-Symbol lange drücken: „Schiene raus“ und
  „Schiene rein“ direkt vom Startbildschirm
- **Offline** – läuft komplett ohne Internet

Pausen, die über Mitternacht gehen, werden auf beide Tage aufgeteilt.
Überlappende Pausen werden nur einmal gezählt. Eine Pause unter
10 Sekunden gilt als Fehltipp und wird verworfen.

## Einrichtung

Beim ersten Start fragt die App nach der aktuellen Schiene, der Anzahl der
Schienen, dem Wechselintervall, dem Tagesziel und optional dem nächsten
Termin sowie danach, seit wann die Schiene ohne Pause drin ist. Ein Link der Form `…/tragezeit/#setup=<base64url-JSON>` füllt
diese Felder vor. Persönliche Daten stehen nie im Code.

## Neue Version veröffentlichen

1. Änderungen machen, in `app.js` `APP_VERSION` und in `sw.js` `CACHE`
   hochzählen.
2. Nach `main` pushen. GitHub Pages ist nach etwa einer Minute aktuell.
3. Die App lädt die neue Version beim nächsten Öffnen automatisch.

## Dateien

`index.html`, `app.css`, `app.js`, `boot.js` (Hell/Dunkel vor dem ersten
Rendern), `sw.js` (Offline-Cache), `manifest.webmanifest`, Icons,
`inter.woff2` (Schrift Inter, SIL Open Font License).
