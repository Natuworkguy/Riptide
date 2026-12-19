# Export a shot

Select a 3D World layer and put the playhead inside the shot you want. Open
**Export**, choose a video format or PNG sequence, then pick **Range → Current
shot**. The dialog shows the camera name and how many frames will be saved.
The downloaded file is named like `My film-shot-02.mp4`. With one visible world
you don't have to select it. If two worlds overlap, select the intended layer.

Before the first cut the world's default camera is used; after the last cut
the shot ends at the world's out-point (or the end of the project). With no
cuts, the active span of the world is one shot. Shots are exported from the
existing timeline, including overlays and mixed audio, on the same frame
grid as a full-timeline export. The next shot owns the frame at its cut.
