"""Client onboarding: copy the tracked template into .kiro/.local/Clients/.

  onboard      new client folder from .kiro/templates/ClientTemplate/, with its first project
  add-project  new SoW/<Project_Slug>/ folder inside an onboarded client

Each command runs the egress guard first, builds the new folder in a hidden
staging folder, verifies the manifests read back exactly (Requirement 21
criterion 21), then renames it into place. A failure leaves nothing behind,
and an existing folder is never overwritten (criterion 24).
"""
from __future__ import annotations

import argparse
import datetime
import secrets
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

from . import guard, slug, yamlio

COMMANDS = {"onboard", "add-project"}
TEMPLATE = Path(".kiro/templates/ClientTemplate")
CLIENTS = Path(".kiro/.local/Clients")
CLIENT_MANIFEST = "ClientManifest.yaml"
PROJECT_MANIFEST = "ProjectManifest.yaml"
SKIP_FILES = {".gitkeep"}


class OnboardError(RuntimeError):
    pass


def register(commands) -> None:
    onboard = commands.add_parser("onboard", help="onboard a client from the template")
    onboard.add_argument("--client", help="client name, e.g. 'Acme Corp Ltd'")
    _project_arguments(onboard)
    group = onboard.add_argument_group("client manifest")
    group.add_argument("--install-type", choices=["Cloud", "AoK", "Hybrid"])
    group.add_argument("--appian-version")
    group.add_argument("--sponsor")
    group.add_argument("--sponsor-email")
    group.add_argument("--main-contact")
    group.add_argument("--main-contact-email")
    group.add_argument("--dev-url")
    group.add_argument("--test-url")
    group.add_argument("--prod-url")
    group.add_argument("--email-domain", action="append", default=[], metavar="DOMAIN",
                       help="repeat for each domain")
    group.add_argument("--keyword", action="append", default=[], metavar="WORD",
                       help="client keyword for routing; repeat for each")

    add = commands.add_parser("add-project", help="add a SoW project to an onboarded client")
    add.add_argument("--client", required=True, help="client folder name (its slug)")
    _project_arguments(add)


def _project_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--project", help="engagement name, e.g. 'Phoenix Migration'")
    parser.add_argument("--dry-run", action="store_true", help="show the plan, write nothing")
    group = parser.add_argument_group("project manifest")
    group.add_argument("--projector-code", help="kept exactly as given, e.g. 00008942")
    group.add_argument("--role", help="default_role, e.g. 'Role 2'")
    group.add_argument("--work-location", help="default_work_location (template default: Remote)")
    group.add_argument("--booked-hours", type=float, help="booked_weekly_hours")
    group.add_argument("--non-billable", action="store_true", help="set billable: false")
    group.add_argument("--tdm")
    group.add_argument("--tdm-email")
    group.add_argument("--dev-lead")
    group.add_argument("--dev-lead-email")
    group.add_argument("--calendar-keyword", action="append", default=[], metavar="WORD",
                       help="SoW calendar keyword; repeat for each")


def _ask(value: Optional[str], prompt: str) -> str:
    if value and value.strip():
        return value.strip()
    if not sys.stdin.isatty():
        raise OnboardError(f"missing {prompt.lower()}; pass it as an option")
    answer = input(f"{prompt}: ").strip()
    if not answer:
        raise OnboardError(f"{prompt.lower()} is required")
    return answer


def _set(updates: Dict[str, Any], path: str, value: Any) -> None:
    if value is not None and value != []:
        updates[path] = value


def project_updates(args: argparse.Namespace, engagement: str, today: str) -> Dict[str, Any]:
    if args.projector_code is not None:
        code = args.projector_code.strip()
        if not code or any(ch.isspace() for ch in code):
            raise OnboardError("--projector-code must be a single word, e.g. 00008942")
        args.projector_code = code
    if args.booked_hours is not None and args.booked_hours < 0:
        raise OnboardError("--booked-hours cannot be negative")
    updates: Dict[str, Any] = {"engagement_name": engagement, "created_at": today,
                               "calendar_keywords": list(args.calendar_keyword)}
    _set(updates, "projector_code", args.projector_code)
    _set(updates, "default_role", args.role)
    _set(updates, "default_work_location", args.work_location)
    _set(updates, "booked_weekly_hours", args.booked_hours)
    if args.non_billable:
        updates["billable"] = False
    _set(updates, "delivery_team.tdm.name", args.tdm)
    _set(updates, "delivery_team.tdm.email", args.tdm_email)
    _set(updates, "delivery_team.dev_lead.name", args.dev_lead)
    _set(updates, "delivery_team.dev_lead.email", args.dev_lead_email)
    return updates


def client_updates(args: argparse.Namespace, name: str, client_slug: str, today: str) -> Dict[str, Any]:
    updates: Dict[str, Any] = {"client_name": name, "client_slug": client_slug,
                               "created_at": today}
    _set(updates, "platform.install_type", args.install_type)
    _set(updates, "platform.appian_version", args.appian_version)
    _set(updates, "platform.dev_url", args.dev_url)
    _set(updates, "platform.test_url", args.test_url)
    _set(updates, "platform.prod_url", args.prod_url)
    _set(updates, "account_stakeholders.sponsor.name", args.sponsor)
    _set(updates, "account_stakeholders.sponsor.email", args.sponsor_email)
    _set(updates, "account_stakeholders.main_contact.name", args.main_contact)
    _set(updates, "account_stakeholders.main_contact.email", args.main_contact_email)
    _set(updates, "routing_signals.email_domains", list(args.email_domain))
    _set(updates, "routing_signals.client_keywords", list(args.keyword))
    return updates


def _project_template(template: Path) -> Path:
    candidates = [p for p in (template / "SoW").iterdir()
                  if p.is_dir() and (p / PROJECT_MANIFEST).is_file()]
    if len(candidates) != 1:
        raise OnboardError(f"{template / 'SoW'} must hold exactly one project folder "
                           f"with a {PROJECT_MANIFEST}")
    return candidates[0]


def _copy_tree(src: Path, dst: Path) -> None:
    shutil.copytree(src, dst, ignore=lambda _dir, names: [n for n in names if n in SKIP_FILES])


def _write_manifest(path: Path, updates: Dict[str, Any], check_code: bool) -> List[str]:
    """Apply updates, verify the read-back, and return the paths still to complete."""
    text = path.read_text(encoding="utf-8")
    new_text = yamlio.set_values(text, updates)
    for key, value in updates.items():
        if isinstance(value, str) and yamlio.get(new_text, key) != value:
            raise OnboardError(f"{path.name}: {key} did not read back as written")
    if check_code and yamlio.unquoted_strings(new_text, ["projector_code"]):
        raise OnboardError(f"{path.name}: projector_code must be a quoted string")
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(new_text, encoding="utf-8", newline="\n")
    tmp.replace(path)
    return yamlio.placeholders(new_text)


def _staging(parent: Path, label: str) -> Path:
    return parent / f".staging-{label}-{secrets.token_hex(4)}"


def _guard_or_fail(root: Path, dry_run: bool) -> None:
    checks = guard.run_checks(root)
    failures = guard.blocking_failures(checks)
    warnings = [c for c in checks if not c.ok and not c.blocking]
    if failures or warnings:
        guard.print_checks(failures + warnings)
    if failures and not dry_run:
        raise OnboardError("the egress guard failed; fix the checks above before writing client data")


def _report(created: Path, root: Path, todo: Dict[str, List[str]]) -> None:
    print(f"created {created.relative_to(root).as_posix()}")
    for manifest, paths in todo.items():
        if paths:
            print(f"  still <TO COMPLETE> in {manifest}: {', '.join(paths)}")


def onboard(root: Path, args: argparse.Namespace) -> int:
    name = _ask(args.client, "Client name")
    engagement = _ask(args.project, "Engagement name")
    template = root / TEMPLATE
    if not (template / CLIENT_MANIFEST).is_file():
        raise OnboardError(f"template not found at {template}")
    project_template = _project_template(template)
    clients = root / CLIENTS
    taken = [p.name for p in clients.iterdir()] if clients.is_dir() else []
    client_slug = slug.resolve_collision(slug.sanitize(name, "client"), taken)
    project_slug = slug.sanitize(engagement, "project")
    today = datetime.date.today().isoformat()
    c_updates = client_updates(args, name, client_slug, today)
    p_updates = project_updates(args, engagement, today)

    _guard_or_fail(root, args.dry_run)
    final = clients / client_slug
    if args.dry_run:
        print(f"would create {final.relative_to(root).as_posix()} "
              f"with SoW/{project_slug}/ from {TEMPLATE.as_posix()}")
        for key, value in {**c_updates, **{f"project.{k}": v for k, v in p_updates.items()}}.items():
            print(f"  {key} = {yamlio.render(value)}")
        return 0

    clients.mkdir(parents=True, exist_ok=True)
    stage = _staging(clients, client_slug)
    try:
        _copy_tree(template, stage)
        project_dir = stage / "SoW" / project_template.name
        if project_template.name != project_slug:
            project_dir = project_dir.rename(stage / "SoW" / project_slug)
        todo = {
            CLIENT_MANIFEST: _write_manifest(stage / CLIENT_MANIFEST, c_updates, False),
            f"SoW/{project_slug}/{PROJECT_MANIFEST}":
                _write_manifest(project_dir / PROJECT_MANIFEST, p_updates, True),
        }
        if final.exists():
            raise OnboardError(f"{final} appeared while onboarding; nothing was changed")
        stage.rename(final)
    except BaseException:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    _report(final, root, todo)
    return 0


def _find_client(clients: Path, wanted: str) -> Path:
    if clients.is_dir():
        for entry in clients.iterdir():
            if entry.is_dir() and entry.name.lower() == wanted.lower():
                return entry
        names = sorted(p.name for p in clients.iterdir() if p.is_dir() and not p.name.startswith("."))
    else:
        names = []
    raise OnboardError(f"no client folder named {wanted!r}; onboarded: {', '.join(names) or 'none'}")


def add_project(root: Path, args: argparse.Namespace) -> int:
    engagement = _ask(args.project, "Engagement name")
    client_dir = _find_client(root / CLIENTS, args.client)
    project_template = _project_template(root / TEMPLATE)
    sow = client_dir / "SoW"
    taken = [p.name for p in sow.iterdir()] if sow.is_dir() else []
    project_slug = slug.resolve_collision(slug.sanitize(engagement, "project"), taken)
    updates = project_updates(args, engagement, datetime.date.today().isoformat())

    _guard_or_fail(root, args.dry_run)
    final = sow / project_slug
    if args.dry_run:
        print(f"would create {final.relative_to(root).as_posix()}")
        for key, value in updates.items():
            print(f"  {key} = {yamlio.render(value)}")
        return 0

    sow.mkdir(exist_ok=True)
    stage = _staging(sow, project_slug)
    try:
        _copy_tree(project_template, stage)
        todo = {f"SoW/{project_slug}/{PROJECT_MANIFEST}":
                _write_manifest(stage / PROJECT_MANIFEST, updates, True)}
        if final.exists():
            raise OnboardError(f"{final} appeared while adding the project; nothing was changed")
        stage.rename(final)
    except BaseException:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    _report(final, root, todo)
    return 0


def dispatch(root: Path, args: argparse.Namespace) -> int:
    try:
        if args.command == "onboard":
            return onboard(root, args)
        return add_project(root, args)
    except (OnboardError, KeyError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
