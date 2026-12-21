import { useState } from 'react'
import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export const assets = ['4NVDA', '4TSLA', '4AAPL', '4MSTR']
export const usd = (amount: number) => amount.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 })
export function AssetIcon({index}: {index: number}) {
  return <svg aria-hidden="true" className={`asset a${index}`} viewBox="0 0 32 32" fill="currentColor">
    {index === 0 ? <><path d="M3 15q5-7 13-7v4q-5-1-9 3 4 7 9 7v3Q7 24 3 15m13-9h13v20H16v-2q7 0 12-6l-4-3q-3 6-8 6v-3q3 0 5-4-2-3-5-3V9q5 0 9 4l2-2q-5-4-11-4z"/><path d="M10 15q3-3 6-2v6q-3 1-6-4"/></> : index === 1 ? <path d="M4 7q12-5 24 0l-1 2Q16 5 5 9zm2 3q10-4 20 0l-3 4-3-2-4 16-4-16-3 2z"/> : index === 2 ? <path d="M16 10q0-5 6-6 0 5-6 6M26 13q-6 4 0 9-4 8-8 5-2-1-4 0-5 2-8-8-2-10 7-9l3 1q6-3 10 2"/> : <path d="M6 25V12h5v13zm8 0V5h5v20zm8 0V9h5v16z"/>}
  </svg>
}
export function Heading({icon, children, extra}: {icon: IconName; children: ReactNode; extra?: ReactNode}) {
  return <div className="between heading"><h2><Icon name={icon} size={21}/>{children}</h2>{extra}</div>
}
export function Hash({value, label}: {value?: string; label: string}) {
  const [status, set] = useState('')
  if (!value) return <>—</>
  async function copy() {
    try { await navigator.clipboard.writeText(value!); set('Copied') }
    catch { set('Select to copy') }
    setTimeout(() => set(''), 2000)
  }
  return <span className="hash" title={value}><code>{status === 'Select to copy' ? value : status || `${value.slice(0, 8)}…${value.slice(-5)}`}</code>
    <button className="plain" aria-label={`Copy ${label}`} onClick={copy}><Icon name={status === 'Copied' ? 'check' : 'copy'} size={13}/></button></span>
}
export function Row({name, children}: {name: string; children: ReactNode}) {
  return <div className="between row"><span>{name}</span><strong>{children}</strong></div>
}
export function Result({bad, children}: {bad?: boolean; children: ReactNode}) {
  return <div role="status" className={'result ' + (bad ? 'bad' : '')}><Icon name={bad ? 'circle-x' : 'circle-check'}/><div>{children}</div></div>
}
export function Views({children}: {children: [ReactNode, ReactNode, ReactNode]}) {
  return <section className="of-panel views"><Heading icon="activity" extra={<span className="live"><i/> Live</span>}>Live Observability</Heading>
    <div className="three">{(['lock-keyhole','eye','shield-check'] as const).map((icon, i) =>
      <div key={icon}><h3><Icon name={icon}/>{['Trader Private View','Public BSC Observer View','On-Chain Verified Rules'][i]}</h3>{children[i]}</div>)}</div></section>
}
