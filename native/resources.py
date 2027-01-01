"""Scoped Blender data ownership for the persistent native renderer.

Deleting an Object does not delete its Mesh, materials or textures. Track only
data created by a glTF import (and associated new material tiles), then release
unused IDs in dependency order. Never purge all orphans: the native renderer
deliberately keeps some library geometry and images without object users.
"""
from __future__ import annotations

# Owners come before dependencies: remove meshes before materials, groups before
# images. Repeat over the small owned set to handle nested groups/references.
KINDS = ("collections", "meshes", "curves", "hair_curves", "armatures",
         "cameras", "lights", "actions", "materials", "node_groups",
         "textures", "images")


def snapshot(bpy):
    return {kind: set(getattr(bpy.data, kind, ())) for kind in KINDS}


class ImportedData:
    def __init__(self, bpy):
        self.bpy = bpy
        self.owned = {kind: [] for kind in KINDS}

    def capture(self, before):
        for kind in KINDS:
            new = set(getattr(self.bpy.data, kind, ())) - before[kind]
            self.owned[kind].extend(new)

    def release_unused(self, *, keep_tiles=False):
        """Remove only known import-owned, unused data; keep surviving handles."""
        for _ in range(len(KINDS)):
            changed = False
            for kind, ids in self.owned.items():
                collection = getattr(self.bpy.data, kind, None)
                if collection is None:
                    continue
                survivors = []
                for data in ids:
                    try:
                        fake = bool(data.use_fake_user)
                        if kind == "images" and keep_tiles and data.name.startswith("tile-"):
                            survivors.append(data)
                            continue
                        # Empty importer-created collections are linked to the
                        # scene, so their users count need not be zero. Never
                        # remove a collection with live contents.
                        if kind == "collections":
                            if len(data.objects) or len(data.children):
                                survivors.append(data)
                                continue
                            collection.remove(data, do_unlink=True)
                        elif data.users <= int(fake):
                            if fake:
                                data.use_fake_user = False
                            collection.remove(data, do_unlink=False)
                        else:
                            survivors.append(data)
                            continue
                        changed = True
                    except ReferenceError:
                        # Blender may already have removed an embedded ID.
                        pass
                self.owned[kind] = survivors
            if not changed:
                break


def remove_generated_meshes(bpy, objects):
    """Terrain replaces owned geometry; release only now-unused mesh IDs."""
    meshes = set()
    for ob in objects:
        if ob.type == "MESH" and ob.data is not None:
            meshes.add(ob.data)
        bpy.data.objects.remove(ob, do_unlink=True)
    for mesh in meshes:
        try:
            if mesh.users == 0:
                bpy.data.meshes.remove(mesh, do_unlink=False)
        except ReferenceError:
            pass
