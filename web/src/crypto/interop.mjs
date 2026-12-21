// Run from the repository root against precompiled Hardhat artifacts.
import assert from 'node:assert/strict'
import hardhat from 'hardhat'
import nodeProver from '../../../scripts/bn254Prover.js'
import { proveBasket, verifyBasketProof, randomWord } from './stockveilCrypto.ts'

const { ethers } = hardhat
const [subject] = await ethers.getSigners()
const { chainId } = await ethers.provider.getNetwork()
const verifier = await ethers.deployContract('StockVeilPortfolioVerifier')
await verifier.waitForDeployment()
const statement = {
  chainId, verifier: verifier.target, subject: subject.address, contextId: ethers.id('Web cross-check'),
  nullifier: randomWord(), minTotalUsdCents: 90000n, maxSingleAssetBps: 4500, minDiversifiedAssets: 3,
  minAssetFloorUsdCents: 10000n, rangeBits: 29,
}
const input = { ...statement, balances: [35000n, 30000n, 20000n, 15000n] }
const web = proveBasket(input)
const tx = await verifier.verifyBasketRules(statement.contextId, statement.nullifier, web.assetCommitments,
  statement.minTotalUsdCents, statement.maxSingleAssetBps, statement.minDiversifiedAssets,
  statement.minAssetFloorUsdCents, statement.rangeBits, web.totalSlackProof, web.capSlackProofs,
  web.floorSlackProofs, { gasLimit: 16700000 })
await tx.wait()
assert(await verifier.usedNullifiers(statement.nullifier))
const args = nodeProver.proveBasket(input)
assert(verifyBasketProof(statement, {
  assetCommitments: args[2], totalSlackProof: args[8], capSlackProofs: args[9], floorSlackProofs: args[10],
}))
console.log('Passed: TypeScript prover → Solidity verifier; Node prover → TypeScript verifier.')
