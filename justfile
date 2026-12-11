default:
    just --list

build:
    nix run .#build

tests:
    nix run .#tests

format:
    nix run .#format

hlint:
    nix run .#hlint

ci: build format hlint tests
