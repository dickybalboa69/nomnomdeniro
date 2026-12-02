# Nomnomdeniro

[Türkçe](README.md) · **English**

An open-source Android app that **works offline** for keeping your dietitian's meal plan, your
training program, your weight, water and sleep in one place. No account, no server, no ads:
your records stay on your own phone.

The interface is in **Turkish and English**. It follows your phone's language automatically,
and you can switch it under Settings → *Dil · Language*. Dates, numbers (75,5 / 75.5) and the
sample data follow the chosen language.

## Features

- **Today**: the day's meals, water, coffee and tea, what to do next, and the week at a glance.
- **Nutrition**: mark each meal in your plan with one tap (as planned / ate an equivalent / off
  plan / skipped). A late meal shifts the next ones. Weekdays and weekends can have separate lists.
- **Training**: A/B/… day programs, supersets, set and rest timer, last session's weights and a
  "one step up when every set reaches the top of the rep range" suggestion. An optional incline
  walk (treadmill) log at the end.
- **Progress**: weight and body-analysis measurements, weekly trend, the pace needed to reach the
  goal, and strength charts.
- **Optional areas**: sleep, work hours (clock-in, clock-out, hour balance), work tasks, social
  and calendar. Turn off what you don't use in Settings.
- **Reminders**: a phone notification 30 minutes before meals and when you fall behind on water
  (no internet needed).
- **Backup**: an automatic backup file after every change; share or restore it any time.

> The app **does not calculate portions or calories** and doesn't suggest plans. It only shows
> the plan you enter and records what happened. Make nutrition and health decisions with your
> dietitian or doctor. If something hurts while training, stop and ask a professional.

## Install (phone)

1. Download the latest `Nomnomdeniro-….apk` from **Releases** on this page to your phone.
2. Open the file. If Android asks to allow installing from unknown sources, allow it for your
   browser or file manager.
3. On first launch, enter your name (optional) and choose **Start with sample data** or **Start empty**.

If there is no release yet, or you want to build your own copy, see "Build your own APK" below.

## Use it with your own data

The sample plan and program are only for trying the app. There are three ways to enter your own data:

- **In the app:** Nutrition → *Edit plan* (meal name, time, options and the lines of each
  option), Training → *Edit program*, Progress → *Add measurement*, Settings → name, weight goal,
  water target, bedtime.
- **With an update pack:** Settings → *Updates and backup* → *Choose file* or *Paste code*. A pack
  is a small JSON file that writes the app's records directly (format below).
- **With an AI assistant:** give a chat assistant a photo or PDF of your dietitian's list, show
  it the format in this README and ask it to "turn this into a Nomnomdeniro update pack". Paste the
  JSON into *Paste code*. The app summarises the contents before loading; if it looks wrong, don't apply it.

### Update pack format

```json
{
  "nnd": "update",
  "v": 1,
  "note": "January list and measurement",
  "docs": {
    "plans/2027-01-04": {
      "validFrom": "2027-01-04",
      "title": "January plan",
      "by": "My dietitian",
      "listNote": "Snacks can be swapped.",
      "weekday": [
        { "id": "breakfast", "name": "Breakfast", "time": "08:30",
          "options": [ { "label": "Eggs", "lines": ["2 eggs", "1 slice of cheese", "Vegetables"] },
                       { "label": "Oats", "lines": ["Oats", "Milk", "Fruit"] } ] },
        { "id": "lunch", "name": "Lunch", "time": "13:00",
          "options": [ { "label": "Plan", "lines": ["Grilled chicken", "Salad"] } ] }
      ],
      "weekend": [ … same format … ]
    },
    "measurements/2027-01-04": {
      "date": "2027-01-04", "weight": 80.4, "fatPct": 28.1, "fatKg": 22.6,
      "muscleKg": 54.3, "water": 41.2, "waist": 92, "source": "diyetisyen"
    }
  },
  "remove": []
}
```

- Paths are `collection/id`. An id may contain letters, digits, `.`, `_` and `-`.
- **Plan:** `plans/<start date>`. For each day the plan in force is the newest one that starts on
  or before that day; past days keep their old plan. If the weekend isn't different, put the same
  list in `weekend` as in `weekday`. Keep meal `id`s stable so your marks aren't lost.
- **Measurement:** `measurements/<date>`; `weight` is required, the rest are optional
  (`"source": "diyetisyen"` marks a measurement from a dietitian's device).
- **Training program:** `programs/<id>` (fields at the top of `src/domain/training.js`). The
  easiest way is to set the program up in the app.
- Use `remove` to delete a record: `"remove": ["plans/2026-12-01"]`.
- To build a pack from the command line: `node tools/make-update.mjs --note "…" plans/2027-01-04=plan.json > pack.json`

All record shapes are described in the notes at the top of the `src/domain/*.js` files.

## Build your own APK

### With GitHub Actions (no computer needed)

1. **Fork** this repository.
2. Open the **Actions** tab in your fork and enable workflows.
3. On every push the `android` workflow runs the tests, builds the app and puts the APK under
   **Artifacts**. When you publish a release under **Releases → Draft a new release** with a new
   tag such as `v1.0.1` (or push such a tag), the APK is attached to that release.

**Signing key (important).** Android only installs an update if it is signed with the **same key**
as the installed version. Without a key the workflow builds a *debug* APK; it installs, but each
build is signed with a different throwaway key, so the next version won't install over it (you'd
have to uninstall first; take a backup before). For a permanent key:

```bash
keytool -genkeypair -v -keystore nomnomdeniro.jks -alias nnd -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 nomnomdeniro.jks   # macOS: base64 -i nomnomdeniro.jks
```

Then add these four secrets in your fork under **Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | output of the `base64` command |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | `nnd` (or the alias you chose) |
| `ANDROID_KEY_PASSWORD` | key password |

**Never put the `.jks` file or the passwords in the repository**; keep them somewhere safe. If you
lose the key, later versions can't be installed over the existing installation.

### On your own computer

You need Node.js 22, JDK 21 and the Android SDK.

```bash
npm ci
npm test
npm run sync                       # builds the web app and copies it into android/
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

For a signed build, create `keystore/keystore.properties` next to `android/` (`storeFile`,
`storePassword`, `keyAlias`, `keyPassword`; `keystore/` is git-ignored) or set the environment
variables `NND_KEYSTORE_FILE`, `NND_KEYSTORE_PASSWORD`, `NND_KEY_ALIAS`, `NND_KEY_PASSWORD`, then run
`./gradlew assembleRelease`.

To try the interface in a browser: `npm run build:android && python3 -m http.server -d www`.
Records are kept in the browser's IndexedDB.

## Two targets, one codebase

| Target | Build | Records | Extras |
| --- | --- | --- | --- |
| **Android app** (main) | `npm run build:android` → `www/` → Capacitor → APK | on the phone (IndexedDB + automatic backup file) | phone notifications, offline |
| claude.ai artifact | `npm run build:artifact` → `dist/index.html` | the artifact's database | Claude assistant, Google Calendar |

The artifact target is for people who want to publish the page as their own artifact on claude.ai.
The Android target provides the same database interface locally in `src/platform/android.js`, so
the screen and rule code is identical on both targets.

## Code layout

```
src/core/       time, html templates + morph, state, database connection, render loop/router
src/core/i18n.js  interface language: $t(), language choice · src/i18n/en.js English strings
src/domain/     rules without DOM: nutrition, training, life, calendar, assistant, system, transfer, examples
src/ui/         icons, shared components, charts, dial, bottom sheet, toast
src/screens/    today, nutrition, plan (plan editor), training, progress, life, assistant, more
src/styles/     design tokens, base, components, screens
src/platform/   target flag, Android layer (local database, notifications, back button, backups)
android/        Capacitor Android project (icons from tools/icons.py)
test/           node:test unit tests (npm test)
```

Views are pure functions returning `(route) → html`. `invalidate()` schedules one render per frame;
`morph()` patches the live DOM toward the new markup (by `data-key`/`id`), so focus, scroll and CSS
transitions survive. `[data-a]` clicks call registered actions; `[data-in]`/`[data-ch]` call input
handlers. No framework.

## Translations

Interface strings are written in Turkish in the code and wrapped in `$t("…")`; placeholders use
braces: `$t("{n} gün önce", { n })`. English lives in `src/i18n/en.js`, keyed by the Turkish text;
where English needs a plural, the value is a function of the placeholders. `npm test` fails if a
string has no English entry or an entry is unused. To add a language, copy `src/i18n/en.js`,
translate it, and register it in `src/core/i18n.js`.

## Contributing

Bug reports and suggestions are welcome: open an **Issue** or send a **Pull Request**.

- Run `npm test` before and after a change; add tests under `test/` for new rules.
- New interface text needs an English entry in `src/i18n/en.js`.
- The health rules stay: the app doesn't change portions or calories or suggest plans; weight
  increases are one step at a time, and a step above 10 kg is treated as a typo and never applied
  automatically.
- Don't attach personal data (backup files, measurements, screenshots with records) to Issues.

## License

[MIT](LICENSE)
