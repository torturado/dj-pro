# Audio engineering

## Prepare and mix

- Keep the best source available and work in floating point through the premaster. Decode on a common clock, preserve head samples, and check codec delay. Minimize lossy generations.
- Match comparable active grooves first. Set per-track trims, then adjust the overlap. Preserve the difference between a break and a chorus. Compare bass, drums, and vocal presence alongside loudness readings.
- Give the sub one owner. Use mids to bring a voice or chord forward and highs to foreshadow the next rhythm. Check for resonance and gaps. A short ramp may preserve a kick better than a long overlap between two differently phased subs.
- Inspect clip boundaries and loop seams at sample scale. Compare endpoints, slope, and continuity. Use short joins with attack handles, place repeats from absolute positions, and check later iterations.
- Check polarity and latency on parallel paths. Reverb and delay take up space after the source closes. Filter the send and mark where the repeats should become inaudible.

## Stereo

Compute mid M = (L+R)/2 and side S = (L−R)/2. Measure mono change as `20 log10(RMS(M)/RMS(stereo))` using the RMS of all channel samples as the denominator. Check correlation in one- or two-second windows and by frequency band. Compare with the sources. A wide pad may lose level while keeping its function. Protect the kick, bass, and lead vocal on a mono system.

When a part disappears, check the source, inverted or delayed channels, and duplicates first. Reducing side alone leaves the mono sum unchanged. Recover missing center information from a sound source or correct a proven channel error. For excessive width, try reducing side in the specific phrase or high-passing side around 100–140 Hz. Match levels and compare. Keep treatment stable through a phrase. Check intentional panning before correcting persistent channel imbalance.

## Master

- A floating-point peak above 0 dBFS warrants checking the next stage. Lower the bus before limiting when attacks flatten or the groove pumps. Compare premaster and master at matched loudness. Choose gain for the destination.
- The exporter uses 4× oversampling and latency compensation. For MP3, try a −2 dB ceiling and measure the encoded result. A useful starting goal for general playback is at or below −1 dBTP unless the brief says otherwise. Lower the ceiling and re-encode from the premaster if codec peaks exceed the target.
- Check integrated LUFS, LRA, true peak, decoded length, channel count, and chapters. Compare the last second with the planned cadence and tail. Check high-frequency continuity and silence. Report limiting source quality separately from output format.
