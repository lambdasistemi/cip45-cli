{
  description = "CIP-45 WebTorrent tracker client";
  inputs.binding.url = "github:lambdasistemi/haskell-libdatachannel/82fae3bbec9624695dfdd85155e56a41e82458cd";

  outputs = { self, binding }:
    let
      system = "x86_64-linux";
      inherit (binding.inputs) haskellNix nixpkgs rtcPkgs;
      pkgs = import nixpkgs {
        inherit system;
        overlays = [ haskellNix.overlay (final: prev: {
          libjuice = final.callPackage (rtcPkgs + "/pkgs/by-name/li/libjuice/package.nix") {};
          datachannel = (final.callPackage (rtcPkgs + "/pkgs/by-name/li/libdatachannel/package.nix") {}).overrideAttrs (old: {
            buildInputs = final.lib.remove final.libnice old.buildInputs ++ [ final.libjuice ];
            cmakeFlags = final.lib.remove "-DUSE_NICE=ON" old.cmakeFlags ++ [ "-DUSE_NICE=OFF" ];
          });
        }) ];
      };
      nativeAddon = pkgs.fetchurl {
        url = "https://github.com/murat-dogan/node-datachannel/releases/download/v0.32.3/node-datachannel-v0.32.3-napi-v8-linux-x64.tar.gz";
        hash = "sha256-QJKvyc1ZSjMm6xvYI9pFKyJ7dC6oIiaJss6m9zRM9no=";
      };
      fixture = pkgs.buildNpmPackage {
        pname = "cip45-tracker-harness";
        version = "1";
        src = ./test/harness;
        npmDeps = pkgs.importNpmLock { npmRoot = ./test/harness; };
        npmConfigHook = pkgs.importNpmLock.npmConfigHook;
        npmFlags = [ "--ignore-scripts" ];
        dontNpmBuild = true;
        installPhase = ''
          mkdir -p "$out/lib"
          tar xf ${nativeAddon} -C node_modules/node-datachannel
          cp -r node_modules harness.mjs "$out/lib/"
        '';
      };
      harness = pkgs.writeShellApplication {
        name = "tracker-harness";
        text = ''exec ${pkgs.nodejs}/bin/node ${fixture}/lib/harness.mjs "$@"'';
      };
      project = pkgs.haskell-nix.cabalProject' {
        src = ./.;
        compiler-nix-name = "ghc9123";
        inputMap."https://github.com/lambdasistemi/haskell-libdatachannel" = binding;
        shell = {
          exactDeps = true;
          tools = { cabal = {}; fourmolu = {}; hlint = {}; };
          buildInputs = [ pkgs.just pkgs.nodejs pkgs.haskellPackages.cabal-fmt pkgs.datachannel harness ];
        };
      };
      inherit (project.hsPkgs.cip45-cli) components;
      tool = name: project.tool name "latest";
      gates = {
        build = pkgs.writeShellApplication {
          name = "build";
          text = ''test -d ${components.library} && test -x ${components.exes.public-tracker-smoke}/bin/public-tracker-smoke'';
        };
        tests = pkgs.writeShellApplication {
          name = "tests";
          runtimeInputs = [ harness pkgs.util-linux pkgs.iproute2 ];
          text = ''exec unshare --user --map-root-user --net ${pkgs.bash}/bin/bash ${./test/network.sh} ${components.tests.tracker-tests}/bin/tracker-tests "$@"'';
        };
        format = pkgs.writeShellApplication {
          name = "format";
          runtimeInputs = [ (tool "fourmolu") pkgs.haskellPackages.cabal-fmt ];
          text = ''
            cd ${self}
            fourmolu -m check src smoke test
            cabal-fmt cip45-cli.cabal | diff -u cip45-cli.cabal -
          '';
        };
        hlint = pkgs.writeShellApplication {
          name = "hlint-src";
          runtimeInputs = [ (tool "hlint") ];
          text = ''cd ${self}; hlint src test smoke'';
        };
      };
    in {
      packages.${system}.default = components.library;
      apps.${system} = builtins.mapAttrs (_: drv: {
        type = "app"; program = pkgs.lib.getExe drv;
      }) (gates // { public-tracker-smoke = pkgs.writeShellApplication {
        name = "public-tracker-smoke";
        text = ''exec ${components.exes.public-tracker-smoke}/bin/public-tracker-smoke'';
      }; });
      checks.${system} = builtins.mapAttrs (name: drv:
        pkgs.runCommand "cip45-${name}" {} ''
          ${pkgs.lib.getExe drv}
          touch "$out"
        '') gates;
      devShells.${system}.default = project.shell;
    };
}
