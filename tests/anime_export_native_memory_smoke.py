"""Compare actual native rendering from pre/post compact GLB exports in
fresh processes. RSS is observed on the local CPU worker, not a GPU claim."""
import json
import resource
import subprocess
import sys
import time
from pathlib import Path
from PIL import Image

if len(sys.argv)>1 and sys.argv[1]=='--worker':
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from native.world import World
    source,jobfile,out,stats=map(Path,sys.argv[2:6])
    j=json.loads(jobfile.read_text());j.update(glb=str(source),width=480,height=270,samples=12)
    start=time.monotonic();w=World();w.frame(j,out)
    rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    # Darwin reports bytes, Linux KiB.
    rss_mib=rss/(1024*1024 if sys.platform=='darwin' else 1024)
    stats.write_text(json.dumps({'glb_bytes':source.stat().st_size,'peak_rss_mib':rss_mib,'seconds':time.monotonic()-start}));sys.exit(0)

before,after,out=map(Path,sys.argv[1:4]);out.mkdir(parents=True,exist_ok=True)
rows={}
for name,folder in [('before',before),('after',after)]:
    p=out/(name+'.png');stat=out/(name+'.json')
    subprocess.run([sys.executable,str(Path(__file__).resolve()),'--worker',str(folder/'scene.glb'),str(folder/'job.json'),str(p),str(stat)],check=True)
    rows[name]=json.loads(stat.read_text());print(name,rows[name],flush=True)
with Image.open(out/'before.png') as a,Image.open(out/'after.png') as b:
    diffs=[abs(x-y) for p,q in zip(a.convert('RGB').getdata(),b.convert('RGB').getdata()) for x,y in zip(p,q)]
    rows['image']={'max_channel_delta':max(diffs),'mean_channel_delta':sum(diffs)/len(diffs)}
    assert rows['image']['mean_channel_delta']<.4,rows['image']
assert rows['after']['glb_bytes']<rows['before']['glb_bytes']*.4
(out/'comparison.json').write_text(json.dumps(rows,indent=2));print('PASS native compact export',rows)
