"""Speech to text for Riptide: the words said in a clip, each with when it starts and ends.

Riptide has no speech model of its own; any speech to text tool can be plugged in. RIPTIDE_TRANSCRIBER names a command
on the computer the MCP server runs on: Riptide runs it with a 16 kHz mono WAV file's path as its last argument, and
reads the words from what it prints, JSON in any of these shapes (the ones speech to text tools print):

    [{"word": "Hello", "start": 0.42, "end": 0.71}, ...]          ("text" or "w" for the word, "t" for the start)
    {"words": [...]}
    {"segments": [{"words": [...]}, ...]}

Without one, an agent gives a clip its words itself: export_audio hands it the clip's sound as a WAV to run through
its own speech to text, and set_transcript takes the words back.
"""
import json
import os
import shlex
import subprocess
import tempfile


class NoEngine(RuntimeError):
    pass


def command() -> list[str]:
    """The speech to text command, split into its words; empty when none is set."""

    return shlex.split(os.environ.get("RIPTIDE_TRANSCRIBER", "").strip())


def words_from(data) -> list[dict]:
    """Timed words, as [{"w", "t", "end"}], out of what a speech to text tool printed (see the module's notes)."""

    if isinstance(data, dict):
        if isinstance(data.get("words"), list):
            data = data["words"]
        elif isinstance(data.get("segments"), list):
            data = [w for seg in data["segments"] if isinstance(seg, dict) for w in (seg.get("words") or [])]
        else:
            data = []
    out = []
    for w in data if isinstance(data, list) else []:
        if not isinstance(w, dict):
            continue
        text = str(w.get("word", w.get("text", w.get("w", "")))).strip()
        try:
            start, end = float(w.get("start", w.get("t"))), float(w.get("end"))
        except (TypeError, ValueError):
            continue
        if text:
            out.append({"w": text, "t": round(start, 3), "end": round(max(end, start + 0.02), 3)})
    return out


def transcribe(wav: bytes, language: str | None = None) -> list[dict]:
    """The words said in WAV (16 kHz mono). Raises NoEngine when no speech to text command is set up."""

    cmd = command()
    if not cmd:
        raise NoEngine("No speech to text is set up for Riptide: set RIPTIDE_TRANSCRIBER to a command that takes a WAV "
                       "file and prints its words with their times as JSON. Or run the clip's sound (export_audio) "
                       "through your own speech to text and give the words back with set_transcript.")
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        f.write(wav)
        path = f.name
    env = {**os.environ, **({"RIPTIDE_LANGUAGE": language} if language else {})}
    try:
        try:
            r = subprocess.run(cmd + [path], capture_output=True, text=True, timeout=3600, env=env)
        except FileNotFoundError:
            raise RuntimeError(f"The speech to text command {cmd[0]!r} (RIPTIDE_TRANSCRIBER) was not found") from None
        if r.returncode != 0:
            raise RuntimeError(f"The speech to text command failed: {(r.stderr or r.stdout).strip()[-400:]}")
        try:
            return words_from(json.loads(r.stdout))
        except json.JSONDecodeError:
            raise RuntimeError("The speech to text command did not print JSON") from None
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass
