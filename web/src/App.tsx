import { useEffect, useRef, useState } from 'react'
import logo from '../veil.svg'
import { Icon } from './components/Icon'
import { Circuit } from './components/Circuit'
import Trade from './components/Trade'
import Portfolio from './components/Portfolio'
import Vault from './components/Vault'
import Transparency from './components/Transparency'

const tabs = [
  ['shield-check', 'Shielded Trade', 'Shielded Launch & Trade', 'Compare deposit visibility and execute a fixed-size ticket on a synthetic launch.', Trade],
  ['chart-pie', 'Portfolio Prover', 'Selective Disclosure Portfolio', 'Prove a basket meets public rules without sharing individual balances.', Portfolio],
  ['vault', 'Perk Vault', 'Anonymous Holder Perk Vault', 'Route tax receipts through a quote cutover and relay a signed perk claim.', Vault],
  ['book-open', 'Threat Model', 'Threat Model & Transparency', 'Inspect the trust assumptions, OpenFour preset and local verification results.', Transparency],
] as const

export default function App() {
  const [active, select] = useState(0)
  const [session, reset] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => { nav.current?.children[active].scrollIntoView({ inline: 'nearest', block: 'nearest' }) }, [active])
  return <div className="of-page">
    <div className="banner"><Icon name="info" size={15}/> Temporary OpenFour Preset Reference UI &amp; Interactive Cryptographic Simulator — Synthetic 4Stock Data Labelled Explicitly (No Mainnet Funds Required).</div>
    <header><div className="of-main between">
      <div className="inline"><img src={logo} width="34" alt=""/><b className="wordmark">Stock<span>Veil</span></b><span className="by">OpenFour Preset</span></div>
      <div className="inline"><span className="network"><svg width="17" height="17" viewBox="0 0 24 24" fill="var(--of-warn)" aria-hidden="true"><path d="m12 0 7 7-2.5 2.5L12 5 7.5 9.5 5 7zm0 24-7-7 2.5-2.5L12 19l4.5-4.5L19 17zm0-16 4 4-4 4-4-4zM0 12l3-3 3 3-3 3zm18 0 3-3 3 3-3 3z"/></svg> BNB Chain <span>Simulator</span></span>
      <button className="of-btn reset" aria-label="Reset simulation" onClick={() => dialog.current?.showModal()}><Icon name="rotate-ccw" size={16}/><span>Reset</span></button></div>
    </div></header>
    <div className="tabs"><nav className="of-main" ref={nav} aria-label="Simulator sections">{tabs.map(([icon,name], i) => <button className="plain" aria-current={active === i ? 'page' : undefined} key={name} onClick={() => select(i)}><Icon name={icon}/>{name}</button>)}</nav></div>
    <main className="of-main">
      <div className="intro"><Circuit/><div><div className="inline"><h1>{tabs[active][2]}</h1>{active !== 3 && <span className="badge"><Icon name="flask-conical" size={14}/>Synthetic Data</span>}</div>
        <p>{tabs[active][3]}</p></div></div>
      <div key={session}>{tabs.map(([,name,,,Panel], i) => <div hidden={active !== i} key={name}><Panel/></div>)}</div>
      <footer className="between"><span className="inline"><Icon name="lock-keyhole" size={14}/>Local simulation · No wallet connection</span><span>StockVeil v1.0.0</span></footer>
    </main>
    <dialog ref={dialog} className="of-panel"><h2>Reset simulation?</h2><p>This clears all local epochs, proofs and perk claims across the four tabs.</p>
      <form method="dialog" className="inline"><button className="of-btn">Cancel</button><button className="of-btn of-btn-primary" onClick={() => reset(x => x + 1)}>Reset all</button></form>
    </dialog>
  </div>
}
