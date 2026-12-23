<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/riptide-wordmark-white.svg">
    <source media="(prefers-color-scheme: light)" srcset="brand/riptide-wordmark.svg">
    <img src="brand/riptide-wordmark.svg" alt="Riptide" width="420">
  </picture>
</p>

# Riptide

A browser motion-graphics and image editor with a small Flask backend for video export.

Think of Riptide as one app: a free, open source replacement for Figma, Blender, Jitter, Photoshop, and Unreal Engine in one app with MCP.

## Video mode
- Layers: rectangle, ellipse, polygon, star, arc, text, image; move, resize, snap to centre, hide/lock, reorder, duplicate, copy/paste
- Groups: select layers and press Cmd+G (or right-click > Group) to group them; move, resize, turn, scale, fade or keyframe the group to do it to all of them; expand/collapse it in the layer list; Shift+Cmd+G ungroups, leaving each layer where it shows. Groups do not nest, and 3D layers do not follow their group yet
- Motion paths: a selected layer whose position is keyframed shows its path on the canvas, a dot for every frame (close together where it moves slowly), a square at each keyframe and a diamond halfway between two. Drag a square to move that keyframe (an axis that was not keyed gets keys first, so only that point moves). Drag a diamond to bend that stretch into a curve through the point; double-click it to straighten it. Bends go into exports, Lottie included, and the file. Layers inside a group, locked layers and layers moved by following, physics or a formula show no handles. Agents use get_motion_path and bend_motion_path.
- Frame by frame (Animate > New frame-by-frame drawing, or Draw frame by frame on any picture layer): a drawing for each frame, as in hand-drawn animation, each held until the next starts. New frame (Shift+N) starts a clear drawing at the playhead, Copy frame (Shift+C) starts one from the drawing showing, and the picture tools paint the drawing that shows. Onion skin shows the drawing before in red and the one after in green, faintly. Ticks on the layer's timeline row show where each drawing starts. Exports, the file and undo keep every drawing. Agents use add_drawing_frame, delete_drawing_frame and list_drawing_frames, then paint_pixels.
- Text styles (a text layer's Style row): keep a set of type settings (font, weight, size, leading, tracking, word gap, italic, case, alignment) under a name, such as Heading or Caption, and give it to any text layer. Changing a style changes every text layer using it. A layer changed by hand shows the style's name with a star, and the menu puts it right again or makes the style match it everywhere. Styles can be renamed or deleted (the layers keep their settings) and are saved with the project. Agents use set_text_style, apply_text_style and list_text_styles.
- Copy look and Paste look (right-click a layer, Opt+Shift+Cmd+C and Opt+Cmd+V): one layer's settings onto others, section by section as the inspector groups them. Paste look lists the sections the copied layer has set, with the ones that make a look (grade, colour wheels, curves, effects, layer styles, outline, vignette and LUT, blend mode) picked to start with, and sets each picked one on every selected layer as it is on the copied one, keyframes included and moved to where each layer starts. Words, drawings, pictures and footage never change, and locked layers are left alone. One undo takes it all back. Agents use copy_look.
- Process pictures like this one (right-click a picture layer, or File): pick any number of photos and each gets that layer's look (grade, colour wheels, curves, developing, colour work, effects, layer styles, LUT) at its own size and shape, saved as JPEG, PNG or WebP, one by one or in one zip, with an optional longest side. The layer's place, size, crop and healing stay with its own picture, and the project does not change. A file that is not a picture is named and the rest still done. Agents use process_pictures with files or folders on the computer.
- Groups with their own time, like a composition inside the composition: a group's Own time section plays its layers from Start at, at Speed %, and over again every Loop every s, or at whatever time its keyed Time says (hold a key for a freeze, key it downwards to play back). The group's own box, moves and fades stay on the project's time, and keying one of its layers lands on that layer's own time. Footage inside plays its own frames and its own sound to match: looped, slower and lower, faster, or backwards
- Keyframe any property with 23 easing curves; edit text in place on the canvas
- Outline effects (Outline, on shapes, drawn lines, pictures and clips): Rounding rounds sharp corners, Grow moves the outline out (or in below 0) with round corners, Zig-zag adds ridges (Ridges per 100 px), Roughen pushes it about (Bumps per 100 px, Speed to keep them moving), and Smooth turns the points into curves. All keyable; the fill, the stroke, a picture's edge, SVG and Lottie export follow the changed outline
- Combine shapes (groups, or Union, Subtract, Intersect and Exclude shapes in the palette with two or more selected): the group's layers drawn as one shape, all of them (Union), the bottom one with the rest cut out (Subtract), only where they overlap (Intersect) or where they don't (Exclude). It takes the top layer's fill, or the bottom one's for Subtract; a picture at the bottom keeps its pixels, so it is cut like a cookie cutter. It stays live, so the shapes can still be moved and animated, and layer styles on the group go round the result. Agents set combine on the group with update_layer
- Wrap at (text layers): set a width and the words flow onto new lines so none is wider, breaking at spaces, with the box that wide so Left, Centre and Right line up inside it; line breaks you type stay, a typewriter reveal still counts the same letters, and agents set it with update_layer (wrapW, 0 for off)
- Letter by letter (text layers): each letter comes in from From X and From Y away, at From size and From turn, faded to Fade from, and settles into place as Sweep goes from 0 to 100, in the Order chosen (first to last, last to first, from the middle, from the edges or shuffled); Softness is how many are on their way at once, and a Wave keeps them bobbing one after another. The animations list has Letters rise in, drop in, pop in, spin in and fade in, and Letters wave. Agents set it with update_layer (ltSweep, ltSoft, ltOrder, ltX, ltY, ltScale, ltTurn, ltFade, ltWave, ltWaveLen, ltWaveSpeed)
- Motion blur (Effects, any flat layer): with it on, a moving layer is drawn several times across the shutter and those averaged, as a camera sees a thing moving while its shutter is open; Shutter ° sets how long (180 is half a frame, at the export's frame rate). How many looks it takes goes by how far the layer moves, so a still one costs nothing, and a spin blurs most at its ends. Agents turn it on with update_layer (mblur, mbAngle)
- Layer styles (any flat layer, and groups, which are then drawn as one so a shadow goes under the lot and an outline round the outside): Shadow, Outer glow, Outline, Inner shadow, Inner glow, Overlay and Bevel, each off at 0 and on with its amount, with its own colour, softness, distance and light direction showing once it's on. They work from the layer's finished shape, so they follow text, a picture's own see-through parts, masks and cut-outs as they change, and every setting can be keyed; agents set them with update_layer
- Along a path (any flat layer): name a line layer, one drawn with the pen or by hand, in On the line, and the layer sits on it at Along % of its length; key Along % to send it along, and turn on Turn with it to face the way the line goes. Text on a line is laid out on it letter by letter, each standing on the line and turned with it, starting at Along % (Lift raises it off the line). The line can move, turn and be reshaped, and what is on it follows; agents set it with update_layer (along, alongAt, alongTurn, alongLift)
- Repeat (any flat layer): Copies draws the layer again and again, each copy moved on by Step X and Step Y, turned by Turn each, sized by Size each and fading towards Last opacity, for rows, fans, spirals and tunnels from one layer. Delay each puts every copy later in the layer's own animation, so a moving thing leaves a trail of itself. All of it keyframes, Copies too; agents set it with update_layer (rep, repX, repY, repRot, repScale, repFade, repDelay)
- Puppet pins: Puppet pins, in a layer's Transform section (or the command search), sticks pins in a picture, footage, text or a shape. Click to add one, drag one to bend the layer, Alt-click one to take it out. The layer bends as if it were rubber held at its pins and stays as stiff as it can between them, so an arm waves or a word leans without the rest stretching. Each move of a pin is a key at the playhead, eased between keys; in Image mode it is a still warp
- Expressions: drive any number of a layer with a formula in its Expressions section, one line each, such as `rotation = time * 90`, `x = wiggle(2, 20)`, `scale = loop('pingpong')` or `x = layer('Ball', 'x') + 40`. A formula sees the value its keyframes give, the time, the frame and the layer's other numbers, and has wiggle, loop (cycle, pingpong, offset), linear and ease ranges, noise, random, layer links, beat() and the usual maths. Formulas are read as maths only, never run as code, so a project from anyone is safe to open. A number driven by a formula shows its label in blue
- Following another layer: Follows in a layer's panel picks another layer in the same group for it to move, turn and grow with, anywhere in the stack (an arm on a body, a label on a moving card, a whole rig on one layer). Its own animation plays on top, measured from the layer it follows, and its panel shows those numbers. Picking or dropping a leader keeps it where it is at the playhead, so nothing jumps, and dragging it on the canvas, nudging and aligning still put it where you point. Deleting the leader leaves its followers where they were. Agents use `link_layer`.
- Fonts: the system's own, a library of 55 web fonts (sans, serif, display, script and monospace, each previewed in itself in the Font menu and fetched only when used), or your own .ttf, .otf, .woff or .woff2 file, saved inside the project. Text also takes italic, alignment (left, centre, right), case (as typed, UPPERCASE, lowercase, Title Case) and leading (line height, keyframeable); exports wait for every font to load
- Timeline: zoom (Ctrl/Cmd + wheel, slider, Fit), expandable per-property keyframe rows, layer in/out trim bars, slide layers in time, split at playhead (Cmd+K), markers (M), snapping to playhead/markers/keys/edits (hold Shift to bypass)
- Blend modes, colour adjustments (brightness, contrast, saturation, hue, grayscale, sepia, invert) and blur/shadow, all keyframeable
- Over 100 animation presets (entrances, exits, emphasis, editorial, 3D, figures, loops and music), among them Swoop, Whip, Bloom and Glitch in and out, Bounce in, Tilt in, Shrink, Fold up, Wobble, Nod and Sway: click to apply at the playhead or drag onto a layer in the viewer or timeline
- Video clips as layers: import or drop MP4/WebM/MOV, trim with the layer bar, set Source in, animate/adjust/blend like any layer; frame-accurate in exports. A split clip carries on from the frame it was split at
- Clip sound: a video clip keeps its own sound, in the preview and in exports, drawn as a waveform along its bar, with Volume % (keyframe it to ride the level), Mute, and fades in and out. Set an audio track to Duck and it dips under the clips' own sound while it is loud, like someone talking, and comes back up after
- Pan (a sound track's Track section, and a video clip's own sound under Clip, keyable): puts the sound left or right, -100 all left to 100 all right, as a balance, so the middle is as loud as before and a one-channel recording plays on both sides. The preview and the export pan the same way. Agents: `set_audio_track` pan, and `apan` on a video layer
- A sound clip's own pan (right-click the clip on the timeline, Pan): Left, Right, halfway, any value, or moving left to right (or back) across the clip, as a car passing. It adds to its track's pan, a small L, R or L↔R tag shows on the clip, the move stays with the sound when the clip is split or trimmed, and the menu also splits, clears level points and fades, and deletes. Agents use update_audio_clip pan and pan_points.
- Level points on audio clips: Cmd or Ctrl-click a clip on an audio track to put a point on its level line, then drag points up and down (full volume along the top, silence at the bottom) to dip music under a voice and bring it back; double-click a point to take it out. The points stay with the sound, so a clip moved, trimmed or split keeps its levels. Agents set `volume` or `volume_points` with `update_audio_clip`.
- Speed and time: Speed % on any video clip (keyframe it for a smooth ramp, or Ramp up and Ramp down from the right-click Speed menu, with 25% to 400% presets), Reverse to play it backwards, and Hold this frame to freeze the playhead's frame for two seconds and push the rest of the clip later. Sound follows the speed, higher when faster
- Scopes (Shift+S): Waveform, RGB Parade, Vectorscope (with the skin-tone line) and Histogram of the picture as it plays, to grade by: clipped whites, crushed blacks and colour casts show at a glance
- Cutting: right-click a video clip for Remove pauses, which listens to its own sound and takes out the stretches where nobody says anything, closing the gaps, and Split at scene cuts, which finds where a clip that came already edited cuts from one shot to the next and makes each shot its own layer. Shift+⌫ is a ripple delete: the layer goes and everything after it slides back to close the hole. J, K and L shuttle as in other editors: L plays (faster with each press), J the same backwards, K stops
- Fast trimming: Shift+[ takes the clip under the playhead out from its start up to the playhead, Shift+] from the playhead to its end, and everything after moves up, sound, keys and markers included. Cmd+Shift+K cuts every clip and sound under the playhead in two. Agents use `ripple_trim` and `split_all`.
- Lottie: File > Export as Lottie (the command search) writes the animation as a Lottie file, the small JSON that apps and web pages play with the standard players. Shapes stay shapes, a line drawing itself on stays a trim, groups are parents, pictures go inside the file and text goes in as a picture of itself; keys and eases carry over, and anything a formula or physics moves is written frame by frame. Played back in the standard player, test scenes match Riptide's own frames to within 1% of their pixels. Video, 3D, effects and grades are left out and named. Agents use `export_lottie`.
- Particles (Add > Particles): confetti, sparks, snow, bubbles, dust or stars from the layer's box, a burst at its start and a stream after it (Stop after ends the stream while what is out flies on), with speed, direction, spread, gravity, drag, wind, spin, size and three colours. Every frame is worked out from the time alone, so it scrubs, loops and exports exactly the same, about 2 ms a frame at 1080p for 300 bits.
- Light copies (proxies): Make light copies of the footage, in the command search, makes a small copy of heavy clips (over 1080p or 100 MB, or the ones selected) on this computer with ffmpeg: 540 lines and a keyframe every half second, so it plays and scrubs smoothly. Editing uses them; every export still reads the footage itself at full quality. Edit with light copies turns them on and off. Footage the browser can't play at all (ProRes, DNxHD, AVI and the like) gets a full-size copy it can when it comes in, H.264, or VP9 when the footage has transparency, so it is kept. Copies are kept in ~/.riptide/copies
- Multicam: select video clips of the same moment and run Sync clips by their sound, which slides each one until its claps, words and hits line up with the first, to a few milliseconds. Then Multicam: cut between cameras shows every camera with its picture in a bar; press 1 to 9 or click one, while it plays or with the playhead parked, to cut to it from there. The cut is made of real clips that carry on from each camera's own frame, so trims, roll edits and transitions work on it; the sound comes from the one camera you pick. Multicam again on any of its clips picks the cutting up where it was
- Source viewer: the small viewer button on a clip in Media (or Shift+O) opens it to play on its own. Mark in (I) and out (O) around the part you want, then Insert (,) puts it at the playhead and moves everything after it later, or Overwrite (.) lays it over what is there and nothing moves. The marks stay with the clip.
- Corner pin: turn it on in a layer's panel and drag its four corners on the canvas; the picture, footage, words or shape between them follows in true perspective, a picture laid on a phone's screen or a poster on a wall. Corners key like anything else, and Track follows four corners through the clip underneath, keyed every frame, for screen replacements.
- Transitions: Crossfade, Dip to black or white, Wipe, Slide, Push, Zoom, Blur, Glitch, Spin and Pop, on any layer's way in or out from the right-click menu, with a direction for wipes, slides and pushes. Transition to next clip overlaps a clip with the one after it and blends them. Drag the shaded end of a bar to change how long it takes, or double-click it to remove it
- Masks and green screen: cut any layer to a rectangle, an ellipse or a shape you draw point by point on the canvas, with Feather for a soft edge and Invert to keep the outside; mask position, size and feather can be keyframed. Track matte shows a layer only through the one above it (by its alpha or its brightness, or the inverse), so video can play inside text. Key out turns a green or blue screen clear on any picture or video, with Tolerance, Softness and Spill, and the key colour picked straight off the canvas
- Colour grading: Warmth and Tint, Exposure, levels (in and out black and white, Gamma), curves for RGB and each channel drawn in the panel, a Vignette, and 3D LUTs loaded from .cube files and kept in the project, with LUT mix. A layer's whole look saves as a .cube LUT too (File, or the LUT menu's Save this layer's look), for other editors and graders to match: its grade, colour wheels, curves, colour keeping and changing, tone, vibrance, colour mixer and LUT, with anything that depends on where a pixel sits (developing's light and detail, the vignette, local adjustments) named as left out; agents use export_lut. Keep one colour greys everything but one colour (Pick the colour to keep, then its hue range and soft edge; Grey the rest keys, so the colour can drain from a shot): a red tie in a grey world. An Adjustment layer grades, blurs and masks everything under it at once
- Graph editor (G, or the curve button on the timeline): the selected layer's animated numbers as curves over time. Drag a key to move it in time and value (Shift keeps to one axis), drag its handles to shape the curve into the next key as a custom bezier, and double-click a curve to add a key on it. Pick a property on the left to see its curve alone, with its range
- Import by dropping files anywhere (onto the viewer to place them), pasting with Cmd+V, or dragging an image straight from another web page
- Resizable layers panel: drag its right edge for width and the bar under the layer list for height (double-click to reset)
- Drag with the middle mouse button to drag a copy: a layer on the canvas, a layer's bar in the timeline, or a keyframe. The original stays where it was
- Select several layers: Shift- or ⌘-click on the canvas or in the Layers panel (Shift-click there selects a range), drag a box on empty canvas, or ⌘A. Move, nudge, duplicate or delete them together
- Align and centre: an Align bar in the Design panel (one layer aligns to the canvas, several to each other), Centre on canvas (⌥C), distribute three or more evenly; also in the right-click menu
- Audio tracks: import as many files as you like, each on its own track (clips on different tracks play together). Drag clips in time or onto another track, trim their edges, split at the playhead (⌘K), delete with ⌫, and drag the dots at a clip's top corners to fade it in or out (drag back, or double-click a dot, to remove the fade). Everything is mixed into MP4, WebM and MOV exports
- 3D: turn any layer into a 3D layer (Rotate X and Y, Depth) from its Design panel; add lit 3D shapes (cube, sphere, cylinder, cone, torus, 3D text) with matte, glossy or metal finishes from the cube button in the toolbar; import .glb, .gltf or .obj models by dropping them in; and add a Camera layer to orbit, tilt, dolly, zoom and roll around it all. Right-click a 3D shape or model and choose Export as 3D model to save it as a .glb file (a canvas pixel is a centimetre). Everything animates, and the 3D animation presets (Flip, Swing in, Fly in, Turntable, Orbit around, Push in…) work on any 3D layer or the camera
- 3D worlds: a whole place to film, from the World section of the cube button. A world shows only inside its own box: resize or move it like any layer. A procedural sky with a sun and drifting clouds (golden hour, clear day, dusk, haze, overcast, night or a studio), the ground (an ocean whose breaking wave curls and throws its lip as you key Curl, a wheat field swaying in the wind, desert dunes, a mountain valley with a winding road, pine forest and snowy peaks, or a studio floor), fog and dust in the light, height fog that fills a valley and thins towards the peaks, lit where it faces the sun, and props built from parts (boxes, cylinders, lattice towers and beams, glowing screens) in worn metal, leatherette, brushed aluminium, chrome, coated lens glass and more. The sun casts shadows, and the world is filmed through a lens: focal length, depth of field, bloom, contact shadows, film grain and colour fringing. 3D shapes and models above a world layer stand inside it. Start from a scene (Golden wave, Camera rig in a field, Studio, Desert at dusk, Night sea, Mountain road), each keyed with a slow camera move, or from an empty one; every setting animates
- Scene editor: Edit scene on a world layer opens a workspace with an outliner of its props, a viewport to orbit round them or look through the film camera, move/turn/scale gizmos and an inspector. Its Ghost view (V) flies you through the scene: WASD to move, Q/E down and up, move the mouse to look (the cursor is hidden and held in the middle, so you can turn all the way round; if the browser refuses, drag to look), Shift for speed, scroll to change speed, Esc to leave. Speed lock in the toolbar makes scrolling change the speed in steady, fixed steps, for trackpads and Magic Mice; it is remembered in this browser. It only moves the viewport, never the film camera or the render. Its Walk view (Shift V) walks you through it as a person would, eyes 1.7 m up: WASD to walk, Shift to run, Space to jump, move the mouse to look. You fall to the ground, step up onto anything up to knee high, are stopped by walls and props and slide along them, and fall off edges; press Play first and you walk among what moves. In Walk or Ghost, R records it: the film plays and every move of the eyes becomes a camera prop (Walk take 1, 2...) with a key every twelfth of a second, which films from where the recording started (a cut in the shot list, or the default camera when there are no cuts); R again stops it. The 3D shape and model layers above the world are listed under 3D layers in the outliner, and can be picked and moved there like props (their shape and look stay in their Design panel). With Snap on (the default), whatever you move drops onto the ground or onto the top of what it is over. A wheat field's Sway m/s sets how hard the wheat sways (as in Camera rig in a field), and Loop sway fits it to the video's length so the last frame meets the first. Import your own sky photos (.hdr) to light and back the world, materials made from a scanned surface's images (colour, normal, roughness and ambient occlusion, sorted by their file names) for any prop or the ground, and .glb, .gltf or .obj models as props at their real size, from the Import menu or by dropping them on the viewport. They are kept in the project
- Things that react in the Walk view (a prop's In Walk section): a Door swings open on its edge as you come near, away from you, and shuts after you; a Pickup is collected when you reach it, with a count in the corner; a Message shows its words while you are near; a Goal ends the run with the time and what you collected; a Jump pad throws you up. Every walk starts afresh, and the props themselves never change. Agents: MCP set_behaviour
- **Editable 3D surfaces:** Select a primitive or an editable mesh in **Edit scene** (or **Model**) and apply a Finish, then drag **Surface** controls for roughness, metallic, clear coat, transmission and emission. Each object keeps its own settings, including on imported scanned finishes with compatible UVs. In **Edit scene**, ◆ keys a slider at the scene playhead; scrub to another time and move it to add the next key. The surface changes in the shot and is stored in the .rip. This does not replace the original materials on imported 3D models.
- Path tracing: set a world's Render to Path traced and its frames follow light bounce by bounce: light from the sky and from everything lit, soft shadows, real reflections, glass that bends what is behind it, and true depth of field from the lens. Exports (and agents' frames) give each frame all its Samples before keeping it; the scene editor's Path traced view clears up while you watch. The ocean's waves, the breaking wave, wheat and dust are left out of path traced frames (still water stands in for a sea)
- Photoreal, rendered natively: set a world's Render to Photoreal and it is not drawn in the browser at all. Riptide's server path traces it with Cycles, Blender's renderer, run as a Python module (installed the first time, about 250 MB, into `~/.riptide/native-env`; it needs Python 3.13). On a Mac it renders on the Apple Silicon GPU through Metal, on a PC on its graphics card, and otherwise on the processor, and it fits in 16 GB. The editor works out each frame (camera, sun, props and 3D layers, sent as glTF) and shows the pictures that come back: a quick one while you edit, full quality for each exported frame. The mountain road is built natively at full quality: the land worn by water (gullies, ridges, scree fans) and meshed round the camera so every triangle is a few pixels on screen, granite boulders with lichen and moss, spruces made of drawn needle sprays, a meadow at real grass density, asphalt with worn paint, a physical sky with clouds, and air that thickens with distance. The Mountain road scene starts in Photoreal
- Sketch and push/pull: model the way CAD apps on a tablet do. Sketch a Rectangle, Circle or Polygon on the ground or on any face of a prop (snapped to a 5 cm grid, Alt for none, its size shown as you draw), then pull its orange arrow to extrude it into a solid. Pull a sketch into the prop it was drawn on and it cuts a hole or a pocket. Push/pull drags any face of any prop in or out, a box's or a cylinder's included. Revolve turns a sketch round its left edge into a turned part. A sketch stays editable: its width, length, radius, depth and turn are numbers in the inspector until Make editable makes it a mesh.
- Modelling: any prop can be made an editable mesh in the scene editor. Edit mesh (Tab) picks points (1) or faces (3) and moves, turns and scales them with the gizmo; Extrude (E), Inset (I), Bevel (Ctrl B), Loop cut (Ctrl R), Delete (X) and Merge (M) shape it; Subdivide rounds it off (Catmull-Clark), with Smooth shading and Apply subdivision. Join with, Cut with and Keep overlap with combine it with another prop (booleans). Sculpt shapes it with a brush: Draw, Smooth, Grab, Inflate and Flatten, Ctrl for the opposite, [ and ] to size it, Add detail for finer work. Meshes are kept in the project
- Pictures and painting on models (the scene editor's Picture and paint): any shape can wear a picture from the project or a new blank one in its own colour, and Paint on it (**P**) paints straight onto the model where the brush touches it, with colour, size, opacity and hardness; each stroke is a step of the picture's paint, so undo takes it back. Unwrap lays the mesh's faces out flat on the picture (painting does it the first time), packed side by side; it holds while points move, and a face added or taken away asks for it again. Without it, each face is seen from the side it faces, so finishes with grain (wood, concrete, brushed metal) show it on any editable mesh
- Mirror and Copies (an editable mesh's Modelling section): Mirror makes the other half across the prop's own middle on X, Y or Z, the points on the middle shared so the two halves are one surface and subdivide as one; Copies repeats the mesh, each moved on by Copy step (left at 0, by its own width). Both are worked out as it is drawn, shown while editing too, and the mesh itself stays as it is until Apply mirror and copies
- Bevel (an editable mesh's Modelling section): rounds every sharp edge, where faces meet at 30° or more, back that far into the faces either side, over Segments (1 is a flat chamfer). Where three or more such edges meet, a patch rounds the corner. Flatter edges and open edges stay as they are, so a curved surface keeps its shape and the result stays watertight. Agents: `set_mesh_modifiers` bevel, bevel_segments
- Thickness (an editable mesh's Modelling section, with Mirror and Copies): gives the surface walls that thick. A closed shape becomes hollow, as a printed shell, a sheet becomes a slab, and below 0 it grows outward. The walls stay even where faces meet at an angle, and the result is watertight. Apply bakes it in. Agents: MCP set_mesh_modifiers (mirror, copies, thickness, subdivide, smooth, apply)
- Simplify (a shape's Modelling section, Keep %): fewer triangles with the same look, for games, the web or lighter files. Points are joined where that changes the surface least, so flat sides shrink to almost nothing, curves keep their shape longest and open edges keep their line; a ball at a tenth of its triangles stays within about 1% of its radius. Agents: MCP simplify_model
- Precise parts, drop tests and 3D printing: in Model mode, Make a part, Sliding box makes a box and the lid that slides into it, both exact to the millimetre (the corners of every face are the numbers you typed, not a mesh's approximation of them). Pick either part and its sizes are on the right in mm: width, length, height, wall, floor, lid, the groove the lid runs in and the lip over it, the gap round the lid (0.3 mm by default, a usual fit for a printer's 0.4 mm nozzle), a lock (a short square step on the front wall the lid sits behind, so a knock cannot push it open: you lift the lid's front at the finger pull, by as much as Lift to open says, and slide it) and a finger pull. Sizes that cannot be printed are held to what can, and it says so. Under them the fit is worked out from the parts themselves: the gap on each side, the play, and how far the lid must be lifted to open. Drop test drops the two, put together, from the height you give (a metre by default) six ways (flat, upside down, on the open end, on its side, on the front edge and on a corner) with Riptide's rigid-body physics, the lid running in its groove with friction, held by the lock or not, and coming off the end if it gets out; it plays the hardest drop on the grid and lists, for each, whether the lid holds, slides or comes out, and whether the lips or the lock may crack in the material picked (PLA, PETG, ABS or TPU). The fall is simulated; the strength is an estimate from how fast it lands. Check it prints (in the export menu) reads what would go in the file: every edge closed, the faces pointing out, the weight, the size against a 256 mm bed and the furthest anything hangs over air. STL and 3MF (each part an object of its own, in millimetres, as slicers expect) are checked as they are saved
- Rooms: a Living room scene to start from, and the parts to build your own interiors from the scene editor's parts: a room (walls, plank floor, ceiling, skirting, a window with a sheer curtain the sun comes through, a door, patterned wallpaper), sofas with plump cushions, oak and steel tables, a TV unit and TV, an open bookcase full of books, floor and table lamps, framed prints, a rug, cushions, a plant and an open book. Indoors the sky lights only what the window lets in, and the room's own bounce does the rest
- First person: a world's Lens section has First person, which films through someone's own eyes, their arms and hands at the bottom of the picture (reaching, relaxed, spread or palms up), their sleeves and the sway of a walk. Key Eye height from the street up to 100 km and the ground becomes the Earth seen from that height: the town round the street, fields, lakes and cloud below, then the planet's curve and a black sky.
- Shots: put cameras in a 3D world (+ Add, Camera) and cut between them with Cut to it here, at any moment on the timeline, like an edit; the World inspector lists the cuts. A camera has its own lens, focus (on a prop or at a distance) and depth of field, can look at a prop, and has a Hand-held shake. Key a camera's (or any prop's) place three times or more and it flies a smooth path through the keys; Faces: the way it travels turns it along its path. World speed % slows or speeds everything in the world (key it for speed ramps), Motion blur° gives exported frames a shutter, and Letterbox frames the picture at 2.39, 2 or 1.85 to 1
- Cars: a saloon, a hatchback, an SUV and a taxi (Kind), each with clear-coated paint, deep glass, alloy wheels, head and tail lights that light up and number plates. They are built by tools/make_cars.py from numbers alone, free to use for anything.
- Flash files: Open or import a .swf (or drop one in). Riptide plays it with Ruffle, the free Flash player (fetched once, about 10 MB, the first time), and records it with its sound into a video: opened, it becomes a project the size of its stage; imported, a video layer. A one-frame file (ActionScript or a game) is recorded for 15 seconds, and Stop ends any recording early. Interactive content just plays.
- Shoot through: + Add, Shoot through puts something right in front of the lens, so close it is only colour and light (folds of fabric or plastic, leaves, or a light leak), parting round a clear spot that shows the subject, with glints of light blurred into soft discs. Put it over a photo or video; set what it is, its colours, how much it covers, where the clear spot is, how out of focus, and a slow hand-held drift.
- Reaching in 3D: in the scene editor's Pose joints, pick a hand or a foot and it moves with arrows instead of rings; its arm or leg follows, the elbow or knee bending the way it already bends and the limb keeping its length (Turn it goes back to turning the joint). Works on any rigged character: people, cartoon characters, block figures and imported rigged models.
- Block figures: + Add, Block figure: a person made of six boxes on a real skeleton, posed like any rigged model (Sit, Wave, Point and the other presets, any joint by hand, keyed from pose to pose), standing, walking or waving. It wears a skin: a 64 × 64 picture in the usual block-figure skin layout (both layers, so hats and jackets too), imported under Media and picked as its Skin; with none, it paints its own from the colours you give.
- Architecture: + Add, Coffered dome (rows of panels stepped back in rings, built on a real sphere in rough stone, with its own soft light in the shade) and Sunbeam (the sun through one opening: a hard, nearly parallel shaft that throws a crisp disc of light and sharp shadows). Oculus starts from both: looking up into a dome with a disc of sun on it.
- City streets: + Add, Street (tarmac with worn markings and drains, kerbs, pavements of real slabs with grime, gum and stains), Building (storeys of rooms lit in different ways, shopfronts throwing light onto the pavement), Hanging sign (neon tubes or a light box), Lamp post and Overhead wires. Wet ground smears reflections down the tarmac the way rain does. Neon night starts from all of them.
- Cars and people: + Add, Car, Person or Crowd in the scene editor. Key a car's place and it drives its path, wheels turning with the distance and steering into the bends, head and tail lights lit (Beams light the road at night). A person walks, runs, stands, waves, dances or sits, their steps keeping pace with how far their keys take them, with their own height, skin, top, trousers and hair. A crowd fills an area with people coming and going, as real-looking men and women, as mannequins, or as copies of an imported rigged model. Imported rigged models play their own animation clips (Clip, Speed, Start at, round and round or once)
- Cartoon characters: + Add, Character puts a stylized animated character in a 3D world: six builds (kid, toddler, grown-up, strong, round, tall and thin), big eyes that blink and glance about under lids and brows, seven hair styles, everyday clothes or a hero suit with gloves and boots, sleeves and legs to choose, and your colours. Its Acts set what it does from moment to moment (stand, walk, run, sneak, jump, wave, talk, cheer, think, shrug, point, a surprised take, dance, a proud pose, look about), each easing into the next, with anticipation before a jump, squash and stretch on take-off and landing (Squash %) and a settle after; its Mood sets its face (15 of them, from overjoyed or laughing to worried, smug or shouting) and can change over time; Says and From s make it talk, its mouth shaped from the letters; Looks at turns its head and then its eyes to another prop or the camera. Key its Position and it walks or runs there, its steps matching the ground it covers. Its joints can still be posed by hand on top of the acting. Scenery to go with it (+ Add, Scenery): a lawn that rolls into hills, round trees, bushes, a rock, a bench, a picket fence, a park lamp and flowers.
- Film looks: a world's Look (in its Lens section) draws it as an animated film is drawn. Animated feature gives soft light that never leaves the shade black, a rim of light round the characters from behind, and rich colour, warm in the light and cool in the shade (Rim light %); Cel shaded lights every surface in a few flat bands with ink lines round each shape and along its creases (Ink lines %); Painted turns it into flat brush strokes on paper with a faint line; Outlined keeps the light as it is, low-poly facets and all, with ink lines round every shape. A camera can Follow a prop (Offset, Lag) and aim at a character's face, body or feet. The Cartoon short scene is a ten second example to start from: a family in a park, six shots cut together, in the animated feature look.
- Low-poly characters and the comedy sketch: a Character's Style can be Low-poly mannequin, built of flat facets with a tall pill head, big white eyes, pupils and brows drawn on its face (they follow its gaze and blink), and no mouth unless you give it one (Mouth: Full, Drawn line or None; with none, the head nods as it talks). Its Outfit can be a suit with a white shirt and a striped tie (Shirt, Tie and Tie stripes colours) or a T-shirt and trousers. Scenery for it: a bare concrete room cast in panels, pipes along a wall, a big fan turning in the wall and a bulb on a cord. The Comedy sketch scene is an eleven second deadpan exchange to start from, made for a tall 9:16 frame: two characters in the concrete room, cut between a two shot and close-ups, Outlined, grainy and shallow, everything grey but the red tie.
- Product shots: four scenes to start from (Packshot: white studio, Luxury: dark with strips, Colour pop: drinks can, and Skincare set), each a product on a plinth in front of a seamless backdrop, lit and filmed by its own camera. The parts for your own: Studio backdrop (a cyc, the floor curving up into the wall), Soft light (rectangle, strip, octabox or round softboxes that light like the real thing and show in reflections, each aimed at a point), Plinth (disc, pillar, cube, steps, arch or a turntable that turns what stands on it) and Product (perfume, wine, dropper, cream jar, drinks can, squeeze tube, pump bottle or printed box, with your label printed on it: the first line big, the rest small; glass shows the liquid inside; or a handheld device with a mono screen, a dial, buttons and an aerial, whose screen shows what you write and whose X-ray, keyed, shows the board, chip, radio and battery inside with one part lit; or a desk robot, a screen for a face on a turret, whose head turns and tips (pan, tilt), whose eyes look about (gaze), whose mood its screen shows (calm, happy, listening, talking, thinking, asleep) and whose light pipes glow, all keyable. In Photoreal the desk robot is built again natively, part by part: two moulded shells with a seam, black glass over a 320 x 240 screen you can see the pixels of up close, a camera and sensors under the glass, vents, a port, a button, frosted light pipes, a turret and a chamfered base with screws and rubber feet). Studio lights (the world's inspector, or the palette) puts the lights for a look in one go, aimed at the product: Soft, Beauty, Strips, Overhead, Dramatic, Window or Rim (two hard strips behind it cutting its edges out of black). New finishes for products and plinths: paper, plaster, frosted glass, ceramic, soft-touch, satin, copper, rose gold, pearl, velvet, marble, carbon fibre and liquid.
- Captions: Captions from text (the palette) types what is said and pops it up from the playhead a word or a few at a time, about three words a second; Captions from what the characters say does the same for the characters in a 3D world, each word landing as their mouth says it. Three styles (Pop: a word at a time in white with a thick black outline; Punch: a few words; Clean: a short line with a soft shadow), a word in *stars* in the accent colour, and every caption its own text layer in one Captions group, to retime, reword or move.
- Subtitles: drop an .srt or .vtt file on Riptide (or Import subtitles in the palette) and each subtitle becomes a caption with its own words, lines and times, plain white low in the frame; formatting tags and position codes are left out. Export subtitles (.srt) or (.vtt) writes the captions on the timeline as they show, or, with no captions, what is said in clips with transcripts as subtitle lines of up to two rows that break at pauses and sentences. Agents use import_subtitles and export_subtitles.
- Shorts: Make a short (the palette) writes a tall 9:16 video of half a minute or so from a script of narrated beats. Each beat is a line said over the picture, what someone in the cast does while it is said (walk or run somewhere, a gesture, fall over, a car driving or braking) and how it is filmed (wide, medium, close, face, low, high, top, side, back, feet or a security camera). The rest is worked out: how long each line takes (said in a downloaded voice, or captions timed at a speaking rate), the cuts (a long line is cut in two, the second shot tighter), cameras that follow their subject and push in, slow motion where a beat asks for it, captions, big words on screen, a punch in and a flash on a hit, a sound on every cut and a music bed made to the length. Two looks: **3D explainer**, a fast narrated story in the animated feature look with a tense bed, made to loop back into its first line; and **Robot breakdown**, a robot's failure taken apart like an incident report, with a recording overlay (corner marks, a blinking dot, the camera and a timecode), the robot's logs typing in, a sensor graph that dips, a red alert, the fall in slow motion and the fix in green. Sets to put them in: a street, a living room, a park, a robot lab, a warehouse aisle and an office at night before the holidays, whose ceiling lights switch off one after another ("lights": "off" on a line) and whose screen changes as the story goes ("screen" on a line); its example is the last one out on the last night of the year. Each look has an example script to start from, and everything it makes is ordinary layers, cameras, captions and clips to change afterwards. Agents use `make_short` and `short_options`.
- Tracking and stabilizing: Track a point pins the selected layer to the spot in the video clip under it and keys it to follow that spot frame by frame from the playhead (two points also turn and scale it with the clip, as a sign on a wall a camera walks past). Stabilize clip takes the shake out of a clip: many small features are followed, the camera's move is worked out from them with any that moved on their own left out, the smooth part of the move is kept and the rest undone, and the clip is grown just enough to hide its edges; Lock it holds it still as on a tripod. Agents use `track_point` and `stabilize`.
- Fit the music to length: select a song on an audio track and Fit the music to length (the palette) makes it last as long as you say without fading out early. It finds the beats and jumps between two moments a whole stretch apart that sound alike, sample for sample, ahead to shorten or back to lengthen, keeping the intro and the song's own ending. Agents use `fit_music`.
- Smooth slow motion: a slowed clip can fill the time between its own frames. Slow motion under Clip: Repeat frames (as before), Blend frames, or Optical flow, which moves each part of the picture part of the way to where it goes, so a slowed move stays smooth and sharp. Exports and the paused preview show the made frames; the clip's frame rate is read from the footage. Agents use `set_speed` with `smooth`.
- Mask tracking: a mask (a box, an oval or a pen outline) can follow what it is drawn round in a clip, as an oval over a face to blur it. Put the mask on a clip, or on an adjustment layer with a blur over it, place it on the frame to start from, and press Track forward or Track back under Mask in the panel: its middle, and its size as the thing comes closer or goes away, is keyed every frame. Agents use `track_mask`.
- Mosaic: any layer, or an adjustment layer over others, can show as square blocks (Mosaic px under Effects), each the average of what it covers. With an oval mask and Track forward it hides a face or a number plate as it moves.
- Shape morphing: a drawn line's Path can be keyframed. Key it, move the playhead and edit the points, and the line changes smoothly into the new shape, even with a different number of points or pieces. Morph into (two lines selected) keys the first from its own shape into the second's, colours too, and hides the second. Morphs export to Lottie exactly. Agents use `morph_path`, or `set_path_points` with a time.
- Lottie in: drop a Lottie .json (or Import Lottie animation in the palette) and it comes in as Riptide's own layers: rectangles, ovals and drawn lines with their fills, strokes, gradients and trims, solids, embedded pictures and text, every move, turn, size, fade and colour keyed with the file's own eases. Parented layers follow their parents, and layers with several shapes or nested compositions get a see-through leader that their pieces follow. Into an empty project it sets the canvas and length; into a busy one it all follows one leader in the middle, sized to fit. Outlines that change shape come in as lines that morph. Masks, effects and expressions are listed as not kept. Agents use `import_lottie`.
- Tone (any picture, clip or adjustment layer): Gradient map lays the picture's light, dark to light, on two colours of your own, as far as Gradient map % says; Posterize cuts each colour to a few levels; Threshold makes it black below its level and white above. They come after the grade and any LUT, keyable, and on an adjustment layer they change everything under it. Agents set gmap, gmapLo, gmapHi, poster and thresh with update_layer
- Change one colour: turn it on in a layer's panel (or an adjustment layer's), press Pick the colour on the canvas and click it, then Shift hue°, Saturation % and Lightness change that colour alone: a red car made blue, the sky deeper, grass greener. Hue width°, Min sat % and Soft° set how much is picked, Show picked shows it in white, and Invert changes everything but that colour.
- Colour wheels and trims: Lift, Gamma, Gain and Offset wheels balance shadows, mids and highlights the way colourists do, each keyable. Alt-drag a clip to slip it (same place, other footage), or slip by a frame with ⌘⌥, and ⌘⌥. ; roll a cut a frame with ⌘⌥[ and ⌘⌥] so one clip ends and the next starts to match. Trimming a clip's start keeps its footage where it was. Agents use `slip_clip` and `roll_edit`.
- Math films and formulas: Add a formula… sets a formula written in TeX (fractions, roots, powers and indices, sums and integrals with their limits, Greek letters, relations, blackboard letters) in a serif like a printed page and adds it as a layer that writes itself on from left to right, a term at a time. Make a math film (example) builds a whole film in that look on warm paper: a question, the conjecture written out with a note by hand in the margin, a curve plotted on hairline axes, the steps of why it might be true one under another, and a last line on its own. Agents use `add_formula` and `make_math_film`.
- Launch films: Make a launch film (the palette) writes a wide 16:9 film that launches a product, the kind that opens a launch page or a crowdfunding campaign, from a script of beats: an opening with the name typed in a corner-bracket frame over a scrolling log while the product boots, hero shots with the camera moving round it, close-ups of its parts with spec callouts (the title's first word in the accent colour, rows of names and values, and a line from the callout to the part that follows it as the camera moves), an x-ray of its insides with one part lit, its screen up close, someone using it in a room, a park, a street, a lab or a warehouse, a floating panel of typed lines, a big number counting up, credits typed like a script and an end card with a call to act. The cuts, captions, key clicks, blips, booms and a music bed made to the length come with it. Three looks: **Terminal**, black with one bright colour, monospace type and cuts through static; **Clean**, a bright white studio with soft cuts; and **Reveal**, a premium reveal on black: lines of light sliding over metal and glass, macro shots along the edges with the background out of focus, big soft titles drifting into place, dips to black and a slow swelling score with a low hit. Four more beats go with it: fold (a folding phone opening on its hinge as its screen comes on), detail (a macro glide along one part), sweep (a line of light across the product in near darkness) and title (words alone, a small line over a big one). New products to film: a folding phone (a polished frame, frosted glass back, a block of cameras, one screen across both halves and one outside; key its Shut and Screen on), a phone in one piece and a handheld games console. Each look has an example script, and the palette has reveals of a phone, a games console and a desk robot, and everything it makes is ordinary layers, 3D worlds, cameras, captions and clips to change afterwards. Agents use `make_launch` and `launch_options`.
- Showcase reels: Make a showcase reel (the palette) cuts a reel of your work to the beat of music played on real instruments: short shots of 3D scenes (a camera move of their own, or a slow push, pull or drift), your clips and your pictures, each with its name low on the left in bold white over a grey line, then an end of four shots still moving in a grid, each with its own caption, and a title over it if you like. Two looks: **Reel**, full frame with hard cuts every four beats, a light grade and an epic bed; and **Cinema**, black bars to 2.39:1, longer shots that dissolve, a deeper grade and a calm bed. Each has an example script, and everything it makes is ordinary layers, 3D worlds, captions and a music track to change afterwards. Agents use `make_showcase` and `showcase_options`.
- Night, weather and effects: Rain falls round the camera, Wet ground mirrors every light in its puddles and sheen, Light shafts stream from the sun past what stands in front of it, Lens flare and Light streaks (anamorphic) catch bright lights, and a spot light's Beam shows its light in the air. + Add, Effect places smoke, fire, steam, sparks, dust thrown up from the ground, or an explosion that goes off at a moment you choose (with its flash); + Add, Neon sign glows with your words, steady or flickering, lighting what is near it; + Add, Building stands with storeys of windows, some lit. Start from Neon night: a wet city street in the rain, with traffic, people, neon and street lights, letterboxed and filmed low
- Beats: Find the beats (the bars button in the timeline) listens to the music for its kicks and puts a beat marker on each, with the tempo; then put a hit on every beat at once: Zoom punch, Shake, Glitch, Blur hit, Strobe, Slam, Spin hit, or a white Flash over the whole frame. RGB split is an effect of its own under Effects, and Hard B&W and Night drive are looks under Adjust
- Physics: set any flat layer to Falls and it drops, bounces, tumbles and slides off everything Fixed (a floor, a ramp, a platform you keyframe to push things), with bounce, friction, weight, a push and spin, and the scene's gravity, walls and air drag. Animate a layer, then let it fall at a moment of your choosing and it carries on at the speed it had: throw it. The scene is simulated the same way every time, so scrubbing and exports are exact. Presets: Let it fall, Throw it, Bouncy ball and Heavy and dead run the physics once and write the fall as keyframes, until the layer comes to rest, so it shows on the timeline like any animation; Make it solid sets a layer Fixed. Right-click a falling layer to bake its physics to keyframes too
- 3D physics: in a 3D world, a prop's Physics (in the scene editor) makes it fall, tumble, stack and slide, stay put for others to land on, or move as keyed and push what it meets, with mass, bounce, friction, a starting push and spin, and a time to let go. Props placed overlapping ease apart instead of flying apart, and things float on the ocean by their weight. **+ Add, Cloth** hangs a curtain or a flag (or drops a sheet to drape) that the wind blows; **+ Add, Joint** joins props with a hinge, ball, slider, spring, rope or weld, with limits and motors that hold an angle or turn at a speed; **+ Add, Robot arm** is a six-jointed arm with a gripper: key where it reaches and its grip and it picks things up and puts them down. The world's Gravity sets the pull. Exports run the whole simulation, so every frame matches; the preview catches up as it goes. Agents set the same with `add_world` (phys, cloth, joint, robot, gravity).
- Music: make any number follow the song (from a layer's Design panel, or the Music presets): scale punching on the kick, a shake on the snare, brightness on the hats, a glow with the vocals, a bounce with the bass, or just how loud it is, by any amount and eased back over a time you choose. Each link listens to the whole mix, or to one audio track: import stems (drums, bass, vocals) as tracks of their own and each layer follows its own. Without stems, the kick, snare, hats and vocals are picked out of the mix. Exports wait for the music to be heard, so every frame is right
- Figures: a person to pose and animate (the person button in the toolbar). Drag its hands, feet, elbows, knees, head and chest on the canvas and the limbs follow; every joint keyframes, Side view turns it from facing you to side on, and Joint caps fades the lighter caps on its elbows, knees, shoulders and hips, down to none. Presets: Walk, Walk across, Run, Jump, Wave hello, Dance, Sit down, Cheer, T-pose. Set it to Falls and it is a ragdoll, every limb jointed
- Draw: the ink pad. The pen in the toolbar (or D) turns the canvas into paper; a rail of tools sits to its left and the pen's settings under it, and the canvas steps aside so neither covers it. **Pen** draws a line, smoothed the way a steady hand would have drawn it; **Shape** a closed, filled shape; **Blob** a soft clay blob that breathes; **Mark** a loose pen loop round something (drag round it, or click it), an underline, an arrow, a tick or a cross; **Network** places nodes with clicks, each joined to the last (click a node to branch from it, Shift joins the nearest, Enter finishes), and the lines draw on before the nodes pop in 60 ms apart; **Write** writes what you type by hand, letter by letter; **Doodle** drops one of 25 ready one-line drawings (a lightbulb, a face, a heart, a cloud, a house, an envelope, a clock and more) into the box you drag; **Eraser** takes a stroke out of its drawing. Keys 1 to 8 pick the tools. Two styles: **Inkline**, the hand-drawn look (Ink on paper, its named palette, widths given at 1080 and scaled to the canvas, each drawing drawn on calmly over 1.4 s, lines that stay still, blobs that breathe), and **Free** (any colour, the pen's own pace and Boil). **Setting...** puts the scene on a hand-drawn setting (a Clay blob on Oat or Paper, a Chalk blob on Tide or Lilac, or the lens irising open on Night), **Grow to fill** turns the selected blob into a transition, and **Erase out** erases the selected line along its own path. Join adds each stroke to the last drawing so a doodle of several strokes is one layer that draws on stroke by stroke; Ink makes each line a brush pen's. Anything that has not begun drawing on at the playhead shows faintly while the pad is open, so nothing you draw seems to vanish. Esc, D or Done puts the pen down
- Hand-drawn: + Add, Hand-drawn line draws any SVG path (paste one into Path) with round ends, and Reveal draws it on like a pen; SVGs sent in keep their paths as these lines. + Add, Blob is an organic shape whose outline breathes as Morph moves (Wobble and Seed shape it). Boil, under Effects, makes any layer's edges tremble ten times a second like a frame redrawn by hand
- Vaporize: an Exit preset, and the Vaporize % effect, that turns any layer to dust blowing up and away, left side first
- Gradients: linear or radial, through up to five colours (Fill, up to three Via stops, Fill 2), and morphing from one kind to the other with To radial %; colours can be linked to the project's colour constants (Composition, Colours), like CSS's --accent
- Export: MP4 (H.264/AAC), WebM (VP9/Opus), MOV (ProRes 422 HQ), GIF, PNG sequence (zip), or a still frame; 24/25/30/60 fps; sizes up to 8K; whole timeline or between markers. Presets set it all in one pick: YouTube 1080p and 4K, Shorts, Reels and TikTok (9:16), Instagram square and portrait, transparent ProRes 4444 and WebM, a small web version and GIF, plus your own saved settings. The export queue renders several versions in one go: set one up, Add to queue, set up the next, then Export all, and each goes to its own file named for its preset or size (File > Export the queue runs it too; one that fails stays queued and is named). Agents pass render_video a preset by its name. Frame exports to 16:9, 9:16, 1:1 or 4:5 whatever the canvas, filled (cropped to the middle) or fitted with bars; Transparent leaves out the background for WebM, MOV, PNG and still PNG or WebP, to lay over other footage

### Sound clean-up
Click an audio clip, or a video clip with its own sound, and its inspector cleans up the sound the way an audio editor does. It plays live and goes into every export.
- **Clean up voice:** one click listens to the recording, then sets noise reduction from how noisy it is, takes out mains hum if it finds any, adds a voice EQ, evens out the level, softens harsh s sounds and brings it to −18 LUFS. **Music under a voice** scoops the middle out of a music track and sets it at −28 LUFS so a voice sits on top.
- **Noise, Hum and Low cut:** noise reduction learns the steady background (hiss, fans, room tone) from the quietest moments; Hum takes out 50 or 60 Hz mains hum and its harmonics; Low cut removes rumble.
- **EQ:** Low, Mid (at any frequency), Presence and High, with presets (clear and close, warm, a voice in a small room, bright, music under a voice, on the phone, old radio) and the curve drawn as you change it.
- **Level and loudness:** Level is a compressor (loud words down, quiet ones up), De-ess tames harsh s and sh sounds, Gain adds or takes away. **Measure** reads how loud it is in LUFS, the way broadcasters do, and **Make it as loud as…** matches a voice, music on its own, music under a voice or sound effects.
- **The whole mix:** pick the export's loudness (online video −14, podcast −16, broadcast −23 LUFS) here or in the Export window. Every export goes through a limiter, so it never clips.
- **The mix meter:** two bars in the bottom bar show how loud the mix is at the playhead, left and right, as it plays and as you scrub: green, amber above −12 dB, red above −3 dB, with a mark that holds the loudest moment of the last second and a half, and the loudness of the last three seconds in LUFS beside them. It meters the mix as the export will write it, and is measured again a moment after anything changes the sound (past three minutes, on a click). Click it for the whole mix's loudness and peak, the export's loudness, and where the limiter has to hold peaks down, with a button to go there. Agents use `audio_levels`.

### Directing people
Walking and running people take no keyframes. Select a person, character or block figure in a world's scene editor and its **Directions** say what it does, beat by beat, the way a director blocks a scene.
- **Walk to, Run to:** press one and click the ground; each click adds a stop, and a dot drags to move it. The route rounds its corners, the person speeds up from a standstill, slows before a stop or a sharp bend, turns on the spot before setting off the other way, and leans into the speed.
- **Speed:** sneak (0.7 m/s), stroll, walk (1.35), brisk, jog, run (3.8) or sprint (6.5). Stride, cadence, arm swing, bounce and lean all change with it, the feet stay planted on the ground while they carry weight, and the trailing foot rolls onto its toes as a real one does.
- **Stand:** a pause with something to do (wave, point, clap, talk with the hands, shrug, nod, look at a phone, take a call, cheer, bow and more), which way to face (degrees, a point, or the camera) and for how long. **While** gives a walk a gesture of its own, like reading a phone on the way.
- **Timing works itself out:** the card says how long the whole thing takes; move a stop or change a speed and everything after it moves with it. Move the person with the gizmo and the whole route comes too.
- **Speaking out loud:** **Speaks in** (under Speaking, for a person or character) picks a voice, grouped into women's, men's and other voices with a few words on how each sounds, and their lines are said out loud on an audio track of their own, one clip a line, starting as the line does. Type a line and it is said a moment after you stop typing. A note under it says while it is being said, once it is ready, or why it has no sound yet (no voice picked, or the voices not downloaded), with a button to fix it. A line can have its own voice, or stay silent. Change a line, its time or its voice and it is said again, and Play, in the timeline or the 3D view, plays it. The voices are Phonon voices made on your own computer: Sound, Voices in the palette (or Get voices under Speaks in) downloads them once, about 80 MB, with the runtime they need, into `~/.riptide/voices`, and from then on they work offline. The window plays each voice to hear it first. **More voices** gets the other English voices of Phonon's voice catalog, one at a time or all at once. **Give everyone a different voice** gives each person and character in the scene a voice of their own, a woman's or a man's voice to match them where it can. Remove takes them all off again. Agents use `list_voices` and `speak_lines`.
- **Lip sync:** the mouth follows the voice itself, word by word. Each line is lined up with the sound it was said in, its pauses matched to the gaps between words, and the lips take the shape of each sound: open for ah, wide for ee, round for oo and w, closed for m, b and p, the lower lip tucked under for f and v. They ease from one shape to the next a touch ahead of the sound, as real lips do, and open wider on louder words. A line with no voice is timed from its words.
- **Faces and eyes:** the real-looking people wear an **Expression** (smile, big smile, laughing, confident, interested, thinking, unsure, surprised, worried, scared, sad, tired, angry, disgusted, smirk, yawning), and each beat of their Directions can change it, eased in as the beat starts. Their eyes are never still: small quick jumps, the lids following the eyes up and down. **Looks at** gives eye contact with the camera (the head turns part of the way, the eyes the rest) or with another person in the scene. As they talk their brows lift on a new phrase, on long words and at the end of a question, and their hands move with the words unless **Talking hands** keeps them still. A gesture brings its own face: a cheer grins, a yawn yawns.
- **Gestures:** over 40, done standing or on the way: wave, point, clap, thumbs up, peace sign, OK sign, stop, fist pump, count on the fingers, present, arms open, scratch the head, wipe the brow, cover the mouth, laugh, yawn, stretch, rub the hands, hug yourself in the cold, check the watch, tilt the head, sigh, drink a coffee and more. **Gesture** on a person does one standing, at a time you pick, again every few seconds if you like.
- **Agents:** the `direct_person` tool gives a plan in one call: `{do: "walk", to: [x, z]}`, `{do: "wave", face: "camera", mood: "grin"}`, `{do: "run", to: [x, z]}`, with `mood`, `moods`, `eyes` and `hands` for the face.
- **Presenter:** a world to start from (cube button, World) for talking-head videos: a woman telling a story to a hand-held camera in a living room, head and chest, the room soft behind her, a soft key and a rim light, her hands moving on her Directions and her mouth on her words.
- **2D figures:** Walk across, Stroll across, Brisk walk across, Jog across, Run across and Sprint across step at the same paces, feet planted, from where the figure stands across the canvas for the length of the film; Walk and Run do it on the spot.

## Real footage

Riptide finds real video clips that are free to use in any film, ads included, on Wikimedia Commons and from NASA:
only public domain, CC0 and CC BY clips, never share-alike, non-commercial or no-derivatives ones. Each comes with
its licence and the credit to show. Agents use `find_footage` and `add_footage`; a clip is downloaded once into
`~/.riptide/footage` and added as a video layer filling the frame, its credit kept with it.

## Working with other programs

Work goes back and forth between Riptide and the other programs a team uses, in open files they all read. Drop the
file on Riptide (or Import media), and bring its media in with it; the palette has the exports.

- **A cut to and from another editor:** Export the timeline for other editors (OTIO) writes an OpenTimelineIO file
  with every picture and sound track: clips with their files, trims, speed and markers. Riptide's own layers (text,
  shapes, 3D worlds) go in as named stand-ins with no file, so their place is kept. Export the cut as an edit list
  (EDL) writes a CMX 3600 list, which every editor reads: one picture track, the clip on top at each moment, with
  speed changes and dissolves. Both name media by file name, so keep the files beside them.
- **A cut from another editor:** an `.otio` or `.edl` dropped with its media becomes layers at their times, trimmed as
  they were, with speed, dissolves, sound tracks and markers. A clip whose file did not come along gets a grey
  stand-in named "Missing: <file>" in its place. An edit list does not say its frame rate; Riptide writes it in a note
  under the first edit and reads it back, and otherwise guesses 24, 25 or 30 from the timecodes.
- **Layered pictures:** Export this frame as a layered PSD writes every layer as a layer of its own, with its name,
  place, opacity and blend mode, groups as folders, and the whole frame as the file's merged picture. A layered PSD
  (RGB, greyscale or indexed colour, 8 or 16 bits) comes in as image layers the same way, folders as groups; a
  project with no layers takes its size. Text and layer effects come in as the pictures they make.
- **3D:** scenes and models go out as `.glb`, `.obj`, `.stl` and `.3mf` and come in as `.glb`, `.gltf`, `.obj` and `.fbx`
  (Model mode and the 3D world tools). Drawings go out as SVG.
- **Pictures:** Export frames or picked layers as pictures (the palette, at 1×, 2× or 3×) saves every frame as a PNG
- **PDF:** Export frames as PDF (the palette, at 1×, 2× or 3×) puts every frame, or the frames picked, in one PDF, a page each in reading order (left to right, then top to bottom), each page the frame's size with a lossless picture of it inside and a bookmark named after it, so a deck of screens or slides opens with its pages listed. With no frames it is one page of the composition at the playhead. The pages are pictures, so their text cannot be searched. Agents use `export_pdf`.
  cut to its own box with only what is in it, or the picked frames; with no frames, each picked layer cut to what it
  draws, its shadow and glow included. Several come in one .zip, named after each frame or layer.

Agents use `export_timeline`, `import_timeline` (it finds the files the timeline names, beside it or in a folder you
give), `export_psd` and `import_psd`, `export_pictures` (frames or layers as PNGs into a folder), and `export_lottie` (the animation as a Lottie file).

## Music on real instruments

Riptide plays music from a score written as notes on recordings of real instruments, taken note by note: an upright
piano, organ, string sections (violins, violas, cellos, basses), solo violin, pizzicato, tremolo and short spiccato
strokes, horn, trumpet, trombone, tuba, flute, clarinet, oboe, bassoon, harp, glockenspiel and timpani (rolls and
hits), from the public domain [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE). Each player is
placed where it sits on a stage and played in a hall. Only the instruments a score uses are downloaded, once, into `~/.riptide/samples` (needs git).

- **In the app:** Add music played on real instruments (the palette) puts a bed fitted to the project on a new track:
  **Epic** (strings, brass and timpani building to a hit), **Wonder** (piano, harp and glockenspiel over strings) or
  **Calm** (piano and strings), its notes landing a touch off the grid and a touch uneven, the way people play.
  Showcase reels and agents use the same beds, or a score of their own. Agents use
  `play_music` and `music_options`.
- **On its own:**

```
python tools/sampler.py score.json score.wav
```

A score is a list of notes (`{"i": "strings", "t": 0, "n": ["D2", "A2", "F3"], "d": 8, "v": 0.4}`), timed in
beats with `bpm`, with `room` for how much hall and `squeeze` to bring quiet and loud passages closer under a film;
see the top of the file. Most of the library names its notes an octave below how they sound; Riptide measured each
instrument's pitch against its names and plays every one at the pitch written.

## Image mode
Switch with Video / Image in the header. The timeline is hidden; importing an image into an empty canvas opens it at full resolution.
Adjust colour, apply looks (Vivid, Warm, Cool, Faded, Vintage, Noir, Mono, Punch, Negative), flip, blend layers, add shapes and text, then export PNG, JPEG or WebP.

### Photo editing
The **Photo** section of a picture's inspector develops it the way a photo editor does, without touching the original.
- **Crop and straighten** (**Shift+C**): drag the box or its corners, pick an aspect (free, original, 1:1, 4:5, 16:9, 9:16 and more), drag outside the box to straighten, or turn a quarter. Reset shows the whole picture again.
- **Light and colour:** Auto reads the picture's own histogram; then exposure, contrast, highlights, shadows, whites, blacks, clarity, texture, dehaze, vibrance and denoise, every one keyframeable. The **colour mixer** moves the hue, saturation and brightness of eight colour ranges on their own.
- **Heal spots** (**Shift+J**): click a spot and Riptide picks a nearby patch that matches what is round it; drag the source to choose another. Clone copies the source exactly.
- **Local adjustments:** **+ Brush** (**Shift+B**) paints an adjustment on (Alt erases), **+ Radial** lights or darkens an oval (invert it for a vignette) and **+ Linear** fades one across, such as a darker sky. Each has its own exposure, contrast, highlights, shadows, temperature, tint, saturation and clarity, and **O** shows its mask.
- **Paint and select** (**Shift+I**, or the button under Heal spots): a brush, an eraser and a paint bucket on the picture's own pixels, and selections that keep paint inside them: a rectangle or an ellipse (**M**), a lasso (**L**) and a magic wand (**W**) that takes colours like the one clicked, within a tolerance. **Shift** adds to a selection and **Alt** takes away; **Alt**-click with the brush picks a colour. A selection can be filled, deleted (**⌫**), turned inside out (**⇧⌘I**) or copied to a layer of its own (**⌘J**). Every stroke is a step of undo, the file itself is never changed, and crops, healing and development stay on top. **Turn into a picture** (the palette) makes any layer, such as text or a shape, a picture of what it shows, to paint on.
- **Gradient** (**G** again after the bucket, in painting): drag across a picture to lay a colour fading to clear, or into a second colour, straight or round, inside the selection when there is one. On a painted mask it fades the layer out from where the drag starts, the usual way to blend a sky or one picture into another.
- **Pen pressure and Smoothing** (in painting): with a pen or a stylus, pressing harder paints a wider line with the brush and the eraser (Pen pressure, on by default; a mouse paints at the brush's size). Smoothing steadies the line: it follows the pointer on a string, so a shaky hand draws a straight stroke, and catches up where you let go. Agents give a point's pressure as [x, y, pressure] in `paint_pixels`
- **Liquify** (**Q** in Paint and select): a brush that moves the picture's pixels as on wet paint. Push drags them along the stroke, Pucker pulls them in and Bloat pushes them out while the brush is held still, and Twirl turns them round. Size and Strength set how much it moves, and each stroke is one step of undo
- **Retouching brushes** (in Paint and select): **Clone** (**S**) copies from a spot you **Alt**-click onto where you paint, keeping the same distance for later strokes; **Heal** (**J**) copies the same way and then takes on the light and colour round the stroke, so a spot, a crease or a mark goes and what is round it stays; **Light and dark** (**O**) lightens or darkens, most in the mid tones; **Soften and sharpen** (**R**) blurs or crisps what is under the brush. Each stroke is one step of undo; agents use paint_pixels with clone, heal, tone and focus steps
- **Fill from around** (in Paint and select, with something selected, or **Shift+⌫**): takes out what is selected, a person, a sign, a wire, and rebuilds what was behind it from the rest of the picture, square by square, settling large shapes on a small copy first and fine texture last. It works on a box round the hole, so a small hole in a big picture takes a second or so. The filled pixels are kept in the step itself, so undo takes them back and a project opened again shows them at once
- **Painted masks** (Paint a mask, in any layer's Mask section, or the command palette): the same brush, bucket and selections paint the layer's mask instead of its pixels. Black hides the layer, white shows it, **X** swaps them, and red shows what is hidden while you paint. It works on pictures, footage, text, shapes and 3D, moves and stretches with the layer, and never changes the layer itself

## Design
Frames, auto layout, components, a pen and SVG export make Riptide a place to lay out cards, screens and icons as well as animate them.
- **Frames:** select layers and press **Cmd+Alt+G** (or right-click, Frame selection). A frame is a box with its own fill, border and corners that clips what is inside it, and can hug its contents.
- **Auto layout:** **Shift+A** lines a frame's layers up in a row or a column (press again to swap), with gap, padding and alignment in the inspector. Rows can wrap. Keyframe the gap or padding to animate the layout.
- **Constraints:** a layer in a frame with no layout can be pinned to the frame's edges (Constraints in its panel). Across: Left, Right, Left and right (it stretches), Centre or Scale; Down: Top, Bottom, Top and bottom, Centre or Scale. Resizing the frame by hand, by number, by an agent or with keys carries each layer along; moving a layer by hand keeps where you put it.
- **Pen:** **Shift+P**. Click for corners, drag for curves, Shift for 45°, click the first point to close the shape, Enter to finish.
- **SVG in:** drop an .svg file on Riptide, paste SVG copied from another design tool, or use Import an SVG as shapes (the palette), and a logo, icon or illustration comes in as shapes you can change and animate: every path, rectangle, circle, ellipse, line, polyline and polygon becomes a line layer with its own fill and outline (from the file's attributes, its style sheet and its inline styles), with every transform worked into its points, even-odd holes kept, gradients as two-colour gradients, text as text and <use> copies as their shapes, all in one group named after the file. A file that leans on clip paths, masks, filters, patterns or embedded pictures comes in as a picture instead, and says why. Agents use `import_svg`.
- **Edit points:** double-click a pen shape or a drawn line (or press Enter on it). Drag points and handles, Alt-click to switch a point between corner and curve, click a segment to add a point, Delete to remove one.
- **Components:** select a group or frame and press **Cmd+Alt+K**. **Cmd+Alt+I** makes an instance that follows every change to the component, while anything you change on an instance (its text, a colour) stays its own. The inspector says what an instance changed and has Reset changes and Detach (**Cmd+Alt+B**).
- **Variants:** a component can have versions of itself, such as State: Default, Hover and Pressed, or Size: Small and Large. Select a component and press Add a variant in its panel (or right-click it); type each variant's values and the property names right there. An instance picks its variant from a menu in its panel and keeps what it changed for itself, like its label's text; layers are matched by name, so a layer only one variant has comes and goes with the switch. Agents use add_variant, set_variant_values and switch_variant.
- **SVG export:** **Cmd+Alt+E** saves the frame at the playhead as SVG, with shapes, lines, text and gradients as real vectors (anything that cannot be a vector goes in as a picture). Right-click to export or copy just the selection; **Cmd+Shift+C** copies it as SVG.
- **Screens:** the command search has a screen for each size (phone, large phone, tablet, laptop, desktop, watch), and **Shift+N** adds another the size of the last one. Screens line up in a row with a gap, and the canvas grows to fit. Right-click the canvas for Add screen at that spot. Drag a layer onto a screen to put it in and off to take it out; a layer you add while a screen is selected goes into it.
- **A screen's look:** select a screen. Screen in the inspector sets the font and the text alignment of all the text on it, and new text put on it takes them. Under Frame, Centre (across, up and down, or both) keeps what is on it in its middle as one block, or along its auto layout, and Fill % lets its background show through. Present shows a see-through screen over a checkerboard, and Save as PNG (Screen in the inspector, or right-click) saves it on its own at 2x with the background still see-through. Agents use `style_screen` and `save_screen_png`.
- **Collage art:** Make collage art (the command search) starts a poster in a marker collage style: a white sheet with a faint street map printed over it, one huge letter, a word in heavy wide capitals that turns white where it crosses the letter, a second line cut by the bottom edge, felt marker strokes (dashes, a thick bar, a closed shape with round dots at its corners like a path being edited, an arrow that curves round), a fine black line and stacked panes of frosted glass. Make collage art… asks for the letter and the words. The strokes draw on and the glass slides in, and every part is a layer: lines get **Marker %** under Drawing (a ragged felt-pen edge; set the blend to Multiply for a highlighter), and rectangles, ellipses and blobs get **Frosted glass** (Frost blur, Tint % and Edge light %), which blurs whatever is under them. Agents use `make_collage`.
- **Prototype:** select a layer and use Prototype in the inspector (or right-click, Prototype). An interaction runs on a tap, while hovering, or after a wait, and goes to a screen, goes back, or opens a link, with an instant, dissolve, slide in, push or slide out animation, a direction and a time. Blue arrows on the canvas show where each one goes. The first screen is where the prototype starts; any screen can be made the start.
- **Smart animate:** pick Smart animate as a link's transition and layers with the same name on both screens move, grow, turn, fade and change colour from how they are on one screen to how they are on the next, measured from each screen's top left; layers only on the screen being left fade out and ones only on the new screen fade in. Back plays it the other way.
- **Present:** **Shift+Enter** plays the prototype in a view of its own. Click what is linked; a click anywhere else flashes what can be clicked. Back (or the Left arrow), Restart (**R**), Hotspots (**H**), and **Esc** to close.
- **Copy as CSS:** **Cmd+Alt+C** copies the selection's size, fill, gradient, corners, border, shadow, blur, type and layout as CSS. A screen copies with everything in it, placed where it sits.
- **Shape a blob by hand:** double-click a blob (or press Enter on it, or Edit shape in the inspector) and drag its outline: the part round where you hold it follows, softly, like clay. Shift pulls a wider part, Alt a tighter one, Esc when done. Key its Shape at one time, move the playhead and drag again, and the blob morphs from one shape to the next, eased like any keyframe. Reset makes it round again.

## Install

Linux and macOS:

    curl -fsSL https://raw.githubusercontent.com/Natuworkguy/Riptide/main/install.sh | bash

Windows (PowerShell):

    irm https://raw.githubusercontent.com/Natuworkguy/Riptide/main/install.ps1 | iex

The installer puts Riptide in its own Python environment, adds a `riptide` command, an applications menu (or Start
menu) entry with Riptide's icon (and a Riptide app in Applications on a Mac), and registers `riptide://open` links.

On a Mac, Riptide is a real app: the installer builds it (macos/Riptide.swift) with Xcode's command line tools
(`xcode-select --install` if you do not have them) into `~/Applications/Riptide.app`, a native window with Apple's own
WebKit, menus, full screen and Cmd+Q, no browser involved. It starts Riptide's server when it opens and stops it when it
quits; exports land in Downloads; windows Flash or an agent opens for a project open in the app too. The editor's row
of menus is in the Mac's menu bar there, not in the window: New, Open, Save, Save As, Import and Export under File (same
shortcuts), the guide library, tutorial, shortcuts and command search under Help, and Check for Updates in the Riptide menu.

Elsewhere Riptide is a desktop app too: each of these opens it in a window of its own, with no address bar or tabs, and
starts its server if it is not running. Nothing to set up: the window is Chrome, Edge, Brave or Chromium in app mode with a profile
of its own, so it sits in the dock or taskbar as Riptide and remembers its size; on a computer with none of those it is
a native window when pywebview is installed, else a browser tab. `riptide --tab` (or `RIPTIDE_OPEN=tab`) opens a tab
instead, and from a tab, the browser's Install app button makes it an app too. `riptide --stop` stops the server. To update, see [Updates](#updates) below. To take
Riptide back out, run `riptide --uninstall` (or the installer with `--uninstall`, `-Uninstall` on Windows): it stops the
server and removes the app, the command, the shortcut, the riptide:// links and its settings. Your .rip projects stay
where you saved them. ffmpeg is still yours to install, for video export.

### The dev version

The dev branch is where changes land first, before a release. To install it (or switch an install over to it):

Linux and macOS:

    curl -fsSL https://raw.githubusercontent.com/Natuworkguy/Riptide/dev/install.sh | bash -s -- --dev

Windows (PowerShell):

    & ([scriptblock]::Create((irm https://raw.githubusercontent.com/Natuworkguy/Riptide/dev/install.ps1))) -Dev

The updater below follows the dev branch for an install made this way. Running the same command again updates it too.
To go back to releases, untick Dev builds in the Updates window, or run the normal install command above.

### Updates

Help, **Check for updates** (in the Mac app, the Riptide menu's **Check for Updates…**) opens the Updates window: the version you have, and what an update brings (the new
version number, or the list of new changes on dev). **Update now** gets it and starts Riptide again, and the editor
reloads (it asks you to save first). **Dev builds** follows the dev branch, where every change lands before a
release; it starts ticked for an install made from dev, and unticking it switches back to the releases. Riptide also
looks once a day when it opens and puts a dot on Help when an update is ready (in the Mac app, the menu item reads
**Update Ready…**; untick it there to stop).

From a terminal, the same:

    riptide --check-updates          # is there a newer one (add --dev or --releases to ask about that one)
    riptide --update                 # get it and start Riptide again (--dev or --releases to choose)

An update runs the installer that came with Riptide, for the branch chosen, as running it again by hand would. Its
log is update.log, beside Riptide's server log.

### Motion

Menus drop open and fade away, windows rise into place, a section eases open, a new layer slides into the list, the
inspector's rows settle when you pick another layer or tab, the canvas eases across when the mode changes, and buttons
give a little when pressed. Settings, General, **Motion** chooses: **Like this computer** (the default) keeps all of it
still when the computer asks for less motion (macOS: Accessibility, Display, Reduce motion), **Smooth** keeps it on,
and **Calm** turns it off.

## Run

    brew install ffmpeg          # only needed for MP4/WebM/GIF export
    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
    .venv/bin/python server.py   # http://127.0.0.1:5173

Projects save as `.rip` files (images and audio embedded; older `.wob` files still open) with the browser's own Save/Open dialogs.

Reload a window and it comes back as it was, unsaved changes included: each window keeps its work in the browser,
under the window's own id, for two weeks. A new window starts fresh. New projects start at 1080×1080 unless you pick a
size and choose **Use this size for new projects** from the canvas size menu.

3D worlds are drawn on your computer's graphics (WebGL) when the browser has it, and by the server when it has not:
`server.py` keeps a windowless browser of its own (Chrome or Edge when you have one, else Playwright's Chromium, which
the installer fetches) and the editor shows the pictures it sends. If that browser falls over the server starts
another. Right-click the canvas, **Draw 3D**, to choose: **Automatic**, **This computer** or **Riptide's server** (a
heavy scene on the server can never take the editor down). Set `RIPTIDE_BROWSER` to use a particular
Chrome or Chromium. An install from before this sets itself up the first time the editor asks: the server installs
Playwright into its own environment and drives Chrome, Edge, Brave or Chromium if one is installed, or downloads
Chromium if none is. So a browser that has WebGL switched off (Brave can, for privacy) still gets 3D.

### Settings, and a Riptide server elsewhere

Settings are kept in the browser: each browser, and each computer, has its own (new project size, motion, where 3D is
drawn, the server it works with and the rest). Updates are the exception, as they belong to the Riptide the window
came from.

Settings, **Server** lets a window work with another Riptide server, such as one you run in the cloud: pick
**Another Riptide server**, type its address and, when it asks for one, its password or token (and a user name only if
the server has one), then **Connect**. Riptide checks that a Riptide answers there and lets the window in, then the
window reloads (keeping its work) and works with it: exports, voices, 3D drawn on the server, cut outs and footage run
there. Projects, settings, the address and the password stay in this browser. The link agents use to drive the window,
and updates, stay with the Riptide on this computer. **This computer** goes back.

To run a server for other computers, install Riptide there as above, then:

    RIPTIDE_TOKEN=random riptide server

It listens on every network, on port 8080 (`--port` and `--host` change that), until stopped with Ctrl+C.
`RIPTIDE_TOKEN=random` locks it with a new URL safe token each time it starts, and prints it; set `RIPTIDE_TOKEN` to
that token (or any long secret) to keep the same one. `riptide server --help` lists the rest.

A token needs no user name, and neither does a password (`RIPTIDE_PASSWORD`) unless you set one with `RIPTIDE_USER`;
a server can have both a token and a password. Every request then needs one: in the editor, type it under
**Password or token** and leave **User name** empty; opening the server's own page in a browser asks for it (leave the
user name empty there too); MCP clients send it, as `RIPTIDE_TOKEN` (or `RIPTIDE_PASSWORD` and `RIPTIDE_USER`) for
`mcp_server.py`, or as `Authorization: Bearer <token>`. A server listening beyond this computer with neither says so
when it starts, since anyone who can reach it could use it. Put it behind https (a reverse proxy in front of it does
that), so the token is not sent in the clear; in the Mac app, use an https address, as plain http only reaches servers
on your own network. Riptide's own editor (http://127.0.0.1:5173) on any computer may use it from the browser;
`--allow-origin https://...` adds another address the editor is served from.

## Flash extension

This repository is also a Flash extension: it lets Flash send the pictures and 3D models it makes to Riptide, as
layers in the project open there, to animate or put in a video.

    flash install github@Natuworkguy/Riptide

It adds a `send_to_riptide` tool (just ask: *put that chair in Riptide*), a `/riptide [path]` command (the newest
picture or model Flash showed, when no path is given), and a **Send to Riptide** button (the cube icon) in the bar of
any 3D model you open in Flash's web UI. With more than one Riptide window open, the button asks which project to send to, and Flash picks a window (or asks you) before its tools act. Pictures (.png, .jpg, .webp, .gif, .svg) become image layers and models (.glb, .gltf,
.obj) 3D layers. When Riptide is not open, it starts it (with the installed `riptide` command) and waits for the
editor. Its address, and whether to open it, are in the extension's settings. Agents can do the same through MCP with
`add_image` and `add_model`.

Riptide can have any number of windows open, each a project of its own. Flash and agents work in the window used
last, or in one they name by its project or open themselves: `riptide_windows` in Flash and `list_windows`,
`use_window` and `open_window` over MCP. Flash's `send_to_riptide` and `riptide_world` take a `window` (a project's
name, `new`, or `empty` for a window with nothing in it yet, opening one if there is none).

**Riptide in a Flash chat.** Each Flash chat has a Riptide window of its own, `flash-` and the chat's id. The
**Riptide link** item in the + menu by Flash's message box (also in its command palette) starts Riptide's server
if it is not running (`riptide --serve`: no window of its own) and gives you that window's address, to open and watch.
Work Flash does for the chat goes to that window without asking which (opened first if it is not open yet), and its
answers end with the link.

### Video calls from Flash

Flash has no way of its own to make a video call: an extension has to bring one, and this one does. With it
installed, Flash's `video_call` tool works (Flash asks you before every call it places). Ask Flash to call someone,
and the call opens in the chat's Riptide window, which shows who it is with, the link to the call, what each side has
said, and the other side's camera.

- **Their side:** they open the call's link in any browser and press Join. No app, no account. The link is the
  call's id too, so Flash can send it to them (by email or a message, with tools for that) and you can copy it from
  the call's panel. It opens that one call and nothing else, even on a Riptide that has a password or token.
- **Flash's face:** a glowing shape that moves as it talks, or the project open in that window, playing. Pick it under
  Face in the call's panel.
- **Flash's voice:** the Phonon voices (Sound, Voices in the palette, or Settings), whichever you pick under Voice. Without them, their
  browser says Flash's words in a voice of its own. The words show on their screen as they are said.
- **What they say:** their browser turns their speech into words where it can, and they can always type. Flash gets
  it as text, once they finish a sentence.
- **Listen in** plays the call on this computer too. **Hang up** ends it; so does closing the window.

Where the link works: on this computer only, unless Riptide listens on your network (`riptide server`) or
`RIPTIDE_PUBLIC_URL` is set to an address that reaches it from wherever they are. Browsers keep the camera and
microphone from a page that is not on https (this computer aside), so for someone on another computer to talk rather
than type, serve Riptide over https and set `RIPTIDE_PUBLIC_URL` to that address. The two browsers connect straight to
each other: on the same network that just works, and across networks `RIPTIDE_ICE_SERVERS` names servers that help
them find each other (a JSON list, as browsers take it: `[{"urls": "stun:your.server:3478"}]`).

## Guide library
**Guides** in the header (or **F1**) opens the guide library: 172 short guides in 15 topics (getting started, animation, text, drawing and Inkline, video editing, colour, effects, sound, 3D, characters, photo editing, design, export, agents and shortcuts), and 15 paths that string them together towards one finished thing, such as a video intro, an edited photo, a clean voice recording, a card or screen design, a graded clip, a 3D product shot or an Inkline explainer.

- **Show me on the editor** lights up each control a step means, beside a card that says what to do. It moves on by itself once the step is done, and **Do it for me** does any step for you.
- **Watch the demo** builds the guide's result in a sandbox and plays it. **Back to my project** returns your project exactly as it was; **Add to my project** adds the demo's layers as one change that undo takes back.
- **Search** finds guides by the words people bring from other tools too (chroma key, LUT, rotoscope, packshot, ducking, whiteboard).
- **Highlights** puts the guides that matter most first, with a path to start on, the guides for the layer you have selected, and short, proven ways to work faster.
- What you have finished is kept in the browser, so each path shows how far along you are. Every guide is also in the command palette (`Guide: ...`).

The short tour is still under Help, Tutorial. The library is offered once on a first visit.

## Shortcuts
Press **?** in the editor for the full list (117 commands), or **Cmd+P** for the command palette, which searches every
command, layer, animation preset and canvas size, and jumps to a time if you type one (`2.5s`).
Highlights: R O P S A W T add shapes and text · Tab / Shift+Tab cycle layers · H hide · L lock · 0-9 opacity ·
Alt+A/D/W/S/H/V/C align · Cmd+[ ] arrange · K key all · Shift+K remove keys · J / ; previous / next keyframe ·
E cycle easing · [ ] trim · Alt+[ ] slide layer · Cmd+K split · M marker · Shift+M / Alt+M jump markers ·
I / U layer start / end · Shift+Space play from start · F focus mode · Cmd+Shift+E save frame as PNG ·
Cmd+Alt+G frame · Shift+A auto layout · Cmd+Alt+K component · Cmd+Alt+I instance · Shift+P pen · Cmd+Alt+E export SVG.

## Live MCP server (let agents see and edit the animation)

`mcp_server.py` is a stdio MCP server. It talks to `server.py`, which relays each request to the Riptide tab open in your
browser, so agents work on the live project: changes appear instantly, go into undo history, and nothing is saved
until you save. The **Live** badge over the viewer turns green when the tab is linked (amber while an agent is working).

1. `.venv/bin/pip install -r requirements.txt` (adds `mcp`)
2. Run `.venv/bin/python server.py` and open http://127.0.0.1:5173
3. Point your MCP client at the URL **http://127.0.0.1:5173/mcp** (streamable HTTP, served by server.py).
   Or, for clients that only do stdio:

```json
{ "mcpServers": { "riptide": {
    "command": "/path/to/riptide/.venv/bin/python",
    "args": ["/path/to/riptide/mcp_server.py"] } } }
```

Tools: `get_project`, `get_layer`, `list_capabilities`, `see_frame` (image of one moment), `see_frames` (contact sheet over time),
`add_layer`, `update_layer`, `set_keyframes`, `delete_keyframes`, `apply_preset`, `delete_layer`, `reorder_layer`,
`set_composition`, `new_project`, `set_playhead`, `select_layer`, `add_marker`, `undo`, `redo`, `get_project_json`.
Design tools: `group_layers` (group, or make a frame with auto layout, padding, fill, border and corners), `ungroup_layers`,
`make_component`, `add_instance` (with its own text or colours), `list_components`, `reset_instance`, `detach_instance`,
`make_captions` (from text, timed lines or what the characters say) and `remove_captions`,
`make_short` (a tall narrated short from a script of beats, in the 3D explainer or robot breakdown look) and `short_options`, `make_launch` (a wide product launch film from a script of beats, in the terminal, clean or reveal look) and `launch_options`,
`make_showcase` (a reel of 3D scenes, clips and pictures cut to music, ending on a grid of four) and `showcase_options`,
`play_music` (a bed or a score of notes played on real instruments, onto a track) and `music_options`,
`export_timeline` and `import_timeline` (a cut to or from another editor, as OpenTimelineIO or a CMX 3600 edit list), `export_psd` and `import_psd` (layered pictures), `export_pictures` (frames or layers as PNGs),
`paint_pixels` (brush, eraser, bucket, gradient and selections on a picture's own pixels) and `rasterize_layer` (any layer as a picture of what it shows),
`set_expression` (drive a layer's number with a formula: wiggle, loops, links to other layers, ranges),
`paint_mask` (brush, fill and select on a layer's mask to hide and show parts of it),
`set_group_time` (a group's own time: start, speed, loop, or keyed time for freezes and playing back),
`sync_clips` (line clips up by their sound) and `multicam_cut` (cut between cameras of the same moment),
`make_proxies` and `use_proxies` (light copies of heavy footage to edit with),
`set_pins` (puppet pins that bend a layer, animated), `corner_pin` and `track_corners` (four corners anywhere,
in perspective, and followed through a clip),
`product_studio` (a lit set round one product, its label printed on, with a camera move) and `studio_lights` (relight a world for a look),
`develop` (auto tone, light, colour and the colour mixer on a picture), `crop_image` (aspect, straighten, zoom, a quarter turn),
`heal_spots` (heal or clone spots, list or clear them) and `local_adjust` (brush, radial and linear adjustments),
`clean_audio` (clean up a voice or a music bed, or set noise reduction, hum, EQ, level, de-essing and loudness, on a track,
a video clip's sound or the whole export) `measure_loudness` (LUFS, peak and loudest moment) and `audio_levels` (the export mix: loudness, peak, where the limiter works, and the levels at given times),
`list_voices` and `speak_lines` (people and toons say their lines out loud in a voice, their mouths following it),
`pen_path` (a shape or line from points, straight or smoothed), `get_path_points` and `set_path_points` (edit a line point by
point) and `export_svg` (write the frame or chosen layers as an SVG file).
Hand-drawn tools (the ink pad's own pen, so what an agent draws looks and animates like what you draw): `draw` (strokes
of points, or one of the 25 doodles, drawn on calmly), `draw_mark` (a loop round a layer, an underline, an arrow, a tick
or a cross), `draw_blob` (a blob that breathes, irises open or grows to fill), `draw_network` (lines draw on, then nodes
pop in), `write_by_hand`, `inkline_setting`, `erase_drawing` (erased along its own path) and `drawing_pad` (open the pad
and set its tool and pen for you).
Editing footage (the cutting room, `static/agentedit.js`): `add_video` (a video file from the agent's computer, with its
sound), `get_timeline` (every clip in playing order with the part of its file it plays, its speed and transitions, the
audio clips, the gaps), `trim_clip` (trim or slip, frames staying put, with ripple), `split_clip`, `split_all`, `ripple_trim`, `insert_clip` (part of
a clip in Media put at a time by insert, everything after moving later, or by overwrite), `move_clip`,
`cut_range` (cut a stretch out of the whole film; whatever plays across it is cut around it and everything after moves
up), `ripple_delete`, `sequence_clips` (clips back to back for a rough cut, or cut to the beat, with transitions),
`set_transition` (into the next clip, or in and out), `set_speed` (a speed, a speed ramp, backwards), `hold_frame`,
`set_audio_track` with `duck` (music dips under voices), `transcribe` and `set_transcript` (the words said in a clip, kept
with its file so every piece cut from it keeps them), `get_transcript` (numbered words, and where a phrase is said),
`cut_words` (edit by the words: cut them as if deleting text), `remove_fillers` (um, uh and repeated words),
`make_captions` with `source="speech"` (captions word for word as they are heard), `export_audio` (a clip's sound for
speech to text, or the film's mix to listen to), `punch_in` (cut or push in closer on a time or a word, on a point),
`reframe` (a new frame shape such as 9:16, keeping the subject in the middle, or following the person with the cut-out),
`match_color` (grade one clip to match another), `check_edit` (gaps, flash frames, clips past their file's end, two
clips' sound at once, captions near the edge) and `render_video` (render the film to a file on the server's computer, in
Movies/Riptide Renders unless a folder is given, and give back its path).
Speech to text plugs in: set `RIPTIDE_TRANSCRIBER` to any command that takes a WAV file's path and prints its words with
their start and end times as JSON (a list of `{"word", "start", "end"}`, or `{"words": [...]}` or
`{"segments": [{"words": [...]}]}`); see `transcribe.py`. Without one, an agent runs `export_audio(clip=...)` through its
own speech to text and hands the words back with `set_transcript`.
Set `RIPTIDE_URL` if the editor is not at http://127.0.0.1:5173. With several tabs open, the newest one is used.

Snapping: dragging an object snaps its edges and centre to the canvas and to other layers, with red guide lines;
Rulers and guides: Alt+Shift+R (or the ruler button over the canvas) puts rulers along the top and left of the canvas, in its own pixels. Drag out of a ruler to lay a guide, a thin line across the canvas that layers snap to as they are moved or resized; drag a guide to move it (it snaps to the canvas's edges and middle and the selected layer's edges), drag it off the canvas to take it away, and double-click it to type where it goes. Guides are kept with the project and never show in an export. Agents use `set_guides`.
Measuring: hold Alt (Option) with a layer selected and point at another: red lines show the gap between them in pixels, edge to edge, or each edge to its partner where they overlap. Pointing at nothing shows how far the layer is from each side of its frame, or of the canvas. Agents use `measure_layers`.
Layout grids: a frame can carry columns (say 12 across, a gutter between them and a margin at each side), rows or a square grid while you design on it, set under Layout grid in its panel. They are drawn faintly over the frame, layers moved or resized by hand snap to their edges, and they never show in an export; Show layout grids in the palette hides or shows them all. Agents use `set_layout_grid`, which also answers where each column starts and ends.
Your own keyboard shortcuts: Keyboard shortcuts (the ? key, or Settings) lists every command, and any of them can be changed. Click a command's keys and press new ones, or + to give it another; keys another command uses ask first and then move over. They are kept on this computer, and Save to a file and Load from a file carry them to another computer or round a team.
History: the clock beside Redo (or Alt+Shift+Z) lists every step, named for what it changed (Added Box, Moved Title, Animated Logo: Opacity), with when; a click goes back or forward to any of them. Save a version… names the project as it is: versions are saved inside the project file, with any pictures, sounds and footage they need, and stay after the undo steps move on. Going back to a version is a step of its own, so undo brings you forward again. Agents: MCP get_history, go_to_step, save_version, restore_version.
Comments: press C (or the speech bubble over the canvas) and click where something needs saying; a numbered pin goes there at the playhead's moment, shows for two seconds from it as the video plays, and gets a tick on the timeline. A click on a pin opens it to reply, resolve or delete. The bubble's list has them all, goes to any of them, and copies or saves them as text with their times. Comments are kept in the project file and never exported. Agents: MCP list_comments, add_comment, reply_comment, resolve_comment.
hold Alt or Cmd to move freely.

Canvas size: the Composition **Preset** menu has social (Instagram, Story/Reel, TikTok, Shorts, X, LinkedIn, Facebook),
video (720p to 4K, vertical, cinema) and web sizes, plus Custom. **Scale content** fits the existing design into the new
frame; **Keep size** only re-centres it. **Rotate** swaps width and height.

## Credits

- Photographed people (`static/people/man.glb`, `woman.glb` and `static/people/rocketbox/`): avatars from the
  [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), Copyright (c) 2020 Microsoft,
  MIT License (its notice is in `static/people/LICENSE.txt`). Rebuilt for Riptide: turned to face forward in metres,
  arms let down, skeleton renamed the Mixamo way. The twelve in `rocketbox/` came from the copies Sunreach City fetched
  (Female_Adult_01, 04, 05, 08, 10; Male_Adult_01, 03, 05, 06, 08, 10, 12); having no specular maps, they are given an
  even roughness.
- Classic people: MakeHuman's body via MPFB2, CC0. Cars: made by `tools/make_cars.py` from numbers alone.
- Voices: the Phonon 31m model and its voices, Apache 2.0, downloaded when Voices is first used (not shipped with Riptide); More voices gets further voices from Phonon's voice catalog, under that catalog's own terms,
  and run with its own runtime (ptts, MIT or Apache 2.0).

## Contributing

Work happens on the `dev` branch; `main` holds releases. See [CONTRIBUTING.md](CONTRIBUTING.md).

3D is drawn with [three.js](https://threejs.org) (MIT), with three-gpu-pathtracer, three-mesh-bvh and three-bvh-csg (MIT), bundled in `static/vendor/three`, with the Droid Sans Bold typeface (Apache 2.0) for 3D text.

## Edit effects

- **Cut out person** (pictures and videos, under Cut out): the person in the shot cut out of their background with no
  green screen. The server works out each frame with a model made for people (U2-Net), installed and downloaded (about
  170 MB, checked against a pinned hash) the first time, then kept in `~/.riptide/cutout`. **Edge soft** and **Grow**
  shape the edge.
- **Echo** (any layer): copies of the layer from a moment before, fading, for a trail on a move, or, with **Echo
  grow**, rings pulsing off a shape.
- **Zoom blur** (any layer, or an adjustment layer for the whole frame): a rush forward, the middle kept sharp.
- **Pixel smear** (any layer, or an adjustment layer): bright pixels dragged out into streaks, the datamosh look.
- **Speed lines** (a layer of its own): streaks rushing out from the middle.
- In 3D worlds a person is a real-looking man or woman, photographed skin, clothes and hair (fourteen of the Microsoft
  Rocketbox avatars, MIT: Man and Woman, rebuilt by `tools/make_people_rocketbox.js`, and Man 2 to 8 and Woman 2 to 6,
  rebuilt the same way by `tools/make_people_more.py`), dressed as they come; a Crowd set to **People (everyone)** casts
  all fourteen; or the
  classic man or woman (MakeHuman's free CC0 body: see `tools/make_people.py`), whose clothes, skin and hair take any colours. They walk, run, dance, sit, or
  **skate**, **ollie** and **kickflip** on a board, and in the scene editor every joint can be posed by hand, or keyed
  pose to pose. Any person or model can wear an **outfit** finish such as **holo** (rainbow foil shards). Particles have
  a **tendril** kind, a twisting column of sparkles. Imported characters work the same way: a Mixamo `.fbx` with its
  animation, or a `.glb`.

