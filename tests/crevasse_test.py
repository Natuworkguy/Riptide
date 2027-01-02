"""Numerical clipping and wall normal regression, no Blender required."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import numpy as np
from native.crevasse import cut, LIMIT, WALL_LAYERS
v=np.array([[0,0,0],[0,-1,0],[1,-1,0],[1,0,0]],float)
c=np.ones((4,4))
faces=np.array([[0,1,2,3]])
d=np.full(4,2.)
for fields in ([0,1,1,0],[LIMIT,1,1,0]):
    positions,polys,colors,mats,stats=cut(v,faces,c,np.array([2]),fields,d)
    assert stats["walls"]==2 and stats["wall_faces"]==2*WALL_LAYERS
    assert len(positions)==len(colors)
    assert positions[:,2].min()==-2
    for face in polys:
        assert len(set(face))==len(face)
        p=positions[face]
        normal=np.cross(p[1]-p[0],p[2]-p[0])
        assert np.linalg.norm(normal)>1e-9
        # The slot occupies negative Y: exposed vertical walls face into it.
        if abs(normal[2])<1e-9: assert normal[1]<0
    assert {int(x) for x in mats}=={0,2}
unchanged=cut(v,faces,c,np.array([2]),[0]*4,d)
assert unchanged[-1]["walls"]==0
np.testing.assert_array_equal(unchanged[0],v)
print("PASS clipped crevasse geometry, winding, shared boundary and no degenerate endpoints")
