import { proveBasket, verifyBasketProof, Q, type BasketInput, type BasketProof } from './stockveilCrypto'

let previous: { statement: Omit<BasketInput, 'balances' | 'blinds'>; proof: BasketProof } | undefined
const spent = new Set<string>()
self.onmessage = ({data}: MessageEvent<BasketInput | 'tamper'>) => {
  try {
    if (data === 'tamper') {
      if (!previous) throw new Error('Generate a proof first.')
      const altered = structuredClone(previous.proof)
      const s = altered.totalSlackProof.s0
      s[0] = (s[0] + 1n) % Q
      // Check against fresh verification state to isolate proof failure from replay.
      self.postMessage({ tamper: true, valid: verifyBasketProof(previous.statement, altered) })
      return
    }
    const {balances, blinds, ...statement} = data
    const start = performance.now()
    const proof = proveBasket({ ...statement, balances, blinds })
    const proved = performance.now()
    self.postMessage({ verifying: true })
    if (!verifyBasketProof(statement, proof, spent)) throw new Error('Verification rejected the proof.')
    const end = performance.now()
    previous = {statement, proof}
    self.postMessage({points: proof.assetCommitments, proveMs: proved - start, verifyMs: end - proved,
      bits: data.rangeBits, nullifier: data.nullifier})
  } catch (error) { self.postMessage({error: (error as Error).message}) }
}
