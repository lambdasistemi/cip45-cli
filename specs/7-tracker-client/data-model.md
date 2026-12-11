# Data

Configuration: tracker list (default Veridian's two), info hash (20 bytes), peer id (20 bytes), offer bound per announce
(default 5), offer limit (default 50 s), per-tracker announce limit (default 15 s), reconnect backoff bounds, WebRTC configuration.

Results, each reported to the caller: "a tracker answered" (at most once), "no tracker answered" (at most once, never
after "a tracker answered"), "channel open" with the data channel (the first one).

Invariants: live offers never exceed the bound; every offer is answered at most once; an answer for an unknown or expired
offer opens nothing; on stop, no tracker connection or peer connection remains except the channel handed over.
