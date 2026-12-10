# cip45-cli

Open a CIP-45 link to a KERI wallet (Veridian today) from a terminal: show a QR code, let the user scan it with the wallet, and print the identity's identifier and OOBI address, or a signature over a text, as JSON.

## User stories

- Hand over an identity: a terminal program receives the identifier and its OOBI address after one scan, instead of a copied link.
- Sign a text: the wallet shows the text on its approval screen; after approval the program receives the signature made with the identifier's current key.
- Refuse: a refusal or a timeout is reported, and no signature is printed.

```mermaid
flowchart LR
  caller["Calling program"] -- "runs, reads JSON" --> cli["cip45-cli"]
  cli -- "QR code" --> person([Person])
  person -- "scans, approves" --> phone["Veridian"]
  cli <-- "encrypted channel" --> phone
```

## Status

Design phase. Nothing ships yet. The decisions are recorded in the documentation, under "Decisions".

Documentation: https://lambdasistemi.github.io/cip45-cli/

## Development

The documentation is checked and built with:

```sh
./tools/check-docs.sh
```

## License

Apache-2.0
