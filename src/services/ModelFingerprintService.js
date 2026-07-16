const DebateLog = require('../models/DebateLog');
const Trade = require('../models/Trade');
const InferenceProviderRegistry = require('./InferenceProviderRegistry');

class ModelFingerprintService {
  constructor() {
    this.registry = new InferenceProviderRegistry();
    this.maximumDebates = this.getPositiveInteger(process.env.MODEL_FINGERPRINT_HISTORY_LIMIT, 1000, 10000);
    this.excludeLocalFallback = this.isEnabledEnvironmentValue('JURY_MODE');
  }

  async getFingerprints() {
    const debateLogs = await DebateLog.find({}).sort({ timestamp: -1 }).limit(this.maximumDebates).lean();
    const closedTrades = await Trade.find({ status: 'closed' }).sort({ closedAt: -1, timestamp: -1 }).limit(this.maximumDebates).lean();

    return this.calculateFingerprints(debateLogs, closedTrades);
  }

  calculateFingerprints(debateLogs, closedTrades) {
    const records = {};
    const safeDebateLogs = Array.isArray(debateLogs) ? debateLogs : [];
    const safeClosedTrades = Array.isArray(closedTrades) ? closedTrades : [];
    let independentDebates = 0;
    let eligibleDebates = 0;

    for (let logIndex = 0; logIndex < safeDebateLogs.length; logIndex += 1) {
      const opinions = this.getEligibleOpinions(Array.isArray(safeDebateLogs[logIndex].round1) ? safeDebateLogs[logIndex].round1 : []);
      const consensusVote = this.getConsensusVote(opinions);
      const providersInDebate = [];

      if (opinions.length) {
        eligibleDebates += 1;
      }

      for (let opinionIndex = 0; opinionIndex < opinions.length; opinionIndex += 1) {
        const identity = this.getIdentity(opinions[opinionIndex]);
        if (!identity) {
          continue;
        }

        this.addUniqueString(providersInDebate, identity.provider);
        const record = this.getRecord(records, identity);
        const vote = opinions[opinionIndex].vote;

        record.totalVotes += 1;
        record.confidenceTotal += this.getConfidence(opinions[opinionIndex].confidence);
        if (vote === 'buy') {
          record.buyVotes += 1;
        } else if (vote === 'sell') {
          record.sellVotes += 1;
        } else {
          record.holdVotes += 1;
        }
        if (vote === consensusVote) {
          record.agreeingVotes += 1;
        }
      }

      if (providersInDebate.length > 1) {
        independentDebates += 1;
      }
    }

    for (let tradeIndex = 0; tradeIndex < safeClosedTrades.length; tradeIndex += 1) {
      const votes = Array.isArray(safeClosedTrades[tradeIndex].agentVotes) ? safeClosedTrades[tradeIndex].agentVotes : [];

      for (let voteIndex = 0; voteIndex < votes.length; voteIndex += 1) {
        if (!this.isEligibleOpinion(votes[voteIndex])) {
          continue;
        }
        const identity = this.getIdentity(votes[voteIndex]);
        if (!identity) {
          continue;
        }

        const record = this.getRecord(records, identity);
        record.resolvedVotes += 1;
        record.resolvedConfidenceTotal += this.getConfidence(votes[voteIndex].confidence);
        if (this.isVoteCorrect(votes[voteIndex].vote, safeClosedTrades[tradeIndex].result)) {
          record.correctVotes += 1;
        }
      }
    }

    const recordKeys = Object.keys(records);
    const providers = [];
    let totalVotes = 0;

    for (let index = 0; index < recordKeys.length; index += 1) {
      const record = records[recordKeys[index]];
      totalVotes += record.totalVotes;
      providers.push(this.toFingerprint(record));
    }

    providers.sort(this.sortProviders);
    return {
      generatedAt: new Date(),
      methodology: {
        voteSource: 'round1',
        agreementDescription: 'El acuerdo se calcula sobre la primera ronda, antes de que los agentes lean a sus pares.',
        calibrationDescription: 'La calibración compara la confianza declarada con aciertos de votos incluidos en trades cerrados.'
      },
      meta: {
        debatesAnalyzed: eligibleDebates,
        closedTradesAnalyzed: safeClosedTrades.length,
        totalIndependentVotes: totalVotes,
        independentCrossProviderDebates: independentDebates,
        actualProviderCount: providers.length,
        actualModelCount: this.countModels(providers),
        hasCrossProviderEvidence: providers.length > 1 && independentDebates > 0,
        remoteOnly: this.excludeLocalFallback
      },
      providers: providers
    };
  }

  getRecord(records, identity) {
    if (!records[identity.provider]) {
      records[identity.provider] = {
        provider: identity.provider,
        displayName: this.getProviderDisplayName(identity.provider),
        models: [],
        totalVotes: 0,
        buyVotes: 0,
        sellVotes: 0,
        holdVotes: 0,
        confidenceTotal: 0,
        agreeingVotes: 0,
        resolvedVotes: 0,
        correctVotes: 0,
        resolvedConfidenceTotal: 0
      };
    }

    this.addUniqueString(records[identity.provider].models, identity.model);
    return records[identity.provider];
  }

  toFingerprint(record) {
    const averageConfidence = record.totalVotes ? record.confidenceTotal / record.totalVotes * 100 : 0;
    const agreementRate = record.totalVotes ? record.agreeingVotes / record.totalVotes * 100 : 0;
    const calibrationAccuracy = record.resolvedVotes ? record.correctVotes / record.resolvedVotes * 100 : null;
    const resolvedConfidence = record.resolvedVotes ? record.resolvedConfidenceTotal / record.resolvedVotes * 100 : null;
    const calibrationGap = calibrationAccuracy === null || resolvedConfidence === null ? null : Math.abs(resolvedConfidence - calibrationAccuracy);

    return {
      provider: record.provider,
      displayName: record.displayName,
      models: record.models.sort(),
      totalVotes: record.totalVotes,
      buyVotes: record.buyVotes,
      sellVotes: record.sellVotes,
      holdVotes: record.holdVotes,
      bullBias: this.calculateRate(record.buyVotes, record.totalVotes),
      bearBias: this.calculateRate(record.sellVotes, record.totalVotes),
      neutralBias: this.calculateRate(record.holdVotes, record.totalVotes),
      averageConfidence: this.round(averageConfidence, 2),
      agreementRate: this.round(agreementRate, 2),
      resolvedVotes: record.resolvedVotes,
      calibrationAccuracy: calibrationAccuracy === null ? null : this.round(calibrationAccuracy, 2),
      averageResolvedConfidence: resolvedConfidence === null ? null : this.round(resolvedConfidence, 2),
      calibrationGap: calibrationGap === null ? null : this.round(calibrationGap, 2),
      calibrationScore: calibrationGap === null ? null : this.round(Math.max(0, 100 - calibrationGap), 2)
    };
  }

  getConsensusVote(opinions) {
    const counts = { buy: 0, sell: 0, hold: 0 };
    const safeOpinions = Array.isArray(opinions) ? opinions : [];

    for (let index = 0; index < safeOpinions.length; index += 1) {
      const vote = safeOpinions[index] && safeOpinions[index].vote;
      if (Object.prototype.hasOwnProperty.call(counts, vote)) {
        counts[vote] += 1;
      }
    }

    if (counts.buy > counts.sell && counts.buy > counts.hold) {
      return 'buy';
    }
    if (counts.sell > counts.buy && counts.sell > counts.hold) {
      return 'sell';
    }

    return 'hold';
  }

  getIdentity(vote) {
    const provider = vote && typeof vote.provider === 'string' ? vote.provider.trim().toLowerCase() : '';
    const model = vote && typeof vote.model === 'string' ? vote.model.trim() : '';

    if (!provider) {
      return null;
    }
    if (provider === 'local') {
      return { provider: 'local', model: model || 'local-deterministic-v1' };
    }

    try {
      return {
        provider: this.registry.normalizeProviderName(provider),
        model: model || 'modelo no registrado'
      };
    } catch (error) {
      return null;
    }
  }

  getEligibleOpinions(opinions) {
    const eligible = [];
    const safeOpinions = Array.isArray(opinions) ? opinions : [];

    for (let index = 0; index < safeOpinions.length; index += 1) {
      if (this.isEligibleOpinion(safeOpinions[index])) {
        eligible.push(safeOpinions[index]);
      }
    }

    return eligible;
  }

  isEligibleOpinion(opinion) {
    const provider = opinion && typeof opinion.provider === 'string' ? opinion.provider.trim().toLowerCase() : '';

    return !this.excludeLocalFallback || provider !== 'local';
  }

  isEnabledEnvironmentValue(environmentName) {
    const value = typeof process.env[environmentName] === 'string' ? process.env[environmentName].trim().toLowerCase() : '';

    return value === 'true' || value === '1' || value === 'yes' || value === 'on';
  }

  getProviderDisplayName(provider) {
    if (provider === 'local') {
      return 'Local fallback';
    }

    return this.registry.getDisplayName(provider);
  }

  isVoteCorrect(vote, result) {
    return (result === 'profit' && vote === 'buy') || (result === 'loss' && vote === 'sell') || (result === 'breakeven' && vote === 'hold');
  }

  calculateRate(value, total) {
    return total ? this.round(value / total * 100, 2) : 0;
  }

  getConfidence(value) {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) && numericValue >= 0 && numericValue <= 1 ? numericValue : 0;
  }

  addUniqueString(values, value) {
    const normalizedValue = typeof value === 'string' ? value.trim() : '';

    if (normalizedValue && values.indexOf(normalizedValue) === -1) {
      values.push(normalizedValue);
    }
  }

  countModels(providers) {
    const models = [];

    for (let providerIndex = 0; providerIndex < providers.length; providerIndex += 1) {
      const providerModels = Array.isArray(providers[providerIndex].models) ? providers[providerIndex].models : [];
      for (let modelIndex = 0; modelIndex < providerModels.length; modelIndex += 1) {
        this.addUniqueString(models, providerModels[modelIndex]);
      }
    }

    return models.length;
  }

  sortProviders(left, right) {
    if (right.totalVotes === left.totalVotes) {
      return left.displayName.localeCompare(right.displayName);
    }

    return right.totalVotes - left.totalVotes;
  }

  getPositiveInteger(value, fallback, maximum) {
    const numericValue = Number(value);

    if (Number.isInteger(numericValue) && numericValue > 0 && numericValue <= maximum) {
      return numericValue;
    }

    return fallback;
  }

  round(value, decimals) {
    const factor = Math.pow(10, decimals);

    return Math.round(value * factor) / factor;
  }
}

module.exports = ModelFingerprintService;
