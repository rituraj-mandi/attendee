# Attendee — Modern Attendance Tracker for Android

[![Build Attendee Android APK](https://github.com/attendee/actions/workflows/build_apk.yml/badge.svg)](https://github.com/attendee/actions/workflows/build_apk.yml)

**Attendee** is an offline-first Android app built with Capacitor, designed for students to track class attendance, manage per-day weekly timetables, and monitor real-time bunk capacity.

---

## ✨ Features

- **Cobalt & White Geometric Design**: Clean `#FFFFFF` canvas, `#F6F8FC` cards, `#2563EB` cobalt accent, rounded geometry, and **Plus Jakarta Sans** + **JetBrains Mono** (`tabular-nums`) typography.
- **Today's Schedule (Default Screen)**:
  - Automatically detects the current weekday and populates today's classes sorted chronologically.
  - Day-level quick actions: `Holiday`, `Skip Day`, and `Present`.
  - One-tap per-class marking: `Attended`, `Absent`, or `Cancelled`.
- **Attendance Dashboard**:
  - Auto-generated subject monogram codes and jewel-tone color badges.
  - Live bunk capacity status (*"Can bunk next X classes"* / *"Must attend next Y classes"*) and `Held` / `Attended` / `Bunked` / `Target` metrics.
  - Real-time subject search.
- **Per-Day Custom Weekly Schedules**:
  - Toggle individual weekdays (`Monday`–`Sunday`) and set different start/end times per day (including multiple slots on the same day).
- **Interactive Attendance Calendar**:
  - Tap the top calendar icon for the full monthly class view, or tap any subject card on the Dashboard to inspect attended, bunked, and cancelled dates for that subject.
  - Tap any date to view or update attendance for that day.
- **Horizontal Swipe Navigation**:
  - Swipe left/right to navigate smoothly between **Dashboard**, **Today**, and **Subjects**.
- **Custom Timer Notifications**:
  - Configure custom minutes **before class starts** and/or **after class ends** inside the Settings sidebar.
  - Uses native Android `AlarmManager` (`@capacitor/local-notifications`) with direct **Attended** / **Absent** notification actions.
- **Offline Storage & Google Drive Sync**:
  - Works 100% offline with native Android `SharedPreferences` (`@capacitor/preferences`).
  - Optional **Sign in using Google** in the Settings sidebar automatically saves and syncs `attendee_backup.json` to your private Google Drive `appDataFolder`, with **Delete Data from Drive** and a **Sync Mismatch Found** human-review modal whenever local and cloud data diverge.

---

## 🚀 Building the Android APK

### Prerequisites
- [Node.js](https://nodejs.org/) (v20+)
- Android Studio & JDK 21

### Local Build

```bash
# Install dependencies
npm install

# Build web assets into www/ and sync Capacitor Android project
npm run cap:sync

# Open in Android Studio
npm run android:open
```

Or build the debug APK directly with Gradle:

```bash
cd android
./gradlew assembleDebug
```

### Automated APK Builds (GitHub Actions)
- [.github/workflows/build_apk.yml](.github/workflows/build_apk.yml) automatically builds `app-debug.apk` and uploads `Attendee-debug-apk` as a workflow artifact on every push to `main`/`master`.

---

## 📁 Project Structure

```
attendee/
├── index.html                  # App UI shell, screens, Settings sidebar, & modals
├── favicon.png                 # App logo
├── capacitor.config.json         # Capacitor Android configuration (com.attendee.app)
├── package.json                # Dependencies & build/sync scripts
├── css/
│   └── style.css               # Cobalt & white rounded geometric design system
├── js/
│   └── app.js                  # State, Capacitor bridge, Drive sync, & UI logic
├── icons/                      # App icon assets
├── scripts/
│   └── build-www.mjs           # Copies app assets into www/ for Capacitor
├── android/                    # Native Capacitor Android project
└── .github/workflows/
    └── build_apk.yml           # Automated Android APK build workflow
```

---

## 📄 License

This project is licensed under the Apache 2.0 License.
