# Phrasing

In 4/4, eight bars span 32 beats and last `32 × 60 / BPM` seconds. Check meter, pickups, triplets, extensions, and free-time breaks. Silence, a fill, or a voice can precede the first musical downbeat.

- Mark the intro, groove, verse, chorus, bridge, build, drop, break, and outro where present. Listen for chord changes, crashes, fills, and bass returns. `detect_phrases.py` suggests timbral changes between four-beat groups. Use [hierarchical phrasing and SongFormer](music-models.md#compare-phrases-with-sections) to see which changes coincide with a larger grouping or a new musical role. Verify the downbeat and arrangement independently. A one-off effect can trigger a peak.
- Decide what should land on the next one. Count backward 8, 16, or 32 bars as the recording calls for. Preserve the final word of A and the pickup of B, even when the clip has to start early.
- At 128 BPM, if B should drop at 02:00 following a 16-bar intro, the intro downbeat belongs at 01:30. If A sings through 01:56, choose a drum-only opening for B or hold its vocal until the answer. Start any pickup before 01:30 while keeping the downbeat fixed.
- Recount from eight bars before the crossing to eight bars after. A three-beat rest can prepare a return on the one. Check the source before filling it.
