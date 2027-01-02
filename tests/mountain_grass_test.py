"""World-anchored meadow tile, nested levels and near source detail."""
import sys,unittest
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native import mountain_grass as g,flora

class Grass(unittest.TestCase):
    def test_stable_tile_and_nested_prefix(self):
        for tx,tz in ((-13,7),(0,0),(142,-119)):
            near=g.tile(tx,tz,0);mid=g.tile(tx,tz,1);far=g.tile(tx,tz,2)
            np.testing.assert_array_equal(near[:len(mid)],mid);np.testing.assert_array_equal(mid[:len(far)],far)
            self.assertTrue(np.all((near[:,0]>=tx*g.TILE)&(near[:,0]<(tx+1)*g.TILE)))
            self.assertTrue(np.all((near[:,1]>=tz*g.TILE)&(near[:,1]<(tz+1)*g.TILE)))
        self.assertFalse(np.array_equal(g.tile(1,1,2),g.tile(2,1,2)))
    def test_actual_source_mesh_levels(self):
        counts=[len(flora.grass_clump(60,segments=s,stride=k)[1]) for s,k in ((6,1),(3,3),(2,7))]
        self.assertEqual(counts[0],672);self.assertLess(counts[1],130);self.assertLess(counts[2],40)
        self.assertGreater(g.distances(7680,12)[0],g.distances(1920,50)[0])
    def test_overhead_is_not_a_collapsed_wedge(self):
        p,l=g.candidates((0.,40.,0.),(0.,0.),radius=30.,altitude=40.)
        self.assertGreater(len(p),1000)
        self.assertTrue(p[:,0].min()<-25 and p[:,0].max()>25 and p[:,1].min()<-25 and p[:,1].max()>25)
        self.assertTrue(np.all(np.hypot(p[:,0],p[:,1])<=30.))

if __name__=="__main__":unittest.main()
