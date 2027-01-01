# Phone body motion capture

Film one person from head to toe using a stationary, level camera. Keep hands,
elbows, knees and shoes visible; don't mirror the clip. Use good illumination and
a contrasting background. Save a local MOV or MP4, 0.2–30 seconds. The body is
estimated from one camera, not reconstructed with studio motion-capture accuracy.

On macOS 14 or later, from a Riptide source checkout with Xcode command-line tools:

```sh
xcrun swiftc -O -target "$(uname -m)-apple-macos14.0" macos/BodyCapture.swift -o /tmp/riptide-body-capture -framework Vision -framework AVFoundation
/tmp/riptide-body-capture "$HOME/Movies/take.mov" "$HOME/Movies/take.json"
```

The tool extracts 12 samples per second via Apple's local Vision body pose
request. It does not send your clip anywhere or save frames. Only the chosen
landmark file is written. Vision 3D doesn't report a per-joint confidence, so
missing points are omitted rather than inventing confidence. Keep the JSON itself
private if the filmed motion is sensitive. Native extraction is currently an
optional source-checkout tool, not a live camera or an in-app video importer.

In Riptide, select a rigged humanoid prop in the scene editor at the desired
start time. A standard named skeleton such as Mixamo is needed; the character
must face +Z in its rest pose. Disable any imported model animation clip first.
Under Motion capture, choose the JSON, review the key count and detection
summary, then Apply motion. Try sample exercises the same path without using a
recording. Existing pose keys require explicit replacement approval. Undo
restores them. Scrub the timeline and adjust individual turns under Pose.
Extend your scene duration before applying a take that doesn't fit.

Portable interchange: JSON root `{"version":1,"space":"x-right-y-up-z-toward-camera","frames":[...]}`.
Each frame contains `t` in seconds (0–30, strictly increasing by at least 1ms)
and `points` with values `[x,y,z]` or `[x,y,z,confidence]` (0–1), meters relative
to the root; X right in the unmirrored camera image, Y up, Z toward camera.
Use root, centerShoulder, centerHead, left/right Shoulder/Elbow/Wrist/Hip/Knee/Ankle.
Maximum 512 frames and 2 MiB. Omitted or confidence below 0.5 limbs hold the
last usable direction. A fully empty frame holds the preceding pose; leading
empty frames are skipped. This stage transfers limb direction and approximate
torso lean only. There is no root travel, face or finger capture, twist recovery,
foot contact solver, multi-person tracking or camera motion compensation.
