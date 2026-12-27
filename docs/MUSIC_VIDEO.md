# Music videos and animated performances

Riptide keeps a film editable: shots, illustrations, mouth art, effects and vocal
recordings remain separate layers and tracks. For a polished music video, make
an animatic first, then finish the acting, effects, lighting and compositing. A
beat detector and approximate mouth planner are starting points, not replacements
for a director or animator.

## Build the edit

1. In Video mode import a recording you are authorized to use and your own storyboards.
2. In the timeline click **Beats → Find the beats in the music**. Inspect the
   markers; correct missed beats by hand. Ordinary manually placed markers also
   work if there are no designated beat markers.
3. Select **Picture montage on the beat**, tick the imported images, arrange their
   order with the arrows and choose a range and interval. Fill crops to canvas;
   Fit preserves the entire image. Each picture becomes a regular timed layer,
   added above (not replacing) the original composition. The order cycles.
4. For a 3D sequence, add camera props to a World, select that World, and use
   **Beats → Cut cameras to the beat**. Reorder the cameras, choose the interval,
   and apply. Cuts occur at timeline time even when the character's animation
   clock is slowed down. This replaces cuts within the chosen World range;
   undo restores the earlier edit. MCP can specify a partial range.
5. Keep the important performance and cuts readable. Select a layer and use
   existing beat hits or music-reactive links for accents; use typography and
   existing keyframe, puppet pin, drawing and compositing tools for detailed
   direction. For final 3D footage compare Preview and Photoreal renders.

## Animate a 2D character's mouth

Click **Mouth** in the timeline toolbar (Video mode) or use command search
for **Performance sheet: 2D lip sync**.

- Keep mouthless head art separate from the mouth. Use an isolated vocal track if
  possible. Enter the phrase's words, choose the recording and precise start/end.
- Generate drawing cues, then correct the exposure sheet manually: one absolute
  timeline frame number per cue (Riptide's 30 fps timeline), each drawing held
  until the next cue. On twos means a hold grid at 15 drawings per second; it is
  not a restriction on final export FPS.
- Assign seven same-size transparent images registered around a shared mouth
  center, or use the simple original starter mouth drawings. M/B/P, A, E, O,
  F/V, a small consonant shape and rest are separate slots. Existing imported
  art stays untouched. Silence in the chosen vocal recording produces rest cues.
- Apply to add a normal image layer with ordinary editable frame-by-frame cels.
  Resize and position over your character. Use the Frame by frame inspector to
  make individual drawings and onion-skin adjustments. Reopen the sheet for an
  ungrouped mouth layer to revise. A separately painted custom cue is retained
  when revising the sheet. Link it to a moving head after editing.
- Approximate English spelling and volume/pause alignment do not know the true
  phoneme boundaries in singing, especially melisma. Listen and adjust held
  shapes; the tool does not infer emotion, facial anatomy, choreography or
  singing quality.

Guide Library → Animation → Animate a singing or speaking character includes an
original, silent sample robot with animated mouth cels. The existing Guide Library
sandbox keeps the open project unchanged until you explicitly add the demo.

## MCP

- `performance_draft(text, start, end, hold, clip)`: return suggested cue frames.
- `performance_sheet(start, end, cues, palette, layer, position, width, height)`:
  add/update a mouth layer. Each cue has `frame` and `pose`; a palette maps shape
  names to imported image IDs.
- `beat_picture_cuts(assets, start, end, every, fit)`: add an editable picture montage.
- `beat_camera_cuts(layer, cameras, every, start, end)`: generate editable world
  cuts; supply camera part IDs, not names.

These are composition operations, not a generated video or music track. The project
never downloads someone else's song. Use your own licensed or supplied audio.
