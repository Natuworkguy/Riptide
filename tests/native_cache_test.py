"""Byte-bounded native frame cache; no Blender installation needed."""
import io
import sys
import unittest
from pathlib import Path
from threading import Event, Thread
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from native import NativeError, Renderer


class Fixture(Renderer):
    CACHE_BYTES = 60
    CACHE_FRAMES = 2

    def __init__(self):
        super().__init__()
        self.traced = 0

    def _frame(self, job, glb=None, timeout=1800):
        self.traced += 1
        return {"image": "x" * job["size"], "ms": 12, "device": "fixture"}


class CacheTests(unittest.TestCase):
    def setUp(self):
        self.r = Fixture()
        self.addCleanup(self.r.dir.rmdir)

    def frame(self, key, size=20, t=0, glb=b""):
        return self.r.frame({"key": key, "size": size, "t": t}, glb)

    def test_lru_count_and_timestamp(self):
        self.frame("a")
        self.frame("b")
        self.assertTrue(self.frame("a", t=8)["again"])
        self.frame("c")
        self.assertEqual(self.r.made_bytes, 40)
        self.assertEqual(self.r.traced, 3)
        self.assertFalse(self.frame("b").get("again", False))

    def test_payload_budget_and_oversize_return(self):
        self.frame("a", 40)
        self.frame("b", 35)
        self.assertEqual(self.r.made_bytes, 35)
        large = self.frame("large", 90)
        self.assertEqual(len(large["image"]), 90)
        self.assertFalse(self.frame("large", 90).get("again", False))
        self.assertEqual(self.r.made_bytes, 35)
        self.assertTrue(self.frame("b", 35)["again"])

    def test_geometry_participates_in_key(self):
        self.frame("a", glb=b"first")
        self.assertTrue(self.frame("a", glb=b"first")["again"])
        self.assertFalse(self.frame("a", glb=b"changed").get("again", False))

    def test_replacement_and_stop(self):
        self.r._remember("a", {"image": "a" * 15})
        self.r._remember("a", {"image": "b" * 30})
        self.assertEqual(self.r.made_bytes, 30)
        old_generation = self.r.cache_generation
        self.r.stop()
        self.r._remember("late", {"image": "x" * 30}, old_generation)
        self.assertEqual(self.r.made, {})
        self.assertEqual(self.r.made_bytes, 0)

    def test_identical_concurrent_requests_trace_once(self):
        entered, release = Event(), Event()
        original = self.r._frame

        def slow(job, glb, timeout):
            entered.set()
            if not release.wait(5):
                raise TimeoutError("test did not release renderer")
            return original(job, glb, timeout)

        self.r._frame = slow
        answers = []
        a = Thread(target=lambda: answers.append(self.frame("same")))
        b = Thread(target=lambda: answers.append(self.frame("same")))
        a.start()
        self.assertTrue(entered.wait(5))
        b.start()
        release.set()
        a.join()
        b.join()
        self.assertEqual(len(answers), 2)
        self.assertEqual(self.r.traced, 1)
        self.assertEqual(sum(bool(r.get("again")) for r in answers), 1)

    def test_failed_worker_cleans_only_owned_temp_files(self):
        worker = Renderer()
        self.addCleanup(worker.dir.rmdir)
        fixture = worker.dir / "unrelated.glb"
        fixture.write_bytes(b"keep")
        self.addCleanup(fixture.unlink)
        worker.proc = Mock()
        worker.proc.poll.return_value = None
        worker.proc.stdin = io.StringIO()
        worker._answer = Mock(side_effect=NativeError("render failed"))
        with self.assertRaises(NativeError):
            worker.frame({"key": "failed", "glb": str(fixture)}, b"fixture")
        self.assertEqual(list(worker.dir.iterdir()), [fixture])
        self.assertEqual(fixture.read_bytes(), b"keep")
        self.assertEqual(worker.made_bytes, 0)

    def test_concurrent_inserts_are_accounted_once(self):
        threads = [Thread(target=self.r._remember, args=(str(i % 3), {"image": "a" * 25}))
                   for i in range(24)]
        for th in threads:
            th.start()
        for th in threads:
            th.join()
        self.assertEqual(self.r.made_bytes, sum(len(r["image"]) for r in self.r.made.values()))
        self.assertLessEqual(self.r.made_bytes, self.r.CACHE_BYTES)
        self.assertLessEqual(len(self.r.made), self.r.CACHE_FRAMES)


if __name__ == "__main__":
    unittest.main()
