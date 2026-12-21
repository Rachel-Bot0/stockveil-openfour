// Shared local deployments and deterministic example inputs (never use demo keys/nullifiers in production).
const { ethers } = require("hardhat");
const { id, ZeroHash, AbiCoder } = ethers;
const { computeTicketLeaf, computePerkLeaf, encodeTicket, merkleTree, signClaim } = require("./bn254Prover");
const abi = AbiCoder.defaultAbiCoder();

async function deploy(name, ...args) {
  const contract = await ethers.deployContract(name, args);
  return contract.waitForDeployment();
}

function launchParams(quote, coordinator, trade = {}, data = {}) {
  const t = { ticketTokenAmount: 100, shieldedWindowDuration: 900, maxTicketsPerEpoch: 2,
    minAnonymitySet: 3, buyFeeBps: 75, sellFeeBps: 125, feeRecipient: coordinator, ...trade };
  const d = { initialCommitmentRoot: ZeroHash, epochDuration: 300, minAnonymitySet: 3, coordinator, ...data };
  return { name: "StockVeil", symbol: "VEIL", tokenUri: "", maxSupply: 10000, saleAmount: 10000,
    raiseAmount: 10000, quoteAsset: quote, tokenSalt: ZeroHash, tokenParams: "0x", vaultParams: "0x",
    curveParams: "0x", migrateParams: "0x",
    tradeParams: abi.encode(["uint256", "uint256", "uint256", "uint256", "uint16", "uint16", "address"], Object.values(t)),
    customDataParams: abi.encode(["bytes32", "uint256", "uint256", "address"], Object.values(d)) };
}

async function launch() {
  const [owner, coordinator, alice, bob, carol] = await ethers.getSigners();
  const { chainId } = await ethers.provider.getNetwork();
  const quote = await deploy("MockERC20", "4Stock", "4STOCK");
  const next = await deploy("MockERC20", "bStock", "BSTOCK");
  const validator = await deploy("StockVeilPresetValidator", 3);
  const tradeImpl = await deploy("StockVeilTradeModule");
  const dataImpl = await deploy("StockVeilCustomDataModule");
  const core = await deploy("MockOpenFourCore", validator.target, tradeImpl.target, dataImpl.target);
  const params = launchParams(quote.target, coordinator.address);
  await (await core.createToken(params)).wait();
  const token = await ethers.getContractAt("MockOpenFourToken", await core.token());
  const trade = tradeImpl.attach(await core.tradeModule());
  const data = dataImpl.attach(await core.customData());
  const traders = [alice, bob, carol];
  const nullifiers = traders.map((_, i) => id(`demo-ticket-${i}`));
  const tree = merkleTree(traders.map((s, i) => computeTicketLeaf(chainId, token.target, 1, nullifiers[i], s.address)));
  const tickets = traders.map((_, i) => encodeTicket(1, nullifiers[i], tree.proof(i)));
  const publish = () => data.connect(coordinator).publishEpochRoot(1, tree.root, traders.length);
  return { owner, coordinator, alice, bob, carol, chainId, quote, next, validator, core, params, token,
    trade, data, nullifiers, tree, tickets, publish };
}

async function setupVault() {
  const [registry, owner, publisher, author, taxToken, relayer, recipient, signer, other] = await ethers.getSigners();
  const { chainId } = await ethers.provider.getNetwork();
  const quote = await deploy("MockERC20", "4Stock", "4STOCK");
  const next = await deploy("MockERC20", "bStock", "BSTOCK");
  const vault = await deploy("StockVeilTaxVault");
  const init = [taxToken.address, quote.target, owner.address, [],
    abi.encode(["address", "address"], [publisher.address, author.address])];
  await (await vault.initialize(...init)).wait();
  const nullifier = id("demo-perk");
  const tree = merkleTree([computePerkLeaf(chainId, vault.target, 1, nullifier, signer.address),
    computePerkLeaf(chainId, vault.target, 1, id("second-perk"), other.address)]);
  const signature = await signClaim(signer, chainId, vault.target, 1, nullifier, recipient.address);
  const claim = [1, nullifier, signer.address, recipient.address, tree.proof(0), signature];
  return { registry, owner, publisher, author, taxToken, relayer, recipient, signer, other, chainId,
    quote, next, vault, init, nullifier, tree, claim };
}

async function basket() {
  const [subject, other] = await ethers.getSigners();
  const verifier = await deploy("StockVeilPortfolioVerifier");
  const { chainId } = await ethers.provider.getNetwork();
  const labels = ["4NVDA", "4TSLA", "4AAPL", "4MSTR"];
  const inputs = { chainId, verifier: verifier.target, subject: subject.address, contextId: id(labels.join(":")),
    nullifier: id("demo-attestation"), balances: [35000n, 30000n, 20000n, 15000n],
    minTotalUsdCents: 90000, maxSingleAssetBps: 4500, minDiversifiedAssets: 3,
    minAssetFloorUsdCents: 10000, rangeBits: 32 };
  return { verifier, subject, other, labels, inputs };
}

module.exports = { deploy, launchParams, launch, setupVault, basket };
