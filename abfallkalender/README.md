# Abfallkalender

Eine kleine Web-App, die man auf dem Handy installieren kann (PWA). Sie zeigt, wann welche Tonne abgeholt wird, und erinnert rechtzeitig daran. Sie läuft komplett im Browser, auch offline. Alle Daten bleiben auf dem eigenen Gerät, einen Server oder ein Konto braucht sie nicht.

## Funktionen

- **Übersicht:** nächste Abfuhr groß oben („Morgen – heute Abend rausstellen“), darunter die Termine der nächsten vier Monate
- **Monatskalender** mit farbigen Punkten je Tonne
- **Rhythmus anlegen:** einen bekannten Abholtag + „alle 1/2/3/4/6/8 Wochen“ eintragen, die weiteren Termine werden berechnet
- **.ics-Import:** Abfuhrkalender vom Entsorger bzw. der Stadt einlesen; Restmüll, Bio, Papier, Gelber Sack, Sperrmüll usw. werden automatisch erkannt
- **Feiertage/Ausnahmen:** Termin antippen → verschieben, „entfällt“ oder Einzeltermin hinzufügen
- **Erinnerungen** am Vorabend und/oder am Abholtag zur gewünschten Uhrzeit
- **Kalender-Export (.ics) mit Alarmen:** Termine samt Erinnerungen in die Kalender-App des Handys übernehmen
- Tonnen frei benennen und einfärben, Sicherung speichern und laden, Dunkelmodus

## Wie zuverlässig sind die Benachrichtigungen?

Web-Apps ohne eigenen Server können nicht garantieren, dass eine Benachrichtigung genau zur eingestellten Uhrzeit kommt. Deshalb gibt es zwei Wege:

| Weg | Zuverlässigkeit |
|---|---|
| **Push-Benachrichtigung der App** | Kommt, solange die App offen ist oder im Hintergrund läuft. Auf Android (Chrome/Edge, App installiert) prüft die App zusätzlich im Hintergrund, das kann aber etwas später werden. Verpasste Erinnerungen werden beim nächsten Öffnen nachgeholt (bis zu 12 h). |
| **Kalender-Export mit Alarm** | Sehr zuverlässig: Die Kalender-App des Handys erinnert, auch wenn diese App geschlossen ist. Nach Änderungen am Rhythmus einfach neu exportieren. |

**Empfehlung:** Benachrichtigungen einschalten **und** einmal den Kalender-Export machen.

## Auf dem Handy installieren

Die App muss über **HTTPS** erreichbar sein, z. B. über GitHub Pages: Repository → Settings → Pages → Branch wählen. Die App liegt dann unter `…/abfallkalender/`.

- **iPhone (ab iOS 16.4):** In Safari öffnen → Teilen → „Zum Home-Bildschirm“. Danach die App **vom Home-Bildschirm** starten und dort die Benachrichtigungen einschalten (in Safari selbst geht das nicht).
- **Android:** In Chrome öffnen → Menü → „App installieren“.

## Lokal ausprobieren

```bash
cd abfallkalender
python3 -m http.server 8000
# http://localhost:8000 öffnen
```

## Dateien

- `index.html`, `styles.css`, `app.js`: Oberfläche
- `core.js`: Termin-Berechnung, Erinnerungen, ICS-Import und -Export (wird von App und Service Worker gemeinsam genutzt)
- `sw.js`: Service Worker (Offline-Cache, Hintergrund-Prüfung, Klick auf Benachrichtigung)
- `manifest.webmanifest`, `icons/`: Installation als App
