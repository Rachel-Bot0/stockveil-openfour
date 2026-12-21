# StockVeil — Complete HackQuest & Four.meme Submission Kit

Everything required to submit **StockVeil** to **BNB Privacy Hackathon — Four.meme Track (US\$5,000: 1st US\$3,000 / 2nd US\$2,000)** in ~15 minutes.

---

## Checklist of Mandatory Submission Links (All 4 Required on HackQuest + Partner Form)

1. **Project Codebase (GitHub Repo)**: Push `C:\Users\baichenxu\.gemini\antigravity\scratch\stockveil` to a public GitHub repo (e.g. `https://github.com/<your-username>/stockveil-openfour`).
2. **App Website (Live URL)**: Deploy `web/dist` for free in 1 minute:
   - **Vercel**: Connect GitHub repo → set Root Directory = `web`, Build Command = `npm run build:vite`, Output Directory = `dist`.
   - **Or GitHub Pages / Cloudflare Pages**: Upload `web/dist` (already configured with `base: './'`).
3. **X Post Introducing the Product**: Post the ready-to-copy thread below and paste its link into HackQuest.
4. **Demo Video (2–3 minutes)**: Record your screen walking through the 4 live tabs + `npm run demo` using the shot-by-shot script below, upload to YouTube (Unlisted/Public) or Loom.
5. **Four.meme Partner Submission Form**: Fill out **[https://forms.gle/PHLkDp7UPaMd7tog8](https://forms.gle/PHLkDp7UPaMd7tog8)** using the copy below!

---

## 1. HackQuest Project Title & Summary Copy

**Project Name**: `StockVeil`

**One-Liner**:
> Private Stock Meme moves, BN254 selective-disclosure basket proofs, and anonymous holder perk vaults natively built for OpenFour (`4Stock / bStock SIH`) on BNB Chain.

**Track Selection**:
- `Four.meme — Private Moves, Public Memes`

**Detailed Project Description (Copy-Paste into HackQuest & Partner Form)**:
```markdown
### Problem & Target User
Active traders, quant/analyst communities, and creators on Four.meme's OpenFour **Stock Meme (`4Stock` / `bStock`)** markets face three acute privacy gaps on BNB Chain:
1. **Order-size leakage at launch & SIH cutovers**: Variable-size orders (and naive variable-deposit commit-reveal launches) expose exact buy sizes on-chain, enabling copy-trading and front-running.
2. **Holder wallet doxxing (`Stock4TaxToken`)**: Public `userInfo` balances and dividend claims link main treasury wallets directly to social identities when joining token-gated communities or claiming perks.
3. **All-or-nothing portfolio disclosure**: Stock Meme basket holders (e.g., `4NVDA`, `4TSLA`, `4AAPL`, `4MSTR`) cannot prove portfolio health (total >= threshold, diversification >= K assets, single-asset weight <= cap) without exposing every holding publicly.

### Solution — StockVeil
StockVeil is a native **OpenFour modular privacy suite** (`solc 0.8.24`, optimizer 200, `viaIR: true`) paired with an interactive **OpenFour-styled Web Prover & Simulator**:

1. **Fixed-Denomination Shielded Launch & Trade (`StockVeilTradeModule` + `StockVeilCustomDataModule` + `StockVeilPresetValidator`)**:
   - Directly implements official `IOpenFourTradeModule`, `IOpenFourCustomDataModule`, `IOpenFourModuleSchema`, and `IOpenFourPresetValidator` (`module.trade.stock_veil` / `module.data.stock_veil`).
   - Enforces uniform fixed-denomination tickets during sensitive launch windows via `OpenFourCore.buy(..., bytes calldata proof)` with sorted-pair Keccak256 Merkle membership and single-use nullifiers—eliminating deposit-amount leakage while returning OpenFour-compliant ABI-encoded `revertData` denials.
   - Records immutable `4Stock -> bStock` SIH quote cutover snapshots aligned with OpenFour's `MemePoolCreated` cutover flow.

2. **Real BN254 Selective Disclosure Portfolio Prover (`BN254Pedersen` + `StockVeilPortfolioVerifier`)**:
   - Uses real EVM BN254 precompiles (`0x06` ecAdd, `0x07` ecMul) and nothing-up-my-sleeve Pedersen commitments `C_i = v_i*G + r_i*H` with 1-out-of-2 Sigma OR bit-decomposition range proofs.
   - Proves `Total >= minTotal`, `Single-Asset Weight <= maxCapBps`, and `>= K assets >= floor` on-chain without revealing individual balances, total value, or custody wallets.
   - Runs live in the browser via a Web Worker (`@noble/curves/bn254`, ~150 ms proving) with verified two-way TypeScript <-> Solidity interoperability.

3. **Anonymous Holder Perk Vault (`StockVeilTaxVault`)**:
   - Inherits official OpenFour `BaseTaxVault` / `ITaxVault` (`ForwardVault`-compatible), handles both `4Stock` and post-cutover `bStock` tax streams, and allows eligible holders to claim perks to a **fresh recipient wallet via a relayer** using an ephemeral ECDSA claim signature + Merkle proof—blocking mempool recipient substitution and never exposing the main holder address.

### Verification & Transparency
- **51/51 Hardhat tests passing** (including adversarial tests for replay, front-running, negative-slack underflow, forged curve points, and malformed ABI proofs) + two-way browser-to-Solidity cryptographic interop passing.
- All synthetic 4Stock valuations and the local `MockOpenFourHarness` (used because `OpenFourCore` is closed-source) are explicitly labelled in the README, Threat Model, and UI.
```

---

## 2. Ready-to-Post X (Twitter) Thread

**Tweet 1:**
> Built **StockVeil** for the @BNBCHAIN Privacy Hackathon (@four_meme_ *Private Moves, Public Memes* track) — native privacy & selective disclosure for OpenFour **Stock Meme (`4Stock` / `bStock`)** portfolios!
>
> Hide the wallet & position sizes. Prove the launch and portfolio rules on-chain.
>
> Live demo: [INSERT_LIVE_URL]
> Code (51 passing tests): [INSERT_GITHUB_URL]
>
> 🧵👇

**Tweet 2:**
> 1/ Why Stock Memes need privacy beyond basic commit-reveal:
> - Variable deposits leak exact trade sizes on-chain
> - Public `Stock4TaxToken` holder claims dox main wallets
> - Multi-asset Stock Meme baskets (`4NVDA`, `4TSLA`, `4AAPL`, `4MSTR`) can't prove rules without exposing every balance

**Tweet 3:**
> 2/ Native OpenFour modular architecture (`solc 0.8.24` + `viaIR`):
> - `StockVeilTradeModule` (`module.trade.stock_veil`): uniform fixed-denomination shielded tickets via `TradeContext.proof` + `revertData` denials
> - `StockVeilCustomDataModule`: immutable epoch roots, nullifiers & `4Stock -> bStock` SIH cutover snapshots
> - `StockVeilTaxVault` (`BaseTaxVault`): private relayed holder perks to fresh wallets with anti-frontrun ECDSA signatures

**Tweet 4:**
> 3/ Real BN254 cryptography (`ecAdd 0x06` / `ecMul 0x07` + `@noble/curves/bn254` Web Worker):
> Generate & verify zero-knowledge Pedersen + Sigma OR bit-decomposition proofs in ~150 ms in-browser and on-chain:
> ✅ Basket Total ≥ Threshold
> ✅ Single-Asset Weight ≤ 45% Cap
> ✅ Diversification ≥ 3 Assets ≥ Floor
> Zero balances leaked. Full threat model & 51 adversarial tests in the repo! #BNBChain #FourMeme #OpenFour #Privacy

---

## 3. 2:30 Demo Video Shot-by-Shot Script

- **0:00 – 0:25 | The Hook & Problem (Show Tab 1 top + OpenFour badge)**
  - *"Hi judges! Most privacy launch demos still leak bid sizes via variable deposits or ignore Four.meme's Stock Meme ecosystem. Meet **StockVeil**—native OpenFour modules and real BN254 selective disclosure built specifically for Stock Meme (`4Stock / bStock`) launches, portfolios, and holder perks."*
- **0:25 – 1:00 | Flow 1: Shielded Fixed-Denomination Trading (`Tab 1`)**
  - Point to the comparison chart: *"Unlike variable-size commit-reveal, `StockVeilTradeModule` enforces uniform fixed-denomination tickets."*
  - Click **Publish Epoch Root** → **Execute Shielded Buy** → highlight the 3 columns (*Trader Private View* vs *Public BSC Observer View* vs *On-Chain Verified Rules*).
  - Click **Attempt Variable Amount** (shows ABI-encoded `StockVeilFixedDenominationRequired`) and **Replay Nullifier** (shows `StockVeilNullifierAlreadySpent`).
- **1:00 – 1:45 | Flow 2: Real BN254 Selective Disclosure Portfolio Prover (`Tab 2`)**
  - Select the `$1,000` 4-asset synthetic basket (`4NVDA $350`, `4TSLA $300`, `4AAPL $200`, `4MSTR $150`).
  - Click **Generate Real BN254 Proof** → show real `~150 ms` Web Worker proving, exact `(x, y)` BN254 commitments (with zero balances exposed in public output), and **VERIFIED**.
  - Click **Tamper Commitment / Forged Proof** → instantly shows **REJECTED**, and switch to **Concentrated Whale (75%)** preset to show real rule enforcement.
- **1:45 – 2:15 | Flow 3: Anonymous `StockVeilTaxVault` + `4Stock -> bStock` SIH Cutover (`Tab 3`)**
  - Click **Deposit 4Stock Tax** → **Trigger SIH Cutover (`4Stock -> bStock`)** → **Publish Snapshot** → **Claim Perk via Relayer to Fresh Wallet**.
  - Click **Simulate Mempool Front-Run** (swapping recipient address) → rejected by ECDSA signature check without burning the nullifier!
- **2:15 – 2:35 | Proof of Execution & Transparency (`Tab 4` + Terminal)**
  - Briefly flash `Tab 4` (Threat Model, Limitations, Simulated-vs-Real Ledger, `presets/stockveil.json`) and show `npx hardhat test` (`51 passing`) + `npm --prefix web run test:interop` passing live in terminal. *"Thank you!"*
