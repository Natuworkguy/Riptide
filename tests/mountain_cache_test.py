"""Native terrain cache lifecycle; old NPZ format and exact source precision."""
import hashlib,json,sys,tempfile,unittest,weakref,gc
from pathlib import Path
from unittest.mock import patch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from native import world,terrain

class MountainCache(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        self.cache=Path(tmp.name);self.patch=patch.object(world,"CACHE",self.cache);self.patch.start();self.addCleanup(self.patch.stop)
        self.w=world.World.__new__(world.World)
        self.o={"peaks":900,"road":7}
    def put(self,o):
        settings=[float(o["peaks"]),float(o["road"])]
        key=hashlib.sha1(json.dumps(settings).encode()+Path(terrain.__file__).read_bytes()).hexdigest()[:16]
        p=self.cache/f"land-{key}.npz";x=np.linspace(-5,8,1280,dtype=np.float32);delta=np.broadcast_to(x,(1280,1280)).copy();flow=np.broadcast_to((x+5)/13,(1280,1280)).copy()
        # A deliberately nonnumeric unused old grid cannot be read with
        # allow_pickle=False. Successful loading proves it isn't inflated.
        np.savez_compressed(p,grid=np.array([None],dtype=object),delta=delta,flow=flow,box=np.array([-12000.,12000.,-18000.,6000.]))
        return delta,flow
    def test_single_read_and_immutable_shared_fields(self):
        delta,flow=self.put(self.o);orig=np.load
        with patch.object(np,"load",wraps=orig) as load:
            got=self.w.land(self.o);self.assertIs(got,self.w.land(self.o));self.assertEqual(load.call_count,1)
            np.testing.assert_array_equal(got[0],delta);np.testing.assert_array_equal(got[1],flow)
            self.assertFalse(got[0].flags.writeable);self.assertFalse(got[1].flags.writeable)
            x=np.array([0.,300.,-2300.,4500.]);z=np.array([0.,-500.,-4000.,-9700.]);h,f=self.w.height_at(x,z,self.o,True)
            h2,f2=self.w.height_at(x,z,self.o,True);np.testing.assert_array_equal(h,h2);np.testing.assert_array_equal(f,f2)
            self.assertEqual(load.call_count,1)
    def test_replacement_drops_old_arrays(self):
        self.put(self.o);old=weakref.ref(self.w.land(self.o)[0]);other={"peaks":1200,"road":7};self.put(other)
        self.w.land(other);gc.collect();self.assertIsNone(old())
        self.assertEqual(self.w._land_fields[0],(1200.,7.))
        self.w._land_fields=None;self.assertIsNone(self.w._land_fields)

if __name__=="__main__":unittest.main()
