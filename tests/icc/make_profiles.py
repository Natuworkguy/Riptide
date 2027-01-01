# Makes two made-up CMYK press profiles to test colour profile reading against a standard colour engine: one version 2 with 16-bit
# tables (mft2), one version 4 with curve, table and matrix chains (mAB, mBA). The inks follow a simple made-up model.
import struct, sys, numpy as np
D50 = np.array([0.9642, 1.0, 0.8249])
def s15(v): return struct.pack('>i', int(round(v * 65536)))
def lab_from_xyz(X):
    f = lambda t: np.where(t > 216/24389, np.cbrt(t), (24389/27*t + 16)/116)
    fx, fy, fz = f(X[...,0]/D50[0]), f(X[...,1]/D50[1]), f(X[...,2]/D50[2])
    return np.stack([116*fy-16, 500*(fx-fy), 200*(fy-fz)], -1)
def xyz_from_lab(L):
    fy = (L[...,0]+16)/116; fx = fy + L[...,1]/500; fz = fy - L[...,2]/200
    fi = lambda t: np.where(t > 6/29, t**3, 3*(6/29)**2*(t-4/29))
    return np.stack([D50[0]*fi(fx), D50[1]*fi(fy), D50[2]*fi(fz)], -1)
RX = np.array([[0.4360747,0.3850649,0.1430804],[0.2225045,0.7168786,0.0606169],[0.0139322,0.0971045,0.7141733]])
def ink_lab(c, m, y, k):
    g = lambda v: v + 0.6*v*(1-v)*0.5   # dot gain, about 15% at the middle
    c, m, y, k = g(c), g(m), g(y), g(k)
    r = (1-.97*c)*(1-.12*m)*(1-.02*y)*(1-.93*k); gg = (1-.30*c)*(1-.94*m)*(1-.06*y)*(1-.93*k); b = (1-.08*c)*(1-.30*m)*(1-.90*y)*(1-.93*k)
    lin = np.stack([r, gg, b], -1) * 0.92 + 0.02     # paper a little dull, ink never quite black
    return lab_from_xyz(lin @ RX.T)
def lab_ink(L):
    # a made-up separation: screen-like colour, grey replaced by black from mid-tones
    X = xyz_from_lab(L); XR = np.linalg.inv(RX); lin = np.clip(X @ XR.T, 0, 1)
    cmy = 1 - np.clip((lin - 0.02)/0.92, 0, 1) ** (1/1.6)
    k = np.clip((cmy.min(-1) - 0.25) / 0.75, 0, 1) ** 1.2 * 0.9
    cmy = np.clip((cmy - k[...,None]) / np.maximum(1e-6, 1 - k[...,None]), 0, 1)
    return np.concatenate([cmy, k[...,None]], -1)
def lab_ink_inverse(L, rel_paper=None):
    # the real inverse of the inks: black from how dark the colour is, then cyan, magenta and yellow found by Newton's
    # method so the inks print the colour asked for (or as near as they can)
    L = np.asarray(L, float); k = np.clip((62 - L[:,0]) / 62, 0, 1) ** 1.6 * 0.85
    X = xyz_from_lab(L); XR = np.linalg.inv(RX); lin = np.clip(X @ XR.T, 0, 1); cmy = np.clip(1 - lin ** (1/2.2), 0, 1)
    def f(c):
        lab = ink_lab(c[:,0], c[:,1], c[:,2], k)
        return lab if rel_paper is None else lab_from_xyz(xyz_from_lab(lab) * D50 / rel_paper)
    for _ in range(30):
        F = f(cmy) - L; J = np.zeros((len(L), 3, 3)); h = 1e-4
        for j in range(3): d = cmy.copy(); d[:, j] += h; J[:, :, j] = (f(d) - f(cmy)) / h
        step = np.linalg.solve(J + np.eye(3) * 1e-3, F[..., None])[..., 0]
        cmy = np.clip(cmy - np.clip(step, -0.2, 0.2), 0, 1)
    return np.concatenate([cmy, k[:, None]], -1)
def grid(n, d): ax = np.linspace(0, 1, n); return np.stack(np.meshgrid(*([ax]*d), indexing='ij'), -1).reshape(-1, d)
def lab_v2(x): return np.stack([x[:,0]*65535/65280*100, x[:,1]*65535/256-128, x[:,2]*65535/256-128], -1)
def to_v2(L): return np.clip(np.stack([L[:,0]*65280/100/65535, (L[:,1]+128)*256/65535, (L[:,2]+128)*256/65535], -1), 0, 1)
def lab_v4(x): return np.stack([x[:,0]*100, x[:,1]*255-128, x[:,2]*255-128], -1)
def to_v4(L): return np.clip(np.stack([L[:,0]/100, (L[:,1]+128)/255, (L[:,2]+128)/255], -1), 0, 1)
u16 = lambda a: np.round(np.clip(a, 0, 1) * 65535).astype('>u2').tobytes()
def mft2(inc, outc, g, clut, n_in=2, n_out=2):
    ident = b''.join(s15(v) for v in [1,0,0,0,1,0,0,0,1])
    tab = lambda ch, n: u16(np.tile(np.linspace(0, 1, n), ch))
    return b'mft2' + b'\0'*4 + bytes([inc, outc, g, 0]) + ident + struct.pack('>HH', n_in, n_out) + tab(inc, n_in) + u16(clut.reshape(-1)) + tab(outc, n_out)
def pad4(b): return b + b'\0' * (-len(b) % 4)
def curv_gamma(g): return pad4(b'curv' + b'\0'*4 + struct.pack('>I', 1) + struct.pack('>H', int(round(g*256))))
def curv_table(T): return pad4(b'curv' + b'\0'*4 + struct.pack('>I', len(T)) + u16(np.asarray(T)))
def para(g): return pad4(b'para' + b'\0'*4 + struct.pack('>HH', 0, 0) + s15(g))
def mAB(kind, inc, outc, g, clut, A, M, B, mat):
    # header, then B, matrix, M, CLUT, A, each where its offset says
    body = b''; offs = {}
    def add(name, data):
        nonlocal body; offs[name] = 32 + len(body); body += pad4(data)
    add('B', b''.join(B))
    if mat is not None: add('X', b''.join(s15(v) for v in mat))
    if M is not None: add('M', b''.join(M))
    cl = bytes([g]*inc + [0]*(16-inc)) + bytes([2, 0, 0, 0]) + u16(clut.reshape(-1)); add('C', cl)
    add('A', b''.join(A))
    return (kind + b'\0'*4 + bytes([inc, outc, 0, 0]) + struct.pack('>IIIII', offs['B'], offs.get('X', 0), offs.get('M', 0), offs['C'], offs['A'])) + body
def desc2(s): a = s.encode() + b'\0'; return b'desc' + b'\0'*4 + struct.pack('>I', len(a)) + a + b'\0'*4 + b'\0'*4 + b'\0'*2 + b'\0' + b'\0'*67
def mluc(s): t = s.encode('utf-16-be'); return b'mluc' + b'\0'*4 + struct.pack('>II', 1, 12) + b'enUS' + struct.pack('>II', len(t), 28) + t
def xyzt(v): return b'XYZ ' + b'\0'*4 + b''.join(s15(x) for x in v)
def profile(tags, version):
    hdr = bytearray(128); n = len(tags); table = struct.pack('>I', n); data = b''; off = 128 + 4 + 12*n
    entries = []
    for sig, body in tags:
        body = pad4(body); entries.append((sig, off + len(data), len(body))); data += body
    for sig, o, l in entries: table += sig + struct.pack('>II', o, l)
    total = 128 + len(table) + len(data)
    struct.pack_into('>I', hdr, 0, total); hdr[4:8] = b'none'; struct.pack_into('>I', hdr, 8, version); hdr[12:16] = b'prtr'; hdr[16:20] = b'CMYK'; hdr[20:24] = b'Lab '
    hdr[36:40] = b'acsp'; struct.pack_into('>iii', hdr, 68, *[int(round(v*65536)) for v in D50])
    return bytes(hdr) + table + data
g4 = grid(9, 4); A2B_v2 = to_v2(ink_lab(*g4.T)); g3 = grid(17, 3)
# media-relative tables (intent 1): the paper put on white, and back before separating
PAPER = xyz_from_lab(ink_lab(*np.zeros((4, 1))))[0]
rel = lambda L: lab_from_xyz(xyz_from_lab(L) * D50 / PAPER)
unrel = lambda L: lab_from_xyz(xyz_from_lab(L) * PAPER / D50)
A2B1_v2 = to_v2(rel(ink_lab(*g4.T))); B2A1_v2 = lab_ink_inverse(lab_v2(g3), PAPER)
A2B1_v4 = to_v4(rel(ink_lab(*g4.T))); B2A1_v4 = lab_ink_inverse(lab_v4(g3), PAPER)
B2A_v2 = lab_ink(lab_v2(g3)); B2A_v4 = lab_ink(lab_v4(g3)); A2B_v4 = to_v4(ink_lab(*g4.T))
v2 = profile([(b'desc', desc2('Made-up press, version 2')), (b'wtpt', xyzt(PAPER)), (b'cprt', b'text' + b'\0'*4 + b'none\0'),
  (b'A2B0', mft2(4, 3, 9, A2B_v2)), (b'A2B1', mft2(4, 3, 9, A2B1_v2)), (b'B2A0', mft2(3, 4, 17, B2A_v2)), (b'B2A1', mft2(3, 4, 17, B2A1_v2))], 0x02100000)
# version 4: device side curves with gammas (so the table sees curved inks), PCS side plain
A4 = [curv_gamma(1.0)]*4; B3 = [para(1.0)]*3
A2B4 = mAB(b'mAB ', 4, 3, 9, A2B1_v4, A4, None, B3, None)
B2A4 = mAB(b'mBA ', 3, 4, 17, B2A1_v4, [curv_table(np.linspace(0, 1, 256) ** 1.0)]*4, None, B3, None)
v4 = profile([(b'desc', mluc('Made-up press, version 4')), (b'wtpt', xyzt(D50)), (b'cprt', mluc('none')),
  (b'A2B0', A2B4), (b'A2B1', A2B4), (b'B2A0', B2A4), (b'B2A1', B2A4)], 0x04200000)
open(sys.argv[1] + '/press2.icc', 'wb').write(v2); open(sys.argv[1] + '/press4.icc', 'wb').write(v4)
print(len(v2), len(v4))
