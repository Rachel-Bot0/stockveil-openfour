// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BaseTaxVault} from "./BaseTaxVault.sol";
import {ModuleEncodeSchema, ParamDescriptor} from "../libraries/OpenFourTypes.sol";
import {StockVeilMerkle} from "../libraries/StockVeilMerkle.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import {SafeERC20, IERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @notice Perk snapshots contain one-time claim keys, not the underlying holder addresses.
/// @dev Publish only standard, non-rebasing, exact-transfer ERC20 reward assets.
contract StockVeilTaxVault is BaseTaxVault, ReentrancyGuardUpgradeable {
    using SafeERC20 for IERC20;
    struct PerkRound {
        bytes32 snapshotRoot;
        address rewardAsset;
        uint256 rewardPerClaim;
        uint256 maxClaims;
        uint256 claims;
    }

    address public snapshotPublisher;
    address private author;
    address public activeCutoverQuote;
    uint256 public roundCount;
    mapping(address => uint256) public receivedTaxByAsset;
    mapping(address => uint256) public reservedByAsset;
    mapping(uint256 => PerkRound) public rounds;
    mapping(uint256 => mapping(bytes32 => bool)) public claimed;

    event QuoteCutover(address indexed oldQuote, address indexed newQuote);
    event PerkRoundPublished(uint256 indexed roundId, bytes32 snapshotRoot, address rewardAsset, uint256 rewardPerClaim, uint256 maxClaims);
    event PerkClaimed(uint256 indexed roundId, bytes32 indexed nullifier, address recipient);
    error UnauthorizedPublisher();
    error InvalidRound();
    error AlreadyClaimed();
    error InvalidMembership();
    error InvalidSignature();
    error InsufficientBacking();

    modifier onlyPublisher() {
        if (msg.sender != snapshotPublisher && msg.sender != owner()) revert UnauthorizedPublisher();
        _;
    }

    function _customInit(address[] calldata, bytes calldata initParams) internal override {
        __ReentrancyGuard_init();
        (snapshotPublisher, author) = abi.decode(initParams, (address, address));
        require(snapshotPublisher != address(0), "zero publisher");
        _setTypeId(keccak256("taxvault.stock_veil.private_perks"));
    }

    function authorWallet() public view override returns (address) { return author; }

    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        ParamDescriptor[] memory p = new ParamDescriptor[](2);
        p[0] = ParamDescriptor("snapshotPublisher", "address", 0, false, "Snapshot publisher", "", "", "", "");
        p[1] = ParamDescriptor("authorWallet_", "address", 0, true, "Author wallet", "", "Zero waives fees", "", "");
        return ModuleEncodeSchema("taxVault", 1, p);
    }

    function recordQuoteCutover(address newQuote) external onlyPublisher {
        require(newQuote != address(0) && newQuote != _taxVaultQuote && activeCutoverQuote == address(0), "invalid cutover");
        activeCutoverQuote = newQuote;
        emit QuoteCutover(_taxVaultQuote, newQuote);
    }

    function onERC20TaxReceived(address asset, uint256 amount) public override onlyTaxSender {
        require(asset != address(0) && (asset == _taxVaultQuote || asset == activeCutoverQuote), "BaseTaxVault: wrong asset");
        receivedTaxByAsset[asset] += amount;
    }

    function publishPerkRound(bytes32 snapshotRoot, address rewardAsset, uint256 rewardPerClaim, uint256 maxClaims)
        external onlyPublisher nonReentrant returns (uint256 roundId)
    {
        if (snapshotRoot == 0 || rewardAsset == address(0) || rewardPerClaim == 0 || maxClaims == 0) revert InvalidRound();
        uint256 reserved = reservedByAsset[rewardAsset] + rewardPerClaim * maxClaims;
        if (IERC20(rewardAsset).balanceOf(address(this)) < reserved) revert InsufficientBacking();
        reservedByAsset[rewardAsset] = reserved;
        roundId = ++roundCount;
        rounds[roundId] = PerkRound(snapshotRoot, rewardAsset, rewardPerClaim, maxClaims, 0);
        emit PerkRoundPublished(roundId, snapshotRoot, rewardAsset, rewardPerClaim, maxClaims);
    }

    function claimPerk(uint256 roundId, bytes32 nullifier, address claimSigner, address freshRecipient,
        bytes32[] calldata merkleProof, bytes calldata signature) external nonReentrant
    {
        PerkRound storage round = rounds[roundId];
        if (claimed[roundId][nullifier]) revert AlreadyClaimed();
        if (round.claims >= round.maxClaims || freshRecipient == address(0)) revert InvalidRound();
        bytes32 leaf = StockVeilMerkle.computePerkLeaf(block.chainid, address(this), roundId, nullifier, claimSigner);
        if (!StockVeilMerkle.verify(merkleProof, round.snapshotRoot, leaf)) revert InvalidMembership();
        bytes32 digest = keccak256(abi.encode("StockVeil:PerkClaim:v1", block.chainid, address(this), roundId, nullifier, freshRecipient));
        if (ECDSA.recover(ECDSA.toEthSignedMessageHash(digest), signature) != claimSigner) revert InvalidSignature();

        claimed[roundId][nullifier] = true;
        ++round.claims;
        reservedByAsset[round.rewardAsset] -= round.rewardPerClaim;
        emit PerkClaimed(roundId, nullifier, freshRecipient);
        IERC20(round.rewardAsset).safeTransfer(freshRecipient, round.rewardPerClaim);
    }
}
