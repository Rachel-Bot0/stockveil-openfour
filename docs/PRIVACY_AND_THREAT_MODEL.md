# StockVeil — Formal Privacy Model, Threat Model & Misuse Risk Analysis

> This document directly addresses the Four.meme judging rubric (*Privacy and threat model — 30%*): what information stays private, who can still see what, how third parties verify every rule, known limitations, and misuse risks with concrete guardrails.

---

## 1. Threat Model & Adversary Classes

StockVeil is designed to defend OpenFour Stock Meme (`4Stock` / `bStock`) traders and portfolio holders against four realistic BNB Chain adversaries:

| Adversary | Capabilities | Primary Attack Vectors |
|---|---|---|
| **A1. Public Chain / Mempool Observer (`Tell`-style)** | Reads all BSC blocks, pending mempool transactions, token transfer events, and contract storage without private keys | Infers sealed bids from variable BNB/4Stock deposit sizes; front-runs large buys around launches or `4Stock → bStock` SIH cutovers; scrapes `Stock4TaxToken.userInfo` to map whale portfolios |
| **A2. Copy-Trading / Whale-Tracking Bot** | Correlates holder reward claims (`claimFee`), token-gated community joins, and wallet transfers to link main treasury wallets to social handles | Links a holder's identity to their `4NVDA`/`4TSLA` basket; front-runs holder perk claims by substituting `recipient` in the mempool |
| **A3. Malicious Prover / Sybil Attacker** | Controls arbitrary EOAs, can submit forged BN254 curve points, noncanonical scalars (`>= Q`), negative-balance wraparound values, duplicate commitments, or malformed ABI `proof` bytes | Tries to pass a `$900` portfolio threshold with `$650` via modular underflow (`-250 mod Q`); tries to game 3-asset diversification with `$1` dust; replays spent ticket or perk nullifiers; tries to DoS `TradeModule.evaluate()` with truncated ABI payloads |
| **A4. Honest-but-Curious Verifier / Community Gate** | Wants to verify eligibility (e.g., *Portfolio ≥ $900, Max Single-Stock Weight ≤ 45%, ≥ 3 Stock Memes ≥ $100*) without receiving raw wallet balances | Would harvest exact holdings or re-use one proof across multiple contexts if proofs lacked domain/nullifier binding |

---

## 2. Explicit Visibility Matrix

### Flow 1: Fixed-Denomination Shielded Ticket Execution (`StockVeilTradeModule` + `StockVeilCustomDataModule`)

| Aspect | Status | Detail |
|---|---|---|
| **Stays Private** | Protected | Exact mapping between an off-chain registered participant and a specific executed ticket leaf within an epoch anonymity set of size `N >= minAnonymitySet`; order-size variation (completely flattened to exact `ticketTokenAmount`) |
| **Still Visible** | Public / Role-visible | **Coordinator** observes participant registrations when constructing the epoch Merkle tree. **Public BSC observers** see the executing `trader` address, fixed `ticketTokenAmount`, `epoch`, `nullifier`, `merkleProof`, block timestamp, and aggregate `totalShieldedTickets` / `totalShieldedBuyVolume` |
| **Publicly Verifiable Rules** | On-chain enforced | `ctx.amount == config.ticketTokenAmount` (`minAmount == maxAmount`), `commitmentCount >= minAnonymitySet`, `epochTicketsUsed < maxTicketsPerEpoch`, valid domain-separated Merkle proof (`0x00` leaf / `0x01` node), and `!nullifierSpent[nullifier]` |

**Why this defeats `Tell`-style deposit leakage:** Variable-size commit-reveal auctions fail on public EVM chains because `msg.value` or ERC20 transfer amounts leak exact bid sizes immediately. During the shielded window, `StockVeilTradeModule.evaluate()` enforces a **strict uniform fixed denomination** (`StockVeilFixedDenominationRequired` ABI-encoded denial if `ctx.amount != ticketTokenAmount`) and pauses sells until the window expires—reducing amount entropy to zero bits per ticket.

### Flow 2: BN254 Selective Disclosure Portfolio Proofs (`StockVeilPortfolioVerifier` + `BN254Pedersen`)

| Aspect | Status | Detail |
|---|---|---|
| **Stays Private** | Cryptographically Hidden | Every individual Stock Meme valuation `v_i` (e.g., `4NVDA: $350`, `4TSLA: $300`, `4AAPL: $200`, `4MSTR: $150`), exact total portfolio value (`$1,000`), Pedersen blinding factors `r_i`, and the underlying custody wallet addresses |
| **Still Visible** | Public | Pedersen commitments `C_i = v_i·G + r_i·H`, public disclosure policy (`minTotalUsdCents`, `maxSingleAssetBps`, `minDiversifiedAssets`, `minAssetFloorUsdCents`), `contextId`, caller `subject`, `attestationNullifier`, and verification event |
| **Publicly Verifiable Rules** | Cryptographically Proven (BN254 `0x06`/`0x07`) | (1) `Total = Σ v_i >= minTotalUsdCents`; (2) for every slot `i`, `v_i >= 0` AND `10000 * v_i <= maxSingleAssetBps * Total` (concentration cap); (3) first `minDiversifiedAssets` slots satisfy `v_i >= minAssetFloorUsdCents` (anti-dust floor); (4) Fiat-Shamir challenge binds `(chainId, verifier, subject, contextId, nullifier, commitmentsHash, rulesHash)` |

**Cryptographic Soundness Properties:**
- **Nothing-up-my-sleeve generator `H`**: Derived deterministically via try-and-increment from `keccak256("StockVeil:BN254:Pedersen:H:v1")` to the first valid BN254 point with even `y`, ensuring discrete log `log_G(H)` is unknown (computationally binding, perfectly hiding).
- **Zero wraparound underflow**: Every slack (`total - minTotal`, `capBps * total - 10000 * v_i`, `v_i - floor_i`) is proven to decompose into `numBits` binary commitments `B_j` with `b_j ∈ {0, 1}` via a 1-out-of-2 Cramer-Damgård-Schoenmakers Sigma OR-proof and homomorphic recombination check `Σ (2^j · B_j) == C_slack`. A prover attempting to disguise `-250` as `Q - 250` fails unconditionally.

### Flow 3: Anonymous Holder Perk Claims (`StockVeilTaxVault`)

| Aspect | Status | Detail |
|---|---|---|
| **Stays Private** | Protected | The main `Stock4TaxToken` holder wallet address and exact token balance that qualified for the snapshot |
| **Still Visible** | Public / Role-visible | **Snapshot publisher** verifies holder eligibility off-chain against the `Stock4TaxToken` snapshot and registers the holder's one-time `claimSigner` key. **Public BSC observers** see `claimSigner`, `relayer`, `freshRecipient`, `roundId`, `nullifier`, and fixed `rewardPerClaim` |
| **Publicly Verifiable Rules** | On-chain enforced | `StockVeilMerkle` inclusion of `(0x00, chainId, vault, roundId, nullifier, claimSigner)`, valid ECDSA signature by `claimSigner` over `freshRecipient` (blocks mempool front-running!), single-use `nullifier`, and strict multi-round ERC20 balance reservation solvency |

---

## 3. Known Limitations (Honest Disclosure)

1. **Snapshot & Valuation Authentication Boundary**: `StockVeilPortfolioVerifier` proves mathematical predicates over supplied Pedersen commitments. Proving that committed values genuinely correspond to live on-chain `Stock4TaxToken` balances at a given block and price requires an attested commitment source (signed snapshot oracle or storage-proof verifier)—`contextId` alone does not authenticate balances.
2. **Coordinator & Publisher Trust**: In v1, the epoch coordinator (Flow 1) and perk snapshot publisher (Flow 3) assert anonymity-set counts and build Merkle trees off-chain. Replacing them with on-chain deposit-tree insertion or ZK storage proofs is explicitly scheduled in our Next Milestone.
3. **Wallet & Network-Layer OpSec**: Fixed denominations hide size variance, not transaction senders. If a user funds a "fresh" `trader` or `freshRecipient` address directly from their main wallet or submits via a logging RPC without a relayer/mixnet, linkability can be recovered externally.
4. **Scaled Slack Bit-Width Ceiling**: The `maxSingleAssetBps * total - 10000 * v_i` concentration equation scales USD cents by `10,000`. Under `rangeBits <= 32`, scaled slacks must fit `0 .. 2^32 - 1` (e.g., `$1,000` baskets with 45% cap have max slack `300,000,000` < `2^29`, fitting cleanly in 29–32 bits; ultra-large institutional baskets require scaling units to whole USD or moving to Bulletproofs/Groth16).
5. **On-Chain Verification Gas**: Verifying 9 × 32-bit Sigma OR proofs directly via EVM `0x06`/`0x07` consumes ~`12.7M–14.1M gas` locally—valid on BSC's large block gas limit, but best suited for periodic attestations or off-chain verification until migrated to a succinct Groth16/Bulletproofs circuit.

---

## 4. Misuse Risks & Compliance Guardrails

Privacy tools in on-chain finance carry dual-use risks. StockVeil intentionally constrains scope to prevent illicit abuse:

| Misuse Risk | Mitigation / Guardrail Built into StockVeil |
|---|---|
| **Unrestricted Value Laundering / Mixer Abuse** | StockVeil is **NOT** a general-purpose shielded value pool or arbitrary-amount mixer. `StockVeilTradeModule` only gates bounded fixed-denomination primary OpenFour token purchases during a finite launch window (`<= 7 days`, enforced by `StockVeilPresetValidator`), and `StockVeilTaxVault` only disburses fixed per-holder royalty perks from `Stock4TaxToken` tax streams. |
| **Fake Privacy / 1-User Anonymity Theater** | `StockVeilPresetValidator` enforces `minAnonymitySet >= bounds.minAnonymitySet` (e.g. `>= 4`) and cross-checks `trade.minAnonymitySet == customData.minAnonymitySet`; `StockVeilTradeModule` independently refuses epochs below the threshold. |
| **Sybil Farming via Repeated Disclosures or Multiple Perks** | Every flow enforces domain-separated single-use nullifiers (`nullifierSpent`, `usedNullifiers`, per-round vault nullifiers), and `StockVeilPortfolioVerifier` rejects duplicate commitment points and dust-position gaming via explicit per-asset floors. |
| **Cross-Chain / Front-Run Proof Theft** | Every Merkle leaf, ECDSA claim signature, and BN254 Fiat-Shamir transcript binds `block.chainid`, the contract address, and the intended subject/recipient, making stolen mempool proofs useless to attackers. |
| **Auditability for Protocol & Compliance Teams** | Aggregate public invariants (`totalShieldedBuyVolume`, `totalShieldedTickets`, `receivedTaxByAsset`, `reservedRewards`, and `4Stock → bStock` SIH cutover logs) remain 100% transparent and auditable on BNB Chain. |
