const { ethers, network } = require("hardhat");
const { launch, setupVault, basket } = require("./localFixtures");
const { proveBasket } = require("./bn254Prover");
const { id } = ethers;

async function main() {
  if (!["hardhat", "localhost"].includes(network.name)) throw new Error("Local demo only");
  const gas = {};
  async function run(label, tx) {
    const receipt = await (await tx).wait();
    gas[label] = receipt.gasUsed.toString();
  }
  const m = await launch();
  await run("Publish epoch", m.publish());
  await run("Shielded buy", m.core.connect(m.alice).trade(100, true, m.tickets[0]));
  await network.provider.send("evm_increaseTime", [900]);
  await run("Public buy", m.core.connect(m.bob).trade(45, true, "0x"));
  await (await m.token.connect(m.alice).approve(m.core.target, 10)).wait();
  await run("Public sell", m.core.connect(m.alice).trade(10, false, "0x"));
  await run("Migration", m.core.migrate());
  await run("SIH cutover snapshot", m.data.connect(m.coordinator).recordSihCutover(
    m.quote.target, m.next.target, id("mock-pool"), id("mock-holders")));

  const v = await setupVault();
  async function tax(asset) {
    await (await asset.mint(v.vault.target, 200)).wait();
    await run(`${await asset.name()} tax receipt`, v.vault.connect(v.taxToken).onERC20TaxReceived(asset.target, 200));
  }
  await tax(v.quote);
  await run("Vault quote cutover", v.vault.connect(v.publisher).recordQuoteCutover(v.next.target));
  await tax(v.next);
  await run("Publish perk round", v.vault.connect(v.publisher).publishPerkRound(v.tree.root, v.next.target, 100, 2));
  await run("Relayed perk claim", v.vault.connect(v.relayer).claimPerk(...v.claim));

  const { verifier, labels, inputs } = await basket();
  const args = proveBasket(inputs);
  await run("Basket (4 assets, 32 bits)", verifier.verifyBasketRules(...args, { gasLimit: 16_700_000 }));
  const rows = [];
  function row(privateView, publicView, rules) {
    rows.push({ "Trader Private View": privateView, "Public BSC Observer View": publicView, "On-Chain Verified Rules": rules });
  }
  row("Ticket from coordinator", "Trader, path, nullifier, 100 raw units", `${await m.data.totalShieldedTickets()} spent; set count >= 3; fixed size`);
  row("Later public trade", "Wallet and trade amounts visible", `Window ended; sold ${await m.data.totalSellVolume()} raw units`);
  row("4Stock -> bStock", "Quotes, pool ID and snapshot root", "Coordinator recorded post-migration");
  row("Holder owns one-time key", "Claim key, relayer and recipient visible", `Signed destination; paid ${await v.next.balanceOf(v.recipient.address)} units`);
  labels.forEach((name, i) => row(`${name}: $${inputs.balances[i] / 100n}`, `Commitment ${i + 1}, not its opening`,
    i < 3 ? "Weight <= 45%; value >= $100" : "Weight <= 45%; value >= $0"));
  row("Portfolio: $1,000", "Subject, rules, commitments and proofs", `Total >= $900; used: ${await verifier.usedNullifiers(inputs.nullifier)}`);
  console.log("StockVeil | Local OpenFour simulation (not a live BSC transaction)");
  console.table(rows);
  console.log("Gas used on local Hardhat (proof randomness affects calldata):");
  console.table(gas);
  console.log("Trust: coordinator set counts, publisher eligibility, independently authenticated asset identities and valuations.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
