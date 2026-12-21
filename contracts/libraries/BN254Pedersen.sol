// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice BN254 G1 Pedersen commitments and a parallel Schnorr OR proof per bit.
library BN254Pedersen {
    uint256 internal constant P = 21888242871839275222246405745257275088696311157297823662689037894645226208583;
    uint256 internal constant Q = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    bytes32 internal constant RANGE_DOMAIN = keccak256("StockVeil:BN254:Range:v1");

    struct Point { uint256 x; uint256 y; }
    struct RangeProof {
        Point[] bitCommitments;
        Point[] a0;
        Point[] a1;
        uint256[] e0;
        uint256[] s0;
        uint256[] s1;
    }

    error InvalidCurveOperation();

    function generatorG() internal pure returns (Point memory) { return Point(1, 2); }

    /// @dev First valid x starting at keccak256("StockVeil:BN254:Pedersen:H:v1") % P
    /// (one increment), canonical even square root. Re-derived in bn254Prover.js.
    function generatorH() internal pure returns (Point memory) {
        return Point(
            19715433570354829024320925108868146588492295525994990008374485723704661916988,
            11675795164728785412064952225636182062095897604096106743843479342085404228542
        );
    }

    function isOnCurve(Point memory p) internal pure returns (bool) {
        if (p.x == 0 && p.y == 0) return true; // EIP-196 identity
        return p.x < P && p.y < P && mulmod(p.y, p.y, P) == addmod(mulmod(mulmod(p.x, p.x, P), p.x, P), 3, P);
    }

    function eq(Point memory a, Point memory b) internal pure returns (bool) {
        return a.x == b.x && a.y == b.y;
    }

    function ecNeg(Point memory p) internal pure returns (Point memory) {
        return Point(p.x, p.y == 0 ? 0 : P - p.y);
    }

    function ecAdd(Point memory a, Point memory b) internal view returns (Point memory result) {
        uint256[4] memory input = [a.x, a.y, b.x, b.y];
        bool ok;
        assembly ("memory-safe") {
            ok := staticcall(gas(), 6, input, 128, result, 64)
            ok := and(ok, eq(returndatasize(), 64))
        }
        if (!ok) revert InvalidCurveOperation();
    }

    function ecMul(Point memory a, uint256 scalar) internal view returns (Point memory result) {
        uint256[3] memory input = [a.x, a.y, scalar];
        bool ok;
        assembly ("memory-safe") {
            ok := staticcall(gas(), 7, input, 96, result, 64)
            ok := and(ok, eq(returndatasize(), 64))
        }
        if (!ok) revert InvalidCurveOperation();
    }

    function commit(uint256 v, uint256 r) internal view returns (Point memory) {
        return ecAdd(ecMul(generatorG(), v), ecMul(generatorH(), r));
    }

    function verifyRangeProof(Point memory c, uint8 bits, RangeProof calldata proof) internal view returns (bool) {
        return verifyRangeProof(c, bits, proof, RANGE_DOMAIN);
    }

    function verifyRangeProof(Point memory c, uint8 bits, RangeProof calldata proof, bytes32 domainTag)
        internal view returns (bool)
    {
        if (bits == 0 || bits > 32 || !isOnCurve(c) || proof.bitCommitments.length != bits
            || proof.a0.length != bits || proof.a1.length != bits || proof.e0.length != bits
            || proof.s0.length != bits || proof.s1.length != bits) return false;

        uint256 e = uint256(keccak256(abi.encode(domainTag, c.x, c.y, proof.bitCommitments, proof.a0, proof.a1))) % Q;
        Point memory sum;
        Point memory h = generatorH();
        Point memory minusG = ecNeg(generatorG());
        for (uint256 i; i < bits; ++i) {
            Point memory b = proof.bitCommitments[i];
            if (!isOnCurve(b) || !isOnCurve(proof.a0[i]) || !isOnCurve(proof.a1[i])
                || proof.e0[i] >= Q || proof.s0[i] >= Q || proof.s1[i] >= Q) return false;
            uint256 e1 = addmod(e, Q - proof.e0[i], Q);
            if (!eq(ecMul(h, proof.s0[i]), ecAdd(proof.a0[i], ecMul(b, proof.e0[i])))) return false;
            if (!eq(ecMul(h, proof.s1[i]), ecAdd(proof.a1[i], ecMul(ecAdd(b, minusG), e1)))) return false;
            sum = ecAdd(sum, ecMul(b, 1 << i));
        }
        return eq(sum, c);
    }
}

