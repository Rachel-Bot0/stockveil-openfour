import { useState } from 'react'
import { id, Wallet } from 'ethers'
import preset from '../../../presets/stockveil.json'
import { CHAIN, computeTicketLeaf, encodeTicket, merkleTree, randomWord, verifyMerkleProof } from '../crypto/stockveilCrypto'
import { AssetIcon, assets, Hash, Heading, Result, Row, Views } from './Shared'
import { Icon } from './Icon'

const cfg = preset.create.trade
const size = Number(cfg.minAnonymitySet)
const amount = Number(BigInt(cfg.ticketTokenAmount) / 10n ** 18n)
function publish(symbol: string, epoch: number, spent: Set<string>) {
  const token = '0x' + id(`StockVeil:synthetic:${symbol}`).slice(-40)
  const tickets = Array.from({length: size}, () => ({trader: Wallet.createRandom().address, nullifier: randomWord()}))
  const tree = merkleTree(tickets.map(t => computeTicketLeaf(CHAIN, token, epoch, t.nullifier, t.trader)))
  return { epoch, token, tickets, tree, spent, used: 0 }
}
type Epoch = ReturnType<typeof publish>
function evaluate(state: Epoch | undefined, index: number, requested: number) {
  if (requested !== amount) return 'StockVeilFixedDenominationRequired'
  if (!state) return 'StockVeilEpochNotPublished'
  const {tickets, tree, token, epoch, spent} = state
  if (tickets.length < size) return 'StockVeilAnonymitySetTooSmall'
  const t = tickets[index]
  if (spent.has(t.nullifier)) return 'StockVeilNullifierAlreadySpent'
  if (state.used >= Number(cfg.maxTicketsPerEpoch)) return 'StockVeilEpochCapReached'
  const leaf = computeTicketLeaf(CHAIN, token, epoch, t.nullifier, t.trader)
  if (!verifyMerkleProof(tree.proof(index), tree.root, leaf)) return 'StockVeilInvalidMerkleProof'
  return ''
}
function Graph({fixed = false}: {fixed?: boolean}) {
  const values = fixed ? Array(6).fill(amount) : [450, 1300, 750, 1650, 600, 1100]
  return <div className={`graph ${fixed ? 'fixed' : 'naive'}`}>
    <h3><Icon name={fixed ? 'shield-check' : 'triangle-alert'} size={17}/>{fixed ? 'StockVeil' : 'Naive Commit-Reveal'}</h3>
    <small>{fixed ? 'Fixed-denomination tickets' : 'Variable-size deposits'}</small>
    <div className="bars">{values.map((v, i) => <div key={i} style={{height: `${v / 19}%`}}><span>{v.toLocaleString('en-US')}</span></div>)}</div>
    <div className="caption"><Icon name={fixed ? 'lock-keyhole' : 'eye'} size={15}/>{fixed ? 'Uniform 1,000-token tickets' : 'Leaks deposit amount'}</div>
  </div>
}
function Console({index, select}: {index: number; select: (i: number) => void}) {
  const [state, set] = useState<Epoch>()
  const [result, report] = useState('')
  const [busy, wait] = useState(false)
  const count = state?.used ?? 0, epoch = state?.epoch ?? 0
  const last = state?.tickets[count - 1]
  const deny = result.startsWith('StockVeil')
  const exhausted = count === size
  function start() {
    wait(true)
    setTimeout(() => {
      try { set(publish(assets[index], epoch + 1, state?.spent ?? new Set())); report('Published') }
      catch { report('Wallet creation failed. Use HTTPS or localhost.') }
      finally { wait(false) }
    }, 20)
  }
  function attempt(which: number, value: number) {
    const reason = evaluate(state, which, value)
    if (reason || !state) { report(reason); return }
    set({...state, used: count + 1, spent: new Set(state.spent).add(state.tickets[which].nullifier)})
    report('Accepted')
  }
  return <>
    <div className="layout">
      <section className="of-panel launch"><Heading icon="rocket" extra={<span className="live"><i/>{state ? exhausted ? 'Filled' : 'Published' : 'Ready'}</span>}>Launch Console</Heading>
        <label className="of-label market">Stock Meme
          <span className="select"><AssetIcon index={index}/><select className="of-select" value={index} onChange={e => select(+e.target.value)}>{assets.map((a,i) => <option key={a} value={i}>{a}-V</option>)}</select><Icon name="chevron-down"/></span>
        </label>
        <div className="stats"><Row name="Ticket size">1,000 tokens</Row><Row name="Shielded window">60 min</Row><Row name="Anonymity set">N ≥ {size}</Row>
          <Row name="Epoch root">{state ? <Hash value={state.tree.root} label="epoch root"/> : <span className="muted">Not published</span>}</Row></div>
        <div className="stack actions">
          <button className={`of-btn ${!state || exhausted ? 'of-btn-primary' : ''}`} disabled={busy || (!!state && !exhausted)} onClick={start}>
            <Icon name={state && !exhausted ? 'check' : 'layers'}/>{busy ? 'Creating tickets…' : !state ? 'Publish Epoch Merkle Root' : exhausted ? 'Publish Next Epoch' : `Epoch ${epoch} Published`}</button>
          <button className={`of-btn ${state && !exhausted ? 'of-btn-primary' : ''}`} disabled={!state || exhausted || busy} onClick={() => attempt(count, amount)}><Icon name="ticket"/>Execute Shielded Buy{state && ` · ${count}/${size}`}</button>
        </div>
      </section>
      <section className="of-panel compare"><Heading icon="chart-no-axes-column" extra={<small>Amount in tokens</small>}>Privacy Comparison</Heading>
        <div className="of-grid of-grid-2"><Graph/><Graph fixed/></div>
        <div className="tests"><h3><Icon name="flask-conical" size={17}/>Adversarial Tests</h3>
          <div className="of-grid of-grid-2"><button className="of-btn" onClick={() => attempt(count, 750)}><Icon name="shield-alert"/>Attempt Variable Buy</button>
          <button className="of-btn" disabled={!last} onClick={() => attempt(count - 1, amount)}><Icon name="rotate-ccw" size={17}/>Replay Spent Nullifier</button></div>
        </div>
      </section>
    </div>
    {result && <Result bad={deny || result.includes('failed')}>{deny ? <><b>Rejected · {result}</b> <code>allowed=false · revertData={id(result+'()').slice(0,10)}</code> · {result.includes('Fixed') ? 'Requested 750 instead of 1,000 tokens.' : 'Ticket already spent.'}</> : result === 'Accepted' ? <><b>Shielded buy verified</b> · 1,000 {assets[index]}-V · Merkle path valid · <code>allowed=true</code></> : result === 'Published' ? <><b>Epoch {epoch} published</b> · {size} salted leaves. Execute a buy to spend a fresh ticket.</> : result}</Result>}
    <Views>
      <><Row name="Launch">{assets[index]}-V</Row><Row name="Tickets left">{state ? size-count : '—'}</Row><Row name="Next wallet"><Hash label="next wallet" value={state?.tickets[count]?.trader}/></Row></>
      <><Row name="Shielded volume">{((state?.spent.size ?? 0) * amount).toLocaleString('en-US')} tokens</Row><Row name="Last trader"><Hash label="trader" value={last?.trader}/></Row><Row name="Spent nullifier"><Hash label="nullifier" value={last?.nullifier}/></Row></>
      <><Row name="Min = max">1,000 tokens</Row><Row name="Merkle membership">{last ? 'Verified' : 'Awaiting buy'}</Row><Row name="Spent this epoch">{count} / {cfg.maxTicketsPerEpoch} cap</Row></>
    </Views>
    <details className="of-panel"><summary>OpenFour modules &amp; ticket payload</summary>
      <p>StockVeilTradeModule · <code>{preset.modules.trade.keySource}</code><br/>StockVeilCustomDataModule · <code>{preset.modules.customData.keySource}</code></p>
      <p>Illustrative deposits above are independent of the current epoch. The coordinator sees registration. The trading wallet, ticket amount and path become public on execution. Each market has independent local state.</p>
      {state && <code>Epoch {epoch} · {state.tree.root}</code>}
      {last && state && <p>ABI proof<br/><code>{encodeTicket(epoch, last.nullifier, state.tree.proof(count - 1))}</code></p>}
    </details>
  </>
}
export default function Trade() {
  const [index, select] = useState(0)
  return <div className="markets">
    {assets.map((a,i) => <div className="stack" key={a} hidden={i !== index}><Console index={i} select={select}/></div>)}
  </div>
}

