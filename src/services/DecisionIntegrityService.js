const DebateLog = require('../models/DebateLog');

class DecisionIntegrityService {
  constructor() {
    this.maximumDebates = this.getPositiveInteger(process.env.DECISION_INTEGRITY_HISTORY_LIMIT, 40, 500);
  }

  async getDecisionIntegrity(deskName) {
    const filter = {};

    if (typeof deskName === 'string' && deskName.trim()) {
      filter.deskName = deskName.trim();
    }

    const debateLogs = await DebateLog.find(filter).sort({ timestamp: -1 }).limit(this.maximumDebates).lean();
    return this.calculateReport(debateLogs);
  }

  calculateReport(debateLogs) {
    const safeDebateLogs = Array.isArray(debateLogs) ? debateLogs : [];
    const history = [];

    for (let index = 0; index < safeDebateLogs.length; index += 1) {
      history.push(this.analyzeDebateLog(safeDebateLogs[index]));
    }

    return {
      generatedAt: new Date(),
      methodology: {
        voteSource: 'Síntesis final: segunda ronda cuando existe, conservando la primera ronda de los agentes que no respondieron después.',
        counterfactualScope: 'Cada escenario retira exactamente un voto y recalcula solo la decisión ponderada. No simula un nuevo veredicto del chairman, un nuevo veto ni un cambio de mercado.',
        scoreDescription: 'El índice combina resiliencia al retirar un agente, margen ponderado y acuerdo bruto entre votos.'
      },
      meta: {
        debatesAnalyzed: history.length,
        historyLimit: this.maximumDebates
      },
      latest: history.length ? history[0] : null,
      history: history
    };
  }

  analyzeDebateLog(debateLog) {
    const log = debateLog && typeof debateLog === 'object' ? debateLog : {};
    const opinions = this.getFinalOpinions(log);

    if (!opinions.length) {
      return this.createInsufficientAnalysis(log);
    }

    const aggregate = this.aggregateVotes(opinions);
    const weightedDecision = this.getWeightedDecision(aggregate.scores);
    const rawAgreement = this.calculateRawAgreement(opinions);
    const providerEvidence = this.getProviderEvidence(opinions);
    const counterfactuals = [];
    let resilientScenarios = 0;
    let pivotalAgents = 0;

    for (let opinionIndex = 0; opinionIndex < opinions.length; opinionIndex += 1) {
      const remainingOpinions = [];

      for (let remainingIndex = 0; remainingIndex < opinions.length; remainingIndex += 1) {
        if (remainingIndex !== opinionIndex) {
          remainingOpinions.push(opinions[remainingIndex]);
        }
      }

      const counterfactualAggregate = this.aggregateVotes(remainingOpinions);
      const counterfactualDecision = this.getWeightedDecision(counterfactualAggregate.scores);
      const changesWeightedDecision = counterfactualDecision !== weightedDecision;

      if (changesWeightedDecision) {
        pivotalAgents += 1;
      } else {
        resilientScenarios += 1;
      }

      counterfactuals.push({
        agentName: opinions[opinionIndex].agentName,
        vote: opinions[opinionIndex].vote,
        confidence: this.round(opinions[opinionIndex].confidence * 100, 2),
        weight: opinions[opinionIndex].weight,
        contribution: this.round(opinions[opinionIndex].contribution, 4),
        contributionPercent: aggregate.totalScore ? this.round(opinions[opinionIndex].contribution / aggregate.totalScore * 100, 2) : 0,
        counterfactualDecision: counterfactualDecision,
        changesWeightedDecision: changesWeightedDecision,
        classification: changesWeightedDecision ? 'pivotal' : 'resilient'
      });
    }

    const resilienceRate = counterfactuals.length ? this.round(resilientScenarios / counterfactuals.length * 100, 2) : 0;
    const margin = this.getDecisionMargin(aggregate.scores);
    const integrityScore = this.calculateIntegrityScore(resilienceRate, margin.marginPercent, rawAgreement.agreementRate);
    const grade = this.getGrade(integrityScore, pivotalAgents);
    const persistedWeightedDecision = this.normalizeVote(log.weightedDecision);

    return {
      sessionId: typeof log.sessionId === 'string' ? log.sessionId : null,
      ticker: typeof log.ticker === 'string' ? log.ticker : '—',
      deskName: typeof log.deskName === 'string' ? log.deskName : 'Manual Desk',
      timestamp: log.timestamp || log.createdAt || null,
      action: typeof log.action === 'string' ? log.action : 'no_action',
      decisionReason: typeof log.decisionReason === 'string' ? log.decisionReason : '',
      chairmanDecision: this.getChairmanDecision(log.chairmanVerdict),
      chairmanConfidence: this.getChairmanConfidence(log.chairmanVerdict),
      riskVeto: log.riskVeto === true,
      source: Array.isArray(log.round2) && log.round2.length ? 'synthesis_round2' : 'round1',
      weightedDecision: weightedDecision,
      persistedWeightedDecision: persistedWeightedDecision,
      decisionMatchesPersisted: !persistedWeightedDecision || persistedWeightedDecision === weightedDecision,
      integrityScore: integrityScore,
      grade: grade,
      gradeLabel: this.getGradeLabel(grade),
      summary: {
        agentCount: opinions.length,
        resilientScenarios: resilientScenarios,
        pivotalAgents: pivotalAgents,
        resilienceRate: resilienceRate,
        rawAgreementRate: rawAgreement.agreementRate,
        consensusVote: rawAgreement.consensusVote,
        actualProviderCount: providerEvidence.actualProviderCount,
        isCrossProvider: providerEvidence.isCrossProvider
      },
      scoreComponents: {
        resilienceRate: resilienceRate,
        weightedMarginPercent: margin.marginPercent,
        rawAgreementRate: rawAgreement.agreementRate
      },
      weightedScores: aggregate.scores,
      counterfactuals: counterfactuals,
      providerEvidence: providerEvidence
    };
  }

  createInsufficientAnalysis(log) {
    return {
      sessionId: typeof log.sessionId === 'string' ? log.sessionId : null,
      ticker: typeof log.ticker === 'string' ? log.ticker : '—',
      deskName: typeof log.deskName === 'string' ? log.deskName : 'Manual Desk',
      timestamp: log.timestamp || log.createdAt || null,
      action: typeof log.action === 'string' ? log.action : 'no_action',
      decisionReason: typeof log.decisionReason === 'string' ? log.decisionReason : '',
      chairmanDecision: this.getChairmanDecision(log.chairmanVerdict),
      chairmanConfidence: this.getChairmanConfidence(log.chairmanVerdict),
      riskVeto: log.riskVeto === true,
      source: 'unavailable',
      weightedDecision: 'hold',
      persistedWeightedDecision: this.normalizeVote(log.weightedDecision),
      decisionMatchesPersisted: true,
      integrityScore: null,
      grade: 'insufficient',
      gradeLabel: this.getGradeLabel('insufficient'),
      summary: {
        agentCount: 0,
        resilientScenarios: 0,
        pivotalAgents: 0,
        resilienceRate: 0,
        rawAgreementRate: 0,
        consensusVote: 'hold',
        actualProviderCount: 0,
        isCrossProvider: false
      },
      scoreComponents: {
        resilienceRate: 0,
        weightedMarginPercent: 0,
        rawAgreementRate: 0
      },
      weightedScores: { buy: 0, sell: 0, hold: 0 },
      counterfactuals: [],
      providerEvidence: {
        actualProviderCount: 0,
        isCrossProvider: false,
        providers: []
      }
    };
  }

  getFinalOpinions(log) {
    const finalOpinions = [];
    const round1 = Array.isArray(log.round1) ? log.round1 : [];
    const round2 = Array.isArray(log.round2) ? log.round2 : [];

    this.mergeOpinions(finalOpinions, round1);
    this.mergeOpinions(finalOpinions, round2);
    return finalOpinions;
  }

  mergeOpinions(finalOpinions, sourceOpinions) {
    for (let sourceIndex = 0; sourceIndex < sourceOpinions.length; sourceIndex += 1) {
      const opinion = this.normalizeOpinion(sourceOpinions[sourceIndex]);

      if (!opinion) {
        continue;
      }

      let replaced = false;
      for (let finalIndex = 0; finalIndex < finalOpinions.length; finalIndex += 1) {
        if (finalOpinions[finalIndex].agentName === opinion.agentName) {
          finalOpinions[finalIndex] = opinion;
          replaced = true;
          break;
        }
      }

      if (!replaced) {
        finalOpinions.push(opinion);
      }
    }
  }

  normalizeOpinion(opinion) {
    const source = opinion && typeof opinion === 'object' ? opinion : {};
    const agentName = typeof source.agentName === 'string' ? source.agentName.trim() : '';
    const vote = this.normalizeVote(source.vote);

    if (!agentName || !vote) {
      return null;
    }

    const confidence = this.getConfidence(source.confidence);
    const weight = this.getWeight(source.weight);
    return {
      agentName: agentName,
      vote: vote,
      confidence: confidence,
      weight: weight,
      contribution: confidence * weight,
      provider: this.getString(source.provider),
      requestedProvider: this.getString(source.requestedProvider),
      model: this.getString(source.model)
    };
  }

  aggregateVotes(opinions) {
    const scores = { buy: 0, sell: 0, hold: 0 };
    const safeOpinions = Array.isArray(opinions) ? opinions : [];
    let totalScore = 0;

    for (let index = 0; index < safeOpinions.length; index += 1) {
      const opinion = safeOpinions[index];
      const contribution = this.getConfidence(opinion.confidence) * this.getWeight(opinion.weight);

      if (Object.prototype.hasOwnProperty.call(scores, opinion.vote)) {
        scores[opinion.vote] += contribution;
        totalScore += contribution;
      }
    }

    return {
      scores: {
        buy: this.round(scores.buy, 4),
        sell: this.round(scores.sell, 4),
        hold: this.round(scores.hold, 4)
      },
      totalScore: this.round(totalScore, 4)
    };
  }

  calculateRawAgreement(opinions) {
    const counts = { buy: 0, sell: 0, hold: 0 };
    const safeOpinions = Array.isArray(opinions) ? opinions : [];

    for (let index = 0; index < safeOpinions.length; index += 1) {
      const vote = safeOpinions[index].vote;
      if (Object.prototype.hasOwnProperty.call(counts, vote)) {
        counts[vote] += 1;
      }
    }

    const consensusVote = this.getWeightedDecision(counts);
    const totalVotes = counts.buy + counts.sell + counts.hold;
    return {
      consensusVote: consensusVote,
      agreementRate: totalVotes ? this.round(counts[consensusVote] / totalVotes * 100, 2) : 0
    };
  }

  getProviderEvidence(opinions) {
    const providers = [];
    const safeOpinions = Array.isArray(opinions) ? opinions : [];

    for (let index = 0; index < safeOpinions.length; index += 1) {
      const provider = this.getString(safeOpinions[index].provider).toLowerCase();

      if (provider && providers.indexOf(provider) === -1) {
        providers.push(provider);
      }
    }

    return {
      actualProviderCount: providers.length,
      isCrossProvider: providers.length > 1,
      providers: providers
    };
  }

  getDecisionMargin(scores) {
    const safeScores = scores && typeof scores === 'object' ? scores : {};
    const votes = ['buy', 'sell', 'hold'];
    let highestScore = -1;
    let secondScore = -1;
    let highestVote = 'hold';

    for (let index = 0; index < votes.length; index += 1) {
      const score = this.getScore(safeScores[votes[index]]);

      if (score > highestScore) {
        secondScore = highestScore;
        highestScore = score;
        highestVote = votes[index];
      } else if (score > secondScore) {
        secondScore = score;
      }
    }

    const totalScore = this.getScore(safeScores.buy) + this.getScore(safeScores.sell) + this.getScore(safeScores.hold);
    const margin = Math.max(0, highestScore - Math.max(0, secondScore));
    return {
      topVote: highestVote,
      margin: this.round(margin, 4),
      marginPercent: totalScore ? this.round(margin / totalScore * 100, 2) : 0
    };
  }

  calculateIntegrityScore(resilienceRate, marginPercent, agreementRate) {
    const score = this.clamp(resilienceRate, 0, 100) * 0.5 + this.clamp(marginPercent, 0, 100) * 0.25 + this.clamp(agreementRate, 0, 100) * 0.25;
    return this.round(score, 2);
  }

  getGrade(integrityScore, pivotalAgents) {
    if (!Number.isFinite(integrityScore)) {
      return 'insufficient';
    }
    if (pivotalAgents === 0 && integrityScore >= 75) {
      return 'robust';
    }
    if (integrityScore >= 55) {
      return 'stable';
    }

    return 'fragile';
  }

  getGradeLabel(grade) {
    if (grade === 'robust') {
      return 'Robusta';
    }
    if (grade === 'stable') {
      return 'Estable';
    }
    if (grade === 'fragile') {
      return 'Frágil';
    }

    return 'Evidencia insuficiente';
  }

  getWeightedDecision(scores) {
    const buyScore = this.getScore(scores && scores.buy);
    const sellScore = this.getScore(scores && scores.sell);
    const holdScore = this.getScore(scores && scores.hold);

    if (buyScore > sellScore && buyScore > holdScore) {
      return 'buy';
    }
    if (sellScore > buyScore && sellScore > holdScore) {
      return 'sell';
    }

    return 'hold';
  }

  getChairmanDecision(verdict) {
    return this.normalizeVote(verdict && verdict.finalDecision) || 'hold';
  }

  getChairmanConfidence(verdict) {
    const confidence = this.getConfidence(verdict && verdict.confidenceScore);
    return this.round(confidence * 100, 2);
  }

  normalizeVote(value) {
    const vote = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return vote === 'buy' || vote === 'sell' || vote === 'hold' ? vote : null;
  }

  getString(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  getConfidence(value) {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) && numericValue >= 0 && numericValue <= 1 ? numericValue : 0;
  }

  getWeight(value) {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) && numericValue >= 0.2 && numericValue <= 2 ? numericValue : 1;
  }

  getScore(value) {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) && numericValue >= 0 ? numericValue : 0;
  }

  clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, Number(value) || 0));
  }

  getPositiveInteger(value, fallback, maximum) {
    const numericValue = Number(value);
    return Number.isInteger(numericValue) && numericValue > 0 && numericValue <= maximum ? numericValue : fallback;
  }

  round(value, decimals) {
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }
}

module.exports = DecisionIntegrityService;
