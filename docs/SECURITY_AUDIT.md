# StockVeil — Defensive Security Audit & Verification Report

> Prepared in alignment with OpenFour Developer Workflow **Phase 6 (AI Security Audit)** and the Four.meme rubric (*Execution, tests and security reasoning — 15%*).  
> **Scope**: All newly authored Solidity contracts in `contracts/` and browser/Node cryptographic provers (`scripts/bn254Prover.js`, `web/src/crypto/stockveilCrypto.ts`). Official `openfour-docs` interfaces and closed `OpenFourCore` internals are out of scope.  
> **Notice**: This is a structured developer self-audit and adversarial test verification, not a third-party external audit firm sign-off.

---

## 1. Security Invariants Checked

| ID | Contract / Component | Core Invariant | Verification Status |
|---|---|---|---|
| **INV-1** | `StockVeilTradeModule` | Business rejections in `evaluate()` NEVER revert—always return `allowed = false` with canonical ABI-encoded custom error `revertData` (including on malformed/truncated/overflowing `ctx.proof` bytes) | ✅ Verified (`StockVeilModules.test.js` — 28 tests) |
| **INV-2** | `StockVeilTradeModule` + `StockVeilCustomDataModule` | During shielded window, only exact `ticketTokenAmount` buys with valid Merkle proof, unused nullifier, published epoch (`count >= minAnonymitySet`), and `< maxTicketsPerEpoch` succeed; sells are paused until exact boundary | ✅ Verified |
| **INV-3** | `StockVeilCustomDataModule` | `afterHook` and `onMigrate` are strictly callable only by `fourCore`; published epoch roots and `4Stock -> bStock` SIH cutover records are immutable (no silent overwrite) | ✅ Verified |
| **INV-4** | `StockVeilPresetValidator` | Rejects misconfigured presets at create time (zero denomination, denomination > sale, window `< 60s` or `> 7d`, mismatched anonymity sets, fees `> 10%`, zero `feeRecipient` with non-zero fees, zero `coordinator`) | ✅ Verified |
| **INV-5** | `StockVeilTaxVault` | Inherits `BaseTaxVault` (`onlyTaxSender`, single initialization); reserves full ERC20 backing across overlapping perk rounds (`reservedRewards`) so multiple rounds cannot over-promise balance; ECDSA signature binds `freshRecipient` against mempool substitution without burning nullifier on failed substitution | ✅ Verified (`StockVeilTaxVault.test.js` — 10 tests) |
| **INV-6** | `BN254Pedersen` + `StockVeilPortfolioVerifier` | Rejects off-curve points, coordinates `>= P`, scalars `>= Q`, invalid `rangeBits` (`0` or `> 32`), forged Sigma OR responses, mismatched weighted bit recombinations, negative-slack modular underflow, duplicate commitments, concentration violations, dust positions below floor, and nullifier replay | ✅ Verified (`StockVeilPortfolioVerifier.test.js` — 13 tests + two-way browser interop) |

---

## 2. Findings Identified & Hardened During Development

| Severity | Finding | Resolution Implemented | Re-Verified |
|---|---|---|---|
| **High** | **Negative-asset wraparound in unconstrained slots**: Without a non-negativity proof on assets outside the `minDiversifiedAssets` prefix, a malicious prover could commit a negative value `Q - X` in an extra slot and inflate another slot to game concentration or sum equations. | Required `floorSlackProofs` for **every** asset slot (`minAssetFloorUsdCents` for the diversified prefix, `0` floor for remaining slots), forcing every single `v_i` into `[0, 2^rangeBits - 1]`. | ✅ Covered by adversarial test |
| **High** | **Malformed `ctx.proof` ABI revert inside `evaluate()`**: Calling `abi.decode(ctx.proof, ...)` directly on malformed calldata reverts instead of returning OpenFour-compliant `allowed = false` + `revertData`. | Added canonical ABI offset/length/padding validation in `StockVeilMerkle` / `StockVeilTradeModule` before decoding, returning encoded `StockVeilInvalidProofEncoding` cleanly. | ✅ Covered by 4 malformed-ABI cases |
| **High** | **Overlapping perk round insolvency in `StockVeilTaxVault`**: Checking `balance >= newRoundTotal` per round without tracking already-committed rewards allows overlapping rounds to promise the same ERC20 balance twice. | Added `reservedRewardsByAsset[asset]` accounting on publish and decrement on claim, guaranteeing available balance `>= rewardPerClaim * maxClaims` across all concurrent rounds. | ✅ Covered by overlapping-round test |
| **Medium** | **Zero-blinder boundary transcript binding**: When an opening has `value == 0` and `blinder == 0`, the commitment is the BN254 point at infinity `(0, 0)`, requiring careful handling in both Solidity precompiles and `@noble/curves` `Point.ZERO`. | Explicitly handled `(0, 0)` in `BN254Pedersen.ecAdd` / `ecMul` / `ecNeg` and cross-checked zero-scalar commitments between JS and Solidity. | ✅ Covered by boundary test |
| **Medium** | **Basis-point-scaled `capSlack` bit width**: In the browser UI, selecting 16/20 bits for a `$1,000` basket (`capSlack = 300,000,000`, 29 bits) would fail proof generation unless bit-width auto-adjusts. | Web prover inspects actual max slack across total, cap, and floor inequalities and auto-widens up to 32 bits while transparently displaying the effective bit-width to the user. | ✅ Verified in Chrome + Solidity interop |
| **Low / Accepted** | **Coordinator / Snapshot Publisher trust & portfolio valuation oracle**: Documented explicitly as v1 trust boundaries in `docs/PRIVACY_AND_THREAT_MODEL.md` and `docs/stockveil.md` rather than hidden. | Documented in README, Threat Model, and UI Transparency tab. | ✅ Accepted for hackathon scope |

---

## 3. Verdict

- **Critical findings**: `0` open
- **High findings**: `0` open (3 identified & fixed during build)
- **Medium findings**: `0` open (2 identified & fixed during build)
- **OpenFour Hard-Rule Compliance**: `solc 0.8.24` (`optimizer: 200`, `viaIR: true`), official interfaces unmodified, `revertData` pattern enforced, no `tx.origin`, checks-effects-interactions enforced, **51/51 Hardhat tests passing**, two-way browser <-> Solidity cryptographic interop passing.
- **Verdict**: **PASS for Hackathon Prototype & OpenFour Testnet Fork Submission** (requires independent external audit before any mainnet production deployment).
