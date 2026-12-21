// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {OpenFourTypes} from "../libraries/OpenFourTypes.sol";
import {IOpenFourPresetValidator} from "../interfaces/IOpenFourPresetValidator.sol";
import {StockVeilTradeModule} from "../modules/trade/StockVeilTradeModule.sol";
import {StockVeilCustomDataModule} from "../modules/data/StockVeilCustomDataModule.sol";

contract StockVeilPresetValidator is IOpenFourPresetValidator {
    struct Bounds { uint256 minAnonymitySet; }
    Bounds public bounds;
    error InvalidPreset();

    constructor(uint256 minimumSet) {
        if (minimumSet == 0) revert InvalidPreset();
        bounds = Bounds(minimumSet);
    }

    function validate(uint256, OpenFourTypes.TokenInitParams calldata params) external view override {
        StockVeilTradeModule.TradeConfig memory t = abi.decode(params.tradeParams, (StockVeilTradeModule.TradeConfig));
        StockVeilCustomDataModule.InitParams memory d = abi.decode(params.customDataParams, (StockVeilCustomDataModule.InitParams));
        if (t.ticketTokenAmount == 0 || t.ticketTokenAmount > params.saleAmount
            || t.shieldedWindowDuration < 60 || t.shieldedWindowDuration > 7 days
            || t.minAnonymitySet < bounds.minAnonymitySet || t.minAnonymitySet != d.minAnonymitySet
            || t.maxTicketsPerEpoch == 0 || t.buyFeeBps > 1000 || t.sellFeeBps > 1000
            || ((t.buyFeeBps != 0 || t.sellFeeBps != 0) && t.feeRecipient == address(0))
            || d.epochDuration < 60 || d.coordinator == address(0)) revert InvalidPreset();
    }
}
