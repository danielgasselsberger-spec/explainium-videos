"""Global camera motion per frame (median optical flow of a downscaled frame), cuts skipped:
share of time the frame is still, and jitter (frame-to-frame change of the motion vector)."""
import sys, cv2, numpy as np
cap = cv2.VideoCapture(sys.argv[1]); prev = None; vs = []
while True:
    ok, f = cap.read()
    if not ok: break
    g = cv2.cvtColor(cv2.resize(f, (180, 320)), cv2.COLOR_BGR2GRAY)
    if prev is not None:
        diff = np.abs(g.astype(float) - prev).mean()
        if diff > 40: vs.append(None)  # a cut
        else:
            fl = cv2.calcOpticalFlowFarneback(prev, g, None, 0.5, 3, 15, 3, 5, 1.2, 0)
            mag = np.linalg.norm(fl.reshape(-1, 2), axis=1)
            # camera motion: median flow plus zoom (spread of radial flow)
            m = np.median(fl.reshape(-1, 2), axis=0)
            vs.append((m[0], m[1], np.median(mag)))
    prev = g
v = [x for x in vs if x is not None]
mag = np.array([x[2] for x in v])
vec = np.array([[x[0], x[1]] for x in v])
jit = np.linalg.norm(np.diff(vec, axis=0), axis=1)
print(f"{sys.argv[1].split('/')[-2] if '/work/' in sys.argv[1] else sys.argv[1]}: still {np.mean(mag < 0.15)*100:.0f}% of frames, "
      f"motion median {np.median(mag):.2f} px/frame, jitter median {np.median(jit):.3f} p90 {np.percentile(jit,90):.3f}, jitter/motion {np.median(jit)/max(np.median(mag),1e-3):.2f}")
