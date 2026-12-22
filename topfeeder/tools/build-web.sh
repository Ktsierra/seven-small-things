#!/bin/sh
# Compiles the tank to WebAssembly and packs it into one script, so the page in
# web/site works from any static host.
set -e
cd "$(dirname "$0")/../web"
cargo build --release --target wasm32-unknown-unknown
{ printf 'const TANK="'; base64 < target/wasm32-unknown-unknown/release/topfeeder_web.wasm | tr -d '\n'; printf '";\n'; } > site/tank.js
ls -la site/tank.js
