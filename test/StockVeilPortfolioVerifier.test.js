const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { deploy, basket } = require("../scripts/localFixtures");
const { P, Q, G, H, RANGE_DOMAIN, commit, proveRange, proveBasket } = require("../scripts/bn254Prover");
const gas = { gasLimit: 16_700_000 };
const empty = { bitCommitments: [], a0: [], a1: [], e0: [], s0: [], s1: [] };

async function primitives() { return deploy("MockBN254"); }
async function example() {
  const f = await basket();
  const args = proveBasket({ ...f.inputs, balances: [2, 2], minTotalUsdCents: 4,
    maxSingleAssetBps: 5000, minDiversifiedAssets: 2, minAssetFloorUsdCents: 2, rangeBits: 1 });
  return { ...f, args };
}

// Independent adversarial fixture. Supply a real proof of the low 16 bits of
// each signed slack. All earlier predicates have valid transcripts, so the
// rejection must occur at the intended comparison, not at domain binding.
function truncatedProofs(f, first, second, threshold, cap, floor) {
  const balances = [first, second], blinds = [7n, 13n];
  const total = first + second;
  const { chainId, verifier, subject, contextId, nullifier } = f.inputs;
  const abi = ethers.AbiCoder.defaultAbiCoder();
  const hash = (types, values) => ethers.keccak256(abi.encode(types, values));
  const points = balances.map((v, i) => commit(v, blinds[i]));
  const rules = [threshold, cap, 2, floor, 16];
  const domain = hash(["bytes32", "uint256", "address", "address", "bytes32", "bytes32", "bytes32", "bytes32"],
    [RANGE_DOMAIN, chainId, verifier, subject, contextId, nullifier,
      hash(["tuple(uint256 x,uint256 y)[]"], [points]),
      hash(["uint256", "uint16", "uint8", "uint256", "uint8"], rules)]);
  const proof = (v, r) => proveRange(BigInt.asUintN(16, v), r, 16, domain);
  return [contextId, nullifier, points, ...rules, proof(total - threshold, 20n),
    balances.map((v, i) => proof(cap * total - 10000n * v, cap * 20n - 10000n * blinds[i])),
    balances.map((v, i) => proof(v - floor, blinds[i]))];
}

describe("StockVeil BN254 and portfolio rules", function () {
  this.timeout(120000);
  it("matches G and the first try-and-increment H with even y on chain", async function () {
    const { verifier } = await loadFixture(basket);
    const bn = await loadFixture(primitives);
    const g = await verifier.generatorG(), h = await verifier.generatorH();
    expect([...g]).to.deep.equal([1n, 2n]);
    expect([...h]).to.deep.equal([H.toAffine().x, H.toAffine().y]);
    expect(h.x).to.equal(BigInt(ethers.id("StockVeil:BN254:Pedersen:H:v1")) % P + 1n);
    expect(h.y % 2n).to.equal(0n);
    expect(h.y ** 2n % P).to.equal((h.x ** 3n + 3n) % P);
    expect(await bn.isOnCurve([...h])).to.be.true;
    expect(await bn.isOnCurve([1, P + 2n])).to.be.false;
    expect(await bn.isOnCurve([1, 1])).to.be.false;
  });
  it("matches noble commitments including the identity and zero scalars", async function () {
    const bn = await loadFixture(primitives);
    for (const [v, r] of [[0, 0], [0, 1], [1, 0], [Q, Q], [12345, 7654321]]) {
      const p = commit(v, r);
      expect([...(await bn.commit(v, r))]).to.deep.equal([p.x, p.y]);
    }
  });
  it("verifies boundary openings, including zero with no blinder", async function () {
    const bn = await loadFixture(primitives);
    for (const [bits, v, r] of [[1, 0, 0], [1, 1, 0], [24, 123456, 10], [32, 4294967295n, 9]]) {
      expect(await bn.verifyRangeProof(commit(v, r), bits, proveRange(v, r, bits))).to.be.true;
    }
    expect(() => proveRange(-1, 1, 32)).to.throw(RangeError);
    expect(() => proveRange(65536, 1, 16)).to.throw(RangeError);
  });
  it("rejects invalid bits, dimensions, untrusted points and noncanonical scalars", async function () {
    const bn = await loadFixture(primitives);
    const c = commit(2, 11), p = proveRange(2, 11, 2);
    for (const bits of [0, 1, 33]) expect(await bn.verifyRangeProof(c, bits, p)).to.be.false;
    expect(await bn.verifyRangeProof([0, 1], 2, p)).to.be.false;
    for (const field of Object.keys(p)) {
      expect(await bn.verifyRangeProof(c, 2, { ...p, [field]: p[field].slice(1) })).to.be.false;
      const bad = typeof p[field][0] === "bigint" ? Q + p[field][0] : [1, 1];
      expect(await bn.verifyRangeProof(c, 2, { ...p, [field]: p[field].with(0, bad) })).to.be.false;
    }
  });
  it("checks both OR responses, transcript, and weighted recombination", async function () {
    const bn = await loadFixture(primitives);
    const c = commit(1, 0), p = proveRange(1, 0, 1);
    for (const field of ["s0", "s1", "e0"]) {
      const bad = { ...p, [field]: [(p[field][0] + 1n) % Q] };
      expect(await bn.verifyRangeProof(c, 1, bad)).to.be.false;
    }
    expect(await bn.verifyRangeProof(commit(1, 9), 1, proveRange(1, 9, 1, ethers.ZeroHash))).to.be.false;
    // B = G, so the real branch has public key zero: changing C leaves both
    // equations valid, but sum(B_i * 2^i) must still match C.
    expect(await bn.verifyRangeProof(commit(0, 0), 1, p)).to.be.false;
  });
  it("attests 4NVDA/4TSLA/4AAPL/4MSTR, $900 minimum, 45% cap and three $100 floors", async function () {
    const { verifier, inputs } = await loadFixture(basket);
    const args = proveBasket(inputs);
    await expect(verifier.verifyBasketRules(...args, gas)).to.emit(verifier, "PortfolioRulesVerified");
    const meta = await verifier.attestations(inputs.nullifier);
    expect(meta.contextId).to.equal(inputs.contextId);
    expect(meta.subject).to.equal(inputs.subject);
    expect(meta.basketHash).not.to.equal(ethers.ZeroHash);
    expect(meta.rulesHash).not.to.equal(ethers.ZeroHash);
    expect(await verifier.usedNullifiers(inputs.nullifier)).to.be.true;
  });
  it("accepts exact equality at all bounds once and rejects replay", async function () {
    const { verifier, args } = await loadFixture(example);
    await verifier.verifyBasketRules(...args);
    await expect(verifier.verifyBasketRules(...args)).to.be.revertedWithCustomError(verifier, "ReplayedNullifier");
  });
  it("binds context, subject, rules, and nullifier even for the same basket", async function () {
    const { verifier, args, other } = await loadFixture(example);
    for (const changed of [args.with(0, ethers.id("other")), args.with(1, ethers.id("relabel")), args.with(4, 5001)]) {
      await expect(verifier.verifyBasketRules(...changed)).to.be.revertedWithCustomError(verifier, "InvalidTotalProof");
    }
    await expect(verifier.connect(other).verifyBasketRules(...args)).to.be.revertedWithCustomError(verifier, "InvalidTotalProof");
    expect(await verifier.usedNullifiers(args[1])).to.be.false;
  });
  it("rejects forged, duplicate and off-curve commitments", async function () {
    const { verifier, args } = await loadFixture(example);
    const changed = p => verifier.verifyBasketRules(...args.with(2, args[2].with(1, p)));
    await expect(changed(G.toAffine())).to.be.revertedWithCustomError(verifier, "InvalidTotalProof");
    await expect(changed(args[2][0])).to.be.revertedWithCustomError(verifier, "InvalidCommitment").withArgs(1);
    await expect(changed([1, 1])).to.be.revertedWithCustomError(verifier, "InvalidCommitment").withArgs(1);
  });
  it("rejects vacuous caps, short arrays and out-of-domain public thresholds", async function () {
    const { verifier, args } = await loadFixture(example);
    for (const [i, v] of [[3, Q + 4n], [4, 0], [4, 10001], [5, 3], [6, 0], [6, Q + 2n], [7, 33], [9, [empty]], [10, []]]) {
      await expect(verifier.verifyBasketRules(...args.with(i, v))).to.be.revertedWithCustomError(verifier, "InvalidRules");
    }
  });
  for (const [name, values, error] of [
    ["negative total slack disguised as 65535", [2n, 2n, 5n, 5000n, 1n], "InvalidTotalProof"],
    ["75% position under a 50% cap", [3n, 1n, 3n, 5000n, 1n], "InvalidCapProof"],
    ["dust position below the floor", [1n, 4n, 5n, 8000n, 2n], "InvalidFloorProof"],
  ]) {
    it(`rejects ${name} on chain`, async function () {
      const f = await loadFixture(basket);
      const args = truncatedProofs(f, ...values);
      await expect(f.verifier.verifyBasketRules(...args, gas)).to.be.revertedWithCustomError(f.verifier, error);
      expect(await f.verifier.usedNullifiers(args[1])).to.be.false;
    });
  }
});

