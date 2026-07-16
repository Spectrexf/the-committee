const Trade = require('../models/Trade');

class PortfolioRiskService {
  constructor() {
    this.maxOpenPositionsPerDesk = this.getPositiveInteger(process.env.RISK_MAX_OPEN_POSITIONS_PER_DESK, 2, 100);
    this.maxTotalOpenPositions = this.getPositiveInteger(process.env.RISK_MAX_TOTAL_OPEN_POSITIONS, 6, 1000);
    this.maxDeskExposurePercent = this.getPercent(process.env.RISK_MAX_DESK_EXPOSURE_PERCENT, 30);
  }

  async evaluateOpenPosition(deskName, initialCapital, proposedNotional) {
    const capital = this.getPositiveNumber(initialCapital, 10000);
    const requestedNotional = this.getPositiveNumber(proposedNotional, 0);

    if (!requestedNotional) {
      return this.createDecision(false, 'El nocional propuesto no es válido.', 0, 0, 0, 0, capital, requestedNotional);
    }

    const openTrades = await Trade.find({ status: 'open' }).select('deskName entryNotional entryPrice positionSize').lean();
    let deskOpenPositions = 0;
    let deskOpenNotional = 0;

    for (let index = 0; index < openTrades.length; index += 1) {
      if (openTrades[index].deskName === deskName) {
        deskOpenPositions += 1;
        deskOpenNotional += this.getTradeNotional(openTrades[index]);
      }
    }

    const totalOpenPositions = openTrades.length;
    const projectedDeskOpenPositions = deskOpenPositions + 1;
    const projectedDeskNotional = deskOpenNotional + requestedNotional;
    const projectedDeskExposurePercent = projectedDeskNotional / capital * 100;

    if (totalOpenPositions >= this.maxTotalOpenPositions) {
      return this.createDecision(false, 'Se alcanzó el máximo global de posiciones abiertas.', deskOpenPositions, totalOpenPositions, deskOpenNotional, projectedDeskExposurePercent, capital, requestedNotional);
    }
    if (deskOpenPositions >= this.maxOpenPositionsPerDesk) {
      return this.createDecision(false, 'Se alcanzó el máximo de posiciones abiertas para este desk.', deskOpenPositions, totalOpenPositions, deskOpenNotional, projectedDeskExposurePercent, capital, requestedNotional);
    }
    if (projectedDeskExposurePercent > this.maxDeskExposurePercent) {
      return this.createDecision(false, 'La exposición proyectada del desk supera el límite configurado.', deskOpenPositions, totalOpenPositions, deskOpenNotional, projectedDeskExposurePercent, capital, requestedNotional);
    }

    return this.createDecision(true, 'La posición respeta los límites de cartera.', deskOpenPositions, totalOpenPositions, deskOpenNotional, projectedDeskExposurePercent, capital, requestedNotional);
  }

  createDecision(allowed, reason, deskOpenPositions, totalOpenPositions, deskOpenNotional, projectedDeskExposurePercent, initialCapital, requestedNotional) {
    return {
      allowed: allowed,
      reason: reason,
      deskOpenPositions: deskOpenPositions,
      totalOpenPositions: totalOpenPositions,
      deskOpenNotional: this.round(deskOpenNotional, 2),
      requestedNotional: this.round(requestedNotional, 2),
      projectedDeskExposurePercent: this.round(projectedDeskExposurePercent, 2),
      maxOpenPositionsPerDesk: this.maxOpenPositionsPerDesk,
      maxTotalOpenPositions: this.maxTotalOpenPositions,
      maxDeskExposurePercent: this.maxDeskExposurePercent,
      initialCapital: this.round(initialCapital, 2)
    };
  }

  getTradeNotional(trade) {
    const persistedNotional = Number(trade && trade.entryNotional);

    if (Number.isFinite(persistedNotional) && persistedNotional > 0) {
      return persistedNotional;
    }

    const entryPrice = Number(trade && trade.entryPrice);
    const positionSize = Number(trade && trade.positionSize);
    return Number.isFinite(entryPrice) && entryPrice > 0 && Number.isFinite(positionSize) && positionSize > 0 ? entryPrice * positionSize : 0;
  }

  getPositiveInteger(value, fallback, maximum) {
    const numericValue = Number(value);

    if (Number.isInteger(numericValue) && numericValue > 0 && numericValue <= maximum) {
      return numericValue;
    }

    return fallback;
  }

  getPercent(value, fallback) {
    const numericValue = Number(value);

    if (Number.isFinite(numericValue) && numericValue > 0 && numericValue <= 100) {
      return numericValue;
    }

    return fallback;
  }

  getPositiveNumber(value, fallback) {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : fallback;
  }

  round(value, decimals) {
    const factor = Math.pow(10, decimals);

    return Math.round(value * factor) / factor;
  }
}

module.exports = PortfolioRiskService;
