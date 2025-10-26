/* app.js — Full tracker
 - Uses IndexedDB (simple wrapper)
 - Recurring tasks (daily/weekly/monthly)
 - Export / Import JSON
 - In-app notifications & Service Worker notification usage
 - Google Drive sync (client-side): needs CLIENT_ID & enabling Drive API
 - Charts with Chart.js
*/

// ---------------- Config ----------------
const CLIENT_ID = 'YOUR_GOOGLE_OAUTH_CLIENT_ID_HERE'; // <-- replace to enable Google Drive sync
const APP_DB = 'daily_tracker_db_v1';
const APP_STORE = 'tasks_store';
const HISTORY_STORE = 'history_store';

// ---------------- Utilities ----------------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const todayStr = () => new Date().toDateString();
const formatDate = d => new Date(d).toLocaleString();

// ---------------- Simple IndexedDB wrapper ----------------
function openDB() {
    return new Promise((res, rej) => {
        const req = indexedDB.open(APP_DB, 1);
        req.onupgradeneeded = e => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(APP_STORE)) {
                db.createObjectStore(APP_STORE, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(HISTORY_STORE)) {
                db.createObjectStore(HISTORY_STORE, { keyPath: 'date' });
            }
        };
        req.onsuccess = e => res(e.target.result);
        req.onerror = e => rej(e.target.error);
    });
}

async function idbGetAll(store) {
    const db = await openDB();
    return new Promise((res, rej) => {
        const tx = db.transaction(store, 'readonly');
        const os = tx.objectStore(store);
        const req = os.getAll();
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
    });
}

async function idbPut(store, item) {
    const db = await openDB();
    return new Promise((res, rej) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(item);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
    });
}

async function idbDelete(store, key) {
    const db = await openDB();
    return new Promise((res, rej) => {
        const tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).delete(key);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
    });
}

// ---------------- DOM ----------------
const taskInput = document.getElementById('taskInput');
const addBtn = document.getElementById('addBtn');
const recurrenceSelect = document.getElementById('recurrence');
const taskList = document.getElementById('taskList');
const recurringList = document.getElementById('recurringList');
const counts = document.getElementById('counts');
const progressPercent = document.getElementById('progressPercent');
const quoteBox = document.getElementById('quoteBox');
const todayDateEl = document.getElementById('todayDate');
const installBtn = document.getElementById('installBtn');
const exportBtn = document.getElementById('exportBtn');
const importFile = document.getElementById('importFile');
const gdriveLogin = document.getElementById('gdriveLogin');
const backupDrive = document.getElementById('backupDrive');
const restoreDrive = document.getElementById('restoreDrive');
const pushEnable = document.getElementById('pushEnable');
const logBox = document.getElementById('logBox');

// ---------------- Quotes ----------------
const quotes = [
    "একটি কাজ আজ করো — কি করবে তা ছোটো করে ভাগ করো।",
    "Consistency is the magic — প্রতিদিন সামান্য চেষ্টা করো।",
    "ভুল হলে শেখো।",
    "আজকের ১% চেষ্টা কালকে বড় পার্থক্য।"
];
quoteBox.textContent = quotes[(new Date().getDate() + new Date().getMonth()) % quotes.length];

// ---------------- State helpers ----------------
async function getAllTasks() { return idbGetAll(APP_STORE); }
async function saveTask(task) { return idbPut(APP_STORE, task); }
async function removeTask(id) { return idbDelete(APP_STORE, id); }
async function saveHistoryEntry(entry) { return idbPut(HISTORY_STORE, entry); }
async function getHistory() { return idbGetAll(HISTORY_STORE); }

// ---------------- Logging ----------------
function log(msg) {
    const p = document.createElement('div');
    p.textContent = `[${new Date().toLocaleTimeString()}] ${msg}`;
    logBox.prepend(p);
}

// ---------------- Recurrence helpers ----------------
function shouldAddRecurring(recTask) {
    // recTask: { recurrence: 'daily'|'weekly'|'monthly', lastAddedDate }
    const last = recTask.lastAddedDate ? new Date(recTask.lastAddedDate) : null;
    const now = new Date();
    if (!last) return true;
    if (recTask.recurrence === 'daily') {
        return (now.toDateString() !== last.toDateString());
    } else if (recTask.recurrence === 'weekly') {
        // add if week number changed
        const getWeek = d => {
            const onejan = new Date(d.getFullYear(), 0, 1);
            return Math.ceil((((d - onejan) / 86400000) + onejan.getDay() + 1) / 7);
        };
        return getWeek(now) !== getWeek(last);
    } else if (recTask.recurrence === 'monthly') {
        return (now.getMonth() !== last.getMonth()) || (now.getFullYear() !== last.getFullYear());
    }
    return false;
}

// ---------------- Render ----------------
let donutChart = null, weekChart = null;
async function renderAll() {
    const tasks = await getAllTasks();
    // tasks is array of objects; we treat recurring tasks as tasks with .recurrence
    const normal = tasks.filter(t => !t.recurring);
    const recurring = tasks.filter(t => t.recurring);

    // Render task list (normal tasks)
    taskList.innerHTML = '';
    if (normal.length === 0) {
        taskList.innerHTML = '<li class="p-2 text-gray-500">কোনো টাস্ক নেই।</li>';
    } else {
        normal.forEach(t => {
            const li = document.createElement('li');
            li.className = 'flex items-center justify-between p-2 bg-white rounded-md shadow-sm';
            const left = document.createElement('div');
            left.className = 'flex items-center gap-3';
            const chk = document.createElement('input');
            chk.type = 'checkbox'; chk.checked = !!t.completed;
            chk.addEventListener('change', async () => {
                t.completed = chk.checked;
                await saveTask(t);
                log(`Task "${t.text}" marked ${t.completed ? 'completed' : 'incomplete'}`);
                renderAll();
            });
            const txt = document.createElement('div');
            txt.textContent = t.text;
            if (t.completed) txt.className = 'line-through text-gray-400';
            left.appendChild(chk); left.appendChild(txt);

            const right = document.createElement('div');
            const del = document.createElement('button');
            del.textContent = '❌';
            del.className = 'text-sm';
            del.addEventListener('click', async () => {
                await removeTask(t.id);
                log(`Task "${t.text}" removed`);
                renderAll();
            });
            right.appendChild(del);

            li.appendChild(left); li.appendChild(right);
            taskList.appendChild(li);
        });
    }

    // Render recurring
    recurringList.innerHTML = '';
    if (recurring.length === 0) {
        recurringList.innerHTML = '<li class="text-gray-500 text-sm">কোনো recurring task নেই।</li>';
    } else {
        recurring.forEach(r => {
            const li = document.createElement('li');
            li.className = 'flex items-center justify-between p-1';
            li.textContent = `${r.text} • ${r.recurrence}`;
            recurringList.appendChild(li);
        });
    }

    // Progress calculation (today): among non-recurring tasks only
    const total = normal.length;
    const completed = normal.filter(t => t.completed).length;
    const remaining = Math.max(0, total - completed);
    const percent = total ? Math.round((completed / total) * 100) : 0;
    progressPercent.textContent = `${percent}%`;
    counts.textContent = `${total} tasks • ${completed} completed`;

    // Donut chart
    const donutCtx = document.getElementById('donutChart').getContext('2d');
    const donutData = { labels: ['Completed', 'Remaining'], datasets: [{ data: [completed, remaining] }] };
    if (donutChart) { donutChart.data = donutData; donutChart.update(); }
    else {
        donutChart = new Chart(donutCtx, {
            type: 'doughnut',
            data: donutData,
            options: { cutout: '65%', plugins: { legend: { position: 'bottom' } } }
        });
    }

    // Week chart
    const hist = await getHistory();
    // ensure last 7 days
    const padded = [...hist];
    while (padded.length < 7) padded.unshift({ date: '', percent: 0 });
    const labels = padded.map(h => h.date ? new Date(h.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
    const vals = padded.map(h => h.percent || 0);

    const weekCtx = document.getElementById('weekChart').getContext('2d');
    const weekData = { labels, datasets: [{ label: 'Completion %', data: vals }] };
    if (weekChart) { weekChart.data = weekData; weekChart.update(); }
    else {
        weekChart = new Chart(weekCtx, { type: 'bar', data: weekData, options: { scales: { y: { beginAtZero: true, max: 100 } }, plugins: { legend: { display: false } } } });
    }
}

// ---------------- Daily rollover & recurring generation ----------------
async function dailyRollover() {
    const lastOpened = localStorage.getItem('tracker_last_opened') || null;
    const today = todayStr();
    let tasks = await getAllTasks();
    // If day changed, save yesterday summary and create new tasks from recurring if needed
    if (lastOpened && lastOpened !== today) {
        // compute yesterday percent among non-recurring tasks snapshot (we store snapshot under snapshot_<date>)
        const snapKey = 'snapshot_' + lastOpened;
        const snap = JSON.parse(localStorage.getItem(snapKey) || 'null');
        let yesterdayPercent = 0;
        if (Array.isArray(snap)) {
            const normal = snap.filter(t => !t.recurring);
            const total = normal.length;
            const completed = normal.filter(t => t.completed).length;
            yesterdayPercent = total ? Math.round((completed / total) * 100) : 0;
        }
        // push to history store
        await saveHistoryEntry({ date: lastOpened, percent: yesterdayPercent });

        // carry forward incomplete non-recurring tasks? design choice: we keep incomplete tasks as-is
        // generate tasks for recurring entries
        for (let t of tasks) {
            if (t.recurring) {
                if (shouldAddRecurring(t)) {
                    // create a new normal task instance for today
                    const newTask = {
                        id: uid(), text: t.text, completed: false, createdAt: new Date().toISOString(),
                        recurringFrom: t.id
                    };
                    await saveTask(newTask);
                    // update lastAddedDate on recurring template
                    t.lastAddedDate = new Date().toISOString();
                    await saveTask(t);
                    log(`Recurring task generated: ${t.text}`);
                }
            }
        }
    } else if (!lastOpened) {
        // first run: initialize recurring lastAddedDate to today to avoid duplicate generation next reload
        for (let t of tasks) {
            if (t.recurring && !t.lastAddedDate) {
                t.lastAddedDate = new Date().toISOString();
                await saveTask(t);
            }
        }
    }
    // snapshot today's tasks (for later history)
    const snapshot = await getAllTasks();
    localStorage.setItem('snapshot_' + today, JSON.stringify(snapshot));
    localStorage.setItem('tracker_last_opened', today);
}

// ---------------- Add new task ----------------
addBtn.addEventListener('click', async () => {
    const text = taskInput.value.trim();
    if (!text) return;
    const rec = recurrenceSelect.value;
    if (rec === 'none') {
        const t = { id: uid(), text, completed: false, createdAt: new Date().toISOString(), recurring: false };
        await saveTask(t);
        log(`Added: ${text}`);
    } else {
        // create recurring template
        const t = { id: uid(), text, recurring: true, recurrence: rec, lastAddedDate: null, createdAt: new Date().toISOString() };
        await saveTask(t);
        log(`Recurring created: ${text} • ${rec}`);
    }
    taskInput.value = '';
    await renderAll();
});

taskInput.addEventListener('keydown', e => { if (e.key === 'Enter') addBtn.click(); });

document.getElementById('clearCompleted').addEventListener('click', async () => {
    const all = await getAllTasks();
    for (let a of all) {
        if (!a.recurring && a.completed) await removeTask(a.id);
    }
    log('Cleared completed tasks');
    await renderAll();
});

// ---------------- Export / Import ----------------
exportBtn.addEventListener('click', async () => {
    const tasks = await getAllTasks();
    const history = await getHistory();
    const payload = { exportedAt: new Date().toISOString(), tasks, history };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `dailytracker-backup-${(new Date()).toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    log('Exported data to JSON');
});

importFile.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const text = await f.text();
    try {
        const obj = JSON.parse(text);
        if (obj.tasks && Array.isArray(obj.tasks)) {
            // write tasks
            for (let t of obj.tasks) {
                // ensure id exists
                if (!t.id) t.id = uid();
                await saveTask(t);
            }
        }
        if (obj.history && Array.isArray(obj.history)) {
            for (let h of obj.history) {
                if (!h.date) continue;
                await saveHistoryEntry(h);
            }
        }
        log('Import complete');
        await renderAll();
    } catch (err) {
        alert('Import failed: invalid JSON');
    }
});

// ---------------- Google Drive Sync (client-side scaffolding) ----------------
// NOTE: to fully enable: create OAuth Client ID in Google Cloud Console (Authorized origins include http://localhost:8000).
// 1) Replace CLIENT_ID at top with your OAuth client id.
// 2) Enable Drive API for your project.
// Then client-side flows below can upload/download a single JSON backup file.

let gapiInited = false;
function loadGapi() {
    return new Promise((res) => {
        if (gapiInited) return res();
        const s = document.createElement('script');
        s.src = 'https://apis.google.com/js/api.js';
        s.onload = () => {
            gapi.load('client:auth2', () => {
                gapi.client.init({ clientId: CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.file' })
                    .then(() => { gapiInited = true; res(); });
            });
        };
        document.head.appendChild(s);
    });
}

gdriveLogin.addEventListener('click', async () => {
    if (!CLIENT_ID || CLIENT_ID.includes('YOUR_')) {
        alert('Please set CLIENT_ID in app.js (create OAuth client in Google Cloud Console). See instructions in code comments.');
        return;
    }
    await loadGapi();
    const auth = gapi.auth2.getAuthInstance();
    auth.signIn().then(() => { log('Google signed in'); });
});

async function uploadToDrive(filename = 'DailyTracker-backup.json') {
    await loadGapi();
    const auth = gapi.auth2.getAuthInstance();
    if (!auth.isSignedIn.get()) {
        alert('Sign in first');
        return;
    }
    const tasks = await getAllTasks();
    const history = await getHistory();
    const payload = { exportedAt: new Date().toISOString(), tasks, history };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const metadata = { name: filename, mimeType: 'application/json' };

    const accessToken = gapi.auth.getToken().access_token;
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', blob);

    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST',
        headers: new Headers({ 'Authorization': 'Bearer ' + accessToken }),
        body: form
    });
    if (res.ok) { log('Backup uploaded to Drive'); alert('Backup uploaded'); }
    else { alert('Upload failed'); }
}

backupDrive.addEventListener('click', async () => {
    await uploadToDrive();
});

async function findBackupFile() {
    await loadGapi();
    const auth = gapi.auth2.getAuthInstance();
    if (!auth.isSignedIn.get()) { alert('Sign in first'); return null; }
    const accessToken = gapi.auth.getToken().access_token;
    // search for files named DailyTracker-backup.json
    const q = encodeURIComponent("name contains 'DailyTracker-backup' and mimeType='application/json'");
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=10&fields=files(id,name,createdTime)`, {
        headers: { Authorization: 'Bearer ' + accessToken }
    });
    const data = await res.json();
    if (data.files && data.files.length) return data.files[0];
    return null;
}

restoreDrive.addEventListener('click', async () => {
    const file = await findBackupFile();
    if (!file) { alert('No backup file found in Drive'); return; }
    const accessToken = gapi.auth.getToken().access_token;
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, {
        headers: { Authorization: 'Bearer ' + accessToken }
    });
    if (res.ok) {
        const text = await res.text();
        try {
            const obj = JSON.parse(text);
            if (obj.tasks) {
                for (let t of obj.tasks) {
                    if (!t.id) t.id = uid();
                    await saveTask(t);
                }
            }
            if (obj.history) {
                for (let h of obj.history) {
                    if (!h.date) continue;
                    await saveHistoryEntry(h);
                }
            }
            log('Restored from Drive');
            await renderAll();
        } catch (err) { alert('Restore failed: invalid JSON'); }
    } else alert('Failed to download from Drive');
});

// ---------------- Notifications (in-app & service worker) ----------------
async function requestNotificationPermission() {
    if (!('Notification' in window)) { alert('This browser does not support notifications'); return; }
    const perm = await Notification.requestPermission();
    log('Notification permission: ' + perm);
}

pushEnable.addEventListener('click', async () => {
    await requestNotificationPermission();
    alert('To receive background push when closed, you need to set up Push server (e.g., Firebase). See console logs.');
});

// Quick in-app reminder example (works while page is open)
function scheduleInAppReminder(taskText, delayMs = 5000) {
    setTimeout(() => {
        if (Notification.permission === 'granted') {
            navigator.serviceWorker.getRegistration().then(reg => {
                if (reg) reg.showNotification('Task Reminder', { body: taskText, tag: 'reminder' });
                else new Notification('Task Reminder', { body: taskText });
            });
        } else {
            alert('Reminder: ' + taskText);
        }
    }, delayMs);
}

// ---------------- Service Worker registration ----------------
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(r => { log('SW registered'); }).catch(e => log('SW failed'));
}

// ---------------- Init ----------------
(async () => {
    todayDateEl.textContent = todayStr();
    await dailyRollover();
    await renderAll();
})();
