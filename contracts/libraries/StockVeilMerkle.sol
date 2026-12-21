// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

library StockVeilMerkle {
    function computeTicketLeaf(uint256 chainId, address token, uint256 epoch, bytes32 nullifier, address trader)
        internal pure returns (bytes32)
    {
        return keccak256(abi.encodePacked(bytes1(0x00), chainId, token, epoch, nullifier, trader));
    }

    function computePerkLeaf(uint256 chainId, address vault, uint256 roundId, bytes32 nullifier, address claimSigner)
        internal pure returns (bytes32)
    {
        return keccak256(abi.encodePacked(bytes1(0x00), chainId, vault, roundId, nullifier, claimSigner));
    }

    function verify(bytes32[] memory proof, bytes32 root, bytes32 leaf) internal pure returns (bool) {
        for (uint256 i; i < proof.length; ++i) {
            bytes32 sibling = proof[i];
            leaf = leaf < sibling
                ? keccak256(abi.encodePacked(bytes1(0x01), leaf, sibling))
                : keccak256(abi.encodePacked(bytes1(0x01), sibling, leaf));
        }
        return leaf == root;
    }

    // Check the canonical flat ABI layout *before* decoding untrusted trade input.
    // Compare in words so that even a malicious length cannot overflow.
    function isTicketEncoding(bytes calldata proof) internal pure returns (bool) {
        return proof.length >= 128 && proof.length % 32 == 0
            && uint256(bytes32(proof[64:96])) == 96
            && uint256(bytes32(proof[96:128])) == proof.length / 32 - 4;
    }
}
