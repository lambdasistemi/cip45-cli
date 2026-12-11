# cip45-cli

Open a CIP-45 link to a KERI wallet (Veridian today) from a terminal: show a QR code, let the user scan it with the wallet, and print the identity's identifier and OOBI address, or a signature over a text, as JSON.

## Status

Accepted design; the implementation is in progress. Nothing ships yet: no program or library is released.

The behaviour of one run is stated as a Lean model in `lean/Link`, every guarantee of it proved, and the repository's constitution (`.specify/memory/constitution.md`) names that model as the authority the implementation conforms to. The decisions behind it, the guarantees and a simulator that plays the model are in the documentation.

Documentation: https://lambdasistemi.github.io/cip45-cli/

Play the link: https://lambdasistemi.github.io/cip45-cli/simulator/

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

## Development

The documentation is checked and built with:

```sh
./tools/check-docs.sh
```

## License

Apache-2.0
