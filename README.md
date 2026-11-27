# Attendee — Modern Attendance Tracker

[![Build Attendee Android APK](https://github.com/attendee/actions/workflows/build_apk.yml/badge.svg)](https://github.com/attendee/actions/workflows/build_apk.yml)
[![Deploy Attendee PWA to GitHub Pages](https://github.com/attendee/actions/workflows/deploy.yml/badge.svg)](https://github.com/attendee/actions/workflows/deploy.yml)

**Attendee** is an offline-first Android app (built with Capacitor) and installable web app designed for students to track class attendance, manage per-day weekly timetables, and monitor real-time bunk capacity.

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
  - Uses native Android `AlarmManager` (`@capacitor/local-notifications`) on Android and Service Worker notifications on web, with direct **Attended** / **Absent** notification actions.
- **Offline Storage & Google Drive Sync**:
  - Works 100% offline with `localStorage` + native Android `SharedPreferences` (`@capacitor/preferences`).
  - Optional **Sign in using Google** in the Settings sidebar automatically saves and syncs `attendee_backup.json` to your private Google Drive `appDataFolder`, with **Delete Data from Drive** and a **Sync Mismatch Found** human-review modal whenever local and cloud data diverge.

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v20+)
- Android Studio / JDK 21 (for building the Android APK locally)

### Setup & Sync

```bash
# Install dependencies
npm install

# Build web assets into www/ and sync Capacitor Android project
npm run cap:sync

# Open in Android Studio
npm run android:open
```

### Running Web Locally

```bash
npm run build:web
npx serve www
```

### Automated Builds (GitHub Actions)
- **Android APK**: [.github/workflows/build_apk.yml](.github/workflows/build_apk.yml) builds `app-debug.apk` and uploads `Attendee-debug-apk` as a workflow artifact on every push.
- **GitHub Pages**: [.github/workflows/deploy.yml](.github/workflows/deploy.yml) deploys the web build automatically.

---

## 📁 Project Structure

```
attendee/
├── index.html                  # App shell, screens, Settings sidebar, & modals
├── manifest.json               # Web App Manifest
├── sw.js                       # Service Worker (offline cache & notification actions)
├── favicon.png                 # App logo & favicon
├── capacitor.config.json         # Capacitor Android configuration (com.attendee.app)
├── package.json                # Dependencies & build/sync scripts
├── css/
│   └── style.css               # Cobalt & white rounded geometric design system
├── js/
│   └── app.js                  # State, Capacitor bridge, Drive sync, & UI logic
├── icons/                      # 192px, 512px, and maskable app icons
├── scripts/
│   └── build-www.mjs           # Copies web assets into www/ for Capacitor
├── android/                    # Native Capacitor Android project
└── .github/workflows/          # Automated APK build & Pages deployment
```

---

## 📄 License

This project is licensed under the Apache 2.0 License.
