#!/usr/bin/env bash
# Build the worker's two Pandoc operations on x86-64 Linux. Ordinary frontend
# builds use the checked-in XZ file and never need this toolchain.
set -euo pipefail

engine_dir=$(cd "$(dirname "$0")" && pwd)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cd "$scratch"

# GHC's installer clears its prefix. Give it a fresh temporary directory.
if ! command -v wasm32-wasi-cabal >/dev/null; then
  git init -q ghc-wasm-meta
  git -C ghc-wasm-meta fetch --depth 1 https://gitlab.haskell.org/haskell-wasm/ghc-wasm-meta.git \
    c99b1cf1ed0522a4193d9f8e382b34556a6c9ad2
  git -C ghc-wasm-meta checkout -q --detach FETCH_HEAD
  PREFIX="$scratch/toolchain" FLAVOUR=9.14 bash ghc-wasm-meta/setup.sh
  # shellcheck disable=SC1091
  source "$scratch/toolchain/env"
fi

curl -fsSL --retry 4 https://codeload.github.com/jgm/pandoc/tar.gz/refs/tags/3.14 -o pandoc.tar.gz
echo 'e4c4292642531b94793c2f5dea38f3b8d5424b2d048818a4d047f8b8320b999a  pandoc.tar.gz' | sha256sum -c -
tar -xzf pandoc.tar.gz
cd pandoc-3.14
patch -p1 < "$engine_dir/pandoc.patch"
cp "$engine_dir/cabal.project" .
mkdir engine
cp "$engine_dir/Main.hs" "$engine_dir/tex-to-md.cabal" engine/

wasm32-wasi-cabal build exe:tex-to-md
binary=$(wasm32-wasi-cabal list-bin exe:tex-to-md | tail -1)
wasm-opt -Oz --strip-debug --strip-producers "$binary" -o pandoc.wasm
# A smaller dictionary bounds decoder memory in browsers.
xz --threads=1 --lzma2=preset=9e,dict=8MiB --check=crc32 pandoc.wasm
xz --test pandoc.wasm.xz
wc -c pandoc.wasm.xz
cp pandoc.wasm.xz "$engine_dir/"
