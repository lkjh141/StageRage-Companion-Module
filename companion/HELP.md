## StageRage

Controls StageRage Bridges on the local network. Each connection talks to one Bridge and uses its own key, made and revoked in that Bridge's window.

Status: first version for the Crew Control, Timecode and Light Music Bridges. The Video Bridge follows.

### Connecting

1. In the Bridge window turn on the control API and make a key for this module (its name, what it may do, how long it lasts). The key is shown once.
2. Choose the Bridge here, enter its address and paste the key. The port can stay 0.
3. A Bridge on another computer needs _Secure connection_ and the Bridge's certificate authority. This computer needs neither.

### GO and arm

Show-running actions are two steps. Press the **Arm** button, then **GO** within a few seconds (Crew Control and Timecode 5 s; Light Music: confirm after a one second hold, within 8 s). The button turns red while armed. If the Bridge refuses (the key lacks the permission, the show lock is on, the output is not allowed to arm from here) the reason is in the module log.

Safety: GO, output arm and similar actions only work when the Bridge owner has allowed them for this key. Blackout, disarm and master down always work. This module can never start a network video sender.
