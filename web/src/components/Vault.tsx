import { useState } from 'react'
import { Wallet } from 'ethers'
import { checkClaim, createClaim, randomWord, type Claim } from '../crypto/stockveilCrypto'
import { Hash, Heading, Result, Row } from './Shared'
import { Icon } from './Icon'

// OpenFour docs, mechanisms/4stock-to-bstock-SIH.md. Reference links only.
const anchors = {
  OpenFourCore: '0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3',
  Stock4SihManager: '0xE1cE0c4f28B2793940200D57e6C488735F47ADaF',
  'SIH Hook': '0x7eFDd5Aed2fE1f9193A72DB0e1928dc1D91Cc9DA',
}
export default function Vault() {
  const [tax, deposit] = useState([0,0])
  const [pool, cutover] = useState('')
  const [claim, publish] = useState<Claim>()
  const [spent, mark] = useState(new Set<string>())
  const paid = !!claim && spent.has(`${claim.round}:${claim.nullifier}`)
  const [busy, wait] = useState(false)
  const [message, set] = useState({text:'', bad:false})
  const quote = pool ? 'bStock' : '4Stock'
  function record(i: number) {
    deposit(tax.map((v,j) => j === i ? v + 100 : v))
    set({text:`Stock4TaxToken · Received 100 ${i ? 'bStock' : '4Stock'} in tax.`, bad:false})
  }
  async function snapshot() {
    wait(true)
    try {
      publish(await createClaim(1))
      set({text:'Round 1 published · 4 leaves · 4 × 25 bStock reserved. One-time key signed a fresh destination.', bad:false})
    } catch { set({text:'Could not create ephemeral signing keys. Use HTTPS or localhost.', bad:true}) }
    finally { wait(false) }
  }
  function relay(swap = false) {
    if (!claim) return
    const pending = swap ? {...claim, recipient: Wallet.createRandom().address} : claim
    // After settlement the swap test replays the original pending transaction in isolation.
    const status = checkClaim(pending, claim.root, swap ? false : paid)
    if (status !== 'Verified') {
      const why = swap ? 'Recipient swap failed ECDSA recovery in the pending-claim simulation. No nullifier consumed.' : 'Round 1 nullifier already spent. No second payout.'
      set({text:`Rejected · ${status} · ${why}`, bad:true})
    } else if (!swap && !paid) {
      mark(new Set(spent).add(`${claim.round}:${claim.nullifier}`))
      set({text:'Claim verified · Relayer paid 25 bStock to the signed fresh wallet. Nullifier consumed.', bad:false})
    } else set({text:'Unexpected verification result. No payment made.',bad:true})
  }
  return <div className="stack">
    <div className="of-grid of-grid-2 panels">
      <section className="of-panel"><Heading icon="arrow-left-right" extra={<span className="live"><i/>{quote}</span>}>SIH Quote Cutover</Heading>
        <p>Stock4TaxToken → StockVeilTaxVault</p>
        <Row name="4Stock tax received">{tax[0]} 4Stock</Row><Row name="bStock tax received">{tax[1]} bStock</Row>
        <Row name="Vault balance">{tax[1] - (paid ? 25 : 0)} bStock</Row>
        <Row name="cutoverQuote">{pool ? 'bStock' : 'Not set'}</Row><Row name="MemePoolCreated"><Hash label="pool ID" value={pool}/></Row>
        <div className="stack actions">
          <button className={'of-btn '+(!tax[0] ? 'of-btn-primary' : '')} onClick={() => record(0)}><Icon name="coins"/>Deposit 4Stock Tax</button>
          <button className={'of-btn '+(tax[0] && !pool ? 'of-btn-primary' : '')} disabled={!tax[0] || !!pool} onClick={() => {cutover(randomWord()); set({text:'MemePoolCreated · Active pool changed to bStock. No second MigrateExecuted event.', bad:false})}}><Icon name="arrow-left-right"/>Trigger 4Stock → bStock SIH Cutover</button>
          <button className={'of-btn '+(pool && !tax[1] ? 'of-btn-primary' : '')} disabled={!pool} onClick={() => record(1)}><Icon name="coins"/>Deposit bStock Tax</button>
        </div>
      </section>
      <section className="of-panel"><Heading icon="gift">Private Holder Perk</Heading>
        <p>Reward: 25 bStock per claim · 4 eligible keys</p>
        <Row name="Snapshot root"><Hash label="snapshot root" value={claim?.root}/></Row>
        <Row name="One-time claim signer"><Hash label="signer" value={claim?.signer}/></Row>
        <Row name="Fresh recipient"><Hash label="fresh recipient" value={claim?.recipient}/></Row>
        <Row name="Reserved rewards">{claim ? paid ? 75 : 100 : 0} bStock</Row>
        <Row name="Nullifier">{paid ? 'Spent' : claim ? 'Unused' : '—'}</Row>
        <div className="stack actions">
          <button className={'of-btn '+(tax[1] && !claim ? 'of-btn-primary' : '')} disabled={!tax[1] || !!claim || busy} onClick={snapshot}><Icon name="layers"/>{busy ? 'Signing…' : 'Publish Holder Snapshot Merkle Root'}</button>
          <button className={'of-btn '+(claim && !paid ? 'of-btn-primary' : '')} disabled={!claim || paid} onClick={() => relay()}><Icon name="wallet"/>{paid ? 'Claimed · 25 bStock' : 'Claim via Relayer to Fresh Wallet'}</button>
          <div className="of-grid of-grid-2"><button className="of-btn" disabled={!claim} onClick={() => relay(true)}><Icon name="shield-alert"/>Mempool Front-Run</button><button className="of-btn" disabled={!paid} onClick={() => relay()}><Icon name="rotate-ccw"/>Double Claim</button></div>
        </div>
      </section>
    </div>
    {message.text && <Result bad={message.bad}>{message.text}</Result>}
    {claim && <details className="of-panel"><summary>Claim evidence · ECDSA + Merkle path</summary>
      <p>No holder address is in this payload. A relayer can submit it but cannot redirect the reward. The swap test uses the original pending state.</p>
      <pre>{JSON.stringify(claim,null,2)}</pre></details>}
    <section className="of-panel"><Heading icon="link-2">OpenFour BSC Reference Contracts</Heading><p>Reference only. This simulation does not call these addresses or move funds.</p>
      {Object.entries(anchors).map(([name,address]) => <Row name={name} key={name}><a href={`https://bscscan.com/address/${address}`} target="_blank" rel="noreferrer"><code>{address}</code> <Icon name="external-link" size={13}/></a></Row>)}
    </section>
  </div>
}
