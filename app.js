/* app.js
   PWA Daily Tracker logic:
   - tasks saved in localStorage
   - daily carry-over for incomplete tasks
   - save yesterday's progress to weekly history
   - Chart.js donut for today's completed vs remaining
   - Chart.js bar for last 7 days
   - motivational quote per day
   - service worker register & install prompt handling
*/

// -------------------- Utilities --------------------
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const formatDate = d => new Date(d).toDateString();
const todayStr = () => new Date().toDateString();

// -------------------- DOM --------------------
const taskInput = document.getElementById('taskInput');
const addBtn = document.getElementById('addBtn');
const taskList = document.getElementById('taskList');
const counts = document.getElementById('counts');
const progressPercent = document.getElementById('progressPercent');
const quoteBox = document.getElementById('quoteBox');
const todayDateEl = document.getElementById('todayDate');
const installBtn = document.getElementById('installBtn');

// -------------------- Storage keys --------------------
const TASKS_KEY = 'pwa_tasks_v1';
const LAST_OPENED = 'pwa_last_opened_v1';
const WEEK_HISTORY = 'pwa_week_history_v1'; // array of {date, percent}

// -------------------- Motivational quotes --------------------
const quotes = [
    "এক কাজ আজ করো — সম্ভাব্য সবকিছুর প্রথম ধাপ।",
    "ছোটো ছোটো জিতেই বড়ো বিজয় আসে।",
    "Consistency is the magic — প্রতিদিন সামান্য চেষ্টা করো।",
    "ভুল করলে ভয় পাইও না; সেটা শেখার অংশ।",
    "আজকের ১% চেষ্টা কালকে বড় ফল দেবে।",
    "নোট করে করো, করেই এগুলো বদলে দাও।",
    "একদিনের অগ্রগতিই বহুদিনের পথে আলোক।",
    "প্রতিটি ছোটো টাস্ক তোমার বড়ো লক্ষ্যে পৌঁছে।"
];
function todaysQuote() {
    const idx = (new Date().getDate() + new Date().getMonth()) % quotes.length;
    return quotes[idx];
}

// -------------------- Load / Init --------------------
todayDateEl.textContent = todayStr();
quoteBox.textContent = todaysQuote();

let tasks = JSON.parse(localStorage.getItem(TASKS_KEY)) || [];
let lastOpened = localStorage.getItem(LAST_OPENED) || null;
let weekHistory = JSON.parse(localStorage.getItem(WEEK_HISTORY)) || [];

// If day changed since lastOpened -> push yesterday percent into history, and carry over incomplete tasks
if (lastOpened && lastOpened !== todayStr()) {
    // compute yesterday percent from saved tasks snapshot stored under LAST_OPENED_SNAPSHOT if exists
    // we will simply compute from tasks as they were (tasks stored represent last state), but to be safer we'll compute percent from previous saved snapshot if present
    // For simplicity: capture yesterday percent from localStorage snapshot if any
    const snapshotKey = 'pwa_snapshot_' + lastOpened;
    const snapshot = JSON.parse(localStorage.getItem(snapshotKey) || 'null');
    let yesterdayPercent = 0;
    if (snapshot) {
        const total = snapshot.length;
        const completed = snapshot.filter(t => t.completed).length;
        yesterdayPercent = total ? Math.round((completed / total) * 100) : 0;
    } else {
        // fallback: compute from current tasks (approx)
        const total = tasks.length;
        const completed = tasks.filter(t => t.completed).length;
        yesterdayPercent = total ? Math.round((completed / total) * 100) : 0;
    }
    // push to history
    weekHistory.push({ date: lastOpened, percent: yesterdayPercent });
    // keep last 7 entries
    if (weekHistory.length > 7) weekHistory = weekHistory.slice(-7);
    localStorage.setItem(WEEK_HISTORY, JSON.stringify(weekHistory));

    // carry over only incomplete tasks
    tasks = tasks.filter(t => !t.completed);
    // clear completed tasks for new day
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
}

// Save snapshot for potential future history
const snapshotKeyToday = 'pwa_snapshot_' + todayStr();
localStorage.setItem(snapshotKeyToday, JSON.stringify(tasks));

// update lastOpened
localStorage.setItem(LAST_OPENED, todayStr());

// -------------------- Render & Logic --------------------
function saveTasks() {
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
    // update today's snapshot too
    localStorage.setItem(snapshotKeyToday, JSON.stringify(tasks));
    renderTasks();
    updateCharts();
}

function addTask(text) {
    tasks.push({ id: uid(), text, completed: false, created: new Date().toISOString() });
    saveTasks();
}

function removeTask(id) {
    tasks = tasks.filter(t => t.id !== id);
    saveTasks();
}

function toggleTask(id) {
    const t = tasks.find(x => x.id === id);
    if (t) t.completed = !t.completed;
    saveTasks();
}

function clearCompleted() {
    tasks = tasks.filter(t => !t.completed);
    saveTasks();
}

function renderTasks() {
    taskList.innerHTML = '';
    if (tasks.length === 0) {
        taskList.innerHTML = `<li class="p-3 text-gray-500">কোনো টাস্ক নেই — একটি যোগ করো।</li>`;
    } else {
        tasks.forEach(t => {
            const li = document.createElement('li');
            li.className = 'flex items-center justify-between p-2 bg-white rounded-md shadow-sm';
            const left = document.createElement('div');
            left.className = 'flex items-center gap-3';
            const chk = document.createElement('input');
            chk.type = 'checkbox';
            chk.checked = !!t.completed;
            chk.className = 'w-4 h-4';
            chk.addEventListener('change', () => toggleTask(t.id));
            const txt = document.createElement('div');
            txt.textContent = t.text;
            if (t.completed) txt.className = 'line-through text-gray-400';
            left.appendChild(chk);
            left.appendChild(txt);

            const right = document.createElement('div');
            right.className = 'flex items-center gap-2';
            const del = document.createElement('button');
            del.innerHTML = '❌';
            del.className = 'text-sm';
            del.addEventListener('click', () => removeTask(t.id));
            right.appendChild(del);

            li.appendChild(left);
            li.appendChild(right);
            taskList.appendChild(li);
        });
    }
    counts.textContent = `${tasks.length} tasks • ${tasks.filter(t => t.completed).length} completed`;
}

// -------------------- Chart.js setup --------------------
let donutChart = null;
let weekChart = null;

function updateCharts() {
    // donut: completed vs remaining
    const total = tasks.length;
    const completed = tasks.filter(t => t.completed).length;
    const remaining = Math.max(0, total - completed);
    const percent = total ? Math.round((completed / total) * 100) : 0;
    progressPercent.textContent = `${percent}%`;

    const donutCtx = document.getElementById('donutChart').getContext('2d');
    const donutData = {
        labels: ['Completed', 'Remaining'],
        datasets: [{
            data: [completed, remaining],
            backgroundColor: ['#6c63ff', '#d9d7ff']
        }]
    };
    if (donutChart) {
        donutChart.data = donutData;
        donutChart.update();
    } else {
        donutChart = new Chart(donutCtx, {
            type: 'doughnut',
            data: donutData,
            options: {
                cutout: '65%',
                plugins: {
                    legend: { display: true, position: 'bottom' }
                }
            }
        });
    }

    // week chart: last 7 days
    const labels = weekHistory.map(x => {
        const d = new Date(x.date);
        return d.toLocaleDateString(undefined, { weekday: 'short' });
    });
    // if less than 7, pad with blanks (oldest first)
    const padded = [...weekHistory];
    while (padded.length < 7) padded.unshift({ date: '', percent: 0 });
    const weekVals = padded.map(x => x.percent || 0);

    const weekCtx = document.getElementById('weekChart').getContext('2d');
    const weekData = {
        labels: padded.map(x => x.date ? new Date(x.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''),
        datasets: [{
            label: 'Completion %',
            data: weekVals,
            backgroundColor: '#6c63ff',
        }]
    };
    if (weekChart) {
        weekChart.data = weekData;
        weekChart.update();
    } else {
        weekChart = new Chart(weekCtx, {
            type: 'bar',
            data: weekData,
            options: {
                scales: {
                    y: { beginAtZero: true, max: 100 }
                },
                plugins: {
                    legend: { display: false }
                }
            }
        });
    }
}

// -------------------- Events --------------------
addBtn.addEventListener('click', () => {
    const val = taskInput.value.trim();
    if (!val) return;
    addTask(val);
    taskInput.value = '';
});

taskInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') addBtn.click();
});

document.getElementById('clearCompleted').addEventListener('click', () => {
    clearCompleted();
});

// initial render
renderTasks();
updateCharts();

// -------------------- Save daily snapshot on unload --------------------
window.addEventListener('beforeunload', () => {
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
    localStorage.setItem(LAST_OPENED, todayStr());
    localStorage.setItem(snapshotKeyToday, JSON.stringify(tasks));
});

// -------------------- PWA Install prompt handling --------------------
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.classList.remove('hidden');
});

installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
        installBtn.classList.add('hidden');
    }
    deferredPrompt = null;
});

// -------------------- Service worker register --------------------
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(reg => {
        console.log('SW registered', reg);
    }).catch(err => console.warn('SW register failed', err));
}

// -------------------- Handy: export/import (optional) --------------------
// You can add buttons later for exporting tasks JSON if you want share/backup.

