const loginView = document.querySelector("#login-view");
const appView = document.querySelector("#app-view");
const loginForm = document.querySelector("#login-form");
const loginError = document.querySelector("#login-error");
let session = null;
let menus = [];

async function api(url, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Error en la solicitud");
  return data;
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginError.textContent = "";
  try {
    const result = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        username: document.querySelector("#username").value.trim(),
        password: document.querySelector("#password").value
      })
    });
    session = result;
    localStorage.setItem("locktonSession", JSON.stringify(result));
    await enterApp();
  } catch (error) {
    loginError.textContent = error.message;
  }
});

document.querySelector("#logout").addEventListener("click", () => {
  localStorage.removeItem("locktonSession");
  session = null;
  appView.classList.add("hidden");
  loginView.classList.remove("hidden");
  location.hash = "";
});

document.querySelector("#menu-toggle").addEventListener("click", () => {
  document.querySelector(".sidebar").classList.toggle("open");
});

async function enterApp() {
  loginView.classList.add("hidden");
  appView.classList.remove("hidden");
  document.querySelector("#current-user").textContent =
    `${session.user.name} · ${session.user.role === "admin" ? "Administrador" : "Usuario"}`;
  menus = await api(`/api/users/${session.user.id}/menus`);
  renderNavigation();
  route();
}

function renderNavigation() {
  const nav = document.querySelector("#main-nav");
  nav.innerHTML = menus.map((menu) =>
    `<a href="#${menu.route}" data-route="${menu.route}">${menu.name}</a>`
  ).join("");
  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => document.querySelector(".sidebar").classList.remove("open"));
  });
}

function getHashRoute() {
  return location.hash.replace("#", "") || (menus[0]?.route || "/dashboard");
}

function ensureMenu(route) {
  return menus.some((menu) => menu.route === route);
}

async function route() {
  const routeName = getHashRoute();
  document.querySelectorAll("#main-nav a").forEach((link) =>
    link.classList.toggle("active", link.dataset.route === routeName)
  );
  const page = document.querySelector("#page");

  if (!ensureMenu(routeName)) {
    page.innerHTML = `
      <h1>Acceso denegado</h1>
      <div class="card"><p>No tiene autorización para acceder a este recurso.</p></div>`;
    return;
  }

  if (routeName === "/dashboard") {
    page.innerHTML = `
      <h1>Panel principal</h1>
      <div class="grid">
        <div class="metric"><span>Menús asignados</span><strong>${menus.length}</strong></div>
        <div class="metric"><span>Perfil</span><strong>${session.user.role === "admin" ? "Admin" : "Usuario"}</strong></div>
      </div>
      <div class="card"><h2>Bienvenido, ${escapeHtml(session.user.name)}</h2>
      <p>Los menús disponibles se obtienen desde la API y están autorizados para su cuenta.</p></div>`;
  } else if (routeName === "/users") {
    await renderUsers();
  } else if (routeName === "/menu-assignment") {
    await renderAssignments();
  } else if (routeName === "/reports") {
    await renderReports();
  }
}

async function renderUsers() {
  const page = document.querySelector("#page");
  try {
    const users = await api("/api/users");
    page.innerHTML = `
      <div class="toolbar"><h1>Administración de usuarios</h1>
        <button id="show-create" class="secondary">Nuevo usuario</button></div>
      <form id="create-user" class="card hidden">
        <h2>Crear usuario</h2>
        <div class="grid">
          <label>Nombre<input name="name" required></label>
          <label>Usuario<input name="username" required></label>
          <label>Correo<input name="email" type="email" required></label>
          <label>Contraseña<input name="password" type="password" minlength="8" required></label>
          <label>Rol<select name="role"><option value="user">Usuario</option><option value="admin">Administrador</option></select></label>
          <label>Estado<select name="status"><option value="active">Activo</option><option value="inactive">Inactivo</option></select></label>
        </div>
        <p id="create-message" class="error"></p>
        <button class="primary" type="submit">Crear usuario</button>
      </form>
      <div class="table-wrap"><table>
        <thead><tr><th>ID</th><th>Nombre</th><th>Usuario</th><th>Correo</th><th>Rol</th><th>Estado</th></tr></thead>
        <tbody>${users.map((user) => `<tr><td>${user.id}</td><td>${escapeHtml(user.name)}</td><td>${escapeHtml(user.username)}</td>
          <td>${escapeHtml(user.email)}</td><td><span class="badge">${user.role}</span></td><td>${user.status}</td></tr>`).join("")}</tbody>
      </table></div>`;

    document.querySelector("#show-create").addEventListener("click", () => {
      document.querySelector("#create-user").classList.toggle("hidden");
    });
    document.querySelector("#create-user").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const message = document.querySelector("#create-message");
      message.textContent = "";
      try {
        await api("/api/users", {
          method: "POST",
          body: JSON.stringify(Object.fromEntries(form.entries()))
        });
        message.className = "success";
        message.textContent = "Usuario creado correctamente.";
        await renderUsers();
      } catch (error) {
        message.className = "error";
        message.textContent = error.message;
      }
    });
  } catch (error) {
    page.innerHTML = `<h1>Administración de usuarios</h1><div class="card">${escapeHtml(error.message)}</div>`;
  }
}

async function renderAssignments() {
  const page = document.querySelector("#page");
  try {
    const [users, allMenus] = await Promise.all([api("/api/users"), api("/api/menus")]);
    page.innerHTML = `
      <h1>Asignación de menús</h1>
      <div class="card">
        <label>Seleccione un usuario
          <select id="assignment-user">
            ${users.map((user) => `<option value="${user.id}">${escapeHtml(user.name)} (${escapeHtml(user.username)})</option>`).join("")}
          </select>
        </label>
        <div id="assignment-options" class="assignment-list"></div>
        <p id="assignment-message" class="success"></p>
        <button id="save-assignment" class="primary">Guardar asignación</button>
      </div>`;

    const userSelect = document.querySelector("#assignment-user");
    async function loadOptions() {
      const assigned = await api(`/api/users/${userSelect.value}/menus`);
      const assignedIds = new Set(assigned.map((menu) => menu.id));
      document.querySelector("#assignment-options").innerHTML = allMenus.map((menu) =>
        `<label class="check-row"><input type="checkbox" value="${menu.id}" ${assignedIds.has(menu.id) ? "checked" : ""}>
          <span><strong>${escapeHtml(menu.name)}</strong><br><small>${escapeHtml(menu.description)}</small></span></label>`
      ).join("");
    }
    await loadOptions();
    userSelect.addEventListener("change", loadOptions);
    document.querySelector("#save-assignment").addEventListener("click", async () => {
      const menuIds = [...document.querySelectorAll("#assignment-options input:checked")].map((input) => Number(input.value));
      try {
        await api(`/api/users/${userSelect.value}/menus`, {
          method: "PUT",
          body: JSON.stringify({ menuIds })
        });
        document.querySelector("#assignment-message").textContent = "Asignación guardada.";
      } catch (error) {
        document.querySelector("#assignment-message").textContent = error.message;
      }
    });
  } catch (error) {
    page.innerHTML = `<h1>Asignación de menús</h1><div class="card">${escapeHtml(error.message)}</div>`;
  }
}

async function renderReports() {
  const page = document.querySelector("#page");
  try {
    const report = await api("/api/reports");
    page.innerHTML = `
      <h1>${escapeHtml(report.title)}</h1>
      <div class="grid">
        <div class="metric"><span>Registros</span><strong>${report.records}</strong></div>
        <div class="metric"><span>Periodo</span><strong>${report.period}</strong></div>
      </div>
      <div class="card"><p>Este recurso requiere que el menú <strong>Reporte ejecutivo</strong> esté asignado.</p></div>`;
  } catch (error) {
    page.innerHTML = `<h1>Reporte ejecutivo</h1><div class="card">${escapeHtml(error.message)}</div>`;
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

window.addEventListener("hashchange", route);

const savedSession = localStorage.getItem("locktonSession");
if (savedSession) {
  try {
    session = JSON.parse(savedSession);
    enterApp().catch(() => {
      localStorage.removeItem("locktonSession");
      session = null;
    });
  } catch {
    localStorage.removeItem("locktonSession");
  }
}
