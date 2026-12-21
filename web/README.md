# StockVeil web simulator

Run from the project root (Node 24 recommended):

```sh
npm --prefix web install --no-audit --no-fund
npm --prefix web run dev
npm --prefix web test
npm --prefix web run build
```

`npm --prefix web run build:vite` requires Vite explicitly. The normal build type-checks and uses Vite whenever installed. If the Vite package is absent in an offline workspace, `build.mjs` instead emits a local, unoptimized preview using the installed TypeScript, React, ethers and noble packages. It never catches or suppresses Vite compilation errors. In this case `npm --prefix web run dev` serves the static preview at http://127.0.0.1:5173/ without hot reload. Alternatively serve either output via HTTP, not `file://`:

```sh
python -m http.server 4173 --bind 127.0.0.1 --directory web/dist
```

Open http://127.0.0.1:4173/ . For static hosting publish `web/dist` after a Vite build. The relative base also works on a project subpath. Build from the repository, not a detached copy of `web/`: the inspector and launch console import `presets/stockveil.json` directly. There is no RPC, mainnet signing or durable storage. Browser cryptography requires a secure context (localhost or HTTPS).

## Checks and interpretation

- `npm --prefix web test` runs the TypeScript crypto directly via Node's type stripping. `npm --prefix web run test:interop` additionally uses the root Hardhat installation and precompiled artifacts (`npx hardhat compile`) to verify a web-generated proof in Solidity and a Node proof with the web verifier.
- The width menu selects a minimum of 16, 20 or 24 bits. All nine slacks must fit the same width. In cents the example's largest cap slack is `4500 × 100000 - 10000 × 15000 = 300000000`, so the effective width is 29 bits. No truncation or alternate units are used. Width is public; choosing the minimum feasible width can leak a bound. Use a fixed sufficiently large width for sensitive data. This is a synthetic demonstration only.
- The worker checks the transcript against the public statement, never the balances. The three negative presets fail witness preflight; tampering instead modifies a real transcript and reruns verification with fresh replay state. The selected market tracks global spent nullifiers across local epochs. A new ticket uses a different trading key, not an invisible transaction.
- Contract anchors are from the OpenFour `docs/mechanisms/4stock-to-bstock-SIH.md` reference. Benchmarks are a recorded Hardhat run, not RPC readings. Icon paths are from Lucide; see `src/components/LUCIDE-LICENSE`.

