const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");
const { launch, launchParams, deploy } = require("../scripts/localFixtures");
const { encodeTicket } = require("../scripts/bn254Prover");
const { ZeroAddress, ZeroHash, id } = ethers;

async function ready() {
  const f = await launch();
  await f.publish();
  return f;
}
async function preview(f, overrides = {}) {
  return f.trade.evaluate({ token: f.token.target, trader: f.alice.address, amount: 100, isBuy: true,
    timestamp: await f.trade.launchTimestamp(), blockNumber: 1, remainingForSale: 10000, totalRaised: 0,
    curveQuote: 100, proof: f.tickets[0], ...overrides });
}
async function denied(f, name, overrides = {}) {
  const res = await preview(f, overrides);
  expect(res.allowed).to.equal(false);
  expect(res.revertData).to.equal(f.trade.interface.encodeErrorResult(`StockVeil${name}`));
}

describe("StockVeil OpenFour modules", function () {
  it("binds both clones, freezes versions, and round-trips params", async function () {
    const f = await loadFixture(launch);
    expect(await f.trade.getInitParams()).to.equal(f.params.tradeParams);
    expect(await f.trade.launchTimestamp()).to.equal(await time.latest());
    for (const [mod, tag] of [[f.trade, "module.trade.stock_veil"], [f.data, "module.data.stock_veil"]]) {
      expect(await mod.token()).to.equal(f.token.target);
      expect(await mod.fourCore()).to.equal(f.core.target);
      expect(await mod.descriptor()).to.deep.equal([id(tag).slice(0, 18), tag, "1.0.0"]);
      await expect(mod.init(f.owner.address, f.owner.address, "0x", "2")).to.be.revertedWith("Initializable: contract is already initialized");
    }
  });

  it("advertises exact flat parameter order and types", async function () {
    const f = await loadFixture(launch);
    for (const [mod, kind, names, types] of [
      [f.trade, "trade", "ticketTokenAmount shieldedWindowDuration maxTicketsPerEpoch minAnonymitySet buyFeeBps sellFeeBps feeRecipient",
        "uint256 uint256 uint256 uint256 uint16 uint16 address"],
      [f.data, "customData", "initialCommitmentRoot epochDuration minAnonymitySet coordinator", "bytes32 uint256 uint256 address"]]) {
      const schema = await mod.moduleEncodeSchema();
      expect(schema.kind).to.equal(kind);
      expect(schema.version).to.equal(1);
      expect(schema.params.map(p => p.name)).to.deep.equal(names.split(" "));
      expect(schema.params.map(p => p.abiType)).to.deep.equal(types.split(" "));
    }
  });

  it("accepts inclusive creation bounds and optional recipient for zero fees", async function () {
    const f = await loadFixture(launch);
    for (const trade of [{ ticketTokenAmount: 10000, shieldedWindowDuration: 604800, buyFeeBps: 1000 },
      { shieldedWindowDuration: 60, feeRecipient: ZeroAddress, buyFeeBps: 0, sellFeeBps: 0 }]) {
      await f.validator.validate(1, launchParams(f.quote.target, f.coordinator.address, trade, { epochDuration: 60 }));
    }
  });
  for (const [name, trade, data] of [
    ["zero denomination", { ticketTokenAmount: 0 }], ["above sale", { ticketTokenAmount: 10001 }],
    ["short window", { shieldedWindowDuration: 59 }], ["long window", { shieldedWindowDuration: 604801 }],
    ["small set", { minAnonymitySet: 2 }, { minAnonymitySet: 2 }], ["set mismatch", { minAnonymitySet: 4 }],
    ["zero ticket cap", { maxTicketsPerEpoch: 0 }], ["excess buy fee", { buyFeeBps: 1001 }],
    ["excess sell fee", { sellFeeBps: 1001 }], ["no recipient", { feeRecipient: ZeroAddress }],
    ["short epoch", {}, { epochDuration: 59 }], ["no coordinator", {}, { coordinator: ZeroAddress }],
  ]) {
    it(`rejects preset: ${name}`, async function () {
      const f = await loadFixture(launch);
      await expect(f.validator.validate(1, launchParams(f.quote.target, f.coordinator.address, trade, data)))
        .to.be.revertedWithCustomError(f.validator, "InvalidPreset");
    });
  }

  it("restricts publication and rejects small, empty or overwritten snapshots", async function () {
    const f = await loadFixture(launch);
    const data = f.data.connect(f.coordinator);
    await expect(f.data.publishEpochRoot(1, f.tree.root, 3)).to.be.revertedWithCustomError(data, "Unauthorized");
    await expect(data.publishEpochRoot(1, f.tree.root, 2)).to.be.revertedWithCustomError(data, "InvalidEpoch");
    await expect(data.publishEpochRoot(1, ZeroHash, 3)).to.be.revertedWithCustomError(data, "InvalidEpoch");
    await f.publish();
    await expect(f.publish()).to.be.revertedWithCustomError(data, "InvalidEpoch");
  });
  it("returns encoded missing-data errors even if the token returns no data", async function () {
    const f = await loadFixture(launch);
    const trade = await deploy("StockVeilTradeModule");
    await trade.init(f.owner.address, f.core.target, f.params.tradeParams, "1");
    await denied({ ...f, trade }, "MissingCustomData", { token: f.owner.address });
  });
  it("checks the anonymity bound independently of the preset", async function () {
    const f = await loadFixture(ready);
    const trade = await deploy("StockVeilTradeModule");
    await trade.init(f.token.target, f.core.target, launchParams(f.quote.target, f.owner.address, { minAnonymitySet: 4 }).tradeParams, "1");
    await denied({ ...f, trade }, "AnonymitySetTooSmall");
  });
  it("encodes unpublished epoch denial", async function () {
    await denied(await loadFixture(launch), "EpochNotPublished");
  });
  it("encodes invalid offsets, trailing bytes, truncated and overflowing ABI lengths", async function () {
    const f = await loadFixture(ready);
    const t = f.tickets[0];
    for (const proof of ["0x", "0x1234", t.slice(0, -64), t + "00", t + "00".repeat(32),
      t.slice(0, 130) + "00".repeat(32) + t.slice(194), t.slice(0, 194) + "ff".repeat(32) + t.slice(258)]) {
      await denied(f, "InvalidProofEncoding", { proof });
    }
  });
  it("returns fixed-denomination denial, bubbled verbatim only by core", async function () {
    const f = await loadFixture(ready);
    await denied(f, "FixedDenominationRequired", { amount: 99 });
    await expect(f.core.connect(f.alice).trade(101, true, f.tickets[0])).to.be.revertedWithCustomError(f.trade, "StockVeilFixedDenominationRequired");
  });
  it("locks min=max and records only aggregate execution and spent state", async function () {
    const f = await loadFixture(ready);
    const res = await preview(f);
    expect(res.allowed).to.equal(true);
    expect(res.minAmount).to.equal(100);
    expect(res.maxAmount).to.equal(100);
    expect(res.fees[0].bps).to.equal(75);
    expect(res.fees[0].recipient).to.equal(f.coordinator.address);
    await f.core.connect(f.alice).trade(100, true, f.tickets[0]);
    expect(await f.token.balanceOf(f.alice.address)).to.equal(100);
    expect(await f.data.epochTicketsUsed(1)).to.equal(1);
    expect(await f.data.totalShieldedTickets()).to.equal(1);
    expect(await f.data.totalShieldedBuyVolume()).to.equal(100);
    expect(await f.data.nullifierSpent(f.nullifiers[0])).to.be.true;
  });
  it("rejects global nullifier reuse", async function () {
    const f = await loadFixture(ready);
    await f.core.connect(f.alice).trade(100, true, f.tickets[0]);
    await denied(f, "NullifierAlreadySpent");
    await f.data.connect(f.coordinator).publishEpochRoot(2, f.tree.root, 3);
    await denied(f, "NullifierAlreadySpent", { proof: encodeTicket(2, f.nullifiers[0], []) });
  });
  it("rejects a copied ticket or altered path without spending it", async function () {
    const f = await loadFixture(ready);
    await denied(f, "InvalidMerkleProof", { trader: f.bob.address });
    await denied(f, "InvalidMerkleProof", { proof: encodeTicket(1, f.nullifiers[0], [ZeroHash]) });
    expect(await f.data.nullifierSpent(f.nullifiers[0])).to.be.false;
  });
  it("enforces per-epoch caps", async function () {
    const f = await loadFixture(ready);
    await f.core.connect(f.alice).trade(100, true, f.tickets[0]);
    await f.core.connect(f.bob).trade(100, true, f.tickets[1]);
    await denied(f, "EpochCapReached", { trader: f.carol.address, proof: f.tickets[2] });
  });
  it("pauses sells until the exact window boundary, then supports public trades", async function () {
    const f = await loadFixture(ready);
    const end = (await f.trade.launchTimestamp()) + 900n;
    await denied(f, "SellsPausedInShieldedWindow", { timestamp: end - 1n, isBuy: false });
    const res = await preview(f, { timestamp: end, isBuy: false, proof: "0x" });
    expect(res.allowed).to.be.true;
    expect(res.fees[0].bps).to.equal(125);
    await time.setNextBlockTimestamp(end);
    await f.core.connect(f.alice).trade(44, true, "0x");
    await f.token.connect(f.alice).approve(f.core.target, 7);
    await f.core.connect(f.alice).trade(7, false, "0x");
    expect(await f.data.totalSellVolume()).to.equal(7);
    expect(await f.data.totalPublicBuyVolume()).to.equal(44);
    expect(await f.data.totalShieldedTickets()).to.equal(0);
  });
  it("restricts both hooks to core", async function () {
    const { data, token, alice } = await loadFixture(launch);
    await expect(data.afterHook([token.target, alice.address, 1, 1, true, 1, 1, 1, 1, "0x"]))
      .to.be.revertedWithCustomError(data, "Unauthorized");
    await expect(data.onMigrate([alice.address, token.target, ZeroAddress, alice.address, 0, 0, 1]))
      .to.be.revertedWithCustomError(data, "Unauthorized");
  });
  it("takes a migration snapshot and records a one-time 4Stock -> bStock SIH cutover", async function () {
    const f = await loadFixture(ready);
    const args = [f.quote.target, f.next.target, id("pool"), id("snapshot")];
    const data = f.data.connect(f.coordinator);
    await expect(data.recordSihCutover(...args)).to.be.revertedWithCustomError(data, "InvalidCutover");
    await f.core.connect(f.alice).trade(100, true, f.tickets[0]);
    await f.core.migrate();
    expect(await data.migrated()).to.be.true;
    expect(await data.migratedAt()).to.equal(await time.latest());
    expect(await data.migrationTotalRaised()).to.equal(100);
    expect(await data.migrationRemainingForSale()).to.equal(9900);
    expect(await data.initialQuoteAsset()).to.equal(f.quote.target);
    await expect(f.data.recordSihCutover(...args)).to.be.revertedWithCustomError(data, "Unauthorized");
    await expect(data.recordSihCutover(...args)).to.emit(data, "SihCutover").withArgs(...args);
    expect(await data.holderSnapshotRoot()).to.equal(args[3]);
    expect(await data.activeCutoverQuote()).to.equal(args[1]);
    await expect(data.recordSihCutover(...args)).to.be.revertedWithCustomError(data, "InvalidCutover");
  });
});
