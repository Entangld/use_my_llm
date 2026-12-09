#!/usr/bin/env python3
"""Provision a local or production database and write its environment file."""
import argparse
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
from urllib.parse import unquote_plus, urlsplit

ROOT = Path(__file__).resolve().parent
USE_COLOR = sys.stdout.isatty() and "NO_COLOR" not in os.environ
COLORS = {"green": "\033[32m", "yellow": "\033[33m", "red": "\033[31m", "blue": "\033[36m", "bold": "\033[1m"}

def say(message, color=""):
    print((COLORS.get(color, "") if USE_COLOR else "") + message + ("\033[0m" if USE_COLOR and color else ""), flush=True)

def url_ok(value, schemes):
    try:
        parsed = urlsplit(value)
        return parsed.scheme in schemes and bool(parsed.hostname) and parsed.port != 0
    except ValueError:
        return False

def verify_full_sslmode(value):
    """Upgrade require in the URL query without rewriting credentials or other parameters."""
    address, fragment_separator, fragment = value.partition("#")
    base, separator, query = address.partition("?")
    if not separator:
        return value
    parameters = []
    for parameter in query.split("&"):
        name, equals, setting = parameter.partition("=")
        if equals and unquote_plus(name) == "sslmode" and unquote_plus(setting) == "require":
            parameter = name + "=verify-full"
        parameters.append(parameter)
    return base + separator + "&".join(parameters) + fragment_separator + fragment

def prompt(label, check, hint):
    while True:
        value = input(label).strip()
        if check(value):
            return value
        say(hint, "yellow")

def main(local=False):
    output = ROOT / (".env.local" if local else ".env.production")
    label = "Local" if local else "Production"
    say(f"\nUse My LLM · {label} setup", "bold")
    if output.exists():
        say(f"Stopped: {output} already exists. Keep it safe; setup will not replace its secret.", "red")
        return 1
    node = shutil.which("node")
    if not node:
        say("Node.js 22 or later is required. Install Node and run npm install in this directory.", "red")
        return 1
    version = subprocess.run([node, "-p", "process.versions.node.split('.')[0]"], capture_output=True, text=True, check=True)
    if int(version.stdout.strip()) < 22 or not (ROOT / "node_modules" / "better-auth").exists():
        say("Node.js 22+ and installed dependencies are required. Run npm install in this directory.", "red")
        return 1

    email = prompt("Admin email: ", lambda v: bool(re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", v)), "Enter a valid email address.").lower()
    while True:
        password = getpass.getpass("Admin password (at least 12 characters): ")
        if len(password) < 12 or len(password) > 128:
            say("Use between 12 and 128 characters.", "yellow")
            continue
        if password != getpass.getpass("Confirm admin password: "):
            say("Passwords do not match.", "yellow")
            continue
        break
    database = getpass.getpass("PostgreSQL URL (input hidden): ").strip()
    if not url_ok(database, {"postgres", "postgresql"}) or "$" in database or "\n" in database or "\r" in database:
        say("Enter a valid PostgreSQL URL. Percent-encode special characters, including $ in credentials.", "red")
        return 1
    if not local:
        database = verify_full_sslmode(database)
    if local:
        origin = "http://localhost:3000"
    else:
        origin = prompt("Production app URL (e.g. https://your-app.vercel.app): ",
                        lambda v: url_ok(v, {"https"}) and not urlsplit(v).username and not urlsplit(v).password and urlsplit(v).path in ("", "/") and not urlsplit(v).query and not urlsplit(v).fragment,
                        "Enter the HTTPS origin only, with no path, query or credentials.").rstrip("/")
    secret = secrets.token_urlsafe(48)
    env = os.environ.copy()
    env.update({"DATABASE_URL": database, "ADMIN_EMAIL": email, "ADMIN_PASSWORD": password,
                "BETTER_AUTH_SECRET": secret, "BETTER_AUTH_URL": origin})
    say("\nInitializing the database. This runs schema migrations on the database you supplied.", "blue")
    result = subprocess.run([node, str(ROOT / "scripts" / "init-db.mjs")], cwd=ROOT, env=env, capture_output=True, text=True)
    if result.returncode:
        say("Database initialization failed. Check connectivity, TLS settings and schema permissions; no environment file was written.", "red")
        return 1

    content = ("# Keep this file private.\n"
               + "\n".join(f"{key}={json.dumps(value, ensure_ascii=True)}" for key, value in [
                   ("DATABASE_URL", database), ("BETTER_AUTH_SECRET", secret),
                   ("BETTER_AUTH_URL", origin), ("ADMIN_EMAIL", email)]) + "\n"
               + 'OPENAI_API_KEY=""\n'
               + 'ANTHROPIC_API_KEY=""\n'
               + 'GEMINI_API_KEY=""\n'
               + ('OLLAMA_BASE_URL="http://localhost:11434"\n' if local else 'OLLAMA_BASE_URL=""\n'))
    try:
        fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(content)
    except FileExistsError:
        say("The environment file appeared during setup; it was not overwritten. Admin was not created.", "red")
        return 1
    except OSError:
        say("Could not write the environment file. Admin was not created.", "red")
        return 1

    result = subprocess.run([node, str(ROOT / "scripts" / "create-admin.mjs")], cwd=ROOT, env=env, capture_output=True, text=True)
    if result.returncode:
        say(f"Database initialized, but admin creation failed. The environment file remains at {output}.", "yellow")
        say("An account may already exist. Do not rerun setup or replace its secret; inspect the database and run scripts/create-admin.mjs only if needed.", "yellow")
        return 1
    say("\nDatabase initialized and admin account created.", "green")
    say(f"{label} environment file created: {output}", "green")
    say("\nNext steps", "bold")
    if local:
        say("1. Edit .env.local: set OPENAI_API_KEY if you plan to use OpenAI.", "yellow")
        say("   Ollama defaults to http://localhost:11434; change OLLAMA_BASE_URL if needed.", "yellow")
        say("2. Run npm run dev, then open http://localhost:3000, sign in, and configure settings.", "green")
        say("   If you use another port, update BETTER_AUTH_URL in .env.local.", "yellow")
    else:
        say("1. Edit .env.production: set OPENAI_API_KEY and/or OLLAMA_BASE_URL for your selected providers.", "yellow")
        say("   If the production URL changes, update BETTER_AUTH_URL to the final HTTPS origin.", "yellow")
        say("2. In Vercel, open your project → Settings → Environment Variables.", "blue")
        say("   Paste/import the contents of .env.production and select Production. Save the variables.", "blue")
        say("3. Create a new production deployment (Deployments → Redeploy, or run vercel --prod).", "blue")
        say("   Environment changes do not affect existing deployments.", "yellow")
        say("4. Sign in, configure usage terms and models, then store or remove the local env file securely.", "green")
    say("The admin password is not included in the environment file.", "green")
    return 0

if __name__ == "__main__":
    try:
        parser = argparse.ArgumentParser(description="Set up Use My LLM for production (default) or local development.")
        parser.add_argument("--local", action="store_true", help="create .env.local for local development")
        sys.exit(main(local=parser.parse_args().local))
    except (KeyboardInterrupt, EOFError):
        say("\nSetup cancelled.", "yellow")
        sys.exit(1)
