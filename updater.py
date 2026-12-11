"""Riptide's updater: is there a newer Riptide, and getting it.

Two kinds of update:
  releases   what main holds; a release is a new version number in version.py
  dev        the dev branch, where changes land before a release: every new commit there is an update

Dev is the choice, at first, for an install made from dev (install.sh --dev, install.ps1 -Dev), and releases for the
rest. The choice is kept in updates.json beside the server's log, and the editor's Updates window changes it.

Updating runs the installer that came with Riptide, for the branch chosen, the way running it again by hand would,
then starts the server again. It runs on its own, so it outlives the server it replaces.

    python updater.py --check [--dev | --releases]
    python updater.py --apply [--dev | --releases] [--restart PID]
    python updater.py --restart-server   stop the server running and start the one on disk
"""

import json
import os
import re
import shutil
import subprocess  # nosec B404 -- git, and the installer that came with Riptide
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

import launch
from launch import HOST, PORT, answering, state_dir
from version import __version__

REPO = "Natuworkguy/Riptide"
APP = Path(__file__).resolve().parent
API = f"https://api.github.com/repos/{REPO}"
RAW = f"https://raw.githubusercontent.com/{REPO}"
TIMEOUT = 10


# ----- what is installed -----
def _git(*args: str) -> str:
    if not (APP / ".git").exists() or not shutil.which("git"):
        return ""
    try:
        r = subprocess.run(["git", "-C", str(APP), *args], capture_output=True, text=True, timeout=10)  # nosec B603 B607
    except (OSError, subprocess.SubprocessError):
        return ""
    return r.stdout.strip() if r.returncode == 0 else ""


def installed() -> bool:
    """True when Riptide runs from an install the installer made, with its own Python beside it."""

    venv = APP.parent / "venv"
    return venv.is_dir() and (APP.parent / "venv").resolve() == Path(sys.prefix).resolve()


def _kept() -> dict:
    """What the updater wrote down about the install: its branch and commit, for an install without git."""

    try:
        return json.loads((APP.parent / "riptide-install.json").read_text())
    except (OSError, ValueError):
        return {}


def info() -> dict:
    """The version running, the branch it came from and its commit, as far as they can be told."""

    branch = _git("rev-parse", "--abbrev-ref", "HEAD") or _kept().get("branch") or ""
    commit = _git("rev-parse", "HEAD") or _kept().get("commit") or ""
    if branch not in ("dev", "main"):
        # a checkout that is not on one of the two (a feature branch, or a detached head): count it as dev
        branch = "dev" if branch or commit else "main"
    return {"version": __version__, "branch": branch, "commit": commit, "installed": installed(), "app": str(APP)}


# ----- the choice -----
def settings() -> dict:
    """{dev, check}: follow the dev branch; look for an update when Riptide opens. Dev starts on for a dev install."""

    s = {"dev": info()["branch"] == "dev", "check": True}
    try:
        kept = json.loads((state_dir() / "updates.json").read_text())
        s.update({k: bool(kept[k]) for k in ("dev", "check") if k in kept})
    except (OSError, ValueError, KeyError):
        pass
    return s


def save_settings(changes: dict) -> dict:
    s = settings()
    s.update({k: bool(changes[k]) for k in ("dev", "check") if k in changes})
    (state_dir() / "updates.json").write_text(json.dumps(s))
    return s


# ----- is there a newer one -----
def _get(url: str, accept: str = "application/vnd.github+json") -> bytes:
    req = urllib.request.Request(url, headers={"Accept": accept, "User-Agent": "Riptide-updater"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:  # nosec B310 -- fixed https addresses on github.com
        return r.read()


def _version_tuple(v: str) -> tuple:
    return tuple(int(n) for n in re.findall(r"\d+", v)[:3]) or (0,)


def check(dev: bool | None = None) -> dict:
    """What an update would bring: {available, branch, switch, version, latest, commits, behind, error}."""

    me = info()
    if dev is None:
        dev = settings()["dev"]
    want = "dev" if dev else "main"
    out = {**me, "want": want, "switch": me["branch"] != want, "available": False, "commits": [], "behind": 0}
    try:
        if want == "dev":
            head = json.loads(_get(f"{API}/commits/dev"))
            out["latest"] = head["sha"]
            out["latest_date"] = head["commit"]["committer"]["date"]
            if me["commit"] and me["commit"] != head["sha"]:
                try:
                    cmp = json.loads(_get(f"{API}/compare/{me['commit']}...{head['sha']}"))
                    out["behind"] = int(cmp.get("ahead_by") or 0)
                    out["commits"] = [c["commit"]["message"].splitlines()[0] for c in reversed(cmp.get("commits") or [])][:8]
                except (urllib.error.URLError, OSError, ValueError, KeyError):
                    out["behind"] = -1  # newer, by how much unknown
            out["available"] = out["switch"] or not me["commit"] or me["commit"] != head["sha"]
        else:
            text = _get(f"{RAW}/main/version.py", "text/plain").decode("utf-8", "replace")
            m = re.search(r'__version__\s*=\s*"([^"]+)"', text)
            out["latest"] = m.group(1) if m else ""
            out["available"] = out["switch"] or (bool(out["latest"]) and _version_tuple(out["latest"]) > _version_tuple(__version__))
    except urllib.error.HTTPError as e:
        out["error"] = "Too many checks just now. Try again in a while." if e.code in (403, 429) else f"Riptide's repository answered {e.code}."
    except (urllib.error.URLError, OSError, ValueError, KeyError):
        out["error"] = "Could not reach Riptide's repository. Check the connection and try again."
    return out


# ----- getting it -----
def _status(**s) -> None:
    s["at"] = time.time()
    (state_dir() / "update-status.json").write_text(json.dumps(s))


def status() -> dict:
    try:
        return json.loads((state_dir() / "update-status.json").read_text())
    except (OSError, ValueError):
        return {"state": "idle"}


def start_apply(dev: bool, restart_pid: int | None = None) -> dict:
    """Start the update on its own process, which outlives the server it replaces. Answers at once."""

    if not installed():
        return {"ok": False, "error": f"Riptide runs from {APP}, not an install. Pull the latest with git there, or run the installer."}
    if status().get("state") == "running" and time.time() - status().get("at", 0) < 900:
        return {"ok": True, "already": True}
    _status(state="running", step="Starting the update", dev=dev)
    args = [sys.executable, str(APP / "updater.py"), "--apply", "--dev" if dev else "--releases"]
    if restart_pid:
        args += ["--restart", str(restart_pid)]
    _detached(args, "update.log")
    return {"ok": True}


def _detached(args: list[str], log_name: str) -> None:
    log = open(state_dir() / log_name, "ab")  # noqa: SIM115 -- handed to the process, which keeps it open
    kwargs: dict = {"stdout": log, "stderr": subprocess.STDOUT, "stdin": subprocess.DEVNULL, "cwd": tempfile.gettempdir()}
    if os.name == "nt":
        kwargs["creationflags"] = (subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
                                   | subprocess.CREATE_NO_WINDOW)
    else:
        kwargs["start_new_session"] = True
    subprocess.Popen(args, **kwargs)  # nosec B603 -- this same Python, running this file


def start_restart() -> dict:
    """Start Riptide's server again from the files on disk (after an update the server did not run itself). Answers at once."""

    _detached([sys.executable, str(APP / "updater.py"), "--restart-server"], "update.log")
    return {"ok": True}


def restart_server() -> int:
    time.sleep(0.5)  # the request that asked for it is answered first
    print(f"[{time.ctime()}] starting Riptide's server again", flush=True)
    return launch.restart()


def base_python() -> str:
    """The Python this Riptide's environment was made from (or this one): 3.10 or newer, as Riptide runs on it."""

    base = getattr(sys, "_base_executable", "") or ""
    return base if base and os.path.isfile(base) and os.access(base, os.X_OK) else sys.executable


def apply(dev: bool, restart_pid: int | None = None) -> int:
    """Run the installer for the branch chosen, then start the server again. Writes its steps to update-status.json."""

    branch = "dev" if dev else "main"
    before = info()
    # The installer replaces the folder it lives in, so a copy of it runs, from outside.
    tmp = Path(tempfile.mkdtemp(prefix="riptide-update-"))
    try:
        if os.name == "nt":
            script = tmp / "install.ps1"
            shutil.copy2(APP / "install.ps1", script)
            cmd = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(script)] + (["-Dev"] if dev else [])
        else:
            script = tmp / "install.sh"
            shutil.copy2(APP / "install.sh", script)
            cmd = ["bash", str(script)] + (["--dev"] if dev else [])
        _status(state="running", step=f"Getting Riptide from {branch}", dev=dev)
        print(f"[{time.ctime()}] updating from {before['branch']} {before['commit'][:7]} to {branch}", flush=True)
        # the installer uses the Python this Riptide runs on: the one it finds by itself may be older (macOS's own)
        env = {**os.environ, "RIPTIDE_PYTHON": base_python()}
        r = subprocess.run(cmd, stdout=sys.stdout, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, timeout=1800, env=env)  # nosec B603 B607
        if r.returncode != 0:
            _status(state="failed", step="The installer stopped", error=f"It exited with {r.returncode}. See {state_dir() / 'update.log'}.")
            return 1
    except (OSError, subprocess.SubprocessError) as e:
        _status(state="failed", step="The installer could not run", error=str(e))
        return 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    # what was installed, for an install without git (the next check compares against it)
    after_commit = _git("rev-parse", "HEAD")
    if not after_commit:
        try:
            after_commit = json.loads(_get(f"{API}/commits/{branch}"))["sha"]
        except (urllib.error.URLError, OSError, ValueError, KeyError):
            after_commit = ""
    (APP.parent / "riptide-install.json").write_text(json.dumps({"branch": branch, "commit": after_commit}))
    save_settings({"dev": dev})
    if restart_pid or answering() == "riptide":
        _status(state="running", step="Starting Riptide again", dev=dev)
        if restart_pid:
            try:
                os.kill(restart_pid, 15)
            except OSError:
                pass
            for _ in range(100):  # up to 10 s for the old server to let go of its port
                if not answering():
                    break
                time.sleep(0.1)
        # the launcher now on disk (this process still runs the old one) stops any server left running, starts the
        # new one in the background, and waits for it to answer
        subprocess.run([sys.executable, str(APP / "launch.py"), "--restart"], stdout=sys.stdout,  # nosec B603
                       stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, timeout=60)
    _status(state="done", step="Updated", commit=after_commit, branch=branch)
    print(f"[{time.ctime()}] updated to {branch} {after_commit[:7]} (http://{HOST}:{PORT}/)", flush=True)
    return 0


def main(argv: list[str]) -> int:
    if "--restart-server" in argv:
        return restart_server()
    dev = True if "--dev" in argv else False if "--releases" in argv else None
    if "--apply" in argv:
        pid = int(argv[argv.index("--restart") + 1]) if "--restart" in argv else None
        return apply(settings()["dev"] if dev is None else dev, pid)
    r = check(dev)
    if r.get("error"):
        print(r["error"])
        return 1
    if not r["available"]:
        print(f"Riptide is up to date ({r['branch']}, {r['version']}{', ' + r['commit'][:7] if r['commit'] else ''}).")
        return 0
    if r["switch"]:
        print(f"Riptide runs {r['branch']}; updating would switch it to {r['want']}.")
    elif r["want"] == "dev":
        n = r["behind"]
        print(f"{n if n > 0 else 'New'} change{'s' if n != 1 else ''} on dev:" + "".join(f"\n  {c}" for c in r["commits"]))
    else:
        print(f"Riptide {r['latest']} is out (you have {r['version']}).")
    print("Update with: riptide --update" + (" --dev" if r["want"] == "dev" else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
