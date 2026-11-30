# Owner decisions

30 November 2026.

1. **Licence: MIT.** The module's own code is MIT, so it can be listed in the official Companion module store. A dependency under another licence needs a review before it is added.
2. **Show-running buttons: allowed.** Companion and Stream Deck buttons may trigger GO, back and standby on the running order and arm the Light Music output. The Bridge enforces the safeguards, not the module:
   - each of these has its own permission on the key, off until the Bridge owner allows it;
   - arm, then fire;
   - a minimum gap between GOs;
   - every use goes into the activity log.

   Blackout, disarm and master down always work. No key can raise the flash limit.

3. **Coverage: every tool where it is possible.** That means every Bridge, the dashboards, clocks and countdowns, the Sound Meter, tour day data, and anything else StageRage shows. Web-only tools need a local or signed-in read path first; each one is designed with the same key and permission model.
4. **Network video output: blocked.** No key may start a network video sender. This stays a choice made in the Bridge window.

The design and the list of places to connect are in `docs/research-2026-11-30.md`.
