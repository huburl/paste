// huburl/paste — pastebin de la famille huburl.
import { watchAuth, signInWithGoogle, logout } from "./auth.js";
import { escapeHtml, formatDateTime, relativeTime, copyText, toast, EXPIRY_CHOICES } from "./utils.js";
import { appSettings } from "./firebase-config.js";
import {
  createPaste, fetchPaste, unlockPaste, recordView, watchMyPastes, pasteStatus,
  togglePasteActive, updatePaste, deletePaste,
} from "./pastes.js";

const $ = (id) => document.getElementById(id);

const LANGUAGES = [
  ["", "Détection automatique"], ["plaintext", "Texte brut"], ["bash", "Bash / Shell"],
  ["c", "C"], ["cpp", "C++"], ["csharp", "C#"], ["css", "CSS"], ["diff", "Diff"], ["go", "Go"],
  ["graphql", "GraphQL"], ["xml", "HTML / XML"], ["ini", "Ini"], ["java", "Java"],
  ["javascript", "JavaScript"], ["json", "JSON"], ["kotlin", "Kotlin"], ["lua", "Lua"],
  ["makefile", "Makefile"], ["markdown", "Markdown"], ["nginx", "Nginx"], ["perl", "Perl"],
  ["php", "PHP"], ["powershell", "PowerShell"], ["python", "Python"], ["r", "R"],
  ["ruby", "Ruby"], ["rust", "Rust"], ["sql", "SQL"], ["swift", "Swift"], ["toml", "TOML"],
  ["typescript", "TypeScript"], ["yaml", "YAML"],
];

function pasteBase() {
  const base = appSettings.pasteUrl || (location.origin + location.pathname.replace(/\/[^/]*$/, ""));
  return base.replace(/\/+$/, "");
}

if ("serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

const params = new URLSearchParams(location.search);
const pasteId = params.get("p");

let currentUser = null;
let unwatchPastes = null;
let editingId = null;

watchAuth((user) => {
  currentUser = user;
  renderAuthUI();
  if (!pasteId) {
    if (user) watchDashboard(user.uid);
    else stopDashboard();
  }
  $("boot").hidden = true;
  $("app").hidden = false;
});

if (pasteId) {
  $("seg-nav").hidden = true;
  $("view-create").hidden = true;
  renderPasteView(pasteId);
} else {
  initLanguageSelect();
  initExpirySelect();
  initCreateForm();
  initTabs();
}

// ------------------------------------------------------------------ en-tête / connexion
function renderAuthUI() {
  $("btn-login-top").hidden = !!currentUser;
  $("user").hidden = !currentUser;
  $("anon-hint").hidden = !!currentUser;
  if (!pasteId) $("seg-nav").hidden = !currentUser;
  if (currentUser) {
    $("user-photo").src = currentUser.photoURL || "";
    $("user-photo").hidden = !currentUser.photoURL;
    $("user-initial").textContent = currentUser.photoURL ? "" : (currentUser.displayName || currentUser.email || "?")[0].toUpperCase();
    $("user-name").textContent = currentUser.displayName || currentUser.email || "";
  }
}

$("btn-login-top").addEventListener("click", () => signInWithGoogle().catch((e) => toast(e.message, "error")));
$("btn-user").addEventListener("click", () => {
  const open = $("user-menu").hidden;
  $("user-menu").hidden = !open;
  $("btn-user").setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (e) => {
  if (!$("user").contains(e.target)) { $("user-menu").hidden = true; $("btn-user").setAttribute("aria-expanded", "false"); }
});
$("btn-logout").addEventListener("click", async () => {
  await logout();
  location.href = ".";
});

function initTabs() {
  $("seg-nav").querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => showView(btn.dataset.view));
  });
}
function showView(view) {
  $("seg-nav").querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.view === view)));
  resetCreateForm();
  $("view-create").hidden = view !== "create";
  $("view-result").hidden = true;
  $("view-dashboard").hidden = view !== "dashboard";
}

// ------------------------------------------------------------------ création / édition
function initLanguageSelect() {
  $("f-lang").innerHTML = LANGUAGES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
}
function initExpirySelect() {
  $("f-expiry").innerHTML = `<option value="">Jamais</option>` +
    EXPIRY_CHOICES.map((c) => `<option value="${c.value}">${c.label}</option>`).join("");
}

function resetCreateForm() {
  editingId = null;
  $("create-title").textContent = "Partager du texte ou du code";
  $("btn-create").textContent = "Créer le lien";
  $("form-create").reset();
  $("field-pass").hidden = true;
  $("f-has-pass").disabled = false;
  $("f-has-pass").checked = false;
  $("f-burn").disabled = false;
}

function initCreateForm() {
  $("f-has-pass").addEventListener("change", (e) => { $("field-pass").hidden = !e.target.checked; });

  $("form-create").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $("f-title").value;
    const content = $("f-content").value;
    const language = $("f-lang").value;
    const password = $("f-has-pass").checked ? $("f-pass").value : "";
    const burnAfterRead = $("f-burn").checked;
    const expiry = EXPIRY_CHOICES.find((c) => c.value === $("f-expiry").value);
    const errEl = $("create-error");
    errEl.textContent = "";
    if (!content.trim()) return;
    if ($("f-has-pass").checked && !password) {
      errEl.textContent = "Saisissez un mot de passe, ou décochez la case.";
      return;
    }
    const btn = $("btn-create");
    btn.disabled = true;
    try {
      if (editingId) {
        await updatePaste(editingId, { title, content, language });
        toast("Paste modifié.");
        showView("dashboard");
      } else {
        const { id } = await createPaste({
          title, content, language, password, burnAfterRead,
          expiryMs: expiry?.ms || null,
          uid: currentUser?.uid || null,
        });
        const url = `${pasteBase()}/?p=${id}`;
        $("result-url").value = url;
        resetCreateForm();
        $("view-create").hidden = true;
        $("view-result").hidden = false;
      }
    } catch (err) {
      errEl.textContent = "Opération impossible, réessayez. (" + (err.message || err.code || "erreur") + ")";
    } finally {
      btn.disabled = false;
    }
  });
}

$("btn-copy-url").addEventListener("click", async () => {
  if (await copyText($("result-url").value)) toast("Lien copié.");
});
$("btn-create-another").addEventListener("click", () => {
  $("view-result").hidden = true;
  $("view-create").hidden = false;
});

// ------------------------------------------------------------------ tableau de bord
function watchDashboard(uid) {
  stopDashboard();
  unwatchPastes = watchMyPastes(uid, renderDashboard, () => toast("Impossible de charger vos pastes.", "error"));
}
function stopDashboard() {
  if (unwatchPastes) unwatchPastes();
  unwatchPastes = null;
}

function badgeFor(status) {
  const kind = { live: "ok", paused: "warn", expired: "warn", read: "" }[status.key] || "";
  return `<span class="badge ${kind}">${escapeHtml(status.label)}</span>`;
}

let lastList = [];
function renderDashboard(list) {
  lastList = list;
  const ul = $("paste-list");
  $("dashboard-empty").hidden = list.length > 0;
  ul.innerHTML = list.map((p) => {
    const status = pasteStatus(p);
    const editable = !p.protected && !p.burnedAt;
    return `<li class="item-row" data-id="${p.id}">
      <div class="item-top">
        <span class="item-title">${escapeHtml(p.title) || "<em>Sans titre</em>"}</span>
        ${badgeFor(status)}
        ${p.protected ? '<span class="badge">Mot de passe</span>' : ""}
        ${p.burnAfterRead ? '<span class="badge rose">Lecture unique</span>' : ""}
        <div class="item-actions">
          <button class="btn btn-sm" data-action="copy">Copier le lien</button>
          ${status.key !== "read" ? `<button class="btn btn-sm" data-action="toggle">${p.active ? "Mettre en pause" : "Réactiver"}</button>` : ""}
          ${editable ? `<button class="btn btn-sm" data-action="edit">Modifier</button>` : ""}
          <button class="btn btn-sm btn-danger-ghost" data-action="delete">Supprimer</button>
        </div>
      </div>
      <div class="item-meta">
        <span>${escapeHtml(p.language) || "texte brut"}</span>
        <span>Créé ${relativeTime(p.createdAt)}</span>
        <span>${p.views} vue${p.views > 1 ? "s" : ""}</span>
        ${p.expiresAt ? `<span>Expire le ${formatDateTime(p.expiresAt)}</span>` : "<span>Pas d’expiration</span>"}
      </div>
    </li>`;
  }).join("");

  ul.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.closest(".item-row").dataset.id;
      const p = list.find((x) => x.id === id);
      const action = btn.dataset.action;
      if (action === "copy") {
        if (await copyText(`${pasteBase()}/?p=${id}`)) toast("Lien copié.");
        return;
      }
      if (action === "edit") {
        editingId = id;
        $("create-title").textContent = "Modifier le paste";
        $("btn-create").textContent = "Enregistrer les modifications";
        $("f-title").value = p.title || "";
        $("f-content").value = p.content || "";
        $("f-lang").value = p.language || "";
        $("f-has-pass").checked = false;
        $("f-has-pass").disabled = true;
        $("f-burn").checked = p.burnAfterRead;
        $("f-burn").disabled = true;
        showViewRaw("create");
        return;
      }
      if (action === "delete" && !confirm("Supprimer définitivement ce paste ?")) return;
      btn.disabled = true;
      try {
        if (action === "toggle") await togglePasteActive(id, !p.active);
        if (action === "delete") await deletePaste(id);
      } catch {
        toast("Action impossible.", "error");
        btn.disabled = false;
      }
    });
  });
}

// Comme showView(), mais sans réinitialiser le formulaire (utilisé pour entrer en mode édition).
function showViewRaw(view) {
  $("seg-nav").querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.view === view)));
  $("view-create").hidden = view !== "create";
  $("view-result").hidden = true;
  $("view-dashboard").hidden = view !== "dashboard";
}

// ------------------------------------------------------------------ lecture d'un paste partagé
async function renderPasteView(id) {
  const root = $("view-paste");
  root.hidden = false;
  $("view-dashboard").hidden = true;

  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) {
    root.innerHTML = cardError("Paste introuvable", "Cette adresse n’est pas valide.");
    return;
  }

  root.innerHTML = `<div class="card" aria-busy="true" style="text-align:center"><div class="spinner" style="margin:0 auto"></div></div>`;

  let data;
  try {
    data = await fetchPaste(id);
  } catch {
    root.innerHTML = cardError("Paste introuvable", "Ce paste n’existe plus : il a peut-être été supprimé, lu (s’il était à lecture unique), mis en pause par son auteur, ou son délai d’expiration est dépassé.");
    return;
  }

  if (data.burnAfterRead) {
    root.innerHTML = `
      <div class="card" style="text-align:center">
        <h1>Paste à lecture unique</h1>
        <p class="intro" style="margin:0 auto 1rem">Ce paste sera détruit dès que vous l’aurez ouvert. Assurez-vous d’être prêt·e à le lire.</p>
        <button id="btn-reveal-paste" class="btn btn-primary" type="button">Afficher le paste</button>
      </div>`;
    $("btn-reveal-paste").addEventListener("click", () => openPaste(id, data, true));
    return;
  }

  openPaste(id, data, false);
}

async function openPaste(id, data, burnAfterRead) {
  const root = $("view-paste");
  let content = data.content;

  if (data.protected) {
    root.innerHTML = passwordCard();
    let failures = 0;
    $("btn-unlock").addEventListener("click", async () => {
      const pass = $("f-unlock-pass").value;
      if (!pass) return;
      const errEl = $("unlock-error");
      $("btn-unlock").disabled = true;
      try {
        content = await unlockPaste(id, pass);
        await recordView(id, burnAfterRead).catch(() => {});
        showPasteContent(data, content, burnAfterRead);
      } catch {
        failures++;
        errEl.textContent = "Mot de passe incorrect.";
        $("btn-unlock").disabled = false;
        await new Promise((r) => setTimeout(r, failures > 3 ? 4000 : 600));
      }
    });
    return;
  }

  await recordView(id, burnAfterRead).catch(() => {});
  showPasteContent(data, content, burnAfterRead);
}

function passwordCard() {
  return `<div class="card" style="max-width:420px;margin:0 auto">
    <h1>Paste protégé</h1>
    <p class="intro">Saisissez le mot de passe communiqué avec ce lien.</p>
    <div class="field"><label for="f-unlock-pass">Mot de passe</label><input type="password" id="f-unlock-pass" autocomplete="off"></div>
    <p id="unlock-error" class="error" role="alert"></p>
    <button id="btn-unlock" class="btn btn-primary wide" type="button">Déverrouiller</button>
  </div>`;
}

function showPasteContent(data, content, wasBurned) {
  const root = $("view-paste");
  root.innerHTML = `
    <div class="card">
      ${wasBurned ? `<p class="badge rose" style="margin-bottom:.75rem">Ce paste vient d’être détruit : il ne sera plus jamais affiché.</p>` : ""}
      <div class="paste-head">
        <h1 style="flex:1">${escapeHtml(data.title) || "Paste sans titre"}</h1>
        ${data.language ? `<span class="badge">${escapeHtml(data.language)}</span>` : ""}
        <button id="btn-copy-content" class="btn btn-sm" type="button">Copier</button>
        <button id="btn-download-content" class="btn btn-sm" type="button">Télécharger</button>
      </div>
      <pre class="paste-code"><code id="paste-code" class="${data.language ? "language-" + data.language : ""}"></code></pre>
    </div>`;
  $("paste-code").textContent = content;
  if (window.hljs) window.hljs.highlightElement($("paste-code"));
  $("btn-copy-content").addEventListener("click", async () => { if (await copyText(content)) toast("Copié."); });
  $("btn-download-content").addEventListener("click", () => {
    import("./utils.js").then(({ downloadBlob }) => {
      downloadBlob(new Blob([content], { type: "text/plain" }), (data.title || "paste") + ".txt");
    });
  });
}

function cardError(title, text) {
  return `<div class="card" style="text-align:center"><h1>${escapeHtml(title)}</h1><p class="intro" style="margin:0 auto">${escapeHtml(text)}</p></div>`;
}
