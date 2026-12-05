# Companion with a Stream Deck

A guide for the person who wants StageRage buttons on an Elgato Stream Deck. The Stream Deck is a keyboard of buttons; **Bitfocus Companion** is the program that gives each button its job, and this module is what lets a Companion button talk to a StageRage Bridge.

**Not yet tried on real hardware.** The module is tested against mock Bridges; the Stream Deck check is the owner's step O34. If something here does not match what you see, trust Companion's own documentation for Companion and Elgato's for the Stream Deck, and tell us.

## What you need

- A Stream Deck (any model Companion supports) and a computer that runs Companion on the show network.
- The module installed in Companion: _Modules > Import module package_, choose the `.tgz` from this repository's Releases.
- A StageRage Bridge with its control API on (Crew Control, Timecode or Light Music), and a key for this module.

## Two ways to connect a Stream Deck

1. **Companion drives the Stream Deck directly (simplest).** Plug the Stream Deck into the computer that runs Companion and close Elgato's Stream Deck software (only one program may hold the device). Companion shows the device under _Surfaces_.
2. **Keep Elgato's software and use Elgato's plugin for Companion.** Install the Bitfocus Companion plugin from Elgato's store, and point it at the Companion computer. Use this when the Stream Deck software must stay for other jobs.

## Make the key (in the Bridge window)

1. Turn the control API on. The Bridge listens on this computer only until you switch on the network option.
2. Make a key for _Companion_: give it a name and only the permissions the buttons need (for example `read`, `safe` and `go` for a Timecode start button). Show-running permissions are separate and off unless you tick them. The key is shown **once**: copy it now.
3. For a Bridge on **another computer**: switch on the network option in the Bridge window (it needs the Bridge's certificate authority; the window shows how to copy it).

## Make the connection (in Companion)

_Connections > Add connection > StageRage._ Choose the Bridge, enter its address (a private address, `localhost`, or a `.local` name; a public address is refused), leave the port at 0, paste the key. For a Bridge on another computer tick **Secure connection** and paste the certificate authority. The connection turns green when the Bridge answers; a red one says why (wrong key, permission missing, Bridge off, certificate not trusted).

## Put buttons on the Stream Deck

_Buttons_ has presets for each Bridge. Drag one onto a Stream Deck key:

- **Timecode:** Stop, Arm start, GO, Clock (shows the time and turns green while running), Show lock.
- **Light Music:** Blackout, Disarm, Master to zero, Arm step 1, Arm step 2, Play, Stop.
- **Crew Control:** Arm, GO (shows the next cue), Back, Stand by.

**GO and arm are two keys.** Press **Arm**: the key turns red for a few seconds. Press **GO** inside that time. (Crew Control and Timecode: 5 seconds. Light Music: press the second key after one second, within 8 seconds.) A GO with nothing armed does nothing and says so in the log.

## What the buttons cannot do

Blackout, disarm and lowering the master always work. **No button can raise the master or the flash limit, end a blackout, choose a source, a device or an address, or start a network video sender.** The Bridge, not this module, keeps every safeguard: the key's permissions, the show lock, the hold to arm, the gap between GOs, and the activity log in the Bridge window (every press is a line with the key's name).

## If it does not work

| You see                                     | Meaning                                                                                  |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Red connection, "did not accept the key"    | The key was revoked, expired or mistyped: make a new one                                 |
| "This key is not allowed to do that"        | Give the key that permission in the Bridge window                                        |
| "The show lock is on"                       | Switch the show lock off in the Timecode Bridge window                                   |
| "certificate is not trusted"                | Paste the Bridge's certificate authority in the connection                               |
| "not on this computer or a private network" | Use the Bridge's private address or `.local` name; a key is never sent over the internet |

## A native Stream Deck plugin?

A native Elgato plugin (dials for master, countdown and timecode nudge) is possible later, reusing the client in `src/client/`. It is built only if the owner says yes.
