# Film Desk: an editable narrated film

**Film** in the toolbar opens the workspace, or search for **Film desk: make a narrated film** in the command palette. Start in Video mode with playback paused and the Scene Editor closed.

1. Name the film, choose the lead character's body and height once, and optionally a recurring 3D prop.
2. Add shots. Name the location, choose a shot size (wide establishes the place, medium shows action, close shows expressions), set a direction, enter the spoken line and minimum length. Move rows up and down to arrange the cut.
3. Choose Captions only, a downloaded voice, or an existing audio recording on each shot. The film is timed to actual audio when it is present and to reading speed otherwise. Captions-only output is explicitly silent.
4. Build: the film appends after existing content and creates normal world clips, character rigs, cameras, motion plans, text captions, markers, and an editable narration audio track when sound was supplied. It doesn't overwrite the existing timeline, create an opaque video, train a model or generate new anatomy.
5. Reopen Film Desk to jump to any shot or repair continuity. Edit local movement, framing and acting in the Scene Editor; use **Apply appearance to every linked shot** for shared body/height/name. Change a built-in prop or choose another imported model for every linked prop instance. The project remains editable after normal .rip serialization and reload.
6. Trim/move shots and voice clips with existing timeline tools. To replace a narration take, record it with the timeline microphone or import a recording, then adjust its accompanying editable caption timing. Add sound effects/music on separate tracks using permitted audio files. The generated shot list reflects current world-layer times; markers and captions are explicit timeline objects, so review their positions after manual timing edits.

## AI editing over MCP

First select the intended project with `list_windows` and `use_window`. The new tools let an AI construct and direct real scenes rather than request a flattened rendered clip.

```json
{
  "title": "Small discoveries",
  "voice": "none",
  "cast": [
    {"id": "ana", "name": "Ana", "body": "woman", "height": 1.7}
  ],
  "prop": {"name": "Notebook", "color": "#d97757"},
  "shots": [
    {"title": "Find the idea", "set": "studio", "actor": "ana", "shot": "wide",
     "action": "walk", "say": "Every good idea starts with a question.", "duration": 5},
    {"title": "Consider it", "set": "studio", "actor": "ana", "shot": "medium",
     "action": "point", "say": "Try another point of view.", "duration": 4},
    {"title": "Share it", "set": "studio", "actor": "ana", "shot": "close",
     "action": "wave", "say": "Then show someone what you found.", "duration": 4}
  ]
}
```

Pass the object above to `film_build(script)`. The result reports the film ID, start/duration, shot IDs, world layer IDs, camera IDs, narration track (if one exists), and stable identities with their scene-specific part IDs. Optional fields:
- `voice`: name returned by `list_voices` after downloading voices. `none` means captions only. Each shot may provide `sound`, an existing project sound ID, instead of synthesizing its line.
- `cast`: up to 12 recurring identities, one featured actor per shot; each appearance shares the character's body and height. `body` must be an existing body choice.
- `prop.asset`: an existing imported 3D model asset ID (all copies refer to that same asset).
- `set`: studio, park, room or lab; `shot`: wide, medium, close, side, back, low, high. `at` and `to` are [x,z] within the set's defined blocking area. Without coordinates, a feasible starting place and short walking destination are selected. `mood` uses the current expression library.
- `duration`: 1–60 seconds minimum. Time grows to fit the motion and narration. Maximum 40 shots and five minutes per film. Build longer films in parts.

`film_list()` reports actual linked instances and whether their appearances differ. Use the returned layer/part IDs with `direct_person`, ordinary world editing and camera tools; update a cast member with `film_update_cast(identity, body, height, name)` without disturbing directions or camera targets. Use `film_update_prop(identity, color, asset, name)` to replace a linked prop's appearance. Changing a local scene part is intentionally not silently propagated. Use the continuity action to apply it across shots.

The Film Desk is a first vertical slice of editable filmmaking, not a replacement for Blender or an end-to-end AI video model. A character comes from a reused 3D body and rig, so the system does not invent a fresh person or new anatomy per shot; this still requires artistic direction, checking rig poses and camera framing, especially with complex animation. It currently supports a single featured actor per shot; supporting multi-actor blocking within a scene is already possible via the existing world/editor tools.
