import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";

const dataDir = path.resolve("data");
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, "lockton.db");
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('admin', 'user')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS menus (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    route TEXT NOT NULL UNIQUE,
    menu_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive'))
  );
  CREATE TABLE IF NOT EXISTS user_menus (
    user_id INTEGER NOT NULL,
    menu_id INTEGER NOT NULL,
    PRIMARY KEY (user_id, menu_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (menu_id) REFERENCES menus(id) ON DELETE CASCADE
  );
`);

export function initializeDatabase() {
  const menuCount = db.prepare("SELECT COUNT(*) AS count FROM menus").get().count;
  if (menuCount === 0) {
    const insertMenu = db.prepare(
      "INSERT INTO menus (name, description, route, menu_key) VALUES (?, ?, ?, ?)"
    );
    const menus = [
      ["Panel principal", "Resumen general del sistema", "/dashboard", "dashboard"],
      ["Usuarios", "Crear y consultar usuarios", "/users", "users"],
      ["Asignación de menús", "Administrar accesos por usuario", "/menu-assignment", "menu_assignment"],
      ["Reporte ejecutivo", "Indicadores restringidos", "/reports", "reports"]
    ];
    for (const menu of menus) insertMenu.run(...menu);
  }

  const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (name, username, email, password_hash, role)
      VALUES (?, ?, ?, ?, ?)
    `);
    const adminHash = bcrypt.hashSync("Admin123!", 12);
    const anaHash = bcrypt.hashSync("Stefa102!", 12);
    const carlosHash = bcrypt.hashSync("Carlos123!", 12);
    const ana2Hash = bcrypt.hashSync("Ana12345!", 12);

    const admin = insertUser.run("Administrador", "admin", "admin@lockton.local", adminHash, "admin");
    const ana = insertUser.run("Stefania", "Stefania", "stefania@lockton.local", anaHash, "user");
    const carlos = insertUser.run("Carlos Ruiz", "carlos", "carlos@lockton.local", carlosHash, "user");
    const ana2 = insertUser.run("Ana López", "ana", "ana@lockton.local", ana2Hash, "user");

    const findMenu = db.prepare("SELECT id FROM menus WHERE menu_key = ?");
    const assign = db.prepare("INSERT INTO user_menus (user_id, menu_id) VALUES (?, ?)");
    const menuKeys = ["dashboard", "users", "menu_assignment", "reports"];
    for (const key of menuKeys) assign.run(admin.lastInsertRowid, findMenu.get(key).id);

    assign.run(ana.lastInsertRowid, findMenu.get("dashboard").id);
    assign.run(ana.lastInsertRowid, findMenu.get("reports").id);

    assign.run(carlos.lastInsertRowid, findMenu.get("dashboard").id);
    assign.run(carlos.lastInsertRowid, findMenu.get("users").id);
  }
}

initializeDatabase();
