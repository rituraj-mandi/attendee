/**
 * Attendee - Modern Attendance Tracker PWA
 * Core App State, Storage, Bunk Calculator, Dynamic Timetable & Interactive Calendar
 */

(function () {
  'use strict';

  const STORAGE_KEY = 'attendee_pwa_data_v4';
  // Paste your Google Cloud OAuth Web Client ID below for zero-prompt one-tap Google Sign-In
  const GOOGLE_CLIENT_ID = '';

  // Helper date functions
  function getTodayDateKey() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function getTodayDayAbbr() {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return days[new Date().getDay()];
  }

  function getDayAbbrFromDate(d) {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return days[d.getDay()];
  }

  function formatDateKey(year, month, day) {
    const y = year;
    const m = String(month + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Auto-generate monogram code from subject name
  function generateSubjectCode(name) {
    if (!name || !name.trim()) return 'SUB';
    const clean = name.trim();
    const words = clean.split(/[\s\-_\/]+/).filter(Boolean);

    const fillers = new Set(['and', '&', 'of', 'in', 'the', 'with', 'for', 'to', 'on', 'at', 'a', 'an']);
    const meaningful = words.filter((w) => !fillers.has(w.toLowerCase()));
    const targetWords = meaningful.length > 0 ? meaningful : words;

    if (targetWords.length === 1) {
      const single = targetWords[0].replace(/[^a-zA-Z0-9]/g, '');
      return single.substring(0, 4).toUpperCase();
    }

    let code = '';
    for (const w of targetWords) {
      const letter = w.match(/[a-zA-Z0-9]/);
      if (letter) {
        code += letter[0].toUpperCase();
      }
    }
    return code.substring(0, 5);
  }

  // Default empty state (no hardcoded subjects)
  const DEFAULT_DATA = {
    settings: {
      defaultTarget: 75,
      theme: 'light',
      notifications: {
        enabled: false,
        timing: 'after', // 'after' | 'before' | 'both'
        beforeMinutes: 5,
        afterMinutes: 0
      },
      googleDrive: {
        clientId: '',
        user: null,
        lastSynced: null,
        lastSyncedHash: null,
        pendingSync: false
      }
    },
    subjects: [],
    attendanceRecords: {},
    lastModified: null
  };

  // State
  let appState = loadState();
  let currentTab = 'today';
  let previousTab = 'today';
  let dashboardSearchQuery = '';
  let subjectsSearchQuery = '';
  let editingSubjectId = null;
  let deferredInstallPrompt = null;

  // Modal Per-Day Weekly Schedule State
  const WEEKDAYS = [
    { key: 'Mon', label: 'Monday' },
    { key: 'Tue', label: 'Tuesday' },
    { key: 'Wed', label: 'Wednesday' },
    { key: 'Thu', label: 'Thursday' },
    { key: 'Fri', label: 'Friday' },
    { key: 'Sat', label: 'Saturday' },
    { key: 'Sun', label: 'Sunday' }
  ];
  let modalWeeklySchedule = {};

  // Calendar State
  let calendarViewDate = new Date(); // Current viewed month/year
  let calendarSelectedDateKey = getTodayDateKey(); // Selected date YYYY-MM-DD
  let calendarSubjectFilter = null; // subjectId or null for all

  // Capacitor Native Bridge Helpers (Preferences & LocalNotifications)
  function isNativeCapacitor() {
    return Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  }

  function getNativePreferences() {
    return window.Capacitor?.Plugins?.Preferences || null;
  }

  function getNativeLocalNotifications() {
    return window.Capacitor?.Plugins?.LocalNotifications || null;
  }

  function normalizeState(parsed) {
    if (!parsed || typeof parsed !== 'object') return JSON.parse(JSON.stringify(DEFAULT_DATA));
    if (!Array.isArray(parsed.subjects)) parsed.subjects = [];
    if (!parsed.attendanceRecords) parsed.attendanceRecords = {};
    if (!parsed.settings) parsed.settings = { defaultTarget: 75, theme: 'light' };
    if (!parsed.settings.notifications) {
      parsed.settings.notifications = { enabled: false, timing: 'after', beforeMinutes: 5, afterMinutes: 0 };
    } else {
      if (parsed.settings.notifications.timing === 'end' || !parsed.settings.notifications.timing) {
        parsed.settings.notifications.timing = 'after';
      }
      if (typeof parsed.settings.notifications.beforeMinutes !== 'number') {
        parsed.settings.notifications.beforeMinutes = 5;
      }
      if (typeof parsed.settings.notifications.afterMinutes !== 'number') {
        parsed.settings.notifications.afterMinutes = 0;
      }
    }
    if (!parsed.settings.googleDrive) {
      parsed.settings.googleDrive = { clientId: '', user: null, lastSynced: null, lastSyncedHash: null, pendingSync: false };
    }
    return parsed;
  }

  // Load / Save State
  function loadState() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        return normalizeState(JSON.parse(stored));
      }
    } catch (e) {
      console.warn('Failed to load state from localStorage:', e);
    }
    return JSON.parse(JSON.stringify(DEFAULT_DATA));
  }

  async function hydrateFromNativeStorage() {
    const prefs = getNativePreferences();
    if (!prefs) return;
    try {
      const result = await prefs.get({ key: STORAGE_KEY });
      if (result && result.value) {
        const parsed = normalizeState(JSON.parse(result.value));
        appState = parsed;
        localStorage.setItem(STORAGE_KEY, result.value);
        renderDashboard();
        renderToday();
        renderSubjects();
        if (currentTab === 'calendar') renderCalendar();
        updateNotificationUI();
        updateSettingsDriveUI();
      } else {
        // Mirror current state into native Preferences on first run
        await prefs.set({ key: STORAGE_KEY, value: JSON.stringify(appState) });
      }
    } catch (e) {
      console.warn('Failed to hydrate from Capacitor Preferences:', e);
    }
  }

  function saveState(skipDriveSync = false) {
    if (!skipDriveSync) {
      appState.lastModified = Date.now();
      if (appState.settings.googleDrive) {
        appState.settings.googleDrive.pendingSync = true;
      }
    }

    const serialized = JSON.stringify(appState);
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch (e) {
      console.error('Failed to save state to localStorage:', e);
    }

    const prefs = getNativePreferences();
    if (prefs) {
      prefs.set({ key: STORAGE_KEY, value: serialized }).catch((e) => {
        console.warn('Failed to persist to Capacitor Preferences:', e);
      });
    }

    // Keep native OS notification schedule in sync with subject changes
    scheduleNativeNotifications();

    // Auto-save to Google Drive if signed in
    if (!skipDriveSync) {
      scheduleGoogleDriveSync();
    }
  }

  // Attendance Math
  function calculateMetrics(subject) {
    const held = subject.held || 0;
    const attended = subject.attended || 0;
    const bunked = subject.bunked || 0;
    const target = subject.target || 75;

    const percentage = held === 0 ? 100 : (attended / held) * 100;
    const pctFormatted = percentage.toFixed(1) + '%';

    let statusText = '';
    let statusClass = 'neutral';
    let pctClass = 'neutral';

    if (held === 0) {
      statusText = 'No classes held yet';
      statusClass = 'neutral';
      pctClass = 'neutral';
    } else if (percentage >= target) {
      pctClass = 'safe';
      const canBunk = Math.floor((100 * attended - target * held) / target);
      if (canBunk > 0) {
        statusText = `Can bunk next ${canBunk} ${canBunk === 1 ? 'class' : 'classes'}`;
        statusClass = 'safe';
      } else {
        statusText = 'Cannot bunk any more classes';
        statusClass = 'neutral';
      }
    } else {
      pctClass = 'warning';
      const needed = Math.ceil((target * held - 100 * attended) / (100 - target));
      statusText = `Must attend next ${needed} ${needed === 1 ? 'class' : 'classes'}`;
      statusClass = 'warning';
    }

    return {
      percentage,
      pctFormatted,
      statusText,
      statusClass,
      pctClass,
      held,
      attended,
      bunked,
      target
    };
  }

  // Toast
  function showToast(msg) {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast-msg';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => {
      toast.classList.remove('show');
    }, 2200);
  }

  // Query classes for any given dateKey (YYYY-MM-DD), optionally filtered by subjectId
  function getClassesForDateKey(dateKey, subjectFilterId = null) {
    const parts = dateKey.split('-').map(Number);
    const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
    const dayAbbr = getDayAbbrFromDate(dateObj);
    const dayRecords = (appState.attendanceRecords && appState.attendanceRecords[dateKey]) || {};

    const classes = [];
    const subjectsToScan = subjectFilterId
      ? appState.subjects.filter((s) => s.id === subjectFilterId)
      : appState.subjects;

    subjectsToScan.forEach((sub) => {
      (sub.timetable || []).forEach((slotStr) => {
        const colonIdx = slotStr.indexOf(':');
        if (colonIdx > 0) {
          const day = slotStr.substring(0, colonIdx).trim();
          const time = slotStr.substring(colonIdx + 1).trim();

          if (day.toLowerCase() === dayAbbr.toLowerCase()) {
            const slotId = `${sub.id}__${time.replace(/\s+/g, '')}`;
            const timeMatch = time.match(/(\d{1,2}:\d{2})/);
            const startTime = timeMatch ? timeMatch[1].padStart(5, '0') : '00:00';

            classes.push({
              id: slotId,
              dateKey: dateKey,
              subjectId: sub.id,
              subject: sub,
              time: time,
              startTime: startTime,
              status: dayRecords[slotId] || 'pending'
            });
          }
        }
      });
    });

    classes.sort((a, b) => a.startTime.localeCompare(b.startTime));
    return classes;
  }

  // Automatic Today's Schedule Detection
  function getClassesForToday() {
    return getClassesForDateKey(getTodayDateKey());
  }

  // Render Dashboard
  function renderDashboard() {
    const query = dashboardSearchQuery.toLowerCase().trim();
    const filtered = appState.subjects.filter((s) => {
      return (
        s.name.toLowerCase().includes(query) ||
        s.code.toLowerCase().includes(query)
      );
    });

    const countElem = document.getElementById('dashboard-subject-count');
    if (countElem) {
      countElem.textContent = `${filtered.length} ${filtered.length === 1 ? 'subject' : 'subjects'}`;
    }

    const listContainer = document.getElementById('dashboard-subject-list');
    if (!listContainer) return;

    if (filtered.length === 0) {
      if (appState.subjects.length === 0) {
        listContainer.innerHTML = `
          <div style="text-align: center; padding: 48px 16px; background-color: var(--bg-card); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); display: flex; flex-direction: column; align-items: center; gap: 10px;">
            <span class="material-symbols-outlined" style="font-size: 38px; color: var(--text-muted);">menu_book</span>
            <div style="font-size: 15px; font-weight: 600; color: var(--text-primary);">No subjects added yet</div>
            <div style="font-size: 12px; color: var(--text-muted); max-width: 260px; line-height: 1.4;">
              Add your subjects and weekly class timings to start tracking attendance.
            </div>
            <button type="button" class="btn-primary" id="dashboard-empty-add-btn" style="margin-top: 4px;">+ Add Subject</button>
          </div>
        `;
        const addBtn = document.getElementById('dashboard-empty-add-btn');
        if (addBtn) {
          addBtn.addEventListener('click', () => {
            switchTab('subjects');
            openSubjectModal();
          });
        }
      } else {
        listContainer.innerHTML = `
          <div style="text-align: center; padding: 32px 16px; color: var(--text-muted);">
            No subjects match "${dashboardSearchQuery}"
          </div>
        `;
      }
      return;
    }

    listContainer.innerHTML = filtered
      .map((sub) => {
        const m = calculateMetrics(sub);
        return `
          <div class="subject-card" data-id="${sub.id}">
            <div class="subject-header-row">
              <div class="subject-info">
                <div class="monogram-badge badge-32 ${sub.color || 'badge-cyan'}">${sub.code}</div>
                <div class="subject-text-group">
                  <div class="subject-name">${sub.name}</div>
                  <div class="subject-status ${m.statusClass}">${m.statusText}</div>
                </div>
              </div>
              <div class="subject-metric-col">
                <span class="subject-pct ${m.pctClass}">${m.pctFormatted}</span>
                <span class="material-symbols-outlined" style="font-size: 18px; color: var(--primary-accent); margin-left: 2px;" title="View Calendar">calendar_month</span>
              </div>
            </div>
            <div class="subject-expanded-grid" style="display: grid; margin-top: 2px;">
              <div class="detail-col">
                <span class="detail-label">Held</span>
                <span class="detail-val">${m.held}</span>
              </div>
              <div class="detail-col">
                <span class="detail-label">Attended</span>
                <span class="detail-val">${m.attended}</span>
              </div>
              <div class="detail-col">
                <span class="detail-label">Bunked</span>
                <span class="detail-val">${m.bunked}</span>
              </div>
              <div class="detail-col">
                <span class="detail-label">Target</span>
                <span class="detail-val" style="color: var(--text-secondary);">${m.target}%</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    // Clicking ANY subject card opens its specific Attendance Calendar!
    listContainer.querySelectorAll('.subject-card').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.id;
        openSubjectCalendar(id);
      });
    });
  }

  // Render Today's Schedule
  function renderToday() {
    const listContainer = document.getElementById('today-schedule-list');
    const countElem = document.getElementById('today-class-count');
    if (!listContainer) return;

    const todayAbbr = getTodayDayAbbr();
    const classes = getClassesForToday();

    if (countElem) {
      countElem.textContent = `${classes.length} ${classes.length === 1 ? 'class' : 'classes'}`;
    }

    if (classes.length === 0) {
      listContainer.innerHTML = `
        <div style="text-align: center; padding: 48px 16px; color: var(--text-muted); display: flex; flex-direction: column; align-items: center; gap: 10px;">
          <span class="material-symbols-outlined" style="font-size: 38px; color: var(--text-secondary);">event_available</span>
          <div style="font-size: 15px; font-weight: 600; color: var(--text-primary);">No classes scheduled for today (${todayAbbr})</div>
          <div style="font-size: 12px; color: var(--text-muted); max-width: 280px; line-height: 1.4;">
            Classes scheduled for ${todayAbbr} in your Subjects timetable will automatically appear here.
          </div>
        </div>
      `;
      return;
    }

    listContainer.innerHTML = classes
      .map((item) => {
        const sub = item.subject;

        let statusText = 'Awaiting Status';
        let statusIcon = 'schedule';
        let statusClass = 'pending';

        if (item.status === 'attended') {
          statusText = 'Attended';
          statusIcon = 'check_circle';
          statusClass = 'attended';
        } else if (item.status === 'absent') {
          statusText = 'Absent';
          statusIcon = 'cancel';
          statusClass = 'absent';
        } else if (item.status === 'cancelled') {
          statusText = 'Cancelled';
          statusIcon = 'block';
          statusClass = 'cancelled';
        }

        return `
          <div class="schedule-card" data-id="${item.id}">
            <div class="schedule-header">
              <div class="monogram-badge badge-40 ${sub.color || 'badge-cyan'}">${sub.code}</div>
              <div class="schedule-header-text">
                <div class="schedule-title">${sub.name}</div>
                <div class="schedule-time">${item.time}</div>
              </div>
            </div>
            <div class="schedule-action-bar">
              <div class="status-indicator ${statusClass}">
                <span class="material-symbols-outlined" style="font-size: 16px;">${statusIcon}</span>
                <span>${statusText}</span>
              </div>
              <div class="attendance-buttons">
                <button class="action-circle-btn btn-attended ${item.status === 'attended' ? 'active' : ''}" 
                        title="Mark Attended" data-action="attended" data-id="${item.id}">
                  <span class="material-symbols-outlined">check</span>
                </button>
                <button class="action-circle-btn btn-absent ${item.status === 'absent' ? 'active' : ''}" 
                        title="Mark Absent" data-action="absent" data-id="${item.id}">
                  <span class="material-symbols-outlined">close</span>
                </button>
                <button class="action-circle-btn btn-cancel ${item.status === 'cancelled' ? 'active' : ''}" 
                        title="Mark Cancelled / Off" data-action="cancelled" data-id="${item.id}">
                  <span class="material-symbols-outlined">block</span>
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    // Attach actions
    listContainer.querySelectorAll('.action-circle-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = btn.dataset.action;
        const id = btn.dataset.id;
        markClassStatus(id, action);
      });
    });
  }

  function markClassStatus(slotId, newStatus) {
    const dateKey = getTodayDateKey();
    markClassStatusForDate(dateKey, slotId, newStatus);
  }

  function markClassStatusForDate(dateKey, slotId, newStatus) {
    if (!appState.attendanceRecords) appState.attendanceRecords = {};
    if (!appState.attendanceRecords[dateKey]) appState.attendanceRecords[dateKey] = {};

    const oldStatus = appState.attendanceRecords[dateKey][slotId] || 'pending';
    if (oldStatus === newStatus) return;

    // Find corresponding subject
    const classes = getClassesForDateKey(dateKey);
    const item = classes.find((c) => c.id === slotId);
    const sub = item ? item.subject : null;

    if (sub) {
      // Revert old status effect
      if (oldStatus === 'attended') {
        sub.attended = Math.max(0, sub.attended - 1);
        sub.held = Math.max(0, sub.held - 1);
      } else if (oldStatus === 'absent') {
        sub.bunked = Math.max(0, sub.bunked - 1);
        sub.held = Math.max(0, sub.held - 1);
      }

      // Apply new status effect
      if (newStatus === 'attended') {
        sub.attended += 1;
        sub.held += 1;
      } else if (newStatus === 'absent') {
        sub.bunked += 1;
        sub.held += 1;
      }
    }

    appState.attendanceRecords[dateKey][slotId] = newStatus;
    saveState();

    if (currentTab === 'calendar') {
      renderCalendar();
    }
    renderDashboard();
    if (dateKey === getTodayDateKey()) {
      renderToday();
    }

    const label = newStatus === 'attended' ? 'Attended' : newStatus === 'absent' ? 'Absent' : 'Cancelled';
    showToast(`${sub ? sub.code : 'Class'} marked ${label}`);
  }

  // ==========================================================================
  // Calendar Rendering & Logic
  // ==========================================================================

  function openGeneralCalendar() {
    previousTab = currentTab === 'calendar' ? previousTab : currentTab;
    calendarSubjectFilter = null;
    calendarViewDate = new Date();
    calendarSelectedDateKey = getTodayDateKey();
    switchTab('calendar');
  }

  function openSubjectCalendar(subjectId) {
    previousTab = currentTab === 'calendar' ? previousTab : currentTab;
    calendarSubjectFilter = subjectId;
    calendarViewDate = new Date();
    calendarSelectedDateKey = getTodayDateKey();
    switchTab('calendar');
  }

  function renderCalendar() {
    const year = calendarViewDate.getFullYear();
    const month = calendarViewDate.getMonth(); // 0-indexed

    // Month & Year title
    const monthNames = [
      'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
      'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'
    ];
    const monthTitle = document.getElementById('calendar-month-title');
    if (monthTitle) {
      monthTitle.textContent = `${monthNames[month]} ${year}`;
    }

    // Subject Banner (when filtered by subject)
    const banner = document.getElementById('calendar-subject-banner');
    const headerTitle = document.getElementById('header-title');

    if (calendarSubjectFilter) {
      const sub = appState.subjects.find((s) => s.id === calendarSubjectFilter);
      if (sub && banner) {
        banner.style.display = 'flex';
        const badge = document.getElementById('calendar-banner-badge');
        badge.className = `monogram-badge badge-32 ${sub.color || 'badge-cyan'}`;
        badge.textContent = sub.code;

        document.getElementById('calendar-banner-name').textContent = sub.name;
        const m = calculateMetrics(sub);
        document.getElementById('calendar-banner-status').textContent = `${m.pctFormatted} Attendance • ${m.statusText}`;

        if (headerTitle) {
          headerTitle.textContent = `${sub.code} — Calendar`;
        }
      }
    } else {
      if (banner) banner.style.display = 'none';
      if (headerTitle) headerTitle.textContent = 'Calendar';
    }

    // Header Back button
    const backBtn = document.getElementById('header-back-btn');
    if (backBtn) backBtn.style.display = 'flex';

    // Calendar Grid Construction
    const daysGrid = document.getElementById('calendar-days-grid');
    if (!daysGrid) return;

    daysGrid.innerHTML = '';

    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 is Sunday
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const todayDateKey = getTodayDateKey();

    // 1. Previous month padding days
    for (let i = firstDayIndex - 1; i >= 0; i--) {
      const dayNum = daysInPrevMonth - i;
      const cell = document.createElement('div');
      cell.className = 'calendar-day-cell is-other-month';
      cell.innerHTML = `<span class="day-num">${dayNum}</span>`;
      daysGrid.appendChild(cell);
    }

    // 2. Current month days
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = formatDateKey(year, month, day);
      const isToday = dateKey === todayDateKey;
      const isSelected = dateKey === calendarSelectedDateKey;

      const cell = document.createElement('div');
      cell.className = `calendar-day-cell ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`;
      cell.dataset.dateKey = dateKey;

      // Query classes on this date
      const classesOnDay = getClassesForDateKey(dateKey, calendarSubjectFilter);

      let dotsHtml = '';

      if (calendarSubjectFilter) {
        // Single Subject Mode: Highlight cell directly based on subject's status
        if (classesOnDay.length > 0) {
          const status = classesOnDay[0].status;
          if (status === 'attended') {
            cell.classList.add('subject-mode-attended');
          } else if (status === 'absent') {
            cell.classList.add('subject-mode-bunked');
          } else if (status === 'cancelled') {
            cell.classList.add('subject-mode-cancelled');
          } else {
            cell.classList.add('subject-mode-scheduled');
          }
        }
      } else {
        // Multi-Subject General Calendar: Render up to 4 colored dots
        if (classesOnDay.length > 0) {
          dotsHtml = '<div class="day-dots-wrap">';
          classesOnDay.slice(0, 4).forEach((c) => {
            let dotClass = 'dot-scheduled';
            if (c.status === 'attended') dotClass = 'dot-attended';
            else if (c.status === 'absent') dotClass = 'dot-bunked';
            else if (c.status === 'cancelled') dotClass = 'dot-cancelled';
            dotsHtml += `<span class="day-dot ${dotClass}"></span>`;
          });
          dotsHtml += '</div>';
        }
      }

      cell.innerHTML = `
        <span class="day-num">${day}</span>
        ${dotsHtml}
      `;

      // Tap date to select and display classes on that date!
      cell.addEventListener('click', () => {
        calendarSelectedDateKey = dateKey;
        renderCalendar();
      });

      daysGrid.appendChild(cell);
    }

    // 3. Next month padding days to complete grid row (multiple of 7)
    const totalCells = firstDayIndex + daysInMonth;
    const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
    for (let day = 1; day <= remaining; day++) {
      const cell = document.createElement('div');
      cell.className = 'calendar-day-cell is-other-month';
      cell.innerHTML = `<span class="day-num">${day}</span>`;
      daysGrid.appendChild(cell);
    }

    // Render classes for the selected date
    renderSelectedDateClasses();
  }

  // Render Classes for the Selected Date in Calendar
  function renderSelectedDateClasses() {
    const listContainer = document.getElementById('selected-date-classes-list');
    const titleElem = document.getElementById('selected-date-title');
    const countElem = document.getElementById('selected-date-count');
    const subtitleElem = document.getElementById('selected-date-subtitle');
    if (!listContainer) return;

    const parts = calendarSelectedDateKey.split('-').map(Number);
    const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);

    const options = { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' };
    const dateFormatted = dateObj.toLocaleDateString('en-US', options);

    if (titleElem) titleElem.textContent = dateFormatted;

    const classes = getClassesForDateKey(calendarSelectedDateKey, calendarSubjectFilter);

    if (countElem) {
      countElem.textContent = `${classes.length} ${classes.length === 1 ? 'class' : 'classes'}`;
    }

    if (subtitleElem) {
      subtitleElem.textContent = calendarSubjectFilter
        ? 'Subject class on this date'
        : 'All scheduled classes on this date';
    }

    if (classes.length === 0) {
      listContainer.innerHTML = `
        <div style="text-align: center; padding: 32px 16px; background-color: var(--bg-card); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); color: var(--text-muted);">
          <span class="material-symbols-outlined" style="font-size: 32px; color: var(--text-secondary); margin-bottom: 6px;">event_busy</span>
          <div style="font-size: 14px; font-weight: 600; color: var(--text-primary);">No classes scheduled for this date</div>
          <div style="font-size: 12px; color: var(--text-muted); margin-top: 2px;">
            ${dateObj.toLocaleDateString('en-US', { weekday: 'long' })} has no timetable classes configured.
          </div>
        </div>
      `;
      return;
    }

    listContainer.innerHTML = classes
      .map((item) => {
        const sub = item.subject;

        let statusText = 'Awaiting Status';
        let statusIcon = 'schedule';
        let statusClass = 'pending';

        if (item.status === 'attended') {
          statusText = 'Attended';
          statusIcon = 'check_circle';
          statusClass = 'attended';
        } else if (item.status === 'absent') {
          statusText = 'Absent';
          statusIcon = 'cancel';
          statusClass = 'absent';
        } else if (item.status === 'cancelled') {
          statusText = 'Cancelled';
          statusIcon = 'block';
          statusClass = 'cancelled';
        }

        return `
          <div class="schedule-card" data-id="${item.id}">
            <div class="schedule-header">
              <div class="monogram-badge badge-40 ${sub.color || 'badge-cyan'}">${sub.code}</div>
              <div class="schedule-header-text">
                <div class="schedule-title">${sub.name}</div>
                <div class="schedule-time">${item.time}</div>
              </div>
            </div>
            <div class="schedule-action-bar">
              <div class="status-indicator ${statusClass}">
                <span class="material-symbols-outlined" style="font-size: 16px;">${statusIcon}</span>
                <span>${statusText}</span>
              </div>
              <div class="attendance-buttons">
                <button class="action-circle-btn btn-attended ${item.status === 'attended' ? 'active' : ''}" 
                        title="Mark Attended" data-action="attended" data-id="${item.id}">
                  <span class="material-symbols-outlined">check</span>
                </button>
                <button class="action-circle-btn btn-absent ${item.status === 'absent' ? 'active' : ''}" 
                        title="Mark Absent" data-action="absent" data-id="${item.id}">
                  <span class="material-symbols-outlined">close</span>
                </button>
                <button class="action-circle-btn btn-cancel ${item.status === 'cancelled' ? 'active' : ''}" 
                        title="Mark Cancelled / Off" data-action="cancelled" data-id="${item.id}">
                  <span class="material-symbols-outlined">block</span>
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    // Attach actions directly on the calendar view to mark attendance on that date!
    listContainer.querySelectorAll('.action-circle-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = btn.dataset.action;
        const id = btn.dataset.id;
        markClassStatusForDate(calendarSelectedDateKey, id, action);
      });
    });
  }

  // Render Subjects Screen
  function renderSubjects() {
    const listContainer = document.getElementById('config-subject-list');
    if (!listContainer) return;

    const query = subjectsSearchQuery.toLowerCase().trim();
    const filtered = appState.subjects.filter((s) => {
      return (
        s.name.toLowerCase().includes(query) ||
        s.code.toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      if (appState.subjects.length === 0) {
        listContainer.innerHTML = `
          <div style="text-align: center; padding: 48px 16px; background-color: var(--bg-card); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); color: var(--text-muted);">
            <span class="material-symbols-outlined" style="font-size: 36px; color: var(--text-muted); margin-bottom: 6px;">add_circle_outline</span>
            <div style="font-size: 15px; font-weight: 600; color: var(--text-primary);">No subjects configured</div>
            <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px;">
              Tap the + button below to add your first subject and weekly schedule.
            </div>
          </div>
        `;
      } else {
        listContainer.innerHTML = `
          <div style="text-align: center; padding: 32px 16px; color: var(--text-muted);">
            No subjects match "${subjectsSearchQuery}"
          </div>
        `;
      }
      return;
    }

    listContainer.innerHTML = filtered
      .map((sub) => {
        const chipsHtml = (sub.timetable && sub.timetable.length > 0)
          ? sub.timetable.map((t) => `<span class="time-chip">${t}</span>`).join('')
          : `<span style="font-size: 12px; color: var(--text-muted);">No timetable slots set</span>`;

        return `
          <div class="config-subject-card" data-id="${sub.id}">
            <div class="config-subject-header">
              <div class="config-subject-left">
                <div class="monogram-badge badge-40 ${sub.color || 'badge-cyan'}">${sub.code}</div>
                <div class="config-subject-name">${sub.name}</div>
              </div>
              <div class="config-actions">
                <button class="config-btn btn-cal" title="View Subject Calendar" data-id="${sub.id}">
                  <span class="material-symbols-outlined">calendar_month</span>
                </button>
                <button class="config-btn btn-edit" title="Edit Subject" data-id="${sub.id}">
                  <span class="material-symbols-outlined">edit</span>
                </button>
                <button class="config-btn btn-delete" title="Delete Subject" data-id="${sub.id}">
                  <span class="material-symbols-outlined">delete</span>
                </button>
              </div>
            </div>
            <div class="timetable-chips-wrap">${chipsHtml}</div>
          </div>
        `;
      })
      .join('');

    // Attach actions
    listContainer.querySelectorAll('.btn-cal').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSubjectCalendar(btn.dataset.id);
      });
    });

    listContainer.querySelectorAll('.btn-edit').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openSubjectModal(btn.dataset.id);
      });
    });

    listContainer.querySelectorAll('.btn-delete').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteSubject(btn.dataset.id);
      });
    });
  }

  // Navigation
  const NAV_TAB_ORDER = ['dashboard', 'today', 'subjects'];

  function switchTab(tabId) {
    const oldTab = currentTab;
    if (currentTab !== 'calendar') {
      previousTab = currentTab;
    }
    currentTab = tabId;

    const headerTitle = document.getElementById('header-title');
    const headerAction = document.getElementById('header-calendar-btn');
    const headerBack = document.getElementById('header-back-btn');

    if (tabId === 'dashboard') {
      headerTitle.textContent = 'Dashboard';
      headerAction.classList.remove('active');
      if (headerBack) headerBack.style.display = 'none';
      calendarSubjectFilter = null;
    } else if (tabId === 'today') {
      headerTitle.textContent = "Today's Schedule";
      headerAction.classList.remove('active');
      if (headerBack) headerBack.style.display = 'none';
      calendarSubjectFilter = null;
      renderToday();
    } else if (tabId === 'subjects') {
      headerTitle.textContent = 'Subjects';
      headerAction.classList.remove('active');
      if (headerBack) headerBack.style.display = 'none';
      calendarSubjectFilter = null;
    } else if (tabId === 'calendar') {
      headerAction.classList.add('active');
      if (headerBack) headerBack.style.display = 'flex';
      renderCalendar();
    }

    document.querySelectorAll('.screen-view').forEach((s) => {
      s.classList.remove('active', 'slide-from-right', 'slide-from-left');
    });

    const activeScreen = document.getElementById(`screen-${tabId}`);
    if (activeScreen) {
      const oldIdx = NAV_TAB_ORDER.indexOf(oldTab);
      const newIdx = NAV_TAB_ORDER.indexOf(tabId);
      if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
        activeScreen.classList.add(newIdx > oldIdx ? 'slide-from-right' : 'slide-from-left');
      }
      activeScreen.classList.add('active');
    }

    document.querySelectorAll('.nav-pill-item').forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.tab === tabId);
    });

    const fab = document.getElementById('fab-add-subject');
    if (fab) {
      fab.style.display = tabId === 'subjects' ? 'flex' : 'none';
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // Modal Per-Day Weekly Schedule Rendering
  function renderModalWeeklySchedule() {
    const container = document.getElementById('modal-weekly-schedule');
    if (!container) return;

    container.innerHTML = WEEKDAYS.map(({ key, label }) => {
      const slots = modalWeeklySchedule[key] || [];
      const isActive = slots.length > 0;

      const slotsHtml = isActive
        ? `<div class="day-slots-container">
            ${slots
              .map(
                (slot, idx) => `
              <div class="day-slot-row">
                <input type="time" class="time-input slot-start-input" value="${slot.start}" data-day="${key}" data-idx="${idx}" aria-label="${label} Start Time">
                <span style="color: var(--text-muted); font-size: 11px;">to</span>
                <input type="time" class="time-input slot-end-input" value="${slot.end}" data-day="${key}" data-idx="${idx}" aria-label="${label} End Time">
                <button type="button" class="slot-remove-btn" data-day="${key}" data-idx="${idx}" title="Remove time slot">&times;</button>
              </div>
            `
              )
              .join('')}
          </div>`
        : '';

      return `
        <div class="day-schedule-card ${isActive ? 'active' : ''}" data-day="${key}">
          <div class="day-schedule-header">
            <button type="button" class="day-toggle-btn" data-day="${key}">
              <span class="day-check-dot">
                <span class="material-symbols-outlined" style="font-size: 13px; font-weight: 700;">check</span>
              </span>
              <span>${label}</span>
            </button>
            ${
              isActive
                ? `<button type="button" class="day-add-extra-btn" data-day="${key}" title="Add another time slot on ${label}">
                    <span class="material-symbols-outlined" style="font-size: 14px;">add</span> Slot
                   </button>`
                : `<span style="font-size: 11px; color: var(--text-muted);">Off</span>`
            }
          </div>
          ${slotsHtml}
        </div>
      `;
    }).join('');

    // Day toggle buttons
    container.querySelectorAll('.day-toggle-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const day = btn.dataset.day;
        if (!modalWeeklySchedule[day]) modalWeeklySchedule[day] = [];
        if (modalWeeklySchedule[day].length > 0) {
          modalWeeklySchedule[day] = [];
        } else {
          modalWeeklySchedule[day] = [{ start: '08:30', end: '09:25' }];
        }
        renderModalWeeklySchedule();
      });
    });

    // Add extra slot on same day
    container.querySelectorAll('.day-add-extra-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const day = btn.dataset.day;
        if (!modalWeeklySchedule[day]) modalWeeklySchedule[day] = [];
        modalWeeklySchedule[day].push({ start: '10:40', end: '11:35' });
        renderModalWeeklySchedule();
      });
    });

    // Remove individual slot
    container.querySelectorAll('.slot-remove-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const day = btn.dataset.day;
        const idx = parseInt(btn.dataset.idx, 10);
        if (modalWeeklySchedule[day]) {
          modalWeeklySchedule[day].splice(idx, 1);
          renderModalWeeklySchedule();
        }
      });
    });

    // Update start/end time inline without re-rendering
    container.querySelectorAll('.slot-start-input').forEach((input) => {
      input.addEventListener('change', (e) => {
        const day = input.dataset.day;
        const idx = parseInt(input.dataset.idx, 10);
        if (modalWeeklySchedule[day] && modalWeeklySchedule[day][idx]) {
          modalWeeklySchedule[day][idx].start = e.target.value;
        }
      });
    });

    container.querySelectorAll('.slot-end-input').forEach((input) => {
      input.addEventListener('change', (e) => {
        const day = input.dataset.day;
        const idx = parseInt(input.dataset.idx, 10);
        if (modalWeeklySchedule[day] && modalWeeklySchedule[day][idx]) {
          modalWeeklySchedule[day][idx].end = e.target.value;
        }
      });
    });
  }

  function parseTimetableToWeeklySchedule(timetableArr) {
    const schedule = {};
    WEEKDAYS.forEach(({ key }) => {
      schedule[key] = [];
    });

    (timetableArr || []).forEach((slotStr) => {
      const colonIdx = slotStr.indexOf(':');
      if (colonIdx > 0) {
        const dayRaw = slotStr.substring(0, colonIdx).trim();
        const timeRaw = slotStr.substring(colonIdx + 1).trim();
        const matchedDay = WEEKDAYS.find((w) => w.key.toLowerCase() === dayRaw.toLowerCase());
        if (matchedDay) {
          const timeParts = timeRaw.split(/[–\-]/).map((t) => t.trim());
          const start = (timeParts[0] || '08:30').padStart(5, '0');
          const end = (timeParts[1] || '09:25').padStart(5, '0');
          schedule[matchedDay.key].push({ start, end });
        }
      }
    });

    return schedule;
  }

  const BADGE_PALETTE = [
    'badge-cyan',
    'badge-blue',
    'badge-emerald',
    'badge-rose',
    'badge-violet',
    'badge-amber',
    'badge-neutral'
  ];

  function assignNextBadgeColor() {
    const counts = {};
    BADGE_PALETTE.forEach((c) => { counts[c] = 0; });
    appState.subjects.forEach((s) => {
      if (s.color && counts[s.color] !== undefined) {
        counts[s.color] += 1;
      }
    });
    let bestColor = BADGE_PALETTE[0];
    let minCount = Infinity;
    BADGE_PALETTE.forEach((c) => {
      if (counts[c] < minCount) {
        minCount = counts[c];
        bestColor = c;
      }
    });
    return bestColor;
  }

  // Modal Handling
  function openSubjectModal(subjectId = null) {
    editingSubjectId = subjectId;
    const modal = document.getElementById('subject-modal');
    const title = document.getElementById('modal-title');
    const nameInput = document.getElementById('input-subject-name');
    const codePreview = document.getElementById('preview-subject-code');
    const targetInput = document.getElementById('input-subject-target');

    if (subjectId) {
      const sub = appState.subjects.find((s) => s.id === subjectId);
      if (!sub) return;
      title.textContent = 'Edit Subject';
      nameInput.value = sub.name;
      codePreview.textContent = sub.code || generateSubjectCode(sub.name);
      targetInput.value = sub.target || 75;
      modalWeeklySchedule = parseTimetableToWeeklySchedule(sub.timetable);
    } else {
      title.textContent = 'Add Subject';
      nameInput.value = '';
      codePreview.textContent = 'SUB';
      targetInput.value = '75';
      modalWeeklySchedule = parseTimetableToWeeklySchedule([]);
    }

    renderModalWeeklySchedule();
    modal.classList.add('open');
  }

  function closeSubjectModal() {
    const modal = document.getElementById('subject-modal');
    modal.classList.remove('open');
    editingSubjectId = null;
    modalWeeklySchedule = {};
  }

  function saveSubjectFromModal() {
    const nameInput = document.getElementById('input-subject-name');
    const targetInput = document.getElementById('input-subject-target');

    const name = nameInput.value.trim();
    const target = parseInt(targetInput.value, 10) || 75;
    const code = generateSubjectCode(name);

    // Collect slots from each day with its own custom timings
    const timetable = [];
    WEEKDAYS.forEach(({ key }) => {
      const slots = modalWeeklySchedule[key] || [];
      slots.forEach((slot) => {
        if (slot.start && slot.end) {
          timetable.push(`${key}: ${slot.start} – ${slot.end}`);
        }
      });
    });

    if (!name) {
      showToast('Please enter a subject name');
      return;
    }

    if (editingSubjectId) {
      const sub = appState.subjects.find((s) => s.id === editingSubjectId);
      if (sub) {
        sub.name = name;
        sub.code = code;
        sub.target = target;
        sub.timetable = timetable;
        if (!sub.color) sub.color = assignNextBadgeColor();
        showToast('Subject updated');
      }
    } else {
      const newSubject = {
        id: 'sub_' + Date.now(),
        code,
        name,
        color: assignNextBadgeColor(),
        held: 0,
        attended: 0,
        bunked: 0,
        target,
        timetable
      };
      appState.subjects.push(newSubject);
      showToast('Subject created');
    }

    saveState();
    closeSubjectModal();
    renderDashboard();
    renderSubjects();
    renderToday();
  }

  function deleteSubject(subjectId) {
    const sub = appState.subjects.find((s) => s.id === subjectId);
    if (!sub) return;
    if (confirm(`Delete ${sub.name} (${sub.code})?`)) {
      appState.subjects = appState.subjects.filter((s) => s.id !== subjectId);
      saveState();
      renderDashboard();
      renderSubjects();
      renderToday();
      showToast('Subject deleted');
    }
  }

  // Setup Event Handlers
  function setupEvents() {
    // Nav Pills
    document.querySelectorAll('.nav-pill-item').forEach((pill) => {
      pill.addEventListener('click', () => {
        switchTab(pill.dataset.tab);
      });
    });

    // Calendar Header Button opens General Calendar
    const calBtn = document.getElementById('header-calendar-btn');
    if (calBtn) {
      calBtn.addEventListener('click', () => {
        if (currentTab === 'calendar' && !calendarSubjectFilter) {
          switchTab(previousTab || 'dashboard');
        } else {
          openGeneralCalendar();
        }
      });
    }

    // Header Back button
    const backBtn = document.getElementById('header-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', () => {
        switchTab(previousTab || 'dashboard');
      });
    }

    // Calendar Clear Filter Button
    const btnClearFilter = document.getElementById('btn-clear-subject-filter');
    if (btnClearFilter) {
      btnClearFilter.addEventListener('click', () => {
        calendarSubjectFilter = null;
        renderCalendar();
      });
    }

    // Calendar Month Navigation
    const btnPrevMonth = document.getElementById('btn-prev-month');
    if (btnPrevMonth) {
      btnPrevMonth.addEventListener('click', () => {
        calendarViewDate.setMonth(calendarViewDate.getMonth() - 1);
        renderCalendar();
      });
    }

    const btnNextMonth = document.getElementById('btn-next-month');
    if (btnNextMonth) {
      btnNextMonth.addEventListener('click', () => {
        calendarViewDate.setMonth(calendarViewDate.getMonth() + 1);
        renderCalendar();
      });
    }

    const btnTodayJump = document.getElementById('btn-today-jump');
    if (btnTodayJump) {
      btnTodayJump.addEventListener('click', () => {
        calendarViewDate = new Date();
        calendarSelectedDateKey = getTodayDateKey();
        renderCalendar();
      });
    }

    // Dashboard Search
    const dashSearch = document.getElementById('dashboard-search-input');
    if (dashSearch) {
      dashSearch.addEventListener('input', (e) => {
        dashboardSearchQuery = e.target.value;
        renderDashboard();
      });
    }

    // Subjects Search
    const subSearch = document.getElementById('subjects-search-input');
    if (subSearch) {
      subSearch.addEventListener('input', (e) => {
        subjectsSearchQuery = e.target.value;
        renderSubjects();
      });
    }

    // Today Quick Actions
    const btnHoliday = document.getElementById('btn-holiday');
    if (btnHoliday) {
      btnHoliday.addEventListener('click', () => {
        const classes = getClassesForToday();
        classes.forEach((c) => markClassStatus(c.id, 'cancelled'));
        showToast('Marked all today classes as Holiday');
      });
    }

    const btnSkipDay = document.getElementById('btn-skip-day');
    if (btnSkipDay) {
      btnSkipDay.addEventListener('click', () => {
        const classes = getClassesForToday();
        classes.forEach((c) => markClassStatus(c.id, 'absent'));
        showToast('Marked all today classes as Absent');
      });
    }

    const btnPresent = document.getElementById('btn-present');
    if (btnPresent) {
      btnPresent.addEventListener('click', () => {
        const classes = getClassesForToday();
        classes.forEach((c) => markClassStatus(c.id, 'attended'));
        showToast('Marked all today classes as Present');
      });
    }

    // FAB Add Subject
    const fab = document.getElementById('fab-add-subject');
    if (fab) {
      fab.addEventListener('click', () => {
        openSubjectModal();
      });
    }

    // Live preview of auto-generated monogram code
    const nameInput = document.getElementById('input-subject-name');
    const codePreview = document.getElementById('preview-subject-code');
    if (nameInput && codePreview) {
      nameInput.addEventListener('input', () => {
        codePreview.textContent = generateSubjectCode(nameInput.value);
      });
    }

    // Modal controls
    document.getElementById('modal-close-btn').addEventListener('click', closeSubjectModal);
    document.getElementById('modal-cancel-btn').addEventListener('click', closeSubjectModal);
    document.getElementById('modal-save-btn').addEventListener('click', saveSubjectFromModal);

    // Close modal on background click
    const modalOverlay = document.getElementById('subject-modal');
    modalOverlay.addEventListener('click', (e) => {
      if (e.target === modalOverlay) closeSubjectModal();
    });

    // Settings Sidebar Drawer & Controls
    const headerSettingsBtn = document.getElementById('header-settings-btn');
    if (headerSettingsBtn) {
      headerSettingsBtn.addEventListener('click', openSettingsDrawer);
    }

    const settingsCloseBtn = document.getElementById('settings-close-btn');
    if (settingsCloseBtn) settingsCloseBtn.addEventListener('click', closeSettingsDrawer);

    const settingsOverlay = document.getElementById('settings-drawer-overlay');
    if (settingsOverlay) {
      settingsOverlay.addEventListener('click', (e) => {
        if (e.target === settingsOverlay) closeSettingsDrawer();
      });
    }

    // Google Sign-In & Drive Sync Controls
    const btnGoogleSignIn = document.getElementById('btn-google-signin');
    if (btnGoogleSignIn) {
      btnGoogleSignIn.addEventListener('click', signInWithGoogle);
    }

    const btnGoogleSignOut = document.getElementById('btn-google-signout');
    if (btnGoogleSignOut) {
      btnGoogleSignOut.addEventListener('click', signOutGoogle);
    }

    const btnDriveSyncNow = document.getElementById('btn-drive-sync-now');
    if (btnDriveSyncNow) {
      btnDriveSyncNow.addEventListener('click', () => autoSyncWhenOnline(true));
    }

    const btnDriveDelete = document.getElementById('btn-drive-delete');
    if (btnDriveDelete) {
      btnDriveDelete.addEventListener('click', deleteDataFromGoogleDrive);
    }

    // Sync Mismatch Human Review Modal Controls
    const conflictCloseBtn = document.getElementById('conflict-close-btn');
    if (conflictCloseBtn) conflictCloseBtn.addEventListener('click', closeSyncConflictModal);

    const btnUseDrive = document.getElementById('btn-conflict-use-drive');
    if (btnUseDrive) {
      btnUseDrive.addEventListener('click', () => {
        if (!pendingConflictRemoteData) {
          closeSyncConflictModal();
          return;
        }
        const currentDriveCfg = appState.settings.googleDrive;
        appState = normalizeState(pendingConflictRemoteData);
        appState.settings.googleDrive = currentDriveCfg;
        appState.settings.googleDrive.lastSynced = Date.now();
        appState.settings.googleDrive.lastSyncedHash = computeDataHash(appState);
        appState.settings.googleDrive.pendingSync = false;
        saveState(true);
        renderDashboard();
        renderToday();
        renderSubjects();
        if (currentTab === 'calendar') renderCalendar();
        updateSettingsDriveUI();
        closeSyncConflictModal();
        showToast('Restored data from Google Drive');
      });
    }

    const btnKeepLocal = document.getElementById('btn-conflict-keep-local');
    if (btnKeepLocal) {
      btnKeepLocal.addEventListener('click', async () => {
        closeSyncConflictModal();
        await saveToGoogleDrive(true);
      });
    }

    // Notification Controls (inside Settings Sidebar)
    const notifyEnabledToggle = document.getElementById('input-notify-enabled');
    if (notifyEnabledToggle) {
      notifyEnabledToggle.addEventListener('change', async (e) => {
        await handleNotificationToggle(e.target.checked);
      });
    }

    const notifyTimingSelect = document.getElementById('input-notify-timing');
    if (notifyTimingSelect) {
      notifyTimingSelect.addEventListener('change', (e) => {
        appState.settings.notifications.timing = e.target.value;
        updateNotificationUI();
        saveState();
        checkScheduledNotifications();
        showToast('Reminder mode updated');
      });
    }

    const notifyBeforeInput = document.getElementById('input-notify-before-mins');
    if (notifyBeforeInput) {
      notifyBeforeInput.addEventListener('change', (e) => {
        const val = Math.max(0, Math.min(120, parseInt(e.target.value, 10) || 0));
        e.target.value = val;
        appState.settings.notifications.beforeMinutes = val;
        saveState();
        checkScheduledNotifications();
        showToast(`Reminder set to ${val} min before class`);
      });
    }

    const notifyAfterInput = document.getElementById('input-notify-after-mins');
    if (notifyAfterInput) {
      notifyAfterInput.addEventListener('change', (e) => {
        const val = Math.max(0, Math.min(120, parseInt(e.target.value, 10) || 0));
        e.target.value = val;
        appState.settings.notifications.afterMinutes = val;
        saveState();
        checkScheduledNotifications();
        showToast(`Reminder set to ${val} min after class`);
      });
    }

    const btnTestNotify = document.getElementById('btn-test-notification');
    if (btnTestNotify) {
      btnTestNotify.addEventListener('click', async () => {
        await sendTestNotification();
      });
    }

    // Listen for Service Worker notification action clicks
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        const msg = event.data;
        if (msg && msg.type === 'NOTIFICATION_ATTENDANCE_ACTION') {
          if (msg.dateKey && msg.slotId && msg.action) {
            markClassStatusForDate(msg.dateKey, msg.slotId, msg.action);
          }
        }
      });
    }

    // Auto-sync with Google Drive when coming back online
    window.addEventListener('online', () => {
      autoSyncWhenOnline(false);
    });

    // Re-check reminders & Drive sync when app returns to foreground
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkScheduledNotifications();
        if (navigator.onLine) {
          autoSyncWhenOnline(false);
        }
      }
    });

    // PWA Install Prompt handling
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      console.log('PWA beforeinstallprompt captured.');
    });

    setupSwipeNavigation();
  }

  // Horizontal Swipe Navigation between Dashboard <-> Today <-> Subjects
  function setupSwipeNavigation() {
    const appEl = document.getElementById('app');
    if (!appEl) return;

    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartTime = 0;

    appEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;

        // Ignore swipes when a modal or settings drawer is open
        const modalOpen = document.getElementById('subject-modal')?.classList.contains('open');
        const drawerOpen = document.getElementById('settings-drawer-overlay')?.classList.contains('open');
        if (modalOpen || drawerOpen) {
          touchStartTime = 0;
          return;
        }

        // Ignore swipes starting inside text inputs/selects
        const tag = e.target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
          touchStartTime = 0;
          return;
        }

        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchStartTime = Date.now();
      },
      { passive: true }
    );

    appEl.addEventListener(
      'touchend',
      (e) => {
        if (!touchStartTime || e.changedTouches.length !== 1) return;

        const elapsed = Date.now() - touchStartTime;
        touchStartTime = 0;
        if (elapsed > 600) return;

        const deltaX = e.changedTouches[0].clientX - touchStartX;
        const deltaY = e.changedTouches[0].clientY - touchStartY;

        // Require clear horizontal swipe dominance
        if (Math.abs(deltaX) < 55 || Math.abs(deltaX) < Math.abs(deltaY) * 1.5) {
          return;
        }

        if (currentTab === 'calendar') {
          if (deltaX > 65) {
            switchTab(previousTab || 'today');
          }
          return;
        }

        const currentIdx = NAV_TAB_ORDER.indexOf(currentTab);
        if (currentIdx === -1) return;

        if (deltaX < 0 && currentIdx < NAV_TAB_ORDER.length - 1) {
          // Swipe left -> Next tab
          switchTab(NAV_TAB_ORDER[currentIdx + 1]);
        } else if (deltaX > 0 && currentIdx > 0) {
          // Swipe right -> Previous tab
          switchTab(NAV_TAB_ORDER[currentIdx - 1]);
        }
      },
      { passive: true }
    );
  }

  // ==========================================================================
  // Notification System (Local PWA Reminders & Actionable Alerts)
  // ==========================================================================
  let notifyIntervalId = null;

  function getSentNotificationsMap() {
    try {
      return JSON.parse(sessionStorage.getItem('attendee_sent_notifications') || '{}');
    } catch {
      return {};
    }
  }

  function markNotificationSent(key) {
    try {
      const map = getSentNotificationsMap();
      map[key] = true;
      sessionStorage.setItem('attendee_sent_notifications', JSON.stringify(map));
    } catch {
      // ignore
    }
  }

  // ==========================================================================
  // Settings Sidebar Drawer & Google Drive Sync
  // ==========================================================================
  const GOOGLE_DRIVE_FILE_NAME = 'attendee_backup.json';
  const GOOGLE_SCOPES = 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';
  let googleAccessToken = sessionStorage.getItem('attendee_google_token') || null;
  let driveSyncTimeout = null;
  let cachedDriveFileId = null;

  function openSettingsDrawer() {
    updateSettingsDriveUI();
    updateNotificationUI();
    const overlay = document.getElementById('settings-drawer-overlay');
    if (overlay) overlay.classList.add('open');
  }

  function closeSettingsDrawer() {
    const overlay = document.getElementById('settings-drawer-overlay');
    if (overlay) overlay.classList.remove('open');
  }

  function updateSettingsDriveUI() {
    const driveCfg = appState.settings.googleDrive || {};
    const user = driveCfg.user;
    const signedInView = document.getElementById('drive-signed-in-view');
    const signedOutView = document.getElementById('drive-signed-out-view');

    if (user && user.name) {
      if (signedInView) signedInView.style.display = 'flex';
      if (signedInView) signedInView.style.flexDirection = 'column';
      if (signedInView) signedInView.style.gap = '12px';
      if (signedOutView) signedOutView.style.display = 'none';

      const nameEl = document.getElementById('drive-user-name');
      const emailEl = document.getElementById('drive-user-email');
      const avatarEl = document.getElementById('drive-user-avatar');
      const initialEl = document.getElementById('drive-user-initial');
      const statusEl = document.getElementById('drive-sync-status');

      if (nameEl) nameEl.textContent = user.name;
      if (emailEl) emailEl.textContent = user.email || '';

      if (avatarEl && initialEl) {
        if (user.picture) {
          avatarEl.src = user.picture;
          avatarEl.style.display = 'block';
          initialEl.style.display = 'none';
        } else {
          avatarEl.style.display = 'none';
          initialEl.style.display = 'flex';
          initialEl.textContent = user.name.charAt(0).toUpperCase();
        }
      }

      if (statusEl) {
        if (!googleAccessToken) {
          statusEl.textContent = 'Session expired — tap Sync to reconnect';
          statusEl.style.color = 'var(--status-warning)';
        } else if (driveCfg.lastSynced) {
          const dt = new Date(driveCfg.lastSynced);
          statusEl.textContent = `Saved to Drive at ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
          statusEl.style.color = 'var(--status-success)';
        } else {
          statusEl.textContent = 'Connected to Google Drive';
          statusEl.style.color = 'var(--status-success)';
        }
      }
    } else {
      if (signedInView) signedInView.style.display = 'none';
      if (signedOutView) signedOutView.style.display = 'flex';
      if (signedOutView) signedOutView.style.flexDirection = 'column';
      if (signedOutView) signedOutView.style.gap = '10px';
    }
  }

  function requestGoogleToken(promptMode = 'select_account') {
    return new Promise((resolve, reject) => {
      let clientId = GOOGLE_CLIENT_ID || (appState.settings.googleDrive && appState.settings.googleDrive.clientId) || '';

      if (!clientId) {
        const entered = window.prompt(
          'One-time Developer Setup:\nEnter your Google Cloud OAuth Web Client ID (e.g. xxx.apps.googleusercontent.com) to enable Google Sign-In & Drive backup:'
        );
        if (!entered || !entered.trim()) {
          reject(new Error('MISSING_CLIENT_ID'));
          return;
        }
        clientId = entered.trim();
      }

      appState.settings.googleDrive.clientId = clientId;
      saveState(true);

      if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        reject(new Error('GIS_NOT_LOADED'));
        return;
      }

      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_SCOPES,
        callback: (resp) => {
          if (resp.error) {
            reject(new Error(resp.error));
            return;
          }
          googleAccessToken = resp.access_token;
          sessionStorage.setItem('attendee_google_token', googleAccessToken);
          resolve(googleAccessToken);
        }
      });

      tokenClient.requestAccessToken({ prompt: promptMode });
    });
  }

  async function signInWithGoogle() {
    try {
      const token = await requestGoogleToken('select_account');
      const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!userRes.ok) throw new Error('Failed to fetch Google user profile');
      const profile = await userRes.json();

      appState.settings.googleDrive.user = {
        name: profile.name || profile.given_name || 'Google User',
        email: profile.email || '',
        picture: profile.picture || ''
      };

      await syncWithGoogleDriveOnSignIn();
      updateSettingsDriveUI();
      showToast(`Signed in as ${appState.settings.googleDrive.user.name}`);
    } catch (err) {
      if (err.message === 'MISSING_CLIENT_ID') {
        showToast('Google Client ID is required for Drive Sign-In');
      } else if (err.message === 'GIS_NOT_LOADED') {
        showToast('Google Sign-In requires an internet connection');
      } else {
        console.warn('Google Sign-In failed:', err);
        showToast('Google Sign-In cancelled or failed');
      }
    }
  }

  function signOutGoogle() {
    if (googleAccessToken && window.google?.accounts?.oauth2) {
      try {
        window.google.accounts.oauth2.revoke(googleAccessToken);
      } catch {
        // ignore
      }
    }
    googleAccessToken = null;
    cachedDriveFileId = null;
    sessionStorage.removeItem('attendee_google_token');
    appState.settings.googleDrive.user = null;
    appState.settings.googleDrive.lastSynced = null;
    saveState(true);
    updateSettingsDriveUI();
    showToast('Signed out of Google');
  }

  let pendingConflictRemoteData = null;

  function computeDataHash(data) {
    const clean = {
      subjects: (data.subjects || []).map((s) => ({
        id: s.id,
        name: s.name,
        code: s.code,
        held: s.held || 0,
        attended: s.attended || 0,
        bunked: s.bunked || 0,
        target: s.target || 75,
        timetable: s.timetable || []
      })),
      attendanceRecords: data.attendanceRecords || {}
    };
    return JSON.stringify(clean);
  }

  function detectDataDifferences(localState, remoteData) {
    const diffs = [];
    const localSubs = localState.subjects || [];
    const remoteSubs = remoteData.subjects || [];

    const localMap = new Map(localSubs.map((s) => [s.id, s]));
    const remoteMap = new Map(remoteSubs.map((s) => [s.id, s]));

    localSubs.forEach((ls) => {
      const rs = remoteMap.get(ls.id);
      if (!rs) {
        diffs.push(`<strong>Added on this device:</strong> ${ls.name} (${ls.attended}/${ls.held})`);
      } else {
        if (ls.attended !== rs.attended || ls.held !== rs.held || ls.bunked !== rs.bunked) {
          diffs.push(`<strong>${ls.name}:</strong> This Device ${ls.attended}/${ls.held} vs Drive ${rs.attended}/${rs.held}`);
        } else if (ls.name !== rs.name || JSON.stringify(ls.timetable || []) !== JSON.stringify(rs.timetable || [])) {
          diffs.push(`<strong>${ls.name}:</strong> Timetable or details differ`);
        }
      }
    });

    remoteSubs.forEach((rs) => {
      if (!localMap.has(rs.id)) {
        diffs.push(`<strong>Only in Google Drive:</strong> ${rs.name} (${rs.attended}/${rs.held})`);
      }
    });

    // Check attendance record mismatches across dates
    const localRecs = localState.attendanceRecords || {};
    const remoteRecs = remoteData.attendanceRecords || {};
    const allDates = new Set([...Object.keys(localRecs), ...Object.keys(remoteRecs)]);

    allDates.forEach((dateKey) => {
      const ld = localRecs[dateKey] || {};
      const rd = remoteRecs[dateKey] || {};
      const allSlots = new Set([...Object.keys(ld), ...Object.keys(rd)]);
      allSlots.forEach((slotId) => {
        const lv = ld[slotId] || 'pending';
        const rv = rd[slotId] || 'pending';
        if (lv !== rv) {
          const subId = slotId.split('__')[0];
          const sub = localMap.get(subId) || remoteMap.get(subId);
          const subLabel = sub ? sub.code : subId;
          diffs.push(`<strong>${dateKey} (${subLabel}):</strong> Device '${lv}' vs Drive '${rv}'`);
        }
      });
    });

    return diffs;
  }

  function openSyncConflictModal(remoteData, remoteMeta, diffs) {
    pendingConflictRemoteData = remoteData;

    const localSummary = document.getElementById('conflict-local-summary');
    const remoteSummary = document.getElementById('conflict-remote-summary');
    const localTime = document.getElementById('conflict-local-time');
    const remoteTime = document.getElementById('conflict-remote-time');
    const diffList = document.getElementById('conflict-diff-list');

    const localCount = (appState.subjects || []).length;
    const remoteCount = (remoteData.subjects || []).length;

    if (localSummary) localSummary.textContent = `${localCount} ${localCount === 1 ? 'subject' : 'subjects'}`;
    if (remoteSummary) remoteSummary.textContent = `${remoteCount} ${remoteCount === 1 ? 'subject' : 'subjects'}`;

    if (localTime) {
      localTime.textContent = appState.lastModified
        ? `Updated ${new Date(appState.lastModified).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
        : 'Current device';
    }
    if (remoteTime) {
      const rTs = remoteData.lastModified || (remoteMeta && remoteMeta.modifiedTime);
      remoteTime.textContent = rTs
        ? `Saved ${new Date(rTs).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
        : 'Previous Drive backup';
    }

    if (diffList) {
      diffList.innerHTML = diffs.map((d) => `<div class="conflict-diff-item">${d}</div>`).join('');
    }

    const modal = document.getElementById('sync-conflict-modal');
    if (modal) modal.classList.add('open');
  }

  function closeSyncConflictModal() {
    const modal = document.getElementById('sync-conflict-modal');
    if (modal) modal.classList.remove('open');
    pendingConflictRemoteData = null;
  }

  async function findDriveBackupMeta() {
    if (!googleAccessToken) return null;

    const query = encodeURIComponent(`name='${GOOGLE_DRIVE_FILE_NAME}' and trashed=false`);
    const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${googleAccessToken}` }
    });

    if (res.status === 401) {
      googleAccessToken = null;
      sessionStorage.removeItem('attendee_google_token');
      updateSettingsDriveUI();
      throw new Error('TOKEN_EXPIRED');
    }

    if (!res.ok) throw new Error('Failed to query Google Drive');
    const data = await res.json();
    if (data.files && data.files.length > 0) {
      cachedDriveFileId = data.files[0].id;
      return data.files[0];
    }
    return null;
  }

  async function findDriveBackupFileId() {
    if (cachedDriveFileId) return cachedDriveFileId;
    const meta = await findDriveBackupMeta();
    return meta ? meta.id : null;
  }

  async function autoSyncWhenOnline(forceManual = false) {
    if (!navigator.onLine) return;
    if (!appState.settings.googleDrive?.user) return;
    if (!googleAccessToken) {
      if (forceManual) {
        try {
          await requestGoogleToken('');
        } catch {
          return;
        }
      } else {
        return;
      }
    }

    try {
      const meta = await findDriveBackupMeta();
      if (!meta) {
        await saveToGoogleDrive(forceManual);
        return;
      }

      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${meta.id}?alt=media`, {
        headers: { Authorization: `Bearer ${googleAccessToken}` }
      });
      if (!res.ok) throw new Error('Failed to download Drive backup');

      const remoteData = await res.json();
      const diffs = detectDataDifferences(appState, remoteData);

      if (diffs.length === 0) {
        // Identical — clear pendingSync and mark synced
        appState.settings.googleDrive.lastSynced = Date.now();
        appState.settings.googleDrive.lastSyncedHash = computeDataHash(appState);
        appState.settings.googleDrive.pendingSync = false;
        saveState(true);
        updateSettingsDriveUI();
        if (forceManual) showToast('Already in sync with Google Drive');
        return;
      }

      const localEmpty =
        (appState.subjects || []).length === 0 &&
        Object.keys(appState.attendanceRecords || {}).length === 0;

      if (localEmpty && (remoteData.subjects || []).length > 0) {
        // Local is empty — restore Drive backup automatically
        const currentDriveCfg = appState.settings.googleDrive;
        appState = normalizeState(remoteData);
        appState.settings.googleDrive = currentDriveCfg;
        appState.settings.googleDrive.lastSynced = Date.now();
        appState.settings.googleDrive.lastSyncedHash = computeDataHash(appState);
        appState.settings.googleDrive.pendingSync = false;
        saveState(true);
        renderDashboard();
        renderToday();
        renderSubjects();
        if (currentTab === 'calendar') renderCalendar();
        updateSettingsDriveUI();
        showToast('Restored your data from Google Drive');
        return;
      }

      const remoteHash = computeDataHash(remoteData);
      const lastSyncedHash = appState.settings.googleDrive.lastSyncedHash;

      if (appState.settings.googleDrive.pendingSync && lastSyncedHash && lastSyncedHash === remoteHash) {
        // Remote hasn't changed since last sync — upload local offline changes automatically
        await saveToGoogleDrive(forceManual);
        return;
      }

      // Mismatch found between current device data and Drive data -> ask human to review!
      openSyncConflictModal(remoteData, meta, diffs);
    } catch (err) {
      console.warn('Auto-sync check failed:', err);
      if (forceManual) showToast('Failed to sync with Google Drive');
    }
  }

  async function syncWithGoogleDriveOnSignIn() {
    await autoSyncWhenOnline(false);
  }

  function scheduleGoogleDriveSync() {
    if (!navigator.onLine || !googleAccessToken || !appState.settings.googleDrive?.user) return;
    if (driveSyncTimeout) clearTimeout(driveSyncTimeout);
    driveSyncTimeout = setTimeout(() => {
      saveToGoogleDrive(false);
    }, 1200);
  }

  async function saveToGoogleDrive(manual = false) {
    if (!appState.settings.googleDrive?.user) return;
    if (!navigator.onLine) {
      if (manual) showToast('You are offline — will sync automatically when online');
      return;
    }

    try {
      if (!googleAccessToken) {
        if (manual) {
          await requestGoogleToken('');
        } else {
          return;
        }
      }

      const existingId = await findDriveBackupFileId();
      const payload = JSON.stringify({
        subjects: appState.subjects,
        attendanceRecords: appState.attendanceRecords,
        lastModified: appState.lastModified || Date.now(),
        settings: {
          defaultTarget: appState.settings.defaultTarget,
          theme: appState.settings.theme,
          notifications: appState.settings.notifications
        }
      });

      const boundary = 'attendee_drive_boundary';
      const metadata = existingId
        ? { name: GOOGLE_DRIVE_FILE_NAME }
        : { name: GOOGLE_DRIVE_FILE_NAME, parents: ['appDataFolder'] };

      const multipartBody =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
        JSON.stringify(metadata) +
        `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
        payload +
        `\r\n--${boundary}--`;

      const uploadUrl = existingId
        ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
        : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart`;

      const res = await fetch(uploadUrl, {
        method: existingId ? 'PATCH' : 'POST',
        headers: {
          Authorization: `Bearer ${googleAccessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`
        },
        body: multipartBody
      });

      if (!res.ok) throw new Error('Drive upload failed');
      const result = await res.json();
      if (result.id) cachedDriveFileId = result.id;

      appState.settings.googleDrive.lastSynced = Date.now();
      appState.settings.googleDrive.lastSyncedHash = computeDataHash(appState);
      appState.settings.googleDrive.pendingSync = false;
      saveState(true);
      updateSettingsDriveUI();
      if (manual) showToast('Saved to Google Drive');
    } catch (err) {
      console.warn('Google Drive sync failed:', err);
      if (manual) showToast('Failed to sync to Google Drive');
    }
  }

  async function deleteDataFromGoogleDrive() {
    if (!confirm('Delete all your backed-up Attendee data from Google Drive? (Local data on this device will remain.)')) {
      return;
    }

    try {
      if (!googleAccessToken) {
        await requestGoogleToken('');
      }

      const fileId = await findDriveBackupFileId();
      if (!fileId) {
        appState.settings.googleDrive.lastSynced = null;
        appState.settings.googleDrive.lastSyncedHash = null;
        saveState(true);
        updateSettingsDriveUI();
        showToast('No backup data found on Google Drive');
        return;
      }

      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${googleAccessToken}` }
      });

      if (!res.ok && res.status !== 404) {
        throw new Error('Failed to delete file from Drive');
      }

      cachedDriveFileId = null;
      appState.settings.googleDrive.lastSynced = null;
      appState.settings.googleDrive.lastSyncedHash = null;
      saveState(true);
      updateSettingsDriveUI();
      showToast('Data deleted from Google Drive');
    } catch (err) {
      console.warn('Delete from Drive failed:', err);
      showToast('Failed to delete data from Google Drive');
    }
  }

  async function updateNotificationUI() {
    const pill = document.getElementById('notify-permission-pill');
    const toggle = document.getElementById('input-notify-enabled');
    const timingSelect = document.getElementById('input-notify-timing');

    const nativeNotify = getNativeLocalNotifications();
    let supported = 'Notification' in window;
    let perm = supported ? Notification.permission : 'unsupported';

    if (nativeNotify) {
      supported = true;
      try {
        const status = await nativeNotify.checkPermissions();
        perm = status.display === 'granted' ? 'granted' : status.display === 'denied' ? 'denied' : 'default';
      } catch (e) {
        console.warn('Native notification checkPermissions failed:', e);
      }
    }

    const isEnabled = Boolean(appState.settings.notifications && appState.settings.notifications.enabled);

    if (pill) {
      pill.classList.remove('granted', 'denied');
      if (!supported) {
        pill.textContent = 'Unsupported';
        pill.classList.add('denied');
      } else if (perm === 'granted') {
        pill.textContent = 'Granted';
        pill.classList.add('granted');
      } else if (perm === 'denied') {
        pill.textContent = 'Blocked';
        pill.classList.add('denied');
      } else {
        pill.textContent = 'Not Enabled';
      }
    }

    if (toggle) {
      toggle.checked = isEnabled && perm === 'granted';
    }

    const notifyCfg = appState.settings.notifications || {};
    const timing = notifyCfg.timing === 'end' ? 'after' : (notifyCfg.timing || 'after');
    const beforeMins = typeof notifyCfg.beforeMinutes === 'number' ? notifyCfg.beforeMinutes : 5;
    const afterMins = typeof notifyCfg.afterMinutes === 'number' ? notifyCfg.afterMinutes : 0;

    if (timingSelect) {
      timingSelect.value = timing;
    }

    const beforeGroup = document.getElementById('notify-before-group');
    const afterGroup = document.getElementById('notify-after-group');
    const beforeInput = document.getElementById('input-notify-before-mins');
    const afterInput = document.getElementById('input-notify-after-mins');

    if (beforeInput) beforeInput.value = beforeMins;
    if (afterInput) afterInput.value = afterMins;
    if (beforeGroup) beforeGroup.style.display = (timing === 'before' || timing === 'both') ? 'flex' : 'none';
    if (afterGroup) afterGroup.style.display = (timing === 'after' || timing === 'both') ? 'flex' : 'none';
  }

  async function handleNotificationToggle(wantsEnabled) {
    const nativeNotify = getNativeLocalNotifications();

    if (!nativeNotify && !('Notification' in window)) {
      showToast('Notifications are not supported in this browser');
      updateNotificationUI();
      return;
    }

    if (!wantsEnabled) {
      appState.settings.notifications.enabled = false;
      saveState();
      await updateNotificationUI();
      showToast('Class reminders paused');
      return;
    }

    let perm = 'default';
    if (nativeNotify) {
      try {
        const res = await nativeNotify.requestPermissions();
        perm = res.display === 'granted' ? 'granted' : 'denied';
      } catch (e) {
        perm = 'denied';
      }
    } else {
      perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
    }

    if (perm === 'granted') {
      appState.settings.notifications.enabled = true;
      saveState();
      await updateNotificationUI();
      startNotificationScheduler();
      checkScheduledNotifications();
      showToast('Class reminders enabled');
    } else {
      appState.settings.notifications.enabled = false;
      saveState();
      await updateNotificationUI();
      showToast('Permission blocked. Allow notifications in app settings.');
    }
  }

  // Schedule repeating OS-level weekly alarms via @capacitor/local-notifications
  async function scheduleNativeNotifications() {
    const nativeNotify = getNativeLocalNotifications();
    if (!nativeNotify) return;

    try {
      const pending = await nativeNotify.getPending();
      if (pending && pending.notifications && pending.notifications.length > 0) {
        await nativeNotify.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
      }

      if (!appState.settings.notifications || !appState.settings.notifications.enabled) return;
      const perm = await nativeNotify.checkPermissions();
      if (perm.display !== 'granted') return;

      await nativeNotify.registerActionTypes({
        types: [
          {
            id: 'ATTENDANCE_MARK',
            actions: [
              { id: 'attended', title: 'Attended' },
              { id: 'absent', title: 'Absent' }
            ]
          }
        ]
      });

      const DAY_TO_CAP_WEEKDAY = { Sun: 1, Mon: 2, Tue: 3, Wed: 4, Thu: 5, Fri: 6, Sat: 7 };
      const notifyCfg = appState.settings.notifications || {};
      const timing = notifyCfg.timing === 'end' ? 'after' : (notifyCfg.timing || 'after');
      const beforeMins = Math.max(0, parseInt(notifyCfg.beforeMinutes ?? 5, 10) || 0);
      const afterMins = Math.max(0, parseInt(notifyCfg.afterMinutes ?? 0, 10) || 0);
      const toSchedule = [];
      let nextId = 1000;

      appState.subjects.forEach((sub) => {
        (sub.timetable || []).forEach((slotStr) => {
          const colonIdx = slotStr.indexOf(':');
          if (colonIdx <= 0) return;
          const day = slotStr.substring(0, colonIdx).trim();
          const time = slotStr.substring(colonIdx + 1).trim();
          const weekday = DAY_TO_CAP_WEEKDAY[day];
          if (!weekday) return;

          const timeParts = time.split(/[–\-]/).map((t) => t.trim());
          const startMin = parseMinutes(timeParts[0] || '');
          const endMin = parseMinutes(timeParts[1] || '');
          if (startMin === null || endMin === null) return;

          const slotId = `${sub.id}__${time.replace(/\s+/g, '')}`;

          if (timing === 'before' || timing === 'both') {
            const reminderMin = Math.max(0, startMin - beforeMins);
            toSchedule.push({
              id: nextId++,
              title: `Upcoming: ${sub.name}`,
              body: beforeMins === 0 ? `Starting now (${time})` : `Starts in ${beforeMins} min (${time})`,
              schedule: {
                on: {
                  weekday,
                  hour: Math.floor(reminderMin / 60),
                  minute: reminderMin % 60
                },
                repeats: true,
                allowWhileIdle: true
              },
              extra: { slotId, subjectId: sub.id, kind: 'before' }
            });
          }

          if (timing === 'after' || timing === 'both') {
            const afterTargetMin = Math.min(23 * 60 + 59, endMin + afterMins);
            toSchedule.push({
              id: nextId++,
              title: `Class Ended: ${sub.name}`,
              body: `Mark your attendance for ${time}`,
              actionTypeId: 'ATTENDANCE_MARK',
              schedule: {
                on: {
                  weekday,
                  hour: Math.floor(afterTargetMin / 60),
                  minute: afterTargetMin % 60
                },
                repeats: true,
                allowWhileIdle: true
              },
              extra: { slotId, subjectId: sub.id, kind: 'after' }
            });
          }
        });
      });

      if (toSchedule.length > 0) {
        await nativeNotify.schedule({ notifications: toSchedule });
      }
    } catch (e) {
      console.warn('Failed to schedule native notifications:', e);
    }
  }

  function setupNativeNotificationListeners() {
    const nativeNotify = getNativeLocalNotifications();
    if (!nativeNotify) return;

    nativeNotify.addListener('localNotificationActionPerformed', (event) => {
      const actionId = event.actionId;
      const extra = event.notification?.extra || {};
      if ((actionId === 'attended' || actionId === 'absent') && extra.slotId) {
        markClassStatusForDate(getTodayDateKey(), extra.slotId, actionId);
      }
    });
  }

  async function sendAttendeeNotification(title, body, data = {}, withActions = false) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;

    const options = {
      body,
      icon: './icons/Icon-192.png',
      badge: './icons/Icon-192.png',
      tag: data.tag || 'attendee-reminder',
      renotify: true,
      data
    };

    if (withActions) {
      options.actions = [
        { action: 'attended', title: 'Attended' },
        { action: 'absent', title: 'Absent' }
      ];
    }

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        if (reg && reg.showNotification) {
          await reg.showNotification(title, options);
          return;
        }
      }
    } catch (err) {
      console.warn('SW showNotification fallback:', err);
    }

    // Fallback to standard Notification API (actions not supported without SW)
    const { actions, ...basicOptions } = options;
    new Notification(title, basicOptions);
  }

  async function sendTestNotification() {
    const nativeNotify = getNativeLocalNotifications();

    if (nativeNotify) {
      try {
        const res = await nativeNotify.requestPermissions();
        if (res.display !== 'granted') {
          await updateNotificationUI();
          showToast('Please allow notification permission first');
          return;
        }
        appState.settings.notifications.enabled = true;
        saveState();
        await updateNotificationUI();
        await nativeNotify.schedule({
          notifications: [
            {
              id: 99999,
              title: 'Attendee Reminders Active',
              body: 'You will be notified to mark attendance for your scheduled classes.',
              schedule: { at: new Date(Date.now() + 1000) }
            }
          ]
        });
        showToast('Test notification scheduled');
      } catch (e) {
        showToast('Failed to send native notification');
      }
      return;
    }

    if (!('Notification' in window)) {
      showToast('Notifications not supported in this browser');
      return;
    }

    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }

    if (perm !== 'granted') {
      updateNotificationUI();
      showToast('Please allow notification permission first');
      return;
    }

    appState.settings.notifications.enabled = true;
    saveState();
    updateNotificationUI();

    await sendAttendeeNotification(
      'Attendee Reminders Active',
      'You will be notified to mark attendance for your scheduled classes.',
      { tag: 'attendee-test' },
      false
    );
    showToast('Test notification sent');
  }

  function parseMinutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  }

  function checkScheduledNotifications() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (!appState.settings.notifications || !appState.settings.notifications.enabled) return;

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const dateKey = getTodayDateKey();
    const notifyCfg = appState.settings.notifications;
    const timing = notifyCfg.timing === 'end' ? 'after' : (notifyCfg.timing || 'after');
    const beforeMins = Math.max(0, parseInt(notifyCfg.beforeMinutes ?? 5, 10) || 0);
    const afterMins = Math.max(0, parseInt(notifyCfg.afterMinutes ?? 0, 10) || 0);
    const sentMap = getSentNotificationsMap();
    const classes = getClassesForToday();

    classes.forEach((item) => {
      if (item.status !== 'pending') return;

      const timeParts = item.time.split(/[–\-]/).map((t) => t.trim());
      const startMin = parseMinutes(timeParts[0] || '');
      const endMin = parseMinutes(timeParts[1] || '');
      if (startMin === null || endMin === null) return;

      // Custom timer before class starts
      if (timing === 'before' || timing === 'both') {
        const beforeKey = `${dateKey}_${item.id}_before_${beforeMins}`;
        const triggerMin = Math.max(0, startMin - beforeMins);
        const withinWindow = beforeMins === 0
          ? nowMinutes === startMin
          : (nowMinutes >= triggerMin && nowMinutes < startMin);
        if (!sentMap[beforeKey] && withinWindow) {
          markNotificationSent(beforeKey);
          const minsLeft = Math.max(0, startMin - nowMinutes);
          sendAttendeeNotification(
            `Upcoming: ${item.subject.name}`,
            minsLeft === 0 ? `Starting now (${item.time})` : `Starts in ${minsLeft} min (${item.time})`,
            { tag: beforeKey, dateKey, slotId: item.id },
            false
          );
        }
      }

      // Custom timer after class ends
      if (timing === 'after' || timing === 'both') {
        const endKey = `${dateKey}_${item.id}_after_${afterMins}`;
        if (!sentMap[endKey] && nowMinutes >= endMin + afterMins) {
          markNotificationSent(endKey);
          sendAttendeeNotification(
            `Class Ended: ${item.subject.name}`,
            `Mark your attendance for ${item.time}`,
            { tag: endKey, dateKey, slotId: item.id },
            true
          );
        }
      }
    });
  }

  function startNotificationScheduler() {
    if (notifyIntervalId) clearInterval(notifyIntervalId);
    notifyIntervalId = setInterval(checkScheduledNotifications, 30000);
  }

  // Set today's date formatted
  function initDateHeader() {
    const dateLabel = document.getElementById('today-date-label');
    if (dateLabel) {
      const now = new Date();
      const options = { weekday: 'short', month: 'short', day: 'numeric' };
      dateLabel.textContent = now.toLocaleDateString('en-US', options).toUpperCase();
    }
  }

  // Register PWA Service Worker
  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('./sw.js')
          .then((reg) => {
            console.log('[Attendee PWA] Service Worker registered:', reg.scope);
          })
          .catch((err) => {
            console.warn('[Attendee PWA] Service Worker registration failed:', err);
          });
      });
    }
  }

  // App Init
  function init() {
    initDateHeader();
    setupEvents();
    renderDashboard();
    renderToday();
    renderSubjects();
    switchTab('today');
    registerServiceWorker();
    setupNativeNotificationListeners();
    hydrateFromNativeStorage();
    updateNotificationUI();
    updateSettingsDriveUI();
    startNotificationScheduler();
    checkScheduledNotifications();
    scheduleNativeNotifications();
    autoSyncWhenOnline(false);
  }

  // Start when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
