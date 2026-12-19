#!/usr/bin/env bash
# Bereitet das Android-Projekt vor: Web-App kopieren, Plattform anlegen, Icons erzeugen.
# Danach baut Gradle die APK (siehe .github/workflows/weihnachtsgeschenke-apk.yml).
set -euo pipefail
cd "$(dirname "$0")"
VERSION_CODE="${VERSION_CODE:-1}"
VERSION_NAME="${VERSION_NAME:-1.$VERSION_CODE}"

rm -rf www && mkdir www && cp ../index.html www/index.html
[ -d android ] || npx cap add android
npx capacitor-assets generate --android \
  --iconBackgroundColor '#0e2b23' --iconBackgroundColorDark '#0e2b23' \
  --splashBackgroundColor '#0e2b23' --splashBackgroundColorDark '#0e2b23'
npx cap sync android

# Versionsnummer setzen, damit sich neue APKs über die alte installieren lassen
sed -i -E "s/versionCode [0-9]+/versionCode $VERSION_CODE/; s/versionName \"[^\"]*\"/versionName \"$VERSION_NAME\"/" android/app/build.gradle
grep -E "versionCode|versionName" android/app/build.gradle
