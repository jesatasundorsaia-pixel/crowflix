const $ = selector => document.querySelector(selector);
const state = { user: null, games: [], favorites: new Set(), mode: "signup", category: "all" };

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[char]));
}
function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.remove("hidden");
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.add("hidden"), 2800);
}
function renderGames(games) {
  state.games = games;
  const categories = [...new Set(games.map(game => game.category))].sort();
  const filter = $("#categoryFilters");
  const active = state.category;
  filter.innerHTML = `<button class="category-chip ${active === "all" ? "selected" : ""}" data-category="all">ALL GAMES</button><button class="category-chip ${active === "saved" ? "selected" : ""}" data-category="saved">♥ SAVED</button>` + categories.map(category => `<button class="category-chip ${active === category ? "selected" : ""}" data-category="${escapeHtml(category)}">${escapeHtml(category.toUpperCase())}</button>`).join("");
  filter.querySelectorAll("button").forEach(button => button.addEventListener("click", () => { state.category = button.dataset.category; applyFilters(); }));
  applyFilters();
}
function applyFilters() {
  const query = $("#searchInput").value.trim().toLowerCase();
  let games = state.games.filter(game => {
    const matchesQuery = !query || `${game.title} ${game.category} ${game.description}`.toLowerCase().includes(query);
    const matchesCategory = state.category === "all" || (state.category === "saved" ? state.favorites.has(game.id) : game.category === state.category);
    return matchesQuery && matchesCategory;
  });
  $("#gameCount").textContent = `${games.length.toString().padStart(2,"0")} GAMES AVAILABLE`;
  $("#emptyState").classList.toggle("hidden", games.length !== 0);
  $("#gameGrid").innerHTML = games.map(game => `
    <article class="game-card" data-id="${game.id}">
      <button class="favorite-btn ${state.favorites.has(game.id) ? "is-saved" : ""}" data-favorite="${game.id}" aria-label="Save ${escapeHtml(game.title)}">♥</button>
      <div class="game-cover" data-open="${game.id}"><img src="${escapeHtml(game.image_url)}" alt="${escapeHtml(game.title)} cover" loading="lazy" onerror="this.src='https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=1000&q=80'">
      ${game.featured ? '<span class="featured-tag">✦ FEATURED</span>' : ''}</div>
      <div class="game-info" data-open="${game.id}"><div class="game-category">${escapeHtml(game.category)}</div><h3>${escapeHtml(game.title)}</h3><p>${escapeHtml(game.description)}</p><span class="game-link">VIEW GAME DETAILS ↗</span></div>
    </article>`).join("");
  $("#gameGrid").querySelectorAll("[data-open]").forEach(el => el.addEventListener("click", () => showGame(Number(el.dataset.open))));
  $("#gameGrid").querySelectorAll("[data-favorite]").forEach(button => button.addEventListener("click", async event => {
    event.stopPropagation();
    if (!state.user) return openAuth("login");
    const id = Number(button.dataset.favorite);
    try {
      if (state.favorites.has(id)) { await api(`/api/favorites/${id}`, { method: "DELETE" }); state.favorites.delete(id); }
      else { await api(`/api/favorites/${id}`, { method: "POST", body: "{}" }); state.favorites.add(id); }
      applyFilters();
    } catch (error) { toast(error.message); }
  }));
}
async function loadGames(query = "") {
  try {
    const data = await api(`/api/games?q=${encodeURIComponent(query)}`);
    state.games = data.games;
    applyFilters();
  } catch (error) { $("#gameGrid").innerHTML = `<p class="form-message">${escapeHtml(error.message)}</p>`; }
}
function showGame(id) {
  const game = state.games.find(item => item.id === id); if (!game) return;
  $("#detailImage").src = game.image_url;
  $("#detailImage").alt = game.title;
  $("#detailCategory").textContent = game.category;
  $("#gameModalTitle").textContent = game.title;
  $("#detailDescription").textContent = game.description;
  const link = $("#detailLink");
  if (game.download_url) { link.href = game.download_url; link.classList.remove("hidden"); }
  else { link.classList.add("hidden"); }
  $("#gameModal").classList.remove("hidden");
}
function setUser(user) {
  state.user = user;
  const chip = $("#userChip");
  if (user) {
    $("#loginOpen").classList.add("hidden"); $("#signupOpen").classList.add("hidden");
    chip.textContent = user.name + (user.role === "admin" ? " · ADMIN ⚙" : " · LOG OUT");
    chip.classList.remove("hidden");
    api("/api/favorites").then(data => { state.favorites = new Set(data.games.map(game => game.id)); applyFilters(); }).catch(() => {});
  } else {
    state.favorites.clear();
    $("#loginOpen").classList.remove("hidden"); $("#signupOpen").classList.remove("hidden"); chip.classList.add("hidden");
    applyFilters();
  }
}
function openAuth(mode = "signup") {
  state.mode = mode; updateAuthMode(); $("#authMessage").textContent = ""; $("#authForm").reset(); $("#authModal").classList.remove("hidden");
}
function updateAuthMode() {
  const signup = state.mode === "signup";
  $("#modalTitle").textContent = signup ? "CREATE YOUR ACCOUNT" : "WELCOME BACK";
  $("#nameField").classList.toggle("hidden", !signup);
  $("#nameField").querySelector("input").required = signup;
  $("#authSubmit").innerHTML = signup ? "Create account <span>→</span>" : "Log in <span>→</span>";
  document.querySelectorAll(".auth-tabs button").forEach(button => button.classList.toggle("selected", button.dataset.mode === state.mode));
}
async function refreshAdmin() {
  if (state.user?.role !== "admin") return;
  const [stats, games] = await Promise.all([api("/api/admin/stats"), api("/api/games")]);
  $("#statUsers").textContent = stats.users; $("#statGames").textContent = stats.games;
  $("#adminGameList").innerHTML = games.games.map(game => `<div class="admin-game-row"><span>${escapeHtml(game.title)} <small>· ${escapeHtml(game.category)}</small></span><button class="delete-btn" data-delete="${game.id}">Delete</button></div>`).join("");
  $("#adminGameList").querySelectorAll("[data-delete]").forEach(button => button.addEventListener("click", async () => {
    if (!confirm("Remove this game from CrowFlix?")) return;
    try { await api(`/api/admin/games/${button.dataset.delete}`, { method: "DELETE" }); toast("Game removed."); await refreshAdmin(); await loadGames($("#searchInput").value); }
    catch (error) { toast(error.message); }
  }));
}
function openAdmin() {
  if (state.user?.role !== "admin") return;
  $("#adminPanel").classList.remove("hidden");
  refreshAdmin().catch(error => toast(error.message));
}

$("#year").textContent = new Date().getFullYear();
loadGames();
api("/api/me").then(data => setUser(data.user)).catch(() => setUser(null));
$("#loginOpen").addEventListener("click", () => openAuth("login"));
$("#signupOpen").addEventListener("click", () => openAuth("signup"));
$("#heroSignup").addEventListener("click", () => openAuth("signup"));
$("#ctaSignup").addEventListener("click", () => openAuth("signup"));
$("#modalClose").addEventListener("click", () => $("#authModal").classList.add("hidden"));
$("#gameModalClose").addEventListener("click", () => $("#gameModal").classList.add("hidden"));
$("#adminClose").addEventListener("click", () => $("#adminPanel").classList.add("hidden"));
$("#authModal").addEventListener("click", event => { if (event.target === $("#authModal")) $("#authModal").classList.add("hidden"); });
$("#gameModal").addEventListener("click", event => { if (event.target === $("#gameModal")) $("#gameModal").classList.add("hidden"); });
document.querySelectorAll(".auth-tabs button").forEach(button => button.addEventListener("click", () => { state.mode = button.dataset.mode; updateAuthMode(); $("#authMessage").textContent = ""; }));
$("#authForm").addEventListener("submit", async event => {
  event.preventDefault(); const form = new FormData(event.currentTarget);
  const payload = { name: form.get("name"), email: form.get("email"), password: form.get("password") };
  $("#authSubmit").disabled = true; $("#authMessage").textContent = "";
  try {
    const data = await api(state.mode === "signup" ? "/api/signup" : "/api/login", { method: "POST", body: JSON.stringify(payload) });
    setUser(data.user); $("#authModal").classList.add("hidden"); toast(`Welcome${data.user.name ? ", " + data.user.name : ""}!`);
  } catch (error) { $("#authMessage").textContent = error.message; }
  finally { $("#authSubmit").disabled = false; }
});
$("#userChip").addEventListener("click", async () => {
  if (state.user?.role === "admin") { openAdmin(); return; }
  if (!state.user) return;
  if (confirm("Log out of CrowFlix?")) {
    try { await api("/api/logout", { method: "POST", body: "{}" }); setUser(null); toast("You are logged out."); }
    catch (error) { toast(error.message); }
  }
});
$("#searchInput").addEventListener("input", () => applyFilters());
document.addEventListener("keydown", event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); $("#searchInput").focus(); }
  if (event.key === "Escape") { $("#authModal").classList.add("hidden"); $("#gameModal").classList.add("hidden"); $("#adminPanel").classList.add("hidden"); }
});
$("#addGameForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const payload = Object.fromEntries(form.entries()); payload.featured = form.has("featured");
  $("#adminMessage").textContent = "";
  try {
    await api("/api/admin/games", { method: "POST", body: JSON.stringify(payload) });
    event.currentTarget.reset(); $("#adminMessage").textContent = "Game added successfully.";
    await refreshAdmin(); await loadGames($("#searchInput").value);
  } catch (error) { $("#adminMessage").textContent = error.message; }
});
