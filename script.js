let tasks = JSON.parse(localStorage.getItem("tasks")) || [];
const today = new Date().toDateString();
const lastOpened = localStorage.getItem("lastOpened");

if (lastOpened !== today) {
    // carry over only incomplete tasks
    tasks = tasks.filter(task => !task.completed);
    localStorage.setItem("lastOpened", today);
    localStorage.setItem("tasks", JSON.stringify(tasks));
}

const taskList = document.getElementById("taskList");
const addTaskBtn = document.getElementById("addTaskBtn");
const taskInput = document.getElementById("taskInput");
const progressText = document.getElementById("progressText");
const progressFill = document.getElementById("progressFill");

function saveTasks() {
    localStorage.setItem("tasks", JSON.stringify(tasks));
    updateProgress();
}

function updateProgress() {
    const total = tasks.length;
    const completed = tasks.filter(t => t.completed).length;
    const percent = total ? Math.round((completed / total) * 100) : 0;
    progressText.textContent = `Progress: ${percent}%`;
    progressFill.style.width = `${percent}%`;
}

function renderTasks() {
    taskList.innerHTML = "";
    tasks.forEach((task, index) => {
        const li = document.createElement("li");
        li.classList.toggle("completed", task.completed);

        const label = document.createElement("label");
        label.textContent = task.text;

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = task.completed;
        checkbox.addEventListener("change", () => {
            task.completed = !task.completed;
            saveTasks();
            renderTasks();
        });

        const delBtn = document.createElement("button");
        delBtn.textContent = "❌";
        delBtn.addEventListener("click", () => {
            tasks.splice(index, 1);
            saveTasks();
            renderTasks();
        });

        li.appendChild(checkbox);
        li.appendChild(label);
        li.appendChild(delBtn);
        taskList.appendChild(li);
    });

    updateProgress();
}

addTaskBtn.addEventListener("click", () => {
    const text = taskInput.value.trim();
    if (text === "") return;
    tasks.push({ text, completed: false });
    taskInput.value = "";
    saveTasks();
    renderTasks();
});

renderTasks();
