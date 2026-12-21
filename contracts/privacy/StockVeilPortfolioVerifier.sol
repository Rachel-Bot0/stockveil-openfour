// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BN254Pedersen as BN} from "../libraries/BN254Pedersen.sol";

/// @notice Proves numerical predicates on supplied commitments. A relying party must
/// authenticate the ordered basket (distinct instrument IDs, ownership, prices and
/// snapshot) and check the rules and subject, not accept arbitrary self-reports.
contract StockVeilPortfolioVerifier {
    struct Attestation {
        bytes32 contextId;
        bytes32 basketHash;
        bytes32 rulesHash;
        address subject;
        uint256 verifiedAt;
    }
    mapping(bytes32 => bool) public usedNullifiers;
    mapping(bytes32 => Attestation) public attestations;
    event PortfolioRulesVerified(bytes32 indexed contextId, bytes32 indexed attestationNullifier,
        address indexed subject, bytes32 basketHash, bytes32 rulesHash);
    error ReplayedNullifier();
    error InvalidRules();
    error InvalidCommitment(uint256 index);
    error InvalidTotalProof();
    error InvalidCapProof(uint256 index);
    error InvalidFloorProof(uint256 index);

    function generatorG() external pure returns (BN.Point memory) { return BN.generatorG(); }
    function generatorH() external pure returns (BN.Point memory) { return BN.generatorH(); }

    /// @dev floorSlackProofs has one entry per asset: meaningful floor for the
    /// diversified prefix, zero floor thereafter. This bounds *all* openings,
    /// so neither addition nor multiplication by 10000 can wrap modulo Q.
    function verifyBasketRules(
        bytes32 contextId, bytes32 attestationNullifier, BN.Point[] calldata assetCommitments,
        uint256 minTotalUsdCents, uint16 maxSingleAssetBps, uint8 minDiversifiedAssets,
        uint256 minAssetFloorUsdCents, uint8 rangeBits, BN.RangeProof calldata totalSlackProof,
        BN.RangeProof[] calldata capSlackProofs, BN.RangeProof[] calldata floorSlackProofs
    ) external {
        if (usedNullifiers[attestationNullifier]) revert ReplayedNullifier();
        uint256 n = assetCommitments.length;
        if (n == 0 || n > type(uint8).max || n < minDiversifiedAssets || maxSingleAssetBps == 0
            || maxSingleAssetBps > 10000 || rangeBits == 0 || rangeBits > 32
            || minTotalUsdCents > type(uint32).max || minAssetFloorUsdCents > type(uint32).max
            || (minDiversifiedAssets != 0 && minAssetFloorUsdCents == 0)
            || capSlackProofs.length != n || floorSlackProofs.length != n) revert InvalidRules();

        bytes32 basketHash = keccak256(abi.encode(assetCommitments));
        bytes32 rulesHash = keccak256(abi.encode(minTotalUsdCents, maxSingleAssetBps, minDiversifiedAssets,
            minAssetFloorUsdCents, rangeBits));
        bytes32 domain = keccak256(abi.encode(BN.RANGE_DOMAIN, block.chainid, address(this), msg.sender,
            contextId, attestationNullifier, basketHash, rulesHash));
        BN.Point memory total;
        for (uint256 i; i < n; ++i) {
            if (!BN.isOnCurve(assetCommitments[i])) revert InvalidCommitment(i);
            for (uint256 j; j < i; ++j) {
                if (BN.eq(assetCommitments[i], assetCommitments[j])) revert InvalidCommitment(i);
            }
            total = BN.ecAdd(total, assetCommitments[i]);
        }
        BN.Point memory totalSlack = BN.ecAdd(total, BN.ecNeg(BN.ecMul(BN.generatorG(), minTotalUsdCents)));
        if (!BN.verifyRangeProof(totalSlack, rangeBits, totalSlackProof, domain)) revert InvalidTotalProof();

        BN.Point memory cap = BN.ecMul(total, maxSingleAssetBps);
        BN.Point memory minusFloor = BN.ecNeg(BN.ecMul(BN.generatorG(), minAssetFloorUsdCents));
        for (uint256 i; i < n; ++i) {
            BN.Point memory asset = assetCommitments[i];
            BN.Point memory capSlack = BN.ecAdd(cap, BN.ecNeg(BN.ecMul(asset, 10000)));
            if (!BN.verifyRangeProof(capSlack, rangeBits, capSlackProofs[i], domain)) revert InvalidCapProof(i);
            BN.Point memory floorSlack = i < minDiversifiedAssets ? BN.ecAdd(asset, minusFloor) : asset;
            if (!BN.verifyRangeProof(floorSlack, rangeBits, floorSlackProofs[i], domain)) revert InvalidFloorProof(i);
        }
        usedNullifiers[attestationNullifier] = true;
        attestations[attestationNullifier] = Attestation(contextId, basketHash, rulesHash, msg.sender, block.timestamp);
        emit PortfolioRulesVerified(contextId, attestationNullifier, msg.sender, basketHash, rulesHash);
    }
}
