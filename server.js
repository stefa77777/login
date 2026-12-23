import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";
import fs from "node:fs";

const app = express();
const port = process.env.PORT || 3000;
const jwtSecret = process.env.JWT_SECRET || "development-only-change-this-secret";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.JWT_SECRET) {
  console.warn("Aviso: JWT_SECRET no está definida; se usa una clave de desarrollo. Defínala fuera de pruebas locales.");
}

const DUMMY_HASH = bcrypt.hashSync("dummy-password", 12);

app.use(cors());
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

const asText = (value) => (typeof value === "string" ? value.trim() : "");

function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Se requiere autenticación" });
  }
  let payload;
  try {
    payload = jwt.verify(token, jwtSecret);
  } catch {
    return res.status(401).json({ error: "Token inválido o expirado" });
  }

  const user = db.prepare("SELECT id, username, role, status FROM users WHERE id = ?").get(payload.id);
  if (!user || user.status !== "active") {
    return res.status(401).json({ error: "Usuario inactivo o inexistente" });
  }
  req.user = user;
  next();
}

function requireMenu(...menuKeys) {
  return (req, res, next) => {
    if (req.user.role === "admin") return next();
    const placeholders = menuKeys.map(() => "?").join(", ");
    const allowed = db.prepare(`
      SELECT 1 FROM user_menus um
      JOIN menus m ON m.id = um.menu_id
      WHERE um.user_id = ? AND m.status = 'active' AND m.menu_key IN (${placeholders})
    `).get(req.user.id, ...menuKeys);
    if (!allowed) {
      return res.status(403).json({ error: "No tiene autorización para acceder a esta función" });
    }
    next();
  };
}

app.post("/api/auth/login", (req, res) => {
  const body = req.body ?? {};
  const username = asText(body.username ?? body.identifier);
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) {
    return res.status(400).json({ error: "Usuario y contraseña son obligatorios (enviar JSON con Content-Type: application/json)" });
  }
  const user = db.prepare(`
    SELECT id, name, username, email, password_hash, role, status
    FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)
  `).get(username, username);
  const passwordOk = bcrypt.compareSync(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !passwordOk || user.status !== "active") {
    return res.status(401).json({ error: "Credenciales incorrectas" });
  }
  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    jwtSecret,
    { expiresIn: "8h" }
  );
  res.json({
    token,
    user: { id: user.id, name: user.name, username: user.username, email: user.email, role: user.role }
  });
});

app.post("/api/users", authenticate, requireMenu("users"), (req, res) => {
  const body = req.body ?? {};
  const name = asText(body.name);
  const username = asText(body.username);
  const email = asText(body.email).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";
  const role = body.role ?? "user";
  const status = body.status ?? "active";

  if (!name || !username || !email || !password) {
    return res.status(400).json({ error: "nombre, usuario, correo y contraseña son obligatorios" });
  }
  if (!/^[A-Za-z0-9_.-]{3,50}$/.test(username)) {
    return res.status(400).json({ error: "El usuario debe tener 3-50 caracteres: letras, números, punto, guion o guion bajo" });
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ error: "El correo no tiene un formato válido" });
  }
  if (password.length < 8 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: "La contraseña debe tener entre 8 y 72 caracteres" });
  }
  if (!["admin", "user"].includes(role) || !["active", "inactive"].includes(status)) {
    return res.status(400).json({ error: "Rol o estado inválido" });
  }

  if (role === "admin" && req.user.role !== "admin") {
    return res.status(403).json({ error: "Solo un administrador puede crear administradores" });
  }
  const duplicate = db.prepare(
    "SELECT 1 FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)"
  ).get(username, email);
  if (duplicate) {
    return res.status(409).json({ error: "El usuario o correo ya existe" });
  }
  try {
    const result = db.prepare(`
      INSERT INTO users (name, username, email, password_hash, role, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(name, username, email, bcrypt.hashSync(password, 12), role, status);
    res.status(201).json({ id: Number(result.lastInsertRowid), name, username, email, role, status });
  } catch (error) {
    if (String(error).includes("UNIQUE")) {
      return res.status(409).json({ error: "El usuario o correo ya existe" });
    }
    console.error(error);
    res.status(500).json({ error: "No fue posible crear el usuario" });
  }
});

app.get("/api/users", authenticate, requireMenu("users", "menu_assignment"), (req, res) => {
  const users = db.prepare(`
    SELECT id, name, username, email, role, status, created_at
    FROM users ORDER BY id
  `).all();
  res.json(users);
});

app.get("/api/menus", authenticate, (req, res) => {
  res.json(db.prepare(
    "SELECT id, name, description, route, menu_key, status FROM menus WHERE status = 'active' ORDER BY id"
  ).all());
});

app.get("/api/users/:id/menus", authenticate, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Identificador inválido" });
  if (req.user.role !== "admin" && req.user.id !== id) {
    const canManage = db.prepare(`
      SELECT 1 FROM user_menus um JOIN menus m ON m.id = um.menu_id
      WHERE um.user_id = ? AND m.menu_key = 'menu_assignment' AND m.status = 'active'
    `).get(req.user.id);
    if (!canManage) return res.status(403).json({ error: "Solo puede consultar sus propios menús" });
  }
  const menus = db.prepare(`
    SELECT m.id, m.name, m.description, m.route, m.menu_key, m.status
    FROM menus m JOIN user_menus um ON um.menu_id = m.id
    WHERE um.user_id = ? AND m.status = 'active'
    ORDER BY m.id
  `).all(id);
  res.json(menus);
});

app.put("/api/users/:id/menus", authenticate, requireMenu("menu_assignment"), (req, res) => {
  const id = Number(req.params.id);
  const menuIds = (req.body ?? {}).menuIds;
  if (!Number.isInteger(id)) return res.status(400).json({ error: "Identificador inválido" });
  if (!Array.isArray(menuIds) || !menuIds.every((menuId) => Number.isInteger(menuId))) {
    return res.status(400).json({ error: "menuIds debe ser una lista de identificadores" });
  }
  const user = db.prepare("SELECT id FROM users WHERE id = ?").get(id);
  if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

  const uniqueIds = [...new Set(menuIds)];
  const findMenu = db.prepare("SELECT id, status FROM menus WHERE id = ?");
  const invalid = uniqueIds.filter((menuId) => {
    const menu = findMenu.get(menuId);
    return !menu || menu.status !== "active";
  });
  if (invalid.length) {
    return res.status(400).json({ error: `Menús inexistentes o inactivos: ${invalid.join(", ")}` });
  }

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM user_menus WHERE user_id = ?").run(id);
    const assign = db.prepare("INSERT INTO user_menus (user_id, menu_id) VALUES (?, ?)");
    for (const menuId of uniqueIds) assign.run(id, menuId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    console.error(error);
    return res.status(500).json({ error: "No fue posible actualizar los menús" });
  }
  const menus = db.prepare(`
    SELECT m.id, m.name, m.description, m.route, m.menu_key
    FROM menus m JOIN user_menus um ON um.menu_id = m.id
    WHERE um.user_id = ? ORDER BY m.id
  `).all(id);
  res.json({ userId: id, menuIds: menus.map((menu) => menu.id), menus });
});

app.get("/api/reports", authenticate, requireMenu("reports"), (req, res) => {
  res.json({ title: "Reporte ejecutivo", allowed: true, records: 42, period: "2026" });
});

app.get("/api/openapi.json", (req, res) => {
  const openapi = JSON.parse(fs.readFileSync(path.join(__dirname, "openapi.json"), "utf8"));
  res.json(openapi);
});

app.get("/api-docs", (req, res) => {
  res.send(`<!doctype html><html><head><meta charset="utf-8"><title>API Lockton</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css"></head>
  <body><div id="swagger-ui"></div>
  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>SwaggerUIBundle({url:'/api/openapi.json',dom_id:'#swagger-ui'});</script></body></html>`);
});

app.use((req, res) => res.status(404).json({ error: "Ruta no encontrada" }));

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "El cuerpo de la petición no es un JSON válido" });
  }
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ error: "Petición inválida" });
  }
  console.error(err);
  res.status(500).json({ error: "Error interno del servidor" });
});

app.listen(port, () => console.log(`Aplicación disponible en http://localhost:${port}`));
