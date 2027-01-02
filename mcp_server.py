"""Riptide MCP server: lets AI agents see and edit the animation open in the Riptide editor, live.

    agent  <--MCP (stdio)-->  mcp_server.py  <--HTTP-->  server.py  <--SSE-->  the editor tab in your browser

Every change goes through the editor itself, so you watch it happen, it lands in undo history,
and nothing is written to disk until you save. Run server.py and open http://127.0.0.1:5173 first.

Two ways to connect:
  * URL (streamable HTTP): http://127.0.0.1:5173/mcp  (served by server.py, nothing else to run)
  * stdio: {"command": "/path/to/riptide/.venv/bin/python", "args": ["/path/to/riptide/mcp_server.py"]}
Set RIPTIDE_URL if the editor runs somewhere other than http://127.0.0.1:5173, and RIPTIDE_TOKEN, or RIPTIDE_PASSWORD (with RIPTIDE_USER)
when that Riptide server asks for them.
"""
import asyncio
import base64
import sys
import html
import json
import os
import re
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any, Literal

import anyio

from mcp.server.mcpserver import Image, MCPServer
from mcp.server.mcpserver.exceptions import ToolError

RIPTIDE = (os.environ.get("RIPTIDE_URL") or os.environ.get("WOBBLE_URL") or "http://127.0.0.1:5173").rstrip("/")
KEY = ""   # set by server.py when this runs inside it: its own way in


def headers() -> dict:
    """What every call sends: JSON, and the way in when the Riptide server asks for a password."""
    h = {"Content-Type": "application/json"}
    if KEY:
        h["X-Riptide-Internal"] = KEY
    elif os.environ.get("RIPTIDE_TOKEN") and os.environ["RIPTIDE_TOKEN"].strip().lower() != "random":
        h["Authorization"] = "Bearer " + os.environ["RIPTIDE_TOKEN"]
    elif os.environ.get("RIPTIDE_PASSWORD"):
        pair = f"{os.environ.get('RIPTIDE_USER', '')}:{os.environ['RIPTIDE_PASSWORD']}".encode()
        h["Authorization"] = "Basic " + base64.b64encode(pair).decode()
    h["X-Riptide"] = "1"
    return h


def refused(e: urllib.error.HTTPError) -> None:
    if e.code == 401:
        raise RiptideError(f"The Riptide server at {RIPTIDE} wants its token or password: set RIPTIDE_TOKEN, or "
                           "RIPTIDE_PASSWORD (and RIPTIDE_USER if it has a user name), or check them.") from None

mcp = MCPServer(
    "riptide",
    instructions=(
        "Riptide is a keyframe motion-graphics editor running in the user's browser. Use get_project first to see the "
        "canvas, duration and layers (ids, types, timing, which properties are keyframed). Riptide can have several windows "
        "open, each a project of its own: list_windows shows them, use_window picks one and open_window opens another; "
        "with only one window open, tools work in it. With more than one open, call list_windows and then use_window with "
        "the one the user means (ask them when it is unclear) before anything else: until a window is picked, the other "
        "tools refuse to act. A shared project requires shared_project with exact window, room, revision, page and the "
        "private code the user enabled in Work together. Ordinary tools cannot edit shared projects. Use see_frames to look at "
        "the animation (a contact sheet over time) and see_frame for one moment. Coordinates are canvas pixels with "
        "x,y at the layer's centre; times are seconds. Colours are hex strings. list_capabilities gives every layer "
        "type's properties, the easing names, presets and blend modes. All edits appear live and can be undone. "
        "To edit footage: add_video brings in a file, get_timeline shows the cut (each clip's place and the part of its "
        "file it plays), and trim_clip, split_clip, split_all, ripple_trim, insert_clip, cut_range, sequence_clips, set_transition and set_speed cut it; "
        "transcribe (or set_transcript) gives clips their words, so get_transcript, cut_words, remove_fillers and "
        "make_captions(source=\"speech\") edit and caption by what is said; check_edit, see_frames and export_audio "
        "review it, and render_video makes the finished file."
    ),
)


class RiptideError(ToolError):
    """Shown to the agent verbatim (other exceptions are masked as 'Error executing tool')."""


# The Riptide window every tool works in: its id, set by use_window or open_window; None is the one last used.
WINDOW: str | None = None
# Whether a window was picked on purpose (use_window, even with none, or open_window). With more than one window open,
# tools refuse to act until one is, so a change never lands in the wrong project.
PICKED = False


def must_pick() -> None:
    """Raise when several windows are open and none has been picked yet."""
    if PICKED or WINDOW:
        return
    try:
        found = post("/api/live/status", None, timeout=5).get("windows") or []
    except RiptideError:
        return      # call() reports the server being down
    if len(found) > 1:
        raise RiptideError(
            f"Riptide has {len(found)} windows open: " + ", ".join(f'"{w["name"]}" ({w["id"]})' for w in found)
            + ". Pick the one the user means with use_window first (ask them if it is unclear), then try again.")


def post(path: str, body: dict | None, timeout: float = 60) -> Any:
    """What the Riptide server answers to BODY at PATH (a GET with no body)."""
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(f"{RIPTIDE}{path}", data=data, headers=headers())
    try:
        with urllib.request.urlopen(req, timeout=timeout + 5) as r:
            found = json.loads(r.read())
    except urllib.error.HTTPError as e:
        refused(e)
        try:
            found = json.loads(e.read())
        except Exception:
            raise RiptideError(f"Riptide server error {e.code}") from None
    except urllib.error.URLError:
        raise RiptideError(f"Cannot reach the Riptide server at {RIPTIDE}. Start it with: .venv/bin/python server.py") from None
    if isinstance(found, dict) and found.get("ok") is False:
        raise RiptideError(found.get("error") or "The editor refused that change")
    return found


def call(op: str, args: dict | None = None, timeout: float = 60) -> Any:
    must_pick()
    body = json.dumps({"op": op, "args": {k: v for k, v in (args or {}).items() if v is not None}, "timeout": timeout,
                       "window": WINDOW}).encode()
    req = urllib.request.Request(f"{RIPTIDE}/api/live/op", data=body, headers=headers())
    try:
        with urllib.request.urlopen(req, timeout=timeout + 5) as r:
            data = json.loads(r.read())
    except urllib.error.HTTPError as e:
        refused(e)
        try:
            data = json.loads(e.read())
        except Exception:
            raise RiptideError(f"Riptide server error {e.code}") from None
    except urllib.error.URLError:
        raise RiptideError(f"Cannot reach the Riptide server at {RIPTIDE}. Start it with: .venv/bin/python server.py") from None
    if isinstance(data, dict) and data.get("ok") is False:
        raise RiptideError(data.get("error") or "The editor refused that change")
    return data


async def acall(op: str, args: dict | None = None, timeout: float = 60) -> Any:
    """call() on a worker thread, so waiting for the browser never blocks the MCP server's event loop."""
    return await anyio.to_thread.run_sync(lambda: call(op, args, timeout))


def png(data_url: str) -> Image:
    return Image(data=base64.b64decode(data_url.split(",", 1)[1]), format="png")


# ---------- windows ----------
@mcp.tool()
async def list_windows() -> dict:
    """Every Riptide window open in the browser: its id, its project's name, and which was used last. Each window is
    a project of its own. With no use_window, tools work in the one used last."""
    found = await anyio.to_thread.run_sync(lambda: post("/api/live/status", None, 10))
    return {"windows": found.get("windows", []), "working_in": WINDOW or "the window used last",
            **({"pick": "More than one window is open: call use_window with the one the user means before acting."}
               if len(found.get("windows", [])) > 1 and not (PICKED or WINDOW) else {})}


@mcp.tool()
async def use_window(window: str | None = None) -> dict:
    """Work in one Riptide window from now on: its id, or its project's name (or the start of it), from
    list_windows. None goes back to whichever window was used last. With more than one window open, call this before
    any other tool: they refuse to act until a window is picked."""
    global WINDOW, PICKED
    PICKED = True
    if window:
        found = (await anyio.to_thread.run_sync(lambda: post("/api/live/status", None, 10))).get("windows", [])
        wanted = window.strip().lower()
        match = next((w for w in found if w["id"] == window), None) or next((w for w in found if w["name"].lower() == wanted), None) \
            or next((w for w in found if w["name"].lower().startswith(wanted)), None)
        if not match:
            raise RiptideError(f"No window is called {window!r}. Open ones: " + ", ".join(f'"{w["name"]}" ({w["id"]})' for w in found))
        WINDOW = match["id"]
        return {"ok": True, "working_in": match}
    WINDOW = None
    return {"ok": True, "working_in": "the window used last"}


@mcp.tool()
async def open_window(name: str = "Untitled", width: int | None = None, height: int | None = None,
                      duration: float | None = None, background: str | None = None) -> dict:
    """Open another Riptide window in the browser with a new project of its own, and work in it from now on. The
    windows already open keep their projects."""
    global WINDOW, PICKED
    body = {"name": name, "width": width, "height": height, "duration": duration, "background": background}
    found = await anyio.to_thread.run_sync(lambda: post("/api/live/open", {k: v for k, v in body.items() if v is not None}, 25))
    WINDOW = found["window"]["id"]
    PICKED = True
    return {"ok": True, "working_in": found["window"]}


@mcp.tool()
async def shared_project(window: str, room: str, revision: int, page: str, grant: str,
                         operation: Literal["get_project", "get_layer", "add_layer", "update_layer", "set_keyframes",
                                            "delete_keyframes", "delete_layer", "add_world"],
                         args: dict | None = None) -> dict:
    """Inspect or edit an explicitly authorized shared project. Use list_windows for the exact window id and its
    shared room, revision and sequence (page) id. The user enables MCP editing and gives you a private code in
    Work together. Never reuse a stale revision: inspect again after any conflict. Each call is independently
    scoped; it never changes the default MCP window. Operations use the same arguments as their editor tools
    (get_layer/update_layer: id or name, add_layer: type/name/props, add_world: scene/name/props).
    Changes are confirmed by the room before success; stale edits are refused. No file or network operations."""
    body = {"window": window, "op": "shared_project", "args": {"room": room, "revision": revision, "page": page,
            "grant": grant, "op": operation, "args": args or {}}, "timeout": 45}
    return await anyio.to_thread.run_sync(lambda: post("/api/live/op", body, 45))


# ---------- seeing ----------
@mcp.tool()
async def get_project() -> dict:
    """Overview of the open project: canvas size and background, duration, fps, playhead, markers, audio,
    and every layer (front first) with its id, type, in/out times, current property values and which properties have keyframes."""
    return await acall("get_project")


@mcp.tool()
async def get_layer(layer: str) -> dict:
    """Everything about one layer: all property values and every keyframe (time, value, easing). `layer` is its id or name."""
    return await acall("get_layer", {"id": layer})


@mcp.tool()
async def list_capabilities() -> dict:
    """Layer types with the properties each accepts, easing names, animation preset names, blend modes and looks."""
    return await acall("list_capabilities")


@mcp.tool()
async def see_frame(time: float | str | None = None, width: int = 720) -> Image:
    """Render the animation at `time` seconds (default: the playhead) and return it as an image `width` px wide."""
    return png((await acall("render_frame", {"time": time, "width": width}))["png"])


@mcp.tool()
async def see_frames(count: int = 8, times: list[float | str] | None = None, width: int = 300) -> Image:
    """A contact sheet of the animation: `count` evenly spaced moments (2-16) or the exact `times` you list,
    each labelled with its time. The best way to judge motion and timing."""
    return png((await acall("render_frames", {"count": count, "times": times, "width": width}))["png"])


# ---------- changing ----------
@mcp.tool()
async def add_layer(type: Literal["rect", "ellipse", "polygon", "star", "arc", "text", "wave", "path", "blob", "speedlines", "particles", "through", "shape3d", "camera", "figure", "adjust"], name: str | None = None,
              props: dict | None = None, start: float | str | None = None, end: float | str | None = None) -> dict:
    """Add a layer on top. `props` are initial values, e.g. {"x": 540, "y": 300, "w": 400, "h": 120, "fill": "#ff5a36", "radius": 20}
    or for text {"text": "Hello", "size": 96, "weight": 800, "fill": "#111111"}. `start`/`end` limit when it is visible (seconds).
    Text also takes "font" (a font's name: Inter, Arial, Georgia, or a library font such as Montserrat, Bebas Neue, Playfair
    Display, Pacifico, JetBrains Mono, fetched when used), "italic" (true/false), "align" ("left" | "center" | "right" | "justify",
    which spreads lines wrapped by "wrapW" to both edges),
    "tcase" ("none" | "upper" | "lower" | "title" | "small" for small capitals) and "lineh" (line height, % of the size, 110 by default),
    "paraGap" (room after each paragraph in px, on top of the line height; 0 by default). Tab stops: a tab typed in the
    text ("\t") moves the words after it to the next stop: "tabs" lists stops in px from the line's start, each with an
    optional letter for how the words after it sit (none for their left edge on it, r right edge, c middle, . the decimal
    point of a number), as "200 400r 520c 640."; past them a stop comes every "tabW" px (0 for twice the size).
    Columns: with a width set ("wrapW"), "cols" (1 to 12) sets the text in that many columns across the width, the
    lines shared out so they end level, "colGap" px apart (32 by default, keyable).
    Text wrap: on a picture, shape or group, "runaround" true makes the lines of any text with a width that it covers on
    the same page go round it, "runGap" px off its edge (12 by default, keyable); an oval's lines follow its curve, and
    with it in the middle the words go on past it on the same line.
Drop caps: on a wrapped text (wrapW) set left or justified, "dropN" 2 to 8 draws its first letter (with any opening
    quote) down through that many lines, the lines beside it moved over; "dropGap" px after it (8 by default).
Hyphenation: on a wrapped text, "hyph" true splits long English words with a hyphen where a line ends (careful: words
    of 6 letters or more, 2 letters before and 3 after a break, no capitals-only words, numbers or links, no
    paragraph's last word, at most 2 hyphens in a row). A soft hyphen (U+00AD) in the text is a place a word may break.
Each corner: on a rect, image or video, "rEach" true rounds each corner on its own: "rTL", "rTR", "rBR", "rBL" px (top
    left round to bottom left, keyable; turned on they start from "radius"). Kept in SVG, CSS, Lottie and decks.
Changing words: text "words" ("make it | ask Flash | ship it", split by |) take turns after the layer's own "text"
("Just"), one space after it, changing at each time in "wordTimes" (comma separated seconds or "bar:beat", e.g.
"2:1, 2:3, 3:1"; or "wordStart" then every "wordEvery" seconds). On each change the whole line re-centres on its
new width over "wordMove" seconds (0.25 by default), the old word lifting away as the new one rises in, every
width measured in the loaded font; "wordFill" colours the words (the fill by default). Nothing to measure or key.
Word gap: a font's space plus the side bearings either side of it reads too wide at display sizes. Any text layer
with "wordGap" (% of the size; 0, the default, is the font's own space) sets every space in it to exactly that
distance from the last ink of one word to the first ink of the next, and centres each line on its ink; 22 to 28
reads right for headlines. Changing words always space this way (24 unless set), "Just" to the word included.
Fit around: a "rect" or "ellipse" with "fit" (layer names or ids, comma separated) sizes and places itself round
those layers at every moment, plus "fitPad" pixels each side (30 by default): a pill round a changing line of
text, a card round a plan, always tight and centred. Put it below them.
Text "retype" is a second text to change to: with it set, apply the "Retype" preset to type the text, backspace
to the part both share, then type the rest of the new one (reveal 0-1 types, 1-2 erases, 2-3 types the new text).

    Hand-made shapes: a "path" is a line drawn by hand, SVG path data in "pathd" (e.g. "M10 80 C 30 10, 60 10, 90 80")
    drawn in its own view box "vb" ("minX minY width height", "0 0 100 100" by default) stretched to w x h, in
    "stroke" at "strokeWidth" pixels, with round ends. "reveal" 0 to 1 draws it on like a pen (key it 0 to 1 over a
    second or so; "ink" 0 to 100 makes it a brush pen's line, fine where it touched down and lifted off and
    swelling between, the end being drawn on its fine point, and with "boil" about 1.5 it is an ink-line animation), and "erase" 0 to 1 takes it away the way an eraser would, from its start along the pen's own path
    (paths, waves and arcs; the Erase preset keys it); "pfill" true also fills it with "fill". A "blob" is an organic shape: a soft polygon of "points"
    sides (8 by default), pushed out of true by "wobble" (0 to 100), its outline changing smoothly as "morph" moves
    (key it 0 to 100 over a scene for a shape that breathes) and different for each "seed". Any layer takes "boil"
    (pixels, 1 to 4 is hand-drawn): its edges tremble ten times a second, the way a frame redrawn by hand does.
    "particles" sends out confetti, sparks, snow, rain, bubbles, dust, smoke, mist, embers, stars, fireworks or warp (stars rushing out of the middle at you; ptKind) from its box (w and h: a point, a
    line or an area): ptRate a second and ptBurst all at once at its start (ptStop seconds then no new ones), each
    living ptLife seconds, flying at ptSpeed px a second towards ptDir degrees (-90 up) spread over ptSpread degrees,
    pulled by ptGravity (px/s², negative rises), slowed by ptDrag %, pushed by ptWind, spinning ptSpin degrees a
    second, ptSize px with ptSizeVar % variety; ptSeed picks another set; colours fill, fill2 and mid1. Every
    frame is worked out from the time alone, so it scrubs and exports the same.
    Ordinary particles also take ptEmitter "box" | "point" | "ellipse"; ptEndSize (% of birth size, 100 default),
    ptFadeIn and ptFadeOut (% of life, -1 uses the existing kind's fade), ptColorMode "random" | "life" (interpolates
    fill -> fill2 -> mid1), ptLimit (1–4000, default 4000). Size/fades may be keyed with set_keyframes.
    Fireworks and warp retain their specialized models. Changing emission dynamics is not a historical simulation.
    "speedlines" are streaks rushing out from the middle of the box to its edge: "count" of them, "lineLen" (% of
    the way out), "thick" (px), "hole" (% clear in the middle), "rush" (% speed), "seed", in "fill"; make the box
    bigger than the canvas so they run off it. A "through" is the shot-through look: something right in front of the
    lens, so close it is only colour and light, parting round a clear spot that shows the subject. "thing" "ribbon"
    (fabric or plastic folds) | "leaves" | "leak" (a light leak), "fill" and "fill2" its colours, "cover" (% of the
    frame it fills), "hole" (clear spot size %), "holeX" and "holeY" (where the clear spot is, % across and down),
    "soft" (% out of focus), "glints" (discs of out-of-focus light), "drift" (slow hand-held movement), "seed".
    Put it above a photo or video of the subject and size it a little bigger than the canvas. Any layer takes "echo" (copies of it from a moment before, fading:
    a trail on a move, or with "echoScale" growing each copy %, rings pulsing off a logo), "echoGap" (seconds between
    copies), "echoFade" (% the oldest has faded), pictures and clips "lumaKey" ("dark" takes out what is darker than
    "lumaCut" %, for fire or smoke shot on black; "light" what is lighter; "lumaSoft" % fades it in), "rays" (light rays streaming out of its bright parts, 0 to 300 %,
    with "raysLen" their length %, "raysX" and "raysY" where they stream from, % of the layer's half-size from its
    middle, "raysThr" how bright a part must be to shine, % and "raysTint" a hex colour, "" for its own colours),
    and "zblur" (zoom blur from its centre, 0 to 200: a rush forward;
    on a full-canvas "adjust" layer it smears the whole frame), and "mosaic" (square blocks this many px across, 0
    off: with a mask on an "adjust" layer, and track_mask, it hides a face or a number plate). Shapes, drawn lines,
    pictures and clips take outline effects, all keyable, in px: "bendRound" (rounds sharp corners), "bendOffset"
    (grows the outline, or shrinks it below 0), "bendPucker" (-100 to 100: below 0 each side caves in towards the
    middle, a star from a box; above 0 it bows out, a pillow; the corners stay put), "bendTwist" (degrees: the outline
    turned round its middle, most at the middle, so straight sides wind into curves), "bendZig" (zig-zag ridge
    height) with "bendZigN" (ridges per 100 px),
    "bendRough" (roughen) with "bendRoughN" (bumps per 100 px) and "bendRoughMove" (moves per second, 0 still), and
    "bendSmooth" (true: curved ridges and bumps). Fluted glass, on any layer or an "adjust" layer above
    others: "flute" (rib width px; 0 off: a few wide ribs, 150 to 300 on 1080, for big panels, 20 to 60 for reeded
    glass), "fluteDir" ("down" or "across"), "fluteBend" (how much each rib bends and mirrors what is behind it, %),
    "fluteStreak" (px drawn out along the ribs), "fluteLines" (fine lines in the glass, %), "fluteShine" (light down
    each rib's middle, shade at its edges, %), "fluteChroma" (colour split at edges, px) and "fluteShift" (px; key it
    to slide the glass across what is behind it). Pictures and videos added by the user take "cutout"
    true (the person in them cut out of their background, no green screen needed), "cutEdge" (edge softness) and
    "cutGrow" (-10 to 10, pushes the edge out or in); set them with update_layer. Pictures and videos also take
    "lensBend" (-100 to 100, keyable): negative takes out the bend of a wide, action or fisheye camera so straight lines
    are straight again, positive bulges the middle out like a fisheye; "lensFill" (true by default) zooms just enough
    that no corner is left empty.

    3D: "shape3d" is a lit solid, {"shape": "cube" | "sphere" | "cylinder" | "cone" | "torus" | "text", "w": 300, "h": 300,
    "d": 300 (thickness), "rotX": -20, "rotY": 30, "material": "matte" | "glossy" | "metal", "fill": "#4c8dff",
    "lightAngle": -45 (where the light comes from, degrees round from the top), "text": "Hi" (for shape "text")}.
    Any flat layer becomes 3D with {"three": true}, then turns with rotX and rotY (degrees) and moves back with z
    (pixels; positive is further away). A "camera" films every 3D layer: x and y are the point it looks at,
    orbit and tilt swing it round that point (degrees), dolly moves it closer (pixels), zoom narrows the lens
    (1 is normal) and rotation rolls it. A camera with "follow" (a layer's name or id) looks at that layer at every
    frame, exactly, with no lag, however it moves; "followMix" (0 to 100, animatable) mixes from the camera's own x
    and y to the layer's, to ease into a follow and out of it. The top visible camera is the one that films; with none, depth 0 is the
    canvas exactly. All of these animate.

    A "figure" is a person, a wooden mannequin: h is its height. Its joints are angles in degrees, all 0 standing
    with arms down: neck, spine, shoulderL, elbowL, shoulderR, elbowR, hipL, kneeL, hipR, kneeR (positive turns
    clockwise; each is relative to the part above). side (0 facing you, 100 side on) turns it. Every joint animates;
    the presets "Walk", "Run" (on the spot), "Walk across", "Stroll across", "Brisk walk across", "Jog across", "Run across",
    "Sprint across" (stepping at a real pace, feet planted, from where it stands across the canvas for the length of
    the film), "Jump", "Wave hello", "Dance", "Sit down", "Cheer" and "T-pose" pose it.

    Physics, on any flat layer: phys "falls" (a rigid body that drops, bounces and tumbles; a figure falls as a
    ragdoll) or "fixed" (a solid surface; keyframe it to push things), with bounce and friction (0 to 100), mass,
    vx and vy (a push, pixels a second), spin (degrees a second) and physAt (when it starts falling; before then its
    keyframes move it, and their speed carries on). The scene's gravity (pixels a second squared, default 1800),
    walls ("floor", "box" or "none") and drag (air, default 1) can be set from any layer's props.

    Finishing, on any layer that draws: mask "rect" | "ellipse" | "pen" (mx, my, mw, mh place it in the layer's own
    pixels from its centre; mround rounds a rect's corners; feather softens its edge, pixels; minv true keeps the
    outside; a pen mask's points are mpts, [[x, y], ...] around mx, my). matte "alpha" | "alphainv" | "luma" |
    "lumainv" shapes the layer by the one directly above it, which is then not drawn. A colour grade: temp and tint
    (-100 to 100), expo (stops), levels lvBlack, gamma, lvWhite, outBlack, outWhite (0 to 255), colour wheels
    (lift shadows, gamma mids, gain highlights, off everything: <w>Hue degrees round the wheel, <w>Amt 0 to 100 how far
    towards that colour, <w>Lum -100 to 100 its brightness, e.g. gainHue 30, gainAmt 40 warms highlights), curves
    {"rgb" | "r" | "g" | "b": [[x, y], ...] from 0 to 1}, vig (vignette, 0 to 100) with vigSize (%), and lut (the name
    of a .cube LUT loaded in the editor) with lutMix (%). Keep one colour: keep (% the rest is greyed, 0 off) keeps
    the colours near keepHue (degrees: 0 red, 120 green, 240 blue) within keepRange degrees, fading over keepSoft,
    e.g. a red tie in a grey world. Change one colour: qual true picks the colours near qHue (degrees) within
    qWidth degrees either side and at least qSatMin % saturated, fading over qSoft degrees, and changes only them by
    qShift (degrees round the wheel), qSat (%, 100 unchanged) and qLum (-100 to 100), e.g. a red car made blue;
    qInvert changes everything else instead, qShow shows what is picked in white. Images and videos key out a green screen with chroma true,
    keyColor (the screen's colour), keyTol and keySoft (0 to 100) and spill (%). An "adjust" layer draws nothing
    itself: its blur, adjustments, grade, vignette and mask apply to everything under it, within its box (w and h;
    it starts the size of the canvas). All the numbers animate."""
    return await acall("add_layer", {"type": type, "name": name, "props": props or {}, "in": start, "out": end})


@mcp.tool()
async def export_scene(path: str, layer: str | None = None, at_time: float | str = 0,
                       format: Literal["glb", "usdz"] = "glb") -> dict:
    """Export a 3D world as one scene file: a .glb of its land, props, people and 3D layers (metres,
    y up, the ground at 0) with the world's sky, sun, fog, ground and water settings, the camera, and every prop by
    type, name and place inside it (the root's extras, riptideScene). FORMAT "usdz" writes a .usdz instead (Universal
    Scene Description, packed): every shape as a mesh with physically based materials and its pictures as textures,
    which phones open in their augmented reality view and 3D apps and film pipelines read; the sky, sun and camera
    stay out of it, and so does a flat floor wider than a kilometre, such as a studio's endless floor. PATH is the file (.glb or .usdz), or a folder to write <world>.<format> into. LAYER is the world
    (the first if left out); AT_TIME the moment taken, for what moves."""
    out = await acall("export_scene", {"id": layer, "time": at_time, "format": format}, timeout=180)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith("." + format):
        name = "".join(c if c.isalnum() else "-" for c in str(out["scene"].get("world_name") or "world").lower()).strip("-")
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, f"{name or 'world'}.{format}")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out[format]))
    if format == "usdz":
        return {"file": os.path.abspath(target), "bytes": out["bytes"], "meshes": out["meshes"],
                "materials": out["materials"], "textures": out["textures"],
                "note": "one .usdz, metres, y up" + ("; the endless floor was left out" if out.get("floor_left_out") else "")}
    return {"file": os.path.abspath(target), "bytes": out["bytes"], "objects": len(out["scene"]["objects"]),
            "note": "one .glb, the scene inside it"}


@mcp.tool()
async def export_slides(path: str, at_time: float | str | None = None) -> dict:
    """Export the project as a slide deck (.pptx) that presentation apps open and edit: each frame on the canvas is
    a slide, in reading order (top to bottom, then left to right), or the whole canvas is one slide when there are no
    frames. Text stays editable text (font, size, bold, italic, colour, alignment, letter and line spacing), rectangles,
    ellipses, polygons, stars, blobs and drawn lines stay shapes (fills, linear and radial gradients, outlines, see
    through; an angular, diamond or mesh fill as a picture inside the shape), and pictures stay pictures. Anything a
    deck cannot hold as such (effects, styles, 3D, video, fluids) goes in as a picture of how it looks, in its place. PATH is the file (.pptx), or a folder to
    write <project>.pptx into. AT_TIME is the moment taken, for what moves (the playhead if left out)."""
    args = {} if at_time is None else {"time": at_time}
    out = await acall("export_slides", args, timeout=180)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".pptx"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "slides.pptx")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out["pptx"]))
    return {"file": os.path.abspath(target), "bytes": out["bytes"], "slides": out["slides"],
            "pictures": out["pictures"], "layers_as_pictures": out["as_pictures"], "slide_size": out["size"]}


@mcp.tool()
async def import_slides(path: str) -> dict:
    """Open a slide deck (.pptx, from any presentation app) in the project: every slide becomes a frame of the deck's
    slide size, laid out in rows, with what is on it as layers to edit and animate. Text boxes and placeholders come in
    as text (font, size, bold, italic, colour, alignment, spacing and bullets, with what the slide's layout and master
    give them), shapes as rectangles, ellipses or drawn shapes with their fills, gradients and outlines, pictures as
    pictures (cropped as on the slide), lines as lines, tables as cells, groups taken apart in place, and the shapes the
    layout and master put on every slide. A chart comes in as a chart layer of its first series; a diagram or an
    embedded object as a labelled stand-in. Each run of paragraphs that look alike becomes one text layer. An empty
    project takes the size of the laid-out frames; otherwise they go below what is there."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    must_pick()
    url = await anyio.to_thread.run_sync(lambda: upload(p, os.path.basename(p)))
    return await acall("import_slides", {"url": url, "name": os.path.basename(p)}, timeout=600)


@mcp.tool()
async def pattern_fill(layer: str | int | None = None, kind: Literal["dots", "dots2", "stripes", "checks", "grid", "plus", "zigzag", "waves", "triangles", "hex", "picture"] | None = None,
                       picture: str | None = None, size: float | None = None, mark: float | None = None, angle: float | None = None,
                       x: float | None = None, y: float | None = None, scroll_x: float | None = None, scroll_y: float | None = None,
                       colour: str | None = None, ground: str | None = None, off: bool = False) -> dict:
    """Fill a layer (LAYER, an id or name; the picked layer if left out) with a repeating pattern: KIND dots, dots2
    (staggered dots), stripes, checks, grid, plus (crosses), zigzag, waves, triangles, hex (a honeycomb), or a PICTURE
    from Media (its name) tiled. SIZE is one repeat in pixels, MARK how big each mark is (percent), ANGLE turns the
    pattern, X and Y slide it, SCROLL_X and SCROLL_Y move it on its own (pixels a second). COLOUR is the marks'
    colour, GROUND the colour under them (empty for clear). OFF takes the pattern off. Every number keys."""
    return await acall("pattern_fill", {k: v for k, v in {"layer": layer, "kind": kind, "picture": picture, "size": size, "mark": mark, "angle": angle, "x": x, "y": y,
                                                         "scroll_x": scroll_x, "scroll_y": scroll_y, "colour": colour, "ground": ground, "off": off or None}.items() if v is not None})


@mcp.tool()
async def shapes_into_one(layers: list[str | int] | None = None, mode: Literal["union", "subtract", "intersect", "exclude"] = "union",
                          group: str | int | None = None, name: str | None = None) -> dict:
    """Make two or more shapes (LAYERS, ids or names: rectangles, ellipses, polygons, stars, blobs or filled drawn
    shapes; the picked layers if left out) into one drawn shape with an exact outline. MODE union is everything any of
    them covers, subtract the bottom shape with the others cut out of it, intersect only where they all overlap, and
    exclude where an odd number of them overlap. Curves stay curves and holes stay holes; the new shape takes the top
    shape's look (the bottom one's for subtract) and its place, and the shapes it came from are taken out (undo puts
    them back). GROUP instead makes a group set to Combine into its one shape. Taken at the playhead."""
    return await acall("shapes_into_one", {k: v for k, v in {"layers": layers, "mode": mode, "group": group, "name": name}.items() if v is not None})


@mcp.tool()
async def shape_builder(layers: list[str | int] | None = None, join: list[list[list[float]]] | None = None,
                        remove: list[list[float]] | None = None, list_areas: bool = False) -> dict:
    """Shape builder on two or more overlapping shapes (LAYERS, ids or names: rectangles, ellipses, polygons, stars,
    blobs or filled drawn shapes; the picked layers if left out). Their outlines cut the canvas into areas. With
    LIST_AREAS (or nothing to do) it returns each area with a POINT inside it, the shapes covering it and its size.
    JOIN is a list of sets, each a list of [x, y] canvas points: the areas under one set's points become one drawn
    shape in the look of the first point's area (a set of one point makes that area a shape of its own). REMOVE is a
    list of [x, y] points whose areas are taken out. What is left of each shape stays one shape in its own look, cut
    where areas were joined or taken out; the shapes it came from are replaced, and undo puts them back."""
    return await acall("shape_builder", {k: v for k, v in {"layers": layers, "join": join, "remove": remove, "list": list_areas or None}.items() if v is not None})


@mcp.tool()
async def selection_colours(layers: list[str | int] | None = None) -> dict:
    """The colours LAYERS (ids or names; the picked layers if left out) draw with, what is inside groups and frames
    among them too: fills, gradient stops, lines, frame fills and borders, styled words and highlights, layer styles
    and any other colour that was set and shows. Each comes as #rrggbb (#rrggbbaa when see-through) with how many
    times it is used and by which layers, the most used first."""
    return await acall("selection_colours", {k: v for k, v in {"layers": layers}.items() if v is not None})


@mcp.tool()
async def replace_colour(from_colour: str, to_colour: str, layers: list[str | int] | None = None, any_alpha: bool = True) -> dict:
    """Change FROM_COLOUR to TO_COLOUR everywhere LAYERS (ids or names; the picked layers if left out, and what is
    inside groups and frames among them) use it, keyframes included, as one undo step. See-through uses keep how
    see-through they were; with ANY_ALPHA (on by default) see-through versions of FROM_COLOUR change too."""
    return await acall("replace_colour", {k: v for k, v in {"from": from_colour, "to": to_colour, "layers": layers, "any_alpha": any_alpha}.items() if v is not None})


@mcp.tool()
async def path_pieces(layer: str | int, cut: list[int] | None = None, join: list[list[int | str]] | None = None,
                      close: int | None = None, separate: bool = False) -> dict:
    """The pieces of a drawn shape or line (LAYER, a path layer's id or name), and cutting and joining them, as with
    scissors and Join. With nothing else it lists each piece: its number from 0, how many points, whether it is
    closed, and where it starts and ends. CUT is [piece, point]: a closed outline opens at that point, an open line
    becomes two pieces there. JOIN is [[piece, "start" | "end"], [piece, "start" | "end"]]: those two ends become one
    line (ends that sit together become one point). CLOSE is a piece to close into an outline. SEPARATE makes every
    piece its own layer in the same look. One undo step each."""
    return await acall("path_pieces", {k: v for k, v in {"id": layer, "cut": cut, "join": join, "close": close, "separate": separate or None}.items() if v is not None})


@mcp.tool()
async def erase_shapes(points: list[list[float]], size: float = 24, layers: list[str | int] | None = None) -> dict:
    """Rub out parts of shapes along a stroke, as a vector eraser: POINTS are the stroke's [x, y] canvas points (one
    point rubs out a round spot), SIZE its width in px with round ends. It cuts into LAYERS (ids or names), or every
    visible, unlocked shape under the stroke when left out: rectangles, ellipses, polygons, stars, blobs and filled
    drawn shapes, each becoming a drawn shape with the stroke taken out (curves elsewhere kept). One undo step."""
    return await acall("erase_shapes", {k: v for k, v in {"points": points, "size": size, "layers": layers}.items() if v is not None})


@mcp.tool()
async def knife_shapes(points: list[list[float]], layers: list[str | int] | None = None) -> dict:
    """Cut shapes apart along a line, as a knife: POINTS are the line's [x, y] canvas points (two or more). Every shape
    the line goes right across (LAYERS, ids or names, or every visible, unlocked shape under it when left out) comes
    apart into separate drawn shapes in its look, named after it with a number; a line that stops inside a shape
    leaves it whole. One undo step."""
    return await acall("knife_shapes", {k: v for k, v in {"points": points, "layers": layers}.items() if v is not None})


@mcp.tool()
async def layer_css(layers: list[str | int] | None = None, time: float | None = None) -> dict:
    """The CSS a web page would use for LAYERS (ids or names; the picked layers if left out), a block for each, at
    TIME (the playhead if left out): place and size from the frame or canvas they are on, turning, see-through, the
    fill as a colour or gradient, corners, the line as a border, shadows and glows, blurs and colour filters, the
    blend mode; text with its font, size, weight, line height, spacing, case, alignment and colour; a frame's fill,
    border, corners, clipping and auto layout as flexbox. What CSS cannot say is left out with a note."""
    return await acall("layer_css", {k: v for k, v in {"layers": layers, "time": time}.items() if v is not None})


@mcp.tool()
async def sharpen(layer: str | int | None = None, amount: float | None = None, radius: float | None = None,
                  threshold: float | None = None) -> dict:
    """Sharpen a layer with an unsharp mask (LAYER, an id or name; the picked one if left out; an adjustment layer
    sharpens everything under it). AMOUNT is 0 (off) to 500 %, RADIUS how wide an edge it works on in px (under 1
    for fine detail, a few for a soft picture; 1.5 by default), THRESHOLD how different neighbouring pixels must be
    before they are sharpened (0 to 255), so smooth skin and sky stay smooth. Only the light is sharpened, so no
    coloured fringes; every setting keys (usmAmt, usmRad, usmThr through update_layer)."""
    return await acall("sharpen", {k: v for k, v in {"layer": layer, "amount": amount, "radius": radius, "threshold": threshold}.items() if v is not None})


@mcp.tool()
async def selective_colour(colours: Literal["reds", "yellows", "greens", "cyans", "blues", "magentas", "whites", "neutrals", "blacks"],
                           layer: str | int | None = None, cyan: float | None = None, magenta: float | None = None,
                           yellow: float | None = None, black: float | None = None,
                           method: Literal["relative", "absolute"] | None = None) -> dict:
    """Selective colour on a layer (LAYER, an id or name; the picked one if left out; an adjustment layer works on
    everything under it): move one range of COLOURS by its inks, each -100 to 100. More CYAN takes red out of that
    range, more MAGENTA takes green out, more YELLOW takes blue out, more BLACK darkens it. Each range keeps its own
    four. METHOD relative (the default) changes each by how much of that ink the colour already has; absolute changes
    them all by the same. Every amount keys (sc_<range>_C, _M, _Y, _K through update_layer)."""
    return await acall("selective_colour", {k: v for k, v in {"layer": layer, "colours": colours, "cyan": cyan, "magenta": magenta, "yellow": yellow, "black": black, "method": method}.items() if v is not None})


@mcp.tool()
async def photo_filter(layer: str | int | None = None, color: str | None = None, density: float | None = None,
                       keep_brightness: bool | None = None) -> dict:
    """A coloured glass over a layer, as a photo filter (LAYER, an id or name; the picked one if left out; an
    adjustment layer works on everything under it). COLOR is the filter's colour (warming orange #ec8a00 by
    default), DENSITY 0 (off) to 100 %, KEEP_BRIGHTNESS (on by default) puts each pixel back to its own brightness so
    the glass only tints. Density keys (pfDensity through update_layer)."""
    return await acall("photo_filter", {k: v for k, v in {"layer": layer, "color": color, "density": density, "keep_brightness": keep_brightness}.items() if v is not None})


@mcp.tool()
async def outline_stroke(layer: str | int | None = None) -> dict:
    """Make a layer's line (LAYER, an id or name; the picked layer if left out: a rectangle, ellipse, polygon, star,
    blob or drawn line with a stroke) into a filled drawn shape of the same width, ends and corners, in the line's
    colour, just above it. The layer keeps its fill without the line; a line with no fill is replaced. A line whose
    width, ink or marker changes along it, or that is drawing on, cannot be outlined."""
    return await acall("outline_stroke", {k: v for k, v in {"layer": layer}.items() if v is not None})


@mcp.tool()
async def list_controls() -> dict:
    """The project's controls: the few settings picked for anyone to change (a title's words, a colour, a number),
    each with its label, kind (text, colour, number, choice or toggle), value and the layers it sets."""
    return await acall("list_controls", {})


@mcp.tool()
async def set_control(control: str | int | None = None, value: str | float | bool | None = None, values: dict | None = None) -> dict:
    """Set a control (CONTROL, its label or id) to VALUE, or several at once with VALUES ({label: value}). A control
    sets the same thing on every layer it is tied to. Text takes words, colour a colour like #e8553d, number a number,
    choice one of its choices, toggle true or false."""
    return await acall("set_control", {k: v for k, v in {"control": control, "value": value, "values": values}.items() if v is not None})


@mcp.tool()
async def add_control(layer: str | int, setting: str, label: str | None = None, into: str | int | None = None) -> dict:
    """Make a layer's setting (LAYER, an id or name; SETTING, its property name such as text, fill, size or radius) a
    control named LABEL, or tie it to the control already named INTO, so one control sets both. A setting with keys
    cannot be a control. remove_control takes one away."""
    return await acall("add_control", {k: v for k, v in {"layer": layer, "setting": setting, "label": label, "into": into}.items() if v is not None})


@mcp.tool()
async def remove_control(control: str | int) -> dict:
    """Take a control (its label or id) off the project's controls. The layers keep their settings as they are."""
    return await acall("remove_control", {"control": control})


@mcp.tool()
async def save_template(path: str) -> dict:
    """Save the open project with its controls as a template (.riptemplate) at PATH (a file, or a folder to write
    template.riptemplate into), for add_template to drop into any project."""
    out = await acall("save_template", {}, timeout=180)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".riptemplate"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "template.riptemplate")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "w", encoding="utf-8") as f:
        f.write(out["template"])
    return {"file": os.path.abspath(target)}


@mcp.tool()
async def add_template(path: str, at_time: float | str | None = None) -> dict:
    """Drop a template (.riptemplate) into the open project: its layers fitted to the canvas and starting at AT_TIME
    (the playhead if left out), its pictures and fonts brought along, and its controls added beside the project's own
    (a taken label gets a number). An empty project takes the template's canvas size. One step of undo."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    with open(p, encoding="utf-8") as f:
        text = f.read()
    return await acall("add_template", {k: v for k, v in {"template": text, "at": at_time}.items() if v is not None}, timeout=180)


@mcp.tool()
async def text_to_shapes(layer: str | int | None = None) -> dict:
    """Make a text layer (LAYER, an id or name; the picked layer if left out) into one filled drawn shape of its words,
    letter for letter, in its place and its colour, with holes in the letters kept. The words are no longer editable
    as text; shapes_into_one can then cut them out of another shape or join them to one."""
    return await acall("text_to_shapes", {k: v for k, v in {"layer": layer}.items() if v is not None})


@mcp.tool()
async def line_style(
    layer: str | int | None = None,
    dashes: Literal["solid", "dash", "dot", "dashdot", "long"] | None = None,
    dash: float | None = None,
    gap: float | None = None,
    shift: float | None = None,
    march: float | None = None,
    start: Literal["none", "arrow", "triangle", "circle", "square", "diamond", "bar"] | None = None,
    end: Literal["none", "arrow", "triangle", "circle", "square", "diamond", "bar"] | None = None,
    end_size: float | None = None,
    color: str | None = None,
    color2: str | None = None,
    gradient: Literal["none", "across", "radial", "along"] | None = None,
    gradient_angle: float | None = None,
    position: Literal["edge", "inside", "outside"] | None = None,
) -> dict:
    """Dash a layer's line, end it in arrows, give it two colours, or set where it sits: LAYER (an id or name; the picked one if left out) is a rectangle,
    ellipse, polygon, star, blob, arc, wave or drawn line. DASHES: solid, dash, dot, dashdot or long; DASH and GAP are
    their lengths in pixels as seen (0 sets them from the line's width); SHIFT slides the dashes along; MARCH keys the
    shift so the dashes move that many pixels a second over the layer's time (0 stops them). START and END (drawn
    lines, arcs and waves): none, arrow, triangle, circle, square, diamond or bar; END_SIZE in % (100 is the usual
    size). A line drawn on over time carries its end on the pen's tip. Kept in SVG and slide decks (squares and bars
    go to a deck without their ends). COLOR is the line's colour; COLOR2 a second one, and GRADIENT how they meet:
    across the layer at GRADIENT_ANGLE (0 left to right, 90 top to bottom), radial from its middle out, or along the
    line from its start to its end (drawn lines, arcs and waves; others go across). Any layer with a line takes
    colours, text included. POSITION puts the line on the shape's edge (half in, half out), inside it or outside it
    (rectangles, ellipses, polygons, stars, blobs, pictures, footage and closed drawn lines; decks take inside, and
    outside goes to a deck as a picture). A layer with no line gets a 4 pixel one."""
    args = {"layer": layer, "dashes": dashes, "dash": dash, "gap": gap, "shift": shift, "march": march, "start": start, "end": end, "end_size": end_size,
            "color": color, "color2": color2, "gradient": gradient, "gradient_angle": gradient_angle, "position": position}
    return await acall("line_style", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def find_replace(
    find: str,
    replace: str | None = None,
    match_case: bool = False,
    whole_words: bool = False,
    pages: Literal["all", "this"] = "all",
    dry_run: bool = False,
    pattern: bool = False,
) -> dict:
    """Find words in the project's text layers, and replace them: FIND is the words, REPLACE what they become (leave it
    out, or set DRY_RUN, to only list where they are). MATCH_CASE and WHOLE_WORDS narrow it; PAGES is all of them or
    only the open one. PATTERN true reads FIND as a pattern (regular expression: \\d+ a number, ^ and $ a line's start
    and end), and REPLACE can then put back what each pair of brackets caught as $1, $2 ($& the whole match). It looks in each text layer's Text, keyed texts, Changing words and Retype, and styled words
    keep their looks. One step of undo. Returns every layer that has them, with its page and how many."""
    args = {"find": find, "replace": replace, "match_case": match_case or None, "whole_words": whole_words or None, "pages": pages, "dry_run": dry_run or None, "pattern": pattern or None}
    return await acall("find_replace", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def list_style(
    layer: str | int | None = None,
    kind: Literal["none", "bullet", "circle", "square", "number", "letter", "own"] | None = None,
    mark: str | None = None,
    indent: float | None = None,
    start: int | None = None,
) -> dict:
    """Make a text layer's paragraphs a list: LAYER (an id or name; the picked one if left out); KIND is bullet,
    circle, square, number, letter, own (MARK, up to 8 letters, in front of every item) or none. Each paragraph (a
    line typed with its own break) is an item with its mark hanging in front, and its wrapped lines stay lined up after
    the mark. INDENT is how far the words sit from the mark in pixels (0 sets it from the size); START is the first
    number or letter. A paragraph with no words has no mark. Kept in SVG, slide decks (the deck's own bullets and
    numbers, both ways) and Word documents."""
    args = {"layer": layer, "kind": kind, "mark": mark, "indent": indent, "start": start}
    return await acall("list_style", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def table_of_contents(frame: str | int | None = None) -> dict:
    """Put a table of contents on FRAME (an id or name; the picked frame, or the canvas): a text with a {contents} field
    that lists every heading on the pages (text in a style named Heading, Title, Chapter or Section, or with "toc"
    true), in reading order, each with its page number lined up on the right, level 2 headings and lower set in. It
    keeps itself up to date. Returns the new layer and its lines."""
    return await acall("table_of_contents", {k: v for k, v in {"frame": frame}.items() if v is not None})


@mcp.tool()
async def parent_frame(
    frame: str | int | list[str | int] | None = None,
    parent: str | int | None = None,
    all: bool = False,
    detach: bool = False,
) -> dict:
    """Parent frames, as a book's parent pages or a deck's master: one frame's layers shown on other frames beneath
    their own, locked, at the same place from each frame's top left, and kept up to date as the parent changes (a
    {page} field in the parent's footer numbers each frame). FRAME is the frame (or a list of frames) to set, by id or
    name; ALL sets every frame on the page but the parent. PARENT is the frame to take the layers from (left out or
    empty: none). DETACH, with FRAME naming copied layers instead, makes them that frame's own. Hide the parent frame
    and the PDF, slides and page numbers skip it."""
    args = {"frame": frame, "parent": parent, "all": all or None, "detach": detach or None}
    return await acall("parent_frame", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def perspective_crop(
    layer: str | int | None = None,
    corners: list[list[float]] | None = None,
    ratio: float | None = None,
    reset: bool = False,
) -> dict:
    """Cut a picture or clip down to a slanted rectangle in it and square it up: a sign, a painting, a screen or a page
    shot from one side comes out flat and straight on. LAYER is the picture or clip (an id or name; the picked one if
    left out). CORNERS are its four corners, top left, top right, bottom right, bottom left, each [x, y] as fractions
    0 to 1 across and down the whole picture (or in its pixels); left out, they are found on the picture's strongest
    four-sided edges (a border's outer edge). The layer becomes that rectangle at the scale it had, in the shape worked
    out from the corners, or RATIO (its width over its height, as 1.5 for 3 by 2). RESET shows the whole picture
    again. Returns the corners used and the new width, height and ratio."""
    args = {"layer": layer, "corners": corners, "ratio": ratio, "reset": reset or None}
    return await acall("perspective_crop", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def style_words(
    layer: str | int | None = None,
    match: str | None = None,
    occurrence: int | Literal["all"] | None = None,
    match_case: bool = False,
    start: int | None = None,
    end: int | None = None,
    bold: bool | None = None,
    weight: int | None = None,
    italic: bool | None = None,
    color: str | None = None,
    font: str | None = None,
    underline: bool | None = None,
    strike: bool | None = None,
    superscript: bool | None = None,
    subscript: bool | None = None,
    highlight: str | None = None,
    size: float | None = None,
    track: float | str | None = None,
    clear: bool = False,
) -> dict:
    """Style some words of one text layer, as in a word processor: a word in bold, a name in colour, a price struck
    through. LAYER is the text layer (an id or name; the picked one if left out). Say which words by MATCH (the words
    themselves; every time they appear, or only the OCCURRENCE-th from 1; case ignored unless MATCH_CASE), or by START
    and END, letters of the Text as typed counted from 0 (END not included). Then any of: BOLD, WEIGHT (1 to 1000),
    ITALIC, COLOR (a colour; "" for the layer's own), FONT ("" for the layer's own), UNDERLINE, STRIKE (through),
    SUPERSCRIPT (raised and smaller, as in x²), SUBSCRIPT (lowered and smaller, as in H₂O), HIGHLIGHT (a colour behind
    the letters, as a marker pen; "" for none), SIZE (px; 0 for the layer's own; the words share the line's baseline
    and their line grows to fit them), TRACK (px between those letters, as kerning a logo's letters closer (-) or
    apart (+); "" for the layer's own Spacing). CLEAR
    takes every style off those letters first. The styled words stay on their letters as the text is edited, and are
    kept in pictures, video, SVG, slide decks and Word documents. They show in the layer's plain and letter-by-letter
    drawing; Word gap and Changing words draw the text in one look. Returns the styled stretches and their words."""
    args = {"layer": layer, "match": match, "occurrence": occurrence, "match_case": match_case or None, "from": start, "to": end,
            "bold": bold, "weight": weight, "italic": italic, "color": color, "font": font, "underline": underline,
            "strike": strike, "superscript": superscript, "subscript": subscript, "highlight": highlight, "size": size, "track": track, "clear": clear or None}
    if match is None and start is None and end is None:
        raise RiptideError("Say which words: match, or start and end")
    return await acall("style_text", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def place_document(path: str) -> dict:
    """Place a Word document (.docx) as pages to lay out: a frame for each of its pages, the page's size, with each
    paragraph a text layer in its style's font, size, weight, slant, colour, alignment and spacing, wrapped to the
    margins; lists with their marks, tables as bordered cells, pictures at their size; page breaks start a new page.
    Words in another weight, slant, colour or font, underlined or struck through, come in as styled words; a
    paragraph keeps the size of most of its words. Returns the pages, how many text layers and pictures came in."""
    p = os.path.abspath(os.path.expanduser(path))
    if not p.lower().endswith(".docx") or not os.path.isfile(p):
        raise RiptideError(f"Not a .docx file here: {p}")
    if os.path.getsize(p) > 60e6:
        raise RiptideError("That document is over 60 MB")
    with open(p, "rb") as f:
        data = base64.b64encode(f.read()).decode()
    return await acall("place_document", {"docx": data, "name": os.path.basename(p)}, timeout=300)


@mcp.tool()
async def make_other_sizes(sizes: list[str], frame: str | int | None = None) -> dict:
    """Make a design (FRAME, a frame's id or name; the picked frame if left out) again at other sizes, each a new frame
    beside the others. SIZES lists them by name (square 1080x1080, portrait 1080x1350, story 1080x1920, landscape
    1920x1080, link 1200x630, header 1500x500, pin 1000x1500, leaderboard 728x90, box 300x250, skyscraper 160x600,
    a4, letter) or as "WIDTHxHEIGHT". What fills the frame (a photo, a colour block) fills each new one, a photo still
    covering it without being squashed; what sits close together (a headline, its line, its button) stays one block,
    kept by the edge or the middle it sat by, sized with the frame's area but never past its edges; moves keep their
    keys. One step of undo. Returns the new frames."""
    return await acall("make_other_sizes", {"sizes": sizes, **({"frame": frame} if frame is not None else {})})


@mcp.tool()
async def tidy_up(layers: list[str], gap: float | None = None) -> dict:
    """Set layers (names or ids, two or more) in an even grid: in rows as they roughly stand now, each in the middle
    of its cell, the gaps the ones they mostly have now (or `gap` px), the whole starting at their top left. One undo
    step."""
    a = {"layers": layers}
    if gap is not None: a["gap"] = gap
    return await acall("tidy_up", a)


@mcp.tool()
async def upright(layer: str, vertical: float | None = None, horizontal: float | None = None, only: str | None = None) -> dict:
    """Put a picture's or clip's perspective straight, as for a building shot from the street whose sides close in
    toward the top, or a sign shot from one side. vertical (-100 to 100) stretches the top (+) or bottom (-) until
    upright lines stand parallel; horizontal (-100 to 100) stretches the left (+) or right (-) side. Give neither to
    let Auto read the picture's own edges and pick both (only: "v" or "h" to pick one). The picture keeps filling its
    box. 0 and 0 turn it off."""
    a = {"layer": layer}
    for k, v in (("vertical", vertical), ("horizontal", horizontal), ("only", only)):
        if v is not None: a[k] = v
    return await acall("upright", a)


@mcp.tool()
async def rolling_shutter(layer: str, read: float | None = None, measure: bool = True) -> dict:
    """Repair a clip's rolling shutter: in a quick pan or tilt, a phone or action camera reads its picture row by row,
    so upright things lean or stretch. This measures how fast the picture moves at each frame (points followed from
    frame to frame), then puts each row back where it was at the middle of the frame. read: how long the camera
    takes to read a frame, as a percent of the time between frames (most phones 50 to 90; 80 if not given; 0 turns
    the repair off). measure: false only changes the read time of a clip already measured."""
    a = {"layer": layer, "measure": measure}
    if read is not None: a["read"] = read
    return await acall("rolling_shutter", a)


@mcp.tool()
async def view_360(id: str, on: bool = True, view: str | None = None, look_across: float | None = None,
                   look_up: float | None = None, tilt: float | None = None, fov: float | None = None,
                   at: float | None = None) -> dict:
    """Show a picture or clip shot all round (360 footage, an equirectangular frame twice as wide as tall) as a view
    into it. view: "flat" (a normal camera view), "planet" (a little planet: looks straight down at 250 degrees unless
    told) or "fisheye" (180 degrees unless told). look_across turns left and right (-360 to 360 degrees), look_up
    tilts the view up (+) or down (-90 to 90), tilt rolls it, fov is the field of view in degrees. With `at`
    (seconds) the values are keyed there, so two calls make a move through the scene. on: false shows the whole frame
    again."""
    a = {"id": id, "on": on}
    for k, v in (("view", view), ("look_across", look_across), ("look_up", look_up), ("tilt", tilt), ("fov", fov), ("at", at)):
        if v is not None: a[k] = v
    return await acall("view_360", a)


@mcp.tool()
async def layer_comps(action: str = "list", name: str | list[str] | None = None, to: str | None = None,
                      shown: bool = True, place: bool = True, look: bool = True) -> dict:
    """Layer comps: saved looks of the design to switch between in one step (a hero with and without its badge, a
    layout in two arrangements). action "save" keeps the design as it is now under `name`: which layers show (`shown`),
    where they sit with their moves (`place`), and their opacity, blend and layer styles (`look`); "apply" puts a comp
    back (one undo step); "update" keeps the design as it is now in that comp; "rename" (`to`); "delete"; "list"
    (with the comp the design matches now); "pictures" draws each comp (or the named ones) at the playhead as PNG
    (base64), leaving the design as it was. Layers added after a comp keep their own look; deleted ones are passed over."""
    a = {"action": action, "shown": shown, "place": place, "look": look}
    if name is not None: a["name"] = name
    if to is not None: a["to"] = to
    return await acall("layer_comps", a)


@mcp.tool()
async def text_flow(layers: list[str], height: float | None = None, stop: bool = False, keep: bool | None = None) -> dict:
    """Let a text's words flow on from box to box, as a magazine carries an article across columns and pages.
    `layers` are text layers in order (names or ids): the first holds the words; what does not fit its box (its wrap
    width "wrapW" and box height "flowH") goes on into the next, in that box's own font, size and width, and so on.
    `height` sets every listed box's height in px. A box without a width or height gets its present size. stop: true
    takes the listed boxes out of their run (each then shows its own words). Returns what each box shows and how many
    letters still do not fit after the last. keep: true keeps lines together (no paragraph's first line alone at a
    box's foot, no last line alone at the next box's top, no heading ending a box); false turns that off."""
    a = {"layers": layers, "stop": stop}
    if height is not None: a["height"] = height
    if keep is not None: a["keep"] = keep
    return await acall("text_flow", a)


@mcp.tool()
async def text_field(layer: str | int | None = None, field: str | None = None, at: int | None = None) -> dict:
    """Fields: words in a text layer that fill themselves in. {page} shows the number of the page (frame) the layer is
    on, counted in reading order as the PDF and slide exports count them; {pages} how many pages there are; {page name}
    its page's name; {timecode} the playhead's time as HH:MM:SS:FF (a burnt-in timecode); {frame} the frame number;
    {date} today's date; {project} the project's name. Any text can hold them (write them with update_layer too); styled
    words keep their looks around them, and slide decks and Word documents get their own live page numbers and dates.
    With no LAYER: the list of fields. With a LAYER: what its text holds and shows. With LAYER and FIELD (page, pages,
    page name, timecode, frame, date, project): put that field in its text at AT (a letter position; the end if left
    out)."""
    a = {}
    if layer is not None:
        a["layer"] = layer
    if field is not None:
        a["field"] = field
    if at is not None:
        a["at"] = at
    return await acall("text_field", a)


@mcp.tool()
async def place_pdf(path: str) -> dict:
    """Place a PDF as pages to edit: a frame for each page at its size (turned pages turned), side by side to the right
    of what is there. Text comes in as text layers, a layer for each line or for lines that run on as a paragraph, in
    the PDF's font, size, weight, slant and colour, with words in another look as styled words; shapes and lines as
    rectangles and drawn lines with their fills, gradient fills, strokes, dashes, caps, corners and see-through;
    pictures at their size, with their see-through masks. Fonts the PDF carries inside are matched to the closest
    font Riptide has. Locked (encrypted) PDFs are refused. Returns the pages, how many text layers, shapes and pictures
    came in, and what the file had that could not be kept (clipping, patterns, inline pictures). One step of undo."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if os.path.getsize(p) > 80e6:
        raise RiptideError("That PDF is over 80 MB")
    with open(p, "rb") as f:
        data = f.read()
    if not data[:1024].lstrip().startswith(b"%PDF") and b"%PDF" not in data[:1024]:
        raise RiptideError(f"Not a PDF file: {p}")
    return await acall("place_pdf", {"pdf": base64.b64encode(data).decode(), "name": os.path.basename(p)}, timeout=300)


@mcp.tool()
async def export_document(path: str, at_time: float | str | None = None) -> dict:
    """Write the project's text as a Word document (.docx) for a writer to edit: every text layer, page by page (a
    frame is a page) in reading order, as a paragraph with its font, size, bold, italic, colour and alignment; what
    sits on one line together (a list mark and its words, a table row) is one paragraph, cells split by tabs. PATH is
    the file (.docx), or a folder to write text.docx into. AT_TIME is the moment taken (the playhead if left out)."""
    args = {} if at_time is None else {"time": at_time}
    out = await acall("export_document", args, timeout=120)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".docx"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "text.docx")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out.pop("docx")))
    return {**out, "path": target}


@mcp.tool()
async def notes_from_audio(clip: str, instrument: str | None = None) -> dict:
    """Turn a sound clip of one voice or instrument playing a tune (CLIP by id) into notes: a piano roll clip on a new
    track under it, each held pitch a note on the song's sixteenths at its tempo, in the key worked out from them.
    INSTRUMENT is one write_notes takes (keys if not given). Returns the notes found, the key and the new clips."""
    a: dict = {"clip": clip}
    if instrument is not None:
        a["instrument"] = instrument
    return await acall("notes_from_audio", a)


@mcp.tool()
async def drums_from_audio(clip: str, bpm: float | None = None) -> dict:
    """Turn a sound clip of drums (CLIP by id) into a beat maker pattern: kicks, snares, closed and open hats found by
    where each hit's weight lies, on sixteenths at the clip's own tempo (found from its kicks, or BPM 40 to 300 when
    known), folded into the shortest loop of one, two or four bars that fits. Makes a Beat clip under the original.
    Returns the pattern, the tempo, the bars and how many of each drum were heard."""
    a: dict = {"clip": clip}
    if bpm is not None:
        a["bpm"] = bpm
    return await acall("drums_from_audio", a)


@mcp.tool()
async def world_weather(world: str | int | None = None, snowfall: float | None = None, flake_size: float | None = None,
                        northern_lights: float | None = None, lights_hue: float | None = None, rain: float | None = None,
                        wet: float | None = None, wind: float | None = None) -> dict:
    """Weather in a 3D world (WORLD by id or name; the first if not given): SNOWFALL 0 to 100 flakes drifting down
    round the camera (FLAKE_SIZE 10 to 500 percent), NORTHERN_LIGHTS 0 to 300 curtains of light in a night sky (they
    show once the sun is down or under a night sky; LIGHTS_HUE turns their colours), RAIN 0 to 100, WET ground 0 to
    100, WIND -100 to 100 m/s, which snow and rain go with."""
    a: dict = {}
    for k, v in (("world", world), ("snowfall", snowfall), ("flake_size", flake_size), ("northern_lights", northern_lights),
                 ("lights_hue", lights_hue), ("rain", rain), ("wet", wet), ("wind", wind)):
        if v is not None:
            a[k] = v
    return await acall("world_weather", a)


@mcp.tool()
async def world_stereo(mode: Literal["anaglyph", "sbs", "tb", "none"] = "anaglyph", world: str | int | None = None,
                       eyes: float | None = None, screen: float | None = None) -> dict:
    """Film a 3D world (WORLD by id or name; the first if not given) in 3D through its lens, from two eyes EYES cm
    apart (6.4): anaglyph for red and cyan glasses (red on the left eye), sbs side by side (each eye squeezed into half
    the frame, the left on the left, for 3D TVs and headsets), tb top and bottom (the left eye on top); none is flat
    again. SCREEN is the distance in metres that sits on the screen (0 is where the camera looks): nearer comes out of
    it, farther goes into it. For a world filmed all round, use world_projection vr180 instead."""
    a: dict = {"mode": mode}
    for k, v in (("world", world), ("eyes", eyes), ("screen", screen)):
        if v is not None:
            a[k] = v
    return await acall("world_stereo", a)


@mcp.tool()
async def world_projection(projection: Literal["sphere", "vr180", "dome", "planet", "flat"] = "sphere", world: str | int | None = None,
                           size: int | None = None) -> dict:
    """Film a 3D world (WORLD by id or name; the first if not given) all round instead of through its lens: sphere is
    360 video (an equirectangular frame twice as wide as tall; an MP4 export of it is marked as 360 video for players,
    headsets and video sites), vr180 the half in front in 3D for a headset (an eye each side, eyes apart by the world's
    eyes, 6.4 cm; an MP4 export is marked as VR180), dome a 180 degree fisheye looking up for a planetarium dome (front
    at the bottom), planet a little planet (the world as a small globe; a longer lens makes it bigger); flat goes back
    to the lens. The world is made to fill the frame. SIZE (256 to 8192) also sets the frame: SIZE wide and half as tall
    for sphere and vr180, SIZE square for dome and planet. The camera stays level; Look around (heading) turns the view."""
    a: dict = {"projection": projection}
    if world is not None:
        a["world"] = world
    if size is not None:
        a["size"] = size
    return await acall("world_projection", a)


@mcp.tool()
async def add_world(scene: Literal["wave", "bigsun", "afterglow", "goldfield", "alpine", "rig", "studio", "desert", "night", "mountain", "glacier", "neon", "golden", "oculus", "blocks", "blockisle", "blockgrave", "blocklava", "blockdungeon", "orbits", "livingroom", "presenter", "cinema", "mist", "cavern", "wintersun", "firesky", "drowned", "aboveclouds", "cartoon", "sketch", "packshot", "luxury", "colorpop", "skincare", "hero_float", ""] = "", name: str | None = None,
                    props: dict | None = None) -> dict:
    """Add a 3D world at the bottom of the layers: a whole place to film, with a sky, a sun that casts shadows,
    the ground, the air, props, and a lens. 3D shapes and models above it stand inside it, lit and shadowed by
    it. `scene` starts from a ready-made one, keyed with a slow camera move: "wave" (a breaking wave at golden
    hour), "bigsun" (a long lens on the sun setting into the sea, its road of light on the water), "afterglow" (the sea
    just after sunset: a red band on the horizon, high clouds lit pink from below), "goldfield" (wheat against a low
    sun, dust in the light, light shafts), "alpine" (snowy peaks catching the first sun over a valley of mist, from
    high up), "rig" (a worn film camera on a jib in a hazy wheat field, shallow focus), "studio" (a soft-lit floor
    for your shapes and models), "desert" (dunes and a monolith at dusk), "night" (moonlit sea), "mountain" (a red car up a winding
    road through pine forest under snowy peaks, filmed by a chase camera), "glacier" (editable fractured ice, snow, rock and an animated climb camera), "neon" (a wet city street at night in the rain:
    shopfronts, hanging neon signs, lamp posts, parked cars, traffic and people), "oculus" (looking up into a coffered
    dome, a disc of sun on it from the opening at the top), "blocks" (a block cottage on a floating island under square
    clouds, a square sun and a moon by day, a block figure waving; add_structure builds your own .nbt there), "blockisle" (a
    jungle island with a beach and a wooden dock with a rail track in a calm sea, two block figures in uniform and caps on
    the dock, one talking, one holding a sword), "blockgrave" (a block graveyard at night in a pink haze: headstones, dead
    trees, candles and lanterns, a tomb at the end of the path), "blocklava" (a sea of lava under a red sky, black rock,
    basalt columns, a dark bridge with lanterns, embers), "blockdungeon" (a long torchlit stone hall, barred cells, a fire
    at the far end, a block figure), "orbits" (the Earth at night in space, satellites with tags on their orbits,
    the whole system turning slowly: for explainers), "livingroom" (a bright, lived-in living room from the doorway:
    sofas, an oak and steel coffee table, TV unit, bookcase, framed prints, a rug, the sun through a sheer curtain;
    build your own rooms from the parts room, sofa, table, tvunit, tv, lamp, bookcase, print, rug, pillow, plant and book),
    "presenter" (a talking-head video for a tall 9:16 frame: a real-looking woman telling a story to a hand-held camera
    in that living room, head and chest, the room soft behind her, a soft key and a rim light; she talks with her hands
    and shrugs on a plan of beats; change her "say" and "plan" (see direct_person), or give "voice" for a recording; set
    the project to 9 s and 1080 x 1920),
    "cartoon" (a ten second cartoon in a park: a family, a big jump, six shots cut together, in the animated feature
    look; set the project to 10 s; see "Animated films" below), "sketch" (an eleven second deadpan comedy sketch for a
    tall 9:16 frame: two low-poly characters in a concrete room with pipes and a fan in the wall, a boss in a suit and
    red tie and a worker in a tee, cut between a two shot and close-ups, outlined, grainy, everything grey but the tie;
    set the project to 11 s and 1080 x 1920, then make_captions from "world"), and four product shots (see
    "Product shots" below): "packshot" (a perfume bottle turning on a turntable on a white backdrop, soft key, fill and
    rim light, the camera easing in), "luxury" (a gold-capped bottle on black steps against near-black, strip lights
    drawing long lines down the glass, a slow orbit), "colorpop" (a drinks can turning on a disc in front of an arch,
    on coral) and "skincare" (a pump bottle, a dropper, a jar and a tube on plinths in window light, sliding past);
    "" is an empty
    world. `props` then changes any of its settings (all the numbers and colours animate, with update_layer or
    set_keyframes like any layer's):

    sky "sunset" | "day" | "dusk" | "haze" | "overcast" | "night" | "city" (a city at night: no stars, cloud lit orange by the streets) | "studio"
    | "violet" | "ember" | "torch" | "sulfur" (dark overhead, one strong colour low down that the haze takes on: pink, red, warm, yellow-green) | "space" (black, stars all
    round, no horizon: use ground "none"). sunset, day, dusk and haze are real air, worked out from where the sun
    is: the sun's height makes the colours (blue by day; gold, then orange and red as it sinks; after it has set,
    down to about -6, a red band on the horizon, violet above, high clouds lit pink from below and the Earth's blue
    shadow opposite), and the four differ only in how hazy the air is (dusk clearest, haze thickest). So for a
    sunset set sunEl, not a colour: 8 to 4 golden, 3 to 0.5 orange with the sun on the horizon, -0.5 to -3 the
    afterglow, -3 to -6 blue hour. sunEl (degrees up, -10 to 90), sunAz (degrees
    round: 0 is straight ahead of the camera, behind what it looks at), sunPower (%), clouds (%), wind (m/s:
    clouds, plants, dust and the sea move with it). ground "ocean" | "field" | "desert" | "mountains" | "floor" |
    "none", groundColor. Mountains: peaks (m), snow (snow line, % of the peaks), trees (pines, %), road (its width,
    m; 0 for none). A prop on the road: road (metres along it; key it to drive, about 22 m/s), lane (m right of the
    middle, 1.8 is the right-hand lane), lift (m above it, for a camera), and face "travel". The ocean: water (colour), waves (metres), chop (%), and a breaking wave: swell (its height, m;
    0 for none), curl (0 standing up to 1 thrown over and landing; key it to make the wave break), waveDist (m
    ahead) and waveAngle (degrees turned). A field: plants (colour), grass (%), grassH (m), sway (how hard
    the wheat sways, as wind m/s; 3 in the rig scene) and swayLoop (true fits the sway to the duration so it loops
    seamlessly). fog and dust (0 to
    100). haze is height fog, thick low down and thinning upwards, lit by the sun (0 to 100; about 6 for a
    clear mountain day), with hazeFall (metres over which it thins) and hazeGlow (how much the sun lights it, %).
    volume (0 off, 0–100 participating mist density) adds scene-space single scattering with geometric shadowing
    from the sun and strongest shadow-casting spot in Preview; in Photoreal native mode, Cycles traces the actual
    scattering medium and all lights. volumeReach (2–60 metres, default 20) is its finite range about the camera,
    volumeAnisotropy (0–80, default 40) controls forward scattering. Start at volume 25–60 indoors, use an
    actual opening/mullions and a light outside the window. Legacy screen shafts and cone effects are disabled
    when volume is active. Browser Path traced mode does not support this medium; use Preview or Photoreal.

    render: preview, path (path traced in the browser) or native (photoreal: path traced by Riptide's server with
    Cycles, natively, no browser 3D; samples sets the light samples of an exported frame). The camera: eye (its height above the ground, m), heading (degrees looked round), pitch (degrees up),
    travel (m moved forwards), lens (mm). A camera layer also moves it: orbit, tilt, dolly (pixels) and zoom.
    First person: pov true films through someone's own eyes: their arms and hands at the bottom of the picture
    (hands "reach" | "relaxed" | "spread" | "palms" | "none"), their sleeves (sleeve colour), and bob (0 to 100) the sway
    of a walk. eye then goes from the street to space: key it (1.7 m standing, a few hundred metres over the
    rooftops, 2000 over the town, 25000 with the land and clouds far below, 90000 at the edge of space, the
    planet's curve and a black sky) and the ground below becomes the Earth seen from that height, a town round the
    world's place, fields, forest, lakes and cloud. Look down with pitch (about -30) to see the ground go.
    The lens: aperture (physical f-number, .7 through 64, 0 uses legacy dof), dof (legacy depth of field, 0 off), focus (m from the camera; 0 is the point it looks at), exposure
    (stops), filmResponse 'legacy' (original look) or 'agx' (neutral HDR highlight tone mapping in Preview, Path traced and Photoreal native), bloom, grain, fringe (colour fringing at the edges) and ao (contact shadows), 0 to 100. The layer's
    own grade, vignette and LUT then finish it.

    A breathtaking view is made, not found: (1) The light: a low sun (sunEl 6 to -2), never noon, and key sunEl
    down a degree or two over the shot, so the light changes as it plays. Into the sun (sunAz within 20 of 0) for
    silhouettes, glare and a road of light on water; with the sun behind (sunAz 140 to 180) for peaks and clouds lit
    gold or pink against a deep sky. (2) Depth in layers: something near (eye low, 0.5 to 1.5 m, plants, rocks or a
    prop at the bottom of the frame), the subject, and far off made paler by the air (fog 2 to 10, haze 20 to 50
    with hazeFall 100 to 200 for mist in valleys). (3) The horizon on a third, not the middle: pitch it down to a
    low third for a sky to look at, up for land. (4) The lens tells the scale: 18 to 28 mm for a vast sky and a near
    foreground; 135 to 300 mm with the camera low to make the sun huge on the horizon and stack ridges into
    layers. (5) Clouds 15 to 50 at sunset, so there is something for the light to catch. (6) Slow, steady moves only
    (travel a few metres, heading a few degrees over the whole shot), bloom 30 to 50, godrays 30 to 60 when the
    sun is in shot behind something, grain 10 to 18, and a 2.39 letterbox for a film look.

    objects is a list of props, in metres, built from parts: {"type": "box" | "cylinder" | "sphere" | "cone" |
    "torus" | "capsule" | "truss" | "label" | "sketch" | "group", "at": [x, y, z] (y up, z towards the camera, from the spot
    on the ground the camera looks at), "turn": [x, y, z] degrees, "size": [w, h, d], "finish": "worn-metal" |
    "leatherette" | "aluminium" | "chrome" | "steel" | "rubber" | "plastic" | "paint" | "glass" | "lens" | "wood" |
    "concrete" | "rust" | "gold" | "glow" | "holo" (rainbow foil shards, faceted: a glitch skin) | "paper" | "plaster" |
    "frosted" (frosted glass) | "ceramic" | "soft-touch" (matte rubbery plastic) | "satin" (brushed metal) | "copper" |
    "rose-gold" | "pearl" | "velvet" | "marble" | "carbon" (carbon fibre) | "liquid", "color", "glow" (brightness), "spin": [x, y, z] degrees a second,
    "bob" (m), "children": [...] placed from it}. A cylinder or cone's size is [diameter, height]; a box takes
    "round" (corner radius, m); a truss (a lattice tower or beam) takes "bays", "rod" (m) and "taper" (0 to 1);
    a label is a flat screen with "text" (lines split by \n), "color" and "background". Space, for explainers set in orbit
    (the "orbits" scene is one): a "globe" is the Earth at night (city lights, a faint grid, a thin blue atmosphere;
    "size" [diameter], "atmosphere" colour, "pin": {"lat", "lon", "label", "color"} marks a place with a point and a
    tag; give it "spin" [0, 2, 0] to turn it). An "orbit" is a fine glowing line round its middle: "radius" (m),
    "ecc" (0 round to 0.9 long), "tilt" (degrees; "turn" [0, y, 0] turns its plane round), "color", "opacity",
    "draw" (0 to 1, how much is drawn; key it to draw the orbit on), and satellites moving along it: "count",
    "period" (seconds a lap), "phase" (degrees), "satellite" (colour), "dot" (size, m), "labels" (one tag each,
    e.g. ["PRN 9"], joined by a dashed line, always facing the camera) and "tagSize" (m). A "reach" is how far a
    signal goes: a see-through sphere, bright at its edge ("size" [diameter], "color", "strength"); put several
    so they cross where the answer is, and key their "scale" to grow them out. "stars" adds stars all round
    ("amount") to a world whose sky is not "space". A "sketch" is a flat
    outline made solid: "shape" "rect" (with "w", "d"), "circle" ("r") or "poly" ("loop": [[x, z], ...] round its
    middle), "depth" (m: extruded up its Y, negative down) or "revolve" (degrees round its left edge, for turned
    parts like a vase or a wheel). A "person" is a real-looking person: any face, hair and clothes with make_person (body "human"), or a built-in one (photographed skin, clothes and hair):
    "move" "walk" | "run" | "idle" | "wave" | "dance" | "sit" | "skate" | "ollie" | "kickflip" (the last three on a
    skateboard), "height", and "outfit" (any finish, e.g. "holo", over the whole body), "body" "man" | "woman" (each
    dressed as they come), twelve more photographed people "rb-male-01" | "rb-male-03" | "rb-male-05" | "rb-male-06" |
    "rb-male-08" | "rb-male-10" | "rb-male-12" | "rb-female-01" | "rb-female-04" | "rb-female-05" | "rb-female-08" |
    "rb-female-10" (Man 2 to 8 and Woman 2 to 6 in the editor; they blink and talk like the man and the woman) | "classicMan" | "classicWoman" (the earlier, simpler people) | "mannequin" (a plain figure);
    the classic people and the mannequin are coloured with "skin", "shirt", "pants", "hairColor", "shoes",
    and "pose": {bone name: [x, y, z] degrees} to turn any joint (bones are named like
    "mixamorigRightArm"); "pose": {"@look": [up, across, 0]} aims the eyes (degrees up, and across to the viewer's
    right), "pose": {"@blink": [0 to 100, 0, 0]} shuts the eyes (100 shut; key it to close them slowly), and the
    man and the woman blink on their own now and then unless "blink" is false. They talk with lip sync: "say" is what
    they say, as text ("say": "Hello there", from "sayAt" seconds, or "say": [{"t": seconds, "text": ..., "rate":
    letters a second, 14 by default}, ...]), their mouths shaped from the letters, and "voice" ("mix" for the
    soundtrack, or an audio track's id) opens their mouths as that voice is loud: give both for the best of each. "speaker" (one of list_voices) has them say their
    lines out loud in that voice, on a track of their own, their mouths following it (a line's own "voice" picks another,
    "none" keeps it silent): call speak_lines after setting it. "poseKeys": [{"t": seconds, "pose": {...}}] eases from pose to pose, eyes included. "holds" puts a part of
    the scene's own in the hand in place of the phone, at its real size (a part's props, e.g. {"type": "product",
    "kind": "device"} or "can"), gripped as the phone is: fingers and thumb close on its surface. For any other person use a rigged model (add_model with a Mixamo .fbx or a
    .glb), placed as {"type": "model", "asset": its asset id, "clip": an animation it has, "outfit": a finish}.
    A "car" is a real-looking car: "model" "sedan" | "hatch" | "suv" | "taxi" | "classic" (the old block car), "color",
    "lights" false to switch its lights off (parked), "beams" true to light the road ahead; key its "at" and it drives,
    wheels turning and steering, with "face": "travel" so it points the way it goes. A "crowd" ("count", "move",
    "size" [w, 1, d], "seed") fills an area with real-looking men and women coming and going ("asset": "everyone" casts all fourteen
    photographed people instead of the two). City parts: a "street"
    ("roadWidth" m, "pavement" m, "size" [1, 1, length]: tarmac with markings, kerbs, paving slabs with grime), a
    "building" ("size" [w, h, d], "seed", "lit" %, "wall" "brick" | "darkbrick" | "concrete" | "tile" | "panel":
    storeys of lit rooms over shopfronts), a "sign" (a sign hanging out over a pavement: "text", "color", "kind" "neon"
    | "box", "glow", "flicker"), a "lamppost" ("reach", "power", "color") and "wires" ("count", "sag", "size" [length, 1, 1]).
    A "blocky" is a block figure (six boxes on a skeleton, posed with "pose" like a person: bones "Hips", "Spine",
    "Head", "RightArm", "LeftArm", "RightUpLeg", "LeftUpLeg"): "move" "idle" | "walk" | "wave", "height" m, "skin" an image
    asset id of a 64 x 64 skin in the usual block-figure layout (else painted from "skinTone", "hair", "eyes", "shirt",
    "pants", "shoes", "belt"), "outer" false to hide the skin's outer layer. Its "move" is also "run" | "talk" (hands
    going with the words, the head nodding) | "salute" | "attack" (swinging what it holds). "hold" (right hand) and
    "holdLeft": "sword" | "pickaxe" | "axe" | "shovel" | "torch", made of "holdMat"/"holdLeftMat" "wood" | "stone" | "iron" |
    "gold" | "diamond" | "netherite". "hat" "cap" | "beanie" | "helmet" | "tophat" with "hatColor". "glowEyes" true lights
    its eyes ("glowColor", "glowPower").
    A "structure" (a block build) takes "build" "demo:cottage" | "demo:jungle" or an imported build's asset id, and
    "actions": [{"t": seconds, "at": [x, y, z] (the block in the build), "do": "open" | "close" (doors, trapdoors, fence
    gates, chests) | "on" | "off" (levers, redstone lamps) | "press" (buttons, pressure plates: they spring back after a
    second or so) | "extend" | "retract" (pistons) | "toggle"}]. Redstone works: a lever that is on, a pressed button or
    plate, a redstone torch or block powers what touches it and the block it is fixed to, redstone dust carries power
    along itself (lit while it does), and doors, gates and trapdoors with power open, pistons push (the line ahead, up to
    12; sticky ones pull one back), and lamps light. Power has a strength (0 to 15; dust loses one a block). Repeaters pass
    full power on after their delay (1 to 4 tenths of a second), comparators pass the back input on if no side input is
    stronger (or, in subtract mode, the back less the strongest side), and observers give a one-tenth-second pulse out of
    their back when the block their face looks at changes. In the scene editor the build's panel lists everything that
    moves with buttons to do it at the playhead.
    A "coffers" is a coffered dome you stand in the middle of ("radius", "rows", "cols", "span" degrees round, "from"/"to"
    degrees up, "steps", "depth", "rib" m, "color", "ambient" % light in the shade, "ambientColor"); a "sunbeam" is the
    sun through one opening, shining along its own +z ("size" [disc width m, 1, 1], "reach", "soft", "power", "color").
    An "fx" is particles: "kind" "smoke" | "fire" | "explosion" | "sparks" | "dust" | "steam" | "tendril" (a tall
    twisting column of sparkles) | "lightning" (a jagged bolt with forks from "reach" m up, flickering for "length"
    seconds) | "blast" (blocks of "debris" colour thrown out tumbling, and a scorched crater of "color"), "amount",
    "scale". Explosion, lightning and blast go off at "start" seconds; explosion, fire, sparks and lightning take a
    "color" of their own (e.g. "#b45cff" for a purple blast). A block named "purple_tnt" (or blue_tnt, green_tnt) is
    TNT in that colour. For a block short of this kind: a blocky with glowing eyes, a lightning strike, an explosion and
    a blast at the same spot and start, and word-by-word captions with a text layer's "words".
    An advanced editable "fx" uses "kind":"emitter". Fields: "emitter" "point" | "box" | "sphere" (ellipsoid);
    "emitWidth", "emitHeight", "emitDepth" in m; "emitRate" births/s (0–2000), "emitBurst" (0–2048),
    "emitStart" and "emitStop" (duration of emission after start, 0 means continuous), "emitLife" seconds,
    "emitSeed" integer, "emitSpeed" m/s along local +Y, "emitSpread" half-angle degrees (0–180),
    "emitGravity" m/s² (negative falls), "emitDrag" reciprocal seconds, "emitWind" local +X m/s,
    "emitSize" and "emitEndSize" m, "emitAlpha" 0–1, "emitFadeIn" and "emitFadeOut" % lifetime,
    "emitColor" and "emitEndColor" hex, "emitBlend" "add" | "normal", "emitLimit" (1–2048).
    For example props={"objects":[{"id":"embers","type":"fx","kind":"emitter","at":[0,0,0],"emitRate":80,
    "emitLife":4,"emitColor":"#ffecb2","emitEndColor":"#c74a1b","emitBlend":"add"}]}.
    Ordinary transforms and numeric visual keys "emitSize", "emitEndSize", "emitAlpha" use objects' keys:
    {"emitAlpha":[{"t":0,"v":0},{"t":1,"v":0.8}]}. A moving emitter carries its particles in local space.
    Update the world layer's objects with update_layer while retaining the other props.
    This deterministic WebGL sprite emitter is not a fluid/mesh collision simulation.
    A "liquid" is water, mud or lava, simulated over the 50 m of ground round it (any ground but the ocean): it runs
    downhill, pools, goes round props, soaks in leaving the ground dark and wet, and on sand and soil carves channels
    and leaves ripple marks. "kind" "water" | "mud" | "lava" (glows, crusts, sets to rock), "from" "pour" (a stream
    from a spout "height" m up, out the way the part faces: aim it with "turn") | "spring" | "flood" (in from the far
    side) | "rain" (over the patch; turn the world's rain up to see it fall), "flow" (%, keyable to start and stop it),
    "carve" (%). Delete the part to take it away. The "desert" scene has one pouring from its monolith.
    Animated films: a "toon" is a stylized cartoon character: "build" "kid" | "tiny" | "adult" | "strong" | "round" |
    "tall", "height" (m), "style" "round" (smooth, big eyes, the default) | "anime" (sculpted jaw/nose, almond eye
    geometry, tapered hair locks, expressions and gaze) | "mannequin" (low poly: flat facets, a tall
    pill head, big white eyes, pupils and brows drawn on its face, no mouth unless "mouth" says so, bald unless given a
    hairStyle), "mouth" "full" | "line" | "none", "hairStyle" "short" | "spiky" | "swoop" | "bob" | "bun" | "ponytail" |
    "curly" | "bald", colours "skin", "hair", "eyes", "top", "bottom", "shoes", "outfit" "casual" | "tee" (T-shirt and
    trousers) | "office" (a suit with a "shirt" collar and cuffs and a striped tie, "tie" and "tie2" its two colours) |
    "suit" (a hero suit; "accent" colours its gloves and boots), "sleeves" "long" | "short" | "none", "legs" "trousers" |
    "shorts" | "skirt", and "squash" (% of squash and stretch, 100 by default). "acts": [{"t": seconds, "do": "idle" | "walk" | "run" | "sneak" | "jump" | "wave" | "talk" |
    "cheer" | "think" | "shrug" | "point" | "take" (a surprised take) | "dance" | "proud" | "look", "mood": its face while
    it does it, "height": m, for a jump}] is what it does and when: each eases into the next, and a jump, shrug or take
    goes back to standing when it is done. "mood" (or "moods": [{"t", "mood"}] to change it) is its face: "neutral" |
    "happy" | "joy" | "laugh" | "sad" | "angry" | "surprised" | "scared" | "smug" | "determined" | "worried" | "think" |
    "unsure" | "sleepy" | "shout". It talks with "say" and "sayAt" as a person does. "look" (a prop's id, or "camera")
    turns its head and then its eyes there; "looks": [{"t", "at"}] changes that over time ("at": null looks ahead again).
    Key its "at" and, with no acts, it walks there ("move": "run" to run), its steps matching the ground it covers;
    "face": "travel" turns it the way it goes. "pose" turns any joint on top of the acting ("Hips", "Spine", "Spine1",
    "Neck", "Head", "LeftArm", "LeftForeArm", "LeftHand", "LeftUpLeg", "LeftLeg", "LeftFoot" and the Right ones).
    Stage people so the camera sees their faces when they look at each other: the one looked at nearer the camera.
    A "scenery" is cartoon scenery to go with them: "kind" "lawn" (a lawn "size" [across] wide rolling into hills at its
    edge; use ground "none") | "tree" | "bush" | "rock" | "bench" | "fence" ("size" [length]) | "lamp" | "flowers" |
    "concrete" (a bare cast-concrete room open to the camera, "size" [width, wall height, depth], seams and tie holes) |
    "pipes" (three pipes along a wall, "size" [length], color2 the odd one) | "fan" (a big fan set in a wall, "speed" in
    turns a minute) | "bulb" (a bare bulb on a cord, placed at the ceiling, "size" [1, cord length]; add a light under
    it), "color", "color2" (the trunk, the iron, the stalks) and "seed" (another shape).
    The world's "style" draws it as an animated film is drawn: "natural" (as it is) | "feature" (soft light that never
    leaves the shade black, a rim of light round the characters from behind, "rim" % for its strength, richer colour,
    warm in the light and cool in the shade) | "toon" (cel shaded: a few flat bands of light, ink lines round every
    shape and along its creases, "ink" % for their weight) | "painted" (flat brush strokes on paper, a faint line) |
    "outline" (lit as it is, low-poly facets kept, with ink lines round every shape: the low-poly sketch look).
    Product shots: a "cyc" is a seamless studio backdrop, floor curving up into a wall ("size" [w, h, d], "curve" m,
    "color"); with one in the world, glossy things reflect it and the soft lights. A "softbox" is a soft studio light
    you see in reflections: "shape" "rect" | "strip" | "octa" | "round", "size" [w, h] m, "aim" [x, y, z] (the point it
    points at), "power" %, "color", "spread" (degrees) and "body" false to hide its black housing. A "podium" is a plinth:
    "kind" "disc" | "pillar" | "cube" | "steps" | "arch" (a flat arch to stand behind) | "turntable", "size" [w, h, d],
    "finish", "color"; give it "spin" [0, 40, 0] and what stands on it turns with it. A "product" is a packaged product
    to shoot, its label printed on it: "kind" "perfume" | "wine" | "dropper" | "jar" | "can" | "tube" | "pump" | "box",
    "size" (m: [w, h, d] for perfume and box, [diameter, height] for the rest), "finish" and "color" of the body,
    "liquid" (colour, inside glass) and "fill" (%), "cap" and "capFinish", "text" (the label: the first line big, the
    rest small, split by \n), "ink", "paper" (the label's colour; "" for none) and "font". product_studio builds a
    whole lit set round one, and studio_lights puts the lights for a look in a world.
    Cameras and cuts: a "camera" prop films the world when it is cut to: "lens" (mm), "lookAt" (a prop's id: it stays
    turned to it), "aim" ("face" | "body" | "feet" on a character, or metres up; a character's face by default),
    "focusOn" (a prop's id), "aperture" (physical f-number; 0 inherits world), "dof" (legacy depth of field), "shake" (hand-held, 0 to 100), and "follow" (a prop's id: it rides along "offset"
    [x, y, z] m from it, "lag" seconds behind it, looking at it unless lookAt says otherwise); key its "at" to fly it.
    The world's "shots": [{"t": seconds, "cam": a camera's id}] is the edit: from each t on, that camera films.
    Physics: a world simulates (rigid bodies, joints, cloth, buoyancy, a robot arm) once anything in it falls or it
    has a cloth, joint or robot. Each top-level prop takes "phys": "falls" (gravity, collisions, friction, bounce) |
    "fixed" (others hit it; the default for boxes, spheres and the other basic shapes) | "driven" (moves only as keyed,
    and pushes what it meets) | "breaks" (stands as it is, then breaks into "breakPieces" pieces, 12 if left out, that
    fly apart at "breakForce" m/s and fall: at "breakAt" seconds, or, with breakAt "", when something moving at least
    "breakHit" m/s reaches it; break_prop sets these) | "none" (passed through). With it: "mass" (kg; else from its finish and size: wood is
    light, steel heavy), "bounce" and "friction" (%), "vel" [x, y, z] m/s and "spinVel" [x, y, z] degrees a second it
    starts with, "physAt" (seconds: until then it follows its keys, then it is let go with the speed it had), and
    "shape" "auto" (its mesh) | "parts" | "box" | "sphere" for a model or other built prop (how it collides). Props placed inside
    each other ease apart rather than fly apart. A "group" falls as one body. The world's "gravity" (m/s², 9.81) and
    "wind" (m/s; none blows under a studio sky) act on everything; on the "ocean" ground things float by their weight.
    A "cloth" is a hanging or draped sheet: "size" [w, h] m, "hang" "top" (a curtain) | "top-corners" | "corners" |
    "left" (a flag) | "none" (dropped to drape), "weight" (g/m², 250), "stiff" (%), "detail" (points a metre, 24),
    "finish" and "color"; the wind blows it, and keying its "at" carries it.
    A "joint" holds props together: "kind" "hinge" | "ball" | "slider" | "fixed" | "spring" | "rope", "a" and "b" (the
    props' names or ids; leave out "b" to fix "a" to the world), "at" (where, m), "turn" (its axis is its own x),
    "limit" "on" with "min"/"max" (degrees for a hinge, metres for a slider), "motor" "angle" (key "target" degrees,
    "stiffness" %) | "speed" (key "speed" degrees or m a second), and for a spring or rope "to" (the other end, m, when
    there is no "b"), "length", "k" (stiffness) and "damping"; "collide" true lets the two props still hit each other.
    A "robot" is a six-jointed arm with a two-finger gripper standing at its "at": key "reach" [x, y, z] (world metres,
    where the gripper goes) and "grip" (0 open to 1 closed): it picks up and sets down props that fall.
    See the result with see_frame."""
    return await acall("add_world", {"scene": scene, "name": name, "props": props or {}})


@mcp.tool()
async def product_studio(product: Literal["perfume", "wine", "dropper", "jar", "can", "tube", "pump", "box", "device", "phone", "handset", "console", "robot"] = "perfume",
                         podium: Literal["turntable", "disc", "pillar", "cube", "steps", "arch", "none"] | None = None,
                         lights: Literal["soft", "beauty", "strips", "top", "dramatic", "window", "rim"] | None = None,
                         backdrop: str | None = None, plinth: str | None = None, finish: str | None = None,
                         color: str | None = None, liquid: str | None = None, fill: float | None = None,
                         cap: str | None = None, capFinish: str | None = None, text: str | None = None,
                         ink: str | None = None, paper: str | None = None, font: str | None = None,
                         size: list[float] | None = None, turn: bool = True, turnSeconds: float | None = None,
                         lens: float = 85, dof: float = 35, move: Literal["push", "orbit", "slide", "still"] = "push",
                         tint: str | None = None, name: str | None = None) -> dict:
    """A product shot in one go: a new 3D world with a seamless backdrop, a plinth, the product on it with its label
    printed on, soft lights for a look aimed at it, and a camera framed on it that moves over the project's length.
    product is what to shoot ("device" is a handheld gadget with a mono screen, a dial and buttons: cap is its
    accent colour, text what its screen shows, ink and paper the screen's colours; "phone" is a phone that folds like a
    book, open unless its "fold" is keyed or set afterwards with update_world_object (0 open to 1 shut, "lit" 0 to 1 its
    screen), finish and color its frosted back, cap and capFinish its polished frame, text its lock screen (the time
    first), ink the text and paper the wallpaper; "handset" is a phone in one piece and "console" a handheld games
    console, dressed the same way; "robot" is a little desk robot with a screen for a face on a turret: color its
    shell, cap its lights, ink its eyes, paper its screen's black, text its mood (calm, happy, listening, talking,
    thinking, asleep), and pan, tilt (degrees), gaze [x, y], lit and glow keyable afterwards; with Render set to
    Photoreal it is built again natively, part by part). podium is what it stands on ("turntable" by default, which turns it; "arch" stands it on
    the floor in front of a flat arch; "none" on the floor). lights: "soft" (key, fill and rim), "beauty" (a big
    top light, a low fill and two rims), "strips" (two tall strips drawing long highlights down glass and metal),
    "top" (one big soft light from above), "dramatic" (one hard side light and a rim), "window" (big soft daylight
    from the side) or "rim" (two hard strips behind it either side, cutting its edges out of a dark backdrop, a top
    light and a low key); tint colours them all. backdrop is the backdrop's colour: a dark one (near black) gets a darker,
    glossier look and the strips. plinth colours the plinth. finish, color, liquid, fill (%), cap, capFinish, text
    (the label: first line big, the rest small, lines split by \n), ink, paper (the label's colour, "" for none),
    font and size dress the product (see add_world's "Product shots" for the finishes). turn false stops the
    turntable (turnSeconds is one turn). lens (mm) and dof set the camera; move is how it moves: "push" in slowly,
    "orbit" round, "slide" across, or "still". Returns the world's id; change any part afterwards with update_layer
    (props.objects) or the scene editor, and see it with see_frame."""
    args = {k: v for k, v in dict(product=product, podium=podium, lights=lights, backdrop=backdrop, plinth=plinth,
            finish=finish, color=color, liquid=liquid, fill=fill, cap=cap, capFinish=capFinish, text=text, ink=ink,
            paper=paper, font=font, size=size, turnSeconds=turnSeconds, lens=lens, dof=dof, move=move, tint=tint,
            name=name).items() if v is not None}
    if not turn:
        args["turn"] = False
    return await acall("product_studio", args)


@mcp.tool()
async def product_hero_shot(
    product: Literal["perfume", "wine", "dropper", "jar", "can", "tube", "pump", "box", "device", "phone", "handset", "console", "robot"] = "handset",
    look: Literal["midnight", "daylight", "warm"] = "midnight",
    motion: Literal["twist", "turn"] = "twist",
    duration: float = 6, glare: float = 32, lens: float = 65,
    at: float = 0, name: str | None = None, text: str | None = None,
    color: str | None = None, cap: str | None = None, ink: str | None = None,
    paper: str | None = None, finish: str | None = None,
    capFinish: str | None = None, size: list[float] | None = None,
) -> dict:
    """Create an editable cinematic floating product shot without replacing the current project.

    The product is centred inside a motion-rig group with eased pitch, yaw and roll.
    "twist" reveals the front from an edge; "turn" does a full turn. Both settle on
    a readable hero frame. The studio lights stay still to create real moving highlights.
    Glare 0–100 controls optical bloom and light streaks, not a baked effect.
    Duration 2–20 seconds; lens 35–110 mm; at is a start time inside the current
    composition. The shot extends the timeline if needed. Use the returned world
    id plus the part ids (product, rig, camera, lights) to inspect or edit the product
    with get_layer and update_layer (edit props.objects using those ids), move the camera or rotate the rig. text is its label or
    small screen; color, cap, ink, paper, finish, capFinish and size dress it (see
    product_studio). Existing layers and assets are kept. A shot is a 3D world, not
    generated footage. Use see_frame to check the framing and lighting.
    """
    return await acall("product_hero_shot", {
        k: v for k, v in dict(product=product, look=look, motion=motion, duration=duration,
                              glare=glare, lens=lens, at=at, name=name, text=text, color=color,
                              cap=cap, ink=ink, paper=paper, finish=finish,
                              capFinish=capFinish, size=size).items() if v is not None
    })


@mcp.tool()
async def studio_lights(lights: Literal["soft", "beauty", "strips", "top", "dramatic", "window", "rim"] = "soft",
                        tint: str | None = None, layer: str | None = None) -> dict:
    """Light a 3D world for a product shot in one go: the soft lights for a look, aimed at the world's first product
    (or the middle of the set), sized to it, in place of the soft lights it had. lights is the look (see
    product_studio); tint colours them. layer is the world (its id or name; the selected one, else the first, by
    default). Returns each light's name, place and power; move or dim one with update_layer (props.objects)."""
    return await acall("studio_lights", {k: v for k, v in dict(lights=lights, tint=tint, layer=layer).items() if v is not None})


@mcp.tool()
async def direct_person(beats: list[dict], person: str | None = None, layer: str | None = None,
                        add: dict | None = None, at: list[float] | None = None, face: float | None = None,
                        start: float | None = None, append: bool = False, mood: str | None = None,
                        moods: list[dict] | None = None, eyes: str | None = None, hands: str | None = None) -> dict:
    """Direct a person in a 3D world like an actor, with no keyframes: give the beats in order and Riptide works out
    the timing, the steps (feet planted, stride and pace matched to the speed), the turns and the blends between them.
    Works for a "person", a "toon" or a "blocky". person is its id or name (the first one in the world by default; with
    add, or a name not found and no person yet, a new one is added: add is its props, e.g. {"body": "woman"}). layer is
    the world (its id or name; the open one, else the first). at is where it stands at the start, [x, y, z] metres;
    face is the way it faces at the start in degrees (0 towards +z); start is when the first beat begins (seconds).
    append adds the beats after the ones it already has.

    Each beat is a dict:
      {"do": "walk", "to": [x, z]} goes there at that pace. Paces: "sneak" (0.7 m/s), "stroll" (0.95), "walk" (1.35),
        "brisk" (1.8), "jog" (2.7), "run" (3.8), "sprint" (6.5); or give "speed" in m/s. "act" is a gesture done on
        the way (e.g. "phone", "talk"); "look" is [x, y, z] or "camera" to watch while walking. It turns to face
        the way first when the new way is far round.
      {"do": "stand", "for": seconds} stands (2 s by default); {"do": "turn", "face": degrees | [x, z] | "camera"}
        turns on the spot; {"do": "sit"} or {"do": "dance"} for "for" seconds.
      A gesture, done standing: "wave", "point", "clap", "talk", "shrug", "nod", "shake", "lookaround", "think",
        "phone", "call", "photo", "hips", "crossarms", "cheer", "beckon", "salute", "facepalm", "scared", "crouch",
        "bow", "thumbsup", "peace", "ok", "stop", "fistpump", "count", "present", "welcome", "scratch", "wipebrow",
        "covermouth", "laugh", "yawn", "stretch", "rubhands", "cold", "watch", "headtilt", "sigh", "drink" (a coffee
        cup in the hand) (list_capabilities gives the full list). "for" sets how long (its own length by default).
        In "phone", "call", "photo" and "drink" the hand grips what it holds: it lies on the palm and the fingers
        and thumb close round it until they meet its surface, never through it.
      Any standing beat takes "face" (degrees, [x, z] or "camera") and "look".
      Any beat takes "mood": the expression worn through it, eased in as it starts.
    The real-looking people (bodies "man", "woman" and the rb- ones) also have a face: mood is the expression they
    wear ("neutral", "smile", "grin", "laugh", "confident", "interested", "thinking", "unsure", "surprised",
    "worried", "scared", "sad", "tired", "angry", "disgust", "smirk", "yawn"; "" for none); moods changes it over
    time, [{"t": seconds, "mood": ...}]. A gesture brings its own face while it lasts (a cheer grins, a yawn yawns).
    eyes is what they look at: "camera" for eye contact (the head turns part of the way, the eyes the rest), another
    person's id or name, or "ahead" (the default: small natural eye movements). While they say lines ("say") their
    brows lift on phrases and questions and their hands move with the words; hands "still" keeps the hands down.
    In the editor the same plan is the person's Directions: click the ground to add a stop, drag a point to move it.
    Returns the person's id and when the plan starts and ends; render or preview to see it."""
    args = dict(beats=beats, person=person, layer=layer, add=add, at=at, face=face, start=start, mood=mood, moods=moods,
                eyes=eyes, hands=hands)
    args = {k: v for k, v in args.items() if v is not None}
    if append:
        args["append"] = True
    return await acall("direct_person", args)


@mcp.tool()
async def make_person(person: str | None = None, layer: str | None = None, who: dict | None = None,
                      at: list[float] | None = None, face: float | None = None, height: float | None = None,
                      mood: str | None = None, eyes: str | None = None, say: str | None = None,
                      gesture: str | None = None, expression: dict | None = None, list: bool = False) -> dict:
    """Make a photoreal person in a 3D world, or change one: any face, build, skin, hair and clothes, worked out from
    scans of real people rather than picked from a list, with hair drawn strand by strand and clothes draped as cloth.
    person is its id or name (a new one is added when there is none by that name); layer is the world. Everything else
    works on them as on any person: direct_person, moods, lines with lips in time, gestures.

    who holds what they look like; give only what matters and the rest follows from the seed:
      seed (0 to 999: a different face for each), fem (-1 a man to 1 a woman), age, variety (0 average to 1.6)
      face {slider: -4 to 4}, body {slider: -2 to 2} (names from list=true, e.g. noseWidth, jawWidth, eyeSize; weight,
        shoulderWidth, waist, legs)
      skin {tone 0 palest to 100 deepest, redness, blush, freckles, spots, pores, shine}
      eyes {color (a name, or a hex colour), pupil}, lids, brows {thickness}, lashes {length}
      hair {style, color (a name or a hex colour), tips, roots (hex), length, volume, density, wave, locks, frizz, line,
        flip, beard, beardLength, beardColor, shadow (shaved)}
      makeup {lips, shadow, blush (hex), lipsAmount, shadowAmount, blushAmount}
        accent (a second colour), strokes: a list of brush dabs [kind, x, y, z, size, strength] with kind comb (then
        [dx, dy, dz] too), cut, grow, puff, flat, tint (into the accent) or plain, placed in cm from the head's own
        joint: x to their left, y up, z forward, so [0, -15, -6] is the back of long hair
      wear {top, over, bottom, shoes: {kind, color, pattern, color2, scale}}, e.g. {"top": {"kind": "shirt",
        "color": "#c9d6e2", "pattern": "stripes"}, "bottom": {"kind": "jeans"}}; a top of kind "dress" needs no bottom.
        Any piece also takes hem and sleeve (cm taken up), and close (-60 looser to 95 close to the body); a top takes
        tuck (true or false). glasses is worn the same way: {"glasses": {"kind": "round", "color": "#1b1715"}}.
        "live": true lets the clothes move as cloth: skirts swing, sleeves and hems lag behind and settle (heavier to
        draw, so leave it off for people far away)
    Changes are added to what they already have; null takes one out. height is in metres, face the way they face in
    degrees. expression moves the face by hand, {movement: 0 to 100}, with the usual 52 names (mouthSmile, browInnerUp,
    jawOpen, eyeBlink_L...), on top of mood. list=true returns every slider, style and garment instead. A portrait lens
    (a camera at 1.2 m, lens 85) and soft lights (add softboxes) show them best."""
    args = dict(person=person, layer=layer, who=who, at=at, face=face, height=height, mood=mood, eyes=eyes, say=say,
                gesture=gesture, expression=expression)
    args = {k: v for k, v in args.items() if v is not None}
    if list:
        args["list"] = True
    return await acall("make_person", args)


@mcp.tool()
async def develop(layer: str | None = None, auto: bool = False, hl: float | None = None, sh: float | None = None,
                  whites: float | None = None, blacks: float | None = None, clarity: float | None = None,
                  texture: float | None = None, dehaze: float | None = None, vibrance: float | None = None,
                  denoise: float | None = None, expo: float | None = None, temp: float | None = None, tint: float | None = None,
                  mixer: dict | None = None, replace_mixer: bool = False, reset: bool = False) -> dict:
    """Develop a photo, a video, an adjustment layer or a 3D world, as a photo editor does. auto reads a picture and
    sets exposure, highlights, shadows, whites, blacks and vibrance for it (image layers). hl (highlights) and sh
    (shadows) hold back or lift the bright and dark parts against their surroundings; whites and blacks move the ends;
    clarity is contrast at the scale of shapes, texture at the scale of fine detail; dehaze cuts haze (negative adds
    it); vibrance lifts dull colours more than strong ones and spares skin; denoise (0 to 100) smooths noise. All are
    -100 to 100. expo is exposure in stops; temp and tint the white balance. mixer is the colour mixer:
    {colour: [hue, saturation, luminance]} each -100 to 100, colours red, orange, yellow, green, aqua, blue, purple
    and magenta (e.g. {"blue": [0, 30, -25]} for a deeper sky); it adds to what is set unless replace_mixer. reset
    puts Develop and the mixer back to neutral (exposure and white balance stay). layer is its id or name (the
    selected one by default). See the result with see_frame."""
    args = {k: v for k, v in dict(id=layer, hl=hl, sh=sh, whites=whites, blacks=blacks, clarity=clarity, texture=texture,
            dehaze=dehaze, vibrance=vibrance, denoise=denoise, expo=expo, temp=temp, tint=tint, mixer=mixer).items() if v is not None}
    for k, v in dict(auto=auto, replace_mixer=replace_mixer, reset=reset).items():
        if v:
            args[k] = True
    return await acall("develop", args)


@mcp.tool()
async def crop_image(layer: str | None = None, aspect: str | float | None = None, straighten: float | None = None,
                     turn: int | None = None, rect: list[float] | None = None, center: list[float] | None = None,
                     zoom: float | None = None, reset: bool = False, canvas: bool = True) -> dict:
    """Crop, straighten or turn a photo or a video layer. aspect is "16:9", "4:5", "1:1", "square", "original", "free"
    or a number (width over height): the biggest crop of that shape the picture fills, round center ([x, y] as
    fractions of the picture, 0 to 1; the crop's middle by default), zoom > 1 to crop tighter. straighten is degrees
    (-45 to 45, positive turns it clockwise), and the crop shrinks so no corner shows. turn is 90, -90 or 180, a quarter
    turn at a time. rect is the crop exactly: [x, y, width, height] as fractions of the picture. reset shows the whole
    picture again. In image mode, when the picture fills the canvas, the canvas follows the crop (canvas false keeps the
    canvas). Returns the crop and the layer's new box."""
    args = {k: v for k, v in dict(id=layer, aspect=aspect, straighten=straighten, turn=turn, rect=rect, center=center,
            zoom=zoom).items() if v is not None}
    if reset:
        args["reset"] = True
    if not canvas:
        args["canvas"] = False
    return await acall("crop_image", args)


@mcp.tool()
async def heal_spots(spots: list[dict] | None = None, layer: str | None = None, clear: bool = False) -> dict:
    """Take spots, dust, blemishes or small things out of a photo with the healing brush. spots is a list of
    {"at": [x, y], "radius": r} in canvas pixels (the radius a little bigger than the spot); each is patched from a
    clean place nearby that matches it, or from "source": [x, y] if you give one. "mode": "clone" copies the source
    exactly instead of blending it in (for edges and patterns). clear takes every healed spot off first. Look with
    see_frame to find the spots, and again to check. layer is the image layer's id or name (the selected one by
    default)."""
    args: dict = {"spots": spots or []}
    if layer is not None:
        args["id"] = layer
    if clear:
        args["clear"] = True
    return await acall("heal_spots", args)


@mcp.tool()
async def local_adjust(kind: Literal["radial", "linear", "brush"] = "radial", layer: str | None = None,
                       expo: float | None = None, contrast: float | None = None, hl: float | None = None,
                       sh: float | None = None, temp: float | None = None, tint: float | None = None,
                       sat: float | None = None, clarity: float | None = None, dehaze: float | None = None,
                       amount: float | None = None, feather: float | None = None, invert: bool | None = None,
                       center: list[float] | None = None, radius: float | None = None, radius_x: float | None = None,
                       radius_y: float | None = None, angle: float | None = None, start: list[float] | None = None,
                       end: list[float] | None = None, strokes: list[dict] | None = None, name: str | None = None,
                       list_them: bool = False, remove: int | None = None) -> dict:
    """Change part of a photo or a video: brighten a face, darken a sky, warm a corner. kind "radial" is an oval round
    center ([x, y] canvas pixels) with radius (or radius_x and radius_y) and angle; feather (0 to 100) softens its
    edge; invert works outside it instead (a vignette). kind "linear" is a gradient, full at start and none past end
    ([x, y] canvas pixels; for a sky, start at the top and end at the horizon). kind "brush" is painted strokes:
    [{"points": [[x, y], ...], "size": px, "softness": 0-100, "flow": 1-100, "erase": false}]. What it does: expo
    (stops), and contrast, hl, sh, temp (warmth), tint, sat, clarity and dehaze, each -100 to 100; amount (%) scales
    it all. list_them lists the layer's adjustments with their index; remove takes one off by index. layer is its id
    or name (the selected one by default)."""
    args = {k: v for k, v in dict(id=layer, kind=kind, expo=expo, contrast=contrast, hl=hl, sh=sh, temp=temp, tint=tint,
            sat=sat, clarity=clarity, dehaze=dehaze, amount=amount, feather=feather, invert=invert, center=center,
            radius=radius, radius_x=radius_x, radius_y=radius_y, angle=angle, strokes=strokes, name=name).items()
            if v is not None}
    if start is not None:
        args["from"] = start
    if end is not None:
        args["to"] = end
    if list_them:
        args = {"id": layer, "list": True} if layer is not None else {"list": True}
    if remove is not None:
        args = {"remove": remove, **({"id": layer} if layer is not None else {})}
    return await acall("local_adjust", args)


@mcp.tool()
async def clean_audio(track: str | None = None, layer: str | None = None, bus: str | None = None,
                      preset: Literal["voice", "music_bed"] | None = None,
                      eq: Literal["flat", "voice", "warm", "boxy", "bright", "bed", "phone", "radio"] | None = None,
                      noise_reduction: float | None = None, hum: Literal[0, 50, 60] | None = None,
                      low_cut: float | None = None, low: float | None = None, mid: float | None = None,
                      mid_hz: float | None = None, presence: float | None = None, high: float | None = None,
                      level: float | None = None, de_ess: float | None = None, gain: float | None = None,
                      match_loudness: float | None = None, mix_loudness: float | str | None = None,
                      reverb: float | None = None, room: float | None = None, echo: float | None = None,
                      echo_ms: float | None = None, echo_repeats: float | None = None, pitch: float | None = None,
                      gate: float | None = None, gate_depth: float | None = None, drive: float | None = None,
                      lo_fi: float | None = None, chorus: float | None = None, flanger: float | None = None,
                      phaser: float | None = None, phaser_hz: float | None = None, stereo_width: float | None = None,
                      reset: bool = False) -> dict:
    """Clean up and even out sound, the way audio editors do. Works on a whole audio track (track: its id, name or
    number from get_project) or on a video layer's own sound (layer: its id or name). preset "voice" listens to the
    recording and sets everything for speech (noise reduction from how noisy it is, mains hum if it finds any, a voice
    EQ, level, de-essing, then -18 LUFS); "music_bed" makes music sit under a voice (middle scooped, evened out, -28
    LUFS). Or set each part: noise_reduction 0-100 (steady hiss, fans, room tone), hum 0/50/60 (Hz mains hum and its
    harmonics), low_cut Hz (rumble, 80 to 100 for a voice), low/mid/presence/high in dB (-18 to 18; mid sits at mid_hz;
    presence is 4.2 kHz, clarity; high is air), level 0-100 (a compressor: loud words down, quiet ones up), de_ess
    0-100 (harsh s sounds), gain dB. eq picks a preset curve. match_loudness sets the gain so it measures that many
    LUFS (voice -18, music alone -16, music under a voice -28, effects -22). mix_loudness sets the whole export's
    loudness (-14 online video, -16 podcast, -23 broadcast, or "off"); every export is limited to -1.5 dB peaks.
    reverb 0-100 puts it in a room (room 0-100: a booth to a cathedral); echo 0-100 adds echoes every echo_ms
    milliseconds (20 to 2000), each echo_repeats percent of the one before (0 to 90). pitch moves it up or down in
    semitones (-12 to 12, 12 an octave) without changing its speed. gate is a noise gate's line in dB (-80 to 0, 0
    off; -45 to -35 for a close voice): quieter than that and it is turned down by gate_depth dB (6 to 80, 30 by
    default), so room noise, breaths and another mic go quiet between words. Colour and movement, each 0-100:
    drive (warm, then gritty, then fuzzy distortion), lo_fi (fewer bits and a lower sample rate), chorus (copies
    slightly late and out of tune spread left and right), flanger (a short sweeping echo), phaser (swept notches,
    phaser_hz sweeps a second, 0.05 to 8); stereo_width 0-200 (0 mono, 100 as it was, 200 wider).
    reset takes all clean-up off first. Changes play live and go into exports. BUS (a sound bus's name) sets the
    bus's own EQ, level, gain, reverb and echo instead (noise reduction, de-essing, the gate and pitch stay on tracks)."""
    args = {k: v for k, v in dict(track=track, layer=layer, bus=bus, preset=preset, eq=eq, noise_reduction=noise_reduction, hum=hum,
            low_cut=low_cut, low=low, mid=mid, mid_hz=mid_hz, presence=presence, high=high, level=level, de_ess=de_ess,
            gain=gain, match_loudness=match_loudness, mix_loudness=mix_loudness, reverb=reverb, room=room, echo=echo,
            echo_ms=echo_ms, echo_repeats=echo_repeats, pitch=pitch, gate=gate, gate_depth=gate_depth, drive=drive,
            lo_fi=lo_fi, chorus=chorus, flanger=flanger, phaser=phaser, phaser_hz=phaser_hz,
            stereo_width=stereo_width).items() if v is not None}
    if reset:
        args["reset"] = True
    return await acall("clean_audio", args, timeout=120)


@mcp.tool()
async def list_voices() -> dict:
    """The voices people and toons in the 3D worlds can say their lines out loud in: Phonon voices made on the user's
    computer, offline. They are downloaded once by the user, from Sound, Voices in the editor; until then the list is
    empty and "ready" is false."""
    return await acall("list_voices", {}, timeout=30)


@mcp.tool()
async def speak_lines(person: str | None = None, layer: str | None = None, voice: str | None = None) -> dict:
    """Have a person or toon in a 3D world say their "say" lines out loud, in their "speaker" voice (or each line's own
    "voice"), on an audio track of their own with their mouth following it; their lines' pace is set from the voice.
    person is an id or name (everyone in the world by default), layer the world (the open or first one by default).
    voice sets "speaker" first ("" takes it away, leaving lip sync alone). Lines change? Call it again: a line already
    said comes back at once. Needs the voices downloaded (list_voices)."""
    args = {k: v for k, v in dict(person=person, layer=layer, voice=voice).items() if v is not None}
    return await acall("speak_lines", args, timeout=300)


@mcp.tool()
async def measure_loudness(track: str | None = None, layer: str | None = None) -> dict:
    """Measure how loud something is in LUFS (integrated, gated, as broadcasters measure) with its peak in dB and its
    loudest 3 seconds. track is an audio track (id, name or number), layer a video layer's own sound; with neither it
    measures the whole mix and also says how loud the export will be after the mix loudness and limiter."""
    args = {k: v for k, v in dict(track=track, layer=layer).items() if v is not None}
    return await acall("measure_loudness", args, timeout=120)


@mcp.tool()
async def link_layer(layer: str, to: str | None = None) -> dict:
    """Make a layer follow another one in the same group (parenting): it then moves, turns and grows with that
    layer, which can be anywhere in the stack, while keeping its own animation on top. Its x, y, rotation and scale
    are then measured from the layer it follows (x and y from that layer's centre, turned and scaled with it).
    Nothing jumps: its values and keys are turned into the new frame at the playhead. to=None stops following."""
    return await acall("link_layer", {"id": layer, "to": to})


@mcp.tool()
async def update_layer(layer: str, props: dict | None = None, at_time: float | str | None = None, keyframe: bool = False,
                 ease: str | None = None, name: str | None = None, start: float | str | None = None, end: float | str | None = None,
                 hidden: bool | None = None, locked: bool | None = None, blend: str | None = None,
                 lock_position: bool | None = None, lock_width: bool | None = None,
                 lock_height: bool | None = None, solo: bool | None = None) -> dict:
    """Change a layer. Properties that already have keyframes get a keyframe at `at_time` (default playhead);
    others change everywhere unless `keyframe` is true. `ease` sets the easing of new keyframes.
    Also renames, retimes (start/end seconds), hides, locks, solos (`solo`: while any layer is soloed the editor's
    canvas shows only soloed layers, and a soloed clip with sound is all the preview plays besides soloed tracks;
    exports take everything), or sets a blend mode ("normal", "multiply", "screen", ...).
    A fill becomes a gradient with props grad ("linear" or "radial"; "none" for solid), fill2 (the second colour)
    and gradAngle (degrees for linear: 0 runs left to right, 90 top to bottom); fill2 and gradAngle animate.
    lock_position, lock_width and lock_height lock or unlock x/y, w and h: while locked, nothing changes them, and
    trying is an error. Respect the user's locks; unlock only when they ask.
    Layer styles on any flat layer or group (a group's go round all its layers together), each off at 0: dsOpacity 0-100 (drop shadow; dsColor, dsAngle light from in degrees,
    120 upper left, dsDist, dsSize softness), ogOpacity (outer glow; ogColor, ogSize), olWidth px (outline; olColor),
    isOpacity (inner shadow; isColor, isAngle, isDist, isSize), igOpacity (inner glow; igColor, igSize), coOpacity
    (colour overlay; coColor), bvDepth (bevel; bvSize, bvAngle). All of them animate.
    A group's combine: "union", "subtract", "intersect" or "exclude" draws its layers as one shape ("none" for off).
    Motion blur on any flat layer: mblur true, with mbAngle the shutter in degrees (180 is half a frame).
    Text wrapW px flows a text layer's words onto new lines within that width (0 for off).
    Text letter by letter: ltX, ltY px, ltScale %, ltTurn degrees and ltFade % are where each letter comes in from;
    key ltSweep 0 to 100 to bring them in, in ltOrder first, last, middle, edges or random, ltSoft % of them at once;
    ltWave px with ltWaveLen letters and ltWaveSpeed waves a second keeps them bobbing."""
    return await acall("update_layer", {"id": layer, "props": props or {}, "time": at_time, "keyframe": keyframe, "ease": ease,
                                 "name": name, "in": start, "out": end, "hidden": hidden, "locked": locked, "blend": blend, "solo": solo,
                                 "lock_position": lock_position, "lock_width": lock_width,
                                 "lock_height": lock_height})


@mcp.tool()
async def set_keyframes(layer: str, prop: str, keys: list[dict], replace: bool = False) -> dict:
    """Animate one property with keyframes, e.g. prop "y", keys [{"t": 0, "v": 600, "ease": "expoOut"}, {"t": 0.8, "v": 400}].
    The ease on a key shapes the motion towards the next key: a named one, or a custom curve as
    "cubic-bezier(x1, y1, x2, y2)" (as in CSS; y may go past 0 and 1 to overshoot). With the tempo set
    (set_composition bpm), "t" may be "bar:beat" ("2:3", "4:1.5"), as may any time this server takes. `replace` clears that property's existing keys first."""
    return await acall("set_keyframes", {"id": layer, "prop": prop, "keys": keys, "replace": replace})


@mcp.tool()
async def follow_music(layer: str, prop: str | None = None,
                       band: Literal["level", "bass", "mids", "treble", "kick", "snare", "hats", "vocals"] = "kick",
                       amount: float = 0.15, source: str = "mix", smooth: float | None = None, clear: bool = False) -> dict:
    """Make a layer's number follow the music: amount is added to prop (e.g. "scale", "y", "rotation", "bright",
    "shadow", "blur", "opacity") when the band is at its loudest, so {"prop": "scale", "band": "kick", "amount": 0.15}
    punches it 15% bigger on every kick. Bands: level (loudness), bass, mids, treble, and parts of the song: kick,
    snare and hats as hits, vocals. source is "mix" (everything playing) or one audio track, by id, name or number:
    import stems (drums, bass, vocals) as their own tracks to follow one exactly; or "mic", the microphone live. smooth is how many milliseconds it
    takes to fall back (0 for hits, about 80 otherwise). clear removes the link on prop, or all of them."""
    return await acall("follow_music", {"id": layer, "prop": prop, "band": band, "amount": amount, "source": source,
                                        "smooth": smooth, "clear": clear})


@mcp.tool()
async def delete_keyframes(layer: str, prop: str | None = None, at_time: float | None = None) -> dict:
    """Delete keyframes: one property or all of them, at one time or every time. The value left behind is the one at that moment."""
    return await acall("delete_keyframes", {"id": layer, "prop": prop, "time": at_time})


@mcp.tool()
async def apply_preset(layer: str, preset: str, at_time: float | None = None) -> dict:
    """Apply a ready-made animation (e.g. "Pop in", "Rise", "Blur in", "Typewriter", "Retype", "Float", "Fade out", "Vaporize", which
    turns the layer to dust that blows up and away, left side first) starting at `at_time`. The Vaporize look is the
    "vapor" property (0 whole to 100 gone), which can also be keyed by hand."""
    return await acall("apply_preset", {"id": layer, "preset": preset, "time": at_time})


@mcp.tool()
async def delete_layer(layer: str) -> dict:
    """Delete a layer."""
    return await acall("delete_layer", {"id": layer})


@mcp.tool()
async def remove_pauses(layer: str, below_db: float | None = None, longer_than: float = 0.45, keep: float = 0.12,
                        ripple: bool = True, smooth: bool | float = False) -> dict:
    """Take the pauses out of a video clip that has someone talking: the stretches where its own sound is quiet
    (under below_db, by default well under the take's own speaking level) for longer than longer_than seconds,
    keeping `keep` seconds of each next to the words. The clip becomes back-to-back pieces from where it started,
    and with ripple, everything after it moves up to close the gap. The clip must be at 100% and forwards.
    smooth: true (or a length in seconds, 0.3 by default) puts a smooth cut on each join, so the picture flows
    across the jump instead of snapping."""
    return await acall("remove_pauses", {"id": layer, "below_db": below_db, "longer_than": longer_than, "keep": keep,
                                         "ripple": ripple, "smooth": smooth})


@mcp.tool()
async def split_at_cuts(layer: str, sensitivity: float = 1.0) -> dict:
    """Find where a video clip that came already edited cuts from one shot to the next, and split it there, so each
    shot is a layer of its own ("<name> shot 1", "shot 2"...) to move, trim, reorder or drop. Higher sensitivity
    finds softer cuts."""
    return await acall("split_at_cuts", {"id": layer, "sensitivity": sensitivity})


@mcp.tool()
async def reorder_layer(layer: str, to: str) -> dict:
    """Change stacking: "front", "back", "up", "down", or an index from the bottom (0 = back)."""
    return await acall("reorder_layer", {"id": layer, "to": to})


@mcp.tool()
async def set_composition(width: int | None = None, height: int | None = None, background: str | None = None,
                    duration: float | str | None = None, name: str | None = None, scale_content: bool = True,
                    bpm: float | None = None, downbeat: float | None = None, beats_per_bar: int | None = None) -> dict:
    """Change the canvas size, background colour, duration in seconds, or project name. On a resize the content is
    re-centred and, with scale_content (default), scaled to fit the new frame; keyframed positions move with it.
    Common sizes: 1080x1080 post, 1080x1350 portrait, 1080x1920 story/TikTok, 1920x1080 1080p, 3840x2160 4K.
    bpm, downbeat (the time of the first beat, seconds) and beats_per_bar (4) set the tempo: from then on every time
    this server takes (keyframe "t", start, end, at_time, see_frame, markers) may be "bar:beat", both counted from 1
    ("1:1" is the downbeat, "3:2.5" half way through bar 3's second beat), so cuts and changes land on the beat
    exactly. bpm 0 clears it."""
    return await acall("set_composition", {"width": width, "height": height, "background": background,
                                           "duration": duration, "name": name, "scale_content": scale_content,
                                           "bpm": bpm, "downbeat": downbeat, "beats_per_bar": beats_per_bar})


@mcp.tool()
async def measure_text(text: str | None = None, texts: list[str] | None = None, font: str = "Inter", size: float = 120,
                       weight: int = 400, italic: bool = False, spacing: float = 0) -> dict:
    """Measure text in the real font, after it has loaded: each text's width (its advance, what a text layer is
    centred on), its ink left and right of the start, ascent and descent, and the width of a space. Use it to lay
    out text exactly instead of guessing from letter counts; "loaded" false means the font did not arrive."""
    return await acall("measure_text", {"text": text, "texts": texts, "font": font, "size": size, "weight": weight,
                                        "italic": italic, "spacing": spacing})


@mcp.tool()
async def beat_time(times: list[str]) -> dict:
    """Turn "bar:beat" times into seconds with the project's tempo (set_composition bpm)."""
    return await acall("beat_time", {"times": times})


@mcp.tool()
async def new_project(width: int = 1080, height: int = 1080, background: str = "#ffffff", duration: float = 5, name: str = "Untitled",
                      fps: float | None = None) -> dict:
    """Replace the open project with an empty one, at FPS frames a second (30 if left out; see set_frame_rate). Undo
    brings the old one back, but confirm with the user first."""
    a: dict = {"width": width, "height": height, "background": background, "duration": duration, "name": name}
    if fps is not None:
        a["fps"] = fps
    return await acall("new_project", a)


@mcp.tool()
async def set_frame_rate(fps: float = 30) -> dict:
    """The project's frame rate (FPS one of 23.976, 24, 25, 29.97, 30, 50, 59.94 or 60), as an editor's sequence has:
    it plays, steps a frame, snaps and exports at it.
    23.976, 29.97 and 59.94 are the exact NTSC rates (24000/1001 and so on), with drop frame timecode at 29.97 and
    59.94. Nothing's timing changes: starts, ends, sound clips, markers and the length move to the nearest frame of the
    new rate, keys keep their times. Exports then default to it, and EDL, FCPXML, XML and OTIO timelines carry it."""
    return await acall("set_frame_rate", {"fps": fps})


@mcp.tool()
async def set_playhead(time: float | str) -> dict:
    """Move the editor's playhead so the user sees that moment."""
    return await acall("set_playhead", {"time": time})


@mcp.tool()
async def align_layers(how: str = "center", layers: list[str] | None = None, relative_to: str = "selection") -> dict:
    """Align or centre layers (ids or names; default: the current selection). `how`: center (move the group to the canvas
    centre), center_x, center_y, left, right, top, bottom, hcenter, vcenter (one layer aligns to the canvas; several align
    to each other unless relative_to="canvas"), distribute_x, distribute_y (three or more)."""
    return await acall("align_layers", {"how": how, "layers": layers, "relative_to": relative_to})


@mcp.tool()
async def group_layers(layers: list[str], frame: bool = False, layout: Literal["none", "row", "col", "wrap"] = "none",
                       gap: float | None = None, padding: float | None = None,
                       align: Literal["start", "center", "end"] | None = None, fill: str | None = None,
                       border: str | None = None, corners: float | None = None, clip: bool | None = None,
                       hug: bool | None = None, name: str | None = None) -> dict:
    """Group layers (ids or names) so they move, turn, scale and fade together. With frame=True the group becomes a
    frame: a box with its own fill, border colour and corner radius behind its layers that clips them (clip) and pads
    them (padding). A layout makes it auto layout: "row", "col" (a column) or "wrap" (rows that wrap at the frame's
    width), with `gap` between layers, lined up by `align`, and hugging them unless hug=False. Layers keep the order
    they sit in across (or down). Change a frame later with update_layer on it: gap, pad, ffill, fstroke, fradius,
    clip, hug, layout, alignItems. Groups cannot go inside groups."""
    args = {"layers": layers, "frame": frame, "layout": layout, "gap": gap, "pad": padding, "alignItems": align,
            "ffill": fill, "fstroke": border, "fradius": corners, "clip": clip, "hug": hug, "name": name}
    return await acall("group_layers", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def make_proxies(clips: list[str] | None = None, all: bool = False) -> dict:
    """Make light copies (proxies) of heavy footage so editing plays and scrubs smoothly: 540 lines, a keyframe
    every half second, made with ffmpeg on this computer. Every export still reads the footage itself at full
    quality. CLIPS names the clips; all=True copies every clip's footage; neither copies footage over 1080p or 100 MB.
    Footage the browser can't play at all (ProRes, DNxHD, AVI) already gets a full-size playable copy when added."""
    args = {"clips": clips, "all": all}
    return await acall("make_proxies", {k: v for k, v in args.items() if v}, timeout=3600)


@mcp.tool()
async def use_proxies(on: bool = True) -> dict:
    """Edit with the light copies (on) or with the footage itself (off). Exports always use the footage itself."""
    return await acall("use_proxies", {"on": on})


@mcp.tool()
async def set_pins(layer: str, pins: list[dict] | None = None, remove: bool = False) -> dict:
    """Puppet pins: bend a flat layer (a picture, footage, text, a shape) by pins stuck in it, as if it were rubber
    held at those points and as stiff as it can be between them. PINS replace any it has: [{"at": [x, y] where the
    pin goes, in the layer's box (0,0 its top left, its own units), "moves": [{"at": seconds or "bar:beat", "to": [x,
    y]}]}]. A pin with no moves holds its place; moves animate it, eased, between them. remove=True takes every pin
    out. The answer gives the box's size, to place pins by."""
    return await acall("set_pins", {"layer": layer, "pins": pins or [], "remove": remove})


@mcp.tool()
async def sync_clips(clips: list[str]) -> dict:
    """Line up video clips of the same moment by their own sound (claps, words, hits), to a few milliseconds: the
    first clip stays where it is and each other slides in time to match it (a head that would go before 0 is trimmed).
    The answer gives each clip's offset and how sure the match is (under 1.3: check it). Clips need sound, and no
    speed change or playing backwards."""
    return await acall("sync_clips", {"clips": clips}, timeout=300)


@mcp.tool()
async def multicam_cut(clips: list[str], cuts: list[dict], sound: str | int | None = None, sync: bool = False) -> dict:
    """Cut between cameras of the same moment, as a multicam edit does. CLIPS are the cameras (names or ids), in
    order; sync=True lines them up by their sound first (or call sync_clips). CUTS: [{"at": seconds or "bar:beat",
    "camera": the camera's name or its index from 0}], each showing that camera from then until the next cut (before
    the first cut, the first camera). SOUND: which camera's sound plays the whole way (default the first). The cut is
    made of real clips, each carrying on from its camera's own frame, so trim_clip, roll_edit and set_transition work
    on it; the cameras stay, hidden, and calling this again with the same clips replaces the cut."""
    args = {"clips": clips, "cuts": cuts, "sound": sound, "sync": sync}
    return await acall("multicam_cut", {k: v for k, v in args.items() if v is not None}, timeout=300)


@mcp.tool()
async def set_group_time(group: str, start: float | None = None, speed: float | None = None, loop: float | None = None,
                         time_keys: list[dict] | None = None, reset: bool = False) -> dict:
    """Give a group its own time, like a composition inside the composition. Its layers play from START seconds of
    their own time when the group comes in, at SPEED percent (50 is half speed, 200 double), and over again every
    LOOP seconds (0: no loop). Or key the time by hand with time_keys, a list of {"at": project seconds (or "bar:beat"),
    "time": the layers' own seconds, "ease"}: hold one value for a freeze, go down for backwards. The group's own box,
    moves and fades stay on the project's time; its layers' keyframes and in/out are on its own. reset=True puts it
    back on the project's time. The answer gives the layers' own time at the playhead and at the group's end."""
    args = {"group": group, "start": start, "speed": speed, "loop": loop, "time_keys": time_keys, "reset": reset}
    return await acall("set_group_time", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def ungroup_layers(layer: str) -> dict:
    """Ungroup a group or frame (or the group a layer is in), leaving each layer where it shows now."""
    return await acall("ungroup_layers", {"id": layer})


@mcp.tool()
async def make_captions(text: str = "", start: float | None = None, end: float | None = None, rate: float | None = None,
                        lines: list[dict] | None = None, source: Literal["text", "world", "speech"] = "text",
                        style: Literal["pop", "punch", "clean", "subtitle", "karaoke"] = "pop", words: int | None = None,
                        place: Literal["top", "middle", "low", "bottom"] | float = "low", size: float | None = None,
                        font: str | None = None, color: str | None = None, outline: str | None = None,
                        accent: str | None = None, upper: bool | None = None) -> dict:
    """Burned-in captions that pop up in time with what is said, a word or a few at a time: each one a text layer
    with its own in and out, all in one group called Captions (made again, it replaces the ones before).
    The words come from `text` (said from `start`, the playhead if left out, at `rate` words a second, about 2.8, or
    spread evenly to `end`), from `lines` [{"t": seconds, "text", "end"?: seconds, "rate"?}], or with source "world"
    from what every character in the 3D worlds says, each word landing as its mouth says it (with `lines` too, those are
    said over the picture as a voice-over, between what they say on screen). A word in *stars* is
    drawn in the accent colour (yellow by default). style "pop" is one word at a time, white with a thick black
    outline, upper case; "punch" two or three words; "clean" a short line with a soft shadow; "subtitle" plain white lines low in the frame; "karaoke" a line at a time,
    each word lighting up in the accent colour as it is said or sung. `words` sets how many
    at most to a caption, `place` where they sit (or a y in pixels), `size` their size in pixels. source "speech"
    captions what is said in the video and audio clips, word for word as it is heard, from their transcripts
    (transcribe or set_transcript first); start and end then caption only that stretch."""
    a: dict = {"style": style}
    if source == "speech":
        a["from"] = "speech"
    elif source == "world":
        a["from"] = "world"
        if lines:
            a["lines"] = lines
    elif lines:
        a["lines"] = lines
    else:
        a["text"] = text
    for k, v in (("start", start), ("end", end), ("rate", rate), ("words", words), ("place", place), ("size", size),
                 ("font", font), ("color", color), ("outline", outline), ("accent", accent), ("upper", upper)):
        if v is not None:
            a[k] = v
    return await acall("make_captions", a)


@mcp.tool()
async def remove_captions() -> dict:
    """Take away the captions made with make_captions (the whole Captions group)."""
    return await acall("remove_captions", {})


@mcp.tool()
async def import_subtitles(path: str, offset: float = 0, style: str | None = None, place: str | None = None) -> dict:
    """Bring a subtitle file (.srt or .vtt) in as captions: each subtitle becomes a caption with its own words, lines
    and times, in the Captions group (replacing captions made before). Formatting tags and positioning codes are left
    out. OFFSET seconds moves them all (when the video they belong to starts later on the timeline). style is
    subtitle (the default: plain white, low in the frame), clean, pop or punch; place is top, middle, low or bottom."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    with open(p, encoding="utf-8-sig", errors="replace") as f:
        text = f.read()
    a = {"text": text, "name": os.path.basename(p), "offset": offset}
    for k, v in (("style", style), ("place", place)):
        if v:
            a[k] = v
    return await acall("import_subtitles", a)


@mcp.tool()
async def import_lyrics(path: str, offset: float = 0, style: str | None = None, place: str | None = None) -> dict:
    """Bring timed lyrics (.lrc: [mm:ss.xx] before each line, and in the enhanced form <mm:ss.xx> before each word)
    in as karaoke captions: a line at a time, each word lighting up as it is sung (a line without word times has its
    words spread over it). OFFSET seconds moves them all; style is karaoke (the default) or another caption style;
    place is top, middle, low or bottom."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    with open(p, encoding="utf-8-sig", errors="replace") as f:
        text = f.read()
    a = {"text": text, "name": os.path.basename(p), "offset": offset}
    for k, v in (("style", style), ("place", place)):
        if v:
            a[k] = v
    return await acall("import_lyrics", a)


@mcp.tool()
async def karaoke_text(layer: str, mode: Literal["wipe", "word", "box", "none"] | None = None,
                       times: list[float] | None = None, color: str | None = None, box: str | None = None) -> dict:
    """Light a text layer's words up one after another (LAYER by id or name): mode wipe sweeps COLOR through each word
    as it is sung, word changes each word's colour as it starts, box puts a BOX colour behind the word being said;
    none takes it off. TIMES are each word's start in seconds from the layer's start ([] spreads them over its length)."""
    a: dict = {"layer": layer}
    for k, v in (("mode", mode), ("times", times), ("color", color), ("box", box)):
        if v is not None:
            a[k] = v
    return await acall("karaoke_text", a)


@mcp.tool()
async def export_subtitles(path: str, format: str = "srt", source: str | None = None) -> dict:
    """Write subtitles to PATH as .srt or .vtt (FORMAT), for video sites and players. From the captions on the
    timeline as they show (source="captions"), or from what is said in the clips with transcripts, in lines of up to
    two rows that break at pauses and sentences (source="speech"). Left out, it uses the captions if there are any."""
    fmt = "vtt" if str(format).lower().lstrip(".") == "vtt" else "srt"
    a = {"format": fmt}
    if source:
        a["from"] = source
    out = await acall("export_subtitles", a)
    target = os.path.abspath(os.path.expanduser(path))
    if not target.lower().endswith("." + fmt):
        target += "." + fmt
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "w", encoding="utf-8") as f:
        f.write(out["text"])
    return {"file": target, "subtitles": out["cues"], "from": out["from"], "format": fmt}


@mcp.tool()
async def export_lut(path: str, layer: str | int | None = None, size: int = 33, time: float | None = None) -> dict:
    """Save a layer's colour look to PATH as a 3D LUT (.cube), for other editing and grading programs to give their
    footage the same look. It holds what the layer does to colour, as at TIME (seconds, left out: the playhead): the
    grade and colour wheels, curves, keep one colour, change one colour, tone, vibrance, the colour mixer and the LUT
    already on it. What depends on where a pixel is (developing's light and detail, the vignette, local adjustments)
    cannot go in a LUT and is listed in left_out. LAYER is its id or name (left out: the selected layer). SIZE is the
    points a side, 2 to 65 (33 is usual, 65 the finest)."""
    a = {"size": size}
    if layer is not None:
        a["id"] = layer
    if time is not None:
        a["time"] = time
    out = await acall("export_lut", a)
    target = os.path.abspath(os.path.expanduser(path))
    if not target.lower().endswith(".cube"):
        target += ".cube"
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "w", encoding="utf-8") as f:
        f.write(out["text"])
    return {"file": target, "size": out["size"], "left_out": out["left_out"]}


@mcp.tool()
async def make_short(script: dict | str | None = None, example: Literal["explainer", "breakdown", "office"] | None = None,
                     voice: str | None = None) -> dict:
    """Make a short: a tall 1080 x 1920 video of up to three minutes, from a script of narrated beats, in one of two
    looks. It starts a new project in the window (Undo there brings back the one before). Everything it makes is
    ordinary layers, cameras, keys, captions and audio clips, so change anything afterwards with the other tools.

    Looks ("look"):
      "explainer": a fast narrated 3D story in the animated-feature look: smooth people, push-ins and close-ups, a
        slow-motion moment while a fact sinks in, a word or two of caption at a time big in the middle, a tense music
        bed, a whoosh on each cut, and with "loop": true a last line that runs back into the first.
      "breakdown": a robot's failure taken apart like an incident report: security-camera shots and a replay, a
        recording overlay (corner marks, a blinking dot, the camera and a timecode), the robot's logs typing in, a
        sensor graph that dips, a red alert, the fall in slow motion, the fix in green, a pulsing bed.

    The script: {"look", "set", "title", "voice", "loop", "rate", "music", "cast": [...], "beats": [...], "objects"}.
      set: "street" (a road along z, the pavements at x = +-4 to 8), "room", "park", "lab", "warehouse" (an aisle
        along z, a just-mopped patch round [0, -4.6]), "office" (an open-plan office at night before the holidays:
        an aisle along z at x 0 from the window wall at z -10 to the door at [0, 6], desks either side in rows at
        z -1, -4, -7 with x +-2.2 and +-4.6, a chair at each 0.62 m in front of it, the story's desk at [2.2, -1]
        with its screen; ceiling lights that switch off, string lights, a small tree and a lit city outside).
      cast: [{"id", "kind": "man" | "woman" | "robot" | "car", "at": [x, z] metres, "face": degrees (0 faces the
        camera's side, +z; 90 faces +x), "color", "model" (a car's: sedan, hatch, suv, taxi), "body", "height", "mood"}].
      beats, in order, each said over the picture: {"say": the line (*stars* colour a word), "for": seconds (at least),
        "on": who the camera is on (else whoever moves, else as before), "shot": one of wide, medium, close, face, low,
        high, top, side, back, feet, cctv (or a list, one shot each part of the line; left out, the look picks),
        "who" and "do": what someone does while it is said: walk, run, stroll, sneak, brisk, jog, sprint (with "to":
        [x, z] and "speed": a name or m/s), a gesture (wave, point, clap, talk, shrug, nod, shake, lookaround, think,
        phone, call, photo, hips, crossarms, cheer, beckon, salute, facepalm, scared, crouch), stand, sit, dance,
        turn (with "face"), fall (once: they go over backwards); a car can drive (to, from to jump there first,
        speed in m/s) or brake (to: where it stops). Also "act" (a gesture while walking), "look" (a point or a cast
        id), "face", "mood" (smile, grin, surprised, scared, worried, confident...), "after" (seconds into the line),
        "also": [{"who", "do", ...}] for others at the same time,
        "slow": true or a % (slow motion through the line; "freeze": true stops it), "big": words big on screen,
        "hit": true or seconds into the line (a punch in, a flash and a hit sound), "sfx": whoosh, thud, riser, tick,
        glitch, alarm, clack, "lights": "off" or "on" (the set's ceiling lights switch one after another, the far end
        first, with "lightsAfter" seconds into the line and "lightsGap" between them), "screen": what the story's
        screen shows from this line on (the office's; lines split by \n), and for the breakdown look "log": a line or a list (starting "warn" amber, "error" red,
        "fix"/"ok"/"patch" green), "graph": {"label", "values": [0..1], "limit"}, "alert": red band words, "ok": green.
      voice: a downloaded voice to say the lines in ("none" for captions only); left out, the first voice there is.
        Without downloaded voices the lines are captions timed at the look's speaking rate.

    Give `example` instead of a script for a ready one (short_options shows them: "office" is the last one out of
    an office on the last night of the year). Returns the length, the shots and where each cut falls, and notes (for one, when the lines could not be said)."""
    a: dict = {}
    if script is not None:
        a["script"] = script
    elif example:
        a["example"] = example
    else:
        a["example"] = "explainer"
    if voice is not None:
        a["voice"] = voice
    return await acall("make_short", a, timeout=600)


@mcp.tool()
async def short_options() -> dict:
    """What make_short can use: the looks, sets, shots, kinds of cast, gestures, moods, and the example scripts."""
    return await acall("short_options", {})


@mcp.tool()
async def film_build(script: dict | str) -> dict:
    """Append an editable narrated film to the current Video timeline (or start at 0 in an empty project).
    The script has title, voice ("none" for captions only, or an installed voice name), cast and shots.
    Cast: [{id, name, body (from the editor's Body list, e.g. "woman", "man"), height (metres)}].
    Optional prop: {name, color ("#d97757"), asset (an existing imported 3D model id, if desired)}.
    Each shot: {title, actor (cast id), set ("studio", "park", "room", "lab", "station"), shot ("wide", "medium",
    "close", "side", "back", "low", "high"), action ("stand", "wave", "talk", "point", "nod", "shrug",
    "phone", "walk", "stroll", "run"), say (narration text), duration (minimum seconds, 1..60),
    sound (optional existing project recording id), at and to ([x,z] in metres within the set), mood}.
    For editable cel-shaded anime shots, cast entries set kind="toon", body from film_anime_options
    (e.g. adult, tall), hairStyle and optional hex skin, hair, eyes, top, bottom, shoes.
    Anime shots accept timing: {exposure: 1|2|3, camera: "locked"|"push",
    cues: [{frame: nonnegative integer, action, mood}]}. Cues must lie exactly on that
    exposure grid and within the shot; 24 frames/second. Camera remains continuously keyed.
    Use film_anime_options for the available stationary acting directions, moods and a complete example.
    Actual narration audio, if supplied, is prepared before the project changes; captions remain editable.
    Returns linked identities, layer IDs and scene part IDs. Each shot is an ordinary world clip with its
    own camera and rig directions. Maximum 40 shots, five minutes per film. Does not export a flat video.
    Pause playback and close the Scene Editor first. Use film_list to inspect/edit existing films.
    """
    return await acall("film_build", {"script": script}, timeout=600)


@mcp.tool()
async def film_list(film: str | None = None) -> dict:
    """List current editable film shots and reusable cast/prop identities (or filter by returned film ID).
    Includes actual timeline times, world layer IDs, camera part IDs and each cast/prop instance's part ID.
    Use direct_person with a world layer ID and person part ID to stage that shot, or film_update_cast
    to change a linked actor's appearance everywhere. Reports inconsistent appearances across linked shots.
    """
    return await acall("film_list", {"film": film})


@mcp.tool()
async def film_anime_options() -> dict:
    """Get the exact available anime cast builds, cue actions, expressions, pose exposures and an
    original editable Film desk example. Does not mutate the project."""
    return await acall("film_anime_options", {})


@mcp.tool()
async def film_update_cast(identity: str, body: str | None = None,
                           height: float | None = None, name: str | None = None,
                           hair_style: str | None = None, skin: str | None = None,
                           hair: str | None = None, eyes: str | None = None,
                           top: str | None = None, bottom: str | None = None,
                           shoes: str | None = None) -> dict:
    """Update a reusable actor's validated appearance in every linked shot, in one undo step.
    Pass the identity returned by film_list. Placement, shot-specific animation and camera targets stay intact.
    Anime cast accepts hair_style and the named six-digit hex appearance colours. Other actor types
    retain their existing name/body/height controls.
    """
    a: dict = {"identity": identity}
    for key, value in (("body", body), ("height", height), ("name", name),
                       ("hairStyle", hair_style), ("skin", skin), ("hair", hair),
                       ("eyes", eyes), ("top", top), ("bottom", bottom), ("shoes", shoes)):
        if value is not None:
            a[key] = value
    return await acall("film_update_cast", a)


@mcp.tool()
async def film_update_prop(identity: str, name: str | None = None,
                           color: str | None = None, asset: str | None = None) -> dict:
    """Update all linked appearances of a recurring prop by identity. Either recolour a built-in prop or
    substitute an imported 3D model asset already in the project. The shot placements stay intact.
    """
    a: dict = {"identity": identity}
    if name is not None:
        a["name"] = name
    if color is not None:
        a["color"] = color
    if asset is not None:
        a["asset"] = asset
    return await acall("film_update_prop", a)


@mcp.tool()
async def make_launch(script: dict | str | None = None, example: Literal["terminal", "clean", "reveal", "handset", "console", "robot"] | None = None,
                      voice: str | None = None) -> dict:
    """Make a launch film: a wide 1920 x 1080 video that launches a product, the kind that opens a launch page or a
    crowdfunding campaign, from a script of beats. It starts a new project in the window (Undo there brings back the
    one before). Everything it makes is ordinary layers, 3D worlds, cameras, keys, captions and audio clips, so change
    anything afterwards with the other tools.

    Looks ("look"):
      "terminal": the product floating on black under hard rim light, titles typed in monospace over a scrolling log,
        spec callouts in corner brackets with a line to the part, an x-ray of its insides, cuts through static, a
        driving synth bed and credits typed like a script. One bright accent colour (orange unless "accent" says).
      "clean": the product on a white sweep under soft light, quiet titles, thin callout lines, soft cuts and a light
        plucked bed (blue accent unless "accent" says).
      "reveal": a premium reveal on black: the product in near darkness with lines of light sliding over its metal and
        glass, macro shots with the background melting away, big soft titles settling into place, dips to black
        between shots and a slow swelling score with a low hit. No captions unless "captions": true.

    The script: {"look", "name", "tagline", "accent": "#rrggbb", "product": {...}, "voice", "rate", "music",
      "captions": true | false, "beats": [...]}.
      product: what to film, as product_studio's fields: {"kind": "device" (a handheld gadget with a screen, a dial,
        buttons and insides to x-ray; the default), "phone" (a phone that folds like a book: a polished frame,
        frosted glass back, cameras, one screen across both halves and a small one outside; "fold" 0 open to 1 shut,
        "lit" 0 to 1 the screen's brightness, "text" its lock screen with the time first, "ink" the text, "paper"
        the wallpaper's colour, "cap" the frame's colour), "handset" (a phone in one piece, the same fields but fold),
        "console" (a handheld games console: screen, cross pad, sticks, four buttons, shoulder buttons; "cap" the
        buttons' colour, "text" its screen), "robot" (a desk robot: its screen beats' "screens" are moods, calm, happy,
        listening, talking, thinking or asleep; spots screen, camera, lights, turret, base, side, top, back) or perfume, wine, dropper, jar, can, tube, pump, box, "color",
        "finish", "cap" (a device's accent), "text" (a device's screen: "#Title" an inverted bar, ">item" a picked row,
        "[64%]" a bar, "~" a wave, lines split by \n), "ink", "paper", "antenna": true}.
      beats, in order, each with "type", "say" (a line said over it, captioned when there is no voice) and "for"
        (seconds, at least; else as long as the line and the beat need):
        "open": a glitch in, the name typed in a corner-bracket frame over a scrolling log, the product booting
          ("sub": a line under the name);
        "hero": the product floating, "move": orbit, push, rise or slide ("title": a small label);
        "spec": a close-up of a part with a callout: "at" (screen, dial, buttons, light, ports, aerial, side, top,
          front, base, back, or [x, y, z] metres on it), "title" (its first word in the accent colour), "rows":
          [["Name", "value"], ...] up to four, "side": left or right, "zoom";
        "inside": an x-ray, "part" (chip, radio, battery, ports) lit and called out, with "title" and "rows";
        "screen": its screen up close, "screens": a list of what it shows in turn;
        "use": someone using it, "set" (room, park, street, lab, warehouse), "who" (man, woman, robot), "do" (phone,
          call, photo), "face" (degrees), "screens";
        "panel": a floating card of typed lines over the product, "title", "lines", "bar" (a % to fill);
        "stat": one big number counting up, "big" ("14 h"), "small" (a line under it);
        "credits": typed like a script, "roles": [["Hardware", "A. Rivera"], ...], "prompt";
        "end": the name, "sub", "cta" (a call to act in a frame), "date";
        "fold": a folding phone opening on its hinge as its screen comes on, "from" (1 shut) "to" (0 open), or
          shutting with from 0 to 1, "light": false to leave the screen as it is, "sweep" (the passing light's power);
        "detail": a macro shot gliding along one part, the rest out of focus, a line of light passing: "at" (a spot,
          below), "zoom" (how much of its height fills the picture, .26), "glide" (degrees it moves round), "dof";
        "sweep": the product in near darkness, a line of light sliding across it, "turn" (degrees it is turned);
        "title": words alone: "small" over "big" (drifting together out of a blur into place), "sub" under them,
          "over": "product" to put the product dimmed behind them, "hit": false for no low hit.
      Spots ("at") on a phone: screen, cover, cameras, hinge, frame, buttons, back; on a one-piece phone: screen,
        cameras, frame, buttons, back; on a games console: screen, pad, buttons, sticks, shoulder, back.
      voice: a downloaded voice to say the lines in ("none" for captions only); left out, the first voice there is.

    Give `example` instead of a script for a ready one (launch_options shows them: "reveal" a folding phone,
    "handset" a phone and "console" a games console, all in the reveal look). Returns the length, each beat's start
    and length, and notes."""
    a: dict = {}
    if script is not None:
        a["script"] = script
    else:
        a["example"] = example or "terminal"
    if voice is not None:
        a["voice"] = voice
    return await acall("make_launch", a, timeout=600)


@mcp.tool()
async def launch_options() -> dict:
    """What make_launch can use: the looks, kinds of beat, spots for callouts (and each product's own), insides,
    moves, sets, products, and the example scripts."""
    return await acall("launch_options", {})


@mcp.tool()
async def add_formula(tex: str, x: float | None = None, y: float | None = None, size: float | None = None,
                      color: str = "#141210", at: float | None = None, write: bool = True, name: str | None = None) -> dict:
    """Add a formula, set like a printed page: give it in TeX ("e^{i\\pi} + 1 = 0", "\\frac{a}{b}", "\\sqrt{x}",
    "\\sum_{n=1}^{\\infty}", "\\int_0^1", "\\prod", Greek letters, \\le \\ge \\ne \\approx \\to \\infty \\cdot \\times \\pm
    \\in \\forall \\exists \\partial, "\\mathbb{P}", "\\text{words}"). It is set in a serif, letters italic and numbers
    upright, and added as an image layer centred at x, y (pixels; the middle of the frame if left out), its type
    `size` pixels tall (1/12 of the height if left out), in `color`. With write true it writes itself on from left to
    right from `at` seconds (the playhead if left out), a beat per term."""
    a: dict = {"tex": tex, "color": color, "write": write}
    for k, v in (("x", x), ("y", y), ("size", size), ("at", at), ("name", name)):
        if v is not None:
            a[k] = v
    return await acall("add_formula", a, timeout=60)


@mcp.tool()
async def corner_pin(layer: str, corners: list[list[float]] | None = None, at_time: float | None = None,
                     remove: bool = False) -> dict:
    """Corner pin: put a layer's four corners anywhere on the canvas and the picture, footage, words or shape between
    them follows in true perspective, as a picture laid on a phone's screen, a poster on a wall or a sign seen from
    the side. corners: four [x, y] points in the frame's pixels, top left, top right, bottom right, bottom left.
    at_time keys them at that time (two calls at two times animate between them); without it they are set (or keyed
    at the playhead, once the corners are keyed). remove takes the corner pin off."""
    return await acall("corner_pin", {"layer": layer, "corners": corners, "at": at_time, "remove": remove or None})


@mcp.tool()
async def track_corners(layer: str, video: str | None = None, start: float | None = None, end: float | None = None,
                        fps: float = 24, surface: bool = False) -> dict:
    """Screen replacement: a corner pinned layer whose four corners sit on four corners in a video clip under it
    (a phone's screen, a sign, a window) is keyed every frame so its corners follow them through the clip, from
    start (the playhead if left out) to end (the clip's end). Pin the corners first with corner_pin on the frame to
    start from. The corners must have texture round them; a corner that is lost ends the keys there. SURFACE true
    follows the flat thing inside the corners as a whole instead, from all the texture inside it, so the corners need
    none of their own and may be covered or leave the frame; best for screens, signs, pages and walls."""
    a: dict = {"layer": layer, "fps": fps, "surface": surface}
    for k, v in (("video", video), ("from", start), ("to", end)):
        if v is not None:
            a[k] = v
    return await acall("track_corners", a, timeout=900)


@mcp.tool()
async def track_point(id: str | None = None, video: str | None = None, start: float | None = None, end: float | None = None,
                      fps: float = 24, with_layer: str | None = None, rotate: bool = True) -> dict:
    """Motion tracking: pin a layer to a spot in a video clip so it moves with it, as a label stuck to something
    the camera passes. Put the layer (id; the selected one if left out) over the spot on the frame to start from,
    then call this: it follows the spot in the clip under it (or `video`, a layer id) from `start` seconds (the
    playhead if left out) to `end` (the clip's end), and keys the layer's place every frame, keeping its first offset
    from the spot. `with_layer`: a second layer over a second spot; then the layer also turns and scales with the
    two (rotate false to only move it). Pick spots with texture (a corner, a mark, where two edges cross); a plain
    patch cannot be followed. Returns how long it held and where it was lost, if it was."""
    a: dict = {"fps": fps, "rotate": rotate}
    for k, v in (("id", id), ("video", video), ("from", start), ("to", end), ("with", with_layer)):
        if v is not None:
            a[k] = v
    return await acall("track_point", a, timeout=900)


@mcp.tool()
async def track_mask(layer: str | None = None, video: str | None = None, start: float | None = None, end: float | None = None,
                     back: bool = False, fps: float = 24, size: bool = True) -> dict:
    """Make a layer's mask (a box, an oval or a pen outline, set with set_props: mask, mx, my, mw, mh) follow what it is
    drawn round in a video clip, as an oval over a face to blur or hide it. The layer (id; the selected one if left
    out) can be the clip itself or a layer over it, such as an adjustment layer with blur. Place the mask on the frame
    to start from, then call this: the mask's middle, and its size as the thing comes closer or goes away (size false
    to keep it), is keyed every frame from `start` (the playhead if left out) to `end` (the clip's end), or backwards
    to the clip's start with back true. Draw it round something with texture; a plain patch cannot be followed.
    Returns how long it held and where it was lost, if it was."""
    a: dict = {"fps": fps, "back": back, "size": size}
    for k, v in (("id", layer), ("video", video), ("from", start), ("to", end)):
        if v is not None:
            a[k] = v
    return await acall("track_mask", a, timeout=900)


@mcp.tool()
async def slip_clip(id: str, by: float) -> dict:
    """Slip a video clip (id or name): it stays where it is on the timeline and shows a later (by > 0) or earlier
    (by < 0) part of its footage, by `by` seconds of source. Stops at the footage's start or end. Returns how far it
    moved, the new source_in and the room left each way."""
    return await acall("slip_clip", {"id": id, "by": by})


@mcp.tool()
async def roll_edit(id: str, by: float, edge: str = "out") -> dict:
    """Roll the cut at a clip's end (edge "out") or start (edge "in", or "nearest" for the end nearer the playhead)
    by `by` seconds: the clip on one side ends later and the one on the other starts later to match, and both keep
    their footage where it was, so only the cut moves. Needs a clip that starts exactly where this one ends (or ends
    where it starts). Stops where either clip would vanish or run out of footage."""
    return await acall("roll_edit", {"id": id, "by": by, "edge": edge})


@mcp.tool()
async def slide_clip(id: str, by: float | None = None, start: float | None = None) -> dict:
    """Slide a clip that sits between two others: it moves `by` seconds (+ later), or to begin at `start`, keeping its
    own footage and keys, while the clip before it ends later (or sooner) and the clip after it starts to match, both
    keeping their footage in place, so the edit's length and everything else stay put. Needs a clip that ends where this
    one starts and one that starts where it ends. Stops where a neighbour would vanish or run out of footage."""
    a = {"id": id}
    if by is not None: a["by"] = by
    if start is not None: a["start"] = start
    return await acall("slide_clip", a)


@mcp.tool()
async def stabilize(id: str | None = None, start: float | None = None, end: float | None = None, smooth: float = 1,
                    lock: bool = False, rotate: bool = True, fps: float = 24) -> dict:
    """Steady a shaky video clip (id; the selected one if left out), from `start` to `end` seconds (the whole clip if
    left out). Many small features are followed from frame to frame and the camera's move worked out from them; the
    smooth part of the move (over `smooth` seconds) is kept and the shake undone by keying the clip's place, turn and
    size, grown just enough that its edges never show. lock true takes the camera's move out altogether, as on a
    tripod. rotate false leaves turning shake in. Run it again to redo it: it replaces its own keys. Returns how much
    it grew the clip, the biggest shift undone and, if the move was too big to hide, edges_may_show."""
    a: dict = {"smooth": smooth, "lock": lock, "rotate": rotate, "fps": fps}
    for k, v in (("id", id), ("from", start), ("to", end)):
        if v is not None:
            a[k] = v
    return await acall("stabilize", a, timeout=900)


@mcp.tool()
async def make_math_film(script: dict | str | None = None) -> dict:
    """Make a math film: a wide 1920 x 1080 film on warm paper in a serif. A question alone on a hairline; the
    conjecture written out term by term with a note by hand in the margin; a curve plotted on hairline axes; the
    steps of why it might be true written one under another; the last line alone and a rule across the frame. It
    starts a new project in the window. The script (all optional, the example fills what is missing): {"title",
    "paper", "ink", "accent", "question", "conjecture" (TeX), "note" (the margin note), "plot": {"label", "f" (a
    JavaScript expression in n, like "n / Math.log(n)"), "from", "to"}, "steps": [TeX, ...] up to six, "end"}.
    Everything it makes is ordinary layers to change afterwards."""
    a: dict = {}
    if script is not None:
        a["script"] = script
    return await acall("make_math_film", a, timeout=300)


@mcp.tool()
async def make_showcase(script: dict | str | None = None, example: Literal["reel", "cinema"] | None = None) -> dict:
    """Make a showcase reel in a new project: short shots cut on the beat of a score played on real instruments, each
    shot a 3D scene, a clip or a picture with its name low on the left, ending on a grid of four shots still moving,
    each with its own caption. Takes a while: the scenes render as they are seen, and the first music fetches its
    recordings.

    Looks ("look"):
      "reel": full frame, hard cuts every four beats, a light grade, an epic bed (strings, brass, timpani).
      "cinema": black bars to 2.39:1, shots of eight beats that dissolve, a deeper grade, a calm bed of piano and
        strings.

    The script: {"look", "name", "music": epic, wonder, calm or "none", "size": [w, h] (1920x1080 unless given),
      "bpm" (with no music), "shots": [...], "end": {...} or false}.
      shots, in order, up to 80, each exactly one of:
        "scene": a 3D scene by name (showcase_options lists them), "start": where in its own time to start (s),
          "move": none, push, pull or drift;
        "clip": a video in this project by name or id, "from": where in it to start (s);
        "image": a picture in this project by name or id (it pushes in slowly unless "move" says);
      and each with "title" (bold, white) and "line" (smaller, grey under it), and "beats" or "for" (seconds).
      Shots in a row with the same title and line share one caption.
      end: {"grid": four shot numbers (from 1) for the tiles, picked when left out, "title" and "line" for a band over
        the middle, "beats" (8 unless given), "gap" (px between tiles)}.

    Give `example` instead of a script for a ready one in that look (showcase_options shows both). Returns the length,
    the beats a minute, where the end starts, the grid and notes."""
    a: dict = {}
    if script is not None:
        a["script"] = script
    else:
        a["example"] = example or "reel"
    return await acall("make_showcase", a, timeout=900)


@mcp.tool()
async def showcase_options() -> dict:
    """What make_showcase can use: the looks, moves, 3D scenes, music beds, this project's clips and pictures, and both
    example scripts."""
    return await acall("showcase_options", {})


@mcp.tool()
async def play_music(bed: Literal["epic", "wonder", "calm"] | None = None, score: dict | str | None = None,
                     at: float = 0, seconds: float | None = None, hit: float | None = None, track: str | None = None,
                     volume: float | None = None, name: str | None = None) -> dict:
    """Put music played on real instruments (recorded note by note: piano, strings, brass, woodwinds, harp, timpani)
    onto a new track, starting at `at` seconds.

    Give `bed` for a ready piece fitted to `seconds` (to the end unless given), its last hit on `hit` (seconds):
      "epic" (strings, brass and timpani building to a hit), "wonder" (piano, harp and glockenspiel over strings),
      "calm" (piano and strings).
    Or give `score`, your own notes: {"bpm", "room": 0..1 (how much hall), "squeeze": 0..1 (quiet and loud brought
      closer), "notes": [{"i": instrument, "t": beat, "n": "C4" or MIDI or a list for a chord, "d": beats, "v": 0..1,
      "a"/"r": attack and release (s), "pan": -1..1}]}.
      Instruments: piano, organ, violin, violins, violas, cellos, basses, pizzicato, tremolo, spiccato violins,
      spiccato cellos, horn, trumpet, trombone, tuba, flute, clarinet, oboe, bassoon, harp, glockenspiel, timpani,
      timpani hit; and sections: strings, high strings, low strings, spiccato, low brass.
    The first time fetches the recordings, which takes a while."""
    a: dict = {"at": at}
    if score is not None:
        a["score"] = score
    else:
        a["bed"] = bed or "epic"
    for k, v in (("seconds", seconds), ("hit", hit), ("track", track), ("volume", volume), ("name", name)):
        if v is not None:
            a[k] = v
    return await acall("play_music", a, timeout=900)


@mcp.tool()
async def music_options() -> dict:
    """What play_music can use: the beds, whether the recordings are fetched yet, and the shape of a score."""
    return await acall("music_options", {})


@mcp.tool()
async def make_component(layers: list[str], name: str | None = None) -> dict:
    """Make a reusable component: give one group or frame (or a few loose layers, which are grouped first).
    Its instances follow every change made to it, except what is changed on an instance itself."""
    a = {"layers": layers}
    if name:
        a["name"] = name
    return await acall("make_component", a)


@mcp.tool()
async def add_instance(component: str, x: float | None = None, y: float | None = None, name: str | None = None,
                       overrides: dict | None = None) -> dict:
    """Add an instance of a component (id or name), centred at x, y (beside the component if left out).
    overrides changes this instance only, by the component's layer name or id, e.g. {"Title": {"text": "Pro"},
    "Button": {"fill": "#6a9bcc"}}; those props then stay its own when the component changes."""
    a = {"component": component}
    for k, v in (("x", x), ("y", y), ("name", name), ("overrides", overrides)):
        if v is not None:
            a[k] = v
    return await acall("add_instance", a)


@mcp.tool()
async def list_components() -> dict:
    """The project's components, their layers and their instances, with what each instance changed for itself."""
    return await acall("list_components", {})


@mcp.tool()
async def add_variant(component: str, values: dict | None = None) -> dict:
    """Add a variant: a copy of a component that is another version of it, such as {"State": "Hover"} or
    {"Size": "Large"}. Components that are variants of one another form a set; change the new one's layers like
    any component's. Without values it gets the next "Variant N" value. The first variant of a component starts
    the set with {"Variant": "Default"}; rename properties with set_variant_values."""
    a = {"component": component}
    if values:
        a["values"] = values
    return await acall("add_variant", a)


@mcp.tool()
async def set_variant_values(component: str, values: dict | None = None, rename: dict | None = None) -> dict:
    """Set a variant's own values, e.g. {"State": "Pressed"} (an empty value removes that property from it), and
    rename properties across its whole set, e.g. rename={"Variant": "State"}. A property new to the set is given
    "Default" on the other variants."""
    return await acall("set_variant_values", {"component": component, "values": values or {}, "rename": rename or {}})


@mcp.tool()
async def switch_variant(instance: str, values: dict) -> dict:
    """Switch an instance (or a layer in it) to another variant of its component, e.g. {"State": "Hover"}.
    What the instance changed for itself (a label's text, a colour) stays; the rest becomes the new variant's.
    Layers are matched by name; ones the new variant lacks go, and ones it adds come in."""
    return await acall("switch_variant", {"id": instance, "values": values})


@mcp.tool()
async def reset_instance(layer: str) -> dict:
    """Match an instance (or one layer in it) to its component again, dropping its own changes."""
    return await acall("reset_instance", {"id": layer})


@mcp.tool()
async def detach_instance(layer: str) -> dict:
    """Turn an instance into a plain group that no longer follows its component."""
    return await acall("detach_instance", {"id": layer})


@mcp.tool()
async def select_layers(layers: list[str]) -> dict:
    """Select several layers at once (ids or names), as Shift-click would in the editor."""
    return await acall("select_layers", {"layers": layers})


@mcp.tool()
async def select_layer(layer: str | None = None) -> dict:
    """Select a layer in the editor (or clear the selection), so the user sees it highlighted."""
    return await acall("select_layer", {"id": layer})


@mcp.tool()
async def add_marker(time: float | str, label: str = "") -> dict:
    """Add a named timeline marker."""
    return await acall("add_marker", {"time": time, "label": label})


@mcp.tool()
async def find_beats() -> dict:
    """Listen to the music (the selected audio clip, else the longest) for its beat, and put a beat marker on each
    kick. Returns the beat times in seconds. Use before beat_hit."""
    return await acall("find_beats", {})


@mcp.tool()
async def beat_hit(hit: str, layer: str | None = None) -> dict:
    """Put a hit on every beat marker (or every marker, when there are no beat markers): Zoom punch, Shake, Glitch,
    Blur hit, Strobe, Slam or Spin hit on LAYER, or Flash, a white flash over the whole frame (no layer needed)."""
    return await acall("beat_hit", {"hit": hit, "id": layer})


@mcp.tool()
async def performance_draft(text: str, start: float, end: float, hold: Literal[1, 2, 3] = 2,
                            clip: str | None = None) -> dict:
    """Draft editable 2D mouth cues from original or user-provided words, optionally aligned to an existing vocal clip.
    Start/end are timeline seconds. Hold 2 animates on twos. Uses approximate English sound shapes and recording
    loudness, not exact singing phoneme recognition. Returns cues with absolute timeline frame numbers (30 fps)."""
    return await acall("performance_draft", {"text": text, "start": start, "end": end, "hold": hold, "clip": clip})


@mcp.tool()
async def performance_sheet(start: float, end: float, cues: list[dict], palette: dict[str, str] | None = None,
                            layer: str | int | None = None, position: list[float] | None = None,
                            width: float | None = None, height: float | None = None) -> dict:
    """Add or revise an editable 2D mouth layer. Cues are {frame: integer absolute timeline frame, pose: name},
    where pose is rest, closed, open, wide, round, teeth or small. Palette maps pose names to image asset IDs;
    omitted slots use original transparent starter drawings. Use separate character art, then position this layer.
    Existing performance layer ID revises only that layer. Cels, art and audio remain editable."""
    a = {"start": start, "end": end, "cues": cues, "palette": palette, "layer": layer,
         "position": position, "width": width, "height": height}
    return await acall("performance_sheet", {k:v for k,v in a.items() if v is not None})


@mcp.tool()
async def beat_camera_cuts(layer: str | int, cameras: list[str], every: int = 4,
                           start: float | None = None, end: float | None = None) -> dict:
    """Cycle a world's camera props in the supplied order on every Nth beat marker, making editable camera cuts.
    Defaults to the world's timeline range; cuts inside the requested range are replaced, others preserved.
    Run find_beats or add_marker first; supply real camera part IDs from the world."""
    a = {"layer": layer, "cameras": cameras, "every": every, "start": start, "end": end}
    return await acall("beat_camera_cuts", {k:v for k,v in a.items() if v is not None})


@mcp.tool()
async def beat_picture_cuts(assets: list[str], start: float, end: float,
                            every: int = 4, fit: Literal["fill", "fit"] = "fill") -> dict:
    """Create an editable picture montage cycling imported artwork asset IDs in order at beat markers.
    Start and end are seconds, every is beats per shot. Fill crops to the canvas, fit preserves the whole artwork.
    New timed image layers are added on top; the original artwork and existing timeline remain intact."""
    return await acall("beat_picture_cuts", {"assets": assets, "start": start,
                                            "end": end, "every": every, "fit": fit})


AUDIO_TYPES = {".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg", ".flac": "audio/flac"}


def _audio_src(path: str) -> tuple[str, str]:
    p = os.path.abspath(os.path.expanduser(path))
    ext = os.path.splitext(p)[1].lower()
    if ext not in AUDIO_TYPES:
        raise RiptideError(f"Not an audio file I can use: {ext or 'no extension'}. Use one of {', '.join(AUDIO_TYPES)}")
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if os.path.getsize(p) > 40e6:
        raise RiptideError("That file is over 40 MB")
    with open(p, "rb") as f:
        return f"data:{AUDIO_TYPES[ext]};base64," + base64.b64encode(f.read()).decode(), os.path.basename(p)


@mcp.tool()
async def add_audio(path: str, start: float | str = 0, track: str | None = None,
                    fade_in: float | None = None, fade_out: float | None = None) -> dict:
    """Add an audio file from this computer (mp3, wav, m4a, aac, ogg, flac; up to 40 MB) as a clip starting at `start`
    seconds. It goes on a new audio track unless `track` names one (its id, name or 1-based number); clips on different
    tracks play together. Long files are trimmed to the end of the timeline. Returns the new clip and track ids."""
    src, name = _audio_src(path)
    return await acall("add_audio", {"src": src, "name": name, "start": start, "track": track,
                                     "fade_in": fade_in, "fade_out": fade_out}, timeout=120)


IMAGE_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
               ".gif": "image/gif", ".svg": "image/svg+xml"}
# cameras' raw files: DNG is developed from the sensor data, the others open as the picture the camera stored in them
RAW_TYPES = {e: "image/x-raw" for e in (".dng", ".cr2", ".cr3", ".nef", ".nrw", ".arw", ".raf", ".orf", ".rw2", ".pef",
                                         ".srw", ".3fr", ".iiq", ".erf", ".x3f")}
# high dynamic range pictures from 3D and compositing programs, read by the editor itself
HDR_TYPES = {".exr": "image/x-exr"}
# scans and print work: 8 or 16 bits, CMYK, LZW and the rest, read by the editor where the browser cannot
TIFF_TYPES = {".tif": "image/tiff", ".tiff": "image/tiff"}


@mcp.tool()
async def add_swf(path: str, open_as_project: bool = False, name: str | None = None, x: float | None = None, y: float | None = None) -> dict:
    """Bring in a Flash file (.swf; up to 100 MB). Riptide plays it with Ruffle, the free Flash player (fetched once,
    the first time), and records what it shows and its sound into a video: a timeline animation for its whole
    length, a one-frame file (ActionScript, a game) for 15 seconds. With open_as_project the recording becomes a new
    project the size of the Flash stage and as long as the recording; otherwise it is added as a video layer.
    Interactive content just plays: nothing clicks it. Returns the layer id."""
    p = os.path.abspath(os.path.expanduser(path))
    if not p.lower().endswith(".swf"):
        raise RiptideError("That is not a .swf file")
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if os.path.getsize(p) > 100e6:
        raise RiptideError("That file is over 100 MB")
    with open(p, "rb") as f:
        src = "data:application/x-shockwave-flash;base64," + base64.b64encode(f.read()).decode()
    return await acall("add_swf", {"src": src, "file": os.path.basename(p), "open": open_as_project, "name": name, "x": x, "y": y}, timeout=900)


@mcp.tool()
async def add_structure(path: str, layer: str | None = None, x: float = 0, y: float = 0, z: float = 0, block: float = 1) -> dict:
    """Build a block structure in 3D from a structure block's .nbt file (or a Sponge .schem schematic; up to 6 million
    cells). Every block is placed on its grid with its shape (slabs, stairs, fences, panes, plants, torches, doors) and
    drawn with Riptide's own pixel pictures by what it is made of; what glows lights the build. Without layer it opens
    a new Block world: the build on a floating island (or a grassy floor, if it is wider than 20 blocks) under square
    clouds, a square sun and moon, and a block figure, the camera framed on it. With layer (a world layer's id) it
    is added to that world at x, y, z metres. block is the size of one block in metres. Returns the world's id."""
    p = os.path.abspath(os.path.expanduser(path))
    if not p.lower().endswith((".nbt", ".schem", ".schematic")):
        raise RiptideError("That is not a .nbt or .schem file")
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if os.path.getsize(p) > 50e6:
        raise RiptideError("That file is over 50 MB")
    with open(p, "rb") as f:
        src = "data:application/octet-stream;base64," + base64.b64encode(f.read()).decode()
    return await acall("add_structure", {"src": src, "file": os.path.basename(p), "layer": layer, "at": [x, y, z], "block": block}, timeout=300)


@mcp.tool()
async def add_image(path: str, name: str | None = None, x: float | None = None, y: float | None = None) -> dict:
    """Add a picture from this computer (png, jpg, webp, gif or svg, up to 15 MB; a camera's raw file, an OpenEXR
    .exr or a TIFF, up to 80 MB) as an image layer, sized to fit the canvas, centred unless x and y place its centre. A .dng raw
    file is developed from its sensor data (develop_raw changes how); other raw files open as the full-size picture
    the camera stored in them. An .exr opens with its light at 0 stops, shown as a screen shows it (exr_view changes
    the exposure, the view and which of its layers is shown). Returns the new layer id."""
    p = os.path.abspath(os.path.expanduser(path))
    ext = os.path.splitext(p)[1].lower()
    kinds = {**IMAGE_TYPES, **RAW_TYPES, **HDR_TYPES, **TIFF_TYPES}
    if ext not in kinds:
        raise RiptideError(f"Not an image I can use: {ext or 'no extension'}. Use one of {', '.join(kinds)}")
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    big = ext in RAW_TYPES or ext in HDR_TYPES or ext in TIFF_TYPES
    if os.path.getsize(p) > (80e6 if big else 15e6):
        raise RiptideError(f"That file is over {80 if big else 15} MB")
    with open(p, "rb") as f:
        src = f"data:{kinds[ext]};base64," + base64.b64encode(f.read()).decode()
    return await acall("add_image", {"src": src, "file": os.path.basename(p), "name": name, "x": x, "y": y}, timeout=120)


@mcp.tool()
async def fluid(layer: str | None = None, kind: Literal["smoke", "fire", "ink", "magic"] | None = None,
                source_from: str | None = None, x_pct: float | None = None, y_pct: float | None = None,
                angle: float | None = None, speed: float | None = None, size: float | None = None,
                amount: float | None = None, rise: float | None = None, swirl: float | None = None,
                fade: float | None = None, wind: float | None = None,
                detail: Literal["low", "medium", "high"] | None = None, fill: str | None = None,
                second_ink: str | None = None, x: float | None = None, y: float | None = None,
                w: float | None = None, h: float | None = None, name: str | None = None) -> dict:
    """Smoke, fire, ink or magic that flows: a Fluid layer (made if LAYER is left out, the size of the frame unless
    W and H are given). The source is at X_PCT and Y_PCT of the box (0 to 100, from the top left), or follows the
    layer named in SOURCE_FROM; it points along ANGLE (degrees, -90 is up), SIZE % wide, pouring AMOUNT (0 to 100)
    at SPEED. RISE lifts smoke and fire, SWIRL curls the flow, FADE takes it away, WIND blows it sideways. FILL is the
    smoke's or ink's colour, SECOND_INK the other ink. Frames are worked out from the layer's start, so exports match
    the preview."""
    a: dict = {"layer": layer, "kind": kind, "from": source_from, "x_pct": x_pct, "y_pct": y_pct, "angle": angle,
               "speed": speed, "size": size, "amount": amount, "rise": rise, "swirl": swirl, "fade": fade,
               "wind": wind, "detail": detail, "fill": fill, "fill2": second_ink, "x": x, "y": y, "w": w, "h": h,
               "name": name}
    return await acall("fluid", {k: v for k, v in a.items() if v is not None}, timeout=300)


@mcp.tool()
async def mesh_gradient(layer: str | None = None,
                        kind: Literal["mesh", "angular", "diamond", "linear", "radial", "none"] = "mesh",
                        points: list[list] | None = None, colors: list[str] | None = None, angle: float | None = None,
                        flow: float | None = None, speed: float | None = None) -> dict:
    """Give a layer's fill (a shape, text or sound shape; the selected one if LAYER is left out) a gradient. KIND
    "mesh": POINTS are 1 to 24 of [x, y, colour], x and y from 0 to 1 across the layer's box, blended smoothly
    between them (left out, it starts from the layer's own colours); FLOW % sets the points drifting, each on its own
    path, at SPEED (loops per 10 seconds). "angular" runs the COLORS (2 to 5) round the middle from ANGLE (0 is the
    top); "diamond" runs them out from the middle to the four sides, turned by ANGLE."""
    a: dict = {"layer": layer, "kind": kind}
    for k, v in (("points", points), ("colors", colors), ("angle", angle), ("flow", flow), ("speed", speed)):
        if v is not None:
            a[k] = v
    return await acall("mesh_gradient", a)


@mcp.tool()
async def sound_shape(layer: str | None = None,
                      kind: Literal["bars", "mirror", "ring", "line", "scope", "voice"] | None = None,
                      source: str | None = None, bars: int | None = None, gap: float | None = None,
                      low: float | None = None, high: float | None = None, boost: float | None = None,
                      fall: float | None = None, least: float | None = None, round: bool | None = None,
                      seconds: float | None = None, hole: float | None = None, fill: str | None = None,
                      x: float | None = None, y: float | None = None, w: float | None = None, h: float | None = None,
                      name: str | None = None) -> dict:
    """Draw the sound as it plays: a Sound shape layer (made if LAYER is left out). KIND: "bars" (pitches, low on the
    left), "mirror" (bars up and down from the middle), "ring" (bars round a circle), "line" (a smooth spectrum),
    "scope" (the wave itself) or "voice" (how loud it has been over the last SECONDS, scrolling, as a voice note
    shows it). SOURCE is "mix", a track's name or id, or "mic" for the microphone live. BARS (2 to 256), GAP % between
    them, LOW and HIGH Hz, BOOST dB, FALL ms (how long bars take to drop), LEAST px (the shortest bar), ROUND ends,
    HOLE % (the ring's middle), FILL colour, and the box: X, Y, W, H. Frames are worked out from the sound itself, so
    exports match the preview."""
    a: dict = {"layer": layer, "kind": kind, "source": source, "bars": bars, "gap": gap, "low": low, "high": high,
               "boost": boost, "fall": fall, "least": least, "round": round, "seconds": seconds, "hole": hole,
               "fill": fill, "x": x, "y": y, "w": w, "h": h, "name": name}
    return await acall("sound_shape", {k: v for k, v in a.items() if v is not None}, timeout=300)


@mcp.tool()
async def develop_raw(layer: str | None = None, exposure: float | None = None, temperature: float | None = None,
                      tint: float | None = None, highlights: float | None = None, shadows: float | None = None,
                      whites: float | None = None, blacks: float | None = None, lens_fixes: bool | None = None,
                      look: Literal["natural", "flat"] | None = None, as_shot: bool = False, reset: bool = False) -> dict:
    """Develop a raw photo (a .dng added with add_image) again from its sensor data. LAYER is a layer showing it (the
    selected one if left out); every layer showing the same picture follows. EXPOSURE in stops (-5 to 5);
    TEMPERATURE in kelvin and TINT (-150 green to 150 magenta) set the white balance (AS_SHOT puts back what the
    camera measured); HIGHLIGHTS, SHADOWS, WHITES and BLACKS run -100 to 100 (Highlights -100 brings back a bright
    sky). LENS_FIXES applies the file's own corrections for dark corners and distortion. LOOK "natural" rolls bright
    parts off softly, "flat" clips at white. RESET puts every setting back first. Returns the settings and the light
    as shot."""
    a: dict = {"id": layer, "as_shot": as_shot, "reset": reset}
    for k, v in (("ev", exposure), ("temp", temperature), ("tint", tint), ("hi", highlights), ("sh", shadows),
                 ("wh", whites), ("bl", blacks)):
        if v is not None:
            a[k] = v
    if lens_fixes is not None:
        a["lens"] = lens_fixes
    if look:
        a["look"] = look
    return await acall("develop_raw", a, timeout=300)


@mcp.tool()
async def exr_view(layer: str | int | None = None, exposure: float | None = None,
                   view: Literal["standard", "soft", "data"] | None = None, exr_layer: str | None = None) -> dict:
    """Show an OpenEXR picture (an .exr added with add_image) another way. LAYER is a layer showing it (the selected
    one if left out). EXPOSURE in stops (-20 to 20) brightens or darkens its light; VIEW is "standard" (as a screen
    shows it, clipped at white), "soft" (a filmic curve that rolls bright light off instead of clipping it) or "data"
    (the numbers as stored, stretched from least to most, for depth and mattes). EXR_LAYER picks which of the file's
    layers is shown, such as "ViewLayer.Combined" or "ViewLayer.Depth" ("Main" for plain R, G, B channels); the
    answer lists them."""
    a: dict = {"layer": layer, "exposure": exposure, "view": view, "exr_layer": exr_layer}
    return await acall("exr_view", {k: v for k, v in a.items() if v is not None}, timeout=120)


@mcp.tool()
async def export_exr(path: str, at_time: float | str | None = None, scale: float = 1, alpha: bool = True) -> dict:
    """Save the frame at AT_TIME (the playhead if left out) as an OpenEXR file for compositing and grading programs:
    linear light in half float, ZIP compressed, with its see-through parts in the alpha channel unless ALPHA is False.
    SCALE sizes it against the canvas (1 is the canvas size). The frame is drawn as the editor draws it, so its
    light goes up to white. PATH is the file (.exr), or a folder to write frame.exr into. For every frame of the film
    at once, use the export with the EXR sequence format."""
    a: dict = {"scale": scale, "alpha": alpha}
    if at_time is not None:
        a["time"] = at_time
    out = await acall("export_exr", a, timeout=180)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".exr"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "frame.exr")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out.pop("exr")))
    return {**out, "path": target}


@mcp.tool()
async def find_footage(query: str, source: Literal["all", "commons", "nasa"] = "all", limit: int = 12) -> dict:
    """Find real video footage (nature, places, people at work, space, science) free to use in any film, ads
    included: from Wikimedia Commons and NASA, only clips in the public domain, under CC0 or CC BY. Use it
    whenever a film should look real: a real whale beats a 3D one. Each clip has its title, size, length,
    licence and credit (put the credit in the end credits when the licence is CC BY); add one with add_footage."""
    import footage
    return await asyncio.to_thread(footage.search, query, source, max(1, min(30, limit)))


@mcp.tool()
async def add_footage(url: str = "", manifest: str = "", name: str | None = None, credit: str = "",
                      at_time: float | None = None, cover: bool = True) -> dict:
    """Add a clip found with find_footage as a video layer: pass its url (Wikimedia Commons) or manifest (NASA),
    and its credit. It starts at at_time (the playhead if not given) and, with cover, fills the frame. Grade it to
    match the film (an adjust layer), and trim, slow or speed it like any video layer."""
    if not url and not manifest:
        raise RiptideError("Give the clip's url or manifest, from find_footage")
    return await acall("add_footage", {"url": url, "manifest": manifest, "name": name, "credit": credit,
                                       "at": at_time, "cover": cover}, timeout=600)


MODEL_TYPES = {".glb": "model/gltf-binary", ".gltf": "model/gltf+json", ".obj": "model/obj", ".fbx": "application/octet-stream", ".stl": "model/stl"}


@mcp.tool()
async def add_model(path: str, name: str | None = None, props: dict | None = None, rig: bool = False) -> dict:
    """Add a 3D model from this computer (.glb, .gltf with its data inside it, .fbx such as a Mixamo character and its animation, or .obj/.stl; up to 50 MB) as a layer. It
    fills its w × h box without being stretched, and turns and moves like any 3D layer (rotX, rotY, rotation, z),
    lit from lightAngle. rig true gives a character with no skeleton one (it finds the head, arms and legs of a figure
    standing upright), so it can be posed: placed in a world as {"type": "model", "asset": the asset id returned,
    "pose": {...}} with bones named Hips, Spine, Spine1, Neck, Head, LeftArm, LeftForeArm, LeftHand, RightArm...,
    LeftUpLeg, LeftLeg, LeftFoot, RightUpLeg... Returns the new layer id and the model's asset id."""
    p = os.path.abspath(os.path.expanduser(path))
    ext = os.path.splitext(p)[1].lower()
    if ext not in MODEL_TYPES:
        raise RiptideError(f"Not a 3D model I can use: {ext or 'no extension'}. Use one of {', '.join(MODEL_TYPES)}")
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if os.path.getsize(p) > 50e6:
        raise RiptideError("That file is over 50 MB")
    with open(p, "rb") as f:
        src = f"data:{MODEL_TYPES[ext]};base64," + base64.b64encode(f.read()).decode()
    return await acall("add_model", {"src": src, "file": os.path.basename(p), "name": name, "props": props or {}, "rig": rig}, timeout=120)


@mcp.tool()
async def update_audio_clip(clip: str, start: float | None = None, length: float | None = None,
                            source_start: float | None = None, fade_in: float | None = None,
                            fade_out: float | None = None, track: str | None = None, volume: float | None = None,
                            volume_points: list[list[float]] | None = None, pan: float | None = None,
                            pan_points: list[list[float]] | None = None) -> dict:
    """Change one audio clip (ids from get_project's audio_tracks): `start` moves it on the timeline, `length` trims its end,
    `source_start` sets where in the file it begins, `fade_in`/`fade_out` are fade lengths in seconds (0 removes a fade),
    `track` moves it to another audio track. `volume` sets the whole clip's level in percent (100 as recorded).
    `volume_points` draws its level line: [[seconds on the timeline, percent], ...], straight lines between them, as
    music dipped to 30% while someone speaks and brought back after; an empty list takes the line off. `pan` places
    this clip from -100 (left) to 100 (right), on top of its track's pan; `pan_points` moves it over time instead:
    [[seconds on the timeline, pan], ...], as a car passing from left to right; an empty list takes them off."""
    return await acall("update_audio_clip", {"clip": clip, "start": start, "length": length, "source_start": source_start,
                                             "fade_in": fade_in, "fade_out": fade_out, "track": track, "volume": volume,
                                             "volume_points": volume_points, "pan": pan, "pan_points": pan_points})


@mcp.tool()
async def split_audio(time: float | None = None, clip: str | None = None) -> dict:
    """Split audio at `time` (default: the playhead): just `clip` if given, otherwise every clip under that time.
    The left part keeps the fade-in, the right part the fade-out."""
    return await acall("split_audio", {"time": time, "clip": clip})


@mcp.tool()
async def crossfade_sound(clip: str, with_clip: str = "next", length: float | None = None, remove: bool = False) -> dict:
    """Cross one audio clip into the clip that meets it on its track (ids from get_project's audio_tracks): `with_clip`
    "next" (the clip after it, the default) or "previous" (the one before). They overlap by `length` seconds (default 1),
    the first fading out as the second fades in, each with an even-power fade so the sound keeps its loudness. The overlap
    comes from the sound each clip has past the cut, half from each when both have it; with none, each fades at the cut
    instead (the answer says so). `remove` takes a crossfade off, back to a plain cut in the middle of the overlap.
    Edit lists (OTIO) keep it as a transition."""
    return await acall("crossfade_sound", {"clip": clip, "with": with_clip, "length": length, "remove": remove or None})


@mcp.tool()
async def delete_audio_clip(clip: str) -> dict:
    """Delete one audio clip."""
    return await acall("delete_audio_clip", {"clip": clip})


@mcp.tool()
async def set_audio_track(track: str, name: str | None = None, volume: float | None = None,
                          muted: bool | None = None, duck: bool | None = None, delete: bool = False,
                          pan: float | None = None, solo: bool | None = None) -> dict:
    """Rename an audio track, set its volume (0-1) or mute it, or delete it with all its clips. duck true makes it
    dip under voices: while a video clip's own sound is loud (someone talking) the track eases down, and back up
    after, as music under a talking head should. pan puts it left or right: -100 all left, 100 all right, 0 the
    middle (a video clip's own sound takes "apan", the same, keyable, through update_layer). solo true makes the
    preview play only soloed tracks and clips (exports still take every unmuted track)."""
    return await acall("set_audio_track", {"track": track, "name": name, "volume": volume, "muted": muted, "duck": duck,
                                           "delete": delete or None, "pan": pan, "solo": solo})


@mcp.tool()
async def insert_time(at: float, seconds: float) -> dict:
    """Open a gap in the timeline to make room for a new section: every keyframe, layer start/end and marker at or after
    `at` moves `seconds` later, and the duration grows by `seconds`. Layers that span `at` hold their values through the gap."""
    return await acall("insert_time", {"at": at, "seconds": seconds})


# ---------- the ink pad: hand-drawn lines, marks, blobs, networks and handwriting ----------
# Inkline is the default look: Ink lines on a paper or clay setting, widths given at 1080 and scaled to the canvas,
# every line drawn on calmly (sineInOut), lines never boil, blobs breathe, and lines leave by being erased along
# their own path, never undrawn. Colours take the palette's names (Ink, Paper, Chalk, Clay, Oat, Ember, Volt, Tide,
# Lilac, Night) or any CSS colour.
@mcp.tool()
async def draw(strokes: list | None = None, doodle: str | None = None, box: list[float] | None = None,
               color: str = "Ink", width: float | None = None, style: Literal["inkline", "free"] = "inkline",
               closed: bool = False, fill: str | None = None, ink: float | None = None, boil: bool | None = None,
               uneven: float = 0.6, smooth: float | None = None, at_time: float | str | None = None,
               seconds: float | None = None, ease: str | None = None, draw_on: bool = True,
               join: str | None = None, erase_at: float | str | None = None, erase_seconds: float = 0.6,
               name: str | None = None, seed: int | None = None) -> dict:
    """Draw a hand-drawn line drawing that draws itself on. Either give `strokes` (a list of strokes, each a list
    of [x, y] points, or {"points": [...], "closed": true, "corners": [indices] | true}) or a ready `doodle` (call
    drawing_pad for the names: bulb, face, heart, star, sparkle, arrow, check, cross, cloud, bubble, eye, sprout,
    sun, house, search, envelope, pencil, peaks, waves, leaf, infinity, question, smile, spiral, clock).
    With `box` [centre x, centre y, width, height] in canvas pixels, stroke points are 0 to 100 inside that box;
    without it they are canvas pixels. Points are joined by smooth curves; a point listed in corners stays sharp.
    `uneven` (0 to 2) nudges each point a little so the line never looks geometric. `width` is at 1080 and scaled to
    the canvas (Inkline drawings: 9 to 12); with style "free" it is in canvas pixels. `ink` (0 to 100) makes it a
    brush pen, fine where it lands and lifts. The drawing draws on from at_time (seconds or "bar:beat", default the
    playhead) over `seconds` (default 1.4). `join` adds the strokes to an existing drawing layer. `erase_at` erases
    it along its own path from that time."""
    return await acall("draw", {"strokes": strokes, "doodle": doodle, "box": box, "color": color, "width": width,
                                "style": style, "closed": closed, "fill": fill, "ink": ink, "boil": boil,
                                "uneven": uneven, "smooth": smooth, "at_time": at_time, "seconds": seconds,
                                "ease": ease, "draw_on": draw_on, "join": join, "erase_at": erase_at,
                                "erase_seconds": erase_seconds, "name": name, "seed": seed})


@mcp.tool()
async def draw_mark(kind: Literal["loop", "underline", "arrow", "check", "cross"] = "loop", around: str | None = None,
                    box: list[float] | None = None, start: list[float] | None = None, end: list[float] | None = None,
                    color: str = "Ink", width: float | None = None, at_time: float | str | None = None,
                    seconds: float | None = None, erase_at: float | str | None = None, erase_seconds: float = 0.6,
                    name: str | None = None, seed: int | None = None) -> dict:
    """A pen mark that draws itself on: a loose loop round something (running 15 to 35 degrees past where it
    started, never a true ellipse), an underline with a slight sag, an arrow, a tick or a cross. Say where with
    `around` (a layer id or name: the mark fits its bounds), `box` [centre x, centre y, width, height], or for an
    underline or arrow `start` and `end` points [x, y]. Calm timings: loop 0.85 s, underline 0.6 s, arrow 0.7 s.
    `erase_at` erases it along its own path from that time."""
    return await acall("draw_mark", {"kind": kind, "around": around, "box": box, "from": start, "to": end,
                                     "color": color, "width": width, "at_time": at_time, "seconds": seconds,
                                     "erase_at": erase_at, "erase_seconds": erase_seconds, "name": name, "seed": seed})


@mcp.tool()
async def draw_blob(box: list[float] | None = None, color: str = "Clay", wobble: float | None = None,
                    points: int | None = None, breathe: bool = True, boil: float | None = None,
                    at_time: float | str | None = None, iris: bool = False, grow_at: float | str | None = None,
                    behind: bool = False, name: str | None = None, seed: int | None = None) -> dict:
    """A soft hand-cut blob that breathes (its outline morphs slowly across the scene). `box` is [centre x,
    centre y, width, height] (default: centred, about 60% of the short side). `wobble` 25 to 40 suits Inkline.
    `iris` opens it from nothing (height keyed from 0 over 1.2 s, expoInOut), as in the lens setting. `grow_at`
    makes it grow to fill the frame from that time (scale 1 to 4 over 0.8 s, expoInOut): the hand-drawn transition.
    `behind` puts it at the back of the scene."""
    return await acall("draw_blob", {"box": box, "color": color, "wobble": wobble, "points": points,
                                     "breathe": breathe, "boil": boil, "at_time": at_time, "iris": iris,
                                     "grow_at": grow_at, "behind": behind, "name": name, "seed": seed})


@mcp.tool()
async def draw_network(nodes: list[list[float]], links: list[list[int]] | None = None, color: str = "Ink",
                       node_color: str | None = None, node_size: float | None = None, width: float | None = None,
                       ink: float | None = None, at_time: float | str | None = None, seconds: float | None = None,
                       name: str | None = None, seed: int | None = None) -> dict:
    """A hand-drawn network: the lines draw on first, then the nodes pop in one after another, 60 ms apart.
    `nodes` are [x, y] canvas points; `links` are [a, b] pairs of node indices (default: each node joined to the
    one before it). `node_size` is at 1080 (default 12)."""
    return await acall("draw_network", {"nodes": nodes, "links": links, "color": color, "node_color": node_color,
                                        "node_size": node_size, "width": width, "ink": ink, "at_time": at_time,
                                        "seconds": seconds, "name": name, "seed": seed})


@mcp.tool()
async def write_by_hand(text: str, x: float | None = None, y: float | None = None, size: float | None = None,
                        color: str = "Ink", at_time: float | str | None = None, seconds: float | None = None,
                        rotate: float | None = None, font: str | None = None, name: str | None = None) -> dict:
    """Handwriting that writes itself on, letter by letter: Caveat 700 by default, tilted a few degrees
    (-4 to 4, or give `rotate`), at least 70 px at 1080 (`size` is at 1080 and scaled). x, y is its centre."""
    return await acall("write_by_hand", {"text": text, "x": x, "y": y, "size": size, "color": color,
                                         "at_time": at_time, "seconds": seconds, "rotate": rotate, "font": font,
                                         "name": name})


@mcp.tool()
async def inkline_setting(kind: Literal["clay", "paper", "chalk", "lilac", "lens"] = "clay",
                          at_time: float | str | None = None, seed: int | None = None) -> dict:
    """Put the scene on a hand-drawn setting, replacing any earlier one: clay (a Clay blob on Oat), paper (a Clay
    blob on Paper), chalk (a Chalk blob on Tide), lilac (a Chalk blob on Lilac), or lens (Night with Chalk specks,
    an Oat blob irising open with Clay inside). The setting's layers go to the back."""
    return await acall("inkline_setting", {"kind": kind, "at_time": at_time, "seed": seed})


@mcp.tool()
async def erase_drawing(layer: str, at_time: float | str | None = None, seconds: float = 0.6) -> dict:
    """Erase a drawn line or mark along its own pen path, from at_time (default the playhead) over `seconds`
    (0.5 to 0.7 suits Inkline). Lines leave this way rather than being undrawn."""
    return await acall("erase_drawing", {"id": layer, "at_time": at_time, "seconds": seconds})


@mcp.tool()
async def drawing_pad(open: bool | None = None,
                      tool: Literal["pen", "shape", "blob", "mark", "net", "write", "doodle", "erase"] | None = None,
                      style: Literal["inkline", "free"] | None = None, color: str | None = None,
                      width: float | None = None, smooth: float | None = None,
                      pace: Literal["calm", "hand"] | None = None, mark: str | None = None, doodle: str | None = None,
                      size: float | None = None, wobble: float | None = None, node: float | None = None,
                      join: bool | None = None, ink: bool | None = None, boil: bool | None = None,
                      breathe: bool | None = None) -> dict:
    """Open or close the ink pad in the window, pick its tool and set the pen, so the person can carry on drawing
    from where you leave it. With no arguments it changes nothing and returns the pen's settings, the tools, the
    marks, the doodles, the settings and the palette."""
    args = {k: v for k, v in {"open": open, "tool": tool, "style": style, "color": color, "width": width,
                               "smooth": smooth, "pace": pace, "mark": mark, "doodle": doodle, "size": size,
                               "wobble": wobble, "node": node, "join": join, "ink": ink, "boil": boil,
                               "breathe": breathe}.items() if v is not None}
    return await acall("drawing_pad", args)


@mcp.tool()
async def pen_path(points: list | None = None, closed: bool = False, smooth: bool = False,
                   subpaths: list[dict] | None = None, fill: str | None = None, filled: bool | None = None,
                   stroke: str | None = None, width: float | None = None, name: str | None = None) -> dict:
    """Draw a precise shape or line with the pen, point by point, in canvas pixels. POINTS is a list of [x, y], or of
    {x, y, in: [x, y], out: [x, y]} to give a point its curve handles (a handle on its point, or none, is a corner).
    SMOOTH=True rounds every point into a curve through its neighbours. CLOSED joins the last point to the first and
    fills the shape (FILLED overrides). SUBPATHS draws several in one layer: [{points, closed, smooth}]. A closed
    shape gets FILL and no outline unless WIDTH is set; an open line gets a STROKE of WIDTH px. It is a path layer:
    update_layer, apply_preset ("Draw on") and the rest work on it."""
    args = {"points": points, "closed": closed, "smooth": smooth, "subpaths": subpaths, "fill": fill, "filled": filled,
            "stroke": stroke, "width": width, "name": name}
    return await acall("pen_path", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def get_path_points(layer: str) -> dict:
    """The points of a pen shape or drawn line (a path layer), as subpaths of {x, y, in, out} in canvas pixels at the
    playhead: in and out are the curve handles. Edit them and give them back with set_path_points."""
    return await acall("get_path_points", {"id": layer})


@mcp.tool()
async def set_path_points(layer: str, subpaths: list[dict], at_time: float | None = None) -> dict:
    """Replace the points of a path layer: SUBPATHS is [{closed, smooth, points: [[x, y] or {x, y, in, out}]}] in
    canvas pixels, as get_path_points gives them. The layer's box is fitted round the new line. With `at_time`, or on
    a line whose shape is already keyed, the points become a key at that time instead, so the line changes shape
    into them (morphing), even to a different number of points."""
    a: dict = {"id": layer, "subpaths": subpaths}
    if at_time is not None:
        a["at"] = at_time
    return await acall("set_path_points", a)


@mcp.tool()
async def morph_path(layer: str, into: str, at_time: float | None = None, duration: float = 1, ease: str = "easeInOut",
                     hide_target: bool = True) -> dict:
    """Shape morphing: the drawn line or pen shape LAYER changes into INTO's shape, keyed from its own shape at
    `at_time` (the playhead if left out) to INTO's, as seen from where LAYER is, `duration` seconds later; its fill,
    stroke and stroke width blend too. The two may have different numbers of points or pieces. INTO is hidden unless
    hide_target is false. To shape the keys by hand instead, use set_path_points with at_time."""
    a: dict = {"layer": layer, "into": into, "duration": duration, "ease": ease, "hide_target": hide_target}
    if at_time is not None:
        a["at"] = at_time
    return await acall("morph_path", a)


@mcp.tool()
async def export_svg(path: str, layers: list[str] | None = None, at_time: float | str | None = None,
                     transparent: bool = False) -> dict:
    """Export the canvas (or just LAYERS, ids or names, cropped round them) as an SVG file at PATH, at AT_TIME
    (default: the playhead). Shapes, drawn lines, pen shapes, text, gradients and frames come out as vectors;
    3D, footage, pictures, effects and grades come out as pictures of those layers. TRANSPARENT leaves out the
    background. Adjustment layers are left out."""
    out = await acall("export_svg", {"layers": layers, "time": at_time, "transparent": transparent}, timeout=120)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".svg"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "riptide.svg")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "w", encoding="utf-8") as f:
        f.write(out["svg"])
    return {"file": os.path.abspath(target), "bytes": len(out["svg"].encode()), "vectors": out["vectors"],
            "pictures": out["pictures"], "left_out": out["left_out"]}


@mcp.tool()
async def shape_blob(layer: str, pushes: list[dict] | None = None, at_time: float | str | None = None,
                     keyframe: bool = False, reset: bool = False, form: list[float] | None = None) -> dict:
    """Shape a blob layer by hand, for morphs and transitions. PUSHES is a list of {angle, out, spread}: push the
    outline OUT pixels outwards (negative pulls it in) at ANGLE degrees in the blob's own frame (0 right, 90 down),
    over SPREAD degrees of the outline (default 45). RESET makes it round first. FORM sets all 72 outline points
    instead: 144 numbers, an x and a y offset for each point as parts of the width and height. KEYFRAME keys the
    shape at AT_TIME (default the playhead); once the shape has keys, every change keys it, and the blob morphs from
    one keyed shape to the next. See it with see_frames."""
    a = {"layer": layer, "pushes": pushes, "at_time": at_time, "keyframe": keyframe or None, "reset": reset or None,
         "form": form}
    return await acall("shape_blob", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def add_screen(size: str = "phone", w: int | None = None, h: int | None = None, name: str | None = None,
                     fill: str | None = None, radius: float | None = None, x: float | None = None,
                     y: float | None = None, fill_opacity: float | None = None, center: str | None = None,
                     font: str | None = None, text_align: str | None = None) -> dict:
    """Add a screen to design an app or site on: a frame on its own, laid out in a row beside the other screens
    (the canvas grows to fit). SIZE is phone (393x852), phonel (430x932), tablet (834x1194), laptop (1280x832),
    desktop (1440x1024) or watch (205x251), or give W and H. X, Y place its top left corner. The first screen is
    where the prototype starts. Put layers in with move_into_screen. FILL_OPACITY (0 to 100) lets the background
    show through; CENTER (none, x, y or both) keeps what is on it in its middle; FONT and TEXT_ALIGN (left, center,
    right) are what text put on it takes. Change them later with style_screen."""
    a = {"size": size, "w": w, "h": h, "name": name, "fill": fill, "radius": radius, "x": x, "y": y,
         "fill_opacity": fill_opacity, "center": center, "font": font, "text_align": text_align}
    return await acall("add_screen", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def style_screen(screen: str, font: str | None = None, text_align: str | None = None,
                       center: str | None = None, fill: str | None = None,
                       fill_opacity: float | None = None) -> dict:
    """Set the look of SCREEN (id or name). FONT and TEXT_ALIGN (left, center, right, justify) change all the text on it,
    and new text put on it takes them. CENTER is none, x (across), y (up and down) or both: what is on the screen
    stays in its middle as one block (with an auto layout, along the layout). FILL is its background colour
    (#rrggbb, or "" for none) and FILL_OPACITY (0 to 100) how solid it is: below 100 the background shows through,
    also in save_screen_png. See the result with save_screen_png or see_frames."""
    a = {"screen": screen, "font": font, "text_align": text_align, "center": center, "fill": fill,
         "fill_opacity": fill_opacity}
    return await acall("style_screen", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def save_screen_png(screen: str, scale: float = 1) -> Image:
    """SCREEN (id or name) alone as a PNG at SCALE (0.25 to 4). A see-through background stays see-through."""
    return png((await acall("save_screen_png", {"screen": screen, "scale": scale}))["png"])


@mcp.tool()
async def make_collage(letter: str = "R", line1: str = "VECTOR", line2: str = "TO", width: int = 1280,
                       height: int = 600, seed: int = 7, animate: bool = True, paper: str | None = None,
                       map: str | None = None, letter_color: str | None = None, type: str | None = None,
                       blue: str | None = None, yellow: str | None = None, green: str | None = None) -> dict:
    """Start a new project with collage art: a white sheet with a faint street map printed over it, one huge
    LETTER, LINE1 in heavy wide capitals across the middle (white where it crosses the letter), LINE2 low down cut by
    the edge, felt marker strokes (dashes, a thick bar, a closed shape with round dots at its corners, an arrow that
    curves round), a fine black line and panes of frosted glass, stacked, that blur what is under them. Colours are
    #rrggbb: PAPER, MAP, LETTER_COLOR, TYPE (the words) and the markers BLUE, YELLOW, GREEN. SEED changes the map and
    the hand. With ANIMATE the strokes draw on and the glass slides in over five seconds. Everything is ordinary
    layers: paths with Marker %, rectangles with Frosted glass (frost, frostTint, frostEdge)."""
    a = {"letter": letter, "line1": line1, "line2": line2, "width": width, "height": height, "seed": seed,
         "animate": animate, "paper": paper, "map": map, "letterColor": letter_color, "type": type, "blue": blue,
         "yellow": yellow, "green": green}
    return await acall("make_collage", {k: v for k, v in a.items() if v is not None}, timeout=120)


@mcp.tool()
async def list_screens() -> dict:
    """Every screen in reading order, with its box, its layers and their prototype interactions, plus the start
    screen and interactions on layers that are not in a screen."""
    return await acall("list_screens")


@mcp.tool()
async def move_into_screen(layers: list[str], screen: str | None = None) -> dict:
    """Put LAYERS (ids or names) into SCREEN (id or name), where they show now, or take them out of their screens
    when SCREEN is left out. Groups cannot go into a screen."""
    a = {"layers": layers}
    if screen is not None:
        a["screen"] = screen
    return await acall("move_into_screen", a)


@mcp.tool()
async def add_interaction(layer: str, on: str = "tap", then: str | None = None, to: str | None = None,
                          url: str | None = None, transition: str | None = None, direction: str | None = None,
                          ms: int | None = None, wait: int | None = None) -> dict:
    """Make LAYER (id or name) do something in the prototype. ON is tap, hover (while the pointer is over it) or
    after (after WAIT ms on its screen). THEN is go (to the screen TO, id or name), back, or link (opens URL, https,
    http or mailto). TRANSITION is instant, dissolve, smart (layers with the same name on both screens move,
    size, fade and change colour between them; the rest fade), slide (slide in), push or out (slide out); DIRECTION is left,
    right, up or down, the way the new screen moves; MS is its length (default 300). See it with present in the editor
    (Shift+Enter)."""
    a = {"layer": layer, "on": on, "then": then, "to": to, "url": url, "transition": transition,
         "direction": direction, "ms": ms, "wait": wait}
    return await acall("add_interaction", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def clear_interactions(layer: str) -> dict:
    """Remove every prototype interaction from LAYER (id or name)."""
    return await acall("clear_interactions", {"layer": layer})


@mcp.tool()
async def set_start_screen(screen: str) -> dict:
    """Make SCREEN (id or name) the one the prototype starts on."""
    return await acall("set_start_screen", {"screen": screen})


@mcp.tool()
async def css_of(layers: list[str]) -> dict:
    """CSS for LAYERS (ids or names): size, fill, gradient, corners, border, shadow, blur, type and flex layout.
    A screen gives the CSS of everything in it, placed where it sits."""
    return await acall("css_of", {"layers": layers})


# ---------- the cutting room: editing footage as an editor does ----------
# A clip is a video (or image) layer; times are seconds on the timeline (or "bar:beat" with a tempo) unless a tool
# says a time is in the clip's own file. get_timeline shows the cut; see_frames and check_edit review it; render_video
# makes the finished file.
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif"}
VIDEO_TYPES = {".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
               ".mkv": "video/x-matroska", ".ogv": "video/ogg",
               # camera and broadcast footage, converted on the way in when the editor cannot play it
               ".mxf": "application/mxf", ".mts": "video/mp2t", ".m2ts": "video/mp2t", ".avi": "video/x-msvideo",
               ".dv": "video/dv", ".mpg": "video/mpeg", ".mpeg": "video/mpeg", ".vob": "video/mpeg",
               ".wmv": "video/x-ms-wmv", ".flv": "video/x-flv", ".3gp": "video/3gpp", ".mod": "video/mpeg"}


def upload(path: str, name: str, timeout: float = 600) -> str:
    """Send the file at PATH to the Riptide server, which keeps it for the editor to fetch; its address there."""
    try:
        with open(path, "rb") as f:
            # its length given, so the file goes in one piece (not every server takes a chunked upload)
            req = urllib.request.Request(f"{RIPTIDE}/api/live/media?name={urllib.parse.quote(name)}", data=f, method="POST",
                                         headers={**headers(), "Content-Type": "application/octet-stream",
                                                  "Content-Length": str(os.path.getsize(path))})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read())["url"]
    except urllib.error.HTTPError as e:
        refused(e)
        raise RiptideError(f"The Riptide server would not take the file ({e.code}): is it an older Riptide? Update it.") from None
    except urllib.error.URLError:
        raise RiptideError(f"Cannot reach the Riptide server at {RIPTIDE}. Start it with: .venv/bin/python server.py") from None


MEDIA_TYPES = {**VIDEO_TYPES, ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
               ".gif": "image/gif", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac",
               ".flac": "audio/flac", ".ogg": "audio/ogg", ".aif": "audio/aiff", ".aiff": "audio/aiff"}


def _named_media(text: str, kind: str) -> list[str]:
    """The files a timeline names: an OTIO file's target_url entries, an .fcpxml file's media sources, an interchange
    .xml file's file names and paths, an edit list's clip and file notes."""
    names: list[str] = []
    if kind in ("fcpxml", "xml"):
        names += re.findall(r'<media-rep[^>]*\bsrc="([^"]+)"', text) + re.findall(r'<asset[^>]*\bsrc="([^"]+)"', text)
        names += [html.unescape(n) for n in re.findall(r"<pathurl>([^<]+)</pathurl>", text)]
        names = [html.unescape(n) for n in names]
    elif kind == "otio":
        def walk(o):
            if isinstance(o, dict):
                if isinstance(o.get("target_url"), str):
                    names.append(o["target_url"])
                for v in o.values():
                    walk(v)
            elif isinstance(o, list):
                for v in o:
                    walk(v)
        try:
            walk(json.loads(text))
        except ValueError:
            raise RiptideError("That .otio file is not valid JSON") from None
    else:
        for line in text.splitlines():
            m = re.match(r"^\*\s*(?:FROM|TO|SOURCE)\s+(?:CLIP\s+NAME|CLIP|FILE)\s*:\s*(.+)$", line.strip(), re.I)
            if m:
                names.append(m.group(1).strip())
    return list(dict.fromkeys(names))


def _find_media(name: str, folders: list[str]) -> str | None:
    """A file a timeline names, on this computer: where it says, else by its name (or its name without the
    extension, for an edit list's clip names) in the timeline's folder and the folders given."""
    raw = urllib.parse.unquote(re.sub(r"^file://[^/]*", "", name))
    if os.path.isabs(raw) and os.path.isfile(raw):
        return raw
    want = os.path.basename(raw.replace("\\", "/")).lower()
    stem = os.path.splitext(want)[0]
    for folder in folders:
        try:
            entries = os.listdir(folder)
        except OSError:
            continue
        for e in entries:
            if e.lower() == want and os.path.isfile(os.path.join(folder, e)):
                return os.path.join(folder, e)
        for e in entries:
            if os.path.splitext(e)[0].lower() == stem and os.path.splitext(e)[1].lower() in MEDIA_TYPES:
                return os.path.join(folder, e)
    return None


@mcp.tool()
async def export_timeline(path: str, format: Literal["otio", "edl", "fcpxml", "xml"] = "otio") -> dict:
    """Write the cut to a file another editor opens. "otio" (OpenTimelineIO, read by most editors and pipelines):
    every picture and sound track, clips with their files, trims, speed, markers; layers that are Riptide's own (text,
    shapes, 3D worlds) go in as named stand-ins with no file, so their place is kept. "edl" (a CMX 3600 edit list, read
    by every editor): one picture track, the clip on top at each moment, with speed changes and dissolves. "fcpxml"
    (an .fcpxml file) and "xml" (an interchange .xml, xmeml version 4): every picture and sound track, clips with
    their files, trims and markers; layers with no file of their own are left out and speed changes are not carried.
    Media is named by file name: keep the files beside the timeline, or point the other editor at their folder."""
    out = await acall("export_timeline", {"format": format}, timeout=60)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith("." + format):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "riptide." + format)
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "w", encoding="utf-8", newline="") as f:
        f.write(out["text"])
    keep = {k: out[k] for k in ("clips", "tracks", "stand_ins", "events", "left_out", "fps") if k in out}
    return {"file": os.path.abspath(target), **keep}


@mcp.tool()
async def import_timeline(path: str, media_folder: str | None = None, fps: float | None = None) -> dict:
    """Bring another editor's cut into the open project: an .otio (OpenTimelineIO) file, an .fcpxml file, an
    interchange .xml (xmeml) file or an .edl (CMX 3600). Each
    clip becomes a layer at its time, trimmed as it was, with its speed and dissolves; sound tracks become audio
    tracks; markers come too. The files it names are found where it says, or by name in its own folder and in
    MEDIA_FOLDER, and brought into the project; a clip whose file is not found gets a grey stand-in named
    "Missing: <file>" in its place. An edit list does not say its frame rate: give FPS when it is not 24, 25 or 30
    (Riptide guesses from its timecodes). Returns what was placed and what is missing."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    low = p.lower()
    kind = "edl" if low.endswith(".edl") else "fcpxml" if low.endswith(".fcpxml") else "xml" if low.endswith(".xml") else "otio"
    with open(p, encoding="utf-8", errors="replace") as f:
        text = f.read()
    folders = [os.path.dirname(p)] + ([os.path.abspath(os.path.expanduser(media_folder))] if media_folder else [])
    must_pick()
    media, sent = [], set()
    for name in _named_media(text, kind):
        found = _find_media(name, folders)
        ext = os.path.splitext(found or "")[1].lower()
        if not found or found in sent or ext not in MEDIA_TYPES or os.path.getsize(found) > 500e6:
            continue
        sent.add(found)
        url = await anyio.to_thread.run_sync(lambda f=found: upload(f, os.path.basename(f)))
        media.append({"name": os.path.basename(found), "url": url, "type": MEDIA_TYPES[ext]})
    return await acall("import_timeline", {"text": text, "name": os.path.basename(p), "media": media, "fps": fps},
                       timeout=900)


@mcp.tool()
async def paint_pixels(layer: str, steps: list[dict]) -> dict:
    """Paint on a picture layer's own pixels, in order, in the picture's own pixel units (0,0 its top left; its size
    is in the answer). Each step is one of:
      {"do": "brush", "points": [[x, y], ...], "color": "#rrggbb", "size": px, "hardness": 0-100, "opacity": 0-100}
        (a point may be [x, y, pressure], pressure 0 to 1 as a pen pressed: the line is that much of size there, a
        tenth at the lightest, so a stroke can taper and swell; brush and erase take it; "sym": {"kind": "x" | "y" |
        "xy" | "radial", "at": [x, y] the middle, "n": sides for radial} paints its mirror copies too; "tip": "round" |
        "pencil" | "chalk" (both over a paper grain) | "spray" (a mist of dots) | "marker" (a 45 degree chisel));
      {"do": "erase", "points", "size", "hardness", "opacity"};
      {"do": "patch", "from": [dx, dy]}: the patch tool: what is selected filled with the picture DX, DY away, its
        texture kept and its light and colour matched to what is round the selection (select first);
      {"do": "bgerase", "points", "size", "hardness", "tolerance" (0-100), "sample": "once" (the colour under the
        first point) | "move" (whatever is under the brush's middle as it goes), "join": "joined" (only where it
        touches the middle) | "any"}: a background eraser, taking only that colour, part-background pixels kept
        with the background's colour taken out of them;
      {"do": "liquify", "mode": "push" (along the points) | "pucker" | "bloat" | "twirl", "points", "size", "strength":
        1-100} (the pixels under the brush moved as on wet paint; repeat a point to keep pulling there);
      {"do": "clone", "points", "from": [dx, dy], "size", "hardness", "opacity"} (copies the pixels from [dx, dy] away
        onto the stroke); {"do": "heal", same as clone} (copies, then takes on the light and colour round the stroke, to
        take out a spot, a crease or a mark); {"do": "tone", "mode": "dodge" (lighten) | "burn" (darken) | "saturate"
        (more colour) | "desaturate" (less colour) | "colour" (paints "color" in at the same lightness, the shading
        kept) | "original" (paints back the picture as it was before any painting), "points", "size", "strength",
        "color" (for colour)}; {"do": "mixer", "points", "size", "color", "wet": 0-100 (how much of the paint already there the brush picks up), "load": 0-100 (how much paint it holds, so how far it goes)} paints mixing with what is there, as a loaded brush through wet paint (dry and full paints solid, no load only smears); {"do": "focus", "mode": "blur" | "sharpen" | "smudge"
        (drags the colour where the stroke starts along it, as a finger through wet paint; strength: how far it
        carries), "points", "size", "strength"};
      {"do": "bucket", "at": [x, y], "color", "tolerance": 0-100, "all": false (true: every pixel of that colour)};
      {"do": "gradient", "a": [x, y], "b": [x, y], "color", "color2" (leave out to fade to clear), "kind": "linear" |
        "radial" (round, from a out to b), "opacity"} (inside the selection when there is one);
      {"do": "select", "kind": "rect" | "ellipse" (with "box": [x0, y0, x1, y1]) | "lasso" (with "points") | "magnetic"
        (with "points": a rough outline near the thing's edge, laid onto the picture's edges; "reach" how far in pixels
        each point may move to an edge, 6 unless given) | "wand"
        (with "at" and "tolerance") | "subject" (with "box": a loose box round a person or thing; its outline is
        found) | "range" (every pixel of chosen colours anywhere, softly: "range": "sampled" (with "at": [[x, y], ...]
        points to take colours from, or "colors": ["#rrggbb", ...]) | "reds" | "yellows" | "greens" | "cyans" | "blues"
        | "magentas" | "skin" | "highlights" | "midtones" | "shadows" | "focus" (the sharp parts of a photo, from how blurred each edge is), "fuzz": 0-100, 40 by default, how far it reaches; for focus, how soft a part may be and still count),
        "mode": "add" | "subtract" (to change the selection there is), "invert": true, "feather": px};
      {"do": "refine", "smooth": px (rounds a jagged edge), "edge": px (fits the edge to the picture's own edges within
        that distance, for hair and fur), "shift": px (moves the edge out, or in when below 0), "contrast": 0-100
        (hardens a soft edge), "feather": px} (the selection's edge, refined in that order);
      {"do": "fill", "color", "opacity"} (inside the selection, or the whole picture); {"do": "clear"} (what is
      selected); {"do": "fill_around"} (take out what is selected, a person, a sign, a wire, and rebuild it from what
      is round it; the answer's "filled" gives the box it worked in); {"do": "move_out", "by": [dx, dy], "name"} lifts
      what is selected onto a new layer moved by that many of the picture's pixels, and fills where it was from round it
      (the answer's "new_layer" is it); {"do": "invert"}; {"do": "deselect"}; {"do": "copy_to_layer", "name"} (what is selected, or the whole
      picture, onto a new layer above in the same place); {"do": "save_selection", "name"} (keep what is selected
      under a name), {"do": "load_selection", "name", "mode": new|add|subtract|intersect} (bring it back, alone, with
      what is selected, taken from it, or only where both are), {"do": "forget_selection", "name"}; the answer's
      "saved_selections" lists the names kept; {"do": "fill_with_picture", "picture_file": path} (or "picture" as
      base64) puts a picture made elsewhere into what is selected, covering its box ("fit": "stretch" stretches it);
      {"do": "fill_from_words", "prompt"} fills it from a picture maker plugged into the editor (Riptide makes none);
      {"do": "redeye", "at": [x, y], "size": 40, "darken": 50} finds the flash-red pupil round at (size: a circle that
      takes in the whole eye) and puts it back to dark, the light caught in the eye kept; red that runs on past twice
      the circle (lips, clothes) is refused.
    Brush, clone, heal, tone and focus steps take "band": "tone" or "texture" (and "band_size", 1 to 60 px, default 6)
    to work on only the picture's broad colour and light, or only its fine detail, the other part left exactly as it
    was (frequency separation): soften the tone to even out blotches and keep the skin's texture, or clone texture.
    Brush, eraser and bucket stay inside the selection when there is one. Every step is kept as the picture's paint,
    so undo takes it back and the file itself is never changed. A layer that is not a picture: rasterize_layer first."""
    for st in steps or []:
        if isinstance(st, dict) and st.get("picture_file"):
            with open(os.path.expanduser(st.pop("picture_file")), "rb") as f:
                st["picture"] = base64.b64encode(f.read()).decode()
    return await acall("paint_pixels", {"layer": layer, "steps": steps}, timeout=300)


@mcp.tool()
async def paint_mask(layer: str, steps: list[dict] | None = None, remove: bool = False) -> dict:
    """Paint a layer's mask: a picture of its own over the layer's box, white where the layer shows and black where
    it is hidden (grey in between). Works on any layer that draws (pictures, footage, text, shapes, 3D). Coordinates
    are the mask's own pixels, (0,0) the box's top left; its size is in the answer, with how much of the layer still
    shows. A new mask shows the whole layer. Steps, in order:
      {"do": "brush", "points": [[x, y], ...], "show": false (hide, the default) or true, "size": px, "hardness": 0-100,
        "opacity": 0-100}; {"do": "bucket", "at": [x, y], "show", "tolerance": 0-100};
      {"do": "gradient", "a": [x, y], "b": [x, y], "show", "kind": "linear" | "radial"} (hidden or shown at a, the
        other at b, fading between: a sky faded into a picture, a clip faded out to one side);
      {"do": "select", "kind": "rect" | "ellipse" (with "box": [x0, y0, x1, y1]) | "lasso" (with "points"), "mode":
        "add" | "subtract", "invert": true, "feather": px}; {"do": "fill", "show"} (inside the selection, or all of it);
      {"do": "clear"} (hide what is selected); {"do": "invert"}; {"do": "deselect"}.
    Every step is one step of undo; the layer itself never changes. remove=true takes the mask off."""
    return await acall("paint_mask", {"layer": layer, "steps": steps or [], "remove": remove}, timeout=300)


@mcp.tool()
async def quiet_frequencies(clip: str, start: float | None = None, end: float | None = None, low_hz: float | None = None,
                            high_hz: float | None = None, reduce_db: float = 24, clear: bool = False) -> dict:
    """Quiet one noise in a sound clip without touching the rest, as audio repair tools do with a frequency picture:
    the frequencies from LOW_HZ to HIGH_HZ, from START to END (seconds on the timeline), are turned down by REDUCE_DB
    (1 to 80; 12 softens, 24 hides, 48 removes), softly at the box's edges. A phone ringing at 1 to 2 kHz, a whistle,
    a chair creak. CLIP is the sound clip's id (get_project lists each track's clips). Each call adds a box; clear
    takes them all off. Heard in the preview and in exports."""
    a = {k: v for k, v in dict(clip=clip, start=start, end=end, low_hz=low_hz, high_hz=high_hz, reduce_db=reduce_db).items() if v is not None}
    if clear:
        a["clear"] = True
    return await acall("quiet_frequencies", a)


@mcp.tool()
async def pages(action: Literal["list", "open", "add", "duplicate", "rename", "delete", "copy_layers"] = "list",
                page: str | None = None, name: str | None = None, width: int | None = None, height: int | None = None,
                duration: float | None = None, background: str | None = None, layers: list[str | int] | None = None) -> dict:
    """Pages: several timelines or designs in one project, like an editor's sequences. Each page has its own layers,
    size, length, background, sound tracks and markers; media, sounds, colour constants and text styles are shared.
    Every other tool works on the open page. action: list; open (PAGE, by name, id or number); add a new empty page
    (NAME, WIDTH, HEIGHT, DURATION, BACKGROUND, each left out taken from the open page) and open it; duplicate the
    open page (NAME) and open the copy; rename PAGE (or the open one) to NAME; delete PAGE; copy_layers copies LAYERS
    (ids or names on the open page, a group with its layers) to PAGE, with new ids."""
    a = {k: v for k, v in dict(action=action, page=page, name=name, width=width, height=height, duration=duration,
                               background=background, layers=layers).items() if v is not None}
    return await acall("pages", a)


@mcp.tool()
async def list_colour_constants() -> dict:
    """The project's colour constants (named colours, like CSS's --accent), their value in each mode (Light and
    Dark, say) when there are modes, the mode the document shows, and the frames that show another."""
    return await acall("list_colour_constants", {})


@mcp.tool()
async def set_colour_constant(name: str, colour: str | None = None, mode: str | None = None, delete: bool = False) -> dict:
    """Make or change a colour constant (NAME, used as --name; COLOUR a hex such as #ff5c8a), in one MODE when the
    project has modes (left out, the first mode). Link any layer colour to it with update_layer, setting the colour to
    "var(--name)": it then follows the constant, and its mode. delete takes the constant away; colours linked to it
    keep the colour they had."""
    return await acall("set_colour_constant", {"name": name, "colour": colour, "mode": mode, "delete": delete})


@mcp.tool()
async def colour_modes(add: str | None = None, rename: str | None = None, to: str | None = None,
                       delete: str | None = None, show: str | None = None, layer: str | int | None = None) -> dict:
    """Modes for the colour constants, such as Light and Dark: each mode has its own value for every constant (a new
    mode starts with the first mode's). add a mode by name; rename one (to the new name); delete one (not the first);
    show a mode for the whole document, or, with LAYER (a frame or group), for that frame and everything in it
    (show "" makes the frame follow the document again)."""
    a = {k: v for k, v in {"add": add, "rename": rename, "to": to, "delete": delete, "layer": layer}.items() if v is not None}
    if show is not None:
        a["show"] = show
    return await acall("colour_modes", a)


@mcp.tool()
async def merge_exposures(layers: list[str | int]) -> dict:
    """Merge bracketed photos (picture layers of the same scene taken darker and brighter) into one that keeps the
    detail in the bright and the dark parts alike (exposure fusion, an HDR merge). Photos that moved a little are lined
    up first. The merged photo comes in as a new picture layer, HDR merge, above them (up to 3000 px on its long
    edge), and they are hidden. Returns the new layer's id and how far each photo was moved to line up."""
    return await acall("merge_exposures", {"layers": list(layers)}, timeout=300)


@mcp.tool()
async def focus_stack(layers: list[str | int]) -> dict:
    """Stack photos of the same subject focused at different depths (picture layers) into one sharp all the way through:
    each part is taken from the photo where it is sharpest, blended so no seams show, after lining them up. The result
    comes in as a new picture layer, Focus stack, above them, and they are hidden."""
    return await acall("focus_stack", {"layers": list(layers)}, timeout=300)


@mcp.tool()
async def stack_photos(layers: list[str | int], mode: Literal["median", "mean", "lighten", "darken"] = "median") -> dict:
    """Stack shots of one scene (picture layers, lined up first) into one: median takes out what moves (people
    walking through, cars, birds: each pixel from the shots that agree there), mean averages them (noise smoothed,
    water blurred), lighten keeps the brightest of each pixel (star trails, light painting), darken the darkest. The
    result comes in as a new picture layer above them, and they are hidden."""
    return await acall("stack_photos", {"layers": list(layers), "mode": mode}, timeout=300)


@mcp.tool()
async def long_exposure(clip: str, mode: Literal["mean", "lighten", "median", "darken"] = "mean",
                        start: float | None = None, end: float | None = None, frames: int | None = None) -> dict:
    """A still made from a clip's frames (CLIP by id or name; a still camera): mean is a long exposure (silky water,
    a crowd blurred), lighten draws moving lights as lines (light trails), median takes out what moves. START and
    END are timeline seconds inside the clip (all of it unless given); FRAMES 2 to 150 how many are read (every
    frame unless given, at most 150, 40 for median). It comes in as a new picture layer above the clip."""
    a: dict = {"clip": clip, "mode": mode}
    for k, v in (("start", start), ("end", end), ("frames", frames)):
        if v is not None:
            a[k] = v
    return await acall("long_exposure", a, timeout=300)


@mcp.tool()
async def panorama(layers: list[str | int], fov: float = 60, crop: bool = True) -> dict:
    """Stitch two or more overlapping photos (picture layers) into one wide panorama. fov is the camera's field of view
    across one photo in degrees (about 60 to 70 for a phone's main camera), used to bend the photos onto a cylinder so
    a turning camera's views line up; 0 stitches them flat (scans, or a flat thing photographed in parts). The photos
    are put in order by where they sit on the canvas, matched where their detail overlaps, evened out in brightness and
    blended with seams down the middle of each overlap. crop trims to the largest rectangle with no empty corners.
    The result comes in as a new picture layer, Panorama, fitted to the frame, and the photos are hidden. Returns
    each photo's place, the brightness changes and how well each overlap matched."""
    return await acall("panorama", {"layers": list(layers), "fov": fov, "crop": crop}, timeout=600)


@mcp.tool()
async def place_page(page: str, at: float | None = None, loop: str | None = None, background: str | None = None,
                     start_at: float | None = None) -> dict:
    """Place another page of the project in the open one as a layer (a nested sequence or composition): it shows that
    page as it plays, its sound included, and any edit made on that page shows wherever it is placed. at is when it
    starts on this page (the playhead if left out); loop is once (it ends with the page), hold (stays on its last frame
    as long as the layer lasts) or loop; background is clear (see through, the default) or show (the page's own);
    start_at is how far into the page it begins, in seconds. Move, size, fade, grade or keyframe it like any layer.
    A page can't be placed in itself or in a page it shows."""
    args = {"page": page}
    for k, v in (("at", at), ("loop", loop), ("background", background), ("start_at", start_at)):
        if v is not None:
            args[k] = v
    return await acall("place_page", args)


@mcp.tool()
async def displace(layer: str | int, map: str | int | None = None, x: float | None = None, y: float | None = None,
                   use: str | None = None, hide_map: bool = True) -> dict:
    """Push a layer's pixels about by another layer, the map (a displacement map): where the map is lighter than middle
    grey the picture moves one way, darker the other, by up to x pixels across and y down. use is rg (the map's red
    pushes across, its green down) or luma (its brightness pushes both). A noise picture or blurred pattern makes heat
    haze or water, words or a shape make embossed glass, a moving map makes ripples. Works on an adjustment layer to
    push everything under it. The map is hidden unless hide_map is false; map "none" turns it off. x and y can be
    keyframed afterwards as dmapX and dmapY."""
    args = {"layer": layer, "hide_map": hide_map}
    for k, v in (("map", map), ("x", x), ("y", y), ("use", use)):
        if v is not None:
            args[k] = v
    return await acall("displace", args)


@mcp.tool()
async def track_camera(clip: str | int | None = None, fov: float | str = "auto", start: float | None = None,
                       end: float | None = None) -> dict:
    """Work out the real camera's move in a video clip (3D camera tracking), so 3D layers put into the shot stay put
    in the scene. Makes a Camera layer keyed every frame and a few hidden Track point layers (small 3D balls) at
    features in the scene; put a 3D layer at a track point's place and it stays stuck there. fov is the lens's
    vertical field of view in degrees, or "auto" to find it. clip is the video layer (the one at the playhead if left
    out); start and end limit the stretch tracked, in seconds on the timeline. A camera that only turns on a tripod
    is found too. Needs texture that stays in view; takes a few seconds for a few seconds of clip."""
    args: dict = {"fov": fov}
    if clip is not None:
        args["clip"] = clip
    if start is not None:
        args["from"] = start
    if end is not None:
        args["to"] = end
    return await acall("track_camera", args, timeout=900)


@mcp.tool()
async def media_bins(action: str = "list", name: str | None = None, bin: str | None = None,
                     items: list[str] | None = None) -> dict:
    """Keep the Media panel in order with bins (folders). action: list (every bin and what is in it, and what is in
    none), add (a bin called name, with items moved into it if given), rename (bin to name), delete (bin; its media
    stays, in no bin) or move (items, by file name, into bin; bin "none" takes them out). Bins belong to the
    project, so every page sees the same ones."""
    args: dict = {"action": action}
    for k, v in (("name", name), ("bin", bin), ("items", items)):
        if v is not None:
            args[k] = v
    return await acall("media_bins", args)


@mcp.tool()
async def replace_sky(layer: str | int, sky: str = "blue", lighting: float = 50, feather: float = 1, follow_camera: bool = True) -> dict:
    """Give a photo (a picture layer) a new sky. The sky is found from the top of the picture (it needs open sky along
    its top edge), its border worked out pixel by pixel so branches and leaves keep their shape. sky is blue, golden,
    dusk, overcast or night (made here), or the name of a picture layer to use as the sky. It comes in as layers over
    the photo: Sky edge colours, New sky (move or scale it to frame the sky) and Sky mask. lighting (0 to 100) gives
    the photo some of the new sky's light (warmth, tint, exposure); feather softens the border in pixels.
    A video clip works too: its sky is found on every frame, the new sky goes over the clip and a silent copy showing
    only the ground over that; follow_camera moves the new sky as the camera pans and tilts."""
    return await acall("replace_sky", {"layer": layer, "sky": sky, "lighting": lighting, "feather": feather, "follow_camera": follow_camera}, timeout=300)


@mcp.tool()
async def slit_scan(layer: str | int, direction: str | None = None, spread: float | None = None, slices: int | None = None) -> dict:
    """Show each strip of the frame at a different moment of a layer (LAYER, an id or name). DIRECTION: off, down, up,
    right, left, out or in; SPREAD: seconds back at the far side (-30 to 30); SLICES: 2 to 90. Leave any out to keep it."""
    return await acall("slit_scan", {k: v for k, v in {"layer": layer, "direction": direction, "spread": spread, "slices": slices}.items() if v is not None})


@mcp.tool()
async def pixel_sort(layer: str | int, direction: str | None = None, by: str | None = None, from_: float | None = None, to: float | None = None, longest: float | None = None) -> dict:
    """Sort a layer's (LAYER, an id or name) pixels in streaks, the glitch look. DIRECTION: off, across, down,
    backwards or up; BY: brightness, hue or saturation; FROM_ and TO: only runs with brightness between these
    (0 to 100 %) move; LONGEST: the longest streak in px (0 for no limit). Leave any out to keep it."""
    return await acall("pixel_sort", {k: v for k, v in {"layer": layer, "direction": direction, "by": by, "from": from_, "to": to, "longest": longest}.items() if v is not None})


@mcp.tool()
async def shader_layer(layer: str | int | None = None, code: str | None = None, under: bool | None = None, knobs: list[float] | None = None, name: str | None = None) -> dict:
    """A layer drawn by a GLSL fragment shader (made if LAYER is left out). CODE: in the common mainImage form,
    `void mainImage(out vec4 fragColor, in vec2 fragCoord)` using iResolution, iTime, iFrame, iChannel0 and u1 to u4.
    UNDER: iChannel0 is the picture under the layer. KNOBS: up to four numbers for u1 to u4. A mistake comes back as
    error, with its line."""
    return await acall("shader_layer", {k: v for k, v in {"layer": layer, "code": code, "under": under, "knobs": knobs, "name": name}.items() if v is not None})


@mcp.tool()
async def midi_link(layer: str | int | None = None, prop: str | None = None, control: dict | None = None, from_: float | None = None, to: float | None = None,
                    clear: bool = False, list: bool = False) -> dict:
    """Link a MIDI controller's knob or pad to a layer's number (LAYER, an id or name; PROP, e.g. "scale"). CONTROL:
    {"knob": 0 to 127} or {"pad": 0 to 127}, with "channel" 1 to 16 (1 if left out). FROM_ and TO: the range it sweeps.
    CLEAR: let go of the link on PROP (or every link on the layer). LIST: the controllers plugged in."""
    return await acall("midi_link", {k: v for k, v in {"layer": layer, "prop": prop, "control": control, "from": from_, "to": to,
                                                        "clear": clear or None, "list": list or None}.items() if v is not None})


@mcp.tool()
async def perform(open: bool | None = None, blackout: bool | None = None, freeze: bool | None = None, record: bool | None = None, microphone: bool = False) -> dict:
    """The perform window: the picture alone for a second screen or projector. OPEN true opens it (the browser may
    want the person to open it from the palette), false closes it; BLACKOUT fades it to black or back; FREEZE holds
    the picture or lets it go. RECORD true records what the canvas shows, live (with the MICROPHONE if asked), and
    false stops and puts the recording in Media."""
    return await acall("perform", {k: v for k, v in {"open": open, "blackout": blackout, "freeze": freeze, "record": record, "microphone": microphone or None}.items() if v is not None})


@mcp.tool()
async def live_camera(layer: str | int | None = None, facing: str | None = None, mirror: bool | None = None, fit: str | None = None, still: bool = False, name: str | None = None) -> dict:
    """A layer showing the computer's camera live (made if LAYER is left out). FACING: front or back; MIRROR; FIT:
    fill or inside. STILL: keep the camera's frame of the moment as a picture layer over it."""
    return await acall("live_camera", {k: v for k, v in {"layer": layer, "facing": facing, "mirror": mirror, "fit": fit, "still": still or None, "name": name}.items() if v is not None})


@mcp.tool()
async def trace_picture(layer: str | int, colours: int | None = None, detail: float | None = None, corners: str | None = None, keep: bool = False) -> dict:
    """Trace a picture or clip layer (LAYER, an id or name; a clip at the playhead) into flat filled shapes, one per
    colour, in a group over it. COLOURS: 2 to 16 (6 if left out); DETAIL: 0 to 100 (50), more keeps small bits and
    tighter outlines; CORNERS: smooth or sharp. KEEP: leave the picture showing (it is hidden otherwise)."""
    return await acall("trace_picture", {k: v for k, v in {"layer": layer, "colours": colours, "detail": detail, "corners": corners, "keep": keep or None}.items() if v is not None})


@mcp.tool()
async def data_merge(csv: str | None = None, row: int | None = None, export: bool = False, done: bool = False, name: str | None = None,
                     path: str | None = None, sheet: str | None = None) -> dict:
    """Make the design again for each row of a spreadsheet. CSV: its text, a first row of column names (commas, tabs
    or semicolons); or PATH: a spreadsheet file on this computer (.csv, .tsv or an office workbook, .xlsx, whose
    SHEET is the one named, or the first with anything in it). Text layers with {{Column}} take that column, and a
    layer named like a column takes it whole (words, a project picture of that file name, or a #colour as its fill).
    ROW: the row to show, 1 the first under the names. EXPORT: save a picture of each row at the playhead in one zip.
    DONE: put every layer back as it was."""
    args = {"csv": csv, "row": row, "export": export or None, "done": done or None, "name": name, "sheet": sheet}
    if path:
        p = os.path.abspath(os.path.expanduser(path))
        if not os.path.isfile(p):
            raise RiptideError(f"No such file: {p}")
        args["name"] = name or os.path.basename(p)
        if p.lower().endswith(".xlsx"):
            must_pick()
            args["url"] = await anyio.to_thread.run_sync(lambda: upload(p, os.path.basename(p)))
        else:
            with open(p, encoding="utf-8-sig", errors="replace") as f:
                args["csv"] = f.read()
    return await acall("data_merge", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def chart_from_sheet(path: str, sheet: str | None = None) -> dict:
    """Make a chart layer from a spreadsheet file on this computer (.csv, .tsv or an office workbook, .xlsx): its
    first column gives the labels and its first column of numbers after that gives the values, with a % or a currency
    sign kept round each number. SHEET is the workbook's sheet to use (the first with anything in it if left out).
    Change it afterwards with chart."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if p.lower().endswith(".xlsx"):
        must_pick()
        url = await anyio.to_thread.run_sync(lambda: upload(p, os.path.basename(p)))
        return await acall("chart_from_sheet", {k: v for k, v in {"url": url, "name": os.path.basename(p), "sheet": sheet}.items() if v is not None})
    with open(p, encoding="utf-8-sig", errors="replace") as f:
        return await acall("chart_from_sheet", {"csv": f.read(), "name": os.path.basename(p)})


@mcp.tool()
async def hue_curves(layer: str | int, curve: str | None = None, points: list[list[float]] | None = None, reset: bool = False) -> dict:
    """Change a layer's (LAYER, an id or name) colours one colour at a time. CURVE: hue_hue, hue_saturation,
    hue_brightness or brightness_saturation. POINTS: [x, y] pairs, x the hue in degrees (0 to 360) or, for
    brightness_saturation, the brightness 0 to 100; y the change there: a turn of -180 to 180 degrees (hue_hue),
    saturation 0 to 200 % (100 is no change), or -2 to 2 stops (hue_brightness). Put points of no change either side
    to keep it to nearby colours. RESET: take every hue curve off first."""
    return await acall("hue_curves", {k: v for k, v in {"layer": layer, "curve": curve, "points": points, "reset": reset or None}.items() if v is not None})


@mcp.tool()
async def channel_mixer(layer: str | int, red: list[float] | None = None, green: list[float] | None = None, blue: list[float] | None = None,
                        monochrome: bool | None = None, keep_brightness: bool | None = None, reset: bool = False) -> dict:
    """Remake a layer's (LAYER, an id or name) red, green and blue from a mix of all three. RED, GREEN, BLUE: each
    [from red, from green, from blue] in percent, -200 to 200 ([100, 0, 0] leaves red as it was). MONOCHROME: a
    black and white from the red row's mix. KEEP_BRIGHTNESS: each pixel keeps its brightness. RESET: back to no mix
    first. Leave any out to keep it."""
    return await acall("channel_mixer", {k: v for k, v in {"layer": layer, "red": red, "green": green, "blue": blue, "monochrome": monochrome,
                                                            "keep_brightness": keep_brightness, "reset": reset or None}.items() if v is not None})


@mcp.tool()
async def blend_if(layer: str | int, channel: str | None = None, this: list[float] | None = None, under: list[float] | None = None) -> dict:
    """Show a layer (LAYER, an id or name) only where it, and what is under it, are bright or dark enough. CHANNEL:
    off, grey, red, green or blue. THIS and UNDER: four levels 0 to 255 in order (shows from, full from, full to,
    shows to), for the layer's own brightness and for what is beneath. Leave any out to keep it."""
    return await acall("blend_if", {k: v for k, v in {"layer": layer, "channel": channel, "this": this, "under": under}.items() if v is not None})


@mcp.tool()
async def perspective_guides(kind: str, points: list[list[float]] | None = None) -> dict:
    """Set the perspective guides shown while painting: KIND off, one, two or three vanishing points. POINTS: one
    [x, y] pair for each, as shares of the picture's width and height ([0.5, 0.4] is the middle, a little above);
    leave out to keep them. Brush and eraser strokes then run toward the points."""
    return await acall("perspective_guides", {k: v for k, v in {"kind": kind, "points": points}.items() if v is not None})


@mcp.tool()
async def lens_blur(layer: str | int, radius: float | None = None, iris: str | None = None, highlights: float | None = None, turn: float | None = None) -> dict:
    """Blur a layer (LAYER, an id or name) the way an out-of-focus lens does. RADIUS: 0 to 400 px (0 is off); IRIS:
    round or hex (six blades); HIGHLIGHTS: 0 to 100, how bright points of light bloom; TURN: the six-bladed iris's
    angle in degrees. Leave any out to keep it."""
    return await acall("lens_blur", {k: v for k, v in {"layer": layer, "radius": radius, "iris": iris, "highlights": highlights, "turn": turn}.items() if v is not None})


@mcp.tool()
async def dither(layer: str | int, pattern: str | None = None, colours: str | None = None, pixel: float | None = None) -> dict:
    """Dither a picture, clip or adjustment layer (LAYER, an id or name) to a few colours. PATTERN: bayer (an even
    grid), diffuse or off; COLOURS: bw, green4, pc4, console16, own8 or own16 (picked from the picture); PIXEL: the
    size of each dot, 1 to 64 px. Leave any out to keep it."""
    return await acall("dither", {k: v for k, v in {"layer": layer, "pattern": pattern, "colours": colours, "pixel": pixel}.items() if v is not None})


@mcp.tool()
async def export_sprite_sheet(fps: float = 12, height: int = 256, columns: int = 0, from_s: float = 0,
                              to_s: float | None = None, clear: bool = False, trim: bool = False) -> dict:
    """Render the timeline from FROM_S to TO_S seconds (the end if left out) into a sprite sheet: frames at FPS, each
    HEIGHT px tall, COLUMNS across (0: as square as it can be), CLEAR for a see-through background, TRIM to cut the
    empty edge from every frame alike. The answer has the sheet as a PNG data URL (when under 8 MB) and where each
    frame is."""
    a = {"fps": fps, "height": height, "columns": columns, "from": from_s, "clear": clear, "trim": trim}
    if to_s is not None:
        a["to"] = to_s
    return await acall("export_sprite_sheet", a)


@mcp.tool()
async def retro_screen(layer: str | int, look: str | None = None, amount: float | None = None, noise: float | None = None,
                       curve: float | None = None, scan_lines: float | None = None) -> dict:
    """Show a picture, clip or adjustment layer (LAYER, an id or name) as an old tape or tube shows it. LOOK: vhs, crt
    or off; AMOUNT, NOISE (VHS tape noise and tracking band), CURVE (the tube's bulge) and SCAN_LINES: 0 to 100.
    Leave any out to keep it."""
    return await acall("retro_screen", {k: v for k, v in {"layer": layer, "look": look, "amount": amount, "noise": noise, "curve": curve, "scan_lines": scan_lines}.items() if v is not None})


@mcp.tool()
async def fractal_noise(layer: str | int | None = None, kind: str | None = None, scale: float | None = None,
                        detail: float | None = None, contrast: float | None = None, brightness: float | None = None,
                        evolve: float | None = None, evolve_speed: float | None = None, drift_x: float | None = None,
                        drift_y: float | None = None, dark: str | None = None, light: str | None = None,
                        invert: bool | None = None, see_through: bool | None = None, name: str | None = None) -> dict:
    """Add a fractal noise layer (no LAYER; it fills the frame) or change one (LAYER, an id or name). KIND: clouds,
    turbulent or cells; SCALE px of its biggest shapes; DETAIL 1 to 10; CONTRAST % (100 normal); BRIGHTNESS -100 to
    100; EVOLVE degrees through its flow; EVOLVE_SPEED degrees a second; DRIFT_X, DRIFT_Y px; DARK, LIGHT hex colours;
    INVERT; SEE_THROUGH (its darks clear, for fog or light over other layers)."""
    args = {"layer": layer, "kind": kind, "scale": scale, "detail": detail, "contrast": contrast, "brightness": brightness, "evolve": evolve,
            "evolve_speed": evolve_speed, "drift_x": drift_x, "drift_y": drift_y, "dark": dark, "light": light, "invert": invert,
            "see_through": see_through, "name": name}
    return await acall("fractal_noise", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def scramble_text(layer: str | int, seconds: float = 1.5, start: float | None = None, set: str | None = None,
                        order: str | None = None, rate: float | None = None, off: bool = False) -> dict:
    """Make a text layer (LAYER, an id or name) decode into place: unsettled letters flicker through random characters
    and settle over SECONDS from START (the playhead if left out). SET: letters, digits, symbols, binary or blocks;
    ORDER: ltr, rtl or random; RATE: changes a second. OFF: true takes the scramble away."""
    return await acall("scramble_text", {k: v for k, v in {"layer": layer, "seconds": seconds, "start": start, "set": set, "order": order, "rate": rate, "off": off or None}.items() if v is not None})


@mcp.tool()
async def smooth_skin(layer: str | int, amount: float | None = None, texture: float | None = None,
                      radius: float | None = None, skin_only: bool | None = None) -> dict:
    """Even out skin on a picture, clip or adjustment layer (LAYER, an id or name), keeping edges and fine grain.
    AMOUNT 0 (off) to 100; TEXTURE 0 to 100 (how much of the finest grain comes back); RADIUS 1 to 100 px (how big a
    blemish it evens out); SKIN_ONLY: only colours like skin (default) or the whole layer. Leave any out to keep it."""
    return await acall("smooth_skin", {k: v for k, v in {"layer": layer, "amount": amount, "texture": texture, "radius": radius, "skin_only": skin_only}.items() if v is not None})


@mcp.tool()
async def kaleidoscope(layer: str | int, wedges: int | None = None, x: float | None = None, y: float | None = None,
                       turn: float | None = None, look: float | None = None) -> dict:
    """Fold a picture, clip or adjustment layer (LAYER, an id or name) into a kaleidoscope. WEDGES: 0 (off) or 2 to
    32; X, Y: the middle, % across and down the layer; TURN: degrees the pattern is turned; LOOK: degrees, which slice
    of the picture is copied round. Leave any out to keep it."""
    return await acall("kaleidoscope", {k: v for k, v in {"layer": layer, "wedges": wedges, "x": x, "y": y, "turn": turn, "look": look}.items() if v is not None})


@mcp.tool()
async def halftone(layer: str | int, screen: str | None = None, cell: float | None = None, angle: float | None = None,
                   ink: str | None = None, paper: str | None = None, softness: float | None = None) -> dict:
    """Print a picture, clip or adjustment layer (LAYER, an id or name) in a halftone screen. SCREEN: dots, lines,
    cmyk (colour dots, four inks) or off. CELL: px between dots (1 to 200); ANGLE degrees; INK and PAPER: hex colours
    for dots and lines; SOFTNESS 0 to 100 % (a hard printed edge to a soft one). Leave any out to keep it."""
    return await acall("halftone", {k: v for k, v in {"layer": layer, "screen": screen, "cell": cell, "angle": angle, "ink": ink,
                                                       "paper": paper, "softness": softness}.items() if v is not None})


@mcp.tool()
async def jelly(layer: str | int | None = None, amount: float | None = None, settle: float | None = None,
                hold: Literal["bottom", "middle", "top", "left", "right"] | None = None) -> dict:
    """Make a layer soft (LAYER, an id or name, or the selected ones): it squashes when it lands, stretches as it
    leaps, leans back when pushed and wobbles before it settles, all from its own moves (keyframes, physics, a formula
    or music), with nothing to key. AMOUNT 0 to 100 is how soft (0 makes it stiff again; 50 if not given), SETTLE 0
    to 100 how quickly the wobble dies away, HOLD the side that moves with the layer while the rest lags: bottom for
    something on the ground, top for something hanging, middle for something floating. Squashed one way it bulges the
    other. One step of undo."""
    args: dict = {k: v for k, v in {"layer": layer, "amount": amount, "settle": settle, "hold": hold}.items() if v is not None}
    return await acall("jelly", args)


@mcp.tool()
async def keyframe_helpers(do: Literal["easy_ease", "ease_in", "ease_out", "reverse", "smooth", "wiggle", "even_speed", "bake", "sequence"],
               layer: str | int | None = None, property: str | list[str] | None = None, from_: float | None = None,
               to: float | None = None, tolerance: float | None = None, per_second: float | None = None,
               amount: float | None = None, seed: int | None = None, layers: list[str | int] | None = None,
               overlap: float | None = None, crossfade: bool | None = None) -> dict:
    """Keyframe helpers on LAYER's keyframes (PROPERTY, one or a list, or all; FROM_ and TO seconds, or all).
    easy_ease: the move slows into and out of each key, as a gentle curve (ease_in: slows as it arrives at each;
    ease_out: starts slowly as it leaves each). reverse: the keys play backwards over the same stretch, curves turned
    round. smooth: a run of many keys thinned to the fewest whose smooth curve stays within TOLERANCE % of the
    property's range (2 if left out). wiggle: shaking on PROPERTY ("position" for both x and y, or rotation, scale,
    opacity...) from FROM_ to TO, PER_SECOND keys a second, up to AMOUNT either way, the same for the same SEED.
    even_speed: the position keys between the first and last spread out in time so the layer moves at one speed.
    sequence: LAYERS one after another in that order, each starting as the one before ends, OVERLAP seconds sooner
    (CROSSFADE true fades each in over it). bake: LAYER's music links and formulas made into the keyframes they give,
    thinned to the few that keep within a 250th of how far each moves, and the links and formulas taken off. Each is
    one step of undo."""
    a = {"do": do, "layer": layer, "property": property, "from": from_, "to": to, "tolerance": tolerance, "per_second": per_second,
         "amount": amount, "seed": seed, "layers": layers, "overlap": overlap, "crossfade": crossfade}
    return await acall("keyframe_helpers", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def compare(layer: str | int | None = None, with_: str | None = None, split: float | None = None,
                  direction: Literal["across", "down"] | None = None, swap: bool | None = None, grab: bool = False,
                  name: str | None = None, forget: str | None = None, stop: bool = False) -> dict:
    """Compare the frame in the editor with how it was, as when grading or retouching: a line splits the canvas, one
    side shows LAYER (a picture, clip or adjustment layer) before its looks (grade, curves, develop, LUT, effects; its
    place, mask and key kept), or WITH_ a still by its id or name, and the other side shows it now. SPLIT 0 to 1 is
    where the line is; DIRECTION across (side by side) or down (above and below); SWAP puts them the other way.
    GRAB keeps a still of the frame as it shows now (NAME it), kept with the project; FORGET a still by id or name;
    STOP ends comparing. Only a way of looking: nothing changes and exports never show it. With nothing given,
    says whether it is comparing and lists the stills."""
    a = {"layer": layer, "with": with_, "split": split, "direction": direction, "swap": swap, "name": name, "forget": forget}
    a = {k: v for k, v in a.items() if v is not None}
    if grab:
        a["grab"] = True
    if stop:
        a["stop"] = True
    return await acall("compare", a)


@mcp.tool()
async def distort(layer: str | int, kind: Literal["twirl", "bulge", "pinch", "polar", "polar_to_flat", "wave", "ripple", "off"] | None = None,
                  amount: float | None = None, radius: float | None = None, middle_x: float | None = None, middle_y: float | None = None,
                  waves: float | None = None, angle: float | None = None, speed: float | None = None) -> dict:
    """Bend a picture, clip, any layer or an adjustment layer (LAYER, an id or name) as a whole. KIND: twirl (turned
    round its middle, most at the middle), bulge (swelled out from the middle; pinch, or a negative AMOUNT, pulls it
    in), polar (wrapped round its middle, its bottom edge to a point: a flat panorama becomes a little planet),
    polar_to_flat (a round picture opened out flat), wave (waves across it), ripple (rings out from the middle), or
    off. AMOUNT -100 to 100 (a twirl of up to a whole turn, how much it bulges or pinches, how far into the wrap, how
    high the waves). RADIUS % of half the box that a twirl, bulge or ripple reaches; MIDDLE_X and MIDDLE_Y % of the
    box; WAVES across the box (or rings in the radius); ANGLE degrees for waves; SPEED cycles a second for waves and
    ripples that keep moving. Amount, middle, radius, waves and angle key. Leave any out to keep it."""
    return await acall("distort", {k: v for k, v in {"layer": layer, "kind": kind, "amount": amount, "radius": radius, "middle_x": middle_x,
                                                     "middle_y": middle_y, "waves": waves, "angle": angle, "speed": speed}.items() if v is not None})


@mcp.tool()
async def paint_look(layer: str | int, look: Literal["oil", "watercolour", "pencil", "ink", "cartoon", "off"] | None = None,
                     brush: float | None = None, detail: float | None = None, paper: float | None = None,
                     amount: float | None = None, ink: str | None = None, paper_colour: str | None = None) -> dict:
    """Make a picture, clip, any layer or an adjustment layer (LAYER, an id or name) look painted or drawn: oil paint
    (simplified colours smeared along the shapes and lit as thick paint), watercolour (light washes with darker, wet
    edges and grainy paper), pencil (outlines and straight hatching that builds up in the shadows), ink (lines and
    solid black shadows) or cartoon (a few flat tones with outlines), or off. BRUSH: stroke size in px (1 to 60);
    DETAIL 0 to 100 (how thick the oil stands, how dark watercolour pools, how much pencil shading, how many ink and
    cartoon lines and tones); PAPER 0 to 100 (the canvas or paper showing through); AMOUNT 0 to 100 (mixed over the
    picture as it was); INK and PAPER_COLOUR hex colours for pencil and ink. Leave any out to keep it."""
    return await acall("paint_look", {k: v for k, v in {"layer": layer, "look": look, "brush": brush, "detail": detail, "paper": paper,
                                                         "amount": amount, "ink": ink, "paper_colour": paper_colour}.items() if v is not None})


@mcp.tool()
async def shape_keys(part: str | None = None, add: str | None = None, move: dict | None = None,
                     amounts: dict | None = None, key: dict | None = None, remove: str | None = None) -> dict:
    """Shape keys on a shape in the 3D view (PART, an id or name; the picked one if left out): other shapes of the
    same mesh it blends towards. ADD: a new shape's name (a copy of the mesh). MOVE: {"shape", "points": [point
    numbers] or "all", "by": [x, y, z] metres} moves those points in that shape. AMOUNTS: {name: amount} (0 none, 1
    all of it, -2 to 3). KEY: {"shape", "at": seconds, "value"} keys an amount at a time. REMOVE: a shape's name.
    The answer lists each shape with its amount, keys and how many points it moves."""
    args = {k: v for k, v in {"part": part, "add": add, "move": move, "amounts": amounts, "key": key, "remove": remove}.items() if v is not None}
    return await acall("shape_keys", args)


@mcp.tool()
async def find_shot_changes(layer: str | int, then: str = "none", sensitivity: float = 50) -> dict:
    """Find the hard cuts in a video clip (LAYER, an id or name) that holds a whole edit, as timeline times (the first
    frame of each new shot). THEN: none (just list them), split (cut the clip into one piece per shot) or markers (a
    marker at each). SENSITIVITY 0 to 100: how big a jump counts. Fast motion, flashes, dissolves and fades are not
    cuts."""
    return await acall("find_shot_changes", {"layer": layer, "then": then, "sensitivity": sensitivity})


@mcp.tool()
async def relight(layer: str | int, kind: str | None = None, x: float | None = None, y: float | None = None,
                  size: float | None = None, angle: float | None = None, power: float | None = None,
                  shadows: float | None = None, color: str | None = None, softness: float | None = None,
                  texture: float | None = None) -> dict:
    """Add a light to a picture, clip or adjustment layer (LAYER, an id or name) after it was shot. KIND: spot (an
    oval pool), glow (round, soft), side (from one direction) or off. X, Y: its centre, % across and down the layer.
    SIZE %; ANGLE (the oval's tilt, or where side light comes from: 0 the left, 180 the right); POWER 0 to 300 %;
    SHADOWS 0 to 100 % (how far the rest goes down); COLOR hex; SOFTNESS 0 to 100 %; TEXTURE 0 to 100 % (the
    picture's own bumps catch the light). Leave any out to keep it."""
    return await acall("relight", {k: v for k, v in {"layer": layer, "kind": kind, "x": x, "y": y, "size": size, "angle": angle,
                                                      "power": power, "shadows": shadows, "color": color, "softness": softness,
                                                      "texture": texture}.items() if v is not None})


@mcp.tool()
async def record_move(layer: str | int, points: list, smoothing: int = 1) -> dict:
    """Give a layer (LAYER, an id or name) a hand-drawn move: POINTS is a list of [time, x, y] (seconds, canvas
    pixels) as a pointer would trace it. It is smoothed (SMOOTHING 0 to 3) and thinned to the fewest keys that keep
    its shape; the layer's keys between the first and last time are replaced, the rest kept."""
    return await acall("record_move", {"layer": layer, "points": points, "smoothing": smoothing})


@mcp.tool()
async def focus_blur(layer: str | int, kind: str | None = None, blur: float | None = None, x: float | None = None,
                     y: float | None = None, sharp: float | None = None, fade: float | None = None, angle: float | None = None,
                     pins: list[list[float]] | None = None) -> dict:
    """Keep part of a layer sharp and blur the rest (LAYER, an id or name; an adjustment layer blurs what is under
    it). KIND "tilt" keeps a band sharp (the miniature look), "iris" an oval, "field" blurs by PINS, "off" removes it.
    BLUR px at its most; X and Y the centre as % across and down the layer; SHARP % the band's half height or the
    oval's size; FADE % how far the blur takes to build; ANGLE the band's tilt in degrees. PINS for a field blur:
    [[x %, y %, blur px], ...], each spot's own blur (0 sharp), blended smoothly between them."""
    args: dict = {k: v for k, v in {"layer": layer, "kind": kind, "blur": blur, "x": x, "y": y, "sharp": sharp, "fade": fade, "angle": angle, "pins": pins}.items() if v is not None}
    return await acall("focus_blur", args)


@mcp.tool()
async def timer(kind: Literal["down", "up", "bar"] = "down", seconds: float | None = None, at: float | None = None,
                format: Literal["clock", "clockt", "hms", "number"] | None = None, layer: str | None = None,
                color: str | None = None, thickness: float | None = None, top: bool = False) -> dict:
    """A timer: kind down adds a clock counting down from SECONDS to nothing from AT (the playhead unless given), up a
    clock counting up for SECONDS; format clock (1:05), clockt (1:05.3), hms (0:01:05) or number. kind bar adds a
    progress bar that fills across the bottom of the frame (TOP: the top) over the whole timeline, or over LAYER's
    time, in COLOR (#ff3b5c), THICKNESS px thick."""
    a: dict = {"kind": kind, "top": top}
    for k, v in (("seconds", seconds), ("at", at), ("format", format), ("layer", layer), ("color", color), ("thickness", thickness)):
        if v is not None:
            a[k] = v
    return await acall("timer", a)


@mcp.tool()
async def count_up(layer: str | int, to: float, start_value: float = 0, seconds: float = 2, at: float | None = None,
                   text: str | None = None, decimals: int | None = None, thousands: bool | None = None,
                   format: Literal["number", "clock", "clockt", "hms"] | None = None) -> dict:
    """Make a text layer (LAYER, an id or name) count from START_VALUE to TO over SECONDS, easing to a stop, from AT
    (seconds; the playhead if not given). The text's # becomes the number ("# users", "$#m"); with no #, the whole
    text is the number. TEXT sets the text first; DECIMALS and THOUSANDS (commas) set how the number reads; FORMAT
    clock, clockt or hms shows it as seconds on a clock (1:05, 1:05.3, 0:01:05)."""
    args: dict = {"layer": layer, "to": to, "from": start_value, "seconds": seconds}
    for k, v in {"at": at, "text": text, "decimals": decimals, "thousands": thousands, "format": format}.items():
        if v is not None:
            args[k] = v
    return await acall("count_up", args)


@mcp.tool()
async def chart(data: list | str | None = None, kind: str | None = None, layer: str | int | None = None, colour: str | None = None,
                colours: list[str] | None = None, text_colour: str | None = None, grow: float | None = None, before: str | None = None,
                after: str | None = None, decimals: int | None = None, labels: bool | None = None, values: bool | None = None,
                grid: bool | None = None, x: float | None = None, y: float | None = None, width: float | None = None,
                height: float | None = None, name: str | None = None, from_table: str | int | None = None,
                label_column: str | None = None, value_column: str | None = None) -> dict:
    """Make a chart layer, or change one (LAYER, an id or name), that grows in as it appears. DATA is a list of
    [label, value] pairs or text with a label and a number to a line ("Mon, 12"). KIND: bar (columns), hbar (bars),
    line, area, pie or donut. GROW is how many seconds it takes to build from the layer's start (0 for none). BEFORE
    and AFTER go round each number ("$", "%", "k"). COLOURS gives each bar or slice its own colour. FROM_TABLE (a
    table layer's id or name) has the chart read that table instead of DATA and follow it as its cells change,
    formula results included: labels from LABEL_COLUMN (a letter, A unless given) and numbers from VALUE_COLUMN (the
    first column of numbers unless given), one per row under the header."""
    args: dict = {k: v for k, v in {"data": data, "kind": kind, "layer": layer, "colour": colour, "colours": colours, "text_colour": text_colour,
                                    "grow": grow, "before": before, "after": after, "decimals": decimals, "labels": labels, "values": values,
                                    "grid": grid, "x": x, "y": y, "width": width, "height": height, "name": name, "from_table": from_table,
                                    "label_column": label_column, "value_column": value_column}.items() if v is not None}
    return await acall("chart", args)


@mcp.tool()
async def tune_voice(track: str | None = None, clip: str | None = None, key: str = "C major", speed: float = 40,
                     amount: float = 100) -> dict:
    """Pull a sung or played line onto the notes of a key (CLIP, its id, or the first clip on TRACK). KEY is like
    "C major", "A minor", "F# major" or "chromatic"; "off" takes the tuning off. SPEED 0 to 100: low eases each note
    onto pitch and keeps vibrato, 100 snaps at once (the robot-voice effect). AMOUNT 0 to 100 is how far to pull."""
    args: dict = {"key": key, "speed": speed, "amount": amount}
    if clip is not None:
        args["clip"] = clip
    if track is not None:
        args["track"] = track
    return await acall("tune_voice", args, timeout=600)


@mcp.tool()
async def repair_sound(clip: str | None = None, track: str | None = None, clipped: bool | None = None,
                       clicks: float | None = None, even: Literal["gently", "evenly", "tightly", "off"] | None = None,
                       pops: float | None = None) -> dict:
    """Repair a sound clip (CLIP, its id, or the first clip on TRACK). CLIPPED true fills in the peaks that were cut
    flat when the recording went over the top, drawn back in from the sound either side, and brings the clip down
    just enough for them to fit (false takes it off). CLICKS (0 to 100: 40 a little, 70 some, 100 a lot; 0 leaves
    them) takes out clicks, pops and crackle, the short bursts the sound around them could not have made, each filled
    in from both sides. POPS (0 to 100, as CLICKS) takes the rumble out of the thumps a p or a b blows into a close
    microphone, only in those moments, so the voice keeps its body elsewhere. EVEN evens out a voice as a dialogue leveller does: each stretch of speech brought up or down
    towards the voice's usual level (gently: about half of the way, slowly; evenly; tightly: all of the way), at most
    18 dB, pauses held rather than lifted, peaks kept under full scale (off takes it off). Done before the clip's other
    repairs, kept in exports. Returns how many peaks were filled in, how many dB quieter the clip was made, how many
    clicks were taken out, and how far apart the voice's loud and quiet stretches were before and after."""
    a: dict = {}
    if clip is not None:
        a["clip"] = clip
    if track is not None:
        a["track"] = track
    if clipped is not None:
        a["clipped"] = clipped
    if clicks is not None:
        a["clicks"] = clicks
    if even is not None:
        a["even"] = even
    if pops is not None:
        a["pops"] = pops
    return await acall("repair_sound", a, timeout=300)


@mcp.tool()
async def room_echo(track: str | None = None, clip: str | None = None, amount: float = 70) -> dict:
    """Take a room's echo out of a sound clip (CLIP, its id, or the first clip on TRACK, an id or name): the room is
    measured from the clip, then what is still ringing from a moment ago is taken out. AMOUNT 40 is a little, 70
    some, 100 a lot, 0 takes it off. Split a video's sound off first to use it on a video's own sound."""
    args: dict = {"amount": amount}
    if clip is not None:
        args["clip"] = clip
    if track is not None:
        args["track"] = track
    return await acall("room_echo", args, timeout=600)


@mcp.tool()
async def colour_fringe(layer: str | int, remove: bool = False, fringe: float | None = None, red_fix: float | None = None,
                        blue_fix: float | None = None) -> dict:
    """Colour fringes on a picture or clip (LAYER, an id or name; adjustment layers take the fringe too). REMOVE
    measures the red and blue fringes a lens left round edges and sets the fixes that pull them back onto green.
    FRINGE adds fringes on purpose (pixels at the corners, red outward and blue inward; -100 to 100); RED_FIX and
    BLUE_FIX set the fixes by hand (pixels at the corners)."""
    args: dict = {"layer": layer}
    if remove:
        args["remove"] = True
    if fringe is not None:
        args["fringe"] = fringe
    if red_fix is not None:
        args["caR"] = red_fix
    if blue_fix is not None:
        args["caB"] = blue_fix
    return await acall("colour_fringe", args)


@mcp.tool()
async def blend(from_layer: str | int | None = None, to_layer: str | int | None = None, steps: int = 5,
                group: str | int | None = None, release: str | int | None = None) -> dict:
    """Steps between two shapes (pen shapes, rectangles, ellipses, stars, polygons, blobs), each a little more like
    the second in shape and colour, in a group between them that follows the ends live. Give FROM_LAYER and TO_LAYER
    (ids or names) and STEPS (1 to 50). To change a blend's count give GROUP and STEPS; to make its steps plain
    shapes give RELEASE (the blend group)."""
    if release is not None:
        return await acall("blend", {"release": release})
    if group is not None:
        return await acall("blend", {"group": group, "steps": steps})
    return await acall("blend", {"from": from_layer, "to": to_layer, "steps": steps})


@mcp.tool()
async def clean_video_noise(layer: str | int | None = None, amount: float = 70, frames: int | None = None,
                            care: float | None = None) -> dict:
    """Clean the grain out of a video clip (low light, a small camera, high ISO) with its own neighbouring frames:
    for each frame, FRAMES each side (1 to 3, 2 by default) are lined up with it by following where every part of the
    picture moves, then averaged in where they agree with it, so the grain falls away while edges and detail stay.
    Where something moved in a way that could not be followed, the frame stays as it was there; CARE (0 to 100, 50 by
    default) says how readily. AMOUNT (0 to 100, 0 turns it off) mixes the cleaned frame with the original. Exports
    and the paused preview show the cleaned frames (a few seconds a frame to make); playing shows the clip's own."""
    a: dict = {"amount": amount}
    if layer is not None:
        a["layer"] = layer
    if frames is not None:
        a["frames"] = frames
    if care is not None:
        a["care"] = care
    return await acall("clean_video_noise", a)


@mcp.tool()
async def deflicker(layer: str | int, smooth: float | None = None) -> dict:
    """Even out a clip's flicker (LAYER, an id or name): brightness that jumps from frame to frame, as in a timelapse.
    Each frame is measured (things moving through the shot do not count) and brightened or darkened to the average
    of the frames round it, SMOOTH frames each side (6 if not given; more evens out more, 0 turns it off). Slow
    changes in the light stay. Takes a few seconds for a long clip."""
    args: dict = {"layer": layer}
    if smooth is not None:
        args["smooth"] = smooth
    return await acall("deflicker", args, timeout=600)


@mcp.tool()
async def white_balance(layer: str | int, x: float | None = None, y: float | None = None) -> dict:
    """Set a layer's Warmth and Tint (LAYER, an id or name: a picture, a clip or an adjustment layer) so the spot at
    x, y on the frame (in the composition's pixels, at the playhead) comes out with no colour, as a white or grey
    thing should. With no spot, Auto: the light's colour is read from the whole layer."""
    args: dict = {"layer": layer}
    if x is not None and y is not None:
        args["x"] = x
        args["y"] = y
    return await acall("white_balance", args)


@mcp.tool()
async def stroke_width(layer: str | int, profile: str = "even", points: list[dict] | None = None) -> dict:
    """Make a drawn line or pen shape (LAYER, an id or name) thicker in some places and thinner in others. profile
    gives every stroke one shape: "even", "lens" (thin at both ends), "in" (thin at the start), "out" (thin at the end)
    or "pinch" (thin in the middle). Or give points, each {"stroke": which stroke of the drawing from 0, "at": how far
    along it from 0 to 1, "width": a share of Stroke width from 0 to 8}; a stroke's ends with no point are full width."""
    args: dict = {"layer": layer, "profile": profile}
    if points is not None:
        args["points"] = points
    return await acall("stroke_width", args)


@mcp.tool()
async def split_sound(layer: str | int, action: str = "split", early: float = 0, run_on: float = 0) -> dict:
    """A video clip's own sound as a clip of its own, for J and L cuts. action "split" puts the sound of LAYER (an id
    or name) on a new track, linked to it: it moves when the clip moves, and the clip itself goes quiet. early (seconds)
    starts the sound that much before the picture (a J cut), run_on lets it run on that much after it (an L cut).
    action "back" puts the sound back into the clip; "unlink" leaves the sound where it is, no longer following.
    The clip must play at normal speed, forwards."""
    return await acall("split_sound", {"layer": layer, "action": action, "early": early, "run_on": run_on})


@mcp.tool()
async def content_aware_scale(layer: str | int, width: int, height: int, protect: str | int | None = None) -> dict:
    """Make a picture layer's picture a new size (in its own pixels) without squashing what is in it: the plainest
    lines of pixels are taken out (smaller) or doubled (bigger), so people, faces and buildings keep their shape.
    protect is a layer (a box or an oval, hidden or not) drawn over what must not change. The result is a new
    picture layer of the new size; the original is hidden. Between a fifth and three times the original size."""
    args: dict = {"layer": layer, "width": width, "height": height}
    if protect is not None:
        args["protect"] = protect
    return await acall("content_aware_scale", args, timeout=600)


@mcp.tool()
async def match_colour(layer: str | int, to: str | int, strength: float = 100) -> dict:
    """Make a clip or picture (LAYER, an id or name) look like another (TO), as shots from two cameras should cut
    together: red, green and blue are each mapped from the layer's darkest to brightest values onto the other's, and
    the result is written into the layer's curves (red, green and blue), where it can be changed. Each is measured
    where the playhead is if it shows there, otherwise at its middle. strength 0 to 100 (%) moves it part of the way."""
    return await acall("match_colour", {"id": layer, "to": to, "strength": strength})


@mcp.tool()
async def copy_look(source: str | int, to: list[str | int], parts: list[str] | None = None) -> dict:
    """Give other layers the look of one layer (SOURCE, an id or name), like pasting attributes: each part named in
    PARTS is set on every layer in TO exactly as it is on the source, keyframes included (moved to start where each
    layer starts). Parts are the inspector's sections, such as Grade, Colour wheels, Curves, Develop, Colour mixer,
    Effects, Layer styles, Outline, Vignette and LUT, Green screen, Blend mode, Transform or Clip. Left out, it gives
    the parts that make a look (colour, effects, styles), not where a layer sits or its timing. A layer's words,
    drawing and picture never change. Returns the parts the source has, to pick from."""
    a = {"from": source, "to": list(to)}
    if parts:
        a["parts"] = list(parts)
    return await acall("copy_look", a)


@mcp.tool()
async def process_pictures(paths: list[str], folder: str, layer: str | int | None = None,
                           format: Literal["jpeg", "png", "webp"] = "jpeg", quality: float = 0.92,
                           long_edge: int = 0) -> dict:
    """Give photos on this computer (PATHS: picture files, or folders whose pictures are all taken) the look of a
    picture layer (LAYER, an id or name; left out, the selected one): its grade, colour wheels, curves, developing,
    colour work, effects, layer styles and LUT. Each keeps its own size and shape (LONG_EDGE, if given, makes the
    longer side at most that many pixels) and is written into FOLDER as FORMAT under its own name. The layer's place,
    size, crop and healing stay with its own picture. The project does not change. Returns each file written, and
    any picture that could not be done with the reason."""
    files = []
    for raw in paths:
        p = os.path.abspath(os.path.expanduser(raw))
        if os.path.isdir(p):
            files += sorted(os.path.join(p, n) for n in os.listdir(p) if os.path.splitext(n)[1].lower() in IMAGE_EXTS)
        elif os.path.isfile(p):
            files.append(p)
        else:
            raise RiptideError(f"No such file or folder: {p}")
    if not files:
        raise RiptideError("No pictures there (jpg, jpeg, png, webp, gif, bmp, avif)")
    must_pick()
    out_dir = os.path.abspath(os.path.expanduser(folder))
    os.makedirs(out_dir, exist_ok=True)
    done, failed, used = [], [], set()
    for p in files:
        name = os.path.basename(p)
        try:
            if os.path.getsize(p) > 100e6:
                raise RiptideError("over 100 MB")
            url = await anyio.to_thread.run_sync(lambda: upload(p, name))
            r = await acall("process_picture", {"layer": layer, "url": url, "file": name, "format": format,
                                                "quality": quality, "long_edge": long_edge}, timeout=300)
            stem, ext = os.path.splitext(r["file"])
            target, n = os.path.join(out_dir, r["file"]), 2
            while target in used or (os.path.exists(target) and os.path.samefile(target, p)):
                target, n = os.path.join(out_dir, f"{stem} {n}{ext}"), n + 1
            used.add(target)
            with open(target, "wb") as f:
                f.write(base64.b64decode(r["data"]))
            done.append({"file": target, "width": r["width"], "height": r["height"]})
        except Exception as e:  # one bad photo does not stop the rest
            failed.append({"file": p, "reason": str(e)})
    return {"folder": out_dir, "pictures": done, "failed": failed}


@mcp.tool()
async def set_text_style(name: str, from_layer: str | int | None = None, font: str | None = None,
                         weight: int | None = None, size: float | None = None, line_height: float | None = None,
                         letter_spacing: float | None = None, word_spacing: float | None = None,
                         italic: bool | None = None, case: Literal["none", "upper", "lower", "title"] | None = None,
                         align: Literal["left", "center", "right", "justify"] | None = None) -> dict:
    """Make or change a text style: type settings kept under NAME that text layers take on, so a change to the style
    changes every text layer using it (headings, captions, body text kept alike across a project). FROM_LAYER starts
    it from a text layer's settings (and gives that layer the style); the other arguments set or override each one:
    size in pixels, line_height in percent of the size, letter_spacing and word_spacing as the inspector shows them."""
    a = {"name": name, "from_layer": from_layer, "font": font, "weight": weight, "size": size, "line_height": line_height,
         "letter_spacing": letter_spacing, "word_spacing": word_spacing, "italic": italic, "case": case, "align": align}
    return await acall("set_text_style", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def apply_text_style(layers: list[str | int], style: str | None = None) -> dict:
    """Give text LAYERS (ids or names) the text style STYLE, so they take its type settings now and follow it when it
    changes. No STYLE unlinks them, keeping their settings as they are."""
    return await acall("apply_text_style", {"layers": list(layers), "style": style})


@mcp.tool()
async def list_text_styles() -> dict:
    """The project's text styles, with each one's settings and the text layers that use it."""
    return await acall("list_text_styles")


@mcp.tool()
async def make_typography(kind: Literal["sequence", "title"] = "sequence",
                          theme: Literal["signal", "editorial", "product", "poster"] = "product",
                          align: Literal["center", "left"] = "center",
                          motion: Literal["rise", "tracking", "punch", "cut"] = "rise",
                          beats: list[dict] | None = None, headline: str | None = None,
                          kicker: str | None = None, detail: str | None = None,
                          seconds: float | None = None, start: float | None = None,
                          background: bool = True) -> dict:
    """Add an editable typographic title card or kinetic sequence at the playhead without replacing the project.
    For sequence, supply up to 24 beats, each {"text": phrase, "duration": seconds, "accent": true/false}.
    For title, supply headline and optionally kicker and detail. Words fit within the canvas safe area.
    Choose a cohesive theme, centered or left layout, and animated entrance. Set background=False for overlays.
    Seconds overrides the default beat/title duration when not specified in the beat; start defaults to playhead.
    Returns the ordinary layer IDs, exact timing and duration: edit them with update_layer and set_keyframes.
    The entire addition is one undo step. Use Image mode for still titles or Video for animated sequences."""
    args = {"kind": kind, "theme": theme, "align": align, "motion": motion, "beats": beats, "headline": headline,
            "kicker": kicker, "detail": detail, "seconds": seconds, "start": start, "background": background}
    return await acall("make_typography", {k: v for k, v in args.items() if v is not None})


@mcp.tool()
async def get_motion_path(layer: str | int, step: float = 0.1) -> dict:
    """The way a layer travels on the canvas while its position is keyframed: its keyframes' times and positions, the
    bends in its path, and points along it every STEP seconds, in canvas pixels, to check a move or place other
    things along it."""
    return await acall("get_motion_path", {"id": layer, "step": step})


@mcp.tool()
async def bend_motion_path(layer: str | int, start: float, by: list[float] | None = None) -> dict:
    """Curve one stretch of a layer's motion path, between the keyframe at START (seconds) and the next: BY [x, y]
    pixels is how far the middle of the stretch moves off the straight way (an arc through a point), and the two
    keyframes stay where they are. [0, 0] or no BY straightens it again. The editor's canvas does the same with the
    diamond in the middle of each stretch."""
    return await acall("bend_motion_path", {"id": layer, "from": start, "by": by if by is not None else [0, 0]})


@mcp.tool()
async def add_drawing_frame(layer: str | int | None = None, time: float | None = None, copy: bool = False) -> dict:
    """Frame by frame drawing, as in hand-drawn animation: start a new drawing on a picture LAYER at TIME (seconds;
    the playhead if left out), shown from then until the next drawing starts. COPY starts it from the drawing showing
    there, to change a little; otherwise it is clear. With no LAYER, a new canvas-sized drawing layer is made. The
    playhead moves there, so paint_pixels on the layer next paints this drawing. Returns the times its drawings
    start at."""
    a = {"copy": copy}
    if layer is not None:
        a["id"] = layer
    if time is not None:
        a["time"] = time
    return await acall("add_drawing_frame", a)


@mcp.tool()
async def delete_drawing_frame(layer: str | int, time: float | None = None) -> dict:
    """Take out the drawing showing at TIME (the playhead if left out) from a frame by frame layer; the one before it
    is then held in its place."""
    a = {"id": layer}
    if time is not None:
        a["time"] = time
    return await acall("delete_drawing_frame", a)


@mcp.tool()
async def list_drawing_frames(layer: str | int) -> dict:
    """The drawings of a frame by frame layer: when each one starts showing and until when."""
    return await acall("list_drawing_frames", {"id": layer})


@mcp.tool()
async def warp_layer(layer: str | int,
                     style: Literal["none", "custom", "arc", "arch", "bulge", "flag", "wave", "rise", "squeeze",
                                    "inflate", "twist"] | None = None,
                     bend: float | None = None, grid: list[list[float]] | None = None) -> dict:
    """Bend a layer like cloth or a printed label: STYLE a ready bend (arc, arch, bulge, flag, wave, rise, squeeze,
    inflate, twist) at BEND percent (negative bends the other way), or custom with GRID, sixteen [dx, dy] offsets in
    the layer's own pixels for a 4 by 4 grid of points from its top left, row by row, that pull it smoothly (the
    corners pull the corners). none takes it off. Bend and the grid can be keyed with set_keyframe like any setting.
    Returns where the grid's points are now."""
    a = {"id": layer}
    for k, v in (("style", style), ("bend", bend), ("grid", grid)):
        if v is not None:
            a[k] = v
    return await acall("warp_layer", a)


@mcp.tool()
async def set_expression(layer: str, property: str, expression: str | None = None) -> dict:
    """Drive one of a layer's numbers with a formula, worked out at every frame in the preview and every export. The
    formula sees: value (what the keyframes give at that moment), time (seconds), frame, fps, duration, width and
    height (the canvas), index (the layer's place, 1 at the bottom), inPoint and outPoint, and the layer's other
    numbers by name (x, y, w, h, scale, rotation, opacity, ...). Functions: wiggle(freq, amount, octaves, seed) (the
    value shaken smoothly), loop('cycle' | 'pingpong' | 'offset') (the keyframes played again after the last one),
    valueAt(t), layer('Name', 'x', at_time) (another layer's number), linear(x, x0, x1, y0, y1) and ease(...) (map one
    range onto another, held at the ends), noise(x, seed), random(lo, hi, seed) (fixed per layer), beat() (seconds
    since the last beat), sin, cos, tan, atan2, abs, min, max, clamp, round(v, digits), floor, ceil, sqrt, pow, exp,
    log, mix, degrees, radians, PI. Operators: + - * / % ^, comparisons, && || ! and a ? b : c. Examples:
    "time * 90" for rotation, "wiggle(2, 20)" for x, "loop('pingpong')", "layer('Ball', 'y') - 80",
    "ease(time, 1, 2, 0, 1)" for opacity. Leave expression out (or empty) to take the formula off that property.
    The answer gives the value it works out to at the playhead, or why the formula doesn't read."""
    return await acall("set_expression", {"layer": layer, "property": property, "expression": expression})


@mcp.tool()
async def rasterize_layer(layer: str, at_time: float | str | None = None) -> dict:
    """Turn a layer (text, a shape, a 3D world, anything that draws) into a picture of what it shows at AT_TIME (the
    playhead if not given), in its place, to paint on with paint_pixels. Its animation is not kept: the picture is
    what it showed then."""
    return await acall("rasterize_layer", {"layer": layer, "time": at_time}, timeout=120)


@mcp.tool()
async def export_pictures(path: str, scale: float = 1, layers: list[str] | None = None, at_time: float | str | None = None) -> dict:
    """Write PNG pictures into the folder PATH: every frame of the project (or the frames named in LAYERS) cut to the
    frame's own box with only what is in it, at SCALE times its size (1, 2, 3); with no frames, each layer in LAYERS
    cut to what it draws, its shadow and glow included. Named after each frame or layer."""
    out = await acall("export_pictures", {"scale": scale, "layers": layers, "time": at_time}, timeout=300)
    folder = os.path.expanduser(path)
    os.makedirs(folder, exist_ok=True)
    files = []
    for pic in out["pictures"]:
        target = os.path.join(folder, os.path.basename(pic["file"]))
        with open(target, "wb") as f:
            f.write(base64.b64decode(pic["png"]))
        files.append({"file": os.path.abspath(target), "width": pic["width"], "height": pic["height"]})
    return {"folder": os.path.abspath(folder), "pictures": files}


@mcp.tool()
async def set_layout_grid(frame: str, kind: str = "columns", count: int | None = None, gutter: float | None = None,
                          margin: float | None = None, size: float | None = None) -> dict:
    """Give a frame a layout grid to design on: KIND columns (COUNT across, GUTTER between them, MARGIN at each side),
    rows (the same, down), grid (squares SIZE pixels) or none. It is drawn faintly over the frame on the canvas,
    layers moved or resized by hand snap to its edges, and it never shows in an export. Returns each column's (or
    row's) edges in canvas pixels, to place layers on."""
    a = {"frame": frame, "kind": kind}
    for k, v in (("count", count), ("gutter", gutter), ("margin", margin), ("size", size)):
        if v is not None:
            a[k] = v
    return await acall("set_layout_grid", a)


@mcp.tool()
async def measure_layers(a: str, b: str | None = None, at_time: float | None = None) -> dict:
    """How far apart two layers are on the canvas, in pixels: the gap across and down between their boxes (below 0
    where they overlap) and between their centres. With no B, how far A is from each side of the frame holding it,
    or of the canvas. People see the same by holding Alt and pointing."""
    args = {"a": a}
    if b is not None:
        args["b"] = b
    if at_time is not None:
        args["time"] = at_time
    return await acall("measure_layers", args)


@mcp.tool()
async def set_guides(x: list[float] | None = None, y: list[float] | None = None, add: bool = False,
                     show: bool | None = None) -> dict:
    """Lay guides on the canvas: X are up-and-down lines at those pixels from the left, Y lines across at those
    pixels from the top. Layers snap to them when moved or resized by hand. They replace the guides there were
    unless ADD; an empty list clears that kind. SHOW turns the rulers and guides on or off. Never in an export."""
    a = {"add": add}
    for k, v in (("x", x), ("y", y), ("show", show)):
        if v is not None:
            a[k] = v
    return await acall("set_guides", a)


@mcp.tool()
async def import_svg(path: str, x: float | None = None, y: float | None = None, width: float | None = None,
                     picture_ok: bool = True) -> dict:
    """Bring an SVG file (a logo, an icon, an illustration) in as shapes that can be changed and animated: each
    path, rectangle, circle, ellipse, line, polyline and polygon becomes a line layer with its fill and outline
    (from attributes, the style sheet and inline styles), every transform worked into its points; gradients come in
    as two-colour gradients and text as text layers; all in one group named after the file, at the file's own size
    (or smaller to fit), centred at X, Y, or WIDTH wide. A file that leans on clip paths, masks, filters, patterns or
    embedded pictures comes in as a picture instead (picture_ok=False makes that an error)."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    with open(p, encoding="utf-8", errors="replace") as f:
        text = f.read()
    a = {"text": text, "name": os.path.basename(p), "picture_ok": picture_ok}
    for k, v in (("x", x), ("y", y), ("width", width)):
        if v is not None:
            a[k] = v
    return await acall("import_svg", a, timeout=120)


@mcp.tool()
async def list_comments(resolved: bool | None = None) -> dict:
    """The review comments on the open project: each pinned to a spot (x, y in canvas pixels) and a moment (time,
    seconds; end if it covers a stretch), with who wrote it, its words, its replies and whether it is resolved.
    resolved=False lists the open ones only, True the resolved ones."""
    a: dict = {}
    if resolved is not None:
        a["resolved"] = resolved
    return await acall("list_comments", a)


@mcp.tool()
async def add_comment(text: str, time: float | None = None, x: float | None = None, y: float | None = None,
                      end: float | None = None, by: str | None = None) -> dict:
    """Pin a review comment on the project: at TIME (seconds; the playhead if left out) and the spot X, Y (canvas
    pixels; the middle if left out). END makes it cover a stretch. BY is the name shown (Agent if left out). It shows
    as a numbered pin over the canvas while that moment plays, and a tick on the timeline."""
    a: dict = {"text": text}
    for k, v in (("time", time), ("x", x), ("y", y), ("end", end), ("by", by)):
        if v is not None:
            a[k] = v
    return await acall("add_comment", a)


@mcp.tool()
async def reply_comment(comment: str, text: str, by: str | None = None) -> dict:
    """Reply to comment COMMENT (its number or id, from list_comments)."""
    a: dict = {"comment": comment, "text": text}
    if by:
        a["by"] = by
    return await acall("reply_comment", a)


@mcp.tool()
async def resolve_comment(comment: str, resolved: bool = True) -> dict:
    """Mark comment COMMENT (its number or id) resolved, as when the change it asks for is made; resolved=False
    opens it again."""
    return await acall("resolve_comment", {"comment": comment, "resolved": resolved})


@mcp.tool()
async def get_history() -> dict:
    """Every undo step of the open project, oldest first, each named for what it changed (Added Box, Moved Title,
    Animated Logo: Opacity), with when it was made and whether it is undone; plus the saved versions."""
    return await acall("get_history", {})


@mcp.tool()
async def go_to_step(step: int) -> dict:
    """Go back (or forward) to undo step STEP, as get_history numbers them. Changing anything after going back lets
    the undone steps go, as undo does."""
    return await acall("go_to_step", {"step": step})


@mcp.tool()
async def save_version(name: str | None = None) -> dict:
    """Name the project as it is now as a version. Versions are saved inside the project file and stay after the
    undo steps move on, so the project can go back to one later."""
    a: dict = {}
    if name:
        a["name"] = name
    return await acall("save_version", a)


@mcp.tool()
async def restore_version(version: str) -> dict:
    """Bring the project back to a saved version (by its id or name, from get_history). It is a step of its own,
    so undo brings the project forward again."""
    return await acall("restore_version", {"version": version})


@mcp.tool()
async def set_behaviour(part: str, kind: str, text: str | None = None, angle: float | None = None,
                        hinge: str | None = None, near: float | None = None, height: float | None = None,
                        damage: float | None = None, health: float | None = None, amount: float | None = None,
                        out: Literal["back", "lose"] | None = None) -> dict:
    """What a prop in the open 3D world (PART, by id or name) does when someone walks through it in the Walk view:
    kind "door" (swings open ANGLE degrees, 90 if left out, on its "left" or "right" HINGE edge as you come NEAR, and
    shuts after you), "pickup" (collected when reached; the count shows), "message" (TEXT shows while you are near),
    "goal" (reaching it ends the run with the time and what was collected; TEXT is what it says), "jump" (a pad that
    throws you HEIGHT metres up), "drive" (a car or anything else you get into with E within NEAR metres, 3.5 if left
    out, and drive: W and S speed up, brake and reverse, A and D steer, Space is the handbrake, the camera follows
    behind, E gets out; it stops against walls and keeps to the ground, also in exported games), "hazard" (touching it,
    within NEAR metres of its sides, takes DAMAGE hearts of health once a second; you start with HEALTH hearts, 3 if left
    out, and at none go back to the last checkpoint with full health, or lose if OUT is "lose"), "heal" (reaching it
    gives AMOUNT hearts back, once, when you are hurt), "checkpoint" (reaching it is where you come back to, saying
    TEXT), or "none". NEAR is in metres. Health shows as hearts, also in exported games. Nothing changes the props
    themselves."""
    a: dict = {"part": part, "kind": kind}
    for k, v in (("text", text), ("angle", angle), ("hinge", hinge), ("near", near), ("height", height),
                 ("damage", damage), ("health", health), ("amount", amount), ("out", out)):
        if v is not None:
            a[k] = v
    return await acall("set_behaviour", a)


@mcp.tool()
async def replace_media(with_: str, layer: str | int | None = None, media: str | None = None, everywhere: bool = False,
                        keep: Literal["width", "height", "box"] = "width") -> dict:
    """Put another picture or clip from Media (WITH_, by name or id) in place of what a picture layer or clip shows
    (LAYER by id or name), keeping its place, turn, keys, crop, grade, effects and, for a clip, its place on the
    timeline and trims as far as the new footage reaches. KEEP "width" (its height follows the new shape), "height",
    or "box" (both kept). EVERYWHERE true with MEDIA (a picture or clip in Media) changes every layer that shows it.
    Painting on a picture goes over when both are the same size. One step to undo."""
    a: dict = {"with": with_, "keep": keep, "everywhere": everywhere}
    if layer is not None:
        a["layer"] = layer
    if media is not None:
        a["media"] = media
    return await acall("replace_media", a)


@mcp.tool()
async def add_leader(parts: list[Literal["bars", "slate", "countdown"]] | None = None, at: float | None = None,
                     title: str | None = None, version: str | None = None, client: str | None = None,
                     bars_seconds: float | None = None, slate_seconds: float | None = None) -> dict:
    """Put the head of a programme on the timeline, in this order: colour bars (75%, with the strip for setting
    black) over a 1 kHz tone at -20 dBFS, BARS_SECONDS long (10 if left out), a slate with the TITLE, VERSION,
    CLIENT, date, length, picture and sound, SLATE_SECONDS long (5), and a counting leader from 8 down with a
    sweeping hand, the 2 for one frame with its beep (the 2-pop), then black for two seconds. PARTS picks which
    (all three if left out). AT is where they go (the start if left out); everything after moves later to make
    room. Says where the programme now starts. One step to undo."""
    a: dict = {}
    for k, v in (("parts", parts), ("at", at), ("title", title), ("version", version), ("client", client),
                 ("bars_seconds", bars_seconds), ("slate_seconds", slate_seconds)):
        if v is not None:
            a[k] = v
    return await acall("add_leader", a)


@mcp.tool()
async def open_model(path: str, into: Literal["model", "world", "layer"] = "model") -> dict:
    """Bring in a 3D model FILE from this computer (its full path; .glb, .gltf, .obj, .fbx or .stl inside the home folder) and
    keep it linked: when the file is saved again it is read again in place. INTO "model" puts it on Model mode's grid at
    its true size, "world" into the 3D scene (a new one if there is none), "layer" as a 3D layer. For a scan, returns
    how its size is known, how far off it may be, and its measures (metres)."""
    return await acall("open_model", {"path": path, "as": into})


@mcp.tool()
async def make_band(scan: str | None = None, girth: float | None = None,
                    watch: Literal["s49", "s46", "s45", "s44", "s42", "s41", "s40", "r20", "r22"] | None = None,
                    kind: Literal["pin", "loop", "cuff"] | None = None, ends: Literal["lug", "pin", "bar"] | None = None,
                    sizes: dict | None = None, color: str | None = None, lay: Literal["worn", "flat"] | None = None,
                    id: str | None = None) -> dict:
    """Make a watch band on Model mode's grid, round a SCAN of an arm that is there (its name or id; the first arm scan
    if left out) or round a wrist GIRTH in mm. WATCH: s49 to s40 are slide-in watches by case size, r20 and r22 round
    ones with that spring bar. KIND: pin (two straps, pegs and holes), loop (one stretchy piece), cuff (open). ENDS: lug
    (printed slide-in end), pin (a tunnel for an adapter's pin), bar (for a spring bar). SIZES in mm: width, tail (width
    under the wrist), thick, gap (room round the wrist), edge, soft, place (along the arm from the narrowest place),
    drop (degrees), open, pitch, holes, pin, slide, bar. LAY: worn, or flat as it is printed. With ID, changes that band.
    Returns its sizes, how it fits (girth under it, least and most room, wrists its holes fit) and whether it has any
    crease or sudden bend."""
    a: dict = {}
    for k, v in (("scan", scan), ("girth", girth), ("watch", watch), ("kind", kind), ("ends", ends), ("sizes", sizes), ("color", color), ("lay", lay), ("id", id)):
        if v is not None:
            a[k] = v
    return await acall("make_band", a)


@mcp.tool()
async def add_decal(mark: Literal["picture", "words", "stain", "cracks", "arrow", "stripes"] | None = None,
                    picture: str | None = None, text: str | None = None, color: str | None = None,
                    at: list[float] | None = None, facing: Literal["down", "floor", "forward", "wall", "back", "left", "right"] | None = None,
                    turn: list[float] | None = None, size: list[float] | None = None, opacity: float | None = None,
                    wear: float | None = None, name: str | None = None, layer: str | None = None) -> dict:
    """Lay a decal onto a 3D world (LAYER, the first if left out): a PICTURE of the project (by its name or id; a
    PNG keeps its see-through parts), TEXT in a COLOR ("words"), or a ready mark ("stain", "cracks", "arrow", a road
    arrow, or "stripes", a zebra crossing). It is a box SIZE [w, h, depth] metres at AT [x, y, z] that throws its
    picture along its depth onto every surface inside it that faces it, following their shape: FACING "down" (onto
    the floor, the default) or "wall"/"forward" (onto what is in front), "back", "left", "right", or TURN [x, y, z]
    degrees. OPACITY and WEAR are percentages. One step to undo."""
    a: dict = {}
    for k, v in (("mark", mark), ("picture", picture), ("text", text), ("color", color), ("at", at), ("facing", facing), ("turn", turn),
                 ("size", size), ("opacity", opacity), ("wear", wear), ("name", name), ("layer", layer)):
        if v is not None:
            a[k] = v
    return await acall("add_decal", a)


@mcp.tool()
async def add_flock(kind: Literal["birds", "gulls", "crows", "starlings", "bats", "butterflies", "fish"] = "birds",
                    at: list[float] | None = None, size: list[float] | None = None, count: int | None = None,
                    speed: float | None = None, creature_size: float | None = None, seed: int | None = None,
                    name: str | None = None, layer: str | None = None) -> dict:
    """Add a flock to a 3D world (LAYER, the first if left out): birds, gulls, crows, a starling murmuration, bats,
    butterflies or a school of fish, each steering by its neighbours so the flock wheels, splits and joins as a real
    one does. They keep inside a box SIZE [w, h, d] metres round AT [x, y, z]; COUNT (1 to 800), SPEED m/s and
    CREATURE_SIZE (times its usual size) change them, and another SEED gives another flight. One step to undo."""
    a: dict = {"kind": kind}
    for k, v in (("at", at), ("size", size), ("count", count), ("speed", speed), ("creature_size", creature_size), ("seed", seed), ("name", name), ("layer", layer)):
        if v is not None:
            a[k] = v
    return await acall("add_flock", a)


@mcp.tool()
async def break_prop(prop: str, at: float | str | None = None, pieces: int | None = None, force: float | None = None,
                     hit_speed: float | None = None, off: bool = False, layer: str | None = None) -> dict:
    """Make a top-level prop of a 3D world (PROP by id or name; LAYER the world, the first if left out) break into
    pieces with real physics: AT seconds into the film, or "hit" to break when something moving at least HIT_SPEED
    m/s (3 if left out) reaches it. PIECES (2 to 40, 12 if left out) fly apart at FORCE m/s (1.5) and fall, tumble and
    settle. The prop is drawn whole until it breaks. OFF true makes it whole for good again. One step to undo."""
    a: dict = {"prop": prop, "off": off}
    for k, v in (("at", at), ("pieces", pieces), ("force", force), ("hit_speed", hit_speed), ("layer", layer)):
        if v is not None:
            a[k] = v
    return await acall("break_prop", a)


@mcp.tool()
async def set_magnet(prop: str, grade: str | None = "N42", steel: bool | None = None) -> dict:
    """Make a prop in the open 3D world (PROP by id or name) a permanent magnet of GRADE ("N35", "N38", "N40", "N42",
    "N45", "N48", "N50", "N52", "Samarium cobalt" or "Ferrite"; null: not a magnet), magnetized along its own up: a
    cylinder is a disc magnet (its width the diameter, its height the thickness), anything else a block. STEEL true
    makes it magnetic steel that magnets pull on (as thick, flat, unsaturated steel). Magnets and steel push and pull
    in the world's physics with forces checked against the published formulas (check_physics). Returns the pull on
    the prop now if it is a magnet, in newtons, with the low and high ends the grades' spread of strength allows."""
    a: dict = {"prop": prop}
    a["grade"] = grade
    if steel is not None:
        a["steel"] = steel
    return await acall("set_magnet", a)


@mcp.tool()
async def check_physics(only: str | None = None) -> dict:
    """Run Riptide's physics on cases whose answers are known in advance (falling, throwing, pendulums, springs,
    motors holding a load, friction on flat ground and slopes, rolling, bouncing, collisions, a stack of boxes,
    magnets' fields and pulls) and say how far off each came out, against its tolerance. ONLY: just the checks whose
    name has these words. The same solver runs every world, part and drop test."""
    a: dict = {}
    if only:
        a["only"] = only
    return await acall("check_physics", a)


@mcp.tool()
async def set_rules(prop: str, rules: list[dict], layer: str | None = None) -> dict:
    """Give a prop of a 3D world (PROP by id or name; LAYER the world, the first if left out) rules for the Walk view and
    exported games, replacing any it had (an empty list takes them away). Each rule is {"when": one of "near" (you come
    within "near" metres, 2 if left out), "leave" (you walk away), "press" (you press E within "near" metres), "start"
    (the walk starts), "after" ("secs" after the start), "every" (every "secs"), "count" (the count named "count"
    reaches "reach", going up or down), "sees" (a prop that moves by itself first sees you), "caught" (it catches you);
    "once": true to fire only the first time; "do": a list of {"act": "move" (to "x", "y", "z" metres
    from where it was built, over "secs"), "turn" (to "deg" degrees about up, over "secs"), "hide", "show", "toggle",
    "say" ("text" for "secs"), "add" ("amount", 1 if left out, to the count named "count", "Score" if left out), "set"
    (the count to "amount"), "teleport" (you to the target), "back" (you to where the walk started, or the last
    checkpoint), "hurt" or "heal" (take or give "amount" hearts of health, 1 if left out), "win" or "lose"
    (ends the walk saying "text"); "target":
    another prop by id or name, this one if left out; "after": seconds to wait first}}. The props themselves never
    change; every walk starts afresh."""
    a: dict = {"prop": prop, "rules": rules}
    if layer is not None:
        a["layer"] = layer
    return await acall("set_rules", a)


@mcp.tool()
async def set_mind(prop: str, kind: Literal["guard", "chaser", "flee", "follow", "wander", "none"] = "guard",
                   route: list[list[float]] | None = None, walk: float | None = None, run: float | None = None,
                   sight: float | None = None, fov: float | None = None, hear: float | None = None,
                   catch: float | None = None, forget: float | None = None, roam: float | None = None,
                   pause: float | None = None, near: float | None = None, face: float | None = None,
                   on_catch: Literal["lose", "back", "hurt", "rules"] | None = None, text: str | None = None,
                   damage: float | None = None, layer: str | None = None) -> dict:
    """Make a prop of a 3D world (PROP by id or name; LAYER the world) move by itself in the Walk view and exported
    games. "guard" walks ROUTE ([across, along] points in metres from where it stands, looped, waiting PAUSE seconds at
    each) at WALK m/s and chases you at RUN m/s when it sees you: within SIGHT metres, inside its FOV degrees in front
    or within HEAR metres behind, with nothing in the way. Out of sight for FORGET seconds, it goes back to its round.
    "chaser" sees all round and roams ROAM metres about its place. "flee" runs from you inside SIGHT metres, "follow"
    keeps within NEAR metres of you, "wander" roams. All go round walls and keep to the ground. When a guard or chaser
    gets within CATCH metres, ON_CATCH "lose" ends the walk saying TEXT ("Caught"), "back" takes you back to the start
    saying it, "hurt" takes DAMAGE hearts of health (1 if left out; see set_behaviour), "rules" leaves it to the prop's
    "caught" rules (set_rules). FACE turns which way counts as its front.
    "none" takes it away. The props themselves never change; every walk starts afresh."""
    a: dict = {"prop": prop, "kind": kind}
    for k, v in (("route", route), ("walk", walk), ("run", run), ("sight", sight), ("fov", fov), ("hear", hear),
                 ("catch", catch), ("forget", forget), ("roam", roam), ("pause", pause), ("near", near), ("face", face),
                 ("on_catch", on_catch), ("text", text), ("damage", damage), ("layer", layer)):
        if v is not None:
            a[k] = v
    return await acall("set_mind", a)


@mcp.tool()
async def set_mesh_modifiers(part: str | None = None, mirror: str | None = None, copies: int | None = None,
                             copy_step: list[float] | None = None, thickness: float | None = None,
                             bevel: float | None = None, bevel_segments: int | None = None,
                             deform: Literal["", "bend", "twist", "taper", "stretch", "coil", "wave"] | None = None,
                             deform_amount: float | None = None, deform_axis: Literal["x", "y", "z"] | None = None,
                             subdivide: int | None = None, smooth: bool | None = None, apply: bool = False) -> dict:
    """A 3D shape's live modifiers, as in a modelling program: the shape picked in the 3D view (or PART, by id or
    name). mirror "x" | "y" | "z" makes the other half ("" turns it off); copies N in a row, copy_step [x, y, z]
    metres apart; bevel rounds every sharp edge (30 degrees or more) back that many metres, over bevel_segments
    (1 a flat chamfer); thickness gives the surface walls that thick in metres (a closed shape becomes hollow, a sheet a
    slab; below 0 outward); deform bends it into an arc (deform_amount degrees over its length), twists it (degrees end
    to end), tapers it (percent bigger at the + end, smaller at the -), stretches it (percent longer, thinner so its
    volume stays), winds it into a coil like a spring (degrees, 360 a turn; the turns never touch) or lays it along two
    waves (percent of its length from crest to trough), along deform_axis (y if left out; "" turns it off); subdivide 0 to 4 rounds it off; smooth shades
    it smooth. They change what is shown until apply=True bakes them into its points."""
    a: dict = {"apply": apply}
    if part is not None:
        a["part"] = part
    if mirror is not None:
        a["mirror"] = mirror or None
    if deform is not None:
        a["deform"] = deform or None
    for k, v in (("copies", copies), ("copy_step", copy_step), ("bevel", bevel), ("bevel_segments", bevel_segments), ("thickness", thickness),
                 ("deform_amount", deform_amount), ("deform_axis", deform_axis), ("subdivide", subdivide), ("smooth", smooth)):
        if v is not None:
            a[k] = v
    return await acall("mesh_modifiers", a)


@mcp.tool()
async def mesh_topology(action: Literal["inspect", "make_editable", "select", "ring", "boundary", "split", "move"] = "inspect",
                        part: str | int | None = None, revision: str | None = None, edges: list[str] | None = None,
                        by: list[float] | None = None, offset: int = 0, limit: int = 100) -> dict:
    """Inspect and edit the base cage of a shape in the open Model or Edit scene workspace. Inspect is read-only,
    gives its revision, edge IDs (two point indices), positions in metres, adjoining faces, and topology counts;
    paginate at most 500 edges with next_offset. Make_editable explicitly converts a primitive. For select, ring,
    boundary, split or move, supply the exact revision and edge IDs returned by inspect (up to 2000). Ring follows
    opposite edges of quads; boundary follows a connected open border. Split inserts shared midpoints and preserves
    per-corner UV seams; it refuses non-manifold edges and meshes with shape keys. Move translates each unique
    picked point once, by [x,y,z] metres in the cage's local axes. Changes go through editor undo history.
    Shape-key editing must be finished first. No operations on imported rigs or unrelated projects."""
    if not 1 <= limit <= 500 or offset < 0:
        raise RiptideError("limit: 1 to 500; offset: zero or greater")
    if edges is not None and len(edges) > 2000:
        raise RiptideError("Give at most 2000 edge IDs from inspect")
    a = {"action": action, "offset": offset, "limit": limit}
    for k, v in (("part", part), ("revision", revision), ("edges", edges), ("by", by)):
        if v is not None:
            a[k] = v
    return await acall("mesh_topology", a)


@mcp.tool()
async def uv_layout(action: Literal["inspect", "mark", "unmark", "unwrap", "pack", "transform", "clear"] = "inspect",
                    part: str | int | None = None, revision: str | None = None, edges: list[str] | None = None,
                    island: int | None = None, by: list[float] | None = None, scale: float = 1,
                    angle: float = 0, margin: float = .02, confirm_texture: bool = False,
                    offset: int = 0, limit: int = 50) -> dict:
    """Inspect or edit the selected editable shape's real UV map in the open Model or Edit scene editor.
    The read-only inspection returns UV revision, seam IDs, island IDs and bounds, conservative stretch/overlap
    diagnostics, and paginated island summaries. Obtain edge IDs with mesh_topology inspect. Mutations require
    the current UV revision. Mark/unmark add explicit seam cuts for the next planar unwrap; they do not change
    existing UV coordinates. Unwrap uses connected dominant-axis charts, not a conformal solver. Pack preserves
    relative island scale and rotations and packs non-overlapping bounding boxes inside 0–1 with padding. Transform
    moves U/V by [du,dv], uniformly scales about the island's centre and turns by degrees. Clear explicitly removes
    the UV layout and seams; undo restores them. Texture/paint can move when changing its UVs: confirm_texture
    is required for those mutations on textured parts. Supports up to 5000 faces/50000 corners. No imported rigs."""
    if not 1 <= limit <= 100 or offset < 0:
        raise RiptideError("limit: 1 to 100; offset: zero or greater")
    if edges is not None and len(edges) > 2000:
        raise RiptideError("Give at most 2000 edge IDs")
    a = {"action": action, "scale": scale, "angle": angle, "margin": margin,
         "confirm_texture": confirm_texture, "offset": offset, "limit": limit}
    for k, v in (("part", part), ("revision", revision), ("edges", edges), ("island", island), ("by", by)):
        if v is not None:
            a[k] = v
    return await acall("uv_layout", a)


@mcp.tool()
async def armature(action: Literal["inspect", "create", "add_joint", "edit_joint", "remove_joint", "bind", "set_weight", "select_vertices", "pose", "key_pose", "reach", "unbind", "remove"] = "inspect",
                   part: str | int | None = None, revision: str | None = None, joint: str | None = None,
                   parent: str | None = None, name: str | None = None, at: list[float] | None = None,
                   turn: list[float] | None = None, vertices: list[int] | None = None,
                   weight: float | None = None, time: float | None = None, confirm: bool = False,
                   target: list[float] | None = None, pole: list[float] | None = None, key: bool = False,
                   offset: int = 0, limit: int = 50) -> dict:
    """Edit custom armatures on editable meshes in Model or Edit scene, not imported/humanoid rigs. Inspect returns
    exact revision, joint IDs, parent-local rest offsets in metres and turns in degrees, and paginated point/weight IDs.
    Every mutation needs that revision. Create adds a root. Add_joint needs an existing parent; edit_joint changes name,
    parent (an earlier joint) or rest offsets/turns; remove_joint removes an unbound leaf. Bind creates up to four
    normalized proximity weights per point. Set_weight assigns one joint 0–1 to exact vertex IDs and proportionally
    normalizes others. Select_vertices opens the rest cage. Pose rotates a joint relative to rest; time keys the pose.
    Key_pose captures it at the given timeline time. Reach requires a tip joint with two parent joints, target XYZ
    in mesh-local metres, optional pole XYZ bend guide, and optional key/time. It bakes both rotations and reports
    reached coordinates, error and reachability; no live constraint. Unbind/remove needs confirm when bound, clears weights and poses,
    and Undo restores them. 64 joints, 5000 mesh points, 10000 faces, 2000 selected points, 512 pose keys. Shape keys
    and live topology modifiers are unsupported concurrently. UVs stay intact."""
    if not 1 <= limit <= 100 or offset < 0:
        raise RiptideError("limit: 1 to 100; offset: zero or greater")
    if vertices is not None and len(vertices) > 2000:
        raise RiptideError("Give at most 2000 vertex IDs")
    a = {"action": action, "confirm": confirm, "offset": offset, "limit": limit, "key": key}
    for k, v in (("part", part), ("revision", revision), ("joint", joint), ("parent", parent), ("name", name),
                 ("at", at), ("turn", turn), ("vertices", vertices), ("weight", weight), ("time", time),
                 ("target", target), ("pole", pole)):
        if v is not None:
            a[k] = v
    return await acall("armature", a)


@mcp.tool()
async def simplify_model(keep: float, part: str | None = None) -> dict:
    """Simplify a 3D shape to fewer triangles with the same look, as for a game, the web or a lighter file: the
    shape picked in the 3D view (or PART, by id or name) keeps KEEP of its triangles (0 to 1, or a percent). Flat
    sides collapse to almost nothing, curves keep their shape longest, open edges keep their line."""
    a: dict = {"keep": keep}
    if part is not None:
        a["part"] = part
    return await acall("simplify_model", a, timeout=300)


@mcp.tool()
async def fit_music(seconds: float, clip: str | None = None, track: str | None = None) -> dict:
    """Make a song on an audio track last SECONDS without fading it out early: the beats are found, and the song
    jumps between two moments a whole stretch apart that sound alike (ahead to shorten it, back to play a part again
    to lengthen it), sample for sample, keeping its intro and its own ending; the clip becomes pieces that cross-fade
    in 40 ms. CLIP is a clip's id or TRACK a track's name or id (else the selected clip, or the first). The length
    comes out within a bar or two of SECONDS; the answer gives it, the tempo and each jump."""
    a: dict = {"seconds": seconds}
    if clip:
        a["clip"] = clip
    if track:
        a["track"] = track
    return await acall("fit_music", a, timeout=300)


@mcp.tool()
async def import_lottie(path: str, at: float = 0) -> dict:
    """Bring a Lottie animation (the .json that motion apps export for apps and web pages) in as layers that can be
    changed: rectangles, ovals and drawn lines with their fills, strokes, gradients and trims, solids, embedded
    pictures and text, every move, turn, size, fade and colour keyed and eased as in the file. Parented layers follow
    their parents; layers with several shapes, and nested compositions, get a see-through leader their pieces follow.
    Into an empty project it sets the canvas size and length; into one with layers it all follows one leader in the
    canvas's middle, sized to fit, starting AT seconds. Returns what was made and what the file had that could not be
    kept (masks, effects, expressions, repeaters). Outlines that change shape come in as keyed paths."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if p.lower().endswith(".lottie"):
        raise RiptideError("A .lottie file is a zip: unzip it and pass the .json inside (in its animations folder)")
    with open(p, encoding="utf-8", errors="replace") as f:
        text = f.read()
    return await acall("import_lottie", {"text": text, "name": os.path.splitext(os.path.basename(p))[0], "at": at}, timeout=300)


@mcp.tool()
async def export_pdf(path: str, scale: float = 2, frames: list[str] | None = None, at_time: float | None = None,
                     bleed_mm: float | None = None, crop_marks: bool = False, dpi: float | None = None,
                     cmyk: bool = False) -> dict:
    """Write the frames (screens, cards, slides) as one PDF at PATH, a page each in reading order (left to right, then
    top to bottom), each page the frame's size with a lossless picture of it SCALE times its size inside (2 is sharp on
    screens and in print), with a bookmark per page named after its frame. FRAMES picks which (ids or names); with no
    frames in the project, one page of the whole composition. The pages are pictures with their words laid over them
    unseen, where they are drawn, so readers search, pick and copy them; links work (a layer that opens a link or
    goes to a screen when tapped, web and mail addresses in text, and a table of contents' lines). For print: BLEED_MM (0 to 20, 3 is usual) prints what reaches past each frame's edge, and its fill,
    round the page; CROP_MARKS adds marks on the trim lines past the bleed; DPI (300 for print) sets the picture's
    sharpness instead of SCALE. The file then carries trim and bleed boxes for the print shop. CMYK writes the
    pages in the four inks of the print colours profile (see print_colours), with that profile inside."""
    a = {"scale": scale}
    if bleed_mm is not None:
        a["bleed_mm"] = bleed_mm
    if crop_marks:
        a["crop_marks"] = True
    if dpi is not None:
        a["dpi"] = dpi
    if cmyk:
        a["cmyk"] = True
    if frames:
        a["frames"] = frames
    if at_time is not None:
        a["time"] = at_time
    out = await acall("export_pdf", a, timeout=300)
    target = os.path.abspath(os.path.expanduser(path))
    if not target.lower().endswith(".pdf"):
        target += ".pdf"
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out["pdf"]))
    return {"file": target, "bytes": out["bytes"], "pages": out["pages"], "note": out["note"]}


@mcp.tool()
async def connect(from_layer: str, to_layer: str, route: Literal["straight", "elbow", "curve"] = "straight", colour: str | None = None,
                  width: float | None = None, gap: float | None = None,
                  end: Literal["arrow", "triangle", "circle", "square", "diamond", "bar", "none"] | None = None,
                  start: Literal["arrow", "triangle", "circle", "square", "diamond", "bar", "none"] | None = None) -> dict:
    """Join two layers (FROM_LAYER and TO_LAYER, ids or names) with a line that stays joined as they move, for
    flowcharts, mind maps and explainers: ROUTE straight, elbow (across, down, across with rounded bends) or curve,
    from the edge of one to the edge of the other, GAP px clear of each, with an arrow at its END unless another end
    or none is given (and START for the other end). COLOUR and WIDTH style it. It is a drawn line, under both layers;
    move or key either and it follows every frame. One step of undo."""
    a: dict = {"from": from_layer, "to": to_layer, "route": route}
    for k, v in {"colour": colour, "width": width, "gap": gap, "end": end, "start": start}.items():
        if v is not None:
            a[k] = v
    return await acall("connect", a)


@mcp.tool()
async def check_contrast(layers: list[str] | None = None, level: Literal["AA", "AAA"] = "AA", fix: bool = False) -> dict:
    """How readable text is: each text layer in LAYERS (ids or names; every text layer on the page when not given),
    measured against what is really behind it, with its contrast as the web's accessibility rules count it (AA: 4.5
    to 1 for body text, 3 to 1 for text of 24 px, or 18.66 px and bold; AAA: 7 and 4.5), whether it passes, and the
    nearest colour of the same hue that would. FIX gives every failing line that colour, in one step to undo (text
    too see-through, or over something too busy, gets none)."""
    a: dict = {"level": level, "fix": fix}
    if layers is not None:
        a["layers"] = layers
    return await acall("check_contrast", a)


@mcp.tool()
async def colour_blind_view(see_as: Literal["none", "protan", "deutan", "tritan", "achroma"] = "none") -> dict:
    """Show the editor's canvas as people with colour blindness see it: protan (red-blind), deutan (green-blind),
    tritan (blue-blind) or achroma (no colour); none goes back to normal. Only the screen changes, never an export;
    take a snapshot to look."""
    return await acall("colour_blind_view", {"as": see_as})


@mcp.tool()
async def zoom_to_action(layer: str | None = None, most: float = 2.0, hold: float = 1.2, ease: float = 0.5,
                         find_only: bool = False) -> dict:
    """Zoom a video clip (a screen recording above all) in on where things happen and back out when the whole
    picture changes or nothing happens for HOLD seconds, as the clip's own scale and place keys (its old ones are
    replaced). MOST is the closest zoom (1.1 to 4); EASE the seconds each move takes. Says each hold: from, to, the
    middle of the view (0..1 across and down) and the zoom. FIND_ONLY changes nothing. LAYER by id or name, the
    selected one unless given."""
    a: dict = {"most": most, "hold": hold, "ease": ease, "find_only": find_only}
    if layer is not None:
        a["layer"] = layer
    return await acall("zoom_to_action", a)


@mcp.tool()
async def make_slideshow(pictures: list[str] | None = None, seconds: float = 4, transition: str = "dissolve",
                         motion: str = "move", song: str | None = None, on_beats: bool = True, start: float | None = None,
                         whole_pictures: bool = True) -> dict:
    """Make a slideshow from pictures already in Media (by asset id, file name or the name of a picture layer; all of
    them when PICTURES is left out), one after another from START (the playhead unless given). Each fills the frame
    and, with MOTION "move", pans and zooms toward its detail ("still" holds it). TRANSITION is "dissolve" or "cut".
    SONG (a sound in Media, by id or name) sets the length, shared evenly, and with ON_BEATS each change lands on a
    beat; without a song each picture shows for SECONDS. WHOLE_PICTURES puts a picture much taller or wider than the
    canvas whole over a softened copy of itself instead of cropping it. Says each layer's in and out and the change
    times."""
    a: dict = {"seconds": seconds, "transition": transition, "motion": motion, "on_beats": on_beats, "whole_pictures": whole_pictures}
    if pictures is not None:
        a["pictures"] = pictures
    if song is not None:
        a["song"] = song
    if start is not None:
        a["start"] = start
    return await acall("make_slideshow", a)


@mcp.tool()
async def check_loop_seam(start: float | None = None, end: float | None = None, fps: float | None = None) -> dict:
    """With playback paused, measure the 2D composition's visually rendered loop join, including first/last exported
    frame RGB pixel differences, adjacent-step differences, and the theoretical endpoint. Does not alter the project
    or evaluate the audio seam. Imported video, nested pages and native 3D are outside this checker."""
    return await acall("check_loop_seam", {k: v for k, v in {"start": start, "end": end, "fps": fps}.items() if v is not None})


@mcp.tool()
async def make_seamless(layer: str | None = None, overlap: float = 0.15, even_light: float = 1.0, fill_canvas: bool = False,
                        check_only: bool = False) -> dict:
    """Make a picture layer (stones, grass, bark, cloth, a wall) into a tile that repeats with no seams, as a new
    picture in its place. OVERLAP (0.04 to 0.3 of the side) is how much room the healing cut has; EVEN_LIGHT (0 to 1)
    takes away a slow change of light across the picture first. FILL_CANVAS also adds a box over the canvas filled
    with the tile repeated. CHECK_ONLY says how visible the join is now (the step at its edges against a step
    inside it; about 1 means none shows) and changes nothing. LAYER by id or name, the selected one unless given."""
    a: dict = {"overlap": overlap, "even_light": even_light, "fill_canvas": fill_canvas, "check_only": check_only}
    if layer is not None:
        a["layer"] = layer
    return await acall("make_seamless", a)


@mcp.tool()
async def find_key(clip: str, use: bool = False) -> dict:
    """Find the musical key of a sound clip (by id, see get_timeline), and its tempo when it has a steady beat: says
    the key (as "A minor"), how sure (0 to 1), the next likeliest key, the tempo or null, and how much each of the
    twelve notes sounds. USE also sets the project's tempo and the key the piano roll starts in."""
    return await acall("find_key", {"clip": clip, "use": use})


@mcp.tool()
async def change_tempo(clip: str, to_bpm: float | None = None, from_bpm: float | None = None, speed: float | None = None,
                       find_only: bool = False) -> dict:
    """Play a sound clip (by id, see get_timeline) at another tempo with its pitch kept: TO_BPM (the project's tempo
    unless given), FROM_BPM its own tempo (found from its beat unless given), or SPEED as a plain factor (0.25 to 4)
    instead of tempos. It becomes a new sound in Media that the clip plays from the same start. FIND_ONLY says the
    tempo found and changes nothing."""
    a: dict = {"clip": clip, "find_only": find_only}
    if to_bpm is not None:
        a["to_bpm"] = to_bpm
    if from_bpm is not None:
        a["from_bpm"] = from_bpm
    if speed is not None:
        a["speed"] = speed
    return await acall("change_tempo", a)


@mcp.tool()
async def pump_to_beat(track: str, from_track: str | None = None, depth: float | None = None, release: float | None = None,
                       off: bool = False) -> dict:
    """Make a sound track (by name or id) dip on every kick of another track and swell back before the next, as a
    sidechain does in dance music. FROM_TRACK is the track whose kicks drive it (muted or not). DEPTH in % (60 unless
    given) is how far it dips, RELEASE in seconds (0.25 unless given) how long it takes to come back. OFF stops it.
    Says how many kicks were found and how far apart they are."""
    a: dict = {"track": track, "off": off}
    if from_track is not None:
        a["from"] = from_track
    if depth is not None:
        a["depth"] = depth
    if release is not None:
        a["release"] = release
    return await acall("pump_to_beat", a)


@mcp.tool()
async def spin_blur(layer: str | None = None, spin: float | None = None, middle_x: float | None = None,
                    middle_y: float | None = None, reach: float | None = None) -> dict:
    """Smear a layer round a middle, as a turning wheel or fan blurs: SPIN in degrees (-360 to 360; 0 turns it off),
    MIDDLE_X and MIDDLE_Y in % of the layer's box (50 is its middle), REACH in % of half the box's shorter side (how far
    out the blur goes, fading just past it; 0 for the whole layer). Key spinAmt, spinX, spinY or spinR with
    update_layer to change them over time. LAYER by id or name, the selected one unless given."""
    a: dict = {}
    for k, v in (("layer", layer), ("spin", spin), ("middle_x", middle_x), ("middle_y", middle_y), ("reach", reach)):
        if v is not None:
            a[k] = v
    return await acall("spin_blur", a)


@mcp.tool()
async def on_surface(layer: str | None = None, bend: float | None = None, light: float | None = None,
                     fold_size: float | None = None) -> dict:
    """Lay a logo, print or words on what is under it (a photo of cloth, paper, a wall, a clip or a render), as a
    mockup does: BEND (px, -60 to 60, 10 unless given) is how far it follows the surface's folds, LIGHT (0 to 150 %,
    90 unless given) how much of the surface's shadows, highlights and weave it takes, FOLD_SIZE (px, 120 unless
    given) the biggest fold it follows. 0 for both BEND and LIGHT lays it flat again. LAYER by id or name, the selected
    one unless given."""
    a: dict = {}
    if layer is not None:
        a["layer"] = layer
    if bend is not None:
        a["bend"] = bend
    if light is not None:
        a["light"] = light
    if fold_size is not None:
        a["fold_size"] = fold_size
    return await acall("on_surface", a)


@mcp.tool()
async def remove_background(layer: str | None = None, backdrop: str = "none", shadow: bool = True,
                            box: list[float] | None = None, restore: bool = False) -> dict:
    """Make everything round a picture's subject (a product, a person, a pet) see-through, as a new picture in its
    place; a selection made on it first is used instead of finding the subject. BACKDROP: none, white, gradient (a soft
    studio sweep) or a colour like "#f4efe6", put under it across the canvas, with SHADOW a soft shadow where it
    stands. BOX [left, top, right, bottom] in the picture's own pixels says where to look. RESTORE brings the
    background back. LAYER by id or name, the selected one unless given."""
    a: dict = {"backdrop": backdrop, "shadow": shadow, "restore": restore}
    if layer is not None:
        a["layer"] = layer
    if box is not None:
        a["box"] = box
    return await acall("remove_background", a)


@mcp.tool()
async def sound_trick(clip: str, trick: Literal["reverse", "swell", "tape_stop", "tape_start", "stutter"],
                      seconds: float | None = None, at: float | None = None, slice: float | None = None,
                      repeats: int | None = None) -> dict:
    """A production trick on a sound clip (CLIP by id), made into a new sound for it (undo brings the old one back):
    reverse plays it backwards; swell puts a reverse reverb swell SECONDS long (2) before it on a track of its own,
    the clip's start echoing backwards into it; tape_stop slows its last SECONDS (1) down to a halt, tape_start runs
    its first SECONDS (0.6) up from a standstill; stutter repeats the slice at AT (timeline seconds, the playhead
    unless given), SLICE seconds long (a sixteenth of a beat at the song's tempo, else 0.125), REPEATS times (4)."""
    a: dict = {"clip": clip, "trick": trick}
    for k, v in (("seconds", seconds), ("at", at), ("slice", slice), ("repeats", repeats)):
        if v is not None:
            a[k] = v
    return await acall("sound_trick", a, timeout=120)


@mcp.tool()
async def long_shadow(layer: str, kind: Literal["long", "radial", "none"] | None = None, length: float | None = None,
                      angle: float | None = None, color: str | None = None, opacity: float | None = None,
                      fade: float | None = None, softness: float | None = None, light_x: float | None = None,
                      light_y: float | None = None) -> dict:
    """A long shadow on a layer (LAYER by id or name): long runs off for LENGTH px (300) away from ANGLE degrees, where
    the light comes from (135 is from the upper left, so it falls to the lower right), the flat design look; radial
    casts it away from a light at LIGHT_X and LIGHT_Y percent of the frame (30, 20); none takes it off. COLOR (#000000),
    OPACITY 0 to 100 (45), FADE 0 to 100 how much it dies away along its length (100), SOFTNESS px of blur (0)."""
    a: dict = {"layer": layer}
    for k, v in (("kind", kind), ("length", length), ("angle", angle), ("color", color), ("opacity", opacity), ("fade", fade),
                 ("softness", softness), ("light_x", light_x), ("light_y", light_y)):
        if v is not None:
            a[k] = v
    return await acall("long_shadow", a)


@mcp.tool()
async def spotlight(kind: Literal["spot", "lens", "none"] | None = None, layer: str | None = None, x: float | None = None,
                    y: float | None = None, w: float | None = None, h: float | None = None,
                    shape: Literal["round", "box"] | None = None, dark: float | None = None, soft: float | None = None,
                    zoom: float | None = None, rim: float | None = None, rim_color: str | None = None,
                    look_x: float | None = None, look_y: float | None = None, name: str | None = None) -> dict:
    """Show where to look: kind spot darkens everything round a box (X, Y its middle, W, H its size, in canvas px) by
    DARK percent (65) with a SOFT px edge (40); kind lens is a magnifier showing what is under it ZOOM percent larger
    (200), or a place LOOK_X and LOOK_Y px away, with a RIM px border (4) of RIM_COLOR (#ffffff). SHAPE round or box.
    With no LAYER a new adjustment layer is made (a third of the frame, in the middle, unless X, Y, W, H are given);
    LAYER changes an existing one. Key the layer's x, y, w, h with update_layer to follow something."""
    a: dict = {}
    for k, v in (("kind", kind), ("layer", layer), ("x", x), ("y", y), ("w", w), ("h", h), ("shape", shape), ("dark", dark),
                 ("soft", soft), ("zoom", zoom), ("rim", rim), ("rim_color", rim_color), ("look_x", look_x), ("look_y", look_y), ("name", name)):
        if v is not None:
            a[k] = v
    return await acall("spotlight", a)


@mcp.tool()
async def caustics(layer: str, amount: float | None = None, size: float | None = None, speed: float | None = None,
                   color: str | None = None, variation: int | None = None) -> dict:
    """Water's dancing net of light on a layer (LAYER by id or name; a picture, clip, text, shape, or an adjustment
    layer for everything under it), as on a pool's floor or an aquarium wall: AMOUNT 0 to 300 (60 when first set; 0
    takes it off), SIZE px of its cells on a 1080 tall frame (220), SPEED 0 to 1000 percent (100; 0 holds it), COLOR
    of the light (#d8f4ff)."""
    a: dict = {"layer": layer}
    for k, v in (("amount", amount), ("size", size), ("speed", speed), ("color", color), ("variation", variation)):
        if v is not None:
            a[k] = v
    return await acall("caustics", a)


@mcp.tool()
async def old_film(layer: str, look: Literal["silent", "home", "sepia", "none"] | None = None, dust: float | None = None,
                   scratches: float | None = None, hairs: float | None = None, flicker: float | None = None,
                   burnt_edges: float | None = None, tone: Literal["none", "bw", "sepia"] | None = None,
                   variation: int | None = None) -> dict:
    """Make a layer (LAYER by id or name; a picture, clip, text, shape or adjustment layer, which covers everything
    under it) look like an old print: LOOK silent (black and white, heavy damage), home (a home movie in its own
    colours) or sepia, or none to take it all off; then DUST, SCRATCHES, HAIRS, FLICKER and BURNT_EDGES 0 to 100 and
    TONE (none, bw, sepia) change one part. With nothing given it starts from silent. The damage changes at 24 frames a
    second."""
    a: dict = {"layer": layer}
    for k, v in (("look", look), ("dust", dust), ("scratches", scratches), ("hairs", hairs), ("flicker", flicker),
                 ("burnt_edges", burnt_edges), ("tone", tone), ("variation", variation)):
        if v is not None:
            a[k] = v
    return await acall("old_film", a)


@mcp.tool()
async def texture(layer: str, kind: Literal["canvas", "burlap", "paper", "brick", "sand", "picture", "none"] | None = None,
                  picture: str | None = None, relief: float | None = None, scale: float | None = None,
                  angle: float | None = None, variation: int | None = None) -> dict:
    """Print a layer (LAYER by id or name; a shape, text, picture, clip or adjustment layer) onto a surface: canvas,
    burlap, paper, brick, sand(stone), or picture, the relief of PICTURE (a picture in the project by name, or a
    picture layer); none takes it off. RELIEF 0 to 200 how deep the bumps are (50), SCALE 5 to 2000 percent how big
    (100), ANGLE the degrees the light comes from (120)."""
    a: dict = {"layer": layer}
    for k, v in (("kind", kind), ("picture", picture), ("relief", relief), ("scale", scale), ("angle", angle), ("variation", variation)):
        if v is not None:
            a[k] = v
    return await acall("texture", a)


@mcp.tool()
async def scribble(layer: str, kind: Literal["scribble", "hatch", "cross", "engrave", "none"] | None = None,
                   ink: str | None = None, paper: str | None = None, width: float | None = None, gap: float | None = None,
                   angle: float | None = None, wobble: float | None = None, redraw: float | None = None,
                   drawn: float | None = None, under: float | None = None, variation: int | None = None) -> dict:
    """Draw a layer (LAYER by id or name; a shape, text, picture, clip or adjustment layer) in lines: scribble fills it
    with a marker going back and forth from edge to edge (each letter on its own), hatch with even parallel lines,
    cross with two sets crossing, engrave with lines thicker where a picture is darker (dark ink on paper unless INK
    or PAPER are given); none takes it off. INK and PAPER are colours such as #1e1b17, or "" for the layer's own
    colours and nothing behind. WIDTH and GAP are the line and its spacing in px on a 1080 tall frame (5, 12), ANGLE
    in degrees (45), WOBBLE 0 to 100 how much the hand shakes (40), REDRAW times a second the lines are drawn again
    for a boiling look (6; 0 holds them), DRAWN 0 to 100 how much is drawn so far (key it for a write-on), UNDER 0 to
    100 how much the layer shows under the lines (0)."""
    a: dict = {"layer": layer}
    for k, v in (("kind", kind), ("ink", ink), ("paper", paper), ("width", width), ("gap", gap), ("angle", angle),
                 ("wobble", wobble), ("redraw", redraw), ("drawn", drawn), ("under", under), ("variation", variation)):
        if v is not None:
            a[k] = v
    return await acall("scribble", a)


@mcp.tool()
async def stylize(layer: str, kind: Literal["solarize", "edges", "neon", "relief", "none"] | None = None,
                  amount: float | None = None, detail: float | None = None, angle: float | None = None) -> dict:
    """A classic picture filter on a layer (LAYER by id or name; a picture, clip, text, shape or adjustment layer):
    solarize turns the brightest tones back towards dark, edges leaves the edges as lines on white, neon leaves them
    glowing on black, relief presses the picture into metal lit from ANGLE degrees (135); none takes it off. AMOUNT
    0 to 100 mixes it with the picture (100), DETAIL 0 to 100 how fine an edge counts (50)."""
    a: dict = {"layer": layer}
    for k, v in (("kind", kind), ("amount", amount), ("detail", detail), ("angle", angle)):
        if v is not None:
            a[k] = v
    return await acall("stylize", a)


@mcp.tool()
async def cells(layer: str, kind: Literal["crystal", "glass", "dots", "none"] | None = None, size: float | None = None,
                lead: float | None = None, ground: str | None = None, variation: int | None = None) -> dict:
    """Remake a layer (LAYER by id or name: a picture, clip, text, shape or adjustment layer) from cells: crystal
    fills each cell of an uneven honeycomb with the colour it covers, glass is stained glass with dark lead LEAD px
    thick (3) between the panes, dots paints a dot of each cell's colour on a GROUND colour (#f4f0e6); none takes
    it off. SIZE is the cells' size in pixels on a 1080 tall frame (24); VARIATION another layout."""
    a: dict = {"layer": layer}
    for k, v in (("kind", kind), ("size", size), ("lead", lead), ("ground", ground), ("variation", variation)):
        if v is not None:
            a[k] = v
    return await acall("cells", a)


@mcp.tool()
async def glow(layer: str | None = None, amount: float | None = None, threshold: float | None = None,
               size: float | None = None, tint: str | None = None, tint_amount: float | None = None,
               dirt: float | None = None, variation: int | None = None) -> dict:
    """Glow (bloom): the bright parts of a layer (LAYER by id or name; none adds an adjustment layer that glows
    everything under it) spread soft light round them. AMOUNT 0 to 400 % (0 takes it off; 60 unless given),
    THRESHOLD 0 to 99 % how bright a part has to be to glow (70), SIZE how far the light reaches in pixels on a
    1080 tall frame (40), TINT a colour such as #ffd08a with TINT_AMOUNT 0 to 100 %, DIRT 0 to 100 % lens dirt that
    lights up where the glow falls, VARIATION other dirt."""
    a: dict = {}
    for k, v in (("layer", layer), ("amount", amount), ("threshold", threshold), ("size", size), ("tint", tint),
                 ("tint_amount", tint_amount), ("dirt", dirt), ("variation", variation)):
        if v is not None:
            a[k] = v
    return await acall("glow", a)


@mcp.tool()
async def shatter(layer: str, kind: str | None = None, at: float | None = None, pieces: int | None = None,
                  force: float | None = None, gravity: float | None = None, spin: float | None = None,
                  depth: float | None = None, impact: list[float] | None = None, fade_after: float | None = None,
                  edges: float | None = None, assemble: bool | None = None, variation: int | None = None) -> dict:
    """Break a layer (picture, clip, text or shape; LAYER by id or name) into pieces that fly apart. KIND: glass
    (shards running out from the hit, smaller near it), shards (even), tiles, bricks, tri (triangles), or none to
    stop it. AT is when it breaks, in seconds into the layer (1 unless given); PIECES 4 to 300 (40); FORCE, GRAVITY
    and SPIN 0 to 100 or more (50 each); DEPTH 0 to 100 (40), how much pieces grow towards the lens or shrink away;
    IMPACT [x %, y %] of its box where it is hit (the middle unless given); FADE_AFTER seconds (0 keeps them);
    EDGES 0 to 100, the light along glass breaks; ASSEMBLE true runs it backwards, the pieces flying in and whole at
    AT; VARIATION other pieces. As a transition use set_transition kind shatter."""
    a: dict = {"layer": layer}
    for k, v in (("kind", kind), ("at", at), ("pieces", pieces), ("force", force), ("gravity", gravity), ("spin", spin),
                 ("depth", depth), ("impact", impact), ("fade_after", fade_after), ("edges", edges),
                 ("assemble", assemble), ("variation", variation)):
        if v is not None:
            a[k] = v
    return await acall("shatter", a)


@mcp.tool()
async def path_blur(layer: str, paths: list[list[list[float]]] | None = None, length: float | None = None) -> dict:
    """Smear a layer along lines, as if things moved along them (light trails round a bend, swirling water): PATHS
    is a list of lines, each a list of [x %, y %] points across and down the layer (two or more); every pixel is
    smeared along the line nearest it, blending between lines. LENGTH px is how far the smear reaches (40 unless set).
    An empty PATHS list takes it off. LAYER by id or name; an adjustment layer smears what is under it."""
    a: dict = {"layer": layer}
    if paths is not None:
        a["paths"] = paths
    if length is not None:
        a["length"] = length
    return await acall("path_blur", a)


@mcp.tool()
async def colour_warp(layer: str, moves: list[dict] | None = None, reset: bool = False) -> dict:
    """Warp a layer's colours on the colour wheel (LAYER by id or name; an adjustment layer warps what is under it).
    MOVES: [{"from": [hue degrees, saturation 0-1], "to": [hue degrees, saturation 0-1]}, ...], each taking the
    nearest point of a grid of 12 hues by 4 rings (0.25, 0.5, 0.75, 1) to a new place; the colours round it follow
    smoothly, far ones stay, and brightness is kept. RESET puts the grid back first."""
    a: dict = {"layer": layer, "reset": reset}
    if moves is not None:
        a["moves"] = moves
    return await acall("colour_warp", a)


@mcp.tool()
async def camera_shake(layer: str | None = None, kind: str | None = None, amount: float | None = None,
                       turn: float | None = None, speed: float | None = None, variation: int | None = None,
                       hide_edges: bool | None = None) -> dict:
    """Shake a layer as a hand-held camera would, or (no LAYER) add an adjustment layer that shakes the whole frame
    under it. KIND: hand, walk, car, quake, hit (a jolt at the layer's start that dies away) or none to stop it.
    AMOUNT is how far it moves in pixels on a 1080 tall frame (14 unless given), TURN the tilt in degrees, SPEED a
    percentage, VARIATION another shake of the same kind. HIDE_EDGES (on unless false) zooms the frame in just
    enough that no edge shows. LAYER by id or name."""
    a: dict = {}
    for k, v in (("layer", layer), ("kind", kind), ("amount", amount), ("turn", turn), ("speed", speed),
                 ("variation", variation), ("hide_edges", hide_edges)):
        if v is not None:
            a[k] = v
    return await acall("camera_shake", a)


@mcp.tool()
async def punch_and_tail(clip: str, attack: float | None = None, sustain: float | None = None) -> dict:
    """Shape each hit of a sound clip (CLIP by id), as a transient shaper does: ATTACK -100 to 100 makes the start of
    every hit softer or harder (a snare that cracks), SUSTAIN -100 to 100 what rings on after it shorter or longer
    (a room's ring cut short, a kick's boom held). 0 and 0 takes it off. Room for harder hits is made by bringing the
    clip down at most 6 dB, then any hit still past full scale is held under it alone; both are in the answer."""
    a: dict = {"clip": clip}
    if attack is not None:
        a["attack"] = attack
    if sustain is not None:
        a["sustain"] = sustain
    return await acall("punch_and_tail", a)


@mcp.tool()
async def vocoder(clip: str, kind: str = "robot", note: str | None = None, chord: str | None = None,
                  mix: float = 1.0, consonants: float = 0.6) -> dict:
    """Sing a sound clip of speech or singing (CLIP by id) through an instrument, the robot voice of electronic
    music: KIND robot (one NOTE, like "C3"), chord (CHORD like "Am", "F#m", "G7"; the song's key unless given),
    notes (the notes of the piano roll clips in the project, sounding as it plays) or whisper. MIX 1 is all vocoder,
    lower blends the dry voice back; CONSONANTS (0 to 1) is how much of the voice's own hiss above 4 kHz is kept.
    The result is a new sound in the clip's place, one step to undo."""
    a: dict = {"clip": clip, "kind": kind, "mix": mix, "consonants": consonants}
    if note is not None:
        a["note"] = note
    if chord is not None:
        a["chord"] = chord
    return await acall("vocoder", a)


@mcp.tool()
async def lens_flare(layer: str | None = None, at: list[float] | str | None = None, kind: str | None = None,
                     colour: str | None = None, brightness: float | None = None, size: float | None = None,
                     rays: float | None = None, ghosts: float | None = None, variation: int | None = None) -> dict:
    """Add a lens flare, or change one (LAYER by id or name): the glow, rays and halo of a bright light at AT
    ([x, y] on the canvas, or "brightest" for the brightest spot of the picture under it), with the lens's ghosts
    lined up through the middle of the frame. KIND: zoom, prime (wide), long (a rainbow ring), streak (anamorphic)
    or sun. COLOUR tints the glow; BRIGHTNESS, SIZE, RAYS and GHOSTS are percentages (100 as made); VARIATION turns
    the rays and varies the ghosts. It is drawn with Screen, so it only lightens."""
    a: dict = {}
    for k, v in (("layer", layer), ("at", at), ("kind", kind), ("colour", colour), ("brightness", brightness),
                 ("size", size), ("rays", rays), ("ghosts", ghosts), ("variation", variation)):
        if v is not None:
            a[k] = v
    return await acall("lens_flare", a)


@mcp.tool()
async def highlight_reel(layer: str | None = None, length: float = 30, piece: float = 3, song: str | None = None,
                         new_page: bool = True, find_only: bool = False) -> dict:
    """Make a highlight reel from a long clip (a game, a match, a talk, a trip): the moments where the sound jumps
    (cheers, shouts, hits, laughs) and the picture is busiest are found, and the best of them are laid one after
    another, in the order they happened, LENGTH seconds in all and each about PIECE seconds long, as ordinary trimmed
    clips on a new page (NEW_PAGE false keeps them on this one). SONG, a sound in Media by id or name, plays under
    them and the pieces change on its beats. FIND_ONLY just lists the moments it would use. LAYER by id or name, the
    selected clip unless given."""
    a: dict = {"length": length, "piece": piece, "new_page": new_page, "find_only": find_only}
    if layer is not None:
        a["layer"] = layer
    if song is not None:
        a["song"] = song
    return await acall("highlight_reel", a)


@mcp.tool()
async def behind_subject(layer: str, photo: str | None = None, box: list[float] | None = None, at: float | None = None) -> dict:
    """Put words (or any layer) behind the subject of the photo under them, the magazine-cover look: the subject is
    cut out by itself and laid over LAYER as a picture layer that follows the photo, so the words run behind the
    person or building while the background stays behind the words. LAYER and PHOTO by id or name; PHOTO is the top
    picture or clip under LAYER unless given. BOX [left, top, right, bottom] in the photo's or clip's own pixels is
    where the subject is looked for; over a clip give it round the subject on the frame at AT (timeline seconds, the
    playhead unless given), and the subject is followed through every frame by a silent copy of the clip. A selection
    made on a photo first is used as the subject."""
    a: dict = {"layer": layer}
    if photo is not None:
        a["photo"] = photo
    if box is not None:
        a["box"] = box
    if at is not None:
        a["at"] = at
    return await acall("behind_subject", a)


@mcp.tool()
async def level_picture(layer: str | None = None, find_only: bool = False, fill_corners: bool = False) -> dict:
    """Straighten a picture layer by itself: its long straight lines (a horizon, a shoreline, door frames, a
    building's sides) are found and it is turned so they run level and upright, then cropped to fill. Says the tilt
    found in degrees and whether level or upright lines decided it; FIND_ONLY changes nothing. FILL_CORNERS keeps the
    whole picture instead: it is turned for good and the empty corners the turn leaves are filled from the picture
    round them (a new picture in Media, one step to undo). LAYER by id or name (the selected layer unless given). A
    picture with no straight lines is left as it is."""
    a: dict = {"find_only": find_only, "fill_corners": fill_corners}
    if layer is not None:
        a["layer"] = layer
    return await acall("level_picture", a)


@mcp.tool()
async def fix_lens(layer: str | int, bend: bool = True, fringe: bool = True, corners: float | None = None) -> dict:
    """Correct a picture or clip's lens by itself (LAYER by id or name): BEND finds the lens bend from its long
    straight lines (a building's sides, a horizon, a door) and sets Lens bend % so they come out straight; FRINGE finds
    the red/cyan and blue/yellow colour fringes toward its sides and takes them out. CORNERS (0 to 100) lightens the
    dark corners a lens leaves. A picture with no long lines keeps its bend. Returns what was set and how much
    straighter the lines came out, in percent. One step to undo."""
    a: dict = {"layer": layer, "bend": bend, "fringe": fringe}
    if corners is not None:
        a["corners"] = corners
    return await acall("fix_lens", a)


@mcp.tool()
async def layout_photos(layers: list[str] | None = None, layout: Literal["rows", "collage", "grid", "columns"] = "collage",
                        gap: float = 12, corners: float = 0, margin: float | None = None) -> dict:
    """Lay pictures or clips (LAYERS by id or name; every picture on the page when not given) out on the page as a
    photo book or collage maker does, each in a frame of its own: rows of equal height, each photo in its own shape;
    collage, fitted together so the whole is the page's shape with almost nothing cut off; grid, the same cell each,
    cropped to fill; columns, stacked down columns. GAP between them, CORNERS rounding, MARGIN round the page (the
    gap unless given). Says how much of the photos the cells cut off on average. One step to undo."""
    a: dict = {"layout": layout, "gap": gap, "corners": corners}
    if layers is not None:
        a["layers"] = layers
    if margin is not None:
        a["margin"] = margin
    return await acall("layout_photos", a)


@mcp.tool()
async def recolour(layers: list[str] | None = None, hue: float | None = None, saturation: float | None = None,
                   lightness: float | None = None, reduce_to: int | None = None, shuffle: int | None = None,
                   greys: bool = False, flip: bool = False, use_project_colours: bool = False,
                   map: dict[str, str] | None = None) -> dict:
    """Recolour artwork: the colours LAYERS show (ids or names; the whole page and its background when not given),
    in fills, strokes, gradients, text and keyframes. Called with nothing else, lists them, most used first. HUE
    turns every hue by degrees; SATURATION and LIGHTNESS go -100 to 100. One of: REDUCE_TO brings them down to that
    many (each group of near colours takes the one used most); SHUFFLE (a number, the shuffle's seed) swaps them
    among themselves; GREYS; FLIP light and dark keeping hues; USE_PROJECT_COLOURS snaps each to the nearest colour
    constant and links it. MAP sets single colours, {"#e63946": "#00aa00"} (or "var(--name)"). See-through is kept;
    colours already linked to a constant are left alone. One step to undo."""
    a: dict = {"greys": greys, "flip": flip, "use_project_colours": use_project_colours}
    for k, v in {"layers": layers, "hue": hue, "saturation": saturation, "lightness": lightness, "reduce_to": reduce_to,
                 "shuffle": shuffle, "map": map}.items():
        if v is not None:
            a[k] = v
    return await acall("recolour", a)


@mcp.tool()
async def import_midi(path: str, at: float | None = None) -> dict:
    """Bring a MIDI file (.mid) into the project: each part becomes a notes clip on a track of its own (named as the
    file names it), playing on the nearest of Riptide's own instruments to its General MIDI program, with its key
    worked out; drums (channel 10) become beat clips. The file's tempo becomes the project's; notes land on the
    nearest sixteenth; long parts come in as clips one after another. AT is where it starts, in seconds (the
    playhead unless given). One step to undo."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    with open(p, "rb") as f:
        data = base64.b64encode(f.read()).decode()
    a: dict = {"midi": data}
    if at is not None:
        a["at"] = at
    return await acall("import_midi", a, timeout=300)


@mcp.tool()
async def export_midi(path: str, clip: str | None = None) -> dict:
    """Write the project's notes and beat clips as a MIDI file (.mid) that any music program opens: a track for each
    clip at its place in the timeline, at the project's tempo, with a matching General MIDI instrument (beats on the
    drum channel). CLIP saves one clip only. PATH is the file, or a folder to write music.mid into."""
    out = await acall("export_midi", {"clip": clip} if clip else {})
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith((".mid", ".midi")):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "music.mid")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out["midi"]))
    return {"file": os.path.abspath(target), "bytes": out["bytes"], "parts": out["parts"], "bpm": out["bpm"]}


@mcp.tool()
async def set_time_of_day(hour: float | None = None, latitude: float | None = None, month: int | None = None,
                          north: float | None = None, to_hour: float | None = None, on: bool = True,
                          layer: str | None = None) -> dict:
    """Set a 3D world's sun by the time of day (LAYER, the first world if left out): HOUR 0 to 24 (local solar time),
    LATITUDE -89 to 89 and MONTH 1 to 12 place it, NORTH turns which way north lies (0 is the world's far side). Night
    falls as the sun goes down: the sky passes from twilight to night between 6 and 12 degrees below the horizon, the
    stars come out and a full moon lights the world. TO_HOUR keys the hour from HOUR to it over the world's length, a
    day passing. ON false gives the sun back to its own settings. Says where the sun is."""
    a: dict = {"on": on}
    for k, v in (("hour", hour), ("latitude", latitude), ("month", month), ("north", north), ("to_hour", to_hour), ("layer", layer)):
        if v is not None:
            a[k] = v
    return await acall("set_time_of_day", a)


@mcp.tool()
async def export_musicxml(clip: str | None = None, title: str | None = None, path: str | None = None) -> dict:
    """Write the notes clips on the timeline (or one CLIP) as sheet music, a MusicXML score that notation programs
    open: each track a part at the project's tempo in 4/4, in its piano-roll key, on a treble or bass staff (both
    when it spans them), notes tied across beats and bar lines, chords stacked, eighths and sixteenths beamed by the
    beat. Beat clips are left out (export_midi keeps them). PATH saves it to a file on this computer; the text comes
    back either way."""
    a: dict = {}
    if clip is not None:
        a["clip"] = clip
    if title is not None:
        a["title"] = title
    r = await acall("export_musicxml", a)
    if path and isinstance(r, dict) and r.get("musicxml"):
        target = os.path.expanduser(path)
        if os.path.isdir(target) or not target.lower().endswith((".musicxml", ".xml")):
            os.makedirs(target, exist_ok=True)
            target = os.path.join(target, "score.musicxml")
        else:
            os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
        with open(target, "w", encoding="utf-8") as f:
            f.write(r["musicxml"])
        r = {**r, "file": os.path.abspath(target)}
    return r


@mcp.tool()
async def import_musicxml(path: str, at: float | None = None) -> dict:
    """Bring a score in from a MusicXML file (.musicxml, .mxl or a MusicXML .xml) at PATH: each part becomes notes
    clips on a track of its own from AT seconds (the playhead if left out), on the nearest sixteenth, at the score's
    tempo, playing on the nearest of Riptide's own instruments. Drum parts are left out."""
    with open(os.path.expanduser(path), "rb") as f:
        data = f.read()
    a: dict = {"base64": base64.b64encode(data).decode()} if data[:2] == b"PK" else {"musicxml": data.decode("utf-8", "replace")}
    if at is not None:
        a["at"] = at
    return await acall("import_musicxml", a)


@mcp.tool()
async def make_synth(name: str | None = None, preset: str | None = None, synth: str | None = None,
                     o1: dict | None = None, o2: dict | None = None, filter: dict | None = None, fenv: dict | None = None,
                     amp: dict | None = None, lfo: dict | None = None, sub: float | None = None, noise: float | None = None,
                     drive: float | None = None, wet: float | None = None, vol: float | None = None) -> dict:
    """Make a synth sound for the project (or change SYNTH, one of its synths by name or id: every clip that uses it is
    made again), then play it with write_notes(instrument=NAME). Start from PRESET ("Supersaw lead", "Wobble bass",
    "Acid bass", "Sub bass", "Pluck", "Brass", "Strings", "Warm pad", "Sweep pad", "Chiptune", "Organ", "Soft keys",
    "Wind") and change any part: O1 and O2, the oscillators, {"wave": "sine" | "triangle" | "sawtooth" | "square" |
    "noise", "oct": -3 to 3, "semi": -12 to 12, "fine": cents, "uni": 1 to 7 voices, "spread": cents 0 to 100, "level":
    0 to 1}; FILTER {"type": "lowpass" | "highpass" | "bandpass", "cut": Hz, "res": 0.1 to 20, "env": octaves the
    filter envelope opens it, -4 to 6, "track": 0 to 1, how far it follows the keys}; FENV and AMP, the filter's and the
    loudness's envelopes {"a", "d", "r": seconds, "s": 0 to 1}; LFO {"to": "none" | "pitch" | "filter" | "volume",
    "rate": Hz, "depth": 0 to 1, "wave"}; SUB (an octave down), NOISE, DRIVE, WET (room) and VOL, 0 to 1."""
    a: dict = {}
    for k, v in (("name", name), ("preset", preset), ("synth", synth), ("o1", o1), ("o2", o2), ("filter", filter), ("fenv", fenv),
                 ("amp", amp), ("lfo", lfo), ("sub", sub), ("noise", noise), ("drive", drive), ("wet", wet), ("vol", vol)):
        if v is not None:
            a[k] = v
    return await acall("make_synth", a)


@mcp.tool()
async def write_notes(notes: list[dict] | None = None, instrument: str = "keys", bpm: float | None = None,
                      key: str | None = None, scale: str | None = None, bars: Literal[1, 2, 4, 8, 16] | None = None,
                      repeat_bars: int | None = None, volume: float | None = None, at: float | None = None,
                      clip: str | None = None, chords: dict | str | None = None, arpeggiate: dict | bool | None = None,
                      sound: str | None = None, root: str | int | None = None) -> dict:
    """Notes played as a sound clip, as written in a piano roll. NOTES is a list of {"note": "C4" (or a MIDI number,
    or a list of them for a chord), "at": the beat it starts on (0 is the first, quarters of a beat allowed),
    "length": beats, "velocity": 0 to 1}. INSTRUMENT is the name of one of the project's synths (make_synth), or one
    of Riptide's own, made as it plays (keys, bass, lead,
    pad, pluck, bell), or the server's real recorded ones (piano, violins, cellos, harp, horn, trumpet,
    glockenspiel). BPM sets the project's tempo; KEY (C, C#, ... B) and SCALE (major, minor, pentatonic, minor
    pentatonic, blues, dorian, chromatic) are kept for editing by hand; BARS is the written length (from the notes
    when not given); REPEAT_BARS how long the clip plays in all. AT is where it starts, in seconds (the playhead
    unless given); CLIP is a notes clip's id to change instead of adding one. CHORDS writes a chord a bar in KEY,
    added to any NOTES: a progression's name (pop, sad, fifties, jazz, twelve-bar blues, epic (minor), dark (minor),
    lift, canon) or steps such as "I V vi IV" (lower case minor), or {"progression": ..., "style": held, beats,
    pushes, broken or updown}. ARPEGGIATE plays each chord's notes one after another: true, or {"every": beats,
    "direction": up, down or updown}. SOUND (a sound of the project, by name or id) plays the notes on that sound,
    up and down from ROOT, the note it was recorded at (found from the sound when not given); INSTRUMENT is then
    "sample". One step to undo."""
    a: dict = {"instrument": "sample" if sound else instrument}
    for k, v in {"notes": notes, "bpm": bpm, "key": key, "scale": scale, "bars": bars, "repeat_bars": repeat_bars,
                 "volume": volume, "at": at, "clip": clip, "chords": chords, "arpeggiate": arpeggiate, "sound": sound, "root": root}.items():
        if v is not None:
            a[k] = v
    return await acall("write_notes", a)


@mcp.tool()
async def make_beat(pattern: dict[str, str] | None = None, preset: str | None = None, bpm: float | None = None,
                    bars: Literal[1, 2, 4] | None = None, repeat_bars: int | None = None, swing: float | None = None,
                    volume: float | None = None, at: float | None = None, clip: str | None = None,
                    sounds: dict[str, str] | None = None) -> dict:
    """A drum beat as a sound clip on a Beat track, made from Riptide's own drum sounds (or SOUNDS of the project in
    their place, {"kick": "my thump"} by name or id). PATTERN gives a row of
    sixteenth notes for each drum it uses (kick, snare, clap, hat, open, ltom, htom, rim, shaker, bell): x a hit, X an
    accent, - a rest, e.g. {"kick": "x---x---x---x---", "snare": "----x-------x---"}; a row shorter than the pattern
    repeats. PRESET starts from four on the floor, boom bap, trap, rock or shuffle (PATTERN rows then replace its
    rows). BPM sets the project's tempo; BARS is the pattern's length (1, 2 or 4; from the longest row when not
    given); REPEAT_BARS how many bars the clip plays in all (the pattern four times unless set); SWING 0 to 60 pushes every
    second sixteenth late. AT is where it starts, in seconds (the playhead unless given); CLIP is a beat clip's id to
    change instead of adding one. One step to undo."""
    a: dict = {}
    for k, v in {"pattern": pattern, "preset": preset, "bpm": bpm, "bars": bars, "repeat_bars": repeat_bars, "swing": swing,
                 "volume": volume, "at": at, "clip": clip, "sounds": sounds}.items():
        if v is not None:
            a[k] = v
    return await acall("make_beat", a)


@mcp.tool()
async def metronome(on: bool | None = None, bpm: float | None = None, beats_per_bar: int | None = None,
                    subdivision: Literal[1, 2, 3, 4] | None = None, count_in: bool | None = None, volume: float | None = None,
                    add_click_track: bool = False, from_time: float | None = None, to_time: float | None = None) -> dict:
    """The metronome: ON makes playback click every beat at the project's tempo (BPM, 20 to 400; 120 if none is
    set), the first of each bar of BEATS_PER_BAR higher, with SUBDIVISION steps between beats (1 beats, 2 eighths,
    3 triplets, 4 sixteenths), at VOLUME 0 to 1. COUNT_IN plays a bar of clicks before playback starts. The click is
    never exported; ADD_CLICK_TRACK puts the same clicks as a sound clip on a Click track, over the whole timeline
    or FROM_TIME to TO_TIME seconds (20 minutes at most). Called with nothing, says how it is set."""
    a: dict = {}
    for k, v in {"on": on, "bpm": bpm, "beats_per_bar": beats_per_bar, "subdivision": subdivision, "count_in": count_in,
                 "volume": volume, "from": from_time, "to": to_time}.items():
        if v is not None:
            a[k] = v
    if add_click_track:
        a["add_click_track"] = True
    return await acall("metronome", a)


@mcp.tool()
async def vote(action: Literal["start", "cast", "take", "results", "top", "end", "clear"] = "results", each: int | None = None,
               layer: str | None = None, who: str | None = None, count: int | None = None) -> dict:
    """A vote on notes, frames or any layers, as after a brainstorm: start gives everyone EACH votes (3 unless set);
    cast puts one of WHO's votes (yours unless given) on LAYER, take takes one back; results lists what has votes,
    most first, with who gave them (a note goes by its words); top picks the COUNT most voted; end stops the vote and
    keeps the totals on show; clear takes every vote off. Votes are kept with the project."""
    a: dict = {"action": action}
    for k, v in {"each": each, "layer": layer, "who": who, "count": count}.items():
        if v is not None:
            a[k] = v
    return await acall("vote", a)


@mcp.tool()
async def sticky_note(text: str | None = None, colour: Literal["yellow", "pink", "green", "blue", "purple", "orange"] | None = None,
                      x: float | None = None, y: float | None = None, near: str | None = None, note: str | None = None,
                      sort: bool = False, notes: list[str] | None = None) -> dict:
    """Sticky notes for brainstorms and plans: a square note in a soft COLOUR with TEXT that wraps inside it and gets
    smaller as there is more of it, at X, Y or next to NEAR (a layer). NOTE changes an existing note's TEXT or COLOUR
    instead. SORT lays NOTES (or every note) out in a column for each colour. A note is a frame with words in it, so
    it can be joined with connect and grown with grow_diagram."""
    a: dict = {}
    for k, v in {"text": text, "colour": colour, "x": x, "y": y, "near": near, "note": note, "notes": notes}.items():
        if v is not None:
            a[k] = v
    if sort:
        a["sort"] = True
    return await acall("sticky_note", a)


@mcp.tool()
async def grow_diagram(layer: str, beside: bool = False, text: str | None = None) -> dict:
    """Grow a mind map or chart from LAYER (an id or name): a copy of its look joined to it by a line, after it (or,
    BESIDE true, after the one that leads to it, so beside it), with TEXT in it if it is a text layer, and the chart
    tidied round it. Starting from a layer joined to nothing makes it the root. Returns the new layer."""
    a: dict = {"layer": layer, "beside": beside}
    if text is not None:
        a["text"] = text
    return await acall("grow_diagram", a)


@mcp.tool()
async def tidy_diagram(layer: str, direction: Literal["down", "right"] = "down", gap: float = 70, spacing: float = 40,
                       route: Literal["straight", "elbow", "curve"] | None = "elbow", animate: bool = False) -> dict:
    """Lay out the diagram LAYER belongs to (every layer joined to it by connectors, see connect) as a tidy chart:
    DIRECTION down puts each layer in the row after the furthest one leading to it (right: in columns), each row
    ordered so lines cross as little as they can, every layer over the middle of those it leads to, GAP px between
    rows and SPACING px side by side, the whole kept where it was. ROUTE sets the lines' route (elbow bends out of the
    bottom and into the top, or the sides); ANIMATE moves them there over 0.6 s from the playhead. One step of undo."""
    a: dict = {"layer": layer, "direction": direction, "gap": gap, "spacing": spacing, "animate": animate}
    if route:
        a["route"] = route
    return await acall("tidy_diagram", a)


@mcp.tool()
async def smart_bin(action: Literal["list", "add", "edit", "show"] = "list", name: str | None = None, bin: str | None = None,
                    stars: int | None = None, label: Literal["red", "yellow", "green", "blue", "purple"] | None = None,
                    kind: Literal["video", "picture", "sound", "model"] | None = None, tags: list[str] | None = None,
                    name_has: str | None = None, camera: str | None = None, used: Literal["used", "unused"] | None = None,
                    longer: float | None = None, shorter: float | None = None) -> dict:
    """Smart bins in the Media panel: bins that show whatever media matches their rules, now and as media is added,
    rated or used. add makes one called NAME with the rules given (at least STARS, a colour LABEL, a KIND, every one
    of TAGS, NAME_HAS in its name, CAMERA in a photo's details, USED in the timeline or not, LONGER or SHORTER than so
    many seconds); edit replaces BIN's rules; show opens BIN and lists what it holds; list gives every smart bin with
    its rules and how many match. Nothing is moved: one item can be in several smart bins."""
    rules = {k: v for k, v in {"stars": stars, "label": label, "kind": kind, "tags": tags, "name": name_has, "camera": camera, "used": used,
                               "longer": longer, "shorter": shorter}.items() if v is not None}
    a: dict = {"action": action}
    if name is not None:
        a["name"] = name
    if bin is not None:
        a["bin"] = bin
    if rules:
        a["rules"] = rules
    return await acall("smart_bin", a)


@mcp.tool()
async def blob_brush(points: list[list[float]], size: float = 24, colour: str = "#141413", erase: bool = False,
                     steady: float = 0) -> dict:
    """Paint one stroke of the blob brush along POINTS ([[x, y], ...] in canvas pixels): it leaves a filled shape SIZE
    px wide with round ends, and joins every blob brush shape of the same COLOUR it touches into one shape. ERASE
    true cuts the stroke out of every blob brush shape it crosses instead. STEADY (0 to 100) smooths a shaky line.
    One step of undo. Returns whether it joined other shapes, and the shape's layer."""
    return await acall("blob_brush", {"points": points, "size": size, "colour": colour, "erase": erase, "steady": steady})


@mcp.tool()
async def split_screen(layers: list[str] | None = None,
                       layout: Literal["auto", "side", "stack", "three", "threeDown", "bigTwo", "grid4", "grid6", "grid9", "pip"] = "auto",
                       gap: float = 16, corners: float = 0, border: str | None = None, size: float = 30,
                       corner: Literal["bottom right", "bottom left", "top right", "top left"] = "bottom right", animate: bool = False) -> dict:
    """Arrange two to nine pictures or clips (LAYERS, ids or names; the selected ones if not given) on the canvas in one
    layout: side (by side), stack (one over the other), three (across), threeDown, bigTwo (one big and two small),
    grid4, grid6, grid9, pip (picture in picture: the second in a CORNER of the first, SIZE % of the canvas wide in its
    own shape), or auto for the one that suits how many there are. Each goes into a frame that crops it, filled and
    never stretched, GAP px apart (also round the edge), with CORNERS px rounding and a BORDER colour if given; ANIMATE
    has them come in one after another. Their own moves are taken off. One step of undo. Returns the frames and their
    cells [x, y, w, h]."""
    a: dict = {"layout": layout, "gap": gap, "corners": corners, "size": size, "corner": corner, "animate": animate}
    if layers:
        a["layers"] = layers
    if border:
        a["border"] = border
    return await acall("split_screen", a)


@mcp.tool()
async def exposure_check(at_time: float | None = None, show: Literal["zebras", "false_colour", "focus_peaking", "off"] | None = None,
                         level: float | None = None, sensitivity: float | None = None) -> dict:
    """Read the frame at AT_TIME (the playhead unless given) for exposure: how much of it is clipped (97% and up) and
    crushed (under 3%), its average and middle brightness, the share in each false colour band (crushed black, near
    black, deep shadow, shadow, middle grey, lower mids, skin, upper mids, bright, near white, clipped) and a one-line
    verdict. SHOW also puts an aid over the editor's canvas for the person to see (zebras above LEVEL %, false colour,
    or focus peaking at SENSITIVITY 0 to 100), or takes it off; exports never show it."""
    a: dict = {}
    if at_time is not None:
        a["time"] = at_time
    if show is not None:
        a["show"] = "off" if show == "off" else show if show != "zebras" else "zebra"
    if level is not None:
        a["level"] = level
    if sensitivity is not None:
        a["sensitivity"] = sensitivity
    return await acall("exposure_check", a)


@mcp.tool()
async def font_features(layer: str | int | None = None, features: list[str] | str | None = None) -> dict:
    """A text layer's OpenType features: the other letter and number forms its font carries. With no FEATURES, lists
    what the layer's font offers (tag and name: stylistic sets under the names the font gives them, character
    variants, tnum numbers all one width, onum old-style numbers, zero a slashed zero, smcp the font's own small
    capitals, case, sups, subs and more) and which are on. FEATURES (tags, like ["ss01", "tnum"], or [] for none) turns
    those on. Works with fonts added as files (TTF, OTF, WOFF); library and system fonts can't be read. One step of
    undo."""
    args: dict = {k: v for k, v in {"layer": layer, "features": features}.items() if v is not None}
    return await acall("font_features", args)


@mcp.tool()
async def export_booklet(path: str, kind: Literal["saddle", "spreads"] = "saddle", dpi: float = 300, creep_mm: float = 0,
                         crop_marks: bool = True, cmyk: bool | None = None) -> dict:
    """Write the frames as a booklet PDF at PATH. KIND saddle lays the pages two to a side of a sheet in printing order,
    so the sheets printed on both sides, stacked, folded and stapled read in order (eight pages go 8 and 1, 2 and 7,
    6 and 3, 4 and 5), with blank pages added at the end to make a multiple of four, crop marks and a fold mark;
    spreads lays them side by side in reading order (the first page alone on the right). DPI 72 to 600. CREEP_MM (0 to
    5) pulls the innermost sheet's pages in towards the fold by that much, and the others less, for a thick booklet.
    CMYK false keeps it in screen colours even when print colours are set up. Words stay searchable."""
    a: dict = {"kind": kind, "dpi": dpi, "creep_mm": creep_mm, "crop_marks": crop_marks}
    if cmyk is not None:
        a["cmyk"] = cmyk
    out = await acall("export_booklet", a, timeout=300)
    target = os.path.abspath(os.path.expanduser(path))
    if not target.lower().endswith(".pdf"):
        target += ".pdf"
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out["pdf"]))
    return {"file": target, "bytes": out["bytes"], "pages": out["pages"], "blank_pages_added": out["blanks"], "sides": out["sides"]}


@mcp.tool()
async def export_lottie(path: str, transparent: bool = False) -> dict:
    """Write the composition as a Lottie file (.json) at PATH: the animation format apps and web pages play with the
    standard players. Shapes stay shapes with their fills and strokes, a line drawing itself on stays a trim,
    pictures go inside the file, and text and other layers go in as pictures of themselves; moves, turns, sizes, fades
    and colours keep their keys and eases (anything worked out by a formula or physics is written frame by frame),
    and groups are parents. transparent leaves the background colour out. The answer lists what was left out (video,
    3D, cameras) and what the format could not carry (effects, grades, masks)."""
    out = await acall("export_lottie", {"transparent": transparent or None}, timeout=300)
    target = os.path.abspath(os.path.expanduser(path))
    if not target.lower().endswith(".json"):
        target += ".json"
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "w", encoding="utf-8") as f:
        f.write(out["json"])
    return {"file": target, "bytes": len(out["json"]), "layers": out["layers"], "seconds": out["seconds"],
            "not_carried": out["not_carried"], "left_out": out["left_out"]}


@mcp.tool()
async def export_psd(path: str, at_time: float | str | None = None) -> dict:
    """Write the frame at AT_TIME (default: the playhead) as a layered PSD file at PATH: every layer a layer of its own,
    with its name, place, opacity and blend mode, cropped to what it covers; groups as folders; the whole frame as
    the file's merged picture. Adjustment layers are drawn into the merged picture only."""
    out = await acall("export_psd", {"time": at_time}, timeout=300)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".psd"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "riptide.psd")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out["psd"]))
    return {"file": os.path.abspath(target), "bytes": out["bytes"], "layers": out["layers"], "folders": out["folders"],
            "width": out["width"], "height": out["height"], "time": out["time"]}


@mcp.tool()
async def import_psd(path: str) -> dict:
    """Open a layered PSD file (RGB, greyscale or indexed colour, 8 or 16 bits) as image layers in the open project,
    each in its place with its name, opacity, blend mode and visibility, folders as groups. A project with no layers
    takes the PSD's size. Text and effects come in as the pictures they make."""
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    must_pick()
    url = await anyio.to_thread.run_sync(lambda: upload(p, os.path.basename(p)))
    return await acall("import_psd", {"url": url, "name": os.path.basename(p)}, timeout=600)


SEQ_FRAME = re.compile(r"^(.*?)(\d+)\.(png|jpe?g|webp|tiff?|exr|bmp)$", re.I)


def sequence_frames(path: str) -> tuple[list[tuple[int, str]], str]:
    """The numbered frames PATH names (a folder, or one frame of the run), in order, and the run's name."""
    p = os.path.abspath(os.path.expanduser(path))
    folder, pick = (p, None) if os.path.isdir(p) else (os.path.dirname(p), SEQ_FRAME.match(os.path.basename(p)))
    if not os.path.isdir(folder):
        raise RiptideError(f"No such folder or file: {p}")
    runs: dict[tuple, list] = {}
    for n in os.listdir(folder):
        m = SEQ_FRAME.match(n)
        if m:
            runs.setdefault((m.group(1), len(m.group(2)), m.group(3).lower()), []).append((int(m.group(2)), os.path.join(folder, n)))
    if pick:
        key = (pick.group(1), len(pick.group(2)), pick.group(3).lower())
        run = runs.get(key, [])
    else:
        run = max(runs.values(), key=len, default=[])
    if len(run) < 2:
        raise RiptideError("No run of numbered frames there (name_0001.png, name_0002.png, ...)")
    run.sort()
    m = SEQ_FRAME.match(os.path.basename(run[0][1]))
    w = len(m.group(2))
    return run, f"{m.group(1)}[{run[0][0]:0{w}d}-{run[-1][0]:0{w}d}].{m.group(3)}"


def sequence_clip(run: list[tuple[int, str]], fps: float, out_dir: str) -> tuple[str, bool]:
    """The frames as one playable clip made with ffmpeg (a missing number holds the frame before it): its path,
    and whether it kept transparency."""
    import shutil
    import subprocess
    ffmpeg, ffprobe = shutil.which("ffmpeg"), shutil.which("ffprobe")
    if not ffmpeg:
        raise RiptideError("ffmpeg is not installed. Run: brew install ffmpeg")
    ext = os.path.splitext(run[0][1])[1].lower()
    have = dict(run)
    frames = os.path.join(out_dir, "frames")
    os.makedirs(frames, exist_ok=True)
    prev = None
    for i, n in enumerate(range(run[0][0], run[-1][0] + 1)):
        prev = have.get(n, prev)
        os.symlink(prev, os.path.join(frames, f"f{i:06d}{ext}"))
    alpha = False
    if ffprobe:
        r = subprocess.run([ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=pix_fmt",
                            "-of", "default=nw=1:nk=1", run[0][1]], capture_output=True, text=True, timeout=60)
        alpha = r.stdout.strip().startswith(("rgba", "ya", "gbrap", "bgra", "argb", "abgr", "yuva", "rgba64"))
    out = os.path.join(out_dir, "clip.webm" if alpha else "clip.mp4")
    cmd = [ffmpeg, "-y", "-loglevel", "error"] + (["-apply_trc", "iec61966_2_1"] if ext == ".exr" else []) + [
        "-framerate", str(fps), "-i", os.path.join(frames, f"f%06d{ext}")]
    if alpha:
        cmd += ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "18", "-row-mt", "1", out]
    else:
        cmd += ["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "medium", "-crf", "16",
                "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=3600)
    if r.returncode != 0 or not os.path.isfile(out):
        raise RiptideError("ffmpeg couldn't make a clip of those frames: " + r.stderr[-300:].strip())
    return out, alpha


@mcp.tool()
async def add_image_sequence(path: str, fps: float = 24, at_time: float | str | None = None, name: str | None = None,
                             cover: bool = True) -> dict:
    """Add a render's numbered frames (name_0001.png, name_0002.png, ... in PNG, JPEG, WebP, TIFF or OpenEXR) as
    one clip, at FPS frames a second. PATH is the folder they are in (its longest run is taken) or any one frame of
    the run. A missing number holds the frame before it; transparency is kept; OpenEXR frames are shown as a screen
    shows them. It starts at AT_TIME (the playhead if not given) and, with COVER, fills the frame. Returns its layer
    id, asset id, length and size, and how many frames it holds."""
    run, label = sequence_frames(path)
    must_pick()
    with tempfile.TemporaryDirectory() as tmp:
        clip, alpha = await anyio.to_thread.run_sync(lambda: sequence_clip(run, max(1.0, min(240.0, float(fps))), tmp))
        if os.path.getsize(clip) > 500e6:
            raise RiptideError("The clip made from those frames is over 500 MB: bring in fewer frames at a time")
        url = await anyio.to_thread.run_sync(lambda: upload(clip, os.path.basename(clip)))
    r = await acall("add_video", {"url": url, "file": label, "type": "video/webm" if alpha else "video/mp4", "at": at_time,
                                  "name": name or label, "cover": cover}, timeout=600)
    return {**r, "frames": run[-1][0] - run[0][0] + 1, "files": len(run), "fps": fps, "see_through": alpha}


@mcp.tool()
async def add_video(path: str, at_time: float | str | None = None, name: str | None = None, cover: bool = True,
                    muted: bool = False) -> dict:
    """Add a video file from this computer (mp4, mov, m4v, webm, mkv, and camera and broadcast footage: mxf, mts,
    m2ts, avi, dv, mpg, vob, wmv, flv, 3gp; up to 500 MB; H.264 or HEVC in MP4 or MOV play everywhere, and the rest
    is converted to a copy the editor plays, keeping its sound) as a clip with its own sound. It starts at at_time (the playhead if not given; the timeline grows
    to fit it) and, with cover, fills the frame. muted brings it in silent (b-roll over someone talking). Returns its
    layer id, its asset id, its length and size."""
    p = os.path.abspath(os.path.expanduser(path))
    ext = os.path.splitext(p)[1].lower()
    if ext not in VIDEO_TYPES:
        raise RiptideError(f"Not a video file I can use: {ext or 'no extension'}. Use one of {', '.join(VIDEO_TYPES)}")
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if os.path.getsize(p) > 500e6:
        raise RiptideError("That file is over 500 MB: cut it into parts, or make a smaller copy, first")
    must_pick()
    url = await anyio.to_thread.run_sync(lambda: upload(p, os.path.basename(p)))
    return await acall("add_video", {"url": url, "file": os.path.basename(p), "type": VIDEO_TYPES[ext], "at": at_time,
                                     "name": name, "cover": cover, "muted": muted or None}, timeout=600)


@mcp.tool()
async def get_timeline(everything: bool = False) -> dict:
    """The cut, as an editor sees it: every clip in the order it plays (video, image, 3D world, text and groups),
    each with its start, end and length on the timeline and, for video, the part of its file it plays (source_in,
    source_out), its speed, transitions and whether it has a transcript; the audio tracks and their clips; the gaps
    where nothing but the background shows; and the markers. everything lists every layer, shapes included."""
    return await acall("get_timeline", {"all": everything or None})


@mcp.tool()
async def trim_clip(layer: str, start: float | str | None = None, end: float | str | None = None,
                    length: float | None = None, source_in: float | None = None, ripple: bool = False) -> dict:
    """Trim a clip: start and end are its new start and end on the timeline (seconds). The frames stay where they
    are, as when dragging a clip's edge: a later start skips into the clip, an earlier one shows more of it (as far
    as its file has). length sets its end from its start. source_in slips it: the clip stays where it is on the
    timeline but plays its file from that second. ripple moves everything after the clip's old end by as much as its
    end moved, so no gap opens or overlap forms."""
    return await acall("trim_clip", {"id": layer, "start": start, "end": end, "length": length, "source_in": source_in,
                                     "ripple": ripple or None})


@mcp.tool()
async def split_clip(layer: str, at: float | str | list[float | str]) -> dict:
    """Split a clip in two at a time on the timeline (or into several, at a list of times). Each piece goes on
    playing from the right frame of its file and can then be trimmed, moved, graded or deleted on its own."""
    return await acall("split_clip", {"id": layer, "at": at})


@mcp.tool()
async def ripple_trim(side: str = "start", at_time: float | None = None) -> dict:
    """Fast trimming, as editors do with the playhead: the clip under at_time (the playhead if not given; the
    selected clip first, else the top video there) loses its start up to that time (side "start") or its end from
    that time on (side "end"), and everything after closes up. The stretch is taken from the whole timeline, so
    sound, keyframes and markers after it stay in step."""
    return await acall("ripple_trim", {"side": side, "at": at_time})


@mcp.tool()
async def split_all(at_time: float | None = None) -> dict:
    """Cut every clip, picture, text and shape playing across at_time (the playhead if not given) in two there, and
    every audio clip under it, so each side can be moved, trimmed or deleted on its own."""
    return await acall("split_all", {"at": at_time})


@mcp.tool()
async def insert_clip(media: str, start: float | None = None, end: float | None = None, at_time: float | str | None = None,
                      overwrite: bool = False) -> dict:
    """Put part of a video that is already in the project's media on the timeline, as an editor does from the
    source viewer. media is the video's asset id or file name (get_project lists them), or a video layer whose
    footage to use. start and end are the part of the file in seconds (the marks set in the viewer, or the whole
    clip, if not given). at_time is where it goes (the playhead if not given). Insert (the default) opens a gap that
    long: whatever plays across that time is cut in two and everything after it, sound, keyframes and markers
    included, moves later. overwrite lays it over what is there instead: video clips under it lose that stretch and
    nothing moves. It goes at the depth of the clip it lands on, so titles above stay above."""
    return await acall("insert_clip", {"media": media, "start": start, "end": end, "at": at_time, "overwrite": overwrite or None})


@mcp.tool()
async def move_clip(layers: str | list[str], start: float | str | None = None, by: float | None = None) -> dict:
    """Move clips along the timeline with their keyframes (and a group with what is in it): start puts the first of
    them at that time, by moves them all by so many seconds (negative is earlier)."""
    return await acall("move_clip", {"id": layers, "start": start, "by": by})


@mcp.tool()
async def cut_range(start: float | str, end: float | str) -> dict:
    """Cut the stretch from start to end out of the whole film, as a ripple delete in an editor: every clip and
    sound in it goes, whatever plays across it is cut in two around it (each piece on the right frame), and
    everything after it moves up, keyframes, audio clips and markers with it. The film is that much shorter.
    Animations and 3D worlds that play across it carry on rather than jump."""
    return await acall("cut_range", {"start": start, "end": end})


@mcp.tool()
async def ripple_delete(layers: str | list[str], close_gap: bool = True) -> dict:
    """Delete clips and close the gap they leave: everything after them moves up. When something else still shows
    in that stretch (a clip on another layer), nothing moves, as in an editor."""
    return await acall("ripple_delete", {"id": layers, "close_gap": close_gap})


@mcp.tool()
async def sequence_clips(layers: list[str], start: float | str = 0, lengths: list[float] | None = None,
                         length: float | None = None, gap: float = 0, beats: int | None = None,
                         transition: str | None = None, transition_length: float = 0.4,
                         fit_timeline: bool = True) -> dict:
    """Lay clips one after another in the order given, from start: a rough cut, or a montage. Each keeps the part of
    its file it starts on; lengths (one per clip) or length cuts each one that long; beats cuts each on the music's
    beat, so many beats long (find_beats finds them; needs music with a clear beat). transition puts one between each
    clip and the next (fade, dipblack, wipe, slide, push, zoom...: list_capabilities transitions), overlapping them by
    transition_length. Each later clip sits above the one before. fit_timeline ends the film where the last clip ends."""
    return await acall("sequence_clips", {"ids": layers, "start": start, "lengths": lengths, "length": length, "gap": gap,
                                          "beats": beats, "transition": transition, "transition_length": transition_length,
                                          "fit_timeline": fit_timeline}, timeout=180)


@mcp.tool()
async def picture_wipe(layer: str, picture: str | None = None, softness: float | None = None,
                       light_first: bool | None = None, side: Literal["in", "out"] | None = None) -> dict:
    """Shape a layer's picture wipe (set_transition kind picwipe first): PICTURE is a picture in the project, by its
    name or a picture layer, whose light the wipe follows, the dark parts first ("" for the layer's own light);
    LIGHT_FIRST turns it round; SOFTNESS 0 to 100 is how soft the moving edge is (15). SIDE picks the in or the out
    transition (both if not given)."""
    a: dict = {"layer": layer}
    for k, v in (("picture", picture), ("softness", softness), ("light_first", light_first), ("side", side)):
        if v is not None:
            a[k] = v
    return await acall("picture_wipe", a)


@mcp.tool()
async def set_transition(layer: str, kind: str = "fade", side: Literal["in", "out", "next"] = "next",
                         duration: float = 0.5, direction: Literal["left", "right", "up", "down"] | None = None) -> dict:
    """A transition on a clip: side "next" goes from this clip into the one that starts where it ends (they are
    made to overlap by the duration, the clip on top playing through it); "in" or "out" on the clip alone (a fade
    from or to the background). kind: fade (crossfade), dipblack, dipwhite, wipe, slide, push, zoom, blur, glitch, spin, pop,
    iris, clock, barn (split doors), diamond, blinds, blocks, flip, whip, crosszoom, pixelate, stretch, shatter, cards (card wipe), pageturn, ink, burn, roughwipe, picwipe (a
    picture wipe: its shape from a picture's light, set with picture_wipe) (list_capabilities transitions), or none to take one off. direction is for wipe, slide, push, barn, blinds, whip, cards, pageturn and roughwipe.
    kind smooth (video only) hides a jump cut inside one shot, such as those remove_pauses leaves: the picture flows
    from one side's frame to the other's; with side "next" the clips stay back to back, nothing overlaps."""
    return await acall("set_transition", {"id": layer, "kind": kind, "side": side, "duration": duration, "direction": direction})


@mcp.tool()
async def set_speed(layer: str, speed: float | None = None, ramp_to: float | None = None,
                    ramp_start: float | str | None = None, ramp_end: float | str | None = None,
                    reverse: bool | None = None, keep_length: bool = False, smooth: str | None = None,
                    keep_pitch: bool | None = None) -> dict:
    """A clip's speed in % (50 is half speed, 200 double, 0 a still frame). By default the clip plays the same part of
    its file, so it grows longer slowed down and shorter sped up; keep_length keeps its length instead. ramp_to ramps
    from speed (or its speed now) to ramp_to between ramp_start and ramp_end (the whole clip if left out), eased, for
    a speed ramp. reverse plays it backwards. Its sound follows the speed (higher when faster) unless keep_pitch, which
    keeps a voice at its own pitch at any speed, ramps included. smooth: how a slowed
    clip fills the time between its own frames: "none" (each frame held), "blend" (one fades into the next) or "flow"
    (optical flow: each part of the picture is moved part of the way to where it goes, for smooth slow motion); made
    in exports and the paused preview."""
    return await acall("set_speed", {"id": layer, "speed": speed, "ramp_to": ramp_to, "ramp_start": ramp_start,
                                     "ramp_end": ramp_end, "reverse": reverse, "keep_length": keep_length or None, "smooth": smooth,
                                     "keep_pitch": keep_pitch})


@mcp.tool()
async def hold_frame(layer: str, at: float | str, seconds: float = 2) -> dict:
    """Freeze a clip on the frame at a time for so many seconds, then play on: the rest of the clip moves later."""
    return await acall("hold_frame", {"id": layer, "at": at, "seconds": seconds})


@mcp.tool()
async def transcribe(clip: str, language: str | None = None) -> dict:
    """Find the words said in a clip (a video layer, or an audio clip's id), each with its time, and keep them with
    the clip's file, so every piece cut from it knows its words. This uses the speech to text command set up for
    Riptide (RIPTIDE_TRANSCRIBER, on the computer this MCP server runs on). If none is set up, run the sound from
    export_audio(clip=...) through your own speech to text and give the words with set_transcript. Then
    get_transcript, cut_words, remove_fillers and make_captions(source="speech") work from them."""
    import transcribe as speech
    got = await acall("speech_audio", {"clip": clip}, timeout=300)
    wav = base64.b64decode(got["wav"])
    try:
        words = await asyncio.to_thread(speech.transcribe, wav, language)
    except speech.NoEngine as e:
        raise RiptideError(str(e)) from None
    except RuntimeError as e:
        raise RiptideError(str(e)) from None
    if not words:
        raise RiptideError(f"No words were heard in {got.get('file') or clip}")
    return await acall("set_transcript", {"clip": clip, "words": words, "times": "source"})


@mcp.tool()
async def set_transcript(clip: str, words: list[dict], times: Literal["source", "timeline"] = "source",
                         replace: bool = True) -> dict:
    """Give a clip (a video layer, or an audio clip's id) the words said in it, from any speech to text:
    [{"word": "Hello", "start": 0.42, "end": 0.71}, ...] ("text" or "w" also name the word, "t" the start). times
    "source" means seconds into the clip's file (what speech to text gives for export_audio(clip=...)); "timeline"
    means seconds on the timeline as the clip plays now. The words are kept with the file, so pieces cut from it
    keep theirs. replace false adds them to the words it has, replacing only those they overlap."""
    return await acall("set_transcript", {"clip": clip, "words": words, "times": times, "replace": replace})


@mcp.tool()
async def get_transcript(start: float | str | None = None, end: float | str | None = None, find: str | None = None) -> dict:
    """Every word heard on the timeline as the film plays now, numbered in order, with its time and the clip it comes
    from, and the whole as text with each word's number ("[12] so"). start and end keep to a stretch. find gives
    where a phrase is said (word numbers and time), for cut_words or for placing b-roll, a punch-in or a title."""
    return await acall("get_transcript", {"start": start, "end": end, "find": find})


@mcp.tool()
async def cut_words(from_word: int | None = None, to_word: int | None = None, ranges: list[list[int]] | None = None,
                    phrase: str | None = None, occurrence: int | Literal["all"] = 1) -> dict:
    """Edit the film by its words: cut words out as if deleting them from the transcript, picture and sound with
    them, everything after moving up. Give from_word and to_word (word numbers from get_transcript, both cut), or
    ranges [[from, to], ...] to cut several at once, or a phrase as said (its occurrence: 1 is the first, "all" every
    one). Each cut takes the pause after the words with it (up to a third of a second). Word numbers change after a
    cut: get_transcript again before the next."""
    return await acall("cut_words", {"from": from_word, "to": to_word, "ranges": ranges, "phrase": phrase, "occurrence": occurrence})


@mcp.tool()
async def remove_fillers(words: list[str] | None = None, repeats: bool = True) -> dict:
    """Take filler words out of everything said: um, uh, er, ah, hmm and the like (or the words given), and with
    repeats a word said twice in a row ("the the"). Needs the clips' transcripts (transcribe). For long silences use
    remove_pauses, which listens to the sound itself."""
    return await acall("remove_fillers", {"words": words, "repeats": repeats})


@mcp.tool()
async def audio_levels(at: list[float] | None = None, spectrum: bool = False) -> dict:
    """How loud the mix is, measured as the export will write it (every track and clip with its levels, fades,
    ducking and clean-up, then the export loudness and limiter): the whole mix's loudness in LUFS, its loudest three
    seconds, its peak in dB, and where the limiter has to hold peaks down (where the mix would clip; bring those
    parts down or set a quieter export loudness). AT gives the left and right peaks and the loudness at those times.
    SPECTRUM adds how strong each third of an octave is (25 Hz to 20 kHz, in dB against a full-scale tone), over the
    whole mix and at each AT time: too much low rumble, a harsh peak, missing treble."""
    a = {}
    if at:
        a["at"] = at
    if spectrum:
        a["spectrum"] = True
    return await acall("audio_levels", a, timeout=300)


@mcp.tool()
async def export_audio(clip: str | None = None, start: float | str | None = None, end: float | str | None = None,
                       save_to: str | None = None) -> dict:
    """Sound as a WAV file on this computer: with clip (a video layer, or an audio clip's id), that clip's whole file
    at 16 kHz in one channel, the form speech to text wants (its times are the file's own, for set_transcript); without
    one, the film's mix as it plays, from start to end, to listen to the edit. Returns the file's path."""
    got = await acall("export_audio", {"clip": clip, "start": start, "end": end}, timeout=300)
    data = base64.b64decode(got.pop("wav"))
    if save_to:
        p = os.path.abspath(os.path.expanduser(save_to))
    else:
        folder = os.path.join(tempfile.gettempdir(), "riptide-audio")
        os.makedirs(folder, exist_ok=True)
        stem = "".join(c if c.isalnum() or c in "-_" else "-" for c in os.path.splitext(got.get("file") or "mix")[0])[:60] or "mix"
        p = os.path.join(folder, f"{stem}-{uuid.uuid4().hex[:6]}.wav")
    with open(p, "wb") as f:
        f.write(data)
    return {"ok": True, "path": p, "bytes": len(data), **{k: v for k, v in got.items() if k != "ok"}}


@mcp.tool()
async def punch_in(layer: str, at: float | str | list[float | str], zoom: float = 1.15,
                   until: float | str | list[float | str] | None = None, hold: float | None = None,
                   mode: Literal["cut", "push"] = "cut", duration: float | None = None,
                   focus: list[float] | None = None) -> dict:
    """Punch in on a clip, as editors do on a talking head: at a time (or a list of times, a word or beat each), the
    picture jumps (mode "cut") or eases (mode "push", over duration seconds, about 0.5) zoom times closer, and goes
    back at until (one per time) or after hold seconds, or stays. focus [x, y] is the point of the canvas to close
    in on (a face), which stays where it is; the clip's middle if left out."""
    return await acall("punch_in", {"id": layer, "at": at, "zoom": zoom, "until": until, "hold": hold, "mode": mode,
                                    "duration": duration, "focus": focus})


@mcp.tool()
async def reframe(aspect: str | None = None, width: int | None = None, height: int | None = None,
                  focus: float | list[dict] | None = None, follow: Literal["person"] | None = None,
                  layers: list[str] | None = None, every: float = 0.5) -> dict:
    """Change the film's frame shape, such as "9:16" for a vertical short from a wide video ("16:9", "1:1", "4:5",
    "4:3", "21:9", or a width and height), and refit the clips that filled the old frame to fill the new one. focus
    is where across each clip its subject is, 0 (left edge) to 1 (right), kept in the middle of the frame: one number,
    or keys [{"t": seconds, "x": 0-1}] for a subject that moves. follow "person" finds the person in each clip every
    `every` seconds with Riptide's cut-out (set up the first time) and keeps them in frame. layers refits only those."""
    return await acall("reframe", {"aspect": aspect, "width": width, "height": height, "focus": focus, "follow": follow,
                                   "layers": layers, "every": every}, timeout=1800)


@mcp.tool()
async def match_color(layer: str, to: str, amount: float = 1) -> dict:
    """Grade a clip so its colour matches another's: its exposure, white balance (temp, tint), contrast and
    saturation are set from both clips' frames, so two cameras or two lights cut together. amount 0 to 1 is how far.
    A look on top of both (an adjust layer) then grades them alike."""
    return await acall("match_color", {"id": layer, "to": to, "amount": amount}, timeout=180)


def _media_arg(item: str) -> dict | str:
    """A picture or clip for the editor: a file on this computer is sent to the Riptide server (its address there),
    anything else is passed on as the name or id of media already in the project."""
    p = os.path.abspath(os.path.expanduser(str(item)))
    if not os.path.isfile(p):
        return str(item)
    ext = os.path.splitext(p)[1].lower()
    kind = VIDEO_TYPES.get(ext) or IMAGE_TYPES.get(ext)
    if not kind:
        raise RiptideError(f"Not a picture or a video I can use: {os.path.basename(p)}")
    if os.path.getsize(p) > 500e6:
        raise RiptideError(f"{os.path.basename(p)} is over 500 MB")
    return {"url": upload(p, os.path.basename(p)), "file": os.path.basename(p), "type": kind}


@mcp.tool()
async def read_edit(layer: str | int | None = None, path: str | None = None, sensitivity: float = 50) -> dict:
    """Read a finished edit the way an editor would before remaking it: where it cuts, how long each shot holds,
    which cuts land on the beat of its music (and the beats a minute), how the camera moves in each shot (push in,
    pull out, pan, tilt, still, with or without shake, and by how much) and each shot's colours. LAYER is a video
    clip in the project (an id or name; the picked one if left out), or PATH a video file on this computer, which
    opens on a page of its own. sensitivity 0 to 100 finds softer cuts the higher it is. Returns the shots in order;
    then remake_edit, or remake_presets to keep it as a preset. Words on screen and transitions are not read."""
    must_pick()
    a: dict = {"layer": layer, "sensitivity": sensitivity}
    if path:
        a["reference"] = await anyio.to_thread.run_sync(lambda: _media_arg(path))
        if not isinstance(a["reference"], dict):
            raise RiptideError(f"No such file: {path}")
    return await acall("read_edit", {k: v for k, v in a.items() if v is not None}, timeout=1800)


@mcp.tool()
async def remake_edit(media: list[str], layer: str | int | None = None, path: str | None = None, preset: str | None = None,
                      music: str | None = None, frame: Literal["same", "9:16", "4:5", "1:1", "16:9"] = "same",
                      moves: Literal["as in the edit", "gentler", "bigger", "none"] = "as in the edit", look: bool = True,
                      look_strength: float = .8, changes: str | None = None, name: str | None = None,
                      maker: str | None = None, prompt: str | None = None, seconds: float | None = None,
                      clip_sound: bool = False) -> dict:
    """Rebuild a finished edit with your own pictures and clips, as a new page: the same cuts on the same beats, each
    shot's camera move and colours, to the edit's own music or another piece. MEDIA are pictures and clips, files on
    this computer or media already in the project (names or ids), used in turn, as many as you like; a clip used
    again goes on from where it left off. The edit is LAYER (a video clip in the project), PATH (a video file here,
    opened on a page of its own) or PRESET (one from remake_presets, read before or built in, such as "Every 2 beats,
    pushing in"). MUSIC is "reference" (the edit's own, the default when it has any), "none", a sound in the project
    or an audio file here: with other music, cuts that fell on the edit's beats move onto its beats, so the remake
    takes its length. FRAME makes it another shape (the moves and the place of each picture follow). MOVES as in the
    edit, gentler, bigger or none. LOOK takes each shot's colours from the edit, LOOK_STRENGTH of the way. CHANGES
    are changes in plain words made straight after ("shot 3 uses photo-2.jpg and pushes in; swap shots 1 and 4").
    MAKER is a shot maker plugged into the editor (window.SHOT_MAKERS), which makes each shot as a clip from the
    edit's frame, the shot's picture and PROMPT; Riptide itself makes no video from a picture or a prompt, so without
    one each shot is your picture or clip moving as the edit's camera did. SECONDS is a preset's length when it has
    no music. CLIP_SOUND keeps your clips' own sound under the music. Returns the page, its size and length, and
    each shot's start, end, picture and move; remake_shot then changes one shot alone. Words on screen and
    transitions in the edit are not copied."""
    must_pick()

    def prep():
        a: dict = {"layer": layer, "preset": preset, "frame": frame, "look": look, "look_strength": look_strength,
                   "changes": changes, "name": name, "maker": maker, "prompt": prompt, "seconds": seconds,
                   "clip_sound": clip_sound or None,
                   "moves": {"as in the edit": None, "gentler": "gentler", "bigger": "bigger", "none": "none"}[moves]}
        if path:
            ref = _media_arg(path)
            if not isinstance(ref, dict):
                raise RiptideError(f"No such file: {path}")
            a["reference"] = ref
        a["media"] = [_media_arg(m) for m in media]
        if music and os.path.isfile(os.path.abspath(os.path.expanduser(music))):
            src, nm = _audio_src(music)
            a["music"] = {"src": src, "name": nm}
        else:
            a["music"] = music
        return a
    a = await anyio.to_thread.run_sync(prep)
    return await acall("remake_edit", {k: v for k, v in a.items() if v is not None}, timeout=3600)


@mcp.tool()
async def remake_shot(shot: int | None = None, media: str | None = None, clip: str | None = None,
                      move: Literal["as in the edit", "still", "push in", "pull out", "pan left", "pan right", "tilt up", "tilt down"] | None = None,
                      amount: float | None = None, look: bool | None = None, from_time: float | None = None,
                      words: str | None = None) -> dict:
    """Change one shot of the remake on the open page and leave the rest as they are. SHOT is its number (1 and up),
    with MEDIA (another picture or clip, a file here or a name in the project), CLIP (a video file made elsewhere
    for this shot, used as it is and held still), MOVE, AMOUNT (how big the move is, 1 as now), LOOK (take the
    edit's colours or keep its own) and FROM_TIME (where in a clip the shot starts). Or WORDS, changes in plain
    words: "shot 2 uses photo-4.jpg", "the last shot pulls out, gentler", "swap shots 3 and 5", "shot 1 keeps its
    own colours", "every shot holds still". Returns what was done, what was not understood, and the shots."""
    must_pick()

    def prep():
        a: dict = {"shot": shot, "move": {"as in the edit": "reference"}.get(move, move) if move else None, "amount": amount,
                   "look": look, "from": from_time, "words": words}
        if media:
            a["media"] = _media_arg(media)
            if isinstance(a["media"], dict):
                a["clip"], a["move"] = a.pop("media"), a["move"] or "reference"
        if clip:
            c = _media_arg(clip)
            if not isinstance(c, dict):
                raise RiptideError(f"No such file: {clip}")
            a["clip"] = c
            a["move"] = a["move"] or "still"
        return a
    a = await anyio.to_thread.run_sync(prep)
    return await acall("remake_shot", {k: v for k, v in a.items() if v is not None}, timeout=600)


@mcp.tool()
async def remake_presets(action: Literal["list", "save", "delete", "export", "import"] = "list", name: str | None = None,
                         path: str | None = None) -> dict:
    """Presets for remake_edit: the edits read before and the built-in ones (shots so many beats long, still,
    pushing in, drifting or speeding up). save keeps the edit read last (read_edit or remake_edit) as NAME; delete
    removes one; export writes NAME to PATH as a file to share; import adds the preset in the file at PATH. A preset
    keeps the cuts, beats, moves and colours, not the edit's pictures or music."""
    must_pick()
    if action == "import":
        if not path:
            raise RiptideError("Give the path of the preset file")
        p = os.path.abspath(os.path.expanduser(path))
        if not os.path.isfile(p) or os.path.getsize(p) > 20e6:
            raise RiptideError(f"No preset file at {p}")
        with open(p, encoding="utf-8") as f:
            return await acall("remake_presets", {"action": "import", "json": f.read()})
    r = await acall("remake_presets", {k: v for k, v in {"action": action, "name": name}.items() if v is not None})
    if action == "export":
        if not path:
            raise RiptideError("Give the path to write the preset file to")
        p = os.path.abspath(os.path.expanduser(path))
        with open(p, "w", encoding="utf-8") as f:
            f.write(r.pop("json"))
        r["path"] = p
        r["message"] = f"wrote the preset {name} to {p}"
    return r


@mcp.tool()
async def roll_credits(layer: str | int | None = None, direction: Literal["up", "down", "left", "right"] = "up",
                       start: Literal["off", "here"] = "off", end: Literal["off", "bottom", "middle", "here"] = "off",
                       speed: float | None = None, hold: float | None = None, steady: bool = True, ease: bool = False,
                       stop: bool = False) -> dict:
    """Roll a text layer or a group through the frame like end credits (up, or down), or crawl it across like a news
    ticker (left: in from the right), at one steady speed over its time on the timeline. START off brings it in from
    outside the frame, here starts where it is. END off takes it out of the frame; bottom or middle stops it with its
    end in view there (a short card in the middle is centred) and holds HOLD seconds (2 if not given); here ends where
    it is. SPEED in px a second sets its length instead (the timeline grows to fit). STEADY moves it the same whole
    number of pixels every frame (no judder); EASE eases in and out instead. STOP takes the roll off. It is written as
    two keyframes on its position. Returns where it starts and ends and the pixels a frame."""
    a = {"layer": layer, "direction": direction, "start": start, "end": end, "speed": speed, "hold": hold, "steady": steady,
         "ease": ease or None, "stop": stop or None}
    return await acall("roll_credits", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def make_credits(text: str, start: float | None = None, seconds: float | None = None, speed: float | None = None,
                       end: Literal["off", "bottom", "middle"] = "off", hold: float | None = None, size: float | None = None,
                       font: str | None = None, color: str | None = None, footage_credits: bool = True,
                       name: str | None = None) -> dict:
    """End credits that roll: TEXT has one credit a line, "Role: Name" (or "Role - Name", or a tab between) set either
    side of the middle, any other line centred (the first line of a block is a bold heading), an empty line for room.
    The credits of free footage used in the project are added (footage_credits). They make a group of text layers you
    can edit, from START for SECONDS (the rest of the timeline if not given), rolled up at a steady speed (or SPEED px a
    second), leaving the frame or stopping at the bottom or in the middle (END) for HOLD seconds."""
    a = {"text": text, "start": start, "seconds": seconds, "speed": speed, "end": end, "hold": hold, "size": size, "font": font,
         "color": color, "footage_credits": footage_credits, "name": name}
    return await acall("make_credits", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def preflight(bleed_mm: float = 3, sharp_ppi: float = 250, soft_ppi: float = 150, margin_mm: float = 3) -> dict:
    """Check the design before it goes to print or a PDF, page by page (each frame, or the canvas when there are none),
    for what a printer would send back: fonts this computer does not have, pictures under SOFT_PPI pixels an inch at
    their size on the page (errors) or under SHARP_PPI (warnings), missing pictures, text that does not fit its boxes,
    text cut by the page's edge or within MARGIN_MM of it, text under 6 points, lines under a quarter point, things
    that reach past the edge but not BLEED_MM into the bleed, empty text and layers on no page. Returns each problem
    with its level (error, warning, note), page, layer id and name."""
    return await acall("preflight", {"bleed_mm": bleed_mm, "sharp_ppi": sharp_ppi, "soft_ppi": soft_ppi, "margin_mm": margin_mm})


@mcp.tool()
async def check_spelling(suggestions: int = 5) -> dict:
    """Check the spelling of every text layer on this page against an American English dictionary and the project's
    own words. Words in capitals, words with digits, web and mail addresses and {fields} are left alone. Returns each
    word it does not know with its layer id and name, where it starts in the layer's text (AT), and up to SUGGESTIONS
    right words near it, the likeliest first, and the project's own words."""
    return await acall("check_spelling", {"suggestions": suggestions})


@mcp.tool()
async def fix_spelling(word: str | None = None, to: str | None = None, layer: str | int | None = None, at: int | None = None,
                       all: bool = False, add: list[str] | None = None) -> dict:
    """Change a misspelled WORD TO another, in one LAYER (the first one there, or the one starting at AT, as
    check_spelling gave it) or, with no layer or ALL, every one in every text layer on this page as a whole word.
    Styled words keep their looks. Or ADD words (names, brands, terms) to the project's own words, known from now on.
    One step of undo."""
    a = {"word": word, "to": to, "layer": layer, "at": at, "all": all or None, "add": add}
    return await acall("fix_spelling", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def list_actions() -> dict:
    """The project's actions (steps recorded once in Actions… to play again), each with its steps in words and whether
    each is on, and the name of the one being recorded, if any."""
    return await acall("list_actions", {})


@mcp.tool()
async def play_action(name: str, layers: list[str | int] | None = None) -> dict:
    """Play the action NAME: its steps done again on LAYERS (ids or names) or on the picked layers, one step of undo.
    Changes recorded on a picked layer go to these; changes on another layer go to the layer of that name; moves are
    a share of the canvas, and added layers keep their place on it as a share of its size. Returns the layers picked
    after it (an added layer is picked, as when it was recorded)."""
    a = {"name": name, "layers": layers}
    return await acall("play_action", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def table(layer: str | int | None = None, name: str | None = None, rows: list[list[str]] | None = None, csv: str | None = None,
                header_rows: int | None = None, lines: Literal["all", "rows", "header", "outer", "none"] | None = None,
                columns: list[float] | None = None, fill: str | None = None, header_fill: str | None = None, bands: str | None = None,
                text_colour: str | None = None, header_text: str | None = None, line_colour: str | None = None, line_width: float | None = None,
                padding: float | None = None, text_size: float | None = None, font: str | None = None,
                align: Literal["left", "center", "right"] | None = None, numbers_right: bool | None = None, corners: float | None = None,
                grow: float | None = None, x: float | None = None, y: float | None = None, width: float | None = None, height: float | None = None) -> dict:
    """Make a table layer (rows and columns of words), or change LAYER. ROWS is a list of rows of cell texts, or CSV is
    comma, tab or semicolon separated text. A cell that is only < joins the one on its left, only ^ the one above.
    HEADER_ROWS are bold on HEADER_FILL; BANDS colours every other row ('' for none); LINES draws all cell lines, the
    rows only, the line under the header, the outside or none; COLUMNS gives their widths as shares ([2, 1, 1]), or each
    fits its words; NUMBERS_RIGHT puts numbers at the right of their cells. Words wrap and rows grow to fit them; the
    table is at least HEIGHT tall. GROW is seconds to show the rows one after another. A cell that starts with = is a
    formula worked out as a spreadsheet would (=SUM(B2:B4), =B2*C2, =AVERAGE(ABOVE), =IF(D5>100,"yes","no"); A1 is
    the top left cell, header rows count) and shows its result in the look of the numbers it uses; a cell typed '=5
    shows =5 as words. Returns the cells as they are, and what each shows (SHOWS) when any cell works itself out."""
    a = {"layer": layer, "name": name, "rows": rows, "csv": csv, "header_rows": header_rows, "lines": lines, "columns": columns, "fill": fill,
         "header_fill": header_fill, "bands": bands, "text_colour": text_colour, "header_text": header_text, "line_colour": line_colour,
         "line_width": line_width, "padding": padding, "text_size": text_size, "font": font, "align": align, "numbers_right": numbers_right,
         "corners": corners, "grow": grow, "x": x, "y": y, "width": width, "height": height}
    return await acall("table", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def table_cell(layer: str | int, row: int | None = None, column: int | None = None, text: str | None = None,
                     add_row: int | None = None, add_column: int | None = None, delete_row: int | None = None,
                     delete_column: int | None = None) -> dict:
    """Read or set one cell of the table LAYER (ROW and COLUMN count from 0; give TEXT to set it), or put an empty row
    or column in at ADD_ROW or ADD_COLUMN, or take out DELETE_ROW or DELETE_COLUMN. One step of undo. For a formula,
    SHOWS is its result (and WHY says what is wrong with one that can't be read)."""
    a = {"layer": layer, "row": row, "column": column, "text": text, "add_row": add_row, "add_column": add_column,
         "delete_row": delete_row, "delete_column": delete_column}
    return await acall("table_cell", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def table_sheet(path: str, layer: str | int | None = None) -> dict:
    """Save the table LAYER (the first table if left out) as a spreadsheet (.xlsx) at PATH (a file, or a folder to
    write it into): numbers as numbers in the look they were typed in, formulas as formulas with their last result,
    words as words, header rows bold and frozen, joined cells joined. To bring a spreadsheet in as a table with its
    formulas, use table with the rows of read_sheet, or Table from a spreadsheet in the editor."""
    out = await acall("table_sheet", {"layer": layer} if layer is not None else {}, timeout=60)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".xlsx"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, f"{re.sub(r'[^A-Za-z0-9 _-]+', ' ', out.get('name') or 'Table').strip() or 'Table'}.xlsx")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out.pop("xlsx")))
    out["file"] = os.path.abspath(target)
    return out


@mcp.tool()
async def work_together(start: bool = False, name: str | None = None, room: str | None = None, key: str | None = None,
                        leave: bool = False) -> dict:
    """Working together: several people editing this project at once, each in their own window, through this Riptide
    server. To share or join, the user explicitly chooses Work together in the editor. Shared MCP calls require
    the shared_project tool and a private code. Ordinary tools refuse shared windows. This tool can report
    whether an ordinary local window is shared; it never grants access or returns an invite link."""
    a = {"start": start or None, "name": name, "room": room, "key": key, "leave": leave or None}
    return await acall("work_together", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def check_edit() -> dict:
    """Look the cut over for what an editor would fix before it goes out: gaps where only the background shows,
    flash frames (a clip on screen under a quarter second), transitions longer than their clip, clips that run past
    the end of their file (their last frame holds), two clips' own sound playing at once, audio running past the end,
    captions too near the edge, missing media. Then see_frames and export_audio to look and listen."""
    return await acall("check_edit")


@mcp.tool()
async def render_video(format: Literal["mp4", "webm", "mov", "gif", "png"] | None = None, resolution: int | None = None,
                       fps: Literal[24, 25, 30, 60] | None = None,
                       quality: Literal["draft", "standard", "high", "max"] | None = None,
                       aspect: Literal["canvas", "16:9", "9:16", "1:1", "4:5"] | None = None,
                       fit: Literal["fill", "fit"] | None = None, start: float | str | None = None,
                       end: float | str | None = None, audio: bool = True, transparent: bool | None = None,
                       name: str | None = None, folder: str | None = None, preset: str | None = None,
                       burn_in: dict | None = None) -> dict:
    """Render the film to a video file, as the editor's Export does, and save it on the computer the Riptide server
    runs on: in folder (default the Riptide Renders folder in Movies, or in the home folder), named name (default the
    project's). resolution is the short side in pixels (1080 makes 1920×1080 wide or 1080×1920 tall; 0 is the canvas
    size); aspect another frame shape, filled (cropped) or fitted (bars); start and end render a stretch; png is a zip
    of frames; mov and webm can be transparent. The editor's window shows the progress; it takes a while for long
    films. Left out: mp4, 1080, 30 fps, high, the canvas's shape, fill. preset takes the settings of one of Export's
    presets, by id or name (yt1080, yt4k, vertical, square, portrait, prores, webmalpha, web, gif, or one the person
    saved), and anything else given overrides it. For several versions (a master, a vertical cut, a web copy), call it
    once for each with its own name. Returns the file's path.
    burn_in draws over every frame, for review copies: {"text": {"on": true, "words": "Draft", "place": "across"
    (or tl, tc, tr, bl, bc, br, c), "size": 6, "opacity": 25}, "picture": {"on": true, "asset": media id, "place": "tr",
    "size": 12 (% of the width), "opacity": 80}, "timecode": {"on": true, "place": "bl"}, "frame": {"on": true,
    "place": "bl"}, "name": {"on": true, "place": "tl"}} (any of them)."""
    a = {"format": format, "resolution": resolution, "fps": fps, "quality": quality, "aspect": aspect, "fit": fit,
         "start": start, "end": end, "audio": audio, "transparent": transparent, "name": name, "folder": folder,
         "preset": preset, "burn_in": burn_in}
    return await acall("render_video", {k: v for k, v in a.items() if v is not None}, timeout=7200)


def _file_b64(path: str, most: float = 40e6) -> tuple[str, str]:
    p = os.path.abspath(os.path.expanduser(path))
    if not os.path.isfile(p):
        raise RiptideError(f"No such file: {p}")
    if os.path.getsize(p) > most:
        raise RiptideError(f"That file is over {int(most / 1e6)} MB")
    with open(p, "rb") as f:
        return base64.b64encode(f.read()).decode(), os.path.basename(p)


@mcp.tool()
async def character_styles(name: str | None = None, look: dict | None = None, rename_from: str | None = None,
                           delete: str | None = None, layer: str | int | None = None, apply: str | None = None,
                           clear: bool = False, words: str | None = None, every: bool = False,
                           from_: int | None = None, to: int | None = None) -> dict:
    """Character styles: named looks for words (bold red "Warning", a product name in its own font). NAME with LOOK
    (any of weight, italic, fill, font, underline, strike, pos "sup" or "sub", highlight, size, track) makes or
    changes one, and every word in it changes with it; RENAME_FROM renames as it changes; DELETE takes one away (its
    words keep their look). APPLY puts a style on words of the text LAYER (WORDS, the first or EVERY match; or
    letters FROM_ to TO; or all of it); CLEAR takes styles off instead. With none of these, lists the styles and
    how many words use each. One step of undo."""
    a = {"name": name, "look": look, "rename_from": rename_from, "delete": delete, "layer": layer, "apply": apply,
         "clear": clear or None, "words": words, "every": every or None, "from": from_, "to": to}
    return await acall("character_styles", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def footnote(layer: str | int | None = None, words: str | None = None, after: str | None = None,
                   at: int | None = None, number: int | None = None, delete: int | None = None,
                   settings: dict | None = None) -> dict:
    """Footnotes and endnotes. LAYER with WORDS adds a note to that text, its raised number AFTER the given words (or
    at letter AT, or at the end), and its words at the foot of its page. NUMBER with WORDS changes a note's words;
    DELETE takes note NUMBER out. SETTINGS {place: "foot" or "end", numbers: "1", "i", "a" or "*", restart: true to
    start again on each page} sets how they are placed and numbered (endnotes go on the last page, or where a text
    holds {notes}). With none of these, lists every note. Word documents carry them both ways. One step of undo."""
    a = {"layer": layer, "words": words, "after": after, "at": at, "number": number, "delete": delete, "settings": settings}
    return await acall("footnote", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def art_brush(layer: str | int, brush: str | int | None = None, width: float | None = None,
                    fit: str | None = None, flip: bool | None = None, colour: str | None = None,
                    apart: float | None = None, sizes_vary: float | None = None, stray: float | None = None,
                    turns: float | None = None, turn_with_line: bool | None = None, seed: int | None = None,
                    hide_brush: bool = False, off: bool = False) -> dict:
    """Draw the drawn line LAYER with the shape BRUSH bent along it (a leaf vine, a rope, an arrow that follows a
    curve). WIDTH in px (0 keeps the brush's own height); FIT "stretch" (once along the whole line), "repeat" (end
    to end) or "scatter" (copies strewn along it, as a scatter brush: APART is how far apart in % of a copy's
    width, SIZES_VARY in %, STRAY in px either side, TURNS in degrees, TURN_WITH_LINE, and SEED for another draw);
    FLIP turns it over; COLOUR "line" (the line's colour) or "own" (the brush's); HIDE_BRUSH hides the shape used.
    OFF makes it a plain line again. One step of undo."""
    a = {"layer": layer, "brush": brush, "width": width, "fit": fit, "flip": flip, "colour": colour, "apart": apart,
         "sizes_vary": sizes_vary, "stray": stray, "turns": turns, "turn_with_line": turn_with_line, "seed": seed,
         "hide_brush": hide_brush or None, "off": off or None}
    return await acall("art_brush", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def print_colours(profile: str | None = None, standard: bool = False, intent: str | None = None,
                        mark: bool | None = None, proof: bool | None = None, colours: list[str] | None = None) -> dict:
    """Print colours. PROFILE is the path of the print shop's colour profile (.icc or .icm, CMYK) to proof and print
    with; STANDARD goes back to a plain press. INTENT "perceptual" or "relative"; MARK shows colours that cannot
    print; PROOF shows the canvas as it would print. COLOURS (hex) are each given as their inks (C, M, Y, K in
    percent), how they would come out, and whether they can print. Export CMYK PDFs with export_pdf cmyk."""
    a = {"standard": standard or None, "intent": intent, "mark": mark, "proof": proof, "colours": colours}
    if profile:
        a["profile_base64"], _ = _file_b64(profile, 20e6)
    return await acall("print_colours", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def take_out(clip: str | int, area: str | int | None = None, box: list[float] | None = None,
                   feather: float | None = None, name: str | None = None, off: bool = False) -> dict:
    """Take something out of the video CLIP (a passer-by, a sign, a mark on the lens): the background comes back
    behind it, made from the frames where it is elsewhere, following the camera's moves. AREA is a shape layer over
    the thing (keyed to follow it if it moves), or BOX [x, y, w, h] on the canvas makes one (NAME). FEATHER softens
    the edge in px. OFF shows everything again. Says how much of the background it could find. One step of undo."""
    a = {"clip": clip, "area": area, "box": box, "feather": feather, "name": name, "off": off or None}
    return await acall("take_out", {k: v for k, v in a.items() if v is not None}, timeout=900)


@mcp.tool()
async def swatches(file: str | None = None, text: str | None = None, from_picture: str | int | None = None,
                   count: int | None = None, prefix: str | None = None, add: bool = True,
                   save: str | None = None, title: str | None = None) -> dict:
    """Colour swatches as the project's named colours. FILE reads a swatch file (.ase, .aco, a palette list of
    "R G B name" lines, or CSS variables); TEXT reads the same from text. FROM_PICTURE takes the COUNT (2 to 12)
    main colours of a picture layer, named PREFIX 1, 2... (ADD false only lists them). SAVE writes every named
    colour as an .ase file at that path, called TITLE. With none of these, lists the named colours."""
    a = {"text": text, "from_picture": from_picture, "count": count, "prefix": prefix, "add": None if add else False,
         "title": title, "save": True if save else None}
    if file:
        a["file_base64"], a["name"] = _file_b64(file, 10e6)
    out = await acall("swatches", {k: v for k, v in a.items() if v is not None})
    if save:
        target = os.path.abspath(os.path.expanduser(save))
        if os.path.isdir(target) or not target.lower().endswith(".ase"):
            os.makedirs(target, exist_ok=True)
            target = os.path.join(target, "swatches.ase")
        else:
            os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "wb") as f:
            f.write(base64.b64decode(out.pop("file_base64")))
        out["file"] = target
    return out


@mcp.tool()
async def place_sound(clip: str | int, world: str | int | None = None, prop: str | None = None,
                      at: list[float] | None = None, near: float | None = None, reach: float | None = None,
                      off: bool = False) -> dict:
    """Place the sound CLIP in a 3D world layer WORLD (the first if left out): at the prop PROP (by id or name; it
    follows the prop as it moves) or at AT [x, y, z] in metres. It is then heard from where the camera is: as loud
    as recorded within NEAR metres (5 if left out) and half as loud at twice that, from the left or the right as the
    camera turns and passes it, a little duller behind, and silent past REACH metres (60). OFF plays it as recorded
    again. The preview and every export hear it the same way. One step of undo."""
    a = {"clip": clip, "world": world, "prop": prop, "at": at, "near": near, "reach": reach, "off": off or None}
    return await acall("place_sound", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def track_changes(on: bool | None = None, show: bool | None = None, name: str | None = None,
                        layer: str | int | None = None, accept: str | list[str] | None = None,
                        reject: str | list[str] | None = None) -> dict:
    """Tracked changes in texts, as in a word processor's review. ON keeps what is added and taken out from now on,
    with who (NAME, the same as on comments) and when; SHOW draws added words underlined and taken-out words struck
    through in each person's colour. ACCEPT or REJECT a change by its id (or a list, or "all"; with LAYER, all in
    that text): accepting keeps it as it is, rejecting puts it back as it was. Lists every change with its id, kind,
    words, who, when and text. Word documents carry them both ways. One step of undo."""
    a = {"on": on, "show": show, "name": name, "layer": layer, "accept": accept, "reject": reject}
    return await acall("track_changes", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def book_index(terms: list | None = None, add: list | None = None, remove: list[str] | None = None,
                     mark: dict | None = None, place: str | bool | None = None, settings: dict | None = None) -> dict:
    """A book's index: the words a reader looks up at the back, each with its pages, kept right as pages move.
    TERMS sets the words to find (replacing them all), ADD adds or changes some, REMOVE takes some out: each a word
    or {term, also: other forms such as "tide, tidal", under: a main entry to put it under, see: another entry it
    points at instead of pages}. MARK {layer, words, entry, every} marks words where they stand in a text (ENTRY is
    "Main: sub" to put it under another; EVERY marks each time the words come). PLACE puts a text showing the index
    on that page (a frame's name or id; true for the last page). SETTINGS {letters: letter headings, ranges: 5-7
    for pages in a row}. Says the index as it stands. Word documents carry it both ways. One step of undo."""
    a = {"terms": terms, "add": add, "remove": remove, "mark": mark, "place": place, "settings": settings}
    return await acall("book_index", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def render_pass(layer: str | int | None = None, pass_: str | None = None, prop: str | None = None,
                      near: float | None = None, far: float | None = None, make: bool | list[str] = False) -> dict:
    """Film the 3D world LAYER (the first if left out) as a render pass for compositing, through the same camera:
    PASS_ "depth" (near white, far black, over what is in view, or between NEAR and FAR metres), "facing" (each
    surface's normal as colour), "props" (each prop a flat colour of its own, the set dark grey), "matte" (white
    where PROP shows, or every prop when PROP is empty, black elsewhere and where anything stands in front), or
    "picture" to film it as usual. Pictures, videos and image sequences export it as they would the picture. MAKE
    copies the world once for each pass (true for all four, or a list), hidden and lined up with it. One step of undo."""
    a = {"layer": layer, "pass": pass_, "prop": prop, "near": near, "far": far, "make": make or None}
    return await acall("render_pass", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def pattern_styles(rules: list[dict] | None = None, add: list[dict] | None = None, remove: int | None = None) -> dict:
    """Styles by pattern: a character style put by itself on every stretch of words that fits a pattern, as words are
    typed and edited (prices in bold, every email address underlined). Each rule is {ready: one of the ready-made
    patterns (numbers, prices, percent, dates, times, emails, web, phones, hashtags, handles, quotes, brackets,
    caps; and the start of each paragraph: firstwords with count, upto with mark, or firstline as it wraps), or
    words: a word or list of words, or pattern: a pattern of your own; style: the character style (make it with
    character_styles first); text_style: only in texts of that text style; match_case}. RULES sets them all,
    ADD adds some, REMOVE takes out the rule of that number. Says each rule and how many stretches it styles. Styling
    by hand still wins. One step of undo."""
    a = {"rules": rules, "add": add, "remove": remove}
    return await acall("pattern_styles", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def baseline_grid(step: float | None = None, start: float | None = None, show: bool | None = None,
                        on: bool | None = None, align: str | list[str] | None = None,
                        release: str | list[str] | None = None) -> dict:
    """A baseline grid: even lines down every page that the lines of text sit on, so texts side by side line up.
    STEP is how far apart the lines are (px), START where the first is from the top of the page (px); SHOW draws the
    grid on the pages; ON false lets texts go back to their own spacing. ALIGN puts texts on the grid (names or ids,
    or "all"), RELEASE takes them off. A text on the grid has the foot of each line on a grid line, as far apart as
    the grid, or two or more grid lines when its own spacing is wider. Says which texts are on it."""
    a = {"step": step, "start": start, "show": show, "on": on, "align": align, "release": release}
    return await acall("baseline_grid", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def patch_layer(layer: str | int | None = None, name: str | None = None, preset: str | None = None,
                      add: list[dict] | None = None, set: list[dict] | None = None, join: list[dict] | None = None,
                      remove: str | None = None, knobs: list[float] | None = None) -> dict:
    """A patch layer: live visuals made by joining boxes, run on the graphics card every frame (made if LAYER is left
    out, named NAME). PRESET starts from tunnel (feedback), kaleid, glitch (what is under it) or field. ADD boxes,
    each {op, as: a name to join it by, inputs: [boxes], params: {"P.x": ...}, layer: for a Layer box}; the kinds
    and their numbers are in the answer (sources noise, osc, shape, gradient, solid, layer, under, feedback; effects
    colour, invert, threshold, posterize, blur, edges, kaleid, mirror, transform, pixelate, scroll, wave; combine mix,
    blend, displace, mask). SET [{box, params, knobs: {"P.x": "u1"}}] changes numbers or makes them follow Knob 1 to
    4; JOIN [{from, to, slot}] joins boxes (to "out" for the picture); REMOVE takes a box out; KNOBS sets the four
    knobs (0 to 1), which can be keyed. One step of undo."""
    a = {"layer": layer, "name": name, "preset": preset, "add": add, "set": set, "join": join, "remove": remove, "knobs": knobs}
    return await acall("patch_layer", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def prop_screen(prop: str, layer: str | int | None = None, world: str | int | None = None, front: bool | None = None,
                      glow: bool | None = None, hide_layer: bool = False, off: bool = False) -> dict:
    """Show another layer's picture on a 3D prop, live, frame for frame, as a screen in the scene plays: a clip on a
    television, a design frame on a phone, a patch layer's visuals on a billboard. PROP is the prop (name or id) in
    WORLD (the first world if left out); LAYER the layer it shows (not a world); FRONT puts it on a box's front face
    only; GLOW false lights it like paint rather than a lit screen; HIDE_LAYER hides the layer itself so it shows only
    on the prop; OFF takes the picture off. One step of undo."""
    a = {"prop": prop, "layer": layer, "world": world, "front": front, "glow": glow, "hide_layer": hide_layer or None, "off": off or None}
    return await acall("prop_screen", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def colour_decision(layer: str | int, file: str | None = None, id: str | None = None, slope: list[float] | None = None,
                          offset: list[float] | None = None, power: list[float] | None = None, saturation: float | None = None,
                          save: str | None = None, off: bool = False) -> dict:
    """A layer's colour decision (ASC CDL), the standard way a grade travels between programs: SLOPE, OFFSET and
    POWER (three numbers each, red, green and blue) and SATURATION, run first in the layer's grade. FILE reads a .cc,
    .ccc or .cdl (the correction named ID, or the first); SAVE writes the layer's as a .cc, .ccc or .cdl file at
    that path (by its ending); OFF turns it off. Says the numbers as they stand. One step of undo."""
    a = {"layer": layer, "id": id, "slope": slope, "offset": offset, "power": power, "saturation": saturation, "off": off or None}
    if file:
        p = os.path.abspath(os.path.expanduser(file))
        if not os.path.isfile(p):
            raise RiptideError(f"No such file: {p}")
        with open(p, "r", encoding="utf-8", errors="replace") as f:
            a["file_text"] = f.read(2_000_000)
    if save:
        ext = os.path.splitext(save)[1].lower().lstrip(".")
        a["write"] = ext if ext in ("cc", "ccc", "cdl") else "cc"
    out = await acall("colour_decision", {k: v for k, v in a.items() if v is not None})
    if save:
        target = os.path.abspath(os.path.expanduser(save))
        if not os.path.splitext(target)[1]:
            target += ".cc"
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w", encoding="utf-8") as f:
            f.write(out.pop("file_text"))
        out["file"] = target
    return out


@mcp.tool()
async def chapters(format: str = "text", save: str | None = None) -> dict:
    """The timeline's markers as a video's chapters, each named by its marker (one with no name gets a number) and
    the first at the start. Exported MP4, MOV and WebM videos carry them as their own chapters, which players list
    and jump between. FORMAT text gives lines of times and names, ready for a video's description on a video site;
    vtt gives a WebVTT chapter file, for web players. SAVE writes it to that path. Says what video sites usually ask
    of chapters (three or more, each at least 10 seconds). Add markers with add_marker."""
    out = await acall("chapters", {"format": "vtt" if format == "vtt" else "text"})
    if save:
        target = os.path.abspath(os.path.expanduser(save))
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w", encoding="utf-8") as f:
            f.write(out.get("vtt") if format == "vtt" else out.get("text", ""))
        out["file"] = target
    return out


@mcp.tool()
async def perspective_grid(kind: int | None = None, vanishing_points: list[list[float]] | None = None, ground_point: list[float] | None = None,
                           cell: float | None = None, cells: int | None = None, depth: float | None = None, show: bool | None = None,
                           plane: str | None = None, put: list[str | int] | str | None = None, off: list[str | int] | str | None = None,
                           reset: bool = False) -> dict:
    """A perspective grid over the canvas, in one, two or three point perspective (KIND 1, 2 or 3), made from one true
    camera so each cell is the same size in the scene. VANISHING_POINTS are canvas [x, y] points (one, two on one
    horizon, or three); GROUND_POINT is where the walls meet the floor (below the horizon); CELL is one cell's
    height there in pixels, CELLS how many each way; DEPTH is the lens for one point. PUT lays layers (names, ids or
    "all") flat on PLANE: left, right or floor (and front in one point). A layer on the grid slides along its wall or
    floor when its position changes, keeps its own size and turn there, and follows the grid when the grid moves.
    OFF takes layers off. RESET starts the grid again. Says where everything is. One step of undo."""
    a = {"kind": kind, "vanishing_points": vanishing_points, "ground_point": ground_point, "cell": cell, "cells": cells, "depth": depth,
         "show": show, "plane": plane, "put": put, "off": off, "reset": reset or None}
    return await acall("perspective_grid", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def export_epub(path: str, title: str | None = None, author: str | None = None, language: str | None = None,
                      cover: bool = True, at_time: float | str | None = None) -> dict:
    """Write the pages' words and pictures as an e-book (EPUB 3) that any e-book reader flows to its own screen and
    type size: a chapter for each page (a frame is a page) in reading order, headings (texts in a style named
    Heading, Title, Chapter or Section, or with In contents on) in the reader's contents, styled words, lists, tables,
    footnotes as the reader's own notes, pictures and charts in place, and the first page as the cover (COVER false
    leaves it out). PATH is the file (.epub), or a folder to write book.epub into. TITLE, AUTHOR and LANGUAGE (like
    en or fr) go in the book's own details. AT_TIME is the moment taken (the playhead if left out)."""
    args = {k: v for k, v in {"title": title, "author": author, "language": language, "cover": cover, "time": at_time}.items() if v is not None}
    out = await acall("export_epub", args, timeout=180)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".epub"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "book.epub")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out.pop("epub")))
    out["file"] = os.path.abspath(target)
    return out


@mcp.tool()
async def shape_land(layer: str | int | None = None, start: str | None = None, across: float | None = None, seed: int | None = None,
                     strokes: list[dict] | None = None, snow_line: float | None = None, water_level: float | str | None = None,
                     height_map: str | None = None,
                     high: float | None = None, low: float | None = None, probe: list[list[float]] | None = None,
                     stand_props: bool = False, save_heights: str | None = None, heights_size: int = 505, surface_asset: str | None = None) -> dict:
    """A world's own land, sculpted and painted (its ground becomes Shaped land). START begins again from hills,
    flat, mountains, dunes or island, ACROSS metres wide (SEED changes the start's shapes). STROKES are brush strokes:
    {tool: raise | lower | smooth | flatten | paint | plant, at: [x, z] or points: [[x, z], ...], size (metres
    across), strength (1 to 100), repeat (times over the same place), level (flatten's height, metres), paint (grass,
    rock, sand, snow, dirt or auto), plant (firs, leafy, bushes, rocks, or none to clear)}; places are metres from the
    middle. Plants grow as thickly as painted, the same every time, never on cliffs (but rocks). Unpainted land is rock where steep and snow above
    SNOW_LINE metres (0: none). WATER_LEVEL fills it with a lake or the sea up to that height in metres, with sandy
    shores just above ("none" takes the water away). HEIGHT_MAP is a grey picture file (black LOW, white HIGH metres). PROBE gives the
    height at places [[x, z], ...]. STAND_PROPS stands every prop on the land where it is (after the strokes).
    SAVE_HEIGHTS writes the land's heights to that path as a 16-bit grey PNG for other 3D programs, HEIGHTS_SIZE
    pixels square (505 by default; black the lowest, white the highest, both said). Says the land's lowest and
    highest. SURFACE_ASSET sets an already imported PNG/JPEG/WebP image ID as the terrain's surface (empty string clears; paint tints the image). One step of undo. (export_scene takes the land itself into a .glb.)"""
    a = {"layer": layer, "start": start, "across": across, "seed": seed, "strokes": strokes, "snow_line": snow_line, "water_level": water_level,
         "high": high, "low": low, "probe": probe, "stand_props": stand_props or None, "surface_asset": surface_asset,
         "save_heights": max(2, min(4097, int(heights_size))) if save_heights else None}
    if height_map:
        data, name = _file_b64(height_map, 30e6)
        kind = {"jpg": "jpeg", "jpeg": "jpeg", "webp": "webp"}.get(name.rsplit(".", 1)[-1].lower(), "png")
        a["height_map"] = f"data:image/{kind};base64,{data}"
    out = await acall("shape_land", {k: v for k, v in a.items() if v is not None}, timeout=120)
    if save_heights and out.get("heights_png"):
        target = os.path.abspath(os.path.expanduser(save_heights))
        if not target.lower().endswith(".png"):
            os.makedirs(target, exist_ok=True)
            target = os.path.join(target, "heights.png")
        else:
            os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "wb") as f:
            f.write(base64.b64decode(out.pop("heights_png")))
        out["heights_file"] = target
    return out


@mcp.tool()
async def export_game(path: str, layer: str | None = None, title: str | None = None, at_time: float | str | None = None) -> dict:
    """Write a 3D world (LAYER, or the picked or first one) as a game: one web page that anyone opens in a browser to
    walk through it in the first person (mouse or finger to look, W A S D or the arrows to walk, Shift to run, Space to
    jump; on a phone the left half walks). The ground, props, people and land come as built, lit by the world's sun
    and sky, and what props do in the walk view comes too: doors, pickups, messages, a goal that ends the run with
    its time, jump pads (set_behaviour). The page needs nothing else, so it can go on any web host. PATH is the file
    (.html), or a folder to write game.html into. TITLE shows on its start screen and tab."""
    args = {k: v for k, v in {"layer": layer, "title": title, "time": at_time}.items() if v is not None}
    out = await acall("export_game", args, timeout=300)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith((".html", ".htm")):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "game.html")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out.pop("html")))
    out["file"] = os.path.abspath(target)
    return out


@mcp.tool()
async def make_pattern(layers: list[str | int] | None = None, layout: str = "grid", gap: float = 0, fill: str | int | None = None,
                       hide_shapes: bool = True, name: str | None = None, remake: str | int | None = None) -> dict:
    """Make LAYERS (shapes, drawings, text or pictures) into one tile of a pattern that repeats without a seam,
    anything crossing the tile's edge carried round to the far side: LAYOUT grid, brickrow or brickcol, GAP pixels
    between repeats. The tile goes into Media as a picture (NAME) and fills FILL (a layer with a fill), or a new
    rectangle over the page, as a Pattern fill at the shapes' own size; HIDE_SHAPES hides the shapes it was made
    from. REMAKE (a layer filled this way) brings its tile up to date after its shapes changed. One step of undo."""
    a = {"layers": layers, "layout": layout, "gap": gap, "fill": fill, "hide_shapes": hide_shapes, "name": name, "remake": remake}
    return await acall("make_pattern", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def form_field(layer: str | int | None = None, kind: str | None = None, name: str | None = None, starts_as: str | None = None,
                     choices: list[str] | None = None, ticked: bool | None = None, required: bool | None = None,
                     letter_size: float | None = None, list: bool = False) -> dict:
    """Make LAYER (a box, oval, drawn shape or text) a form field that people fill in once the frames are exported
    as a PDF (export_pdf): KIND text (one line), lines (several), check (a tick box), radio (one of a set: buttons
    with the same NAME, STARTS_AS being each one's choice), choice (pick from CHOICES), or none to stop it being one.
    NAME is the field's name in the PDF, STARTS_AS its starting words or choice, TICKED for a tick box or the set's
    picked button, REQUIRED if it must be filled, LETTER_SIZE in pixels (0 fits the box). A text layer becomes the
    field itself, its words the starting words. LIST gives every field. Placing a PDF (place_pdf) brings its form
    fields in as fields again. One step of undo."""
    if list:
        return await acall("form_field", {"list": True})
    a = {"layer": layer, "kind": kind, "name": name, "starts_as": starts_as, "choices": choices, "ticked": ticked, "required": required, "letter_size": letter_size}
    return await acall("form_field", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def export_animation(path: str, format: Literal["apng", "webp"] = "apng", fps: Literal[10, 12, 15, 24, 25, 30, 60] = 24,
                           resolution: int = 480, aspect: Literal["canvas", "16:9", "9:16", "1:1", "4:5"] = "canvas",
                           fit: Literal["fill", "fit"] = "fill", start: float = 0, end: float | None = None,
                           transparent: bool = False, quality: Literal["draft", "standard", "high", "max"] = "high",
                           loops: int = 0) -> dict:
    """Write the film (or START to END seconds) as one moving picture that plays by itself in browsers, chats and
    design programs: FORMAT apng (an animated PNG, every frame exact) or webp (an animated WebP, far smaller, at
    QUALITY). RESOLUTION is the short side in pixels (0 the canvas's size), ASPECT and FIT another frame shape,
    TRANSPARENT keeps see-through parts, LOOPS how many times it plays (0 for ever). Made in the editor, no server
    needed; frames that change nothing are held, not repeated. PATH is the file, or a folder to write into."""
    out = await acall("export_animation", {"format": format, "fps": fps, "resolution": resolution, "aspect": aspect, "fit": fit,
                                           "start": start, "end": end, "transparent": transparent, "quality": quality, "loops": loops}, timeout=600)
    ext = ".webp" if out.get("format") == "webp" else ".png"
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(ext):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "animation" + ext)
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out.pop("file")))
    out["file"] = os.path.abspath(target)
    return out


@mcp.tool()
async def code_layer(kind: Literal["qr", "code128", "ean13"] = "qr", data: str | None = None, layer: str | int | None = None,
                     error_correction: Literal["L", "M", "Q", "H"] | None = None, modules: Literal["square", "dots", "rounded"] | None = None,
                     colour: str | None = None, paper: str | None = None, margin: int | None = None, digits: bool | None = None,
                     x: float | None = None, y: float | None = None, width: float | None = None, height: float | None = None,
                     name: str | None = None) -> dict:
    """Add a QR code or barcode layer, or change LAYER (one made this way). KIND qr (any words or a web address in
    DATA, ERROR_CORRECTION L, M, Q or H, the higher the more of it can be covered and still read; MODULES squares,
    dots or rounded), code128 (letters, numbers and signs, as on parcels) or ean13 (12 digits of a product number;
    the check digit is worked out, or checked if 13 are given). COLOUR is the dark part, PAPER the light part (none
    for see-through), MARGIN the clear border in modules, DIGITS prints a barcode's digits under it. X, Y, WIDTH,
    HEIGHT place it. The answer gives the QR code's version and size, or the barcode's digits. One step of undo."""
    a = {"kind": kind, "data": data, "layer": layer, "error_correction": error_correction, "modules": modules, "colour": colour, "paper": paper,
         "margin": margin, "digits": digits, "x": x, "y": y, "width": width, "height": height, "name": name}
    return await acall("code_layer", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def export_animated_svg(path: str, fps: Literal[10, 12, 15, 24, 25, 30, 60] = 24, start: float = 0, end: float | None = None,
                              layers: list[str | int] | None = None, transparent: bool = False, loop: bool = True) -> dict:
    """Write the film (START to END seconds, or only LAYERS) as one animated SVG that plays by itself in any browser
    and web page, sharp at any size. Layers that never change are written once, ones that only move, turn, grow or
    fade are written once and moved by the file's own animation, and ones that change otherwise are written as each
    look they take, at FPS looks a second at most. TRANSPARENT leaves out the background; LOOP false plays it once
    and holds the end. PATH is the file (.svg), or a folder to write into."""
    args = {k: v for k, v in {"fps": fps, "start": start, "end": end, "layers": layers, "transparent": transparent, "loop": loop}.items() if v is not None}
    out = await acall("export_animated_svg", args, timeout=600)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".svg"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "animation.svg")
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "w", encoding="utf-8") as f:
        f.write(out.pop("svg"))
    out["file"] = os.path.abspath(target)
    return out


@mcp.tool()
async def object_styles(action: Literal["list", "new", "update", "apply", "detach", "rename", "delete"] = "list", name: str | None = None,
                        from_layer: str | int | None = None, layers: list[str | int] | None = None, sections: list[str] | None = None,
                        to: str | None = None) -> dict:
    """Object styles: a named look that shapes, lines, text and pictures share (fill and gradient, line, corners,
    dashes and ends, layer styles such as shadow and glow, effects, outline). ACTION new makes NAME from FROM_LAYER's
    look (SECTIONS limits it, from Style, Dashes and ends, Layer styles, Effects, Outline, Table) and gives it to LAYERS;
    update makes NAME what FROM_LAYER now looks like, on every layer that uses it; apply gives NAME to LAYERS;
    detach frees LAYERS from their style, keeping their look; rename renames NAME TO; delete removes NAME, its layers
    keeping their look; list gives every style, its layers and the ones changed by hand. One step of undo. A style made
    from a table with sections ["Table"] is a table style: fills, bands, lines, padding, type and corners, each table
    keeping its own words, header rows and column widths."""
    a = {"action": action, "name": name, "from_layer": from_layer, "layers": layers, "sections": sections, "to": to}
    return await acall("object_styles", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def vertical_text(layer: str | int, direction: Literal["upright", "mixed", "across"] = "upright",
                        align: Literal["top", "middle", "bottom"] | None = None, column_gap: float | None = None) -> dict:
    """Set a text layer down the page instead of across: DIRECTION upright stacks every letter one under the next
    (signs, banners), mixed sets Chinese, Japanese and Korean upright with runs of Latin letters and numbers on their
    side, as vertical type is read; across puts it back. Each line of the text is a column, the next to the left.
    ALIGN runs along the columns; COLUMN_GAP is the step from one column to the next in pixels. One step of undo."""
    a = {"layer": layer, "direction": direction, "align": align, "column_gap": column_gap}
    return await acall("vertical_text", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def sound_buses(action: Literal["list", "new", "assign", "set", "delete"] = "list", name: str | None = None,
                      tracks: list[str] | None = None, volume: float | None = None, muted: bool | None = None,
                      rename: str | None = None) -> dict:
    """Sound buses: groups of audio tracks that play through their own level, mute, EQ, level control, reverb and
    echo together before the mix (all the voices, all the music). ACTION new makes a bus called NAME and sends TRACKS
    to it (VOLUME 0 to 1); assign sends TRACKS to bus NAME (no NAME: straight to the mix); set changes NAME's VOLUME,
    MUTED or RENAME; delete removes it, its tracks going straight to the mix; list gives every bus. A bus's EQ and
    effects are set with clean_audio(bus=NAME, ...). One step of undo."""
    a = {"action": action, "name": name, "tracks": tracks, "volume": volume, "muted": muted, "rename": rename}
    return await acall("sound_buses", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def surround_sound(speakers: Literal["stereo", "5.1"] | None = None, track: str | None = None, layer: str | None = None,
                         bus: str | None = None, place: Literal["front", "centre", "around", "rear", "angle"] | None = None,
                         angle: float | None = None, low_end: float | None = None) -> dict:
    """Surround sound. SPEAKERS 5.1 mixes the project in six channels (left, right, centre, low end, left and right
    behind) and every export carries them (a 5.1 WAV from export_audio, 5.1 sound in mp4, webm and mov); stereo goes
    back to two. Then place an audio TRACK, a video LAYER's own sound or a BUS (a track on a bus goes with its bus):
    PLACE front (left and right, as in stereo), centre (voices), around (front and behind, for music or a crowd),
    rear, or angle with ANGLE in degrees (0 straight ahead, -30 the left speaker, 110 the right one behind, 180
    straight behind); LOW_END 0 to 1 sends that much of its bass under 120 Hz to the subwoofer as well. With no
    arguments it lists where everything is placed. audio_levels gives each channel's level at a moment."""
    a = {"speakers": speakers, "track": track, "layer": layer, "bus": bus, "place": place, "angle": angle, "low_end": low_end}
    return await acall("surround_sound", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def draw_in_3d(layer: str | None = None, action: Literal["add", "list", "delete", "clear"] | None = None,
                     strokes: list[dict] | None = None, index: list[int] | None = None) -> dict:
    """Pen lines drawn in a 3D world layer, hanging in the scene and seen from any side (the scene editor's Draw in
    3D). ACTION add draws STROKES, each {points: [[x, y, z], ...] in metres with y above the ground (a fourth number
    0 to 1 thins the line there, as a pen pressed lightly), color "#rrggbb", width in cm, fill "#rrggbb" or true for
    its own colour (the line closed and filled flat), at: seconds for a drawn frame that holds until the next one};
    list gives every line and the drawn frames; delete takes away the lines at INDEX; clear takes them all away.
    LAYER is the world layer's name or id (the first world when left out). One step of undo."""
    a = {"layer": layer, "action": action, "strokes": strokes, "index": index}
    return await acall("draw_in_3d", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def stop_motion(action: Literal["take", "make"] = "take", count: int | None = None, every: float | None = None,
                      fps: float | None = None, hold: int | None = None, at: float | None = None,
                      picture_files: list[str] | None = None, mirror: bool | None = None) -> dict:
    """Stop motion and time-lapse as a frame-by-frame picture layer covering the frame, from AT seconds (the
    playhead when left out). ACTION take takes COUNT pictures from the camera of the computer the editor runs on,
    one every EVERY seconds (a time-lapse) or as fast as it can; make builds the layer from PICTURE_FILES (paths to
    PNG or JPEG files, in order). FPS is the frames a second the pictures play at (12 when left out), HOLD how many
    frames each is held (1, 2 or 3: shooting on ones, twos or threes). Each picture can be painted on afterwards."""
    a = {"action": action, "count": count, "every": every, "fps": fps, "hold": hold, "at": at, "mirror": mirror}
    if picture_files:
        import base64
        a["pictures"] = [base64.b64encode(open(f, "rb").read()).decode() for f in picture_files]
        a["action"] = "make"
    timeout = 60 + (count or 1) * ((every or 0) + 1)
    return await acall("stop_motion", {k: v for k, v in a.items() if v is not None}, timeout=timeout)


@mcp.tool()
async def simplify_lines(layers: list[str] | None = None, amount: float = 40, keep_corners: bool = True) -> dict:
    """The same shape with far fewer points, for drawn lines and shapes (path layers) with too many: a traced picture,
    a placed PDF or SVG, a shaky line. LAYERS are names or ids (the picked layers when left out). AMOUNT 0 to 100 is
    how far the line may move to lose points (40 when left out: hardly visibly); KEEP_CORNERS false smooths sharp
    corners over too. Lines made with the Draw tool keep their strokes. Gives the points before and after; one step
    of undo."""
    a = {"layers": layers, "amount": amount, "keep_corners": keep_corners}
    return await acall("simplify_lines", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def line_up(take: str, guide: str | None = None) -> dict:
    """Line up a re-recorded line (dubbing, a voice done again) with the original's timing, word by word, so it fits
    the mouth on screen. TAKE is the id of the sound clip recorded again (get_timeline gives clip ids); GUIDE the id
    of the original sound clip or the name or id of a video layer whose own sound is the original (the nearest clip
    that meets the take on the timeline when left out). The take is stretched and squeezed in place with its pitch
    kept, then starts and ends with the original, as a new recording (undo puts the old one back). Up to 30 seconds."""
    a = {"take": take, "guide": guide}
    return await acall("line_up", {k: v for k, v in a.items() if v is not None}, timeout=180)


@mcp.tool()
async def package_project(path: str, media: bool = True, fonts: bool = True, words: bool = True) -> dict:
    """Package the open project for someone else, as one zip: the project file (.rip), a Media folder with every
    picture, clip, sound and model as a file of its own, a Fonts folder with the font files the user added, the
    words of the pages as a Word document (when there are any), and Contents.txt listing what each file is, which
    layers use it, the fonts in use and where each comes from, and anything missing. PATH is the .zip file, or a
    folder to write it into. MEDIA, FONTS and WORDS false leave those out."""
    out = await acall("package_project", {"media": media, "fonts": fonts, "words": words}, timeout=300)
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(".zip"):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, out["name"])
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(base64.b64decode(out["zip"]))
    return {"file": os.path.abspath(target), "files": out["files"], "missing": out["missing"], "contents": out["contents"]}


@mcp.tool()
async def brushes(action: Literal["list", "from_picture", "load", "set", "delete"] = "list", layer: str | None = None,
                  picture_file: str | None = None, light_paints: bool | None = None, brush_file: str | None = None,
                  tip: str | None = None, name: str | None = None, spacing: float | None = None, angle: float | None = None,
                  turn_with_stroke: bool | None = None, turn_at_random: float | None = None, scatter: float | None = None,
                  size_varies: float | None = None) -> dict:
    """Brushes of the user's own for paint_pixels. from_picture makes one from a picture LAYER or a PICTURE_FILE
    (its dark parts paint; LIGHT_PAINTS for the light ones); load reads the picture brushes in a BRUSH_FILE (.abr,
    the brush files painting programs save); set changes TIP's SPACING (times its size between stamps), ANGLE
    (degrees), TURN_WITH_STROKE, TURN_AT_RANDOM (degrees either way), SCATTER (times its size off the line) and
    SIZE_VARIES (0 to 1); delete removes TIP; list gives them all. Paint with one by giving its tip ("b:<id>") in a
    paint_pixels brush or erase step. Strokes keep the settings they were painted with."""
    a = {"action": action, "layer": layer, "light_paints": light_paints, "tip": tip, "name": name, "spacing": spacing, "angle": angle,
         "turn_with_stroke": turn_with_stroke, "turn_at_random": turn_at_random, "scatter": scatter, "size_varies": size_varies}
    if picture_file:
        a["picture"] = base64.b64encode(open(os.path.expanduser(picture_file), "rb").read()).decode()
        a["name"] = name or os.path.splitext(os.path.basename(picture_file))[0]
    if brush_file:
        a["file"] = base64.b64encode(open(os.path.expanduser(brush_file), "rb").read()).decode()
        a["name"] = os.path.basename(brush_file)
    return await acall("brushes", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def media_info(items: list[str] | None = None, rating: int | None = None, label: str | None = None,
                     tags: list[str] | None = None, add_tags: list[str] | None = None, remove_tags: list[str] | None = None,
                     min_rating: int | None = None, with_label: str | None = None, with_tag: str | None = None,
                     details: bool = True) -> dict:
    """Rate, label and tag the project's media, and read what a photo's camera kept (camera, lens, exposure, focal
    length, when and where it was taken). ITEMS are media names or ids; give them with RATING (1 to 5, 0 for none),
    LABEL (red, yellow, green, blue, purple, or "" for none), TAGS (replacing them) or ADD_TAGS and REMOVE_TAGS.
    With no ITEMS it lists all the media, only those with MIN_RATING stars and up, WITH_LABEL or WITH_TAG if given.
    DETAILS false leaves out the camera details."""
    a = {"items": items, "rating": rating, "label": label, "tags": tags, "add_tags": add_tags, "remove_tags": remove_tags,
         "min_rating": min_rating, "with_label": with_label, "with_tag": with_tag, "details": details}
    return await acall("media_info", {k: v for k, v in a.items() if v is not None})


@mcp.tool()
async def enlarge_picture(layer: str, scale: int = 2, edges: Literal["crisp", "natural"] = "crisp") -> dict:
    """Give a picture layer two, three or four times the pixels, its detail kept as well as plain maths can: spread
    out smoothly, then put right again and again so that, shrunk back, it gives the picture it came from. crisp keeps
    each new pixel within the colours of the pixels it came from (hard edges, no rims round them); natural is softer.
    It doesn't invent detail that was never there. The layer keeps its place and size on the canvas; one undo step.
    At most 16384 px a side and 100 million pixels."""
    return await acall("enlarge_picture", {"layer": layer, "scale": scale, "edges": edges}, timeout=900)


@mcp.tool()
async def export_web_page(path: str, frames: list[str] | None = None, single_file: bool = False,
                          at_time: float | None = None) -> dict:
    """Export the frames on the canvas as a web page: each frame a section in reading order (or the whole canvas when
    there are no frames). Text stays real text with its font, size, weight, styled words and alignment; rectangles,
    ellipses and frames stay boxes in CSS (fills, gradients, corners, borders, shadows, clipping), and a frame with
    auto layout becomes flexbox. Anything CSS can't draw goes in as a picture of how it looks, twice as sharp. Taps
    that go to another frame become links to its section. FRAMES names some frames (names or ids) instead of all.
    PATH is a .zip (index.html, style.css, images/, fonts/) or, with SINGLE_FILE, an .html with everything inside;
    a folder writes <project> web page.zip or .html into it."""
    args = {"single_file": single_file}
    if frames: args["frames"] = frames
    if at_time is not None: args["time"] = at_time
    out = await acall("export_web_page", args, timeout=300)
    ext = ".html" if single_file else ".zip"
    target = os.path.expanduser(path)
    if os.path.isdir(target) or not target.lower().endswith(ext):
        os.makedirs(target, exist_ok=True)
        target = os.path.join(target, "web page" + ext)
    else:
        os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
    with open(target, "wb") as f:
        f.write(out["html"].encode("utf-8") if single_file else base64.b64decode(out["zip"]))
    keep = {k: out[k] for k in ("sections", "frames", "text", "boxes", "pictures", "links") if k in out}
    return {"file": os.path.abspath(target), **keep, **({"files": out["files"]} if "files" in out else {})}


@mcp.tool()
async def cut_out_subject(layer: str, box: list[float] | None = None, at_time: float | None = None, fps: float = 12,
                          show: Literal["cut-out", "whole"] | None = None, keep: Literal["subject", "around"] | None = None,
                          soften: float | None = None) -> dict:
    """Cut a person or thing out of a whole video clip. BOX is [x0, y0, x1, y1] round the subject in the clip's own
    pixels, on the frame at AT_TIME (the playhead if left out); its outline is found there, then followed frame by
    frame through the whole clip, forward and back (FPS outlines a second, then blended between). The clip then shows
    only the subject, with what was round it see-through. SHOW whole shows the whole clip again (cut-out brings the
    cut back), KEEP around keeps what is round the subject instead, SOFTEN blurs the cut's edge by that many pixels;
    these three work without BOX once a clip has been cut."""
    args: dict = {"layer": layer, "fps": fps}
    if box is not None: args["box"] = box
    if at_time is not None: args["at"] = at_time
    if show is not None: args["show"] = show
    if keep is not None: args["keep"] = keep
    if soften is not None: args["soften"] = soften
    return await acall("cut_out_subject", args, timeout=1800)


@mcp.tool()
async def stepped_motion(layer: str, fps: str | int | None = None, wobble: float | None = None,
                         wobble_turn: float | None = None) -> dict:
    """Give a layer (or a group, or a video clip) a frame rate of its own while the project stays smooth: hand-drawn
    animation on twos, stop motion, or a choppy look. FPS is smooth, 24, 15, 12, 8, 6 or 4 poses a second; each pose
    holds for its share of a second, and a clip holds each picture the same way. WOBBLE (px) and WOBBLE_TURN
    (degrees) move and turn it a little at random on each new pose, the boil of things drawn again each frame; the
    same each time it plays."""
    args: dict = {"layer": layer}
    if fps is not None: args["fps"] = fps
    if wobble is not None: args["wobble"] = wobble
    if wobble_turn is not None: args["wobble_turn"] = wobble_turn
    return await acall("stepped_motion", args)


@mcp.tool()
async def extend_picture(layer: str, top: int = 0, right: int = 0, bottom: int = 0, left: int = 0,
                         shape: Literal["16:9", "9:16", "1:1", "4:5", "3:2", "2:3"] | None = None,
                         at: Literal["middle", "top", "bottom", "left", "right"] = "middle", fill: bool = True) -> dict:
    """Give a picture layer more room round it: TOP, RIGHT, BOTTOM and LEFT in the picture's own pixels, or SHAPE to
    grow it to that shape with the picture AT the middle, top, bottom, left or right. The new edge is built from the
    picture itself, square by square from the bits that fit best, its colours eased to meet the picture where they
    touch; it carries on what is there (grass, sand, a wall) and adds nothing new. FILL false leaves it clear. The
    picture's own part stays exactly as it was and where it was on the canvas; one undo step."""
    args: dict = {"layer": layer, "top": top, "right": right, "bottom": bottom, "left": left, "at": at, "fill": fill}
    if shape: args["shape"] = shape
    return await acall("extend_picture", args, timeout=900)


@mcp.tool()
async def refine_key(layer: str, shrink: float | None = None, soften: float | None = None, light_wrap: float | None = None,
                     wrap_size: float | None = None, show_matte: bool | None = None) -> dict:
    """Finish a green screen (or brightness) key on a layer that has one. SHRINK pulls the edge in by that many pixels
    (-20 to 20, below 0 pushes it out), taking off the fringe of screen colour; SOFTEN blurs the edge alone (px);
    LIGHT_WRAP (0 to 100) lets the light of what is behind spill over the subject's edge as real light would, WRAP_SIZE
    how far in (px); SHOW_MATTE shows the key itself in black and white."""
    args: dict = {"layer": layer}
    for k, v in (("shrink", shrink), ("soften", soften), ("light_wrap", light_wrap), ("wrap_size", wrap_size), ("show_matte", show_matte)):
        if v is not None: args[k] = v
    return await acall("refine_key", args)


@mcp.tool()
async def script_prompter(text: str | None = None, words_a_minute: int | None = None, size: int | None = None,
                          mirror: bool | None = None, show: bool | None = None) -> dict:
    """The script to read from while recording (a teleprompter), kept with the project. TEXT is the words to say;
    WORDS_A_MINUTE how fast it scrolls (60 to 260); SIZE the type (18 to 72 px); MIRROR flips it for prompter glass;
    SHOW opens or closes it in the editor. It scrolls by itself while a voice-over, camera or screen recording runs.
    The answer gives the word count and how many minutes it takes to read at that speed."""
    args: dict = {}
    for k, v in (("text", text), ("words_a_minute", words_a_minute), ("size", size), ("mirror", mirror), ("show", show)):
        if v is not None: args[k] = v
    return await acall("script_prompter", args)


@mcp.tool()
async def remove_dust(layer: str, sensitivity: Literal["low", "normal", "high"] = "normal", find_only: bool = False) -> dict:
    """Find the small soft dark spots a dirty camera sensor leaves in smooth places (sky, walls) on a picture layer and
    fill each from what is round it, as one step of undo. A spot must be darker than its surroundings by well more
    than the picture's own grain, small and roughly round, in a place with no edge or detail through it, so birds,
    wires, words and texture stay. FIND_ONLY lists them (where and how big) without changing anything."""
    return await acall("remove_dust", {"layer": layer, "sensitivity": sensitivity, "find_only": find_only}, timeout=300)


@mcp.tool()
async def replace_part(track: str, start: float, end: float, path: str) -> dict:
    """Punch in: put a new recording (an audio file at PATH) in place of START..END seconds on a sound track (its name
    or id), as one step of undo. What was there is cut out round it (a clip across it becomes two) with short fades at
    the joins, and the new sound is cut to exactly that length, from its own start. Use it to mend a fluffed sentence
    in a voice-over without recording the whole take again. Returns the track's clips afterwards."""
    src, name = _audio_src(path)
    return await acall("replace_part", {"track": track, "from": start, "to": end, "src": src, "name": os.path.splitext(name)[0]}, timeout=300)


@mcp.tool()
async def picture_in_text(layer: str, picture: str | None = None, path: str | None = None, after: str | None = None,
                          before: str | None = None, at: int | None = None, size: float | None = None,
                          list: bool = False, remove: int | None = None) -> dict:
    """Put a picture right into a text layer's words, as a letter is: an icon before a heading, a logo in a sentence, a
    flag beside a name. It stands on the line's baseline, a little taller than a capital, and moves with the words as
    they wrap and as words are typed before it. PICTURE is one in Media (its name), or PATH a picture file to add.
    Where: AFTER the first place some words are (a space goes between), BEFORE them, or AT a letter index; else at
    the end. SIZE in px makes it bigger or smaller (it is 0.8 of that tall), and its line grows to fit. LIST gives
    the pictures in the layer (where each is); REMOVE takes out the one at that letter index. It shows in the
    editor, pictures, video, SVG, web pages and Word documents (Word's own pictures in the line, read back in too)."""
    args: dict = {"layer": layer}
    if list:
        args["list"] = True
    elif remove is not None:
        args["remove"] = remove
    else:
        if path:
            p = os.path.abspath(os.path.expanduser(path))
            ext = os.path.splitext(p)[1].lower()
            if ext not in IMAGE_TYPES:
                raise RiptideError(f"Not a picture I can use: {ext or 'no extension'}. Use one of {', '.join(IMAGE_TYPES)}")
            if not os.path.isfile(p):
                raise RiptideError(f"No such file: {p}")
            with open(p, "rb") as f:
                args["src"] = f"data:{IMAGE_TYPES[ext]};base64," + base64.b64encode(f.read()).decode()
            args["name"] = os.path.basename(p)
        elif picture:
            args["picture"] = picture
        else:
            raise RiptideError("Give picture (one in Media, by name) or path (a picture file)")
        for k, v in (("after", after), ("before", before), ("at", at), ("size", size)):
            if v is not None:
                args[k] = v
    return await acall("picture_in_text", args, timeout=120)


@mcp.tool()
async def deblur_picture(layer: str, kind: Literal["shake", "focus"] = "shake", direction: float | None = None,
                         length: float | None = None, radius: float | None = None,
                         strength: Literal["gentle", "normal", "strong"] = "normal", find_only: bool = False) -> dict:
    """Take out blur from a picture layer by undoing it, not only sharpening its edges: SHAKE, a camera that moved in a
    straight line while the shutter was open (DIRECTION in degrees as you see it, 0 side to side, 90 up and down, and
    LENGTH in px; leave both out to read them from the picture), or FOCUS, a lens out of focus (RADIUS in px). How
    hard it is undone follows the picture's own noise; STRENGTH gentle keeps more grain down, strong gets more back.
    The result is a new picture in place of the old one, one step of undo. FIND_ONLY reads the shake and changes
    nothing (sure near 1 means a clear straight shake). A shake that is not straight (a curve or a twist) is not undone
    well this way."""
    args: dict = {"layer": layer, "kind": kind, "strength": strength}
    if find_only:
        args["find_only"] = True
    for k, v in (("direction", direction), ("length", length), ("radius", radius)):
        if v is not None:
            args[k] = v
    if kind == "focus" and radius is None and not find_only:
        raise RiptideError("radius: how big the out of focus blur is, in px")
    return await acall("deblur_picture", args, timeout=600)


@mcp.tool()
async def weave(group: str, at: list[float] | list[list[float]] | None = None, clear: bool = False) -> dict:
    """Weave the shapes of a group over and under each other where they cross, as links of a chain or rings through
    each other. AT is a point on the canvas [x, y] (or a list of them) where two of the group's shapes cross: the one
    underneath there comes up over the other in that crossing only; a point on a crossing already woven puts it back.
    CLEAR puts the whole group back to its plain order. Each crossing keeps its over and under as the group moves,
    turns and scales, in pictures, video, PDFs and SVG. Returns the crossings woven."""
    args: dict = {"group": group}
    if clear:
        args["clear"] = True
    if at is not None:
        args["at"] = at
    return await acall("weave", args, timeout=120)


@mcp.tool()
async def split_song(track: str | None = None, clip: str | None = None,
                     parts: list[Literal["drums", "bass", "centre", "rest"]] | None = None) -> dict:
    """Split a song on a sound track (its name or id, or CLIP, a clip of it) into parts, each on a track of its own
    under it, and mute the original: drums (what hits), bass (the low notes), centre (what is panned to the middle,
    mostly the lead voice) and rest (chords, pads, what is spread to the sides). The parts add up to the song exactly,
    so with all four up it sounds as it did; leave a part out to drop it (a song without drums under a voice-over).
    Made by sound analysis, not a learned model, so parts bleed into each other more than in a studio's stems; a song
    in mono has all its held notes in centre."""
    args: dict = {}
    if track:
        args["track"] = track
    if clip:
        args["clip"] = clip
    if not args:
        raise RiptideError("Give track (the song's sound track) or clip")
    if parts:
        args["parts"] = parts
    return await acall("split_song", args, timeout=900)


@mcp.tool()
async def undo() -> dict:
    """Undo the last change in the editor."""
    return await acall("undo")


@mcp.tool()
async def redo() -> dict:
    """Redo the last undone change."""
    return await acall("redo")


@mcp.tool()
async def get_project_json() -> dict:
    """The full project data (layers, keyframes, markers), without embedded media, for detailed inspection."""
    return await acall("get_project_json")


def http_app():
    """ASGI app for the streamable-HTTP transport; server.py serves it at /mcp."""
    return mcp.streamable_http_app(json_response=True, stateless_http=True)


if __name__ == "__main__":
    mcp.run("stdio")
