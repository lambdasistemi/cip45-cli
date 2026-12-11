# Functions

Signatures are chosen by the first writer and recorded here by the pull request:

- start the client with a configuration and a result handler, inside a scope that stops it on exit;
- encode and decode a 20-byte id to and from its one-code-point-per-byte text.

The library exposes `withClient :: Runtime -> Config -> (Result -> IO ()) -> (Client -> IO a) -> IO a`.
The supplied runtime outlives the client so a winning peer and channel can remain usable after
`stopClient :: Client -> IO ()`. The client also exposes a per-tracker snapshot of outstanding
offer identifiers and peers. Durations in the configuration are microseconds.

The wire boundary uses `mkId20 :: ByteString -> Maybe Id20`, `encodeId :: Id20 -> Text`
and `decodeId :: Text -> Maybe Id20`.
