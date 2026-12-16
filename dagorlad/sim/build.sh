#!/bin/sh
# Compiles sim.c to sim.wasm (scalar) and sim-simd.wasm (128-bit SIMD), and
# records the source's hash in sim.stamp so the tests notice a stale build.
# The only build step in this game, and only needed after changing sim.c:
# the .wasm files are committed, so playing needs nothing but a static server.
#
# Needs clang and wasm-ld with the wasm32 target (LLVM 15 or later).
set -e
cd "$(dirname "$0")"
FLAGS="--target=wasm32 -O3 -nostdlib -ffreestanding -fno-builtin -ffp-contract=off -mbulk-memory
  -Wall -Wextra -Wno-unused-parameter
  -Wl,--no-entry -Wl,--export-dynamic -Wl,-z,stack-size=65536 -Wl,--initial-memory=1048576 -Wl,--strip-all"
clang $FLAGS -o sim.wasm sim.c
clang $FLAGS -msimd128 -o sim-simd.wasm sim.c
sha256sum sim.c | cut -d' ' -f1 > sim.stamp
ls -l sim.wasm sim-simd.wasm
