# StageRage Companion Module

Bitfocus Companion module (and the Stream Deck route through Companion) for StageRage: the Crew Control, Video, Timecode and Light Music Bridges, Show Caller, clocks, the Sound Meter and dashboards. Local network only; each Bridge pairs with its own revocable key.

Status: first working version (0.1.0) for **three Bridges**: Crew Control, Timecode and Light Music. The Video Bridge joins when its control API moves to the same scoped keys (plan S35); web-only tools (dashboards, clocks, the Sound Meter) need the read path of plan S39. Not yet tried against a real Companion, a real Stream Deck or a real Bridge: it is tested against mock Bridges that follow each Bridge's documented control API. See `docs/owner-decisions.md` and `docs/research-2026-11-30.md`.

## What it does

One connection talks to one Bridge, with its own key made and revoked in that Bridge's window.

| Bridge       | Port  | Actions                                                                                                  | Feedbacks and variables                                                         |
| ------------ | ----- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Crew Control | 57521 | alert, status, message, macro trigger, arm, GO, back, stand by, locate                                   | armed, call light, running; next cue, call light, mode                          |
| Timecode     | 57544 | stop, reset, rate, offset, outputs, arm start, arm locate, GO                                            | running, armed, show lock, output on; timecode, status, rate, offset, show lock |
| Light Music  | 57543 | blackout, disarm, master down, flash limit down, pause, stop, play, seek, live, arm request, arm confirm | armed, arm pending, blackout, live, playing; armed, master, mode, position      |

Every GO and arm is **two buttons** (arm, then GO within a few seconds); the button turns red while armed. The Bridge enforces the safeguards, never this module: the key's permissions, the show lock, the one-second hold to arm, the gap between GOs. Blackout, disarm and master down always work. **There is no action that raises the master or the flash limit, ends a blackout, chooses a source, a device or an address, or starts a network video sender.**

## Connecting

- **This computer:** plain HTTP, address `127.0.0.1` or `localhost`.
- **Another computer on the network:** HTTPS only. Tick _Secure connection_ and paste the Bridge's certificate authority (the same one a phone installs). Without it TLS refuses the connection.
- **The address must be local:** a private IPv4 address, a link-local or unique-local IPv6 address, `localhost`, or a name ending `.local`, `.lan`, `.internal` or `.home.arpa` (or with no dot). A public address or an ordinary domain name is refused before anything is sent, so a key never travels over the internet.

## Stream Deck

See `docs/stream-deck.md`: Companion with a Stream Deck, step by step.

## Development

`yarn install`, `yarn test` (35 tests, with mock Bridges), `yarn lint`, `yarn format:check`, `yarn check`, `yarn package`. The Bridge client is in `src/client/` and has no Companion import, so another program can reuse it. Each Bridge is plain data in `src/bridges/`.

Licence: MIT.
