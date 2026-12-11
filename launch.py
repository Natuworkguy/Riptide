"""Open Riptide as a desktop app, starting its server first if it is not running.

This is what the installed `riptide` command, the Riptide shortcut and riptide://open links run. The editor opens in
a window of its own, with no address bar or tabs: Chrome, Edge, Brave or Chromium in app mode, with a profile of its
own so it is its own app in the dock or taskbar and remembers its size; else a native window, when pywebview is
installed; else a tab in the browser. Nothing to set up. The server keeps running in the background after the window
is closed, so it opens again at once; it writes to a log beside the install.

    riptide                  open the editor in its own window
    riptide --tab            open it in a browser tab instead (RIPTIDE_OPEN=tab does the same, always)
    riptide --serve          start the server only, opening no window
    riptide server           run a Riptide server for other computers, such as in the cloud: on every network, port
                             8080, until stopped (RIPTIDE_TOKEN=random locks it with a new token it prints;
                             riptide server --help for the rest)
    riptide riptide://open   the same as riptide, as a link hands it over
    riptide --stop           stop the server started in the background
    riptide --restart        stop the server running in the background and start it again (an older one too)
    riptide --check-updates  say whether a newer Riptide is out (add --dev or --releases to ask about that one)
    riptide --update         get it, and start Riptide again (--dev follows the dev branch, --releases the releases)
    riptide --uninstall      take Riptide off this machine (your .rip projects stay where you saved them)
"""

import hashlib
import json
import os
import signal
import socket
import subprocess  # nosec B404 -- this same Python, running server.py
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

HOST, PORT = "127.0.0.1", 5173
URL = f"http://{HOST}:{PORT}/"
APP = Path(__file__).resolve().parent
WAIT_SECONDS = 30
# A Mac app opened from the Finder has only the system's folders on its PATH, so the tools Riptide uses from elsewhere
# (ffmpeg for export, git and a newer Python for updates) would go unfound: the usual places for them are added after
# them, for this process and everything it starts.
if sys.platform == "darwin":
    _have = os.environ.get("PATH", "").split(os.pathsep)
    _more = [d for d in ("/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin") if d not in _have and os.path.isdir(d)]
    if _more:
        os.environ["PATH"] = os.pathsep.join([p for p in _have if p] + _more)


def state_dir() -> Path:
    """Where the log and the server's process id are kept."""

    if os.name == "nt":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local") / "Riptide"
    else:
        base = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local" / "state") / "riptide"
    base.mkdir(parents=True, exist_ok=True)
    return base


def answering() -> str:
    """'riptide' when Riptide answers on its port, 'other' when something else does, '' when nothing does."""

    try:
        with socket.create_connection((HOST, PORT), timeout=0.5):
            pass
    except OSError:
        return ""
    try:
        with urllib.request.urlopen(URL, timeout=2) as r:  # nosec B310 -- a fixed http://127.0.0.1 address
            return "riptide" if b"<title>Riptide" in r.read(4096) else "other"
    except (urllib.error.URLError, OSError):
        return "other"


def fingerprint() -> str:
    """Which Riptide the server-side files on disk are: changes whenever an update or a git pull rewrites them.

    The server takes it when it starts (/api/build), so a server left running from before an update can be told apart
    from the files now on disk, and started again."""

    h = hashlib.sha1()  # nosec B324 -- telling files apart, not security
    for p in sorted(APP.glob("*.py")):
        try:
            st = p.stat()
        except OSError:
            continue
        h.update(f"{p.name}:{st.st_size}:{int(st.st_mtime)}\n".encode())
    return h.hexdigest()[:12]


def stale() -> bool:
    """True when the Riptide answering on its port runs older code than the files on disk (or is too old to say)."""

    try:
        with urllib.request.urlopen(URL + "api/build", timeout=3) as r:  # nosec B310 -- a fixed http://127.0.0.1 address
            build = json.loads(r.read() or b"{}").get("build")
    except urllib.error.HTTPError:
        return True  # a server from before /api/build: older than anything that has it
    except (urllib.error.URLError, OSError, ValueError):
        return False  # busy or gone: leave it be
    return bool(build) and build != fingerprint()


def _pid_on_port() -> int | None:
    """The process listening on Riptide's port, when it is Riptide's server.py (found when it has no server.pid)."""

    try:
        if os.name == "nt":
            out = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, timeout=10).stdout  # nosec B603 B607
            for line in out.splitlines():
                parts = line.split()
                if len(parts) >= 5 and parts[1].endswith(f":{PORT}") and parts[3].upper() == "LISTENING":
                    return int(parts[4])
            return None
        out = subprocess.run(["lsof", "-nP", f"-iTCP:{PORT}", "-sTCP:LISTEN", "-t"], capture_output=True, text=True,  # nosec B603 B607
                             timeout=10).stdout.split()
        for pid in out:
            if _is_server(int(pid)):
                return int(pid)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return None


def _is_server(pid: int) -> bool:
    """Whether the process with this id is a Riptide server.py (a kept id may since belong to something else)."""

    if os.name == "nt":
        return False  # the port tells, there
    try:
        cmd = subprocess.run(["ps", "-o", "command=", "-p", str(pid)], capture_output=True, text=True, timeout=5).stdout  # nosec B603 B607
    except (OSError, subprocess.SubprocessError):
        return False
    return "server.py" in cmd


def restart() -> int:
    """Stop the server running in the background, whichever Riptide it is, and start the one on disk."""

    if answering() == "riptide":
        pid = _pid_on_port()
        if not pid:
            try:
                kept = int((state_dir() / "server.pid").read_text().strip())
                pid = kept if _is_server(kept) else None
            except (OSError, ValueError):
                pid = None
        if pid:
            try:
                os.kill(pid, signal.SIGTERM)
            except OSError:
                pass
        for _ in range(100):  # up to 10 s for it to let go of the port
            if not answering():
                break
            time.sleep(0.1)
        if answering():
            return fail("Riptide's old server did not stop. Restart the computer, then open Riptide again.")
    return serve(fresh=True)


def serve(fresh: bool = False) -> int:
    """Start the server when nothing answers on its port (a server running older code is started again). 0 once it answers."""

    found = answering()
    if found == "other":
        return fail(f"Something else is using port {PORT}, so Riptide cannot start there. Close it and try again.")
    if found == "riptide" and not fresh and stale():
        return restart()
    if not found:
        proc = start()
        deadline = time.monotonic() + WAIT_SECONDS
        while answering() != "riptide":
            if proc.poll() is not None:
                return fail(f"Riptide's server stopped as it started. See {state_dir() / 'server.log'}.")
            if time.monotonic() > deadline:
                return fail(f"Riptide's server did not start in {WAIT_SECONDS} seconds. See {state_dir() / 'server.log'}.")
            time.sleep(0.2)
    return 0


def start() -> subprocess.Popen:
    """Start server.py on its own, so it outlives whatever started it."""

    log = open(state_dir() / "server.log", "ab")  # noqa: SIM115 -- handed to the server, which keeps it open
    kwargs: dict = {"cwd": APP, "stdout": log, "stderr": subprocess.STDOUT, "stdin": subprocess.DEVNULL}
    if os.name == "nt":
        kwargs["creationflags"] = (subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
                                   | subprocess.CREATE_NO_WINDOW)
    else:
        kwargs["start_new_session"] = True
    proc = subprocess.Popen([sys.executable, str(APP / "server.py")], **kwargs)  # nosec B603
    (state_dir() / "server.pid").write_text(str(proc.pid))
    return proc


def stop() -> int:
    pid_file = state_dir() / "server.pid"
    try:
        pid = int(pid_file.read_text().strip())
    except (OSError, ValueError):
        print("No Riptide server was started in the background.")
        return 1
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        print("The Riptide server had already stopped.")
    else:
        print("Stopped the Riptide server.")
    pid_file.unlink(missing_ok=True)
    return 0


# ----- the window -----
def chromium_family() -> list[str]:
    """Chrome, Edge, Brave and Chromium on this computer, by path, then Playwright's own Chromium if it has one."""

    sys.path.insert(0, str(APP))
    from render_host import browsers  # the same search the server's 3D drawing uses

    found = browsers()
    if not found:
        try:
            from playwright.sync_api import sync_playwright

            with sync_playwright() as pw:
                own = pw.chromium.executable_path
            if own and Path(own).exists():
                found.append(own)
        except Exception:  # noqa: BLE001 -- no Playwright, or no browser for it: a tab instead
            pass
    return found


def mac_app() -> str:
    """The Riptide app on this Mac (built by install.sh with a window of its own), or "" where there is none."""
    app = Path.home() / "Applications" / "Riptide.app"
    return str(app) if sys.platform == "darwin" and (app / "Contents" / "Resources" / "native").exists() else ""


def open_link(url: str) -> None:
    """URL in Riptide: in the Riptide app on a Mac that has it, else in the browser."""
    app = mac_app()
    if app:
        subprocess.Popen(["open", "-a", app, url], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,  # nosec B603 B607
                         stderr=subprocess.DEVNULL)
        return
    webbrowser.open(url)


def app_window(url: str) -> bool:
    """URL in a window of its own. Whether one opened."""

    # the Riptide app, on a Mac that has it: no browser at all
    if mac_app():
        open_link(url)
        return True

    # a Linux with no screen (a server, a container): no window can open
    if sys.platform.startswith("linux") and not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
        return False
    for exe in chromium_family():
        args = [exe, f"--app={url}", f"--user-data-dir={state_dir() / 'window'}", "--window-size=1440,900",
                "--no-first-run", "--no-default-browser-check", "--class=Riptide", "--name=Riptide"]
        kwargs: dict = {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
        if os.name == "nt":
            kwargs["creationflags"] = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP
        else:
            kwargs["start_new_session"] = True
        try:
            subprocess.Popen(args, **kwargs)  # nosec B603 -- a browser found by path, opening Riptide's own address
            return True
        except OSError:
            continue
    # a native window, for a computer with no Chromium-family browser
    try:
        import webview  # type: ignore[import-not-found]
    except ImportError:
        return False
    webview.create_window("Riptide", url, width=1440, height=900)
    webview.start()
    return True


def server(args: list[str]) -> int:
    """`riptide server`: server.py in this window, for other computers to use, until stopped."""

    import argparse  # pylint: disable=import-outside-toplevel

    where = argparse.ArgumentParser(prog="riptide server", add_help=False)
    where.add_argument("--host")
    where.add_argument("--port", type=int)
    given, _ = where.parse_known_args(args)
    port = given.port or 8080
    args = (["--host", "0.0.0.0"] if given.host is None else []) + (["--port", str(port)] if given.port is None else []) + args
    if "-h" not in args and "--help" not in args:
        with socket.socket() as s:
            s.settimeout(0.5)
            if s.connect_ex(("127.0.0.1", port)) == 0:
                return fail(f"Something is already using port {port}. Stop it, or pick another port: riptide server --port {port + 1}")
    try:
        return subprocess.call([sys.executable, str(APP / "server.py"), *args], cwd=APP)  # nosec B603 -- this same Python, running server.py
    except KeyboardInterrupt:
        return 0


def fail(message: str) -> int:
    print(message, file=sys.stderr)
    if os.name == "nt" and sys.executable.lower().endswith("pythonw.exe"):
        import ctypes  # no console to print to: say it in a box

        ctypes.windll.user32.MessageBoxW(None, message, "Riptide", 0x10)
    return 1


def uninstall() -> int:
    """Run the installer's own uninstall, from the copy installed beside this file."""

    if os.name == "nt":
        script = APP / "install.ps1"
        if not script.exists():
            return fail(f"Riptide runs from {APP}, not an install. Delete that folder to remove it.")
        stop()
        # It deletes the Python running this, so it runs on its own once this has exited.
        subprocess.Popen(  # nosec B603 B607 -- the installer that came with Riptide
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
             f"Start-Sleep 2; & '{script}' -Uninstall"],
            creationflags=getattr(subprocess, "CREATE_NEW_CONSOLE", 0), close_fds=True)
        print("Riptide is being uninstalled in a new window.")
        return 0
    script = APP / "install.sh"
    if not script.exists() or (APP / ".." / "venv").resolve() != Path(sys.prefix).resolve():
        return fail(f"Riptide runs from {APP}, not an install. Delete that folder to remove it.")
    return subprocess.call(["bash", str(script), "--uninstall"])  # nosec B603 B607


def main(argv: list[str]) -> int:
    args = [a for a in argv if a]
    if args[:1] == ["--stop"]:
        return stop()
    if args[:1] == ["--uninstall"]:
        return uninstall()
    if args[:1] == ["server"]:
        return server(args[1:])
    if args[:1] == ["--restart"]:
        code = restart()
        if code == 0:
            print(f"Riptide is running at {URL}")
        return code
    if args[:1] in (["--check-updates"], ["--update"]):
        import updater  # beside this file; it imports this one

        if args[0] == "--check-updates":
            return updater.main(args[1:])
        if not updater.installed():
            return fail(f"Riptide runs from {APP}, not an install. Pull the latest with git there, or run the installer.")
        dev = True if "--dev" in args else False if "--releases" in args else updater.settings()["dev"]
        pid = None
        if answering() == "riptide":
            try:
                pid = int((state_dir() / "server.pid").read_text().strip())
            except (OSError, ValueError):
                pid = None
        print(f"Updating Riptide from {'dev' if dev else 'the releases'}...")
        code = updater.apply(dev, pid)
        print("Riptide is up to date." if code == 0 else updater.status().get("error") or "The update stopped.")
        return code
    tab = "--tab" in args or os.environ.get("RIPTIDE_OPEN", "").lower() == "tab"
    # the server alone, no window: for an editor shown somewhere else (Flash docks it beside a chat)
    serve_only = "--serve" in args
    args = [a for a in args if a not in ("--tab", "--serve")]
    if args:
        link = args[0].lower().rstrip("/")
        if link.startswith("riptide:"):
            action = link.split(":", 1)[1].lstrip("/")
            if action != "open":
                return fail(f"Riptide does not know the link {args[0]}. Use riptide://open.")
        elif link not in ("open",):
            print(__doc__)
            return 2

    # a server left running from before an update is started again, so the editor and its server match
    code = serve()
    if code:
        return code
    if serve_only:
        print(f"Riptide is running at {URL}")
        return 0
    if not tab and app_window(URL):
        print(f"Riptide is open in its own window ({URL})")
        return 0
    webbrowser.open(URL)
    print(f"Riptide is open at {URL}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
