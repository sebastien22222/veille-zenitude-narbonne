const CONFIG_KEY = "veille-zenitude-supabase-v1";
const APP_NAME = "Veille Zénitude";
const WATCHES = [
  ["commerciale", "Veille commerciale"],
  ["technologique", "Veille technologique"],
  ["reglementaire", "Veille réglementaire"],
  ["concurrentielle", "Veille concurrentielle"],
];
const DEFAULT_DOMAINS = ["accueil", "hébergement", "services", "prix", "commercialisation", "technologie", "conformité", "environnement"];
const EXTERNALITIES = ["Non communiqué", "aucune", "politique", "écologique"];
const CRITERIA = [
  ["score_author", "Auteur", "0 inconnu · 1 identifié · 2 identifié et compétent"],
  ["score_date", "Date", "0 absente · 1 ancienne · 2 à jour"],
  ["score_sources", "Sources", "0 aucune · 1 difficiles à vérifier · 2 vérifiables"],
  ["score_claims", "Propos", "0 rumeur · 1 faits et opinions mêlés · 2 faits recoupés"],
  ["score_intent", "Intention", "0 manipuler · 1 vendre ou convaincre · 2 informer"],
];
const app = document.querySelector("#app");
const dialogs = document.querySelector("#dialogs");
const state = {
  client: null, user: null, role: null, workspaceId: null, workspaceName: "Veille Zénitude Narbonne",
  view: "dashboard", entries: [], sources: [], competitors: [], axes: [], decisions: [],
  settings: null, filters: {}, notice: "", noticeKind: "info", busy: false,
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}
function nc(value) {
  return value == null || String(value).trim() === "" ? "Non communiqué" : String(value);
}
function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}
function titleCase(value) {
  const text = String(value || "");
  if (text === "Non communiqué") return text;
  return text.replace(/(^|[\s-])\S/g, (letter) => letter.toLocaleUpperCase("fr"));
}
function setNotice(text, kind = "info") {
  state.notice = text;
  state.noticeKind = kind;
  render();
}
function noticeHtml() {
  return state.notice ? `<div class="notice ${esc(state.noticeKind)}" role="status">${esc(state.notice)}</div>` : "";
}
function getConfig() {
  try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || "null"); } catch { return null; }
}
function saveConfig(url, key) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify({ url: url.replace(/\/+$/, ""), key }));
}
function displayScore(entry) {
  const values = CRITERIA.map(([key]) => entry[key]);
  if (values.some((value) => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)))) return "À noter";
  return `${values.reduce((sum, value) => sum + Number(value), 0).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}/10`;
}
function numberScore(entry) {
  const values = CRITERIA.map(([key]) => entry[key]);
  if (values.some((value) => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)))) return null;
  return values.reduce((sum, value) => sum + Number(value), 0);
}
function rawTitleKey(title) {
  return String(title || "");
}
function concordanceCount(entry) {
  const key = rawTitleKey(entry.title);
  if (!key) return 1;
  const sources = new Set(state.entries.filter((item) => rawTitleKey(item.title) === key).map((item) => item.source_name));
  return sources.size;
}
function displayDate(value) {
  if (!value || value === "Non communiqué") return "Non communiqué";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}
function entrySortTime(entry) {
  const sourceDate = new Date(entry.source_date);
  if (Number.isFinite(sourceDate.getTime()) && entry.source_date !== "Non communiqué") return sourceDate.getTime();
  const savedDate = new Date(entry.created_at);
  return Number.isFinite(savedDate.getTime()) ? savedDate.getTime() : 0;
}
function pageTitle(view = state.view) {
  if (view === "dashboard") return "Tableau de bord";
  if (view === "terrain") return "Saisie terrain";
  if (view === "axes") return "Axes à perfectionner";
  if (view === "decisions") return "Décisions";
  if (view === "sources") return "Sources et paramètres";
  if (view === "competitors") return "Concurrents";
  if (view === "archives") return "Archives";
  return WATCHES.find(([key]) => key === view)?.[1] || "Veille";
}
function brandHtml() {
  return `<div class="brand"><div class="brand-mark">Z</div><div><strong>Zénitude Narbonne</strong><small>Veille interne</small></div></div>`;
}
function configScreen() {
  app.innerHTML = `<main class="login-wrap"><section class="login-card">
    ${brandHtml()}<div class="eyebrow">Première configuration</div><h1>Connecter l’espace de veille</h1>
    <p class="subtitle">Le propriétaire doit d’abord créer et activer le service sécurisé. Les deux valeurs saisies ici restent dans ce navigateur.</p>
    ${noticeHtml()}
    <form id="config-form" autocomplete="off">
      <div class="field"><label for="supabase-url">Adresse du projet Supabase</label><input id="supabase-url" name="supabase-url" type="url" placeholder="https://votre-projet.supabase.co" required></div>
      <div class="field"><label for="supabase-key">Clé publique (anon / publishable)</label><input id="supabase-key" name="supabase-key" type="password" autocomplete="off" required></div>
      <p class="helper">Ne collez jamais ici la clé « service_role ». La clé publique est protégée par les règles d’accès de la base de données.</p>
      <button class="button" type="submit">Enregistrer et continuer</button>
    </form>
    <p class="helper">Le service Supabase et son schéma doivent d’abord être activés selon le guide fourni dans le dépôt.</p>
  </section></main>`;
}
function loginScreen() {
  app.innerHTML = `<main class="login-wrap"><section class="login-card">
    ${brandHtml()}<div class="eyebrow">Espace réservé à l’équipe</div><h1>Connexion</h1>
    <p class="subtitle">Connectez-vous avec un compte ajouté par l’administrateur du service.</p>
    ${noticeHtml()}
    <form id="login-form">
      <div class="field"><label for="email">Adresse e-mail</label><input id="email" name="email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="password">Mot de passe</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
      <button class="button" type="submit">Se connecter</button>
    </form>
    <p class="helper">Pas encore de compte ? Demandez à l’administrateur de vous en créer un dans Supabase. L’inscription publique est désactivée.</p>
    <button class="button ghost small" data-action="reset-config">Changer la configuration du service</button>
  </section></main>`;
}
function navButton(key, label, icon) {
  return `<button type="button" data-view="${esc(key)}" class="${state.view === key ? "active" : ""}"><span class="nav-icon">${icon}</span>${esc(label)}</button>`;
}
function layout(body) {
  const title = pageTitle();
  const email = state.user?.email || "";
  const initial = email.slice(0, 1).toLocaleUpperCase("fr") || "É";
  app.innerHTML = `<div class="shell">
    <aside class="sidebar">
      ${brandHtml()}
      <div class="nav-label">Espace de veille</div>
      <nav class="nav" aria-label="Navigation principale">
        ${navButton("dashboard", "Tableau de bord", "⌂")}
        <div class="nav-label">Les quatre veilles</div>
        ${navButton("commerciale", "Commerciale", "↗")}
        ${navButton("technologique", "Technologique", "⌘")}
        ${navButton("reglementaire", "Réglementaire", "§")}
        ${navButton("concurrentielle", "Concurrentielle", "◎")}
        <div class="nav-label">Traitement</div>
        ${navButton("terrain", "Saisie terrain", "＋")}
        ${navButton("axes", "Axes à perfectionner", "◇")}
        ${navButton("decisions", "Décisions", "☷")}
        ${navButton("archives", "Archives", "▤")}
        <div class="nav-label">Configuration</div>
        ${navButton("sources", "Sources et paramètres", "⌁")}
        ${navButton("competitors", "Concurrents", "♧")}
      </nav>
      <div class="sidebar-foot"><strong>${esc(state.workspaceName)}</strong><br>Les décisions restent humaines.<br>Aucun résumé automatique n’est produit.</div>
    </aside>
    <main class="main">
      <header class="topbar"><div class="crumb">${esc(state.workspaceName)} <span aria-hidden="true">/</span> ${esc(title)}</div>
        <div class="top-actions"><span class="connection-pill">Connecté</span><div class="user-chip"><span class="avatar">${esc(initial)}</span><span class="user-name">${esc(email)}</span></div><button class="button ghost small" data-action="logout" title="Se déconnecter">Déconnexion</button></div>
      </header>
      <section class="content">${noticeHtml()}${body}</section>
    </main>
  </div>`;
}
function heading(kicker, title, subtitle, actions = "") {
  return `<div class="page-heading"><div><div class="eyebrow">${esc(kicker)}</div><h1>${esc(title)}</h1><p class="subtitle">${esc(subtitle)}</p></div><div class="actions">${actions}</div></div>`;
}
function empty(title, text) {
  return `<div class="empty"><strong>${esc(title)}</strong><p>${esc(text)}</p></div>`;
}
function entryCard(entry, showActions = true) {
  const link = safeUrl(entry.origin_url);
  const score = displayScore(entry);
  const scoreClass = score === "À noter" ? "gold" : "green";
  const groupCount = concordanceCount(entry);
  const externality = entry.externality || "aucune";
  const status = entry.status || "nouveau";
  const editAction = `<button class="button secondary small" data-action="edit-entry" data-id="${esc(entry.id)}">Évaluer / modifier</button>`;
  const archiveAction = status === "archivé"
    ? `<button class="button secondary small" data-action="restore-entry" data-id="${esc(entry.id)}">Restaurer</button>`
    : `<button class="button secondary small" data-action="archive-entry" data-id="${esc(entry.id)}">Archiver</button>`;
  return `<article class="item-card">
    <div class="item-top"><div><h3 class="item-title">${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(nc(entry.title))}</a>` : esc(nc(entry.title))}</h3>
      <div class="item-meta"><span>${esc(nc(entry.source_name))}</span><span>${esc(nc(entry.author))}</span><span>${esc(nc(entry.source_date))}</span></div>
    </div><span class="tag ${scoreClass}">${esc(score)}</span></div>
    <p class="item-excerpt">${esc(nc(entry.excerpt))}</p>
    <div class="item-foot"><div class="tags">
      <span class="tag">${esc(titleCase(entry.watch_type))}</span><span class="tag">${esc(nc(entry.country))}</span>
      <span class="tag ${externality === "aucune" ? "" : "gold"}">${esc(titleCase(externality))}</span>
      <span class="tag">${esc(titleCase(status))}</span>
      ${groupCount > 1 ? `<span class="tag green">${groupCount} sources concordantes (titre identique)</span>` : ""}
      ${link ? `<a class="tag" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Ouvrir la source ↗</a>` : `<span class="tag">Lien : Non communiqué</span>`}
    </div>${showActions ? `<div class="item-actions">${editAction}${archiveAction}</div>` : ""}</div>
  </article>`;
}
function allCards(entries, showActions = true) {
  if (!entries.length) return empty("Aucune information enregistrée", "Les éléments n’apparaîtront ici qu’après une saisie ou une collecte réellement configurée.");
  const groups = new Map();
  for (const entry of entries) {
    const key = rawTitleKey(entry.title);
    const groupKey = key && key !== "non communiqué" ? key : `unique:${entry.id}`;
    groups.set(groupKey, [...(groups.get(groupKey) || []), entry]);
  }
  return `<div class="list">${[...groups.values()].map((group) => group.length > 1
    ? `<section class="item-card"><div class="panel-head"><h2>${esc(nc(group[0].title))}</h2><span class="tag green">${new Set(group.map((item) => item.source_name)).size} sources concordantes · titre identique</span></div><div class="list">${group.map((entry) => entryCard(entry, showActions)).join("")}</div></section>`
    : entryCard(group[0], showActions)).join("")}</div>`;
}
function stat(label, value, note) {
  return `<div class="stat-card"><div class="stat-label">${esc(label)}</div><div class="stat-value">${esc(value)}</div><div class="stat-note">${esc(note)}</div></div>`;
}
function sourceStatusSummary() {
  const failed = state.sources.filter((source) => source.last_status === "échec").length;
  const ok = state.sources.filter((source) => source.last_status === "ok").length;
  return `${ok} active${ok > 1 ? "s" : ""} vérifiée${ok > 1 ? "s" : ""} · ${failed} échec${failed > 1 ? "s" : ""}`;
}
function dashboard() {
  const active = state.entries.filter((entry) => entry.status !== "archivé");
  const scored = active.map(numberScore).filter((score) => score !== null);
  const average = scored.length ? `${(scored.reduce((sum, value) => sum + value, 0) / scored.length).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}/10` : "À noter";
  const priorities = state.axes.filter((axis) => axis.priority === "forte" && axis.answer !== "Non").length;
  const inProgress = state.decisions.filter((decision) => decision.status !== "terminée").length;
  const newEntries = active.filter((entry) => entry.status === "nouveau").slice(0, 5);
  const actions = `<button class="button" data-action="collect">↻ Lancer une collecte</button><button class="button secondary" data-action="open-terrain">＋ Saisie terrain</button>`;
  return `${heading("Pilotage", "Tableau de bord", "Informations brutes, qualification manuelle et suivi des décisions.", actions)}
    <div class="grid stats">
      ${stat("Nouveautés", active.filter((entry) => entry.status === "nouveau").length, "Informations marquées nouvelles")}
      ${stat("Score moyen renseigné", average, `${scored.length} information${scored.length === 1 ? "" : "s"} notée${scored.length === 1 ? "" : "s"}`)}
      ${stat("Axes prioritaires", priorities, "Priorité forte, à traiter ou vérifier")}
      ${stat("Décisions en cours", inProgress, "Décisions non terminées")}
    </div>
    <div class="grid dashboard-grid">
      <section class="panel"><div class="panel-head"><h2>Dernières nouveautés</h2><button class="button ghost small" data-view="commerciale">Voir les veilles →</button></div>${allCards(newEntries)}</section>
      <div class="grid">
        <section class="panel"><div class="panel-head"><h2>État des sources</h2><button class="button ghost small" data-view="sources">Paramètres →</button></div>
          <p class="subtitle">${esc(sourceStatusSummary())}</p>
          ${state.sources.length ? state.sources.slice(0, 5).map((source) => `<div class="source-row"><div><strong>${esc(nc(source.name))}</strong><small>${esc(source.last_checked_at ? displayDate(source.last_checked_at) : "Non communiqué")}</small></div><span class="tag ${source.last_status === "échec" ? "red" : source.last_status === "ok" ? "green" : "gold"}">${esc(nc(source.last_status))}</span></div>`).join("") : empty("Aucune source configurée", "Ajoutez uniquement des flux RSS que vous êtes autorisé à consulter.")}
        </section>
        <section class="panel"><div class="panel-head"><h2>Décisions à suivre</h2><button class="button ghost small" data-view="decisions">Tout voir →</button></div>
          ${state.decisions.filter((decision) => decision.status !== "terminée").slice(0, 4).map(decisionCard).join("") || empty("Aucune décision en cours", "Une décision peut être créée après la qualification d’un axe.")}
        </section>
      </div>
    </div>`;
}
function filtersForm() {
  const countries = [...new Set(state.entries.map((entry) => entry.country).filter((value) => value && value !== "Non communiqué"))].sort();
  const sources = [...new Set(state.entries.map((entry) => entry.source_name).filter((value) => value && value !== "Non communiqué"))].sort();
  return `<form class="filters" id="filters-form">
    <div class="field search"><label for="filter-keyword">Mot-clé</label><input id="filter-keyword" name="keyword" value="${esc(state.filters.keyword || "")}" placeholder="Chercher dans les champs bruts"></div>
    <div class="field"><label for="filter-country">Pays</label><select id="filter-country" name="country"><option value="">Tous</option>${countries.map((value) => `<option ${state.filters.country === value ? "selected" : ""}>${esc(value)}</option>`).join("")}</select></div>
    <div class="field"><label for="filter-source">Source</label><select id="filter-source" name="source"><option value="">Toutes</option>${sources.map((value) => `<option ${state.filters.source === value ? "selected" : ""}>${esc(value)}</option>`).join("")}</select></div>
    <div class="field"><label for="filter-externality">Externalité</label><select id="filter-externality" name="externality"><option value="">Toutes</option>${EXTERNALITIES.map((value) => `<option value="${value}" ${state.filters.externality === value ? "selected" : ""}>${esc(titleCase(value))}</option>`).join("")}</select></div>
    <div class="field"><label for="filter-score">Score</label><select id="filter-score" name="score"><option value="">Tous</option><option value="À noter" ${state.filters.score === "À noter" ? "selected" : ""}>À noter</option><option value="scored" ${state.filters.score === "scored" ? "selected" : ""}>Noté</option><option value="low" ${state.filters.score === "low" ? "selected" : ""}>0–4</option><option value="mid" ${state.filters.score === "mid" ? "selected" : ""}>4,5–7</option><option value="high" ${state.filters.score === "high" ? "selected" : ""}>7,5–10</option></select></div>
    <div class="field"><label for="filter-status">Statut</label><select id="filter-status" name="status"><option value="">Tous</option>${["nouveau", "à suivre", "archivé"].map((value) => `<option value="${esc(value)}" ${state.filters.status === value ? "selected" : ""}>${esc(titleCase(value))}</option>`).join("")}</select></div>
    <div class="field"><label for="filter-from">Date de début</label><input id="filter-from" name="from" type="date" value="${esc(state.filters.from || "")}"></div>
    <div class="field"><label for="filter-to">Date de fin</label><input id="filter-to" name="to" type="date" value="${esc(state.filters.to || "")}"></div>
    <button class="button secondary small" type="submit">Filtrer</button><button class="button ghost small" type="button" data-action="clear-filters">Effacer</button>
  </form>`;
}
function filteredEntries({ archived = false, type = null } = {}) {
  const filters = state.filters;
  return state.entries.filter((entry) => {
    if ((entry.status === "archivé") !== archived) return false;
    if (type && entry.watch_type !== type) return false;
    if (filters.status && entry.status !== filters.status) return false;
    if (filters.keyword) {
      const haystack = [entry.title, entry.excerpt, entry.author, entry.source_name, entry.origin_url].join(" ").toLocaleLowerCase("fr");
      if (!haystack.includes(filters.keyword.toLocaleLowerCase("fr"))) return false;
    }
    if (filters.country && entry.country !== filters.country) return false;
    if (filters.source && entry.source_name !== filters.source) return false;
    if (filters.externality && entry.externality !== filters.externality) return false;
    const score = numberScore(entry);
    if (filters.score === "À noter" && score !== null) return false;
    if (filters.score === "scored" && score === null) return false;
    if (filters.score === "low" && (score === null || score > 4)) return false;
    if (filters.score === "mid" && (score === null || score < 4.5 || score > 7)) return false;
    if (filters.score === "high" && (score === null || score < 7.5)) return false;
    const sourceDate = new Date(entry.source_date);
    if (filters.from && (!Number.isFinite(sourceDate.getTime()) || sourceDate < new Date(`${filters.from}T00:00:00`))) return false;
    if (filters.to && (!Number.isFinite(sourceDate.getTime()) || sourceDate > new Date(`${filters.to}T23:59:59`))) return false;
    return true;
  }).sort((a, b) => entrySortTime(b) - entrySortTime(a));
}
function watchPage(type) {
  const label = WATCHES.find(([key]) => key === type)?.[1] || "Veille";
  const items = filteredEntries({ type });
  const actions = `<button class="button secondary" data-action="export-xlsx">⇩ Exporter Excel</button><button class="button secondary" data-action="print">⇩ Exporter PDF</button><button class="button" data-action="add-entry" data-type="${esc(type)}">＋ Ajouter</button>`;
  return `${heading("Qualification", label, "Les champs affichés reprennent les informations enregistrées sans résumé ni interprétation automatique.", actions)}
    ${filtersForm()}<div class="status-line"><span class="tag">${items.length} résultat${items.length === 1 ? "" : "s"}</span><span class="helper">L’extrait dépend du contenu fourni par la source. Vérifiez les droits de réutilisation.</span></div>
    <div style="height:12px"></div>${allCards(items)}`;
}
function terrainPage() {
  return `${heading("Pilier 1 · Diversifier", "Saisie terrain", "Transmettez une information observée par l’équipe. Les champs non renseignés seront enregistrés comme « Non communiqué ».")}
    <section class="panel" style="max-width:820px"><h2>Nouvelle information</h2>
      <form id="terrain-form">
        ${entryFields(null, "terrain")}
        <button class="button" type="submit">Enregistrer l’information</button>
      </form>
    </section>`;
}
function entryFields(entry = null, mode = "entry", type = "") {
  const value = (key, fallback = "") => esc(entry?.[key] ?? fallback);
  const isTerrain = mode === "terrain";
  return `<div class="form-grid">
    <div class="field wide"><label for="entry-title">Titre</label><input id="entry-title" name="title" value="${value("title")}" placeholder="Saisir le titre tel qu’il apparaît" required></div>
    <div class="field wide"><label for="entry-excerpt">Extrait court</label><textarea id="entry-excerpt" name="excerpt" placeholder="Copier un court extrait autorisé">${value("excerpt")}</textarea><span class="helper">Respectez les droits d’auteur et les conditions de la source. Ne copiez pas un article complet.</span></div>
    <div class="field"><label for="entry-author">Auteur</label><input id="entry-author" name="author" value="${value("author")}" placeholder="Auteur affiché par la source"></div>
    <div class="field"><label for="entry-source">Source</label><input id="entry-source" name="source_name" value="${value("source_name", isTerrain ? "Saisie terrain" : "")}" placeholder="Nom de la source"></div>
    <div class="field"><label for="entry-date">Date de la source</label><input id="entry-date" name="source_date" value="${value("source_date")}" placeholder="Date telle qu’indiquée"></div>
    <div class="field"><label for="entry-url">Lien d’origine</label><input id="entry-url" name="origin_url" type="url" value="${value("origin_url")}" placeholder="https://…"></div>
    <div class="field"><label for="entry-type">Type de veille</label><select id="entry-type" name="watch_type">${WATCHES.map(([key, label]) => `<option value="${key}" ${(entry?.watch_type || type || "commerciale") === key ? "selected" : ""}>${esc(label.replace("Veille ", ""))}</option>`).join("")}</select></div>
    <div class="field"><label for="entry-country">Pays</label><input id="entry-country" name="country" value="${value("country")}" placeholder="Pays ou région"></div>
    <div class="field"><label for="entry-externality">Externalité</label><select id="entry-externality" name="externality">${EXTERNALITIES.map((item) => `<option value="${item}" ${(entry?.externality || "Non communiqué") === item ? "selected" : ""}>${esc(titleCase(item))}</option>`).join("")}</select></div>
    ${!isTerrain ? `<div class="field"><label for="entry-status">Statut</label><select id="entry-status" name="status">${["nouveau", "à suivre", "archivé"].map((item) => `<option ${entry?.status === item ? "selected" : ""}>${esc(item)}</option>`).join("")}</select></div>` : ""}
  </div>
  ${isTerrain ? "" : `<div class="eyebrow" style="margin-top:8px">Étape 1 · Fiabilité sur 10</div>
    <p class="helper">Chaque critère se note de 0 à 2, par demi-point. Le total est calculé uniquement quand les cinq critères sont renseignés.</p>
    <div class="score-grid">${CRITERIA.map(([key, label, rubric]) => `<div class="field"><label for="${key}">${esc(label)}</label><select id="${key}" name="${key}"><option value="">À noter</option>${[0, .5, 1, 1.5, 2].map((n) => `<option value="${n}" ${entry?.[key] === n || entry?.[key] === String(n) ? "selected" : ""}>${String(n).replace(".", ",")}</option>`).join("")}</select><span class="helper">${esc(rubric)}</span></div>`).join("")}</div>`}`;
}
function axisCard(axis) {
  return `<div class="item-card"><div class="item-top"><div><h3 class="item-title">${esc(axis.domain)}</h3><div class="item-meta"><span>Axe : ${esc(axis.answer)}</span><span>Priorité : ${esc(axis.priority)}</span><span>${(axis.entry_ids || []).length} information(s) liée(s)</span></div></div><span class="tag ${axis.priority === "forte" ? "gold" : ""}">${esc(axis.priority)}</span></div>
    ${axis.notes ? `<p class="item-excerpt">${esc(axis.notes)}</p>` : ""}
    <div class="item-foot"><span class="helper">Créé le ${esc(displayDate(axis.created_at))}</span><div class="item-actions"><button class="button secondary small" data-action="edit-axis" data-id="${esc(axis.id)}">Modifier</button><button class="button small" data-action="add-decision" data-axis="${esc(axis.id)}">Créer une décision</button><button class="button danger small" data-action="delete-axis" data-id="${esc(axis.id)}">Supprimer</button></div></div></div>`;
}
function axesPage() {
  const axes = state.axes;
  return `${heading("Étape 2 · Qualifier", "Axes à perfectionner", "L’équipe indique elle-même si un axe existe et définit son domaine et sa priorité.", `<button class="button" data-action="add-axis">＋ Ajouter un axe</button>`)}
    ${axes.length ? `<div class="list">${axes.map(axisCard).join("")}</div>` : empty("Aucun axe enregistré", "Aucun axe n’est prérempli : l’équipe les crée à partir des informations qu’elle a qualifiées.")}`;
}
function decisionCard(decision) {
  const axis = state.axes.find((item) => item.id === decision.axis_id);
  const linked = state.entries.filter((item) => (decision.entry_ids || []).includes(item.id));
  return `<article class="item-card"><div class="item-top"><div><div class="eyebrow">Décision · ${esc(nc(decision.status))}</div><h3 class="item-title">${esc(nc(decision.decision))}</h3><div class="item-meta"><span>Axe : ${esc(axis?.domain || "Non communiqué")}</span><span>Responsable : ${esc(nc(decision.responsible))}</span><span>Échéance : ${esc(nc(decision.due_date))}</span></div></div><span class="tag ${decision.status === "terminée" ? "green" : "gold"}">${esc(nc(decision.status))}</span></div>
    ${linked.length ? `<div class="tags" style="margin-top:13px">${linked.map((item) => `<span class="tag">${esc(nc(item.title))} · ${esc(displayScore(item))}</span>`).join("")}</div>` : `<p class="item-excerpt">Informations liées : Non communiqué</p>`}
    ${decision.follow_up ? `<p class="item-excerpt">${esc(decision.follow_up)}</p>` : ""}
    <div class="item-foot"><span class="helper">Créé le ${esc(displayDate(decision.created_at))}</span><div class="item-actions"><button class="button secondary small" data-action="edit-decision" data-id="${esc(decision.id)}">Modifier</button><button class="button danger small" data-action="delete-decision" data-id="${esc(decision.id)}">Supprimer</button></div></div></article>`;
}
function decisionsPage() {
  return `${heading("Étape 3 · Décider", "Décisions", "La décision, son responsable, son échéance et son suivi sont saisis par l’équipe.", `<button class="button" data-action="add-decision">＋ Nouvelle décision</button>`)}
    ${state.decisions.length ? `<div class="list">${state.decisions.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(decisionCard).join("")}</div>` : empty("Aucune décision enregistrée", "Les décisions sont définies et suivies par l’équipe. Aucune recommandation n’est générée.")}`;
}
function sourceCard(source) {
  const link = safeUrl(source.url);
  return `<div class="source-row"><div><strong>${esc(nc(source.name))}</strong><small>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(link)}</a>` : esc(nc(source.url))}</small><small>${esc(titleCase(source.watch_type))} · ${esc(nc(source.country))} · Vérifiée : ${esc(source.last_checked_at ? displayDate(source.last_checked_at) : "Non communiqué")}</small></div><div class="right"><span class="tag ${source.last_status === "échec" ? "red" : source.last_status === "ok" ? "green" : "gold"}">${esc(nc(source.last_status))}</span><div style="margin-top:7px"><button class="button danger small" data-action="delete-source" data-id="${esc(source.id)}">Retirer</button></div></div></div>`;
}
function sourcesPage() {
  const failures = state.sources.filter((source) => source.last_status === "échec");
  const settings = state.settings || {};
  const domains = settings.domains || [];
  const axes = settings.axis_domains || DEFAULT_DOMAINS;
  return `${heading("Configuration", "Sources et paramètres", "Ajoutez uniquement des flux RSS autorisés. Les sources absentes ne sont pas inventées.", `<button class="button secondary" data-action="collect">↻ Lancer une collecte</button>`)}
    ${failures.length ? `<div class="notice error" style="margin-bottom:14px"><strong>${failures.length} source(s) en échec.</strong> Consultez le détail ci-dessous et dans l’historique des échecs.</div>` : ""}
    <div class="grid setting-grid">
      <section class="panel"><div class="panel-head"><h2>Flux RSS configurés</h2></div>
        <p class="helper">Le collecteur lit les flux RSS/XML fournis par leur éditeur. Aucun réseau social n’est aspiré et aucun blocage n’est contourné.</p>
        <form id="source-form">
          <div class="field"><label for="source-name">Nom de la source</label><input id="source-name" name="name" required></div>
          <div class="field"><label for="source-url">Adresse du flux RSS</label><input id="source-url" name="url" type="url" placeholder="https://…" required></div>
          <div class="form-grid">
            <div class="field"><label for="source-type">Type de veille</label><select id="source-type" name="watch_type">${WATCHES.map(([key, label]) => `<option value="${key}">${esc(label)}</option>`).join("")}</select></div>
            <div class="field"><label for="source-country">Pays</label><input id="source-country" name="country" placeholder="Non communiqué si absent"></div>
            <div class="field"><label for="source-externality">Externalité</label><select id="source-externality" name="externality">${EXTERNALITIES.map((value) => `<option value="${value}" ${value === "Non communiqué" ? "selected" : ""}>${esc(titleCase(value))}</option>`).join("")}</select></div>
          </div>
          <button class="button" type="submit">Ajouter le flux</button>
        </form>
        <div style="height:14px"></div>${state.sources.length ? state.sources.map(sourceCard).join("") : empty("Aucun flux RSS", "Ajoutez une source autorisée ou officielle, par exemple un flux que vous avez vérifié.")}</section>
      <div class="grid">
        <section class="panel"><div class="panel-head"><h2>Paramètres</h2></div>
          <form id="settings-form">
            <div class="field"><label for="settings-email">E-mail du récapitulatif</label><input id="settings-email" name="summary_email" type="email" value="${esc(settings.summary_email === "Non communiqué" ? "" : settings.summary_email || "")}" placeholder="Non communiqué"></div>
            <div class="field"><label for="settings-domains">Domaines de recherche ou mots-clés</label><textarea id="settings-domains" name="domains" placeholder="Un élément par ligne">${esc(domains.join("\n"))}</textarea><span class="helper">Ces valeurs servent à organiser la veille. Elles ne déclenchent pas de recherche Web automatique.</span></div>
            <div class="field"><label for="settings-axes">Domaines des axes à perfectionner</label><textarea id="settings-axes" name="axis_domains">${esc(axes.join("\n"))}</textarea></div>
            <button class="button" type="submit">Enregistrer les paramètres</button>
          </form>
          <div style="height:18px"></div><div class="notice info">Collecte programmée : GitHub Actions (tous les deux jours, sous réserve de disponibilité du service). Le site peut rester fermé. Le récapitulatif e-mail nécessite une clé Resend dans les secrets GitHub.</div>
        </section>
        <section class="panel"><div class="panel-head"><h2>Derniers échecs</h2></div>
          ${failures.length ? failures.map((source) => `<div class="source-row"><div><strong>${esc(nc(source.name))}</strong><small>${esc(nc(source.last_error))}</small><small>${esc(source.last_checked_at ? displayDate(source.last_checked_at) : "Non communiqué")}</small></div><span class="tag red">Échec</span></div>`).join("") : empty("Aucun échec consigné", "L’état n’est connu qu’après une véritable exécution du collecteur.")}
        </section>
      </div>
    </div>`;
}
function competitorsPage() {
  return `${heading("Veille concurrentielle", "Concurrents", "La liste est vide jusqu’à ce que l’équipe renseigne des concurrents à suivre.", `<button class="button" data-action="add-competitor">＋ Ajouter</button>`)}
    <section class="panel">${state.competitors.length ? state.competitors.map((item) => `<div class="simple-row"><div><strong>${esc(item.name)}</strong><small>${esc(nc(item.url))}${item.notes ? ` · ${esc(item.notes)}` : ""}</small></div><button class="button danger small" data-action="delete-competitor" data-id="${esc(item.id)}">Retirer</button></div>`).join("") : empty("Aucun concurrent renseigné", "Aucun nom n’a été prérempli.")}</section>`;
}
function archivesPage() {
  const items = filteredEntries({ archived: true });
  return `${heading("Historique", "Archives", "Les informations archivées restent conservées et exportables selon les filtres.", `<button class="button secondary" data-action="export-xlsx">⇩ Exporter Excel</button><button class="button secondary" data-action="print">⇩ Exporter PDF</button>`)}
    ${filtersForm()}${allCards(items)}`;
}
function render() {
  if (!state.user) {
    if (!getConfig()) configScreen();
    else loginScreen();
    return;
  }
  switch (state.view) {
    case "dashboard": layout(dashboard()); break;
    case "terrain": layout(terrainPage()); break;
    case "axes": layout(axesPage()); break;
    case "decisions": layout(decisionsPage()); break;
    case "sources": layout(sourcesPage()); break;
    case "competitors": layout(competitorsPage()); break;
    case "archives": layout(archivesPage()); break;
    default: layout(watchPage(state.view)); break;
  }
}
async function connect() {
  const config = getConfig();
  if (!config?.url || !config?.key) return;
  try {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    state.client = createClient(config.url, config.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    const { data: { session }, error } = await state.client.auth.getSession();
    if (error) throw error;
    if (session?.user) await establishUser(session.user);
    else render();
  } catch (error) {
    state.client = null;
    state.notice = `Connexion au service impossible : ${error.message || "vérifiez l’adresse, la clé publique et votre connexion Internet."}`;
    state.noticeKind = "error";
    render();
  }
}
async function establishUser(user) {
  state.user = user;
  const { data, error } = await state.client.from("workspace_members")
    .select("workspace_id,role,workspaces(name)")
    .eq("user_id", user.id).maybeSingle();
  if (error) {
    state.user = null;
    state.notice = `Accès au compte impossible : ${error.message}`;
    state.noticeKind = "error";
    render();
    return;
  }
  if (!data) {
    await state.client.auth.signOut();
    state.user = null;
    state.notice = "Ce compte n’a pas encore accès à l’espace. Demandez à l’administrateur de vous ajouter.";
    state.noticeKind = "error";
    render();
    return;
  }
  state.workspaceId = data.workspace_id;
  state.role = data.role;
  state.workspaceName = data.workspaces?.name || "Veille Zénitude Narbonne";
  state.notice = "";
  await refreshData();
}
async function refreshData() {
  async function fetchAll(table) {
    const all = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await state.client.from(table).select("*").eq("workspace_id", state.workspaceId).range(offset, offset + 999);
      if (error) return { error };
      all.push(...(data || []));
      if (!data || data.length < 1000) return { data: all };
    }
  }
  const tables = ["watch_entries", "watch_sources", "competitors", "improvement_axes", "decisions", "workspace_settings"];
  const results = await Promise.all(tables.map((table) => fetchAll(table)));
  const failed = results.find((result) => result.error);
  if (failed) {
    state.notice = `Chargement des informations impossible : ${failed.error.message}`;
    state.noticeKind = "error";
    render();
    return;
  }
  [state.entries, state.sources, state.competitors, state.axes, state.decisions] = results.slice(0, 5).map((result) => result.data || []);
  state.settings = results[5].data?.[0] || { summary_email: null, domains: [], axis_domains: DEFAULT_DOMAINS };
  state.noticeKind = "info";
  render();
}
async function dbResult(query) {
  const { error } = await query;
  if (error) throw error;
  await refreshData();
}
function modal(title, content, subtitle = "") {
  dialogs.innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><div><h2>${esc(title)}</h2><p class="subtitle">${esc(subtitle)}</p></div><button class="button ghost small" data-action="close-modal" aria-label="Fermer">✕</button></div>
    ${content}
  </section></div>`;
  dialogs.querySelector("input,select,textarea")?.focus();
}
function closeModal() { dialogs.replaceChildren(); }
function formValues(form) { return Object.fromEntries(new FormData(form).entries()); }
function ncValue(value) { return value != null && String(value).trim() ? String(value) : "Non communiqué"; }
function toEntryPayload(values, isTerrain = false) {
  const payload = {
    title: ncValue(values.title), excerpt: ncValue(values.excerpt), author: ncValue(values.author),
    source_name: ncValue(values.source_name), source_date: ncValue(values.source_date),
    origin_url: ncValue(values.origin_url), watch_type: values.watch_type || "commerciale",
    country: ncValue(values.country), externality: values.externality || "aucune",
  };
  if (!isTerrain) {
    for (const [key] of CRITERIA) payload[key] = values[key] === "" || values[key] === undefined ? null : Number(values[key]);
    payload.status = values.status || "nouveau";
  } else {
    payload.status = "nouveau";
    for (const [key] of CRITERIA) payload[key] = null;
  }
  return payload;
}
async function createEntry(values, isTerrain, id = null) {
  const payload = toEntryPayload(values, isTerrain);
  if (id) {
    await dbResult(state.client.from("watch_entries").update(payload).eq("id", id).eq("workspace_id", state.workspaceId));
  } else {
    payload.workspace_id = state.workspaceId;
    payload.created_by = state.user.id;
    await dbResult(state.client.from("watch_entries").insert(payload));
  }
}
function openEntry(entry = null, type = "commerciale") {
  const payload = `<form id="entry-form">${entryFields(entry, "entry", type)}
    <div class="modal-actions"><button class="button secondary" type="button" data-action="close-modal">Annuler</button><button class="button" type="submit">Enregistrer</button></div></form>`;
  modal(entry ? "Modifier et noter l’information" : "Ajouter une information", payload, "Aucune note n’est attribuée automatiquement.");
  dialogs.querySelector("#entry-form").dataset.id = entry?.id || "";
}
function openAxis(axis = null) {
  const domains = [...new Set([...(state.settings?.axis_domains || DEFAULT_DOMAINS), ...(axis ? [axis.domain] : [])])];
  const values = state.entries.filter((entry) => entry.status !== "archivé");
  const content = `<form id="axis-form" data-id="${esc(axis?.id || "")}">
    <div class="field"><label for="axis-answer">Axe à perfectionner</label><select id="axis-answer" name="answer">${["Oui", "Non", "À vérifier"].map((value) => `<option ${axis?.answer === value ? "selected" : ""}>${value}</option>`).join("")}</select></div>
    <div class="form-grid"><div class="field"><label for="axis-domain">Domaine</label><select id="axis-domain" name="domain">${domains.map((value) => `<option ${axis?.domain === value ? "selected" : ""}>${esc(value)}</option>`).join("")}</select></div>
      <div class="field"><label for="axis-priority">Priorité</label><select id="axis-priority" name="priority">${["faible", "moyenne", "forte"].map((value) => `<option ${axis?.priority === value ? "selected" : ""}>${value}</option>`).join("")}</select></div></div>
    <div class="field"><label for="axis-notes">Informations liées / notes saisies par l’équipe</label><textarea id="axis-notes" name="notes">${esc(axis?.notes || "")}</textarea></div>
    <div class="field"><label for="axis-entries">Informations liées (facultatif)</label><select id="axis-entries" name="entry_ids" multiple size="5">${values.map((entry) => `<option value="${esc(entry.id)}" ${(axis?.entry_ids || []).includes(entry.id) ? "selected" : ""}>${esc(nc(entry.title))}</option>`).join("")}</select><span class="helper">Maintenez Ctrl (Windows) ou Cmd (Mac) pour sélectionner plusieurs éléments.</span></div>
    <div class="modal-actions"><button class="button secondary" type="button" data-action="close-modal">Annuler</button><button class="button" type="submit">Enregistrer l’axe</button></div></form>`;
  modal(axis ? "Modifier l’axe" : "Nouvel axe", content);
}
function openDecision(decision = null, axisId = "") {
  const axes = state.axes;
  const entries = state.entries.filter((entry) => entry.status !== "archivé");
  const content = `<form id="decision-form" data-id="${esc(decision?.id || "")}">
    <div class="field"><label for="decision-axis">Axe associé</label><select id="decision-axis" name="axis_id"><option value="">Non communiqué</option>${axes.map((axis) => `<option value="${esc(axis.id)}" ${(decision?.axis_id || axisId) === axis.id ? "selected" : ""}>${esc(axis.domain)} · ${esc(axis.priority)}</option>`).join("")}</select></div>
    <div class="field"><label for="decision-text">Décision prise par l’équipe</label><textarea id="decision-text" name="decision" required>${esc(decision?.decision === "Non communiqué" ? "" : decision?.decision || "")}</textarea></div>
    <div class="form-grid"><div class="field"><label for="decision-responsible">Responsable</label><input id="decision-responsible" name="responsible" value="${esc(decision?.responsible === "Non communiqué" ? "" : decision?.responsible || "")}"></div>
      <div class="field"><label for="decision-due">Échéance</label><input id="decision-due" name="due_date" type="date" value="${esc(decision?.due_date === "Non communiqué" ? "" : decision?.due_date || "")}"></div>
      <div class="field"><label for="decision-status">Suivi</label><select id="decision-status" name="status">${["à faire", "en cours", "terminée"].map((value) => `<option ${decision?.status === value ? "selected" : ""}>${value}</option>`).join("")}</select></div></div>
    <div class="field"><label for="decision-followup">Notes de suivi saisies par l’équipe</label><textarea id="decision-followup" name="follow_up">${esc(decision?.follow_up === "Non communiqué" ? "" : decision?.follow_up || "")}</textarea></div>
    <div class="field"><label for="decision-entries">Informations liées (facultatif)</label><select id="decision-entries" name="entry_ids" multiple size="5">${entries.map((entry) => `<option value="${esc(entry.id)}" ${(decision?.entry_ids || []).includes(entry.id) ? "selected" : ""}>${esc(nc(entry.title))} · ${esc(displayScore(entry))}</option>`).join("")}</select><span class="helper">Sélection facultative ; aucune information n’est inventée ou résumée.</span></div>
    <div class="modal-actions"><button class="button secondary" type="button" data-action="close-modal">Annuler</button><button class="button" type="submit">Enregistrer la décision</button></div></form>`;
  modal(decision ? "Modifier la décision" : "Nouvelle décision", content);
}
function openCompetitor() {
  modal("Ajouter un concurrent", `<form id="competitor-form"><div class="field"><label for="competitor-name">Nom</label><input id="competitor-name" name="name" required></div><div class="field"><label for="competitor-url">Site Web (facultatif)</label><input id="competitor-url" name="url" type="url"></div><div class="field"><label for="competitor-notes">Notes (facultatif)</label><textarea id="competitor-notes" name="notes"></textarea></div><div class="modal-actions"><button class="button secondary" type="button" data-action="close-modal">Annuler</button><button class="button" type="submit">Ajouter</button></div></form>`);
}
async function launchCollection(button) {
  if (button) button.disabled = true;
  try {
    const { data: { session } } = await state.client.auth.getSession();
    if (!session) throw new Error("Votre session a expiré. Reconnectez-vous.");
    const { error } = await state.client.functions.invoke("run-collection", { body: {}, headers: { Authorization: `Bearer ${session.access_token}` } });
    if (error) throw error;
    setNotice("La collecte a été demandée. Son résultat apparaîtra après l’exécution du workflow GitHub Actions.", "info");
  } catch (error) {
    setNotice(`Collecte non lancée : ${error.message || "vérifiez que la fonction run-collection et le workflow GitHub sont configurés."}`, "error");
  } finally {
    if (button?.isConnected) button.disabled = false;
  }
}
async function exportXlsx() {
  const archived = state.view === "archives";
  const type = WATCHES.some(([key]) => key === state.view) ? state.view : null;
  const rows = filteredEntries({ archived, type }).map((entry) => ({
    "Titre": nc(entry.title), "Extrait": nc(entry.excerpt), "Auteur": nc(entry.author), "Source": nc(entry.source_name),
    "Date source": nc(entry.source_date), "Lien d’origine": nc(entry.origin_url), "Type de veille": nc(entry.watch_type),
    "Pays": nc(entry.country), "Externalité": nc(entry.externality), "Score / 10": displayScore(entry), "Statut": nc(entry.status),
  }));
  try {
    const XLSX = await import("https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs");
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, sheet, "Veille");
    XLSX.writeFile(workbook, "veille-zenitude.xlsx", { bookType: "xlsx" });
  } catch (error) {
    setNotice(`Export Excel impossible : ${error.message || "la bibliothèque Excel n’est pas accessible."}`, "error");
  }
}
async function onClick(event) {
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    state.view = viewButton.dataset.view;
    state.notice = "";
    render();
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  try {
    if (action === "close-modal" || (action === "backdrop-close" && event.target === button)) closeModal();
    if (action === "reset-config") {
      localStorage.removeItem(CONFIG_KEY);
      state.client = null; state.user = null; state.notice = "";
      render();
    }
    if (action === "logout") { await state.client.auth.signOut(); state.user = null; render(); }
    if (action === "open-terrain") { state.view = "terrain"; render(); }
    if (action === "add-entry") openEntry(null, button.dataset.type || state.view);
    if (action === "edit-entry") openEntry(state.entries.find((item) => item.id === button.dataset.id));
    if (action === "archive-entry" || action === "restore-entry") {
      const status = action === "archive-entry" ? "archivé" : "à suivre";
      await dbResult(state.client.from("watch_entries").update({ status }).eq("id", button.dataset.id).eq("workspace_id", state.workspaceId));
    }
    if (action === "add-axis") openAxis();
    if (action === "edit-axis") openAxis(state.axes.find((item) => item.id === button.dataset.id));
    if (action === "delete-axis" && window.confirm("Supprimer cet axe ? Les décisions associées ne seront pas supprimées.")) {
      await dbResult(state.client.from("improvement_axes").delete().eq("id", button.dataset.id).eq("workspace_id", state.workspaceId));
    }
    if (action === "add-decision") openDecision(null, button.dataset.axis || "");
    if (action === "edit-decision") openDecision(state.decisions.find((item) => item.id === button.dataset.id));
    if (action === "delete-decision" && window.confirm("Supprimer cette décision ?")) {
      await dbResult(state.client.from("decisions").delete().eq("id", button.dataset.id).eq("workspace_id", state.workspaceId));
    }
    if (action === "add-competitor") openCompetitor();
    if (action === "delete-competitor" && window.confirm("Retirer ce concurrent ?")) {
      await dbResult(state.client.from("competitors").delete().eq("id", button.dataset.id).eq("workspace_id", state.workspaceId));
    }
    if (action === "delete-source" && window.confirm("Retirer ce flux ? Les informations déjà collectées sont conservées.")) {
      await dbResult(state.client.from("watch_sources").delete().eq("id", button.dataset.id).eq("workspace_id", state.workspaceId));
    }
    if (action === "clear-filters") { state.filters = {}; render(); }
    if (action === "collect") await launchCollection(button);
    if (action === "export-xlsx") await exportXlsx();
    if (action === "print") window.print();
  } catch (error) {
    setNotice(`Action impossible : ${error.message || error}`, "error");
  }
}
async function onSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const values = formValues(form);
  try {
    if (form.id === "config-form") {
      const url = values["supabase-url"].trim();
      const key = values["supabase-key"].trim();
      if (!/^https:\/\/[^/]+\.supabase\.co\/?$/.test(url)) throw new Error("Utilisez l’adresse HTTPS de votre projet Supabase (…supabase.co).");
      if (!key) throw new Error("La clé publique est obligatoire.");
      saveConfig(url, key);
      state.notice = "";
      await connect();
    }
    if (form.id === "login-form") {
      const { data, error } = await state.client.auth.signInWithPassword({ email: values.email, password: values.password });
      if (error) throw error;
      await establishUser(data.user);
    }
    if (form.id === "terrain-form") {
      await createEntry(values, true);
      state.view = "dashboard";
      state.notice = "Information enregistrée.";
      render();
    }
    if (form.id === "entry-form") {
      await createEntry(values, false, form.dataset.id || null);
      closeModal();
      state.notice = "Information enregistrée.";
      render();
    }
    if (form.id === "axis-form") {
      const selected = [...form.querySelector("#axis-entries").selectedOptions].map((option) => option.value);
      const payload = { workspace_id: state.workspaceId, answer: values.answer, domain: values.domain, priority: values.priority, notes: ncValue(values.notes), entry_ids: selected };
      if (form.dataset.id) await dbResult(state.client.from("improvement_axes").update(payload).eq("id", form.dataset.id).eq("workspace_id", state.workspaceId));
      else await dbResult(state.client.from("improvement_axes").insert({ ...payload, created_by: state.user.id }));
      closeModal();
      state.notice = "Axe enregistré.";
      render();
    }
    if (form.id === "decision-form") {
      const selected = [...form.querySelector("#decision-entries").selectedOptions].map((option) => option.value);
      const payload = { workspace_id: state.workspaceId, axis_id: values.axis_id || null, decision: ncValue(values.decision), responsible: ncValue(values.responsible), due_date: ncValue(values.due_date), status: values.status || "à faire", follow_up: ncValue(values.follow_up), entry_ids: selected };
      if (form.dataset.id) await dbResult(state.client.from("decisions").update(payload).eq("id", form.dataset.id).eq("workspace_id", state.workspaceId));
      else await dbResult(state.client.from("decisions").insert({ ...payload, created_by: state.user.id }));
      closeModal();
      state.notice = "Décision enregistrée.";
      render();
    }
    if (form.id === "source-form") {
      const url = safeUrl(values.url);
      if (!url) throw new Error("L’adresse du flux doit commencer par http:// ou https://.");
      await dbResult(state.client.from("watch_sources").insert({
        workspace_id: state.workspaceId, name: ncValue(values.name), url, watch_type: values.watch_type,
        country: ncValue(values.country), externality: values.externality || "Non communiqué", active: true, last_status: "Non communiqué",
        last_error: "Non communiqué", created_by: state.user.id,
      }));
      state.notice = "Flux ajouté. Il sera vérifié lors de la prochaine collecte.";
      render();
    }
    if (form.id === "settings-form") {
      const domains = values.domains.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const axisDomains = values.axis_domains.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const payload = { workspace_id: state.workspaceId, summary_email: values.summary_email.trim() || "Non communiqué", domains, axis_domains: axisDomains.length ? axisDomains : DEFAULT_DOMAINS, updated_by: state.user.id };
      const existing = await state.client.from("workspace_settings").select("id").eq("workspace_id", state.workspaceId).maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) await dbResult(state.client.from("workspace_settings").update(payload).eq("workspace_id", state.workspaceId));
      else await dbResult(state.client.from("workspace_settings").insert(payload));
      state.notice = "Paramètres enregistrés.";
      render();
    }
    if (form.id === "competitor-form") {
      await dbResult(state.client.from("competitors").insert({ workspace_id: state.workspaceId, name: ncValue(values.name), url: ncValue(values.url), notes: ncValue(values.notes), created_by: state.user.id }));
      closeModal();
      state.notice = "Concurrent ajouté.";
      render();
    }
  } catch (error) {
    state.notice = `Enregistrement impossible : ${error.message || error}`;
    state.noticeKind = "error";
    render();
  }
}
app.addEventListener("click", onClick);
app.addEventListener("submit", onSubmit);
dialogs.addEventListener("click", onClick);
dialogs.addEventListener("submit", onSubmit);
app.addEventListener("change", (event) => {
  if (event.target.closest("#filters-form")) {
    const form = event.target.closest("#filters-form");
    state.filters = formValues(form);
    render();
  }
});
if (getConfig()) connect();
else render();
