const Trade = require('../models/Trade');
const DeskPerformance = require('../models/DeskPerformance');

class FundLeaderboardService {
  constructor(desks) {
    this.desks = Array.isArray(desks) ? desks : [];
    this.activeRecalculation = null;
  }

  async recalculateLeaderboard() {
    const service = this;

    if (this.activeRecalculation) {
      return this.activeRecalculation;
    }

    this.activeRecalculation = this.recalculateLeaderboardOnce();

    try {
      return await this.activeRecalculation;
    } finally {
      service.activeRecalculation = null;
    }
  }

  async recalculateLeaderboardOnce() {
    const results = [];

    for (let index = 0; index < this.desks.length; index += 1) {
      const desk = this.desks[index];
      const trades = await Trade.find({ deskName: desk.name, ticker: { $in: desk.watchlist }, status: 'closed' }).sort({ closedAt: 1 }).lean();
      const metrics = this.calculateMetrics(desk.initialCapital, trades);
      const existing = await DeskPerformance.findOne({ deskName: desk.name }).lean();
      const existingHigh = existing && Number.isFinite(existing.allTimeHigh) ? existing.allTimeHigh : desk.initialCapital;
      const allTimeHigh = Math.max(existingHigh, desk.initialCapital, metrics.currentCapital);
      const history = this.cloneHistory(existing && existing.capitalHistory);

      this.appendHistory(history, metrics.currentCapital);
      const performance = await DeskPerformance.findOneAndUpdate(
        { deskName: desk.name },
        {
          currentCapital: metrics.currentCapital,
          allTimeHigh: allTimeHigh,
          totalTrades: metrics.totalTrades,
          winningTrades: metrics.winningTrades,
          totalPnL: metrics.totalPnL,
          lastUpdated: new Date(),
          capitalHistory: history
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      results.push(performance);
    }

    return this.sortByCapital(results);
  }

  calculateMetrics(initialCapital, trades) {
    let totalPnL = 0;
    let winningTrades = 0;

    for (let index = 0; index < trades.length; index += 1) {
      const profitLoss = Number(trades[index].profitLoss);
      totalPnL += Number.isFinite(profitLoss) ? profitLoss : 0;
      if (trades[index].result === 'profit') {
        winningTrades += 1;
      }
    }

    return {
      currentCapital: Number((initialCapital + totalPnL).toFixed(2)),
      totalTrades: trades.length,
      winningTrades: winningTrades,
      totalPnL: Number(totalPnL.toFixed(2))
    };
  }

  appendHistory(history, capital) {
    const lastPoint = history.length ? history[history.length - 1] : null;

    if (!lastPoint || lastPoint.capital !== capital) {
      history.push({ capital: capital, timestamp: new Date() });
    }

    const configuredLimit = Number(process.env.LEADERBOARD_HISTORY_LIMIT);
    const maximumPoints = Number.isInteger(configuredLimit) && configuredLimit >= 10 && configuredLimit <= 10000 ? configuredLimit : 1000;

    if (history.length > maximumPoints) {
      history.splice(0, history.length - maximumPoints);
    }
  }

  sortByCapital(results) {
    return results.sort(function(left, right) {
      if (right.currentCapital === left.currentCapital) {
        return left.deskName.localeCompare(right.deskName);
      }

      return right.currentCapital - left.currentCapital;
    });
  }

  async getLeaderboard() {
    return DeskPerformance.find().sort({ currentCapital: -1, deskName: 1 }).lean();
  }

  cloneHistory(history) {
    const clonedHistory = [];

    if (!Array.isArray(history)) {
      return clonedHistory;
    }

    for (let index = 0; index < history.length; index += 1) {
      if (history[index] && Number.isFinite(history[index].capital) && history[index].timestamp) {
        clonedHistory.push({ capital: history[index].capital, timestamp: history[index].timestamp });
      }
    }

    return clonedHistory;
  }
}

module.exports = FundLeaderboardService;
