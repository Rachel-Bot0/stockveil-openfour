// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {IOpenFourCustomDataModule} from "../../interfaces/IOpenFourCustomDataModule.sol";
import {IOpenFourModuleSchema} from "../../interfaces/IOpenFourModuleSchema.sol";
import {OpenFourTypes, ModuleEncodeSchema, ParamDescriptor} from "../../libraries/OpenFourTypes.sol";
import {StockVeilMerkle} from "../../libraries/StockVeilMerkle.sol";

contract StockVeilCustomDataModule is Initializable, IOpenFourCustomDataModule, IOpenFourModuleSchema {
    string private constant TAG = "module.data.stock_veil";
    struct InitParams {
        bytes32 initialCommitmentRoot;
        uint256 epochDuration;
        uint256 minAnonymitySet;
        address coordinator;
    }

    address public token;
    address public fourCore;
    string private version;
    bytes32 public initialCommitmentRoot;
    uint256 public epochDuration;
    uint256 public minAnonymitySet;
    address public coordinator;
    mapping(uint256 => bytes32) public epochRoots;
    mapping(uint256 => uint256) public epochCommitmentCount;
    mapping(uint256 => uint256) public epochTicketsUsed;
    mapping(bytes32 => bool) public nullifierSpent;
    uint256 public totalShieldedTickets;
    // Executed token units, not gross or net quote.
    uint256 public totalShieldedBuyVolume;
    uint256 public totalPublicBuyVolume;
    uint256 public totalSellVolume;

    bool public migrated;
    uint256 public migratedAt;
    uint256 public migrationTotalRaised;
    uint256 public migrationRemainingForSale;
    address public initialQuoteAsset;
    address public activeCutoverQuote;
    bytes32 public cutoverPoolId;
    bytes32 public holderSnapshotRoot;

    event EpochPublished(uint256 indexed epoch, bytes32 root, uint256 commitmentCount);
    event SihCutover(address indexed oldQuote, address indexed newQuote, bytes32 newPoolId, bytes32 snapshotRoot);
    error Unauthorized();
    error InvalidEpoch();
    error InvalidCutover();
    error InvalidTicket();

    modifier onlyCoordinator() {
        if (msg.sender != coordinator) revert Unauthorized();
        _;
    }

    modifier onlyFourCore(address contextToken) {
        if (msg.sender != fourCore || token != contextToken) revert Unauthorized();
        _;
    }

    function init(address token_, address core, bytes calldata params, string calldata moduleVersion)
        external override initializer
    {
        InitParams memory p = abi.decode(params, (InitParams));
        require(token_ != address(0) && core != address(0) && p.coordinator != address(0), "zero address");
        require(p.epochDuration >= 60 && p.minAnonymitySet > 0, "invalid epoch parameters");
        token = token_;
        fourCore = core;
        version = moduleVersion;
        initialCommitmentRoot = p.initialCommitmentRoot;
        epochDuration = p.epochDuration;
        minAnonymitySet = p.minAnonymitySet;
        coordinator = p.coordinator;
    }

    function descriptor() external view override returns (bytes8, string memory, string memory) {
        return (bytes8(keccak256(bytes(TAG))), TAG, version);
    }

    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        ParamDescriptor[] memory p = new ParamDescriptor[](4);
        p[0] = ParamDescriptor("initialCommitmentRoot", "bytes32", 0, true, "Epoch zero root", "", "", "", "");
        p[1] = ParamDescriptor("epochDuration", "uint256", 0, false, "Epoch seconds", "300", "", "60", "");
        p[2] = ParamDescriptor("minAnonymitySet", "uint256", 0, false, "Minimum set size", "32", "", "1", "");
        p[3] = ParamDescriptor("coordinator", "address", 0, false, "Coordinator", "", "", "", "");
        return ModuleEncodeSchema("customData", 1, p);
    }

    // The optional initial root pins epoch 0, but does not attest its count.
    function publishEpochRoot(uint256 epoch, bytes32 root, uint256 commitmentCount) external onlyCoordinator {
        if (root == 0 || commitmentCount < minAnonymitySet || epochRoots[epoch] != 0
            || (epoch == 0 && initialCommitmentRoot != 0 && root != initialCommitmentRoot)) revert InvalidEpoch();
        epochRoots[epoch] = root;
        epochCommitmentCount[epoch] = commitmentCount;
        emit EpochPublished(epoch, root, commitmentCount);
    }

    function ticketStatus(uint256 epoch, bytes32 nullifier) external view returns (bytes32, uint256, uint256, bool) {
        return (epochRoots[epoch], epochCommitmentCount[epoch], epochTicketsUsed[epoch], nullifierSpent[nullifier]);
    }

    function afterHook(OpenFourTypes.TradeHookContext calldata ctx) external override onlyFourCore(ctx.token) {
        if (!ctx.isBuy) {
            totalSellVolume += ctx.executedAmount;
        } else if (ctx.proof.length == 0) {
            totalPublicBuyVolume += ctx.executedAmount;
        } else {
            if (!StockVeilMerkle.isTicketEncoding(ctx.proof)) revert InvalidTicket();
            (uint256 epoch, bytes32 nullifier, bytes32[] memory path) = abi.decode(ctx.proof, (uint256, bytes32, bytes32[]));
            // Do not let arbitrary proof bytes on public trades burn someone else's ticket.
            bytes32 leaf = StockVeilMerkle.computeTicketLeaf(block.chainid, token, epoch, nullifier, ctx.trader);
            if (nullifierSpent[nullifier] || !StockVeilMerkle.verify(path, epochRoots[epoch], leaf)) revert InvalidTicket();
            nullifierSpent[nullifier] = true;
            ++epochTicketsUsed[epoch];
            ++totalShieldedTickets;
            totalShieldedBuyVolume += ctx.executedAmount;
        }
    }

    function onMigrate(OpenFourTypes.MigrateHookContext calldata ctx) external override onlyFourCore(ctx.token) {
        require(!migrated, "already migrated");
        migrated = true;
        migratedAt = ctx.timestamp;
        migrationTotalRaised = ctx.totalRaised;
        migrationRemainingForSale = ctx.remainingForSale;
        initialQuoteAsset = ctx.quoteAsset;
    }

    function recordSihCutover(address oldQuote, address newQuote, bytes32 newPoolId, bytes32 snapshotRoot)
        external onlyCoordinator
    {
        if (!migrated || activeCutoverQuote != address(0) || oldQuote != initialQuoteAsset || newQuote == oldQuote
            || newQuote == address(0) || newPoolId == 0 || snapshotRoot == 0) revert InvalidCutover();
        activeCutoverQuote = newQuote;
        cutoverPoolId = newPoolId;
        holderSnapshotRoot = snapshotRoot;
        emit SihCutover(oldQuote, newQuote, newPoolId, snapshotRoot);
    }
}

