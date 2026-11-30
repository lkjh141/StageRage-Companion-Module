## StageRage

Controls StageRage Bridges on the local network. Each connection talks to one Bridge and uses its own key, made and revoked in that Bridge's window.

Status: early development. The connection checks its settings; actions, feedbacks and variables for each Bridge follow.

Safety: GO, output arm and similar actions only work when the Bridge owner has allowed them for this key. Blackout, disarm and master down always work. This module can never start a network video sender.
