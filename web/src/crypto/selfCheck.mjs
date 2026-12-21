import assert from 'node:assert/strict'
import { id, Wallet } from 'ethers'
import { G, H, Q, P, commit, proveRange, verifyRangeProof, proveBasket, verifyBasketProof, randomWord,
  merkleTree, computeTicketLeaf, verifyMerkleProof, checkClaim, createClaim, CHAIN, VAULT } from './stockveilCrypto.ts'

assert.deepEqual(G.toAffine(), {x:1n, y:2n})
assert.deepEqual(H.toAffine(), {
  x:19715433570354829024320925108868146588492295525994990008374485723704661916988n,
  y:11675795164728785412064952225636182062095897604096106743843479342085404228542n,
})
for (const [v,r,bits] of [[0n,0n,1],[1n,0n,1],[65535n,41n,16]]) {
  const c = commit(v,r), proof = proveRange(v,r,bits)
  assert(verifyRangeProof(c,bits,proof))
  assert(!verifyRangeProof({x:P, y:c.y},bits,proof))
  proof.s0[0] += Q
  assert(!verifyRangeProof(c,bits,proof))
}
const statement = {chainId:CHAIN, verifier:VAULT, subject:Wallet.createRandom().address,
  contextId:id('self-check'),nullifier:randomWord(),minTotalUsdCents:90000n,maxSingleAssetBps:4500,
  minDiversifiedAssets:3,minAssetFloorUsdCents:10000n,rangeBits:29}
const balances = [35000n,30000n,20000n,15000n]
assert.throws(() => proveBasket({...statement,balances,rangeBits:16}),RangeError)
const proof = proveBasket({...statement,balances})
const seen = new Set()
assert(verifyBasketProof(statement,proof,seen))
assert(!verifyBasketProof(statement,proof,seen))
assert(!verifyBasketProof({...statement,nullifier:randomWord()},proof))
proof.totalSlackProof.s0[0] = (proof.totalSlackProof.s0[0]+1n)%Q
assert(!verifyBasketProof(statement,proof))
const leaves = Array.from({length:5},()=>computeTicketLeaf(CHAIN, VAULT,1,randomWord(),statement.subject))
const tree = merkleTree(leaves)
leaves.forEach((leaf,i)=>assert(verifyMerkleProof(tree.proof(i),tree.root,leaf)))
assert(!verifyMerkleProof(tree.proof(0),tree.root,leaves[1]))
const c = await createClaim(1)
assert.equal(checkClaim(c,c.root,false),'Verified')
assert.equal(checkClaim({...c,recipient:statement.subject},c.root,false),'InvalidSignature')
assert.equal(checkClaim(c,c.root,true),'AlreadyClaimed')
console.log('StockVeil crypto passed: generators, boundary ranges, basket, tamper, replay, Merkle membership and ECDSA.')
