# Run: python3 make_clip.py OUTDIR (PAN, SPEED, RAD, NOISE, LOSSY, TAG change the clip). Needs numpy and ffmpeg.
# a made clip for taking a thing out: a textured wall the camera pans across slowly, and a red ball rolling over it;
# the same clip without the ball is kept too, as the answer
import numpy as np, subprocess, sys
W, H, N, FPS = 640, 360, 96, 24
rng = np.random.default_rng(3)
big = np.zeros((H + 40, W + 200, 3), np.float32)
yy, xx = np.mgrid[0:big.shape[0], 0:big.shape[1]]
for k in range(40):
    cx, cy, r = rng.uniform(0, big.shape[1]), rng.uniform(0, big.shape[0]), rng.uniform(10, 60)
    col = rng.uniform(40, 220, 3); m = ((xx - cx) ** 2 + (yy - cy) ** 2) < r * r; big[m] = big[m] * .3 + col * .7
big += (np.sin(xx / 7.0) * np.cos(yy / 9.0))[..., None] * 18 + 90
big = np.clip(big, 0, 255)
def frames(ball):
    for i in range(N):
        ox = i * PAN; o0 = int(ox); fr = ox - o0; f = (big[20:20 + H, o0:o0 + W] * (1 - fr) + big[20:20 + H, o0 + 1:o0 + 1 + W] * fr).copy()
        if ball:
            bx, by = 80 + i * SPEED, 180 + 40 * np.sin(i / 10); m = ((xx[:H, :W] - bx) ** 2 + (yy[:H, :W] - by) ** 2) < RAD ** 2; f[m] = [210, 30, 40]
        if NOISE: f = f + rng2.normal(0, NOISE, f.shape)
        yield np.clip(f, 0, 255).astype(np.uint8)
import os
PAN, SPEED, RAD, NOISE, LOSSY = float(os.environ.get('PAN', 1.5)), float(os.environ.get('SPEED', 5)), float(os.environ.get('RAD', 30)), float(os.environ.get('NOISE', 0)), os.environ.get('LOSSY')
TAG = os.environ.get('TAG', '')
for name, ball in [(f'takeout{TAG}.webm', True), (f'takeout{TAG}-clean.webm', False)]:
    rng2 = np.random.default_rng(9)
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-c:v', 'libvpx-vp9', *(['-crf', '30', '-b:v', '0', '-pix_fmt', 'yuv420p'] if LOSSY else ['-lossless', '1', '-pix_fmt', 'yuv444p']), sys.argv[1] + '/' + name], stdin=subprocess.PIPE)
    for f in frames(ball): p.stdin.write(f.tobytes())
    p.stdin.close(); p.wait()
print('ok')
