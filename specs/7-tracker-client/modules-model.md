# Modules

| Module | Responsibility | Depends on |
|---|---|---|
| tracker client | announce, offers pool, answers, incoming offers, reannounce, reconnect, the three results | wire encoding, WebRTC binding |
| wire encoding | WebTorrent tracker messages as JSON; 20-byte ids as one code point per byte | none |
| test harness (test only) | local tracker process, reference peer process, failure injection | Node packages pinned by Nix |
