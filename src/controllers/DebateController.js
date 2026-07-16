const Trade = require('../models/Trade');
const AgentWeight = require('../models/AgentWeight');
const DebateLog = require('../models/DebateLog');

class DebateController {
  constructor(orchestrator, selfCorrectionEngine, agents, desks, fundLeaderboardService) {
    this.orchestrator = orchestrator;
    this.selfCorrectionEngine = selfCorrectionEngine;
    this.agents = agents;
    this.desks = desks || [];
    this.fundLeaderboardService = fundLeaderboardService;
    this.runDebate = this.runDebate.bind(this);
    this.getHistory = this.getHistory.bind(this);
    this.getWeights = this.getWeights.bind(this);
    this.runSelfCorrection = this.runSelfCorrection.bind(this);
    this.getLatestDebate = this.getLatestDebate.bind(this);
    this.getTranscript = this.getTranscript.bind(this);
  }

  async runDebate(request, response, next) {
    try {
      const body = request.body && typeof request.body === 'object' ? request.body : {};
      const ticker = body.ticker;
      if (typeof ticker !== 'string' || !/^[A-Z0-9^.=/-]{1,20}$/i.test(ticker.trim())) {
        return response.status(400).json({ error: 'El body debe incluir un ticker válido.' });
      }

      const orchestrator = this.getRequestedOrchestrator(body.deskName);
      if (!orchestrator) {
        return response.status(400).json({ error: 'El desk indicado no existe.' });
      }

      const result = await orchestrator.runDebateCycle(ticker.trim());
      result.deskName = orchestrator.deskName;
      return response.status(200).json(result);
    } catch (error) {
      return next(error);
    }
  }

  async getHistory(request, response, next) {
    try {
      const requestedLimit = Number(request.query.limit);
      const limit = Number.isInteger(requestedLimit) ? Math.max(1, Math.min(requestedLimit, 100)) : 50;
      const filter = {};

      if (request.query.deskName !== undefined) {
        const deskName = this.getOptionalString(request.query.deskName, 100);
        if (!deskName) {
          return response.status(400).json({ error: 'deskName debe ser una cadena válida.' });
        }
        filter.deskName = deskName;
      }
      if (request.query.status === 'open' || request.query.status === 'closed') {
        filter.status = request.query.status;
      }

      const trades = await Trade.find(filter).sort({ timestamp: -1 }).limit(limit).lean();
      return response.status(200).json(trades);
    } catch (error) {
      return next(error);
    }
  }

  async getWeights(request, response, next) {
    try {
      const weights = [];
      const storedWeights = await AgentWeight.find().sort({ agentName: 1 }).lean();

      for (let index = 0; index < this.agents.length; index += 1) {
        weights.push({ agentName: this.agents[index].name, weight: this.agents[index].getWeight() });
      }

      for (let deskIndex = 0; deskIndex < this.desks.length; deskIndex += 1) {
        for (let agentIndex = 0; agentIndex < this.desks[deskIndex].agents.length; agentIndex += 1) {
          weights.push({
            agentName: this.desks[deskIndex].name + ' / ' + this.desks[deskIndex].agents[agentIndex].name,
            weight: this.desks[deskIndex].agents[agentIndex].getWeight()
          });
        }
      }

      return response.status(200).json({ active: weights, persisted: storedWeights });
    } catch (error) {
      return next(error);
    }
  }

  async runSelfCorrection(request, response, next) {
    try {
      const results = await this.selfCorrectionEngine.evaluatePastTrades();
      if (results.length && this.fundLeaderboardService) {
        await this.fundLeaderboardService.recalculateLeaderboard();
      }
      return response.status(200).json({ evaluatedTrades: results.length, results: results });
    } catch (error) {
      return next(error);
    }
  }

  async getLatestDebate(request, response, next) {
    try {
      const filter = {};
      if (request.query.deskName !== undefined) {
        const deskName = this.getOptionalString(request.query.deskName, 100);
        if (!deskName) {
          return response.status(400).json({ error: 'deskName debe ser una cadena válida.' });
        }
        filter.deskName = deskName;
      }
      const debateLog = await DebateLog.findOne(filter).sort({ timestamp: -1 }).populate('linkedTradeId').lean();
      if (!debateLog) {
        return response.status(404).json({ error: 'Todavía no hay debates registrados.' });
      }

      return response.status(200).json(debateLog);
    } catch (error) {
      return next(error);
    }
  }

  async getTranscript(request, response, next) {
    try {
      const sessionId = this.getOptionalString(request.params.sessionId, 200);
      if (!sessionId) {
        return response.status(400).json({ error: 'sessionId debe ser una cadena válida.' });
      }

      const debateLog = await DebateLog.findOne({ sessionId: sessionId }).populate('linkedTradeId').lean();
      if (!debateLog) {
        return response.status(404).json({ error: 'No existe un debate para ese sessionId.' });
      }

      return response.status(200).json(debateLog);
    } catch (error) {
      return next(error);
    }
  }

  getRequestedOrchestrator(requestedDeskName) {
    if (requestedDeskName === undefined || requestedDeskName === null || requestedDeskName === '') {
      return this.orchestrator;
    }

    const deskName = this.getOptionalString(requestedDeskName, 100);
    if (!deskName) {
      return null;
    }

    if (deskName === 'Manual Desk') {
      return this.orchestrator;
    }

    for (let index = 0; index < this.desks.length; index += 1) {
      if (this.desks[index].name === deskName) {
        return this.desks[index].getOrchestrator();
      }
    }

    return null;
  }

  getOptionalString(value, maximumLength) {
    if (typeof value !== 'string') {
      return null;
    }

    const trimmedValue = value.trim();
    return trimmedValue && trimmedValue.length <= maximumLength ? trimmedValue : null;
  }
}

module.exports = DebateController;
