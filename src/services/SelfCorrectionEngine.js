const Trade = require('../models/Trade');
const AgentWeight = require('../models/AgentWeight');
const MarketDataService = require('./MarketDataService');
const Logger = require('../utils/Logger');

class SelfCorrectionEngine {
  constructor(agents, evaluationHours, desks) {
    this.agents = Array.isArray(agents) ? agents : [];
    this.desks = Array.isArray(desks) ? desks : [];
    this.evaluationHours = this.getEvaluationHours(evaluationHours);
    this.marketDataService = new MarketDataService();
    this.isRunning = false;
  }

  async evaluatePastTrades() {
    if (this.isRunning) {
      Logger.warn('La autocorrección ya está en ejecución.');
      return [];
    }

    this.isRunning = true;
    const cutoff = new Date(Date.now() - this.evaluationHours * 60 * 60 * 1000);
    const results = [];

    try {
      const trades = await Trade.find({ status: 'open' });

      for (let index = 0; index < trades.length; index += 1) {
        try {
          const evaluatedTrade = await this.evaluateTrade(trades[index], cutoff);
          if (evaluatedTrade) {
            results.push(evaluatedTrade);
          }
        } catch (error) {
          Logger.error('No se pudo evaluar el trade ' + trades[index]._id, error);
        }
      }

      try {
        await this.reconcileWeights();
      } catch (error) {
        Logger.error('No se pudieron reconciliar los pesos después de la autocorrección', error);
      }
    } finally {
      this.isRunning = false;
    }

    return results;
  }

  async evaluateTrade(trade, cutoff) {
    const evaluationCutoff = cutoff instanceof Date ? cutoff : new Date(Date.now() - this.evaluationHours * 60 * 60 * 1000);

    if (!this.shouldEvaluateTrade(trade, evaluationCutoff)) {
      return null;
    }

    const currentData = await this.marketDataService.getCurrentData(trade.ticker);
    const closeReason = this.getCloseReason(trade, currentData.price, evaluationCutoff);

    if (!closeReason) {
      return null;
    }

    const outcome = this.calculateOutcome(trade, currentData.price);

    const closedTrade = await Trade.findOneAndUpdate(
      { _id: trade._id, status: 'open' },
      {
        status: 'closed',
        exitPrice: currentData.price,
        exitNotional: outcome.exitNotional,
        exitFee: outcome.exitFee,
        grossProfitLoss: outcome.grossProfitLoss,
        closedAt: new Date(),
        closeReason: closeReason,
        profitLoss: outcome.profitLoss,
        result: outcome.result
      },
      { new: true, runValidators: true }
    );

    if (!closedTrade) {
      Logger.warn('El trade ' + trade._id + ' ya había sido cerrado por otro proceso.');
      return null;
    }

    try {
      await this.adjustWeights(closedTrade.agentVotes, outcome.result, closedTrade.deskName);
    } catch (error) {
      Logger.error('El trade se cerró, pero el ajuste inmediato de pesos falló; se reintentará mediante reconciliación.', error);
    }

    return { tradeId: closedTrade._id, ticker: closedTrade.ticker, result: outcome.result, profitLoss: outcome.profitLoss, closeReason: closeReason };
  }

  shouldEvaluateTrade(trade, cutoff) {
    if (!trade) {
      return false;
    }

    const timestamp = new Date(trade.timestamp).getTime();
    const isTimeEligible = Number.isFinite(timestamp) && timestamp <= cutoff.getTime();
    const hasStopLoss = this.getPositivePrice(trade.stopLossPrice) !== null;
    const hasTakeProfit = this.getPositivePrice(trade.takeProfitPrice) !== null;

    return isTimeEligible || hasStopLoss || hasTakeProfit;
  }

  getCloseReason(trade, currentPrice, cutoff) {
    const price = this.getPositivePrice(currentPrice);
    const stopLossPrice = this.getPositivePrice(trade.stopLossPrice);
    const takeProfitPrice = this.getPositivePrice(trade.takeProfitPrice);
    const timestamp = new Date(trade.timestamp).getTime();

    if (price === null) {
      throw new Error('No se puede evaluar una posición sin un precio actual válido.');
    }
    if (stopLossPrice !== null && price <= stopLossPrice) {
      return 'stop_loss';
    }
    if (takeProfitPrice !== null && price >= takeProfitPrice) {
      return 'take_profit';
    }
    if (Number.isFinite(timestamp) && timestamp <= cutoff.getTime()) {
      return 'evaluation_window';
    }

    return null;
  }

  getPositivePrice(value) {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : null;
  }

  calculateOutcome(trade, exitPrice) {
    if (!trade || !Number.isFinite(trade.entryPrice) || trade.entryPrice <= 0 || !Number.isFinite(exitPrice) || exitPrice <= 0) {
      throw new Error('No se puede calcular el resultado con precios inválidos.');
    }

    const positionSize = Number.isFinite(trade.positionSize) && trade.positionSize > 0 ? trade.positionSize : 1;
    const exitNotional = Number((exitPrice * positionSize).toFixed(4));
    const configuredFeeBps = Number(process.env.PAPER_TRADE_FEE_BPS);
    const persistedFeeBps = Number(trade.feeBps);
    const persistedEntryFee = Number(trade.entryFee);
    const feeBps = Number.isFinite(persistedFeeBps) && persistedFeeBps >= 0 && persistedFeeBps <= 1000 ? persistedFeeBps : Number.isFinite(configuredFeeBps) && configuredFeeBps >= 0 && configuredFeeBps <= 1000 ? configuredFeeBps : 5;
    const entryFee = Number.isFinite(persistedEntryFee) && persistedEntryFee >= 0 ? persistedEntryFee : 0;
    const exitFee = Number((exitNotional * feeBps / 10000).toFixed(4));
    const grossProfitLoss = Number(((exitPrice - trade.entryPrice) * positionSize).toFixed(4));
    const profitLoss = Number((grossProfitLoss - entryFee - exitFee).toFixed(4));
    const result = profitLoss > 0 ? 'profit' : profitLoss < 0 ? 'loss' : 'breakeven';

    return {
      exitNotional: exitNotional,
      exitFee: exitFee,
      grossProfitLoss: grossProfitLoss,
      profitLoss: profitLoss,
      result: result
    };
  }

  async adjustWeights(agentVotes, result, deskName) {
    if (!Array.isArray(agentVotes)) {
      throw new Error('El trade no contiene votos de agentes para ajustar los pesos.');
    }

    for (let index = 0; index < agentVotes.length; index += 1) {
      const voteRecord = agentVotes[index];
      const agent = this.findAgent(voteRecord.agentName, deskName);
      const correct = this.isVoteCorrect(voteRecord.vote, result);
      const currentWeight = agent ? agent.getWeight() : voteRecord.weight;
      const updatedWeight = Math.max(0.2, Math.min(2.0, currentWeight + (correct ? 0.05 : -0.05)));

      await AgentWeight.findOneAndUpdate(
        { agentName: this.createWeightKey(voteRecord.agentName, deskName) },
        { weight: updatedWeight },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      if (agent) {
        agent.setWeight(updatedWeight);
      }
    }
  }

  async reconcileWeights() {
    const closedTrades = await Trade.find({ status: 'closed' }).sort({ closedAt: 1, _id: 1 }).lean();
    const calculatedWeights = {};

    for (let tradeIndex = 0; tradeIndex < closedTrades.length; tradeIndex += 1) {
      const trade = closedTrades[tradeIndex];
      const agentVotes = Array.isArray(trade.agentVotes) ? trade.agentVotes : [];

      for (let voteIndex = 0; voteIndex < agentVotes.length; voteIndex += 1) {
        const voteRecord = agentVotes[voteIndex];
        const weightKey = this.createWeightKey(voteRecord.agentName, trade.deskName);
        const currentRecord = calculatedWeights[weightKey] || {
          agentName: voteRecord.agentName,
          deskName: trade.deskName,
          weight: 1.0
        };
        const delta = this.isVoteCorrect(voteRecord.vote, trade.result) ? 0.05 : -0.05;

        currentRecord.weight = Math.max(0.2, Math.min(2.0, currentRecord.weight + delta));
        calculatedWeights[weightKey] = currentRecord;
      }
    }

    const weightKeys = Object.keys(calculatedWeights);

    for (let index = 0; index < weightKeys.length; index += 1) {
      const weightRecord = calculatedWeights[weightKeys[index]];
      await AgentWeight.findOneAndUpdate(
        { agentName: weightKeys[index] },
        { weight: weightRecord.weight },
        { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
      );

      const agent = this.findAgent(weightRecord.agentName, weightRecord.deskName);
      if (agent) {
        agent.setWeight(weightRecord.weight);
      }
    }

    return weightKeys.length;
  }

  isVoteCorrect(vote, result) {
    return (result === 'profit' && vote === 'buy') || (result === 'loss' && vote === 'sell') || (result === 'breakeven' && vote === 'hold');
  }

  createWeightKey(agentName, deskName) {
    return deskName && deskName !== 'Manual Desk' ? deskName + ':' + agentName : agentName;
  }

  findAgent(agentName, deskName) {
    for (let deskIndex = 0; deskIndex < this.desks.length; deskIndex += 1) {
      if (this.desks[deskIndex].name === deskName) {
        for (let agentIndex = 0; agentIndex < this.desks[deskIndex].agents.length; agentIndex += 1) {
          if (this.desks[deskIndex].agents[agentIndex].name === agentName) {
            return this.desks[deskIndex].agents[agentIndex];
          }
        }
      }
    }

    for (let index = 0; index < this.agents.length; index += 1) {
      if (this.agents[index].name === agentName) {
        return this.agents[index];
      }
    }

    return null;
  }

  getEvaluationHours(value) {
    const configuredValue = value === undefined || value === null ? Number(process.env.SELF_CORRECTION_HOURS) : Number(value);

    if (Number.isFinite(configuredValue) && configuredValue > 0 && configuredValue <= 24 * 365) {
      return configuredValue;
    }

    return 24;
  }
}

module.exports = SelfCorrectionEngine;
