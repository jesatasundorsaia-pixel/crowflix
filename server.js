require("dotenv").config();

const express = require("express");
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  if (isProduction) throw new Error("Set SESSION_SECRET to a random string of at least 32 characters.");
  console.warn("Warning: set a long random SESSION_SECRET in .env before deployment.");
}

const db = new Database(path.join(dataDir, "crowflix.sqlite"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS favorites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(user_id, game_id)
  );
  CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    image_url TEXT NOT NULL,
    download_url TEXT NOT NULL DEFAULT '',
    featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const starterGames = [
  ["Cyberpunk 2077", "Action RPG", "Explore a neon-soaked open world in this futuristic action RPG.", "https://images.unsplash.com/photo-1605899435973-ca2d1a8861cf?auto=format&fit=crop&w=1000&q=85", "https://www.cyberpunk.net/", 1],
  ["Valorant", "Tactical Shooter", "Team-based tactical shooter where precision and strategy matter.", "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=1000&q=85", "https://playvalorant.com/", 1],
  ["Minecraft", "Sandbox", "Build, explore, and survive in an endlessly creative block world.", "https://images.unsplash.com/photo-1627856013091-fed6e4e30025?auto=format&fit=crop&w=1000&q=85", "https://www.minecraft.net/", 1],
  ["Apex Legends", "Battle Royale", "Choose your legend and squad up in a fast-paced battle royale.", "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=1000&q=85", "https://www.ea.com/games/apex-legends", 0],
  ["Elden Ring", "Action RPG", "Journey through a mysterious fantasy world full of challenges.", "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?auto=format&fit=crop&w=1000&q=85", "https://en.bandainamcoent.eu/elden-ring/elden-ring", 0],
  ["Rocket League", "Sports", "High-octane car football with competitive online matches.", "https://images.unsplash.com/photo-1511882150382-421056c89033?auto=format&fit=crop&w=1000&q=85", "https://www.rocketleague.com/", 0]
];
if (db.prepare("SELECT COUNT(*) AS count FROM games").get().count === 0) {
  const insert = db.prepare("INSERT INTO games (title,category,description,image_url,download_url,featured) VALUES (?,?,?,?,?,?)");
  const seed = db.transaction(() => starterGames.forEach(game => insert.run(...game)));
  seed();
}

async function seedAdmin() {
  const email = String(process.env.ADMIN_EMAIL || "admin@crowflix.local").trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || "");
  if (!password || password.length < 12) {
    if (isProduction) throw new Error("Set ADMIN_PASSWORD to at least 12 characters.");
    console.warn("Admin account not seeded: set ADMIN_PASSWORD (12+ characters) in .env.");
    return;
  }
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (!existing) {
    const hash = await bcrypt.hash(password, 12);
    db.prepare("INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,'admin')")
      .run(process.env.ADMIN_NAME || "CrowFlix Admin", email, hash);
    console.log(`Admin account created for ${email}`);
  }
}

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "data:", "https:"],
      scriptSrc: ["'self'"],
      connectSrc: ["'self'"],
      upgradeInsecureRequests: isProduction ? [] : null
    }
  }
}));
app.use(express.json({ limit: "30kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: dataDir, table: "sessions" }),
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret-please",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
}));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: "draft-7", legacyHeaders: false });
const gameSelect = "SELECT id,title,category,description,image_url,download_url,featured,created_at FROM games";
const safeUser = user => user ? ({ id: user.id, name: user.name, email: user.email, role: user.role }) : null;
const currentUser = req => req.session.user || null;
const requireAuth = (req, res, next) => currentUser(req) ? next() : res.status(401).json({ error: "Please log in first." });
const requireAdmin = (req, res, next) => currentUser(req)?.role === "admin" ? next() : res.status(403).json({ error: "Admin access required." });
const clean = value => typeof value === "string" ? value.trim() : "";

app.get("/api/me", (req, res) => res.json({ user: currentUser(req) }));

app.post("/api/signup", authLimiter, async (req, res) => {
  const name = clean(req.body.name);
  const email = clean(req.body.email).toLowerCase();
  const password = typeof req.body.password === "string" ? req.body.password : "";
  if (name.length < 2 || name.length > 60) return res.status(400).json({ error: "Name must be 2–60 characters." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return res.status(400).json({ error: "Enter a valid email address." });
  if (password.length < 8 || password.length > 72) return res.status(400).json({ error: "Password must be 8–72 characters." });
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = db.prepare("INSERT INTO users (name,email,password_hash) VALUES (?,?,?)").run(name, email, hash);
    req.session.regenerate(err => {
      if (err) return res.status(500).json({ error: "Could not start session." });
      req.session.user = safeUser(db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid));
      res.status(201).json({ user: req.session.user });
    });
  } catch (error) {
    if (String(error.code).includes("SQLITE_CONSTRAINT")) return res.status(409).json({ error: "An account with that email already exists." });
    res.status(500).json({ error: "Could not create account." });
  }
});

app.post("/api/login", authLimiter, async (req, res) => {
  const email = clean(req.body.email).toLowerCase();
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: "Email or password is incorrect." });
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: "Could not start session." });
    req.session.user = safeUser(user);
    res.json({ user: req.session.user });
  });
});

app.post("/api/logout", requireAuth, (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get("/api/favorites", requireAuth, (req, res) => {
  const games = db.prepare("SELECT games.id,games.title,games.category,games.description,games.image_url,games.download_url,games.featured,games.created_at FROM games INNER JOIN favorites f ON f.game_id=games.id WHERE f.user_id=? ORDER BY f.created_at DESC").all(currentUser(req).id);
  res.json({ games });
});

app.post("/api/favorites/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || !db.prepare("SELECT id FROM games WHERE id=?").get(id)) return res.status(404).json({ error: "Game not found." });
  db.prepare("INSERT OR IGNORE INTO favorites(user_id,game_id) VALUES(?,?)").run(currentUser(req).id, id);
  res.json({ ok: true });
});

app.delete("/api/favorites/:id", requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare("DELETE FROM favorites WHERE user_id=? AND game_id=?").run(currentUser(req).id, id);
  res.json({ ok: true });
});

app.get("/api/games", (req, res) => {
  const q = clean(req.query.q).slice(0, 80);
  const games = q
    ? db.prepare(`${gameSelect} WHERE title LIKE ? OR category LIKE ? OR description LIKE ? ORDER BY featured DESC, title COLLATE NOCASE`)
        .all(`%${q}%`, `%${q}%`, `%${q}%`)
    : db.prepare(`${gameSelect} ORDER BY featured DESC, title COLLATE NOCASE`).all();
  res.json({ games });
});

app.get("/api/admin/stats", requireAuth, requireAdmin, (req, res) => {
  res.json({
    users: db.prepare("SELECT COUNT(*) AS count FROM users WHERE role='user'").get().count,
    games: db.prepare("SELECT COUNT(*) AS count FROM games").get().count
  });
});

app.post("/api/admin/games", requireAuth, requireAdmin, (req, res) => {
  const title = clean(req.body.title);
  const category = clean(req.body.category);
  const description = clean(req.body.description);
  const imageUrl = clean(req.body.image_url);
  const downloadUrl = clean(req.body.download_url);
  const featured = req.body.featured ? 1 : 0;
  if (title.length < 2 || title.length > 90 || category.length < 2 || category.length > 50 || description.length < 5 || description.length > 500) {
    return res.status(400).json({ error: "Check title, category and description lengths." });
  }
  const validUrl = value => !value || (value.length <= 1000 && /^https:\/\/\S+$/i.test(value));
  if (!validUrl(imageUrl) || !validUrl(downloadUrl) || !imageUrl) return res.status(400).json({ error: "Image and download links must be valid HTTPS URLs (download link can be blank)." });
  const result = db.prepare("INSERT INTO games (title,category,description,image_url,download_url,featured) VALUES (?,?,?,?,?,?)")
    .run(title, category, description, imageUrl, downloadUrl, featured);
  res.status(201).json({ game: db.prepare(`${gameSelect} WHERE id=?`).get(result.lastInsertRowid) });
});

app.delete("/api/admin/games/:id", requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Invalid game ID." });
  const result = db.prepare("DELETE FROM games WHERE id=?").run(id);
  if (!result.changes) return res.status(404).json({ error: "Game not found." });
  res.json({ ok: true });
});

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong." });
});

seedAdmin().then(() => {
  app.listen(PORT, () => console.log(`CrowFlix running at http://localhost:${PORT}`));
}).catch(error => {
  console.error(error);
  process.exit(1);
});
