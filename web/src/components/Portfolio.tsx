import { useEffect, useRef, useState } from 'react'
import { id } from 'ethers'
import { CHAIN, randomWord, slacks, type Affine, type BasketInput } from '../crypto/stockveilCrypto'
import { Icon } from './Icon'
import { AssetIcon, assets, Hash, Heading, Result, Row, usd } from './Shared'

const presets = [
  { name: 'Compliant Balanced Basket ($1,000)', values: [350, 300, 200, 150] },
  { name: 'Concentrated Whale (75% in 4NVDA — Fails Cap)', values: [750, 100, 100, 50] },
  { name: 'Below Threshold ($650 — Fails Min)', values: [200, 180, 150, 120] },
  { name: 'Dust Gaming ($10 in 4AAPL — Fails Floor)', values: [400, 300, 10, 290] },
]
const fields = ['Min Total USD', 'Max Single-Asset Cap %', 'Min Diversified Assets', 'Min Asset Floor USD']
const defaults = ['900', '45', '3', '100']
type Output = { points: Affine[]; proveMs: number; verifyMs: number; bits: number; nullifier: string }
const cents = (s: string) => BigInt(Math.round(Number(s)*100))
const valid = (s: string) => /^\d+(\.\d{1,2})?$/.test(s) && +s <= 42949672.95
function policy(values: string[], controls: string[], bits: number) {
  const [minimum, cap, count, floor] = controls
  if (![...values, ...controls].every(valid) || +cap <= 0 || +cap > 100 || !/^[1-4]$/.test(count) || +floor <= 0)
    return {error: 'Enter nonnegative amounts with up to two decimals, a positive floor, 1–4 assets and a cap above 0% up to 100%.'}
  const p = {balances: values.map(cents), minTotalUsdCents: cents(minimum), maxSingleAssetBps: Number(cents(cap)),
    minDiversifiedAssets: +count, minAssetFloorUsdCents: cents(floor), rangeBits: bits}
  const delta = slacks(p)
  const bad = delta.findIndex(x => x < 0n)
  if (bad === 0) return { error: `Below threshold. Total must reach ${usd(+minimum)}.` }
  if (bad > 0 && bad <= 4) return {error: `Concentration cap failed. ${assets[bad-1]} exceeds ${cap}%.`}
  if (bad > 4) return {error: `Diversification floor failed. ${assets[bad-5]} is below ${usd(+floor)} in the first ${count} positions.`}
  const width = Math.max(bits, ...delta.map(v => v.toString(2).length))
  if (width > 32) return {error: `BPS-scaled slack requires ${width} bits. Reduce the basket or cap to fit the contract’s 32-bit limit.`}
  return {input: {...p, rangeBits: width}}
}
export default function Portfolio() {
  const [example, choose] = useState(0)
  const [values, edit] = useState(presets[0].values.map(String))
  const [controls, change] = useState(defaults)
  const [bits, setBits] = useState(20)
  const [output, show] = useState<Output>()
  const [phase, setPhase] = useState('')
  const [error, fail] = useState('')
  const [tampered, reject] = useState(false)
  const worker = useRef<Worker | null>(null)
  useEffect(() => () => worker.current?.terminate(), [])
  const total = values.reduce((a,b) => a + Number(b), 0)
  const {error: reason, input} = policy(values, controls, bits)
  function clear() { show(undefined); fail(''); reject(false) }
  function run(tamper: boolean) {
    if (!input) { fail(`Proof not generated · ${reason}`); return }
    if (!tamper) clear()
    setPhase(tamper ? 'Checking altered proof…' : 'Generating proofs…')
    try {
      const w = worker.current ??= new Worker(new URL('../crypto/proof.worker.ts', import.meta.url), {type: 'module'})
      w.onmessage = ({data}) => {
        if (data.verifying) { setPhase('Verifying equations…'); return }
        setPhase('')
        if (data.error) fail(data.error)
        else if (data.tamper) data.valid ? fail('Unexpected acceptance') : reject(true)
        else show(data)
      }
      w.onerror = () => { fail('Proof worker failed to load. Serve the build over HTTP(S).'); setPhase(''); w.terminate(); worker.current = null }
      w.postMessage(tamper ? 'tamper' : { ...input, chainId: CHAIN, contextId: id(assets.join(':')), nullifier: randomWord(),
        verifier: '0x' + id('StockVeil:synthetic:verifier').slice(-40), subject: '0x' + randomWord().slice(-40) } satisfies BasketInput)
    } catch (e) { setPhase(''); fail((e as Error).message) }
  }
  return <div className="stack">
    <div className="of-grid of-grid-2 panels">
      <section className="of-panel"><Heading icon="chart-pie" extra={<b className="green">{usd(total)}</b>}>Private Basket</Heading>
        <label className="of-label">Basket preset<select className="of-select" value={example} disabled={!!phase} onChange={e => {
          clear(); choose(+e.target.value); edit(presets[+e.target.value].values.map(String)); change(defaults)
        }}>{example < 0 && <option value={-1}>Custom basket</option>}{presets.map((p,i) => <option key={p.name} value={i}>{p.name}</option>)}</select></label>
        {assets.map((name,i) => <label key={name} className="asset-input"><span className="inline"><AssetIcon index={i}/>{name}</span>
          <span className="money"><input aria-label={name+' USD'} className="of-input" type="number" min="0" step="0.01" disabled={!!phase} value={values[i]} onChange={e => {
            clear(); choose(-1); edit(values.map((v,j) => i === j ? e.target.value : v))
          }}/></span><span>{total ? (+values[i]*100 / total).toFixed(1) : '0'}%</span></label>)}
      </section>
      <section className="of-panel"><Heading icon="shield-check">Public Disclosure Policy</Heading>
        <div className="of-grid of-grid-2">{fields.map((name,i) => <label key={name} className="of-label">{name}
          <input type="number" className="of-input" value={controls[i]} min={i === 2 ? 1 : 0} max={i === 2 ? 4 : i === 1 ? 100 : undefined} step={i === 2 ? 1 : 0.01} disabled={!!phase} onChange={e => {clear(); change(controls.map((v,j) => i === j ? e.target.value : v))}}/></label>)}</div>
        <div className="between width"><label>Minimum range width <select className="of-select" disabled={!!phase} value={bits} onChange={e => {clear(); setBits(+e.target.value)}}>{[16,20,24].map(b => <option key={b} value={b}>{b} bits</option>)}</select></label><strong>{input ? `${input.rangeBits} bits effective` : 'Check policy'}</strong></div>
        <p>Uses exact cents and basis points. All nine proofs widen together if required, up to 32 bits. Floors apply in displayed order. The public width can reveal a magnitude bound.</p>
        <button className="of-btn of-btn-primary full" disabled={!!phase} onClick={() => run(false)}><Icon name={phase ? 'loader-circle' : 'lock-keyhole'}/>{phase || 'Generate Real BN254 Proof'}</button>
      </section>
    </div>
    {error && <Result bad>{error}</Result>}
    {output && <section className="of-panel"><Heading icon="circle-check" extra={<Hash value={output.nullifier} label="attestation nullifier"/>}>BN254 proof verified</Heading>
      <p className="metrics">9 × {output.bits}-bit range proofs · {output.bits*9} Sigma OR proofs · Proving {output.proveMs.toFixed(1)} ms · Verifying {output.verifyMs.toFixed(1)} ms</p>
      <details open><summary>Public Pedersen commitments (x, y)</summary>{output.points.map((p,i) => <div className="point" key={i}><b>{assets[i]}</b><code>x: {p.x.toString()}<br/>y: {p.y.toString()}</code></div>)}</details>
      <button className="of-btn full" disabled={!!phase} onClick={() => run(true)}><Icon name="shield-alert"/>Adversarial Test: Tamper Commitment / Forged Proof</button>
      {tampered && <Result bad>Forged proof rejected · Altered total s0[0] failed the Sigma equation. Original proof unchanged.</Result>}
    </section>}
    <section className="of-panel"><Heading icon="eye">What Stays Private vs What Verifier Sees</Heading><div className="of-grid of-grid-2">
      <div><h3>Private to this browser</h3><Row name="Opening values">{usd(total)} total</Row><p>Four individual balances, the total, commitment blinders and secret nonces are not inputs to verification.</p></div>
      <div><h3>Public statement</h3><Row name="Proof status">{output ? 'Verified' : 'No attestation'}</Row><p>Policy, effective width, subject, context, nullifier, four curve points and public proof transcripts. Asset identities and ownership are not authenticated.</p></div>
    </div></section>
  </div>
}
