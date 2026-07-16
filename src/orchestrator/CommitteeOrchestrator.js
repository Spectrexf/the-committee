const Trade = require('../models/Trade');
const DebateLog = require('../models/DebateLog');
const MarketDataService = require('../services/MarketDataService');
const PortfolioRiskService = require('../services/PortfolioRiskService');
const DecisionEvidenceService = require('../services/DecisionEvidenceService');
const OpenAIService = require('../services/OpenAIService');
const Logger = require('../utils/Logger');
const crypto = require('crypto');

class CommitteeOrchestrator {
  constructor(agents, chairman, deskName, initialCapital, decisionEvidenceService) {
    if (!Array.isArray(agents) || !agents.length) {
      throw new Error('El comité necesita al menos un agente.');
    }

    this.agents = agents;
    this.chairman = chairman;
    this.deskName = deskName || 'Manual Desk';
    this.initialCapital = Number.isFinite(initialCapital) && initialCapital > 0 ? initialCapital : 10000;
    this.marketDataService = new MarketDataService();
    this.portfolioRiskService = new PortfolioRiskService();
    this.decisionEvidenceService = decisionEvidenceService || new DecisionEvidenceService();
  }

  async runDebateCycle(ticker) {
    const normalizedTicker = this.marketDataService.normalizeTicker(ticker);
    const alreadyOpenTrade = await this.findOpenTrade(normalizedTicker);

    if (alreadyOpenTrade) {
      Logger.info('Se omite el debate de ' + normalizedTicker + ' porque ya hay una posición abierta en ' + this.deskName + '.');
      return this.createSkippedResult(normalizedTicker);
    }

    const marketData = await this.marketDataService.getCurrentData(normalizedTicker);
    const sessionId = this.createSessionId();
    const firstRound = await this.runRound(marketData, null, 'round1');
    const peerOpinions = this.createPeerOpinions(firstRound.opinions);
    const secondRound = firstRound.opinions.length ? await this.runRound(marketData, peerOpinions, 'round2') : { opinions: [], failures: [] };
    const synthesisOpinions = this.createSynthesisOpinions(firstRound.opinions, secondRound.opinions);
    const aggregate = this.aggregateVotes(synthesisOpinions);
    const modelAgreement = this.createModelAgreement(firstRound.opinions, synthesisOpinions);
    const weightedDecision = this.getWeightedDecision(aggregate);
    const riskVeto = this.hasRiskVeto(synthesisOpinions);
    const riskAssessmentAvailable = this.hasRiskAssessment(synthesisOpinions);
    let chairmanVerdict;

    if (!synthesisOpinions.length) {
      chairmanVerdict = { finalDecision: 'hold', rationale: 'Ningún agente pudo completar la deliberación.', confidenceScore: 0 };
    } else {
      try {
        chairmanVerdict = await this.chairman.synthesize(synthesisOpinions);
      } catch (error) {
        Logger.error('ChairmanAgent falló en la síntesis', error);
        if (OpenAIService.isJuryModeEnabled()) {
          throw error;
        }
        chairmanVerdict = { finalDecision: 'hold', rationale: 'No fue posible obtener el veredicto del chairman.', confidenceScore: 0 };
      }
    }

    const existingOpenTrade = await this.findOpenTrade(marketData.ticker);
    let action = chairmanVerdict.finalDecision === 'buy' && weightedDecision === 'buy' && riskAssessmentAvailable && !riskVeto && !existingOpenTrade ? 'open_position' : 'no_action';
    let position = null;
    let portfolioRisk = null;

    if (action === 'open_position') {
      position = this.createPosition(marketData.price);
      portfolioRisk = await this.evaluatePortfolioRisk(position);
      if (!portfolioRisk.allowed) {
        action = 'no_action';
      }
    }

    let decisionReason = this.getDecisionReason(chairmanVerdict, weightedDecision, riskVeto, riskAssessmentAvailable, existingOpenTrade, portfolioRisk);

    const debateLog = await DebateLog.create({
      sessionId: sessionId,
      ticker: marketData.ticker,
      deskName: this.deskName,
      round1: firstRound.opinions,
      round2: secondRound.opinions,
      round1Failures: firstRound.failures,
      round2Failures: secondRound.failures,
      chairmanVerdict: chairmanVerdict,
      weightedDecision: weightedDecision,
      modelAgreement: modelAgreement,
      riskVeto: riskVeto,
      riskAssessmentAvailable: riskAssessmentAvailable,
      portfolioRisk: portfolioRisk,
      marketData: marketData,
      action: action,
      decisionReason: decisionReason,
      timestamp: new Date()
    });
    let trade = null;

    if (action === 'open_position') {
      try {
        trade = await Trade.create({
          ticker: marketData.ticker,
          deskName: this.deskName,
          sessionId: sessionId,
          debateLogId: debateLog._id,
          entryPrice: marketData.price,
          positionSize: position.positionSize,
          entryNotional: position.entryNotional,
          stopLossPrice: position.stopLossPrice,
          takeProfitPrice: position.takeProfitPrice,
          stopLossPercent: position.stopLossPercent,
          takeProfitPercent: position.takeProfitPercent,
          feeBps: position.feeBps,
          entryFee: position.entryFee,
          timestamp: new Date(),
          decision: action,
          agentVotes: aggregate.agentVotes,
          status: 'open'
        });
        debateLog.linkedTradeId = trade._id;
        await debateLog.save();
      } catch (error) {
        if (error && error.code === 11000) {
          action = 'no_action';
          decisionReason = 'Ya existe una posición abierta para este ticker y desk.';
          debateLog.action = action;
          debateLog.decisionReason = decisionReason;
          await debateLog.save();
          Logger.warn('Se evitó una posición duplicada para ' + marketData.ticker + ' en ' + this.deskName);
        } else {
          action = 'no_action';
          decisionReason = 'No se pudo registrar la posición; la operación se bloqueó por seguridad.';
          debateLog.action = action;
          debateLog.decisionReason = decisionReason;
          await debateLog.save();
          Logger.error('No se pudo persistir la posición para ' + marketData.ticker + ' en ' + this.deskName + '; se bloqueó la apertura.', error);
        }
      }
    }

    await this.sealDecisionEvidence(debateLog, trade);

    return { action: action, decisionReason: decisionReason, riskVeto: riskVeto, riskAssessmentAvailable: riskAssessmentAvailable, portfolioRisk: portfolioRisk, weightedDecision: weightedDecision, modelAgreement: modelAgreement, sessionId: sessionId, marketData: marketData, aggregate: aggregate, chairmanVerdict: chairmanVerdict, debateLog: debateLog, trade: trade, skipped: false };
  }

  async hasOpenPosition(ticker) {
    const normalizedTicker = this.marketDataService.normalizeTicker(ticker);
    const trade = await this.findOpenTrade(normalizedTicker);
    return Boolean(trade);
  }

  async findOpenTrade(ticker) {
    return Trade.findOne({ deskName: this.deskName, ticker: ticker, status: 'open' }).select('_id').lean();
  }

  createSkippedResult(ticker) {
    return {
      action: 'no_action',
      decisionReason: 'Ya existe una posición abierta para este ticker y desk.',
      riskVeto: false,
      riskAssessmentAvailable: null,
      weightedDecision: 'hold',
      modelAgreement: null,
      sessionId: null,
      marketData: { ticker: ticker },
      aggregate: this.createEmptyAggregate(),
      chairmanVerdict: null,
      debateLog: null,
      trade: null,
      skipped: true
    };
  }

  async sealDecisionEvidence(debateLog, trade) {
    try {
      await this.decisionEvidenceService.sealDebate(debateLog, trade);
    } catch (error) {
      Logger.error('No se pudo sellar el recibo de evidencia para ' + (debateLog && debateLog.sessionId ? debateLog.sessionId : 'un debate'), error);
    }
  }

  async runRound(marketData, peerOpinions, roundName) {
    const promises = [];
    const opinions = [];
    const failures = [];

    for (let index = 0; index < this.agents.length; index += 1) {
      promises.push(this.agents[index].deliberate(marketData, this.getOpinionsForAgent(peerOpinions, this.agents[index].name)));
    }

    const settled = await Promise.allSettled(promises);
    for (let index = 0; index < settled.length; index += 1) {
      const agent = this.agents[index];
      if (settled[index].status === 'fulfilled') {
        opinions.push(this.createOpinionRecord(agent, settled[index].value));
      } else {
        const message = settled[index].reason && settled[index].reason.message ? settled[index].reason.message : 'Error desconocido';
        failures.push({
          agentName: agent.name,
          message: message,
          requestedProvider: typeof agent.getPreferredProvider === 'function' ? agent.getPreferredProvider() : undefined
        });
        Logger.error('Error de ' + agent.name + ' en ' + roundName, settled[index].reason);
      }
    }

    if (OpenAIService.isJuryModeEnabled() && failures.length) {
      const failedAgentNames = [];

      for (let index = 0; index < failures.length; index += 1) {
        failedAgentNames.push(failures[index].agentName);
      }

      throw new Error('JURY_MODE exige una deliberación completa; fallaron: ' + failedAgentNames.join(', ') + '.');
    }

    return { opinions: opinions, failures: failures };
  }

  createOpinionRecord(agent, deliberation) {
    return {
      agentName: agent.name,
      opinion: deliberation.opinion,
      confidence: deliberation.confidence,
      vote: deliberation.vote,
      weight: agent.getWeight(),
      provider: deliberation.provider,
      requestedProvider: deliberation.requestedProvider,
      model: deliberation.model
    };
  }

  createPeerOpinions(opinions) {
    const peers = [];

    for (let index = 0; index < opinions.length; index += 1) {
      peers.push({
        agentName: opinions[index].agentName,
        opinion: opinions[index].opinion,
        confidence: opinions[index].confidence,
        vote: opinions[index].vote
      });
    }

    return peers;
  }

  createSynthesisOpinions(firstRoundOpinions, secondRoundOpinions) {
    const synthesisOpinions = [];

    for (let firstIndex = 0; firstIndex < firstRoundOpinions.length; firstIndex += 1) {
      synthesisOpinions.push(firstRoundOpinions[firstIndex]);
    }

    for (let secondIndex = 0; secondIndex < secondRoundOpinions.length; secondIndex += 1) {
      let replaced = false;

      for (let synthesisIndex = 0; synthesisIndex < synthesisOpinions.length; synthesisIndex += 1) {
        if (synthesisOpinions[synthesisIndex].agentName === secondRoundOpinions[secondIndex].agentName) {
          synthesisOpinions[synthesisIndex] = secondRoundOpinions[secondIndex];
          replaced = true;
          break;
        }
      }

      if (!replaced) {
        synthesisOpinions.push(secondRoundOpinions[secondIndex]);
      }
    }

    return synthesisOpinions;
  }

  getOpinionsForAgent(peerOpinions, agentName) {
    if (!peerOpinions) {
      return null;
    }

    const filteredOpinions = [];

    for (let index = 0; index < peerOpinions.length; index += 1) {
      if (peerOpinions[index].agentName !== agentName) {
        filteredOpinions.push(peerOpinions[index]);
      }
    }

    return filteredOpinions;
  }

  createSessionId() {
    return 'debate-' + Date.now() + '-' + crypto.randomUUID();
  }

  createPosition(entryPrice) {
    const configuredNotional = Number(process.env.PAPER_TRADE_NOTIONAL);
    const configuredFeeBps = Number(process.env.PAPER_TRADE_FEE_BPS);
    const notional = Number.isFinite(configuredNotional) && configuredNotional > 0 ? configuredNotional : 1000;
    const feeBps = Number.isFinite(configuredFeeBps) && configuredFeeBps >= 0 && configuredFeeBps <= 1000 ? configuredFeeBps : 5;
    const stopLossPercent = this.getRiskPercent(process.env.STOP_LOSS_PERCENT, 3, 0.01, 99);
    const takeProfitPercent = this.getRiskPercent(process.env.TAKE_PROFIT_PERCENT, 6, 0.01, 1000);

    if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
      throw new Error('No se puede abrir una posición sin un precio de entrada válido.');
    }

    return {
      positionSize: Number((notional / entryPrice).toFixed(8)),
      entryNotional: notional,
      feeBps: feeBps,
      entryFee: Number((notional * feeBps / 10000).toFixed(4)),
      stopLossPercent: stopLossPercent,
      takeProfitPercent: takeProfitPercent,
      stopLossPrice: Number((entryPrice * (1 - stopLossPercent / 100)).toFixed(8)),
      takeProfitPrice: Number((entryPrice * (1 + takeProfitPercent / 100)).toFixed(8))
    };
  }

  async evaluatePortfolioRisk(position) {
    try {
      return await this.portfolioRiskService.evaluateOpenPosition(this.deskName, this.initialCapital, position.entryNotional);
    } catch (error) {
      Logger.error('No se pudo verificar el riesgo de cartera para ' + this.deskName, error);
      return {
        allowed: false,
        reason: 'No se pudo verificar el riesgo de cartera; la operación se bloqueó por seguridad.',
        deskOpenPositions: 0,
        totalOpenPositions: 0,
        deskOpenNotional: 0,
        requestedNotional: position.entryNotional,
        projectedDeskExposurePercent: 0,
        maxOpenPositionsPerDesk: this.portfolioRiskService.maxOpenPositionsPerDesk,
        maxTotalOpenPositions: this.portfolioRiskService.maxTotalOpenPositions,
        maxDeskExposurePercent: this.portfolioRiskService.maxDeskExposurePercent,
        initialCapital: this.initialCapital
      };
    }
  }

  hasRiskVeto(opinions) {
    const configuredConfidence = Number(process.env.RISK_VETO_CONFIDENCE);
    const minimumConfidence = Number.isFinite(configuredConfidence) && configuredConfidence >= 0 && configuredConfidence <= 1 ? configuredConfidence : 0.75;

    for (let index = 0; index < opinions.length; index += 1) {
      if (opinions[index].agentName === 'RiskManagerAgent' && opinions[index].vote === 'sell' && opinions[index].confidence >= minimumConfidence) {
        return true;
      }
    }

    return false;
  }

  hasRiskAssessment(opinions) {
    for (let index = 0; index < opinions.length; index += 1) {
      if (opinions[index].agentName === 'RiskManagerAgent') {
        return true;
      }
    }

    return false;
  }

  getDecisionReason(chairmanVerdict, weightedDecision, riskVeto, riskAssessmentAvailable, existingOpenTrade, portfolioRisk) {
    if (riskVeto) {
      return 'El RiskManagerAgent aplicó un veto de riesgo.';
    }

    if (!riskAssessmentAvailable) {
      return 'No hay una evaluación válida del RiskManagerAgent; la operación se bloqueó por seguridad.';
    }

    if (existingOpenTrade) {
      return 'Ya existe una posición abierta para este ticker y desk.';
    }

    if (portfolioRisk && !portfolioRisk.allowed) {
      return portfolioRisk.reason;
    }

    if (chairmanVerdict.finalDecision !== 'buy') {
      return 'El chairman decidió ' + chairmanVerdict.finalDecision + '.';
    }

    if (weightedDecision !== 'buy') {
      return 'El voto ponderado del comité no aprobó una compra.';
    }

    return 'El chairman y el voto ponderado aprobaron abrir una posición.';
  }

  getRiskPercent(value, fallback, minimum, maximum) {
    const numericValue = Number(value);

    if (Number.isFinite(numericValue) && numericValue >= minimum && numericValue <= maximum) {
      return numericValue;
    }

    return fallback;
  }

  aggregateVotes(deliberations) {
    const aggregate = this.createEmptyAggregate();

    for (let index = 0; index < deliberations.length; index += 1) {
      const deliberation = deliberations[index];
      const score = deliberation.confidence * deliberation.weight;
      const voteRecord = {
        agentName: deliberation.agentName,
        vote: deliberation.vote,
        confidence: deliberation.confidence,
        weight: deliberation.weight,
        provider: deliberation.provider,
        requestedProvider: deliberation.requestedProvider,
        model: deliberation.model
      };

      aggregate.agentVotes.push(voteRecord);
      if (deliberation.vote === 'buy') {
        aggregate.buyScore += score;
      } else if (deliberation.vote === 'sell') {
        aggregate.sellScore += score;
      } else {
        aggregate.holdScore += score;
      }
    }

    return aggregate;
  }

  createEmptyAggregate() {
    return { buyScore: 0, sellScore: 0, holdScore: 0, agentVotes: [] };
  }

  createModelAgreement(round1Opinions, finalOpinions) {
    return {
      round1: this.calculateAgreementMetric(round1Opinions),
      final: this.calculateAgreementMetric(finalOpinions)
    };
  }

  calculateAgreementMetric(opinions) {
    const safeOpinions = Array.isArray(opinions) ? opinions : [];
    const voteCounts = { buy: 0, sell: 0, hold: 0 };
    const providers = [];
    const models = [];
    const requestedProviders = [];

    for (let index = 0; index < safeOpinions.length; index += 1) {
      const opinion = safeOpinions[index] || {};
      if (Object.prototype.hasOwnProperty.call(voteCounts, opinion.vote)) {
        voteCounts[opinion.vote] += 1;
      }
      this.addUniqueString(providers, opinion.provider);
      this.addUniqueString(models, opinion.model);
      this.addUniqueString(requestedProviders, opinion.requestedProvider);
    }

    const consensusVote = this.getRawConsensusVote(voteCounts);
    const totalVotes = voteCounts.buy + voteCounts.sell + voteCounts.hold;
    const agreeingVotes = voteCounts[consensusVote];

    return {
      consensusVote: consensusVote,
      totalVotes: totalVotes,
      agreeingVotes: agreeingVotes,
      agreementRate: totalVotes ? Number((agreeingVotes / totalVotes * 100).toFixed(2)) : 0,
      uniqueProviderCount: providers.length,
      uniqueModelCount: models.length,
      uniqueRequestedProviderCount: requestedProviders.length,
      isCrossProvider: providers.length > 1
    };
  }

  getRawConsensusVote(voteCounts) {
    if (voteCounts.buy > voteCounts.sell && voteCounts.buy > voteCounts.hold) {
      return 'buy';
    }
    if (voteCounts.sell > voteCounts.buy && voteCounts.sell > voteCounts.hold) {
      return 'sell';
    }

    return 'hold';
  }

  addUniqueString(values, value) {
    const normalizedValue = typeof value === 'string' ? value.trim() : '';

    if (normalizedValue && values.indexOf(normalizedValue) === -1) {
      values.push(normalizedValue);
    }
  }

  getWeightedDecision(aggregate) {
    if (aggregate.buyScore > aggregate.sellScore && aggregate.buyScore > aggregate.holdScore) {
      return 'buy';
    }
    if (aggregate.sellScore > aggregate.buyScore && aggregate.sellScore > aggregate.holdScore) {
      return 'sell';
    }

    return 'hold';
  }
}

module.exports = CommitteeOrchestrator;
