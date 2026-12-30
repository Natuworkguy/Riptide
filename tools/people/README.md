# How the people were built

`static/human/person.bin.gz` and `static/human/wear.bin.gz` are made by the scripts here, once. Riptide does not run
them. They need Python 3 with numpy, scipy, trimesh, embreex, scikit-image, opencv-python-headless, pillow and
pymeshlab, and two downloads in a working folder: the ICT Face Kit in `src/ICT-FaceKit` and the `assets` folder of a
Momentum Human Rig release in `src/mhr` (see `static/human/LICENSE.txt`).

From that working folder, in order:

1. `ext_ict.py`, `ext_mhr.py`, `align.py`: read the head and the body and line them up.
2. `build1.py`: join them at the neck. `controls.py`: the named sliders. `masks.py`: lips, lids and brows on the face.
   `ao.py`: how shaded and how thick each point is. `pack.py`: write `person.bin.gz`.
3. `wear.py` with garment names (`tee`, `shirt`, `jeans`...), `wear.py base` and `shoes.py sneakers boots loafers`: cut
   each garment from the body, sew it a little bigger and let it fall as cloth. Tops then settle again with the arms down
   (`posed.py`, which reads `avg.json`: the average body, its weights and `Human.stance`, saved from the app). `pack_wear.py`: write `wear.bin.gz`.
