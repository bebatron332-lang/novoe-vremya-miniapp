(() => {
  const $ = selector => document.querySelector(selector);
  const statusText = { new: "Новая", assigned: "Назначена", accepted: "Принята", in_progress: "В работе", completed: "Выполнена" };
  let selectedUser = 17001;
  let currentState;
  let users = [];

  async function api(path, options = {}) {
    const response = await fetch(path, { headers: { "content-type": "application/json" }, ...options });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    return data;
  }
  function toast(text) { const el = $("#toast"); el.textContent = text; el.classList.add("show"); setTimeout(() => el.classList.remove("show"), 2400); }
  function setView(name) {
    document.querySelectorAll(".view").forEach(el => el.classList.toggle("hidden", el.id !== `view-${name}`));
    document.querySelectorAll(".tab").forEach(el => el.classList.toggle("active", el.dataset.view === name));
    if (name === "requests") renderRequests();
  }
  async function loadUsers() {
    const result = await api("/test/api/users");
    users = result.users;
    $("#userSelect").innerHTML = users.map(user => `<option value="${user.userId}">${escapeHtml(user.roleName)} · ${escapeHtml(user.name)}</option>`).join("");
    await loadState();
  }
  async function loadState() {
    selectedUser = Number($("#userSelect").value || selectedUser);
    currentState = await api(`/test/api/state?userId=${selectedUser}`);
    $("#greeting").textContent = `Здравствуйте, ${currentState.user.name.split(" ")[1] || currentState.user.name}`;
    $("#addressLine").textContent = currentState.user.address;
    $("#roleName").textContent = currentState.user.roleName;
    $("#activeCount").textContent = currentState.counts.active;
    $("#formAddress").textContent = currentState.user.address;
    renderRequests();
    renderRoleTools();
  }
  function renderRoleTools() {
    const host = $("#roleTools");
    const role = currentState.user.role;
    if (!["dispatcher", "admin", "superadmin"].includes(role)) { host.classList.add("hidden"); host.innerHTML = ""; return; }
    host.classList.remove("hidden");
    host.innerHTML = `<div class="section-title"><div><h2>${role === "dispatcher" ? "Диспетчерская" : "Панель администратора"}</h2><p>Только демонстрационные заявки и исполнители</p></div></div><div class="help-list"><p>Всего тестовых заявок: <b>${currentState.requests.length}</b></p><p>Доступные тестовые сотрудники: <b>${currentState.employees.length}</b></p></div>`;
  }
  function renderRequests() {
    if (!currentState) return;
    const host = $("#requestList");
    if (!currentState.requests.length) { host.innerHTML = '<div class="panel muted">Заявок в доступе нет.</div>'; return; }
    host.innerHTML = currentState.requests.map(row => {
      const tools = [];
      if (currentState.user.role === "employee") {
        const next = { assigned: ["accepted", "Принять"], accepted: ["in_progress", "В работу"], in_progress: ["completed", "Выполнено"] }[row.status];
        if (next) tools.push(`<button data-action="status" data-id="${row.id}" data-status="${next[0]}">${next[1]}</button>`);
      }
      if (["dispatcher", "admin", "superadmin"].includes(currentState.user.role) && !["completed", "closed"].includes(row.status)) {
        const employeeOptions = currentState.employees.map(person => `<option value="${person.userId}" ${Number(row.assignedTo) === Number(person.userId) ? "selected" : ""}>${escapeHtml(person.name)}</option>`).join("");
        tools.push(`<select aria-label="Исполнитель" data-employee-for="${row.id}"><option value="">Выберите сотрудника</option>${employeeOptions}</select><button data-action="assign" data-id="${row.id}">Назначить</button>`);
        if (row.status !== "completed") tools.push(`<button data-action="status" data-id="${row.id}" data-status="in_progress">В работу</button>`);
      }
      return `<article class="request-card"><div class="request-head"><b>№${row.ticket} · ${escapeHtml(row.category)}</b><span class="status" data-status="${row.status}">${statusText[row.status] || escapeHtml(row.status)}</span></div><p class="request-meta">Создана: ${new Date(row.createdAt).toLocaleString("ru-RU")}</p><p class="request-address">⌂ ${escapeHtml(row.address)}</p><p class="request-description">${escapeHtml(row.description)}</p><div class="request-actions">${tools.join("")}</div></article>`;
    }).join("");
  }
  function escapeHtml(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  async function chat(text) {
    const log = $("#chatLog");
    log.insertAdjacentHTML("beforeend", `<div class="chat-message user">${escapeHtml(text)}</div>`);
    const result = await api("/test/api/chat", { method: "POST", body: JSON.stringify({ userId: selectedUser, text }) });
    const buttons = result.message.buttons.flat().map(button => button.text).join(" · ");
    log.insertAdjacentHTML("beforeend", `<div class="chat-message">${escapeHtml(result.message.text)}<br><b>${escapeHtml(buttons)}</b></div>`);
    log.scrollTop = log.scrollHeight;
  }
  document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
  $("#userSelect").addEventListener("change", () => { $("#chatLog").innerHTML = ""; loadState().catch(showError); });
  $("#chatForm").addEventListener("submit", async event => { event.preventDefault(); const input = $("#chatInput"); const text = input.value.trim(); if (!text) return; input.value = ""; try { await chat(text); } catch (error) { showError(error); } });
  document.querySelectorAll("[data-command]").forEach(button => button.addEventListener("click", () => chat(button.dataset.command).catch(showError)));
  $("#requestForm").addEventListener("submit", async event => {
    event.preventDefault(); const data = new FormData(event.currentTarget); const errorNode = $("#formError"); errorNode.classList.add("hidden");
    try { await api("/test/api/requests", { method: "POST", body: JSON.stringify({ userId: selectedUser, category: data.get("category"), phone: data.get("phone"), description: data.get("description") }) }); event.currentTarget.reset(); $("#requestForm [name=phone]").value = "+79990000101"; await loadState(); setView("requests"); toast("Тестовая заявка создана"); }
    catch (error) { errorNode.textContent = error.message; errorNode.classList.remove("hidden"); }
  });
  $("#requestList").addEventListener("click", async event => {
    const button = event.target.closest("button[data-action]"); if (!button) return;
    try {
      if (button.dataset.action === "assign") { const employeeId = $(`[data-employee-for="${CSS.escape(button.dataset.id)}"]`).value; if (!employeeId) throw new Error("Выберите тестового сотрудника"); await api(`/test/api/requests/${encodeURIComponent(button.dataset.id)}/assign`, { method: "POST", body: JSON.stringify({ userId: selectedUser, employeeId: Number(employeeId) }) }); }
      else await api(`/test/api/requests/${encodeURIComponent(button.dataset.id)}/status`, { method: "POST", body: JSON.stringify({ userId: selectedUser, status: button.dataset.status }) });
      await loadState(); toast("Тестовая операция выполнена");
    } catch (error) { showError(error); }
  });
  function showError(error) { toast(error.message || "Ошибка локального теста"); }
  if (window.WebApp) { $("#modeBadge").textContent = `MAX Bridge · ${window.WebApp.platform || "MAX"} · локальный тест`; }
  loadUsers().catch(showError);
})();
