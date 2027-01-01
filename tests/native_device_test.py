"""Device discovery regression with mocked preferences (no GPU claim)."""
import unittest
from unittest.mock import patch
from types import SimpleNamespace as NS
from native.world import World

class Prefs:
    def __init__(self, backends, fails=()):
        self.backends=backends;self.fails=set(fails);self.devices=[];self.tried=[]
    @property
    def compute_device_type(self):return self.kind
    @compute_device_type.setter
    def compute_device_type(self,k):self.kind=k;self.tried.append(k)
    def get_devices(self):
        if self.kind in self.fails:raise RuntimeError("driver not available")
        self.devices=[NS(type="CPU",use=True)]+[NS(type=self.kind,use=False) for _ in range(self.backends.get(self.kind,0))]

class TestDevice(unittest.TestCase):
    def run_device(self,prefs,platform):
        w=World.__new__(World)
        w.bpy=NS(context=NS(preferences=NS(addons={"cycles":NS(preferences=prefs)})))
        with patch("sys.platform",platform):return w._device()
    def test_optix(self):
        p=Prefs({"OPTIX":1,"CUDA":1})
        self.assertEqual(self.run_device(p,"linux"),"OPTIX")
        self.assertEqual([d.use for d in p.devices],[False,True])
        self.assertEqual(p.tried,["OPTIX"])
    def test_cuda_after_failed_optix(self):
        p=Prefs({"CUDA":1},fails=["OPTIX"])
        self.assertEqual(self.run_device(p,"win32"),"CUDA")
        self.assertEqual(p.tried,["OPTIX","CUDA"])
    def test_metal(self):
        p=Prefs({"METAL":1})
        self.assertEqual(self.run_device(p,"darwin"),"METAL")
        self.assertEqual([d.use for d in p.devices],[False,True])
    def test_cpu_when_no_backend(self):
        p=Prefs({})
        self.assertEqual(self.run_device(p,"linux"),"CPU")
        self.assertEqual(p.tried,["OPTIX","CUDA","HIP","ONEAPI"])
if __name__=="__main__":unittest.main()
