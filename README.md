# StockVeil — Private Stock Meme Moves & Selective Disclosure for OpenFour

> **BNB Privacy Hackathon — Four.meme Track (*Private Moves, Public Memes*)**  
> **Hide the wallet and position sizes. Prove the portfolio and launch rules on BNB Chain.**

[![Solidity 0.8.24](https://img.shields.io/badge/Solidity-0.8.24%20(viaIR)-6cff32?style=flat-square&logo=solidity)](./hardhat.config.js)
[![OpenFour Native](https://img.shields.io/badge/OpenFour-Trade%20%7C%20CustomData%20%7C%20TaxVault%20%7C%20SIH-141414?style=flat-square)](./presets/stockveil.json)
[![Hardhat Tests](https://img.shields.io/badge/Hardhat%20Tests-51%20Passing-197b28?style=flat-square)](./test)
[![License: MIT](https://img.shields.io/badge/License-MIT-888888?style=flat-square)](./LICENSE)

---

## 1. Target User, Problem & Why It Matters to Four.meme + BNB Chain

**Target users:** Retail & active traders, quant/analyst communities, and token creators operating on **Four.meme / OpenFour Stock Meme (`4Stock` / `bStock`)** markets on BNB Chain.

**The privacy gap unique to OpenFour Stock Memes:**
1. **Launch & cutover amount leakage:** Public variable-size orders (and naive variable-deposit commit-reveal launches) leak whale conviction and exact trade sizes in mempool and chain logs—inviting copy-trading and front-running around sensitive launch windows and `4Stock → bStock` SIH quote cutovers.
2. **Holder-reward wallet doxxing (`Stock4TaxToken`):** OpenFour's `Stock4TaxToken` tracks holder balances and claimable dividends publicly per address (`userInfo[account]`). Claiming perks or proving holder status for token-gated analyst rooms directly links a user's main treasury wallet to their social identity.
3. **All-or-nothing portfolio disclosure:** Traders holding a multi-asset Stock Meme basket (e.g., `4NVDA`, `4TSLA`, `4AAPL`, `4MSTR`) cannot prove compliance rules (*total value ≥ threshold*, *diversified across ≥ K assets*, *no single stock > 45% weight*) to a community or leaderboard without publicly exposing every wallet and exact holding.

**What StockVeil delivers:**
A native **OpenFour modular privacy suite** (`solc 0.8.24`, optimizer `200`, `viaIR: true`) plus an interactive **OpenFour-styled Web Prover & Simulator** solving all three problems in one cohesive stack:
- **`StockVeilTradeModule` (`module.trade.stock_veil`) + `StockVeilCustomDataModule` (`module.data.stock_veil`) + `StockVeilPresetValidator`**: Native OpenFour slot modules enforcing **fixed-denomination shielded ticket execution** via `OpenFourCore.buy(..., bytes calldata proof)`, sorted-pair Keccak256 Merkle membership, replay-proof nullifiers, ABI-encoded `revertData` denials, and `4Stock → bStock` SIH cutover snapshot recording.
- **`StockVeilTaxVault` (`taxvault.stock_veil.private_perks`)**: Native `BaseTaxVault` / `ITaxVault` (`ForwardVault`-compatible) vault accepting both `4Stock` and post-cutover `bStock` tax dispatches, letting verified holders claim perks to **any fresh wallet via a relayer** using ephemeral ECDSA claim signatures + Merkle proofs—never exposing the main holder wallet.
- **`StockVeilPortfolioVerifier` + `BN254Pedersen`**: Real **BN254 (`alt_bn128`) Pedersen commitments** (`ecAdd 0x06`, `ecMul 0x07`) and **1-out-of-2 Sigma OR bit-decomposition zero-knowledge range proofs** verified on-chain in Solidity and generated live in the browser Web Worker (`@noble/curves/bn254`), proving portfolio threshold, single-asset concentration cap, and multi-asset diversification **without revealing individual balances or total portfolio value**.

---

## 2. Quick Start — One-Command Reproducible Verification

### Prerequisites
- Node.js `>= 20` (verified on Node `v24.19.0`, Windows 11)
- Zero mainnet funds, zero RPC API keys, zero private keys required.

### Run all 51 Hardhat tests + CLI E2E Simulation
```bash
npm install
npm run demo
```
This runs:
1. `npx hardhat test` — **51 passing tests** across OpenFour modules, `StockVeilTaxVault`, and BN254 `StockVeilPortfolioVerifier` (including adversarial replay, front-run, negative-slack underflow, forged-curve-point, and ABI-malformation tests).
2. `npx hardhat run scripts/run-e2e-simulation.js` — executes all 3 flows locally on Hardhat EVM and prints the side-by-side **Trader Private View | Public BSC Observer View | On-Chain Verified Rules** table plus gas measurements.

### Run the Interactive OpenFour-Styled Web Demo
```bash
npm --prefix web install
npm --prefix web run dev
```
Open `http://127.0.0.1:5173/`.

To verify browser <-> Solidity cryptographic interoperability and build the static bundle:
```bash
npm --prefix web test
npm --prefix web run test:interop
npm --prefix web run build:vite
```

---

## 3. Architecture Overview

```mermaid
flowchart LR
  subgraph OpenFour["OpenFour Core & Stock4 Ecosystem (BNB Chain)"]
    Core["OpenFourCore\n(buy/sell with proof)"]
    Stock4["Stock4TaxToken\n(4Stock -> bStock SIH)"]
    Val["StockVeilPresetValidator\n(create-time invariants)"]
  end

  subgraph Modules["StockVeil Native Modules (solc 0.8.24 + viaIR)"]
    Trade["StockVeilTradeModule\n(module.trade.stock_veil)\nFixed-denomination ticket gate"]
    Data["StockVeilCustomDataModule\n(module.data.stock_veil)\nEpoch roots, nullifiers, SIH snapshots"]
    Vault["StockVeilTaxVault\n(BaseTaxVault / ITaxVault)\nPrivate relayed perk claims"]
  end

  subgraph ZK["BN254 Selective Disclosure"]
    Prover["Browser / Node Prover\n(@noble/curves/bn254)"]
    Verifier["StockVeilPortfolioVerifier\n(BN254Pedersen 0x06/0x07)"]
  end

  Core --> Val
  Core --> Trade
  Trade -.->|read-only| Data
  Core -->|afterHook / onMigrate| Data
  Stock4 -->|onERC20TaxReceived| Vault
  Prover -->|Pedersen C_i + Sigma OR RangeProofs| Verifier
```

### Contract & Module Map
| Component | Path | Role |
|---|---|---|
| `BN254Pedersen.sol` | `contracts/libraries/BN254Pedersen.sol` | BN254 `0x06`/`0x07` precompiles, nothing-up-my-sleeve generator `H`, 1–32-bit Sigma OR ZK range proofs |
| `StockVeilMerkle.sol` | `contracts/libraries/StockVeilMerkle.sol` | Domain-separated sorted-pair Keccak256 Merkle proofs (`0x00` leaf / `0x01` node) |
| `StockVeilTradeModule.sol` | `contracts/modules/trade/StockVeilTradeModule.sol` | Official `IOpenFourTradeModule` + `IOpenFourModuleSchema`; fixed-denomination tickets + `revertData` denials |
| `StockVeilCustomDataModule.sol` | `contracts/modules/data/StockVeilCustomDataModule.sol` | Official `IOpenFourCustomDataModule`; immutable epoch roots, nullifiers, aggregate volume, SIH cutovers |
| `StockVeilPresetValidator.sol` | `contracts/validators/StockVeilPresetValidator.sol` | Official `IOpenFourPresetValidator`; cross-module privacy parameter enforcement |
| `StockVeilTaxVault.sol` | `contracts/taxvault/StockVeilTaxVault.sol` | Official `BaseTaxVault` / `ITaxVault`; 4Stock + bStock dual-quote tax vault + relayed signed claims |
| `StockVeilPortfolioVerifier.sol` | `contracts/privacy/StockVeilPortfolioVerifier.sol` | On-chain selective disclosure for threshold, concentration cap, and multi-asset diversification |
| `presets/stockveil.json` | `presets/stockveil.json` | Authentic OpenFour Preset manifest reusing Standard Token/Vault/Curve/SIH Migrate slots |
| `web/` | `web/src/` | Temporary OpenFour-styled (`tokens.css`/`base.css`) 4-tab live app with Web Worker BN254 prover |

---

## 4. Privacy Summary: What Stays Private vs. Visible vs. Verifiable

Full formal analysis lives in **[docs/PRIVACY_AND_THREAT_MODEL.md](./docs/PRIVACY_AND_THREAT_MODEL.md)**.

| Flow | What Stays Private | Who Can Still See What | How Anyone Verifies the Rules |
|---|---|---|---|
| **Shielded Stock Meme Buy** | Off-chain participant identity behind the commitment leaf; trade size variation (eliminated by uniform ticket size) | Coordinator sees ticket registration; public BSC observers see fresh trading address, fixed ticket amount, nullifier, Merkle path, and tx timing | `StockVeilTradeModule.evaluate()` enforces `amount == ticketTokenAmount`, `commitmentCount >= minAnonymitySet`, epoch cap, and valid Merkle proof; `StockVeilCustomDataModule` marks nullifier spent |
| **Selective Disclosure Basket Proof** | Exact USD value of each Stock Meme (`4NVDA`, `4TSLA`, `4AAPL`, `4MSTR`), total portfolio value, blinding factors, and wallet addresses holding the underlying tokens | Anyone sees public commitments `C_i`, public policy rules (`>= $900`, `<= 45%`, `>= 3 assets >= $100`), caller `subject`, and attestation record | `StockVeilPortfolioVerifier` checks homomorphic sums and 1-out-of-2 Sigma OR bit-decomposition proofs via BN254 `0x06`/`0x07` precompiles on-chain |
| **Anonymous Holder Perk Claim** | Main `Stock4TaxToken` holder wallet address and exact share balance | Snapshot publisher verifies holder eligibility privately; public observers see one-time `claimSigner`, relayer, `freshRecipient`, and fixed perk payout | `StockVeilTaxVault.claimPerk()` verifies Merkle inclusion + ECDSA signature binding `freshRecipient` + unused per-round nullifier + ERC20 solvency |

---

## 5. Verification Results & Local EVM Benchmarks

### Automated Test Suites
| Suite | Command | Result |
|---|---|---|
| OpenFour Modules + Validator + SIH Cutover | `npx hardhat test test/StockVeilModules.test.js` | **28 passing** |
| Private `StockVeilTaxVault` (4Stock/bStock) | `npx hardhat test test/StockVeilTaxVault.test.js` | **10 passing** |
| BN254 Pedersen & Portfolio Verifier | `npx hardhat test test/StockVeilPortfolioVerifier.test.js` | **13 passing** |
| Browser Crypto Self-Check | `npm --prefix web test` | **Passing** |
| Browser TS Prover <-> Solidity EVM Interop | `npm --prefix web run test:interop` | **Passing (two-way)** |
| **Total Solidity Tests** | `npx hardhat test` | **51 passing, 0 failing** |

### Local EVM Gas & Browser Proving Measurements
| Operation | Measurement | Environment |
|---|---:|---|
| Shielded fixed-denomination buy | `233,199 gas` | Local Hardhat EVM (`solc 0.8.24`, `viaIR: true`) |
| Relayed anonymous perk claim | `127,081 gas` | Local Hardhat EVM |
| SIH `4Stock -> bStock` cutover snapshot | `101,059 gas` | Local Hardhat EVM |
| 4-asset BN254 basket verification (9 × 32-bit proofs) | `~12.7M – 14.1M gas` | Local Hardhat EVM (calldata varies with randomness) |
| Browser Web Worker proof generation (9 proofs) | `~152 ms` | Chrome Desktop (`@noble/curves/bn254`) |
| Browser Web Worker proof verification (9 proofs) | `~256 ms` | Chrome Desktop (`@noble/curves/bn254`) |

---

## 6. Transparency: Real vs. Simulated / Mocked Components

Per the Four.meme track rules, all simulated and mocked pieces are explicitly labelled below and in the web UI:

| Component | Status | Details |
|---|---|---|
| `BN254Pedersen.sol`, `StockVeilPortfolioVerifier.sol`, `StockVeilMerkle.sol` | **Real cryptography & Solidity** | Executed on real EVM `0x06`/`0x07` precompiles and verified two-way against `@noble/curves/bn254` |
| `StockVeilTradeModule`, `StockVeilCustomDataModule`, `StockVeilPresetValidator`, `StockVeilTaxVault` | **Real OpenFour-compliant Solidity** | Compiles against verbatim official `openfour-docs` interfaces (`solc 0.8.24`, `runs: 200`, `viaIR: true`) |
| `MockOpenFourHarness.sol` (`MockOpenFourCore`, `MockOpenFourToken`, `MockERC20`) | **Simulated / Mocked harness** | Official `OpenFourCore` / `Registry` / `FeeRouter` are closed-source; this harness replicates the exact Core lifecycle (`validate → evaluate → revertIfDisallowed → afterHook → onMigrate`) for deterministic local E2E testing |
| Web UI markets (`4NVDA-V`, `4TSLA-V`, `4AAPL-V`, `4MSTR-V`) & USD valuations | **Synthetic demo data** | Clearly badged `Synthetic Data` in the UI; no live mainnet token purchase or real funds required |
| BSC SIH contract addresses shown in Tab 3 & Tab 4 | **Official reference anchors** | Read-only reference addresses from `openfour-docs/docs/mechanisms/4stock-to-bstock-SIH.md` (no mainnet writes performed) |

---

## 7. Prior Work, Attribution & What Is New

- **Prior work & attribution**:
  - Official OpenFour protocol interfaces (`contracts/interfaces/*`, `OpenFourTypes.sol`, `ITaxVault.sol`, `BaseTaxVault.sol`), compile specification (`solc 0.8.24`, `viaIR: true`), and official temporary preset UI tokens (`web/src/styles/tokens.css`, `base.css`) are sourced from [`four-meme-community/openfour-docs`](https://github.com/four-meme-community/openfour-docs) (MIT).
  - Standard Solidity utilities (`Initializable`, `OwnableUpgradeable`, `ECDSA`, `SafeERC20`) from OpenZeppelin Contracts v4.9.6 (MIT).
  - Elliptic-curve primitives in JS/TS from `@noble/curves` (MIT) and `ethers` v6 (MIT).
- **What is new in StockVeil**:
  - First privacy & selective-disclosure suite specifically built for **OpenFour Stock Meme (`4Stock / bStock SIH`) assets, baskets, and `Stock4TaxToken` holder perks** (rather than generic variable-deposit launch auctions).
  - End-to-end BN254 Pedersen + 1-out-of-2 Sigma OR bit-decomposition range proofs in Solidity + Web Worker TS proving homomorphic threshold, basis-point concentration cap, and multi-asset diversification simultaneously.
  - Native OpenFour `StockVeilTradeModule` + `StockVeilCustomDataModule` + `StockVeilPresetValidator` + `StockVeilTaxVault` suite following every OpenFour module rule (`revertData`, `moduleEncodeSchema()`, `BaseTaxVault` dual-quote SIH cutover).

---

## 8. Known Limitations, Misuse Risks & Next Milestone

See **[docs/PRIVACY_AND_THREAT_MODEL.md](./docs/PRIVACY_AND_THREAT_MODEL.md)** and **[docs/SECURITY_AUDIT.md](./docs/SECURITY_AUDIT.md)** for full details.

- **Known limitations**:
  1. **Portfolio snapshot authenticity**: The ZK verifier proves numerical inequalities over Pedersen commitments; in production, commitments must be anchored to an attested snapshot (e.g., signed indexer/oracle or storage-proof verifier) to prove true on-chain asset ownership and prices.
  2. **Gas cost of bit-decomposition proofs**: Pure EVM Sigma OR proofs for 4 assets × 32 bits take `~12.7M–14.1M gas` (feasible on BSC's 140M gas block limit, but high for frequent on-chain attestations).
  3. **Network-layer metadata**: On-chain privacy does not hide RPC IP addresses or gas-funder correlation if users reuse funded wallets without a relayer or mixnet RPC.
- **Next milestone (Post-Hackathon Production Path)**:
  1. Deploy `StockVeil` preset to a developer-owned **OpenFour BSC Testnet Fork Registry** via `openfour-docs/developer/fork-deploy` and complete the official Phase 7 OpenFour submit pack.
  2. Replace bit-decomposition range proofs with a compact **Bulletproofs / Groth16 circuit** (~250k gas on BSC, 50× reduction) while preserving the exact same `StockVeilPortfolioVerifier` interface.
  3. Integrate storage-proof / oracle-signed commitment anchors for live `Stock4TaxToken` balances and optional Nym `mix-fetch` RPC transport for network-layer metadata protection.

---

## 9. Documentation Index

- **[docs/PRIVACY_AND_THREAT_MODEL.md](./docs/PRIVACY_AND_THREAT_MODEL.md)** — Formal privacy model, observer comparison, limitations & misuse guardrails
- **[docs/SECURITY_AUDIT.md](./docs/SECURITY_AUDIT.md)** — Structured OpenFour defensive security review & adversarial test coverage
- **[docs/stockveil.md](./docs/stockveil.md)** — Low-level protocol notes, proof encoding & operational trust boundaries
- **[docs/SUBMISSION_KIT.md](./docs/SUBMISSION_KIT.md)** — HackQuest submission copy, Partner Form responses, X post & 2:30 video script
