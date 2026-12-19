# Handoff: work in progress (Dec 18)

This branch is dev (d9bd964) plus unfinished work, pushed so it can be picked up. Nothing here is on dev yet.

## Done and on dev

| Ask | What landed | Commit |
| --- | --- | --- |
| "fix the gripping too ... their hands pass thru it" | Hands wrap a held phone instead of passing through it | bc40ef0 |
| "make riptide able to make simulations too" | 3D worlds simulate: props fall, stack and slide; cloth, joints and a robot arm | 6e27e98 |
| "every copy you make is SO low quality", "the scenes too" | Exports had been skipping finished 3D frames since Nov 13; fixed, and 3D frames are now supersampled (World.supersample, default 2) | 683da28 |
| "make it able to make this" (the showreel video) | Make a showcase reel (palette, `make_showcase`, `showcase_options`): shots cut on the beat, captions low left, grade, a 2x2 grid end; Reel and Cinema looks. A world can start its clock anywhere (`clock`) and be drawn fitted in its box (`boxed`) | d9bd964 |
| "and your music sounds ai" | Music played on recorded instruments inside the app (music.py, /api/music/play, `play_music`, `music_options`): Epic, Wonder and Calm beds. Fixed most instruments playing an octave high, and the organ's numbered recordings | d9bd964 |

## On this branch, unfinished

For "and the people, add more people with insane realism":

- `tools/fetch_people.py` (new): fetches named avatars from the people library (MIT) with git, without cloning its files, and turns their 2048 px textures into 1024 px JPGs, including roughness maps made from the library's specular maps, so lips, eyes and skin shine where they should.
- `tools/make_people_more.py`: takes those folders (professions too, not just adults) and uses the real roughness maps when present. Its docstring no longer names another app.
- `static/people/rocketbox/*.glb`: 12 new people, built and written, about 27 MB: Business_Male_01, Business_Female_01, Medical_Female_01, Chef_Female_01, Construction_Male_01, Delivery_Male_01, Female_Adult_03, 12 and 17, Male_Adult_09, 13 and 17.
- `static/actors.js`: registers them. Man 9 to 11 and Woman 7 to 9 join the Body menu and crowds; Man in a suit, Woman in a suit, Doctor, Chef, Builder and Courier are in the menu but kept out of random crowds.

For the showreel ask:

- `static/showcase.js`: a soft shade under each caption so it reads over bright scenes (lava, sky); the Reel example now opens on the desert scene (its camera moves) instead of the static sky scene.

## Left to do

1. **Check the new people render right.** Not yet looked at in a scene: put each body in the Presenter scene and check faces, skin, hair, eyes and that nothing is missing or inside out. Check walking and the phone grip on one or two.
2. **Docs for the new people:** README lines (around the credits at "The twelve in `rocketbox/`" and "Man 2 to 8 and Woman 2 to 6"), `static/people/LICENSE.txt` (list the new avatars), and the `person` body list in `mcp_server.py` (around line 439).
3. **Run the checks:** `node --check` on static/*.js, `python -m py_compile` on the tools, then the editor's earlier tests for films, shorts and 3D.
4. **Decide on size:** the 12 people add about 27 MB to the repo. Keep all, or trim before merging.
5. **Merge to dev** once it checks out.
6. **Render a sample reel** from the Reel example to show the result: 24 fps, 25 s. At 1920x1080 with supersampling it took 20 to 30 s a frame on a 4 core cloud machine with no GPU, so a real Mac with a GPU should be far quicker. Export it from the editor.
7. **Be honest about realism:** these people are photographed game-grade avatars, better shaded than before but not film-grade digital humans. The scenes are Riptide's own 3D, not game footage.

## Notes

- The reference video was only seen as still frames; its audio was never heard.
- The music beds need the recordings fetched once (git) into `~/.riptide/samples`, and numpy, which music.py installs into `~/.riptide/music/lib`.
- CI's Mac build had no runner for the last few commits; the syntax check passed.
