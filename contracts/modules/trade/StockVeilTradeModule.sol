// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {IOpenFourTradeModule} from "../../interfaces/IOpenFourTradeModule.sol";
import {IOpenFourToken} from "../../interfaces/IOpenFourToken.sol";
import {IOpenFourModuleSchema} from "../../interfaces/IOpenFourModuleSchema.sol";
import {OpenFourTypes, ModuleEncodeSchema, ParamDescriptor} from "../../libraries/OpenFourTypes.sol";
import {StockVeilMerkle} from "../../libraries/StockVeilMerkle.sol";
import {StockVeilCustomDataModule} from "../data/StockVeilCustomDataModule.sol";

contract StockVeilTradeModule is Initializable, IOpenFourTradeModule, IOpenFourModuleSchema {
    string private constant TAG = "module.trade.stock_veil";
    struct TradeConfig {
        uint256 ticketTokenAmount;
        uint256 shieldedWindowDuration;
        uint256 maxTicketsPerEpoch;
        uint256 minAnonymitySet;
        uint16 buyFeeBps;
        uint16 sellFeeBps;
        address feeRecipient;
    }
    TradeConfig public config;
    uint256 public launchTimestamp;
    address public token;
    address public fourCore;
    string private version;

    error StockVeilMissingCustomData();
    error StockVeilFixedDenominationRequired();
    error StockVeilInvalidProofEncoding();
    error StockVeilEpochNotPublished();
    error StockVeilAnonymitySetTooSmall();
    error StockVeilEpochCapReached();
    error StockVeilNullifierAlreadySpent();
    error StockVeilInvalidMerkleProof();
    error StockVeilSellsPausedInShieldedWindow();

    function init(address token_, address core, bytes calldata params, string calldata moduleVersion)
        external override initializer
    {
        require(token_ != address(0) && core != address(0), "zero address");
        token = token_;
        fourCore = core;
        version = moduleVersion;
        config = abi.decode(params, (TradeConfig));
        require(config.shieldedWindowDuration <= 7 days, "window too long");
        launchTimestamp = block.timestamp;
    }

    function descriptor() external view override returns (bytes8, string memory, string memory) {
        return (bytes8(keccak256(bytes(TAG))), TAG, version);
    }

    function getInitParams() external view override returns (bytes memory) { return abi.encode(config); }

    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        ParamDescriptor[] memory p = new ParamDescriptor[](7);
        p[0] = ParamDescriptor("ticketTokenAmount", "uint256", 18, false, "Tokens per ticket", "100", "", "", "");
        p[1] = ParamDescriptor("shieldedWindowDuration", "uint256", 0, false, "Shielded seconds", "900", "", "60", "604800");
        p[2] = ParamDescriptor("maxTicketsPerEpoch", "uint256", 0, false, "Ticket cap", "32", "", "1", "");
        p[3] = ParamDescriptor("minAnonymitySet", "uint256", 0, false, "Minimum set size", "32", "", "1", "");
        p[4] = ParamDescriptor("buyFeeBps", "uint16", 0, true, "Buy fee (bps)", "0", "", "0", "1000");
        p[5] = ParamDescriptor("sellFeeBps", "uint16", 0, true, "Sell fee (bps)", "0", "", "0", "1000");
        p[6] = ParamDescriptor("feeRecipient", "address", 0, true, "Fee recipient", "", "Required for fees", "", "");
        return ModuleEncodeSchema("trade", 1, p);
    }

    function evaluate(OpenFourTypes.TradeContext calldata ctx)
        external view override returns (OpenFourTypes.TradeResult memory result)
    {
        if (ctx.token != token || token == address(0)) return _deny(StockVeilMissingCustomData.selector);
        bool shielded = ctx.timestamp < launchTimestamp + config.shieldedWindowDuration;
        if (shielded) {
            if (!ctx.isBuy) return _deny(StockVeilSellsPausedInShieldedWindow.selector);
            if (ctx.amount != config.ticketTokenAmount) return _deny(StockVeilFixedDenominationRequired.selector);
            result.minAmount = result.maxAmount = config.ticketTokenAmount;
        }
        // A public buy needs no ticket. If supplied, afterHook will consume it.
        if (ctx.isBuy && (shielded || ctx.proof.length != 0)) {
            bytes4 reason = _ticketError(ctx);
            if (reason != 0) return _deny(reason);
        }
        result.allowed = true;
        uint16 bps = ctx.isBuy ? config.buyFeeBps : config.sellFeeBps;
        if (bps > 0) {
            result.fees = new OpenFourTypes.FeeTier[](1);
            result.fees[0] = OpenFourTypes.FeeTier(config.feeRecipient, bps);
        }
    }

    function _ticketError(OpenFourTypes.TradeContext calldata ctx) private view returns (bytes4) {
        if (!StockVeilMerkle.isTicketEncoding(ctx.proof)) return StockVeilInvalidProofEncoding.selector;
        (uint256 epoch, bytes32 nullifier, bytes32[] memory path) = abi.decode(ctx.proof, (uint256, bytes32, bytes32[]));
        // Missing modules, failed reads and short returndata must not revert a preview.
        (bool ok, bytes memory data) = token.staticcall(abi.encodeCall(IOpenFourToken.customData, ()));
        if (!ok || data.length != 32 || uint256(bytes32(data)) > type(uint160).max) return StockVeilMissingCustomData.selector;
        address module = abi.decode(data, (address));
        (ok, data) = module.staticcall(abi.encodeCall(StockVeilCustomDataModule.ticketStatus, (epoch, nullifier)));
        if (!ok || data.length != 128) return StockVeilMissingCustomData.selector;
        (bytes32 root, uint256 count, uint256 used, uint256 spent) = abi.decode(data, (bytes32, uint256, uint256, uint256));
        if (root == 0) return StockVeilEpochNotPublished.selector;
        if (count < config.minAnonymitySet) return StockVeilAnonymitySetTooSmall.selector;
        if (spent != 0) return StockVeilNullifierAlreadySpent.selector;
        if (used >= config.maxTicketsPerEpoch) return StockVeilEpochCapReached.selector;
        bytes32 leaf = StockVeilMerkle.computeTicketLeaf(block.chainid, ctx.token, epoch, nullifier, ctx.trader);
        if (!StockVeilMerkle.verify(path, root, leaf)) return StockVeilInvalidMerkleProof.selector;
        return bytes4(0);
    }

    function _deny(bytes4 selector) private pure returns (OpenFourTypes.TradeResult memory result) {
        result.allowed = false;
        result.revertData = abi.encodeWithSelector(selector);
    }
}

