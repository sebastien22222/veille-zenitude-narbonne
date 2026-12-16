#!/usr/bin/env python3
"""Collect only configured RSS/Atom feeds; never summarizes source content."""

from __future__ import annotations

import hashlib
import html
import ipaddress
import json
import os
import re
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parseaddr

HOTEL_WORKSPACE = "Veille Zénitude Narbonne-Centre"
MAX_FEED_BYTES = 2_000_000
MAX_EXCERPT_LENGTH = 400
USER_AGENT = "Veille-Zenitude-Narbonne/1.0 (authorized RSS reader)"


def non_communique(value: str | None) -> str:
    if value is None:
        return "Non communiqué"
    clean = value.strip()
    return clean if clean else "Non communiqué"


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def child_text(node: ET.Element, *names: str) -> str | None:
    wanted = {name.lower() for name in names}
    for child in list(node):
        if local_name(child.tag) in wanted:
            value = "".join(child.itertext()).strip()
            if value:
                return value
    return None


def item_link(node: ET.Element) -> str | None:
    for child in list(node):
        if local_name(child.tag) != "link":
            continue
        href = child.attrib.get("href")
        if href:
            return href.strip()
        if child.text and child.text.strip():
            return child.text.strip()
    return None


def parse_feed(xml_data: bytes) -> list[dict[str, str]]:
    root = ET.fromstring(xml_data)
    items = [node for node in root.iter() if local_name(node.tag) in {"item", "entry"}]
    parsed = []
    for item in items:
        title = child_text(item, "title")
        excerpt = child_text(item, "description", "summary", "content", "encoded")
        author = child_text(item, "author", "creator", "name")
        published = child_text(item, "pubdate", "published", "updated", "date")
        link = item_link(item)
        if excerpt and len(excerpt) > MAX_EXCERPT_LENGTH:
            excerpt = excerpt[:MAX_EXCERPT_LENGTH].rstrip()
        parsed.append({
            "title": non_communique(title),
            "excerpt": non_communique(excerpt),
            "author": non_communique(author),
            "source_date": non_communique(published),
            "origin_url": non_communique(link),
        })
    return parsed


def validate_public_feed_url(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in {"https", "http"} or not parsed.hostname:
        raise ValueError("Le flux doit utiliser une adresse HTTP ou HTTPS valide.")
    if parsed.username or parsed.password:
        raise ValueError("Les informations de connexion intégrées à l’adresse ne sont pas autorisées.")
    host = parsed.hostname.rstrip(".").lower()
    if host in {"localhost", "localhost.localdomain"}:
        raise ValueError("Les adresses locales ne sont pas autorisées.")
    try:
        addresses = [ipaddress.ip_address(host)]
    except ValueError:
        try:
            addresses = [ipaddress.ip_address(info[4][0]) for info in socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))]
        except OSError as error:
            raise ValueError("Le nom de domaine du flux ne peut pas être vérifié.") from error
    if not addresses or any(not address.is_global for address in addresses):
        raise ValueError("Les adresses réseau privées ou réservées ne sont pas autorisées.")
    return urllib.parse.urlunparse(parsed._replace(fragment=""))


class PublicOnlyRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        resolved_url = urllib.parse.urljoin(request.full_url, new_url)
        validate_public_feed_url(resolved_url)
        return super().redirect_request(request, response, code, message, headers, resolved_url)


def request_json(url: str, api_key: str, method: str = "GET", payload: object | None = None, prefer: str | None = None):
    headers = {
        "apikey": api_key,
        "Authorization": f"Bearer {api_key}",
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
    }
    data = None
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if prefer:
        headers["Prefer"] = prefer
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(request, timeout=25) as response:
        body = response.read()
        return json.loads(body.decode("utf-8")) if body else []


def rest_url(base: str, path: str, query: dict[str, str]) -> str:
    return f"{base.rstrip('/')}/rest/v1/{path}?{urllib.parse.urlencode(query)}"


def safe_excerpt_error(error: Exception) -> str:
    return re.sub(r"\s+", " ", str(error)).strip()[:900] or "Échec de la lecture du flux."


def patch_source(base: str, key: str, workspace_id: str, source: dict, status: str, error: str = "") -> None:
    url = rest_url(base, "watch_sources", {"id": f"eq.{source['id']}", "workspace_id": f"eq.{workspace_id}"})
    payload = {
        "last_status": status,
        "last_error": error or "Non communiqué",
        "last_checked_at": datetime.now(timezone.utc).isoformat(),
    }
    request_json(url, key, method="PATCH", payload=payload)


def record_failure(base: str, key: str, workspace_id: str, source: dict, error: str) -> None:
    request_json(
        f"{base.rstrip('/')}/rest/v1/source_failures",
        key,
        method="POST",
        payload=[{
            "workspace_id": workspace_id,
            "source_id": source["id"],
            "source_name": non_communique(source.get("name")),
            "error_message": error,
        }],
        prefer="return=minimal",
    )


def fetch_feed(url: str) -> bytes:
    public_url = validate_public_feed_url(url)
    opener = urllib.request.build_opener(PublicOnlyRedirectHandler())
    request = urllib.request.Request(public_url, headers={"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml"})
    with opener.open(request, timeout=20) as response:
        final_url = response.geturl()
        validate_public_feed_url(final_url)
        data = response.read(MAX_FEED_BYTES + 1)
    if len(data) > MAX_FEED_BYTES:
        raise ValueError("Le flux dépasse la taille maximale autorisée.")
    return data


def digest_entry(source_id: str, url: str, title: str, published: str, author: str) -> str:
    if url != "Non communiqué":
        parsed = urllib.parse.urlparse(url)
        identity = urllib.parse.urlunparse(parsed._replace(fragment=""))
    else:
        identity = "|".join((title, published, author))
    return hashlib.sha256(f"{source_id}|{identity}".encode("utf-8")).hexdigest()


def email_summary(api_key: str, sender: str, recipient: str, new_items: list[dict]) -> None:
    clean_sender = parseaddr(sender)[1]
    clean_recipient = parseaddr(recipient)[1]
    if not clean_sender or not clean_recipient:
        raise ValueError("L’adresse d’expédition ou de réception est invalide.")
    rows = []
    for item in new_items:
        link = item["origin_url"]
        title = html.escape(item["title"])
        source = html.escape(item["source_name"])
        date = html.escape(item["source_date"])
        safe_link = f'<a href="{html.escape(link, quote=True)}">{title}</a>' if link.startswith(("https://", "http://")) else title
        rows.append(f"<li>{safe_link} — {source} — {date}</li>")
    body = "<p>Nouvelles informations collectées (champs bruts, sans résumé ni recommandation) :</p><ul>" + "".join(rows) + "</ul>"
    payload = {"from": sender, "to": [recipient], "subject": f"Veille Zénitude — {len(new_items)} nouvelle(s) information(s)", "html": body}
    request = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json", "User-Agent": USER_AGENT},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=25) as response:
        response.read()


def workflow_summary(lines: list[str], new_count: int) -> None:
    output_path = os.environ.get("GITHUB_OUTPUT")
    if output_path:
        with open(output_path, "a", encoding="utf-8") as output:
            output.write(f"new_count={new_count}\n")
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as summary:
            summary.write("# Résultat de la collecte de veille\n\n")
            summary.write(f"- Nouvelles informations enregistrées : **{new_count}**\n")
            for line in lines:
                summary.write(f"- {line}\n")


def collect() -> int:
    base = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not base or not key:
        raise RuntimeError("Les secrets SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis dans GitHub Actions.")
    if not base.startswith("https://"):
        raise RuntimeError("SUPABASE_URL doit commencer par HTTPS.")

    workspace_url = rest_url(base, "workspaces", {"name": f"eq.{HOTEL_WORKSPACE}", "select": "id"})
    workspaces = request_json(workspace_url, key)
    if len(workspaces) != 1:
        raise RuntimeError("L’espace de veille n’a pas été trouvé. Vérifiez le schéma Supabase.")
    workspace_id = workspaces[0]["id"]
    sources_url = rest_url(base, "watch_sources", {"workspace_id": f"eq.{workspace_id}", "active": "eq.true", "select": "*"})
    sources = request_json(sources_url, key)
    settings_url = rest_url(base, "workspace_settings", {"workspace_id": f"eq.{workspace_id}", "select": "summary_email"})
    settings = request_json(settings_url, key)
    recipient = settings[0].get("summary_email") if settings else None
    if recipient == "Non communiqué":
        recipient = None
    new_items: list[dict] = []
    statuses: list[str] = []

    for source in sources:
        try:
            entries = parse_feed(fetch_feed(source["url"]))
            batch = []
            for entry in entries:
                origin_url = entry["origin_url"]
                item = {
                    **entry,
                    "workspace_id": workspace_id,
                    "source_id": source["id"],
                    "dedupe_key": digest_entry(source["id"], origin_url, entry["title"], entry["source_date"], entry["author"]),
                    "source_name": non_communique(source.get("name")),
                    "watch_type": source["watch_type"],
                    "country": non_communique(source.get("country")),
                    "externality": source.get("externality") or "Non communiqué",
                    "status": "nouveau",
                }
                batch.append(item)
            inserted = []
            if batch:
                insert_url = rest_url(base, "watch_entries", {"on_conflict": "workspace_id,dedupe_key"})
                inserted = request_json(insert_url, key, method="POST", payload=batch, prefer="resolution=ignore-duplicates,return=representation")
                new_items.extend(inserted)
            patch_source(base, key, workspace_id, source, "ok")
            statuses.append(f"{non_communique(source.get('name'))} : ok, {len(inserted)} nouvelle(s) entrée(s)")
        except Exception as error:  # Source-specific failures must not stop other configured feeds.
            message = safe_excerpt_error(error)
            patch_source(base, key, workspace_id, source, "échec", message)
            record_failure(base, key, workspace_id, source, message)
            statuses.append(f"{non_communique(source.get('name'))} : échec — {message}")

    if not sources:
        statuses.append("Aucun flux RSS actif n’est configuré.")
    if new_items and recipient:
        mail_key = os.environ.get("RESEND_API_KEY", "")
        mail_from = os.environ.get("RESEND_FROM_EMAIL", "")
        if mail_key and mail_from:
            try:
                email_summary(mail_key, mail_from, recipient, new_items)
                statuses.append("Récapitulatif e-mail envoyé.")
            except Exception as error:
                statuses.append(f"Échec du récapitulatif e-mail : {safe_excerpt_error(error)}")
                print(f"::warning::{statuses[-1]}", file=sys.stderr)
        else:
            statuses.append("E-mail non envoyé : secrets RESEND_API_KEY et RESEND_FROM_EMAIL à configurer.")
            print(f"::warning::{statuses[-1]}", file=sys.stderr)
    elif new_items and not recipient:
        statuses.append("E-mail non envoyé : adresse non configurée dans les paramètres de l’application.")

    workflow_summary(statuses, len(new_items))
    for status in statuses:
        print(status)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(collect())
    except (RuntimeError, urllib.error.URLError, json.JSONDecodeError, ET.ParseError) as error:
        print(f"Erreur de collecte : {safe_excerpt_error(error)}", file=sys.stderr)
        raise SystemExit(1)
