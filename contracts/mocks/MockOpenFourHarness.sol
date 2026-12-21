// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {OpenFourTypes} from "../libraries/OpenFourTypes.sol";
import {StockVeilPresetValidator} from "../validators/StockVeilPresetValidator.sol";
import {StockVeilTradeModule} from "../modules/trade/StockVeilTradeModule.sol";
import {StockVeilCustomDataModule} from "../modules/data/StockVeilCustomDataModule.sol";
import {BN254Pedersen as BN} from "../libraries/BN254Pedersen.sol";

// Local tests only. No curve, real quote settlement, fee router or SIH integration.
contract MockERC20 is ERC20 {
    constructor(string memory name_, string memory symbol_) ERC20(name_, symbol_) {}
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract MockOpenFourToken is ERC20 {
    address public immutable customData;
    address public immutable tradeModule;

    constructor(string memory name_, string memory symbol_, uint256 supply, address data, address trade)
        ERC20(name_, symbol_)
    {
        customData = data;
        tradeModule = trade;
        _mint(msg.sender, supply);
    }
}

/// @dev Single launch. Uses a one-to-one notional quote and a real ERC20 inventory.
contract MockOpenFourCore {
    StockVeilPresetValidator public immutable validator;
    address private immutable tradeImplementation;
    address private immutable dataImplementation;
    StockVeilTradeModule public tradeModule;
    StockVeilCustomDataModule public customData;
    MockOpenFourToken public token;
    address public creator;
    address public quote;
    uint256 public totalRaised;
    uint256 public remainingForSale;
    bool public migrated;

    constructor(address validator_, address trade_, address data_) {
        validator = StockVeilPresetValidator(validator_);
        tradeImplementation = trade_;
        dataImplementation = data_;
    }

    function createToken(OpenFourTypes.TokenInitParams calldata params) external {
        require(creator == address(0), "already created");
        validator.validate(1, params);
        creator = msg.sender;
        quote = params.quoteAsset;
        remainingForSale = params.saleAmount;
        tradeModule = StockVeilTradeModule(Clones.clone(tradeImplementation));
        customData = StockVeilCustomDataModule(Clones.clone(dataImplementation));
        token = new MockOpenFourToken(params.name, params.symbol, params.saleAmount, address(customData), address(tradeModule));
        customData.init(address(token), address(this), params.customDataParams, "1.0.0");
        tradeModule.init(address(token), address(this), params.tradeParams, "1.0.0");
    }

    function trade(uint256 amount, bool isBuy, bytes calldata proof) external {
        require(!migrated && amount != 0, "not trading");
        OpenFourTypes.TradeResult memory result = tradeModule.evaluate(OpenFourTypes.TradeContext(
            address(token), msg.sender, amount, isBuy, block.timestamp, block.number,
            remainingForSale, totalRaised, amount, proof
        ));
        OpenFourTypes.revertIfDisallowed(result);
        require(amount >= result.minAmount && (result.maxAmount == 0 || amount <= result.maxAmount), "outside limits");
        if (isBuy) {
            remainingForSale -= amount;
            totalRaised += amount;
        } else {
            remainingForSale += amount;
            totalRaised -= amount;
        }
        customData.afterHook(OpenFourTypes.TradeHookContext(address(token), msg.sender, amount, amount,
            isBuy, block.timestamp, block.number, amount, amount, proof));
        if (isBuy) token.transfer(msg.sender, amount);
        else token.transferFrom(msg.sender, address(this), amount);
    }

    function migrate() external {
        require(msg.sender == creator && !migrated, "cannot migrate");
        migrated = true;
        customData.onMigrate(OpenFourTypes.MigrateHookContext(address(this), address(token), quote, creator,
            totalRaised, remainingForSale, block.timestamp));
    }
}

contract MockBN254 {
    function commit(uint256 value, uint256 blind) external view returns (BN.Point memory) { return BN.commit(value, blind); }
    function isOnCurve(BN.Point calldata p) external pure returns (bool) { return BN.isOnCurve(p); }
    function verifyRangeProof(BN.Point calldata c, uint8 bits, BN.RangeProof calldata proof) external view returns (bool) {
        return BN.verifyRangeProof(c, bits, proof);
    }
}

