import { bn254 } from '@noble/curves/bn254'
import { AbiCoder, Wallet, getBytes, hexlify, id, keccak256, solidityPackedKeccak256, verifyMessage } from 'ethers'

const abi = AbiCoder.defaultAbiCoder()
const hash = (types: string[], values: unknown[]) => keccak256(abi.encode(types, values))
const { Fp, Fr } = bn254.fields
export const P = Fp.ORDER, Q = Fr.ORDER
const Point = bn254.G1.Point
export const G = Point.BASE
export type Affine = { x: bigint; y: bigint }
const POINTS = 'tuple(uint256 x,uint256 y)[]'
const RANGE_DOMAIN = id('StockVeil:BN254:Range:v1')
const mod = (x: bigint) => ((x % Q) + Q) % Q

function deriveH() {
  let x = BigInt(id('StockVeil:BN254:Pedersen:H:v1')) % P
  for (;;) {
    const rhs = (x ** 3n + 3n) % P
    const y = Fp.pow(rhs, (P + 1n) / 4n)
    if (y * y % P === rhs) {
      const h = Point.fromAffine({ x, y: y & 1n ? P - y : y })
      h.assertValidity()
      return h
    }
    x = (x + 1n) % P
  }
}
export const H = deriveH()
export const randomWord = () => hexlify(crypto.getRandomValues(new Uint8Array(32)))
export function randomScalar() {
  for (;;) {
    const r = BigInt(randomWord())
    if (r < Q) return r
  }
}
const mul = (p: typeof G, k: bigint) => mod(k) === 0n ? Point.ZERO : p.multiply(mod(k))
export const commit = (value: bigint, blind: bigint) => mul(G, value).add(mul(H, blind)).toAffine()
export function isOnCurve({ x, y }: Affine) {
  return (x === 0n && y === 0n) || (x >= 0n && x < P && y >= 0n && y < P && y * y % P === (x ** 3n + 3n) % P)
}
export type RangeProof = {
  bitCommitments: Affine[]; a0: Affine[]; a1: Affine[]; e0: bigint[]; s0: bigint[]; s1: bigint[]
}
function challenge(c: Affine, p: RangeProof, tag: string) {
  return BigInt(hash(['bytes32', 'uint256', 'uint256', POINTS, POINTS, POINTS],
    [tag, c.x, c.y, p.bitCommitments, p.a0, p.a1])) % Q
}
const validBits = (bits: number) => Number.isInteger(bits) && bits >= 1 && bits <= 32
let ready = false
export function proveRange(value: bigint, blind: bigint, bits = 20, domainTag = RANGE_DOMAIN): RangeProof {
  if (!validBits(bits) || value < 0n || value >= 1n << BigInt(bits)) throw new RangeError(`Slack outside ${bits}-bit range`)
  if (!ready) { H.precompute(8); ready = true }
  const proof: RangeProof = { bitCommitments: [], a0: [], a1: [], e0: [], s0: [], s1: [] }
  const witnesses = []
  // The low bit absorbs the difference between the commitment blinder and the weighted sum.
  let low = mod(blind)
  for (let i = bits - 1; i >= 0; --i) {
    const one = ((value >> BigInt(i)) & 1n) === 1n
    const ri = i === 0 ? low : randomScalar()
    low = mod(low - (ri << BigInt(i)))
    proof.bitCommitments[i] = mul(H, ri).add(one ? G : Point.ZERO).toAffine()
    const nonce = randomScalar(), fakeE = randomScalar(), fakeS = randomScalar()
    // sH - e(B - fakeBit*G), using the known opening and two fixed bases.
    const simulated = mul(H, fakeS - fakeE * ri).add(mul(G, one ? -fakeE : fakeE))
    proof[one ? 'a1' : 'a0'][i] = mul(H, nonce).toAffine()
    proof[one ? 'a0' : 'a1'][i] = simulated.toAffine()
    witnesses[i] = { one, ri, nonce, fakeE, fakeS }
  }
  const e = challenge(commit(value, blind), proof, domainTag)
  witnesses.forEach(({ one, ri, nonce, fakeE, fakeS }, i) => {
    const realE = mod(e - fakeE)
    proof.e0[i] = one ? fakeE : realE
    proof[one ? 's1' : 's0'][i] = mod(nonce + realE * ri)
    proof[one ? 's0' : 's1'][i] = fakeS
  })
  return proof
}

export function verifyRangeProof(c: Affine, bits: number, p: RangeProof, tag = RANGE_DOMAIN): boolean {
  try {
    if (!validBits(bits) || !isOnCurve(c) || [p.bitCommitments, p.a0, p.a1, p.e0, p.s0, p.s1].some(a => a.length !== bits)) return false
    const e = challenge(c, p, tag)
    let sum = Point.ZERO
    for (let i = bits - 1; i >= 0; --i) {
      const e0 = p.e0[i], s0 = p.s0[i], s1 = p.s1[i]
      if (![p.bitCommitments[i], p.a0[i], p.a1[i]].every(isOnCurve) ||
        [e0, s0, s1].some(k => typeof k !== 'bigint' || k < 0n || k >= Q)) return false
      const b = Point.fromAffine(p.bitCommitments[i])
      // Variable-time operations here are solely on the public transcript.
      if (!H.multiplyUnsafe(s0).equals(Point.fromAffine(p.a0[i]).add(b.multiplyUnsafe(e0)))) return false
      if (!H.multiplyUnsafe(s1).equals(Point.fromAffine(p.a1[i]).add(b.subtract(G).multiplyUnsafe(mod(e - e0))))) return false
      sum = sum.double().add(b)
    }
    return sum.equals(Point.fromAffine(c))
  } catch { return false }
}

export type Rules = {
  minTotalUsdCents: bigint; maxSingleAssetBps: number; minDiversifiedAssets: number
  minAssetFloorUsdCents: bigint; rangeBits: number
}
export type Context = { chainId: bigint; verifier: string; subject: string; contextId: string; nullifier: string }
export type BasketInput = Context & Rules & { balances: bigint[]; blinds?: bigint[] }
export type BasketProof = {
  assetCommitments: Affine[]; totalSlackProof: RangeProof; capSlackProofs: RangeProof[]; floorSlackProofs: RangeProof[]
}
function domain(p: Context & Rules, commitments: Affine[]) {
  const rules = hash(['uint256', 'uint16', 'uint8', 'uint256', 'uint8'],
    [p.minTotalUsdCents, p.maxSingleAssetBps, p.minDiversifiedAssets, p.minAssetFloorUsdCents, p.rangeBits])
  return hash(['bytes32', 'uint256', 'address', 'address', 'bytes32', 'bytes32', 'bytes32', 'bytes32'],
    [RANGE_DOMAIN, p.chainId, p.verifier, p.subject, p.contextId, p.nullifier, hash([POINTS], [commitments]), rules])
}
function validRules(p: Rules, n: number) {
  return validBits(p.rangeBits) && n >= 1 && n <= 255 && Number.isInteger(p.minDiversifiedAssets) &&
    p.minDiversifiedAssets >= 0 && p.minDiversifiedAssets <= n && Number.isInteger(p.maxSingleAssetBps) &&
    p.maxSingleAssetBps > 0 && p.maxSingleAssetBps <= 10000 && p.minTotalUsdCents >= 0n && p.minTotalUsdCents <= 0xffffffffn &&
    p.minAssetFloorUsdCents >= (p.minDiversifiedAssets ? 1n : 0n) && p.minAssetFloorUsdCents <= 0xffffffffn
}
const sum = (a: bigint[]) => a.reduce((x, y) => x + y, 0n)
export function slacks(p: Rules & { balances: bigint[] }) {
  const total = sum(p.balances)
  return [total - p.minTotalUsdCents,
    ...p.balances.map(v => BigInt(p.maxSingleAssetBps) * total - 10000n * v),
    ...p.balances.map((v, i) => v - (i < p.minDiversifiedAssets ? p.minAssetFloorUsdCents : 0n))]
}
export function proveBasket(p: BasketInput): BasketProof {
  const n = p.balances.length
  const rs = p.blinds ?? p.balances.map(randomScalar)
  if (!validRules(p, n) || rs.length !== n) throw new RangeError('Invalid policy or basket dimensions')
  const assetCommitments = p.balances.map((v, i) => commit(v, rs[i]))
  const tag = domain(p, assetCommitments), r = sum(rs)
  const blinders = [r, ...rs.map(b => BigInt(p.maxSingleAssetBps) * r - 10000n * b), ...rs]
  const proofs = slacks(p).map((v, i) => proveRange(v, blinders[i], p.rangeBits, tag))
  return { assetCommitments, totalSlackProof: proofs[0], capSlackProofs: proofs.slice(1, n + 1), floorSlackProofs: proofs.slice(n + 1) }
}

// Caller supplies the expected public statement, not openings. A provided spent set
// is updated only after all equations pass, just like the Solidity attestation.
export function verifyBasketProof(p: Context & Rules, proof: BasketProof, spent = new Set<string>()): boolean {
  try {
    const { assetCommitments: cs, totalSlackProof, capSlackProofs, floorSlackProofs } = proof
    const n = cs.length, key = p.nullifier.toLowerCase()
    if (spent.has(key) || !validRules(p, n) || capSlackProofs.length !== n || floorSlackProofs.length !== n ||
      !cs.every(isOnCurve) || new Set(cs.map(c => `${c.x},${c.y}`)).size !== n) return false
    const tag = domain(p, cs)
    const assets = cs.map(c => Point.fromAffine(c))
    const total = assets.reduce((a, b) => a.add(b))
    const verify = (point: typeof G, range: RangeProof) => verifyRangeProof(point.toAffine(), p.rangeBits, range, tag)
    if (!verify(total.subtract(G.multiplyUnsafe(p.minTotalUsdCents)), totalSlackProof)) return false
    const cap = total.multiplyUnsafe(BigInt(p.maxSingleAssetBps)), floor = G.multiplyUnsafe(p.minAssetFloorUsdCents)
    for (const [i, asset] of assets.entries()) {
      if (!verify(cap.subtract(asset.multiplyUnsafe(10000n)), capSlackProofs[i]) ||
        !verify(i < p.minDiversifiedAssets ? asset.subtract(floor) : asset, floorSlackProofs[i])) return false
    }
    spent.add(key)
    return true
  } catch { return false }
}

export function computeTicketLeaf(chain: bigint, token: string, epoch: number, nullifier: string, trader: string) {
  return solidityPackedKeccak256(['bytes1', 'uint256', 'address', 'uint256', 'bytes32', 'address'],
    ['0x00', chain, token, epoch, nullifier, trader])
}
export const computePerkLeaf = computeTicketLeaf
function pair(a: string, b: string) {
  return solidityPackedKeccak256(['bytes1', 'bytes32', 'bytes32'], BigInt(a) < BigInt(b) ? ['0x01', a, b] : ['0x01', b, a])
}
export function merkleTree(leaves: string[]) {
  if (!leaves.length) throw new Error('Empty Merkle tree')
  const levels = [leaves.slice()]
  while (levels.at(-1)!.length > 1) {
    const row = levels.at(-1)!, next: string[] = []
    for (let i = 0; i < row.length; i += 2) next.push(row[i + 1] ? pair(row[i], row[i + 1]) : row[i])
    levels.push(next)
  }
  return { root: levels.at(-1)![0], proof(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= leaves.length) throw new RangeError('Bad leaf index')
    const path: string[] = []
    for (const row of levels) {
      if (row[index ^ 1]) path.push(row[index ^ 1])
      index >>= 1
    }
    return path
  } }
}
export const verifyMerkleProof = (path: string[], root: string, leaf: string) => path.reduce(pair, leaf) === root
export const encodeTicket = (epoch: number, nullifier: string, proof: string[]) =>
  abi.encode(['uint256', 'bytes32', 'bytes32[]'], [epoch, nullifier, proof])
export const CHAIN = 56n
export const VAULT = '0x' + id('StockVeil:synthetic:vault').slice(-40)
export function claimDigest(chain: bigint, vault: string, round: number, nullifier: string, recipient: string) {
  return getBytes(hash(['string', 'uint256', 'address', 'uint256', 'bytes32', 'address'],
    ['StockVeil:PerkClaim:v1', chain, vault, round, nullifier, recipient]))
}
export async function createClaim(round: number) {
  const signer = Wallet.createRandom(), recipient = Wallet.createRandom().address
  const nullifier = randomWord()
  const leaf = computePerkLeaf(CHAIN, VAULT, round, nullifier, signer.address)
  const tree = merkleTree([leaf, ...Array.from({ length: 3 }, () =>
    computePerkLeaf(CHAIN, VAULT, round, randomWord(), Wallet.createRandom().address))])
  const signature = await signer.signMessage(claimDigest(CHAIN, VAULT, round, nullifier, recipient))
  return { round, recipient, nullifier, signer: signer.address, root: tree.root, path: tree.proof(0), signature }
}
export type Claim = Awaited<ReturnType<typeof createClaim>>
export function checkClaim(c: Claim, root: string, spent: boolean) {
  if (spent) return 'AlreadyClaimed'
  if (!verifyMerkleProof(c.path, root, computePerkLeaf(CHAIN, VAULT, c.round, c.nullifier, c.signer))) return 'InvalidMembership'
  try {
    if (verifyMessage(claimDigest(CHAIN, VAULT, c.round, c.nullifier, c.recipient), c.signature) !== c.signer) return 'InvalidSignature'
  } catch { return 'InvalidSignature' }
  return 'Verified'
}
