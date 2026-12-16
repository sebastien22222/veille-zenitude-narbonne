const CONFIG_KEY = "veille-zenitude-supabase-v1";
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
const state = {
  client: null, workspaceId: null, workspaceName: "Veille Zénitude Narbonne",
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
  const config = getConfig() || {};
  app.innerHTML = `<main class="login-wrap"><section class="login-card">
    ${brandHtml()}<div class="eyebrow">Réglage facultatif du stockage</div><h1>Configurer les données publiques</h1>
    <p class="subtitle">Aucun compte n’est demandé. Cet espace est en lecture seule et tout ce qui est enregistré sera visible publiquement. Sans configuration Supabase, le tableau de bord reste vide.</p>
    ${noticeHtml()}
    <form id="config-form" autocomplete="off">
      <div class="field"><label for="supabase-url">Adresse du projet Supabase</label><input id="supabase-url" name="supabase-url" type="url" value="${esc(config.url || "")}" placeholder="https://votre-projet.supabase.co" required></div>
      <div class="field"><label for="supabase-key">Clé publique (anon / publishable)</label><input id="supabase-key" name="supabase-key" type="password" value="${esc(config.key || "")}" autocomplete="off" required></div>
      <p class="helper">Ne collez jamais ici la clé « service_role ». La clé publique ne protège pas les données : l’accès public est volontaire.</p>
      <button class="button" type="submit">Enregistrer et continuer</button>
    </form>
    <button class="button ghost small" data-action="close-config">Retour au site</button>
    ${config.url ? `<button class="button ghost small" data-action="reset-config">Effacer la configuration locale</button>` : ""}
    <p class="helper">Le propriétaire doit d’abord créer le projet Supabase et appliquer le schéma indiqué dans le guide du dépôt.</p>
  </section></main>`;
}
function navButton(key, label, icon) {
  return `<button type="button" data-view="${esc(key)}" class="${state.view === key ? "active" : ""}"><span class="nav-icon">${icon}</span>${esc(label)}</button>`;
}
function layout(body) {
  const title = pageTitle();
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
        <div class="top-actions"><span class="connection-pill">Lecture publique</span><button class="button ghost small" data-action="configure-service">Configurer les données</button></div>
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
function entryCard(entry) {
  const link = safeUrl(entry.origin_url);
  const score = displayScore(entry);
  const scoreClass = score === "À noter" ? "gold" : "green";
  const groupCount = concordanceCount(entry);
  const externality = entry.externality || "aucune";
  const status = entry.status || "nouveau";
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
    </div></div>
  </article>`;
}
function allCards(entries) {
  if (!entries.length) return empty("Aucune information enregistrée", "Les éléments n’apparaîtront ici qu’après une saisie ou une collecte réellement configurée.");
  const groups = new Map();
  for (const entry of entries) {
    const key = rawTitleKey(entry.title);
    const groupKey = key && key !== "non communiqué" ? key : `unique:${entry.id}`;
    groups.set(groupKey, [...(groups.get(groupKey) || []), entry]);
  }
  return `<div class="list">${[...groups.values()].map((group) => group.length > 1
    ? `<section class="item-card"><div class="panel-head"><h2>${esc(nc(group[0].title))}</h2><span class="tag green">${new Set(group.map((item) => item.source_name)).size} sources concordantes · titre identique</span></div><div class="list">${group.map(entryCard).join("")}</div></section>`
    : entryCard(group[0])).join("")}</div>`;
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
  const actions = `<button class="button secondary" data-view="commerciale">Consulter les veilles →</button>`;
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
  const actions = `<button class="button secondary" data-action="export-xlsx">⇩ Exporter Excel</button><button class="button secondary" data-action="print">⇩ Exporter PDF</button>`;
  return `${heading("Qualification", label, "Les champs affichés reprennent les informations enregistrées sans résumé ni interprétation automatique.", actions)}
    ${filtersForm()}<div class="status-line"><span class="tag">${items.length} résultat${items.length === 1 ? "" : "s"}</span><span class="helper">L’extrait dépend du contenu fourni par la source. Vérifiez les droits de réutilisation.</span></div>
    <div style="height:12px"></div>${allCards(items)}`;
}
function terrainPage() {
  return `${heading("Pilier 1 · Diversifier", "Saisie terrain", "La saisie est désactivée sur ce site public en lecture seule.")}
    <section class="panel">${empty("Saisie indisponible sur le site public", "Les visiteurs ne peuvent pas ajouter ni modifier d’informations. Les enregistrements se font par l’administrateur du service de données.")}</section>`;
}
function axisCard(axis) {
  return `<div class="item-card"><div class="item-top"><div><h3 class="item-title">${esc(axis.domain)}</h3><div class="item-meta"><span>Axe : ${esc(axis.answer)}</span><span>Priorité : ${esc(axis.priority)}</span><span>${(axis.entry_ids || []).length} information(s) liée(s)</span></div></div><span class="tag ${axis.priority === "forte" ? "gold" : ""}">${esc(axis.priority)}</span></div>
    ${axis.notes ? `<p class="item-excerpt">${esc(axis.notes)}</p>` : ""}
    <div class="item-foot"><span class="helper">Créé le ${esc(displayDate(axis.created_at))}</span></div></div>`;
}
function axesPage() {
  const axes = state.axes;
  return `${heading("Étape 2 · Qualifier", "Axes à perfectionner", "Consultation en lecture seule; aucune qualification n’est générée automatiquement.")}
    ${axes.length ? `<div class="list">${axes.map(axisCard).join("")}</div>` : empty("Aucun axe enregistré", "Aucun axe n’est prérempli : l’équipe les crée à partir des informations qu’elle a qualifiées.")}`;
}
function decisionCard(decision) {
  const axis = state.axes.find((item) => item.id === decision.axis_id);
  const linked = state.entries.filter((item) => (decision.entry_ids || []).includes(item.id));
  return `<article class="item-card"><div class="item-top"><div><div class="eyebrow">Décision · ${esc(nc(decision.status))}</div><h3 class="item-title">${esc(nc(decision.decision))}</h3><div class="item-meta"><span>Axe : ${esc(axis?.domain || "Non communiqué")}</span><span>Responsable : ${esc(nc(decision.responsible))}</span><span>Échéance : ${esc(nc(decision.due_date))}</span></div></div><span class="tag ${decision.status === "terminée" ? "green" : "gold"}">${esc(nc(decision.status))}</span></div>
    ${linked.length ? `<div class="tags" style="margin-top:13px">${linked.map((item) => `<span class="tag">${esc(nc(item.title))} · ${esc(displayScore(item))}</span>`).join("")}</div>` : `<p class="item-excerpt">Informations liées : Non communiqué</p>`}
    ${decision.follow_up ? `<p class="item-excerpt">${esc(decision.follow_up)}</p>` : ""}
    <div class="item-foot"><span class="helper">Créé le ${esc(displayDate(decision.created_at))}</span></div></article>`;
}
function decisionsPage() {
  return `${heading("Étape 3 · Décider", "Décisions", "Consultation en lecture seule. Les décisions affichées restent celles saisies par le propriétaire.")}
    ${state.decisions.length ? `<div class="list">${state.decisions.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(decisionCard).join("")}</div>` : empty("Aucune décision enregistrée", "Les décisions sont définies et suivies par l’équipe. Aucune recommandation n’est générée.")}`;
}
function sourceCard(source) {
  const link = safeUrl(source.url);
  return `<div class="source-row"><div><strong>${esc(nc(source.name))}</strong><small>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(link)}</a>` : esc(nc(source.url))}</small><small>${esc(titleCase(source.watch_type))} · ${esc(nc(source.country))} · Vérifiée : ${esc(source.last_checked_at ? displayDate(source.last_checked_at) : "Non communiqué")}</small></div><div class="right"><span class="tag ${source.last_status === "échec" ? "red" : source.last_status === "ok" ? "green" : "gold"}">${esc(nc(source.last_status))}</span></div></div>`;
}
function sourcesPage() {
  const failures = state.sources.filter((source) => source.last_status === "échec");
  const settings = state.settings || {};
  const domains = settings.domains || [];
  const axes = settings.axis_domains || DEFAULT_DOMAINS;
  return `${heading("Configuration", "Sources et paramètres", "Site public en lecture seule. Les sources configurées sont visibles ci-dessous.")}
    ${failures.length ? `<div class="notice error" style="margin-bottom:14px"><strong>${failures.length} source(s) en échec.</strong> Consultez le détail ci-dessous et dans l’historique des échecs.</div>` : ""}
    <div class="grid setting-grid">
      <section class="panel"><div class="panel-head"><h2>Flux RSS configurés</h2></div>
        <p class="helper">Le collecteur lit les flux RSS/XML fournis par leur éditeur. Aucun réseau social n’est aspiré et aucun blocage n’est contourné.</p>
        <div style="height:14px"></div>${state.sources.length ? state.sources.map(sourceCard).join("") : empty("Aucun flux RSS", "Aucun flux n’est configuré dans la base publique.")}</section>
      <div class="grid">
        <section class="panel"><div class="panel-head"><h2>Paramètres</h2></div>
          <div class="field"><label>Domaines configurés</label><p class="subtitle">${domains.length ? esc(domains.join(", ")) : "Non communiqué"}</p></div>
          <div class="field"><label>Domaines des axes à perfectionner</label><p class="subtitle">${axes.length ? esc(axes.join(", ")) : "Non communiqué"}</p></div>
          <p class="helper">L’adresse e-mail de récapitulatif n’est pas publiée sur le site.</p>
          <div style="height:18px"></div><div class="notice info">La collecte nécessite un workflow GitHub Actions actif et ses secrets. Le site statique ne lance pas de collecte en arrière-plan. Le récapitulatif e-mail dépend également de la configuration Resend.</div>
        </section>
        <section class="panel"><div class="panel-head"><h2>Derniers échecs</h2></div>
          ${failures.length ? failures.map((source) => `<div class="source-row"><div><strong>${esc(nc(source.name))}</strong><small>Échec lors du dernier contrôle · ${esc(source.last_checked_at ? displayDate(source.last_checked_at) : "Non communiqué")}</small></div><span class="tag red">Échec</span></div>`).join("") : empty("Aucun échec signalé", "L’état sera connu après une exécution réelle du collecteur.")}
        </section>
      </div>
    </div>`;
}
function competitorsPage() {
  return `${heading("Veille concurrentielle", "Concurrents", "Consultation en lecture seule; aucun concurrent n’est prérempli.")}
    <section class="panel">${state.competitors.length ? state.competitors.map((item) => `<div class="simple-row"><div><strong>${esc(item.name)}</strong><small>${esc(nc(item.url))}${item.notes ? ` · ${esc(item.notes)}` : ""}</small></div></div>`).join("") : empty("Aucun concurrent renseigné", "Aucun nom n’a été prérempli.")}</section>`;
}
function archivesPage() {
  const items = filteredEntries({ archived: true });
  return `${heading("Historique", "Archives", "Les informations archivées restent conservées et exportables selon les filtres.", `<button class="button secondary" data-action="export-xlsx">⇩ Exporter Excel</button><button class="button secondary" data-action="print">⇩ Exporter PDF</button>`)}
    ${filtersForm()}${allCards(items)}`;
}
function render() {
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
  if (!config?.url || !config?.key) {
    state.client = null;
    state.workspaceId = null;
    state.notice = "Accès public en lecture seule. Les données restent vides tant que le propriétaire n’a pas configuré le stockage.";
    state.noticeKind = "info";
    render();
    return;
  }
  try {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    state.client = createClient(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data, error } = await state.client.from("workspaces").select("id,name")
      .eq("name", "Veille Zénitude Narbonne-Centre").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("L’espace public est introuvable. Vérifiez que le schéma Supabase a été appliqué.");
    state.workspaceId = data.id;
    state.workspaceName = data.name;
    state.notice = "";
    await refreshData();
  } catch (error) {
    state.client = null;
    state.workspaceId = null;
    state.notice = `Chargement des données impossible : ${error.message || "vérifiez la configuration publique et votre connexion Internet."}`;
    state.noticeKind = "error";
    render();
  }
}
async function refreshData() {
  if (!state.client || !state.workspaceId) return;
  const columns = {
    watch_entries: "id,workspace_id,title,excerpt,author,source_name,source_date,origin_url,watch_type,country,externality,score_author,score_date,score_sources,score_claims,score_intent,status,created_at",
    watch_sources: "id,workspace_id,name,url,watch_type,country,externality,active,last_status,last_checked_at,created_at",
    competitors: "id,workspace_id,name,url,notes,created_at",
    improvement_axes: "id,workspace_id,answer,domain,priority,notes,entry_ids,created_at",
    decisions: "id,workspace_id,axis_id,entry_ids,decision,responsible,due_date,status,follow_up,created_at",
    workspace_settings: "id,workspace_id,domains,axis_domains,updated_at",
  };
  async function fetchAll(table, select) {
    const all = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await state.client.from(table).select(select)
        .eq("workspace_id", state.workspaceId).range(offset, offset + 999);
      if (error) return { error };
      all.push(...(data || []));
      if (!data || data.length < 1000) return { data: all };
    }
  }
  const tables = Object.entries(columns);
  const results = await Promise.all(tables.map(([table, select]) => fetchAll(table, select)));
  const failed = results.find((result) => result.error);
  if (failed) {
    state.entries = [];
    state.sources = [];
    state.competitors = [];
    state.axes = [];
    state.decisions = [];
    state.settings = null;
    state.notice = `Chargement des informations impossible : ${failed.error.message}`;
    state.noticeKind = "error";
    render();
    return;
  }
  [state.entries, state.sources, state.competitors, state.axes, state.decisions] = results.slice(0, 5).map((result) => result.data || []);
  state.settings = results[5].data?.[0] || { domains: [], axis_domains: DEFAULT_DOMAINS };
  state.noticeKind = "info";
  render();
}
function formValues(form) { return Object.fromEntries(new FormData(form).entries()); }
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
    if (action === "configure-service") configScreen();
    if (action === "close-config") render();
    if (action === "reset-config") {
      localStorage.removeItem(CONFIG_KEY);
      state.client = null;
      state.workspaceId = null;
      state.entries = [];
      state.sources = [];
      state.competitors = [];
      state.axes = [];
      state.decisions = [];
      state.settings = null;
      state.notice = "La configuration locale a été effacée. Le site reste accessible en lecture seule.";
      state.noticeKind = "info";
      render();
    }
    if (action === "clear-filters") { state.filters = {}; render(); }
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
  if (form.id !== "config-form") return;
  const values = formValues(form);
  try {
    const url = values["supabase-url"].trim().replace(/\/$/, "");
    const key = values["supabase-key"].trim();
    if (!/^https:\/\/[^/]+\.supabase\.co$/.test(url)) throw new Error("Utilisez l’adresse HTTPS de votre projet Supabase (…supabase.co).");
    if (!key) throw new Error("La clé publique est obligatoire.");
    saveConfig(url, key);
    state.notice = "Chargement des données publiques…";
    state.noticeKind = "info";
    await connect();
  } catch (error) {
    state.notice = `Enregistrement impossible : ${error.message || error}`;
    state.noticeKind = "error";
    render();
  }
}
app.addEventListener("click", onClick);
app.addEventListener("submit", onSubmit);
app.addEventListener("change", (event) => {
  if (event.target.closest("#filters-form")) {
    const form = event.target.closest("#filters-form");
    state.filters = formValues(form);
    render();
  }
});
if (getConfig()) connect();
else {
  state.notice = "Accès public en lecture seule. Les données restent vides tant que le propriétaire n’a pas configuré le stockage.";
  state.noticeKind = "info";
  render();
}
