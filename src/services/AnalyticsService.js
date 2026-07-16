const Trade = require('../models/Trade');

class AnalyticsService {
  constructor(desks) {
    this.desks = Array.isArray(desks) ? desks : [];
  }

  async getOverview() {
    const trades = await Trade.find({}).sort({ timestamp: 1, closedAt: 1 }).lean();
    const portfolioTrades = this.getPortfolioTrades(trades);
    const deskAnalytics = [];

    for (let deskIndex = 0; deskIndex < this.desks.length; deskIndex += 1) {
      const desk = this.desks[deskIndex];
      deskAnalytics.push(this.calculateDeskMetrics(desk, trades));
    }

    return {
      generatedAt: new Date(),
      portfolio: this.calculatePortfolioMetrics(deskAnalytics, portfolioTrades),
      desks: this.sortDesks(deskAnalytics),
      agents: this.calculateAgentMetrics(portfolioTrades)
    };
  }

  async getDeskAnalytics(deskName) {
    const overview = await this.getOverview();

    for (let index = 0; index < overview.desks.length; index += 1) {
      if (overview.desks[index].deskName === deskName) {
        return overview.desks[index];
      }
    }

    return null;
  }

  calculateDeskMetrics(desk, allTrades) {
    const deskTrades = [];

    for (let index = 0; index < allTrades.length; index += 1) {
      if (allTrades[index].deskName === desk.name) {
        deskTrades.push(allTrades[index]);
      }
    }

    const metrics = this.calculateTradeMetrics(desk.initialCapital, deskTrades);
    metrics.deskName = desk.name;
    metrics.watchlist = desk.watchlist.slice();
    return metrics;
  }

  getPortfolioTrades(trades) {
    const portfolioTrades = [];

    for (let tradeIndex = 0; tradeIndex < trades.length; tradeIndex += 1) {
      for (let deskIndex = 0; deskIndex < this.desks.length; deskIndex += 1) {
        if (trades[tradeIndex].deskName === this.desks[deskIndex].name) {
          portfolioTrades.push(trades[tradeIndex]);
          break;
        }
      }
    }

    return portfolioTrades;
  }

  calculatePortfolioMetrics(deskAnalytics, allTrades) {
    let initialCapital = 0;

    for (let index = 0; index < deskAnalytics.length; index += 1) {
      initialCapital += this.getNumber(deskAnalytics[index].initialCapital);
    }

    const metrics = this.calculateTradeMetrics(initialCapital, allTrades);
    metrics.deskCount = deskAnalytics.length;
    return metrics;
  }

  calculateTradeMetrics(initialCapital, trades) {
    const closedTrades = [];
    let openPositions = 0;
    let openNotional = 0;
    let winningTrades = 0;
    let losingTrades = 0;
    let breakevenTrades = 0;
    let realizedPnL = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    let totalWin = 0;
    let totalLoss = 0;
    let totalHoldingHours = 0;
    let holdingSamples = 0;
    let stopLossClosures = 0;
    let takeProfitClosures = 0;
    let evaluationClosures = 0;

    for (let index = 0; index < trades.length; index += 1) {
      const trade = trades[index];
      if (trade.status === 'open') {
        openPositions += 1;
        openNotional += this.getOpenNotional(trade);
        continue;
      }
      if (trade.status !== 'closed') {
        continue;
      }

      closedTrades.push(trade);
      const profitLoss = this.getNumber(trade.profitLoss);
      realizedPnL += profitLoss;
      if (trade.result === 'profit') {
        winningTrades += 1;
        grossProfit += profitLoss;
        totalWin += profitLoss;
      } else if (trade.result === 'loss') {
        losingTrades += 1;
        grossLoss += Math.abs(profitLoss);
        totalLoss += Math.abs(profitLoss);
      } else {
        breakevenTrades += 1;
      }

      if (trade.closeReason === 'stop_loss') {
        stopLossClosures += 1;
      } else if (trade.closeReason === 'take_profit') {
        takeProfitClosures += 1;
      } else if (trade.closeReason === 'evaluation_window') {
        evaluationClosures += 1;
      }

      const holdingHours = this.getHoldingHours(trade);
      if (holdingHours !== null) {
        totalHoldingHours += holdingHours;
        holdingSamples += 1;
      }
    }

    const closedCount = closedTrades.length;
    const currentCapital = initialCapital + realizedPnL;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : null;

    return {
      initialCapital: this.round(initialCapital, 2),
      currentCapital: this.round(currentCapital, 2),
      realizedPnL: this.round(realizedPnL, 2),
      totalTrades: trades.length,
      closedTrades: closedCount,
      openPositions: openPositions,
      openNotional: this.round(openNotional, 2),
      openExposurePercent: initialCapital > 0 ? this.round(openNotional / initialCapital * 100, 2) : 0,
      winningTrades: winningTrades,
      losingTrades: losingTrades,
      breakevenTrades: breakevenTrades,
      winRate: closedCount ? this.round(winningTrades / closedCount * 100, 2) : 0,
      grossProfit: this.round(grossProfit, 2),
      grossLoss: this.round(grossLoss, 2),
      profitFactor: profitFactor === null ? null : this.round(profitFactor, 2),
      averageWin: winningTrades ? this.round(totalWin / winningTrades, 2) : 0,
      averageLoss: losingTrades ? this.round(totalLoss / losingTrades, 2) : 0,
      maxDrawdownPercent: this.calculateMaxDrawdown(initialCapital, closedTrades),
      averageHoldingHours: holdingSamples ? this.round(totalHoldingHours / holdingSamples, 2) : 0,
      closeReasons: {
        stopLoss: stopLossClosures,
        takeProfit: takeProfitClosures,
        evaluationWindow: evaluationClosures
      }
    };
  }

  calculateMaxDrawdown(initialCapital, closedTrades) {
    const sortedTrades = closedTrades.slice().sort(this.sortByCloseDate);
    let capital = initialCapital;
    let peak = initialCapital;
    let maximumDrawdown = 0;

    for (let index = 0; index < sortedTrades.length; index += 1) {
      capital += this.getNumber(sortedTrades[index].profitLoss);
      if (capital > peak) {
        peak = capital;
      }
      if (peak > 0) {
        maximumDrawdown = Math.max(maximumDrawdown, (peak - capital) / peak * 100);
      }
    }

    return this.round(maximumDrawdown, 2);
  }

  calculateAgentMetrics(trades) {
    const records = {};

    for (let tradeIndex = 0; tradeIndex < trades.length; tradeIndex += 1) {
      const trade = trades[tradeIndex];
      if (trade.status !== 'closed' || !Array.isArray(trade.agentVotes)) {
        continue;
      }

      for (let voteIndex = 0; voteIndex < trade.agentVotes.length; voteIndex += 1) {
        const vote = trade.agentVotes[voteIndex];
        const key = (trade.deskName || 'Manual Desk') + ':' + vote.agentName;
        const record = records[key] || {
          deskName: trade.deskName || 'Manual Desk',
          agentName: vote.agentName,
          totalVotes: 0,
          correctVotes: 0,
          confidenceTotal: 0
        };

        record.totalVotes += 1;
        record.confidenceTotal += this.getNumber(vote.confidence);
        if (this.isVoteCorrect(vote.vote, trade.result)) {
          record.correctVotes += 1;
        }
        records[key] = record;
      }
    }

    const keys = Object.keys(records);
    const metrics = [];

    for (let index = 0; index < keys.length; index += 1) {
      const record = records[keys[index]];
      metrics.push({
        deskName: record.deskName,
        agentName: record.agentName,
        totalVotes: record.totalVotes,
        correctVotes: record.correctVotes,
        incorrectVotes: record.totalVotes - record.correctVotes,
        accuracy: record.totalVotes ? this.round(record.correctVotes / record.totalVotes * 100, 2) : 0,
        averageConfidence: record.totalVotes ? this.round(record.confidenceTotal / record.totalVotes, 2) : 0
      });
    }

    return metrics.sort(this.sortAgents);
  }

  sortDesks(desks) {
    return desks.sort(function(left, right) {
      if (right.currentCapital === left.currentCapital) {
        return left.deskName.localeCompare(right.deskName);
      }

      return right.currentCapital - left.currentCapital;
    });
  }

  sortAgents(left, right) {
    if (right.accuracy === left.accuracy) {
      if (right.totalVotes === left.totalVotes) {
        return left.agentName.localeCompare(right.agentName);
      }
      return right.totalVotes - left.totalVotes;
    }

    return right.accuracy - left.accuracy;
  }

  sortByCloseDate(left, right) {
    const leftDate = new Date(left.closedAt || left.timestamp).getTime();
    const rightDate = new Date(right.closedAt || right.timestamp).getTime();

    return leftDate - rightDate;
  }

  getOpenNotional(trade) {
    const persistedNotional = Number(trade.entryNotional);

    if (Number.isFinite(persistedNotional) && persistedNotional > 0) {
      return persistedNotional;
    }

    return this.getNumber(trade.entryPrice) * this.getNumber(trade.positionSize);
  }

  getHoldingHours(trade) {
    const openedAt = new Date(trade.timestamp).getTime();
    const closedAt = new Date(trade.closedAt).getTime();

    if (!Number.isFinite(openedAt) || !Number.isFinite(closedAt) || closedAt < openedAt) {
      return null;
    }

    return (closedAt - openedAt) / (60 * 60 * 1000);
  }

  isVoteCorrect(vote, result) {
    return (result === 'profit' && vote === 'buy') || (result === 'loss' && vote === 'sell') || (result === 'breakeven' && vote === 'hold');
  }

  getNumber(value) {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? numericValue : 0;
  }

  round(value, decimals) {
    const factor = Math.pow(10, decimals);

    return Math.round(value * factor) / factor;
  }
}

module.exports = AnalyticsService;
