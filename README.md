# Attendee — Modern Attendance Tracker PWA

[![Deploy Attendee PWA to GitHub Pages](https://github.com/attendee/actions/workflows/deploy.yml/badge.svg)](https://github.com/attendee/actions/workflows/deploy.yml)

A high-fidelity Progressive Web App (PWA) designed for students to effortlessly track subject attendance, manage timetables, and monitor real-time bunk allowances with the obsidian "AttendFlow" theme.

---

## ✨ Features

- **Obsidian Dark Theme**: Precision-crafted aesthetic (`#09090B` scaffold, `#121215` cards, `#18181C` pills, `#5C8DF6` sapphire accent, `#2B2A30` hairline borders).
- **Attendance Dashboard**:
  - Subject cards with jewel-tone monograms and instant attendance percentages.
  - Tapping any subject card opens its dedicated **Attendance Calendar** showing dates attended, bunked, or cancelled.
  - Interactive metrics revealing Held, Attended, Bunked, and Target metrics.
  - Real-time subject search and filtering.
- **Interactive Attendance Calendar**:
  - Tapping the top calendar icon opens the full month calendar view with previous/next month navigation.
  - Visual status indicators for every date: Attended (green), Bunked (red), Cancelled (gray), and Scheduled (blue).
  - Tapping any date reveals all classes on that date with live attendance status and marking controls.
- **Today's Schedule**:
  - Day-level quick actions: `Holiday`, `Skip Day`, and `Present`.
  - Class cards with timetable slots and immediate action buttons (`Attended`, `Absent`, `Cancelled`).
  - Automatic recalculation of bunk headroom and attendance percentage upon marking.
- **Subjects & Timetable**:
  - Configurable subjects with custom timetable time slots.
  - Floating Action Button (`+`) to add or edit subjects with color badges and target percentages.
- **PWA Offline & Installable**:
  - Service Worker (`sw.js`) pre-caching all assets for offline reliability.
  - Web App Manifest (`manifest.json`) for installing to home screen across Android, iOS, Windows, and macOS.
  - LocalStorage persistence keeping all attendance data safe locally on the device.

---

## 🚀 Getting Started

Attendee runs directly in any modern browser without requiring any runtime or compilation tools.

### Running Locally

You can serve the folder using any static web server:

```bash
# Using Python
python -m http.server 8080

# Using Node.js
npx serve .
```

Open [http://localhost:8080](http://localhost:8080) in your browser.

### Installing as a PWA

1. Open the app in Chrome, Edge, Safari, or Brave.
2. Click the **Install** button in your browser's address bar or select **Add to Home screen** from the browser menu.
3. Attendee will launch in standalone window mode and work completely offline.

---

## 📁 Repository Structure

```
attendee/
├── index.html           # Main PWA application shell & screens
├── manifest.json        # Web App Manifest for PWA installation
├── sw.js                # Offline Service Worker cache
├── favicon.png          # App favicon
├── css/
│   └── style.css        # AttendFlow obsidian palette & layout styles
├── js/
│   └── app.js           # App state, bunk capacity math, & controllers
├── icons/               # 192px, 512px, and maskable PWA app icons
│   ├── Icon-192.png
│   ├── Icon-512.png
│   ├── Icon-maskable-192.png
│   └── Icon-maskable-512.png
├── .github/
│   └── workflows/
│       └── deploy.yml   # Automated GitHub Pages deployment
└── README.md
```

---

## 📄 License

This project is licensed under the Apache 2.0 License.
