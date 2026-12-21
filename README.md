# Inkbound — Android APK

A personal, Harry Potter–themed diary app. Plain leather cover with a gold
crest, parchment pages, mood stamps, and a red wax seal to save each entry.
Entries are stored only on the phone, inside the app. The diary works
offline; only the World Map corner (map tiles + place search) uses the
internet, which is why the app asks for the INTERNET permission. Location
permission is asked only if you mark "where I am now" on the map.

## Features

- Dated entries, autosaved, month chapters, search + filter chips
  (mood, has-photos, tags), Pages/Gallery toggle
- Up to 12 photos per entry with captions; gallery of all entry photos
- Mood stamps ⚡ ✨ 🌙 🦉 ☕, tags, typed location stamp, word count
- Edit, bookmark, "Burn page" into a 30-day bin with restore
- Per-page password seal (no app lock); sealed pages hide everywhere
- Calendar with mood stamps; Reflect with streak, On This Day, daily
  prompt, mood trends, Year in Review
- Reading mode — clean pages, swipe to turn
- Expedition corner: plans with status, checklist, notes, linked tags
- World Map corner: visited gold-star pins, want-to-go flag pins,
  place search, current location, manual coordinates
- House colour themes, candlelight mode, font size, cover
  personalisation (name style, crest, motto), quote of the day,
  anniversary note
- Backup/restore to a file you choose; printed-book PDF export
- Daily reminder notification; no accounts, no sync

## How it is built

Single-activity Kotlin app (`com.ishantsil.inkbound`) hosting a bundled
HTML/CSS/JS diary in a WebView. Data persists in WebView localStorage on
the device. Native bridge handles reminders (AlarmManager), multi-photo
picking, backup file save/open, current location, and PDF export via the
Android print framework. The map uses Leaflet + OpenStreetMap tiles loaded
only when the map is opened; the pin list works offline.

There is no Gradle wrapper jar in this repo (it was assembled without a
local JDK), so builds run through GitHub Actions, which installs Gradle
8.7 itself:

- Push to `main` (or run the workflow manually) → **Build Inkbound APK**
  runs `gradle assembleDebug`
- The APK is uploaded as the `Inkbound-APK` workflow artifact and
  attached to the `inkbound-apk` GitHub Release as `Inkbound.apk`
- Debug-signed, so it installs directly on the phone

## Note on entries

Entries written in this APK live only on the phone and are separate from
the Muse diary entries. Uninstalling the app or clearing its storage
deletes them — make a backup file from Profile first if you ever switch
phones.
