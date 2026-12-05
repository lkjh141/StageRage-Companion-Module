# StageRage Companion Module

**Run StageRage show control from Bitfocus Companion and a Stream Deck: one button per cue, alert or blackout, on the local network only.**

## About

StageRage is a venue-intelligence and touring-operations platform. Its desktop Bridges run on the show network: Crew Control (calls, cues and the
intercom), Timecode (a show clock and its outputs) and Light Music (cue lists played to Art-Net and sACN). This module is the
[Bitfocus Companion](https://bitfocus.io/companion) connection for those Bridges. With it, a Companion page or an Elgato Stream Deck can:

- send a call or a cue,
- start and locate timecode,
- black out the lights,
- show live state on the buttons: armed, running, the next cue, the timecode.

Each connection talks to one Bridge with a key made in that Bridge's own window. The key can be limited to certain actions, given an expiry
date and revoked at any time.

The module is a remote control and never the safety layer. The Bridge decides what a key may do and enforces the show lock, the hold to
arm and the gap between two GOs. The module only sends the request. Every action that runs a show takes two presses (arm, then GO). Some
things no action here can do:

- raise the master or the flash limit,
- end a blackout,
- choose a source, a device or an address,
- start a network video sender.

Blackout, disarm and master down always work.

**Status:** version 0.1.0, the first working version, for the Crew Control, Timecode and Light Music Bridges.

- The Video Bridge joins when its control API moves to the same scoped keys (StageRage plan S35).
- The web-only tools (dashboards, clocks, the Sound Meter) need the read path of plan S39.
- The module is tested against mock Bridges that follow each Bridge's documented control API (60 tests). It has not yet been tried with a
  real Companion, a real Stream Deck or a real Bridge.

See `docs/owner-decisions.md` and `docs/research-2026-11-30.md`.

## What it does

| Bridge       | Port  | Actions                                                                                                  | Feedbacks and variables                                                         |
| ------------ | ----- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Crew Control | 57521 | alert, status, message, macro trigger, arm, GO, back, stand by, locate                                   | armed, call light, running; next cue, call light, mode                          |
| Timecode     | 57544 | stop, reset, rate, offset, outputs, arm start, arm locate, GO                                            | running, armed, show lock, output on; timecode, status, rate, offset, show lock |
| Light Music  | 57543 | blackout, disarm, master down, flash limit down, pause, stop, play, seek, live, arm request, arm confirm | armed, arm pending, blackout, live, playing; armed, master, mode, position      |

Every GO and arm takes **two buttons**: arm, then GO within a few seconds. For Crew Control and Timecode that is 5 seconds. For Light Music,
you confirm after a one-second hold, within 8 seconds. The button turns red while armed. If the Bridge refuses (the key lacks the
permission, or the show lock is on), the reason is in the module log.

## Install

1. Download the `.tgz` package from this repository's **Releases**.
2. In Companion: _Modules > Import module package_, then choose the file.
3. Add a connection: search for **StageRage**, choose the Bridge, enter its address and paste the key. The port can stay 0, which uses the
   Bridge's default.

## Connecting

1. In the Bridge window, turn on the control API and make a key for this module: its name, what it may do and how long it lasts. The key
   is shown once.
2. **This computer:** plain HTTP to `127.0.0.1` or `localhost`.
3. **Another computer on the network:** HTTPS only. Tick _Secure connection_ and paste the Bridge's certificate authority, the same one a
   phone installs. Without it, TLS refuses the connection.
4. **The address must be local.** These are allowed:
   - a private IPv4 address,
   - a link-local or unique-local IPv6 address,
   - `localhost`,
   - a name ending `.local`, `.lan`, `.internal` or `.home.arpa`, or a name with no dot.

   A public address or an ordinary domain name is refused before anything is sent, so a key never travels over the internet.

## Stream Deck

See `docs/stream-deck.md` for setting up Companion with a Stream Deck, step by step.

## Security

- Keys are stored as Companion secrets and never appear in logs or error messages.
- The module follows no redirect, and it checks the address a name resolves to before connecting.
- Report a vulnerability privately: **Security > Report a vulnerability** on this repository (see `SECURITY.md`).

## Development

```sh
corepack enable
yarn install --immutable
yarn format:check && yarn lint && yarn test   # 60 tests against mock Bridges on loopback
yarn check                                    # Bitfocus's module check
yarn package                                  # builds the .tgz
```

- The Bridge client is in `src/client/` and imports nothing from Companion, so another program can reuse it.
- Each Bridge is plain data in `src/bridges/`.
- The rules for changes are in `AGENTS.md`, and CI is described in `docs/ci.md`.

## Licence

MIT. See `LICENSE`.
