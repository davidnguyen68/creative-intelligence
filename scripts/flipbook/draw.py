"""One picture of one character: a studio drawing with its parts turned, and the pictures between two drawings."""
import math

import cv2
import numpy as np

from face import compose

S = .6                              # canvas pixels per drawing pixel
CW, CH, FX, FY = 2200, 2000, 1100, 1860   # the canvas, and where the feet stand, in drawing pixels


def ss(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


class Drawing:
    def __init__(self, pose, path):
        self.P = P = pose
        self.a = compose(path.parent, P['face']) if 'face' in P else cv2.imread(str(path), -1)
        if self.a is None:
            raise FileNotFoundError(path)
        H, W = self.a.shape[:2]
        self.eyes = [self.eye(*e) for e in P['eye']] if P.get('eye') else []
        g = 4
        y, x = np.mgrid[0:H:g, 0:W:g].astype(np.float32)
        self.w, self.j, self.gx, self.gy, self.g = {}, {}, x, y, g
        self.cuts, self.body = [], np.ones((H, W), np.float32)
        for nm, (poly, (ax, ay), (bx, by), soon) in P.get('cut', {}).items():
            m = np.zeros((H, W), np.uint8)
            for outline in (poly if isinstance(poly[0], list) else [poly]):
                cv2.fillPoly(m, [np.array(outline, np.int32)], 255, cv2.LINE_AA)
            m = m.astype(np.float32) / 255
            L = math.hypot(bx - ax, by - ay)
            w = ss(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L / (L * soon) + .12)
            self.cuts.append((nm, m, w, (ax, ay)))
            self.body = self.body * (1 - m)
        for nm, t in P['turn'].items():
            if t[0] == 'x':
                w, j = ss((x - t[1]) / (t[2] - t[1])), t[3]
            elif t[0] == 'y':
                w, j = ss((y - t[1]) / (t[2] - t[1])), t[3]
            elif t[0] == 'o':
                w, j = 1 - ss((np.hypot(x - t[1][0], y - t[1][1]) / t[2] - .55) / .45), t[3]
            elif t[2] == 0:
                continue
            else:  # an ear: full at the tip, nothing at its root
                (ax, ay), (bx, by), R, _ = t
                L = math.hypot(bx - ax, by - ay)
                u = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L
                v = np.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / L
                w = ss((u - 12) / (L * .6)) * (1 - ss((v - R * .6) / 45)) * (1 - ss((u - L * 1.15) / 50))
                j = (ax, ay)
            self.w[nm], self.j[nm] = w, j

    def eye(self, box, seeds, px, py, r):
        x0, y0, x1, y1 = box
        c = self.a[y0:y1, x0:x1].astype(np.float32)
        lo = c[:, :, :3].min(2)
        wh = (lo > 200).astype(np.uint8)
        _, l = cv2.connectedComponents(wh, connectivity=4)
        m = np.zeros_like(wh)
        for X, Y in seeds:
            q = np.argwhere(wh)
            i = q[np.hypot(q[:, 0] - Y + y0, q[:, 1] - X + x0).argmin()]
            m[l == l[i[0], i[1]]] = 1
        hull = np.zeros_like(wh)
        cv2.fillConvexPoly(hull, cv2.convexHull(np.argwhere(m)[:, ::-1].astype(np.int32)), 1)
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        disc = np.clip(r + .5 - np.hypot(xx - px, yy - py), 0, 1)
        hs = np.clip(cv2.GaussianBlur(cv2.dilate(hull, np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), 1.), 0, 1)
        empty = c.copy()
        wht = np.median(c[m > 0][:, :3], 0)
        empty[:, :, :3] = c[:, :, :3] * (1 - hs[..., None]) + wht * hs[..., None]
        # skin: the same place with no eye at all
        ring = cv2.dilate(hull, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (47, 47)))  # eye with its line and the light edge around it
        ink = (c[:, :, :3].max(2) < 190).astype(np.uint8)
        _, il = cv2.connectedComponents(ink, connectivity=8)
        near = cv2.dilate(hull, np.ones((9, 9), np.uint8))
        own = np.isin(il, [i for i in np.unique(il[(near > 0) & (ink > 0)]) if i])
        e7 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19))
        e5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
        sizes = np.bincount(il.ravel())
        own = own | ((sizes[il] < 90) & (ink > 0))
        ring = (ring | cv2.dilate(own.astype(np.uint8), e7)) & (1 - cv2.dilate((ink * (1 - own)).astype(np.uint8), e5))
        p = 40
        big = self.a[y0 - p:y1 + p, x0 - p:x1 + p, :3].copy()
        M = np.pad(ring, p)
        hole = np.maximum(M, cv2.dilate((big.max(2) < 200).astype(np.uint8), e5)).astype(np.float32)
        sk = cv2.inpaint(cv2.resize(big, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA),
                         (cv2.resize(hole, None, fx=.25, fy=.25) > .01).astype(np.uint8), 5, cv2.INPAINT_TELEA)
        sk = cv2.GaussianBlur(cv2.resize(sk, (big.shape[1], big.shape[0]), interpolation=cv2.INTER_CUBIC), (0, 0), 6)[p:-p, p:-p].astype(np.float32)
        rs = np.clip(cv2.GaussianBlur(ring.astype(np.float32), (0, 0), 2), 0, 1)
        skin = c.copy()
        skin[:, :, :3] = c[:, :, :3] * (1 - rs[..., None]) + sk * rs[..., None]
        pts = np.argwhere(hull)[:, ::-1]
        a, b = pts[pts[:, 0].argmin()], pts[pts[:, 0].argmax()]
        mid = a[1] + (b[1] - a[1]) * (xx - x0 - a[0]) / max(1, b[0] - a[0])
        line = np.clip((215 - c[:, :, :3].max(2)) / 150, 0, 1) * (1 - hull) * ring * ss((yy - y0 - mid + 4) / 6)
        return dict(box=box, c=c, hs=hs, disc=disc, empty=empty, skin=skin, line=line, rs=rs, bot=int(pts[:, 1].max()) + 8)

    @staticmethod
    def flat(L, b):
        k = .55
        q = cv2.warpAffine(L, np.float32([[1, 0, 0], [0, k, b * (1 - k) - 22]]), L.shape[::-1], flags=cv2.INTER_AREA)
        return np.maximum(q, np.maximum(np.roll(q, 3, 0), np.roll(q, -3, 0)))

    def face(self, look, lid):  # look: how far the pupils move from where the studio drew them; lid: 0 open, 1 half, 2 shut
        if not self.eyes or (lid == 0 and not any(look)):
            return self.a
        o = self.a.copy()
        for i, e in enumerate(self.eyes):
            x0, y0, x1, y1 = e['box']
            c = e['c']
            sz = (x1 - x0, y1 - y0)
            dx, dy = look[:2] if i == 0 or len(look) < 4 else look[2:4]
            if lid >= 1.35:
                L = e['line']
                L = (self.flat(L, e['bot']) if self.P.get('flat_lid') else L)[..., None]
                v = e['skin'].copy()
                v[:, :, :3] = v[:, :, :3] * (1 - L) + 12 * L
            else:
                v = c
                if dx or dy:
                    T = np.float32([[1, 0, dx], [0, 1, dy]])
                    q = cv2.warpAffine(c, T, sz, borderMode=cv2.BORDER_REPLICATE)
                    al = (cv2.warpAffine(e['disc'], T, sz) * e['hs'])[..., None]
                    v = e['empty'].copy()
                    v[:, :, :3] = v[:, :, :3] * (1 - al) + q[:, :, :3] * al
                if lid > 0:
                    k = 1 - .5 * lid
                    T = np.float32([[1, 0, 0], [0, k, e['bot'] * (1 - k)]])
                    q = cv2.warpAffine(v, T, sz, flags=cv2.INTER_AREA)
                    al = cv2.warpAffine(np.clip(e['hs'] + np.clip((215 - c[:, :, :3].max(2)) / 150, 0, 1) * e['rs'], 0, 1), T, sz)[..., None]
                    v = e['skin'].copy()
                    v[:, :, :3] = v[:, :, :3] * (1 - al) + q[:, :, :3] * al
            o[y0:y1, x0:x1] = np.clip(v, 0, 255)
        return o

    def draw(self, p):
        """p: x, up, sq (4% at most), lean (whole drawing, about its feet), look, lid, jaw, and one angle for each part."""
        P = self.P
        a = self.face(p.get('look', (0, 0)), p.get('lid', 0)).astype(np.float32)
        a[:, :, :3] *= a[:, :, 3:] / 255
        k = P['k'] * S
        f = -1 if P.get('flip') else 1
        DX = np.zeros_like(self.gx)
        DY = np.zeros_like(DX)

        def turn(w, j, an):
            nonlocal DX, DY
            q = an * w
            X, Y = self.gx + DX - j[0], self.gy + DY - j[1]
            co, si = np.cos(q), np.sin(q)
            DX = DX + co * X - si * Y - X
            DY = DY + si * X + co * Y - Y

        sq = p.get('sq', 0)
        sy, sx = 1 + sq, 1 - .5 * sq
        r = p.get('lean', 0)
        c, d = math.cos(r), math.sin(r)
        W, H = int(CW * S), int(CH * S)
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        u = xx / S - FX - p.get('x', 0)
        v = yy / S - FY + p.get('up', 0)
        uu, vv = c * u + d * v, -d * u + c * v
        X0 = uu / (f * sx * P['k']) + P['cx']
        Y0 = vv / (sy * P['k']) + P['foot']

        def put(img):  # one clean resize, then parts and place in a single step
            small = cv2.resize(img, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
            X, Y = X0, Y0
            if np.any(DX) or np.any(DY):
                A, B = X, Y
                for _ in range(12):
                    A, B = (X - cv2.remap(DX, A / self.g, B / self.g, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE),
                            Y - cv2.remap(DY, A / self.g, B / self.g, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE))
                X, Y = A, B
            return np.clip(cv2.remap(small, X * k + .5 * k - .5, Y * k + .5 * k - .5, cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT), 0, 255)

        o = None
        moved = [q for q in self.cuts if p.get(q[0])]  # a piece that rests stays on the drawing
        for nm, m, w, j in moved:
            DX[:] = 0
            DY[:] = 0
            turn(w, j, p[nm])
            q = put(a * m[..., None])
            o = q if o is None else q + o * (1 - q[:, :, 3:] / 255)
        DX[:] = 0
        DY[:] = 0
        for nm in sorted(self.w, key=lambda n: n == 'head'):
            if p.get(nm):
                turn(self.w[nm], self.j[nm], p[nm])
        if p.get('jaw') and 'mouth' in P:
            y0, y1, x0, x1 = P['mouth']
            my = ss((self.gy - y0) / (y1 - y0)) * (1 - ss((self.gy - y1 - 10) / 70))
            mx = 1 - ss((np.abs(self.gx - (x0 + x1) / 2) - (x1 - x0) / 2) / 50)
            DY = DY + p['jaw'] * my * mx
        b = a
        for q in moved:
            b = b * (1 - q[1][..., None])
        b = put(b)
        o = b if o is None else b + o * (1 - b[:, :, 3:] / 255)
        al = np.clip(o[:, :, 3:], 0, 255)
        o = np.where(al > .5, np.clip(o[:, :, :3] * 255 / np.maximum(al, 1), 0, 255), 0)
        return np.concatenate([o, al], 2).astype(np.uint8)


# In-between pictures: matching points on two drawings say where each part goes.

def marks(P, p):  # where the points stand in the picture, by the same steps as Drawing.draw
    f = -1 if P.get('flip') else 1
    sq = p.get('sq', 0)
    q = np.float64(P['match'])
    u = (q[:, 0] - P['cx']) * f * (1 - .5 * sq) * P['k']
    v = (q[:, 1] - P['foot']) * (1 + sq) * P['k']
    r = p.get('lean', 0)
    c, d = math.cos(r), math.sin(r)
    return np.stack([(c * u - d * v + FX + p.get('x', 0)) * S, (d * u + c * v + FY - p.get('up', 0)) * S], 1)


def _U(r2):
    return r2 * np.log(r2 + 1e-9)


def bend(img, a, b, k, g=8, soft=900):
    """Show img (points a) with its points moved by k of the way to b; smooth everywhere."""
    m = a + (b - a) * k
    n = len(m)
    K = _U(((m[:, None] - m[None]) ** 2).sum(2)) + np.eye(n) * soft
    Q = np.hstack([np.ones((n, 1)), m])
    L = np.block([[K, Q], [Q.T, np.zeros((3, 3))]])
    w = np.linalg.solve(L, np.vstack([a - m, np.zeros((3, 2))]))
    H, W = img.shape[:2]
    y, x = np.mgrid[0:H + g:g, 0:W + g:g].astype(np.float64)
    z = np.stack([x.ravel(), y.ravel()], 1)
    d = _U(((z[:, None] - m[None]) ** 2).sum(2)) @ w[:n] + np.hstack([np.ones((len(z), 1)), z]) @ w[n:]
    d = d.reshape(*x.shape, 2).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    D = cv2.remap(d, xx / g, yy / g, cv2.INTER_LINEAR)
    o = img.astype(np.float32)
    o[:, :, :3] *= o[:, :, 3:] / 255
    o = np.clip(cv2.remap(o, xx + D[:, :, 0], yy + D[:, :, 1], cv2.INTER_CUBIC), 0, 255)
    al = o[:, :, 3:]
    return np.concatenate([np.where(al > .5, np.clip(o[:, :, :3] * 255 / np.maximum(al, 1), 0, 255), 0), al], 2).astype(np.uint8)


def bend_within(img, a, b, k, most, parts):
    """bend, going only as far as keeps height and width within `most` of img's and the picture whole, in at most
    `parts` pieces. Returns the picture and how much it grew or shrank."""
    w0, h0 = box(img)
    while True:
        out = bend(img, a, b, k)
        w, h = box(out)
        grow = float(max(abs(w / w0 - 1), abs(h / h0 - 1)))
        if k <= 0 or (grow <= most and pieces(out) <= parts and not cut_off(out)):
            return out, grow
        k = max(0, math.ceil(k * 50 - 1e-6) - 1) / 50  # the next fiftieth down, so neighbouring pictures stop at the same one


def pieces(img):
    """How many separate pieces a picture is in (specks under 60 pixels do not count)."""
    _, _, stats, _ = cv2.connectedComponentsWithStats((img[:, :, 3] > 128).astype(np.uint8), connectivity=8)
    return int((stats[1:, cv2.CC_STAT_AREA] > 60).sum())


def cut_off(img):
    """Whether the picture runs into the edge of its canvas, which would show as a straight cut."""
    a = img[:, :, 3]
    return bool(max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max()) > 128)


def box(img):
    ys, xs = np.nonzero(img[:, :, 3] > 128)
    return (xs.max() - xs.min() + 1, ys.max() - ys.min() + 1) if len(xs) else (0, 0)
