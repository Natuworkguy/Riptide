"""Check the actual native glTF material graph produced by product_optics_smoke.

Run using the pinned native Python with bpy after OPTICS_OUTPUT has been saved:
  python tests/product_surface_native_smoke.py /path/to/optics-output
"""
import json
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from native.world import World


def main():
    directory = Path(sys.argv[1]).resolve()
    job = json.loads((directory / "job.json").read_text())
    job.update(glb=str(directory / "scene.glb"), width=96, height=64, samples=4)
    world = World()
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "macro.png"
        world.frame(job, out)
        assert out.stat().st_size > 500
        objects = list(world.bpy.data.objects)
        for prefix, expected in (("Machined barrel", 3), ("Recessed inner collar", 3), ("Moulded flash diffuser", 1)):
            matches = [o for o in objects if o.name.startswith(prefix) and o.type == "MESH"]
            assert len(matches) == expected, (prefix, [o.name for o in objects])
            for obj in matches:
                mat = obj.data.materials[0]
                tree = mat.node_tree
                shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
                assert shader.inputs["Normal"].is_linked and shader.inputs["Roughness"].is_linked, obj.name
                normal = shader.inputs["Normal"].links[0].from_node
                assert normal.type == "NORMAL_MAP"
                images = [n.image for n in tree.nodes if n.type == "TEX_IMAGE" and n.image]
                assert len(images) >= 2 and all(i.colorspace_settings.name == "Non-Color" for i in images), obj.name
        print("PASS: real Cycles imported seven textured optical parts, non-colour normal/roughness maps and actual native frame")


if __name__ == "__main__":
    main()
