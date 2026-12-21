// Local prover. Pass bigint cents and never publish openings or proof randomness.
const { bn254 } = require("@noble/curves/bn254");
const { randomBytes } = require("node:crypto");
const { AbiCoder, id, keccak256, solidityPackedKeccak256, getBytes } = require("ethers");

const abi = AbiCoder.defaultAbiCoder();
const hash = (types, values) => keccak256(abi.encode(types, values));
const { Fp, Fr } = bn254.fields;
const P = Fp.ORDER, Q = Fr.ORDER;
const Point = bn254.G1.Point;
const G = Point.BASE;
const POINTS = "tuple(uint256 x,uint256 y)[]";
const RANGE_DOMAIN = id("StockVeil:BN254:Range:v1");
const mod = x => ((x % Q) + Q) % Q;

function deriveH() {
  let x = BigInt(id("StockVeil:BN254:Pedersen:H:v1")) % P;
  for (;;) {
    const rhs = (x ** 3n + 3n) % P;
    const y = Fp.pow(rhs, (P + 1n) / 4n);
    if (y * y % P === rhs) {
      const h = Point.fromAffine({ x, y: y & 1n ? P - y : y });
      h.assertValidity();
      return h;
    }
    x = (x + 1n) % P;
  }
}
const H = deriveH();
H.precompute(8);

function randomScalar() {
  for (;;) {
    const r = BigInt("0x" + randomBytes(32).toString("hex"));
    if (r < Q) return r;
  }
}
function mul(p, n) {
  const k = mod(BigInt(n));
  return k === 0n ? Point.ZERO : p.multiply(k);
}
function commit(value, blind) {
  return mul(G, value).add(mul(H, blind)).toAffine();
}

function proveRange(value, blind, bits = 24, domainTag = RANGE_DOMAIN) {
  const v = BigInt(value), r = mod(BigInt(blind));
  if (!Number.isInteger(bits) || bits < 1 || bits > 32 || v < 0n || v >= 1n << BigInt(bits)) {
    throw new RangeError(`slack outside unsigned ${bits}-bit range`);
  }
  const c = commit(v, r);
  const proof = { bitCommitments: [], a0: [], a1: [], e0: [], s0: [], s1: [] };
  const witnesses = [];
  // Solve for the low bit's blinder so sum(2^i * r_i) == r mod Q.
  let low = r;
  for (let i = bits - 1; i >= 0; --i) {
    const bit = Number((v >> BigInt(i)) & 1n);
    const ri = i === 0 ? low : randomScalar();
    low = mod(low - (ri << BigInt(i)));
    const b = mul(H, ri).add(bit ? G : Point.ZERO);
    proof.bitCommitments[i] = b.toAffine();
    const nonce = randomScalar(), fakeE = randomScalar(), fakeS = randomScalar();
    const simulated = bit ? b : b.subtract(G);
    proof[`a${bit}`][i] = mul(H, nonce).toAffine();
    proof[`a${1 - bit}`][i] = mul(H, fakeS).subtract(mul(simulated, fakeE)).toAffine();
    witnesses[i] = { bit, ri, nonce, fakeE, fakeS };
  }
  const e = BigInt(hash(["bytes32", "uint256", "uint256", POINTS, POINTS, POINTS],
    [domainTag, c.x, c.y, proof.bitCommitments, proof.a0, proof.a1])) % Q;
  witnesses.forEach(({ bit, ri, nonce, fakeE, fakeS }, i) => {
    const realE = mod(e - fakeE);
    proof.e0[i] = bit ? fakeE : realE;
    proof[`s${bit}`][i] = mod(nonce + realE * ri);
    proof[`s${1 - bit}`][i] = fakeS;
  });
  return proof;
}

// Returns only public call arguments. The context should identify an authenticated snapshot.
function proveBasket({ chainId, verifier, subject, contextId, nullifier, balances,
  blinds = balances.map(randomScalar), minTotalUsdCents, maxSingleAssetBps,
  minDiversifiedAssets, minAssetFloorUsdCents, rangeBits = 24 }) {
  if (!balances.length || balances.length !== blinds.length || minDiversifiedAssets > balances.length) {
    throw new RangeError("invalid basket dimensions");
  }
  const values = balances.map(BigInt), rs = blinds.map(BigInt);
  const total = values.reduce((a, b) => a + b), r = rs.reduce((a, b) => a + b);
  const cap = BigInt(maxSingleAssetBps);
  const commitments = values.map((v, i) => commit(v, rs[i]));
  const rules = [minTotalUsdCents, maxSingleAssetBps, minDiversifiedAssets, minAssetFloorUsdCents, rangeBits];
  const rulesHash = hash(["uint256", "uint16", "uint8", "uint256", "uint8"], rules);
  const domain = hash(["bytes32", "uint256", "address", "address", "bytes32", "bytes32", "bytes32", "bytes32"],
    [RANGE_DOMAIN, chainId, verifier, subject, contextId, nullifier, hash([POINTS], [commitments]), rulesHash]);
  const prove = (v, b) => proveRange(v, b, rangeBits, domain);
  const totalProof = prove(total - BigInt(minTotalUsdCents), r);
  const caps = values.map((v, i) => prove(cap * total - 10000n * v, cap * r - 10000n * rs[i]));
  const floors = values.map((v, i) => prove(v - (i < minDiversifiedAssets ? BigInt(minAssetFloorUsdCents) : 0n), rs[i]));
  return [contextId, nullifier, commitments, ...rules, totalProof, caps, floors];
}

function computeTicketLeaf(chainId, token, epoch, nullifier, trader) {
  return solidityPackedKeccak256(["bytes1", "uint256", "address", "uint256", "bytes32", "address"],
    ["0x00", chainId, token, epoch, nullifier, trader]);
}
const computePerkLeaf = computeTicketLeaf;
const encodeTicket = (epoch, nullifier, proof) => abi.encode(["uint256", "bytes32", "bytes32[]"], [epoch, nullifier, proof]);
function signClaim(signer, chainId, vault, roundId, nullifier, recipient) {
  return signer.signMessage(getBytes(hash(["string", "uint256", "address", "uint256", "bytes32", "address"],
    ["StockVeil:PerkClaim:v1", chainId, vault, roundId, nullifier, recipient])));
}

function merkleTree(leaves) {
  if (!leaves.length) throw new RangeError("empty tree");
  const levels = [leaves.slice()];
  while (levels.at(-1).length > 1) {
    const row = levels.at(-1), next = [];
    for (let i = 0; i < row.length; i += 2) {
      const a = row[i], b = row[i + 1];
      next.push(!b ? a : solidityPackedKeccak256(["bytes1", "bytes32", "bytes32"],
        BigInt(a) < BigInt(b) ? ["0x01", a, b] : ["0x01", b, a]));
    }
    levels.push(next);
  }
  return { root: levels.at(-1)[0], proof(index) {
    if (!Number.isInteger(index) || index < 0 || index >= leaves.length) throw new RangeError("bad leaf index");
    const path = [];
    for (const row of levels) {
      if (row[index ^ 1]) path.push(row[index ^ 1]);
      index >>= 1;
    }
    return path;
  } };
}

module.exports = { P, Q, G, H, RANGE_DOMAIN, mod, randomScalar, commit, proveRange, proveBasket,
  computeTicketLeaf, computePerkLeaf, merkleTree, encodeTicket, signClaim };

