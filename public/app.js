let store = { notes: [], tasks: [] };
let view = "today";

const $ = (selector) => document.querySelector(selector);
const dialog = $("#noteDialog");

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value ?? "";
  return div.innerHTML;
}

function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

async function load() {
  const response = await fetch("/api/notes");
  store = await response.json();
  render();
}

function taskMatchesSearch(task) {
  const query = $("#search").value.trim().toLowerCase();
  if (!query) return true;
  const note = store.notes.find((item) => item.id === task.noteId);
  return [task.title, task.owner, task.dueDate, note?.title, note?.text, note?.summary].join(" ").toLowerCase().includes(query);
}

function visibleTasks() {
  const today = localToday();
  let tasks = store.tasks.filter(taskMatchesSearch);
  if (view === "today") tasks = tasks.filter((task) => !task.done && (!task.dueDate || task.dueDate <= today));
  return tasks.sort((a, b) => {
    const rank = { high: 0, medium: 1, normal: 2, low: 3 };
    return (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2) || (a.dueDate || "9999").localeCompare(b.dueDate || "9999");
  });
}

function renderStats(tasks) {
  const overdue = store.tasks.filter((task) => !task.done && task.dueDate && task.dueDate < localToday()).length;
  const open = store.tasks.filter((task) => !task.done).length;
  const done = store.tasks.filter((task) => task.done).length;
  $("#stats").innerHTML = `<div class="stat"><span>Open tasks</span><strong>${open}</strong></div><div class="stat"><span>Overdue</span><strong>${overdue}</strong></div><div class="stat"><span>Completed</span><strong>${done}</strong></div>`;
  $("#todayCount").textContent = store.tasks.filter((task) => !task.done && (!task.dueDate || task.dueDate <= localToday())).length;
}

function renderTasks(tasks) {
  if (!tasks.length) return `<div class="panel"><div class="empty">Nothing here. Enjoy the clear view.</div></div>`;
  return `<div class="panel"><div class="panel-head"><h2>${view === "today" ? "Up next" : "All tasks"}</h2><span class="meta">${tasks.length} items</span></div>${tasks.map((task) => {
    const due = task.dueDate ? new Date(`${task.dueDate}T12:00:00`).toLocaleDateString(undefined, { month:"short", day:"numeric" }) : "No date";
    return `<div class="task ${task.done ? "done" : ""}" data-id="${task.id}">
      <input class="check" type="checkbox" ${task.done ? "checked" : ""} aria-label="Mark complete" />
      <div class="task-title">${escapeHtml(task.title)}</div>
      <div class="meta">${escapeHtml(task.owner || "Unassigned")}</div>
      <div class="meta">${due}</div>
      <span class="priority ${task.priority}">${escapeHtml(task.priority)}</span>
    </div>`;
  }).join("")}</div>`;
}

function renderNotes() {
  const query = $("#search").value.trim().toLowerCase();
  const notes = store.notes.filter((note) => !query || [note.title,note.text,note.summary].join(" ").toLowerCase().includes(query));
  if (!notes.length) return `<div class="panel"><div class="empty">No notes found.</div></div>`;
  return `<div class="panel">${notes.map((note) => `<article class="note-card"><h3>${escapeHtml(note.title)}</h3><p>${escapeHtml(note.summary)}</p><footer><span>${new Date(note.createdAt).toLocaleDateString()}</span><button class="icon delete-note" data-id="${note.id}" title="Delete note">×</button></footer></article>`).join("")}</div>`;
}

function render() {
  $("#pageTitle").textContent = view === "today" ? "Today" : view === "tasks" ? "All tasks" : "Notes";
  $("#dateLabel").textContent = new Date().toLocaleDateString(undefined, { weekday:"long", month:"long", day:"numeric" });
  renderStats(store.tasks);
  $("#content").innerHTML = view === "notes" ? renderNotes() : renderTasks(visibleTasks());
}

$("#newNote").addEventListener("click", () => dialog.showModal());
$("#closeDialog").addEventListener("click", () => dialog.close());
$("#cancelDialog").addEventListener("click", () => dialog.close());
$("#search").addEventListener("input", render);

document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => {
  view = button.dataset.view;
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item === button));
  render();
}));

$("#noteForm").addEventListener("submit", async (event) => {
  event.preventEventDefault?.();
  event.preventDefault();
  const submit = $("#saveNote");
  submit.disabled = true;
  submit.textContent = "Thinking...";
  const body = { title: $("#noteTitle").value, text: $("#noteText").value };
  const response = await fetch("/api/notes", { method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify(body) });
  if (response.ok) {
    event.target.reset();
    dialog.close();
    await load();
  } else {
    alert("Could not save the note.");
  }
  submit.disabled = false;
  submit.textContent = "Extract and save";
});

$("#content").addEventListener("change", async (event) => {
  if (!event.target.matches(".check")) return;
  const row = event.target.closest(".task");
  await fetch(`/api/tasks/${row.dataset.id}`, { method:"PATCH", headers:{ "content-type":"application/json" }, body:JSON.stringify({ done:event.target.checked }) });
  await load();
});

$("#content").addEventListener("click", async (event) => {
  if (!event.target.matches(".delete-note")) return;
  if (!confirm("Delete this note and its tasks?")) return;
  await fetch(`/api/notes/${event.target.dataset.id}`, { method:"DELETE" });
  await load();
});

load();
