# Weihnachtsgeschenke

Geschenkeliste pro Person: Stand (Idee / besorgt / verpackt), Mitschenker, Preis, wer bezahlt hat und eine Abrechnung, wer wem was schuldet. Einzelne Personen lassen sich per Augensymbol ausblenden.

## Android-App (APK)

Bei jedem Push, der etwas unter `weihnachtsgeschenke/` ändert, baut GitHub Actions automatisch eine APK
(`.github/workflows/weihnachtsgeschenke-apk.yml`) und legt sie als Release ab:

**Download:** Repository → Releases → neuestes „Weihnachtsgeschenke …“ → `Weihnachtsgeschenke.apk`

Auf dem Handy öffnen und die Installation aus dieser Quelle erlauben. Die Daten werden **lokal auf dem Handy** gespeichert.

**Liste übertragen:** In der Web-Version unten auf „Daten sichern / übertragen“ → „Kopieren“, in der App dasselbe Feld öffnen, einfügen → „Importieren“. Das ist auch eine gute Sicherung.

### Signaturschlüssel

Damit sich neue Versionen über die alte installieren lassen (ohne Datenverlust), signiert der Build mit einem festen Schlüssel aus den Repository-Secrets
`GESCHENKE_KEYSTORE_B64` (Keystore als Base64, Alias `geschenke`) und `GESCHENKE_KEYSTORE_PASSWORD`.
Fehlen sie, entsteht eine Debug-APK; bei einem Update muss die alte App dann erst deinstalliert werden.

### Lokal bauen

```bash
cd weihnachtsgeschenke/app
npm ci && bash build.sh          # Web-App kopieren, Android-Projekt + Icons erzeugen
cd android && ./gradlew assembleDebug
```
