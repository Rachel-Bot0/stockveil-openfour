import { useState } from 'react'
import preset from '../../../presets/stockveil.json'
import { Heading, Row } from './Shared'

const threats = [
  ['Shielded trade', 'Registration history is not stored against the trader. Uniform tickets reduce size variation.', 'Coordinator sees enrollment. Observers see the trading address, transfers, path, timing and nullifier.', 'Recompute the chain/token/epoch leaf. Check its path, amount, declared count, cap and spent set.'],
  ['Portfolio', 'Balance openings and blinders stay in the browser.', 'The public sees commitments, subject, thresholds, bit width, context, proofs and nullifier.', 'Use the public statement to verify both Sigma branches per bit, recombination, total, caps and floors.'],
  ['Holder perk', 'The main holder key is absent from claim calldata.', 'Publisher can know ownership. Relayer and observers see the claim key, recipient, reward and signature.', 'Verify round membership, available claims and signer recovery over the chain, vault, round, nullifier and recipient.'],
  ['SIH cutover', 'Individual holder records can stay off-chain.', 'Pool ID, snapshot root, quote and fee receipts are public.', 'Follow Stock4SihManager.MemePoolCreated for the active pool. Check authorized records, not a second migration event.'],
]
const reality = [
  ['Browser cryptography', 'Real', 'BN254 G1, Pedersen commitments, Keccak Merkle trees, Sigma OR proofs, ephemeral ECDSA keys and recovery.'],
  ['Markets & settlement', 'Simulated', 'Synthetic USD values, ticket execution, quote migration, liquidity, notifications, balances, snapshots and payouts. No RPC or wallet.'],
  ['Contract execution', 'Local Hardhat', 'Solidity 0.8.24 · viaIR · optimizer 200 runs. Local mock core and ERC20 inventory, not a live OpenFour deployment.'],
  ['Reference addresses', 'BSC references', 'From the OpenFour 4Stock SIH quote cutover documentation. Explorer links are informational.'],
]
const gas = [['Publish epoch',75599],['Shielded buy',233199],['Public buy',127369],['Public sell',112059],['Migration',178008],['SIH cutover snapshot',101059],['4Stock tax receipt',48503],['Vault quote cutover',50255],['bStock tax receipt',50635],['Publish perk round',170388],['Relayed perk claim',127081],['4 assets · 32 bits',14067810]] as const
function Matrix({head, rows}: {head: string[]; rows: string[][]}) {
  return <div className="table"><table><thead><tr>{head.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>
    {rows.map(row => <tr key={row[0]}>{row.map((text,i) => <td key={i} data-label={head[i]}>{text}</td>)}</tr>)}
  </tbody></table></div>
}
export default function Transparency() {
  const [slot, select] = useState('trade')
  const modules: Record<string, unknown> = {...preset.modules, taxVault:preset.taxVault, validator:preset.validator, create:preset.create, 'Full preset':preset}
  return <div className="stack">
    <section className="of-panel"><Heading icon="shield-check">Privacy &amp; Threat Model Matrix</Heading><Matrix rows={threats} head={['Flow','What stays private','Who can still see what','How anyone verifies rules']}/></section>
    <section className="of-panel"><Heading icon="triangle-alert">Known Limitations &amp; Misuse Risks</Heading>
      <ul><li>Fixed size does not prevent wallet clustering, timing correlation, repeated purchases or copy trading. Counts are asserted, not proof of distinct people.</li>
      <li>Self-reported commitments do not authenticate ownership, prices or unique instruments. Require an independently authenticated, ordered snapshot and policy. Repeated disclosures can narrow value ranges.</li>
      <li>Reusing a signer or funding the recipient from a known account can link a claim. A dishonest publisher can omit eligible users. A fresh nullifier is not proof of a unique person.</li>
      <li>Local state disappears on reset or reload. Use synthetic values only. The suite has not been independently audited.</li></ul>
    </section>
    <section className="of-panel"><Heading icon="database">Real vs Simulated Components</Heading><Matrix head={['Component','Status','Scope']} rows={reality}/></section>
    <div className="of-grid of-grid-2 panels">
      <section className="of-panel"><Heading icon="activity" extra={<b className="green">51/51 passing</b>}>Hardhat Benchmarks</Heading>
        <p>28 OpenFour · 13 BN254 &amp; portfolio · 10 vault tests<br/>solc 0.8.24 · Gas used in a recorded local run of <code>scripts/run-e2e-simulation.js</code>. Proof randomness affects calldata.</p>
        {gas.map(([name,value]) => <Row key={name} name={name}>{value.toLocaleString('en-US')} gas</Row>)}</section>
      <section className="of-panel"><Heading icon="code-xml">OpenFour Preset Inspector</Heading><p><code>presets/stockveil.json</code> · v{preset.version}</p>
        <label className="of-label">Schema section<select className="of-select" value={slot} onChange={e => select(e.target.value)}>{Object.keys(modules).map(k => <option key={k}>{k}</option>)}</select></label>
        <pre>{JSON.stringify(modules[slot],null,2)}</pre>
        <p>The trade and custom data modules plug into the standard curve and vault. The separate perk TaxVault uses the Stock4TaxToken founder-tax path.</p>
        <p>Reference schema only: the local validator constructor takes the minimum anonymity set, not the full bounds object.</p></section>
    </div>
  </div>
}
