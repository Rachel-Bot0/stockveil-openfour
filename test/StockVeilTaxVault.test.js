const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const { setupVault } = require("../scripts/localFixtures");
const { signClaim, computePerkLeaf } = require("../scripts/bn254Prover");

async function funded() {
  const f = await setupVault();
  await f.quote.mint(f.vault.target, 200);
  await f.vault.connect(f.publisher).publishPerkRound(f.tree.root, f.quote.target, 100, 2);
  return f;
}

describe("StockVeil private perk vault", function () {
  it("initializes the official base once, with registered type, publisher and author", async function () {
    const f = await loadFixture(setupVault);
    expect(await f.vault.owner()).to.equal(f.owner.address);
    expect(await f.vault.taxVaultToken()).to.equal(f.taxToken.address);
    expect(await f.vault.taxVaultQuote()).to.equal(f.quote.target);
    expect(await f.vault.authorWallet()).to.equal(f.author.address);
    expect(await f.vault.snapshotPublisher()).to.equal(f.publisher.address);
    expect(await f.vault.taxVaultTypeId()).to.equal(ethers.id("taxvault.stock_veil.private_perks"));
    await expect(f.vault.initialize(...f.init)).to.be.revertedWith("Initializable: contract is already initialized");
  });
  it("describes flat taxVault params", async function () {
    const { vault } = await loadFixture(setupVault);
    const schema = await vault.moduleEncodeSchema();
    expect(schema.kind).to.equal("taxVault");
    expect(schema.version).to.equal(1);
    expect(schema.params.map(p => [p.name, p.abiType])).to.deep.equal([["snapshotPublisher", "address"], ["authorWallet_", "address"]]);
  });
  it("counts 4Stock notifications from token and initializer only", async function () {
    const f = await loadFixture(setupVault);
    await f.quote.mint(f.vault.target, 30);
    await f.vault.onERC20TaxReceived(f.quote.target, 10);
    await f.vault.connect(f.taxToken).onERC20TaxReceived(f.quote.target, 20);
    await expect(f.vault.connect(f.owner).onERC20TaxReceived(f.quote.target, 5)).to.be.revertedWith("BaseTaxVault: unauthorized caller");
    expect(await f.vault.receivedTaxByAsset(f.quote.target)).to.equal(30);
  });
  it("rejects wrong and zero assets, then accepts both quotes after cutover", async function () {
    const f = await loadFixture(setupVault);
    for (const asset of [ethers.ZeroAddress, f.next.target]) {
      await expect(f.vault.onERC20TaxReceived(asset, 10)).to.be.revertedWith("BaseTaxVault: wrong asset");
    }
    await f.vault.connect(f.owner).recordQuoteCutover(f.next.target);
    await f.next.mint(f.vault.target, 12);
    await f.vault.onERC20TaxReceived(f.next.target, 12);
    await f.vault.onERC20TaxReceived(f.quote.target, 7);
    expect(await f.vault.receivedTaxByAsset(f.next.target)).to.equal(12);
    expect(await f.vault.receivedTaxByAsset(f.quote.target)).to.equal(7);
    await expect(f.vault.connect(f.publisher).recordQuoteCutover(f.next.target)).to.be.revertedWith("invalid cutover");
  });
  it("rejects unauthorized cutovers and round publication", async function () {
    const f = await loadFixture(setupVault);
    await expect(f.vault.recordQuoteCutover(f.next.target)).to.be.revertedWithCustomError(f.vault, "UnauthorizedPublisher");
    await expect(f.vault.publishPerkRound(f.tree.root, f.quote.target, 100, 1)).to.be.revertedWithCustomError(f.vault, "UnauthorizedPublisher");
  });
  it("reserves the full balance across overlapping rounds", async function () {
    const f = await loadFixture(funded);
    const vault = f.vault.connect(f.owner);
    expect(await vault.reservedByAsset(f.quote.target)).to.equal(200);
    await expect(vault.publishPerkRound(f.tree.root, f.quote.target, 1, 1)).to.be.revertedWithCustomError(vault, "InsufficientBacking");
    await vault.claimPerk(...f.claim);
    await expect(vault.publishPerkRound(f.tree.root, f.quote.target, 1, 1)).to.be.revertedWithCustomError(vault, "InsufficientBacking");
  });
  it("allows a relayer to pay a fresh recipient without a holder address", async function () {
    const f = await loadFixture(funded);
    await expect(f.vault.connect(f.relayer).claimPerk(...f.claim)).to.emit(f.vault, "PerkClaimed")
      .withArgs(1, f.nullifier, f.recipient.address);
    expect(await f.quote.balanceOf(f.recipient.address)).to.equal(100);
    expect(await f.quote.balanceOf(f.relayer.address)).to.equal(0);
    expect(await f.vault.reservedByAsset(f.quote.target)).to.equal(100);
    expect((await f.vault.rounds(1)).claims).to.equal(1);
  });
  it("rejects mempool recipient substitution without consuming the nullifier", async function () {
    const f = await loadFixture(funded);
    await expect(f.vault.claimPerk(...f.claim.with(3, f.other.address))).to.be.revertedWithCustomError(f.vault, "InvalidSignature");
    expect(await f.vault.claimed(1, f.nullifier)).to.be.false;
  });
  it("rejects substituted signers and paths", async function () {
    const f = await loadFixture(funded);
    for (const args of [f.claim.with(2, f.other.address), f.claim.with(4, [])]) {
      await expect(f.vault.claimPerk(...args)).to.be.revertedWithCustomError(f.vault, "InvalidMembership");
    }
  });
  it("rejects a double claim and binds signatures to the round", async function () {
    const f = await loadFixture(funded);
    await f.vault.claimPerk(...f.claim);
    await expect(f.vault.claimPerk(...f.claim)).to.be.revertedWithCustomError(f.vault, "AlreadyClaimed");
    const leaf = computePerkLeaf(f.chainId, f.vault.target, 2, f.nullifier, f.signer.address);
    await f.quote.mint(f.vault.target, 100);
    await f.vault.connect(f.publisher).publishPerkRound(leaf, f.quote.target, 100, 1);
    const args = f.claim.with(0, 2).with(4, []);
    await expect(f.vault.claimPerk(...args)).to.be.revertedWithCustomError(f.vault, "InvalidSignature");
    const signature = await signClaim(f.signer, f.chainId, f.vault.target, 2, f.nullifier, f.recipient.address);
    await f.vault.claimPerk(...args.with(5, signature));
    await expect(f.vault.claimPerk(...args.with(1, ethers.id("another")))).to.be.revertedWithCustomError(f.vault, "InvalidRound");
  });
});
