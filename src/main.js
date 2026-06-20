import "./styles.css";
import { isConfigured } from "./lib/supabase.js";
import {
  addAttendee as dbAddAttendee,
  checkInAttendee,
  clearAllAttendees,
  fetchAttendees,
  getEvent,
  importAttendees,
  resetCheckins,
  subscribeToAttendees,
  undoCheckInAttendee,
  updateEventName,
} from "./lib/db.js";

let currentEvent = null;
let attendees = [];
let currentFilter = "all";
let toastTimeout = null;
let refreshTimeout = null;
let isBusy = false;

const els = {
  setupBanner: document.getElementById("setupBanner"),
  loadingOverlay: document.getElementById("loadingOverlay"),
  eventTitle: document.getElementById("eventTitle"),
  statTotal: document.getElementById("statTotal"),
  statCheckedIn: document.getElementById("statCheckedIn"),
  statRemaining: document.getElementById("statRemaining"),
  statRate: document.getElementById("statRate"),
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  filterBtns: document.querySelectorAll(".filter-btn"),
  attendeeList: document.getElementById("attendeeList"),
  resultCount: document.getElementById("resultCount"),
  emptyState: document.getElementById("emptyState"),
  settingsBtn: document.getElementById("settingsBtn"),
  settingsPanel: document.getElementById("settingsPanel"),
  settingsBackdrop: document.getElementById("settingsBackdrop"),
  closeSettingsBtn: document.getElementById("closeSettingsBtn"),
  eventNameInput: document.getElementById("eventNameInput"),
  saveEventNameBtn: document.getElementById("saveEventNameBtn"),
  addNameInput: document.getElementById("addNameInput"),
  addEmailInput: document.getElementById("addEmailInput"),
  addTicketInput: document.getElementById("addTicketInput"),
  addAttendeeBtn: document.getElementById("addAttendeeBtn"),
  csvImportInput: document.getElementById("csvImportInput"),
  loadSampleBtn: document.getElementById("loadSampleBtn"),
  exportCheckedInBtn: document.getElementById("exportCheckedInBtn"),
  exportAllBtn: document.getElementById("exportAllBtn"),
  resetCheckinsBtn: document.getElementById("resetCheckinsBtn"),
  clearAllBtn: document.getElementById("clearAllBtn"),
  toast: document.getElementById("toast"),
};

init();

async function init() {
  if (!isConfigured) {
    els.setupBanner.classList.remove("hidden");
    setBusy(true);
    bindEvents();
    return;
  }

  bindEvents();

  try {
    await loadData();
    subscribeToAttendees(currentEvent.id, scheduleRefresh);
  } catch (error) {
    showToast(error.message || "Failed to connect to database", "error");
  } finally {
    setBusy(false);
  }
}

function bindEvents() {
  els.searchInput.addEventListener("input", renderAttendeeList);
  els.clearSearchBtn.addEventListener("click", () => {
    els.searchInput.value = "";
    els.searchInput.focus();
    renderAttendeeList();
  });

  els.filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      currentFilter = btn.dataset.filter;
      els.filterBtns.forEach((b) => b.classList.toggle("active", b === btn));
      renderAttendeeList();
    });
  });

  els.settingsBtn.addEventListener("click", openSettings);
  els.closeSettingsBtn.addEventListener("click", closeSettings);
  els.settingsBackdrop.addEventListener("click", closeSettings);

  els.saveEventNameBtn.addEventListener("click", () => runAction(saveEventName));
  els.addAttendeeBtn.addEventListener("click", () => runAction(addAttendee));
  els.loadSampleBtn.addEventListener("click", () => runAction(() => loadSampleData(true)));
  els.exportCheckedInBtn.addEventListener("click", () => exportCsv("checked-in"));
  els.exportAllBtn.addEventListener("click", () => exportCsv("all"));
  els.csvImportInput.addEventListener("change", handleCsvImport);
  els.resetCheckinsBtn.addEventListener("click", () => runAction(resetAllCheckins));
  els.clearAllBtn.addEventListener("click", () => runAction(clearAll));

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !els.settingsPanel.classList.contains("hidden")) {
      closeSettings();
    }
  });
}

async function loadData() {
  currentEvent = await getEvent();
  attendees = await fetchAttendees(currentEvent.id);
  render();
}

function scheduleRefresh() {
  clearTimeout(refreshTimeout);
  refreshTimeout = setTimeout(async () => {
    try {
      attendees = await fetchAttendees(currentEvent.id);
      render();
    } catch (error) {
      showToast(error.message || "Sync failed", "error");
    }
  }, 250);
}

async function runAction(action) {
  if (!isConfigured || isBusy) return;

  setBusy(true);
  try {
    await action();
    attendees = await fetchAttendees(currentEvent.id);
    render();
  } catch (error) {
    const message = error.message || "Something went wrong";
    if (message.includes("duplicate key") || message.includes("attendees_event_id_ticket_key")) {
      showToast("That ticket code already exists", "error");
    } else {
      showToast(message, "error");
    }
  } finally {
    setBusy(false);
  }
}

function setBusy(busy) {
  isBusy = busy;
  els.loadingOverlay.classList.toggle("hidden", !busy);
  document.querySelectorAll("button, input").forEach((el) => {
    if (busy && el !== els.closeSettingsBtn) {
      el.dataset.wasDisabled = el.disabled;
      el.disabled = true;
    } else if (!busy && el.dataset.wasDisabled !== "true") {
      el.disabled = false;
    }
  });
}

function render() {
  if (!currentEvent) return;

  els.eventTitle.textContent = currentEvent.name;
  els.eventNameInput.value = currentEvent.name;
  updateStats();
  renderAttendeeList();
}

function updateStats() {
  const total = attendees.length;
  const checkedIn = attendees.filter((a) => a.checkedInAt).length;
  const remaining = total - checkedIn;
  const rate = total === 0 ? 0 : Math.round((checkedIn / total) * 100);

  els.statTotal.textContent = total;
  els.statCheckedIn.textContent = checkedIn;
  els.statRemaining.textContent = remaining;
  els.statRate.textContent = `${rate}%`;
}

function renderAttendeeList() {
  const query = els.searchInput.value.trim().toLowerCase();
  let filtered = [...attendees];

  if (currentFilter === "pending") {
    filtered = filtered.filter((a) => !a.checkedInAt);
  } else if (currentFilter === "checked-in") {
    filtered = filtered.filter((a) => a.checkedInAt);
  }

  if (query) {
    filtered = filtered.filter((a) => {
      return (
        a.name.toLowerCase().includes(query) ||
        a.email.toLowerCase().includes(query) ||
        a.ticket.toLowerCase().includes(query)
      );
    });
  }

  filtered.sort((a, b) => {
    if (Boolean(a.checkedInAt) !== Boolean(b.checkedInAt)) {
      return a.checkedInAt ? 1 : -1;
    }
    return a.name.localeCompare(b.name);
  });

  els.attendeeList.innerHTML = "";
  els.resultCount.textContent = `${filtered.length} result${filtered.length === 1 ? "" : "s"}`;
  els.emptyState.classList.toggle("hidden", filtered.length > 0);

  filtered.forEach((attendee) => {
    els.attendeeList.appendChild(createAttendeeRow(attendee));
  });
}

function createAttendeeRow(attendee) {
  const li = document.createElement("li");
  li.className = `attendee-item${attendee.checkedInAt ? " checked-in" : ""}`;

  const info = document.createElement("div");
  info.className = "attendee-info";

  const name = document.createElement("div");
  name.className = "attendee-name";
  name.textContent = attendee.name;

  const meta = document.createElement("div");
  meta.className = "attendee-meta";
  meta.innerHTML = `
    <span>${escapeHtml(attendee.email)}</span>
    <span class="ticket-badge">${escapeHtml(attendee.ticket)}</span>
  `;

  info.appendChild(name);
  info.appendChild(meta);

  if (attendee.checkedInAt) {
    const time = document.createElement("div");
    time.className = "checkin-time";
    time.textContent = `Checked in at ${formatTime(attendee.checkedInAt)}`;
    info.appendChild(time);
  }

  const actions = document.createElement("div");
  actions.className = "attendee-actions";

  if (attendee.checkedInAt) {
    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.className = "btn btn-ghost";
    undoBtn.textContent = "Undo";
    undoBtn.addEventListener("click", () => runAction(() => undoCheckIn(attendee.id)));
    actions.appendChild(undoBtn);
  } else {
    const checkInBtn = document.createElement("button");
    checkInBtn.type = "button";
    checkInBtn.className = "btn btn-success";
    checkInBtn.textContent = "Check In";
    checkInBtn.addEventListener("click", () => runAction(() => checkIn(attendee.id)));
    actions.appendChild(checkInBtn);
  }

  li.appendChild(info);
  li.appendChild(actions);
  return li;
}

async function checkIn(id) {
  const attendee = attendees.find((a) => a.id === id);
  if (!attendee || attendee.checkedInAt) return;

  await checkInAttendee(id);
  showToast(`${attendee.name} checked in`, "success");
}

async function undoCheckIn(id) {
  const attendee = attendees.find((a) => a.id === id);
  if (!attendee || !attendee.checkedInAt) return;

  await undoCheckInAttendee(id);
  showToast(`Check-in undone for ${attendee.name}`);
}

async function addAttendee() {
  const name = els.addNameInput.value.trim();
  const email = els.addEmailInput.value.trim();
  const ticket = els.addTicketInput.value.trim();

  if (!name || !email || !ticket) {
    showToast("Please fill in name, email, and ticket code", "error");
    return;
  }

  await dbAddAttendee(currentEvent.id, { name, email, ticket });
  els.addNameInput.value = "";
  els.addEmailInput.value = "";
  els.addTicketInput.value = "";
  showToast(`Added ${name}`, "success");
}

async function saveEventName() {
  const name = els.eventNameInput.value.trim();
  if (!name) {
    showToast("Event name cannot be empty", "error");
    return;
  }

  await updateEventName(currentEvent.id, name);
  currentEvent.name = name;
  showToast("Event name saved", "success");
}

function openSettings() {
  if (!isConfigured) {
    showToast("Configure Supabase environment variables first", "error");
    return;
  }
  els.eventNameInput.value = currentEvent?.name || "";
  els.settingsPanel.classList.remove("hidden");
}

function closeSettings() {
  els.settingsPanel.classList.add("hidden");
}

async function loadSampleData(showMessage = true) {
  const response = await fetch("/data/sample-attendees.csv");
  const text = await response.text();
  const imported = parseCsv(text);

  if (imported.length === 0) {
    showToast("Sample file is empty", "error");
    return;
  }

  const before = attendees.length;
  await importAttendees(currentEvent.id, imported);
  const after = (await fetchAttendees(currentEvent.id)).length;
  const added = after - before;

  if (showMessage) {
    showToast(`Added ${added} sample attendee${added === 1 ? "" : "s"}`, "success");
  }
}

function handleCsvImport(fileEvent) {
  const file = fileEvent.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (e) => {
    const imported = parseCsv(e.target.result);
    if (imported.length === 0) {
      showToast("No valid rows found in CSV", "error");
      return;
    }

    await runAction(async () => {
      const before = attendees.length;
      await importAttendees(currentEvent.id, imported);
      const after = (await fetchAttendees(currentEvent.id)).length;
      const added = after - before;
      showToast(`Imported ${added} attendee${added === 1 ? "" : "s"}`, "success");
    });
  };
  reader.readAsText(file);
  fileEvent.target.value = "";
}

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length === 0) return [];

  const rows = [];
  const startIndex = lines[0].toLowerCase().includes("name") ? 1 : 0;

  for (let i = startIndex; i < lines.length; i++) {
    const parts = lines[i].split(",").map((p) => p.trim());
    if (parts.length < 3 || !parts[0]) continue;

    rows.push({
      name: parts[0],
      email: parts[1],
      ticket: parts[2].toUpperCase(),
    });
  }

  return rows;
}

function exportCsv(mode) {
  let rows = attendees;
  if (mode === "checked-in") {
    rows = rows.filter((a) => a.checkedInAt);
  }

  if (rows.length === 0) {
    showToast("Nothing to export", "error");
    return;
  }

  const header = "name,email,ticket,checked_in_at";
  const lines = rows.map((a) => {
    const checkedIn = a.checkedInAt ? formatExportTime(a.checkedInAt) : "";
    return [a.name, a.email, a.ticket, checkedIn]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(",");
  });

  downloadFile(`${slugify(currentEvent.name)}-${mode}.csv`, [header, ...lines].join("\n"));
  showToast(`Exported ${rows.length} record${rows.length === 1 ? "" : "s"}`, "success");
}

async function resetAllCheckins() {
  if (!confirm("Reset check-ins for all attendees?")) return;
  await resetCheckins(currentEvent.id);
  showToast("All check-ins reset");
}

async function clearAll() {
  if (!confirm("Delete all attendees? This cannot be undone.")) return;
  await clearAllAttendees(currentEvent.id);
  showToast("All attendees cleared");
}

function downloadFile(filename, content) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function showToast(message, type = "") {
  els.toast.textContent = message;
  els.toast.className = `toast${type ? ` ${type}` : ""}`;
  els.toast.classList.remove("hidden");

  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    els.toast.classList.add("hidden");
  }, 2800);
}

function formatTime(isoString) {
  return new Date(isoString).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatExportTime(isoString) {
  return new Date(isoString).toISOString();
}

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "event";
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}
