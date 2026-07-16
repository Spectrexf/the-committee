const crypto = require('crypto');
const DebateLog = require('../models/DebateLog');
const Trade = require('../models/Trade');

class DecisionEvidenceService {
  constructor() {
    this.historyLimit = this.getPositiveInteger(process.env.AUDIT_RECEIPT_HISTORY_LIMIT, 30, 200);
  }

  isSigningEnabled() {
    return Boolean(this.getSigningSecret());
  }

  getSigningStatus() {
    const secret = this.getSigningSecret();

    return {
      enabled: Boolean(secret),
      algorithm: secret ? 'HMAC-SHA256' : 'SHA-256',
      keyId: secret ? this.createKeyId(secret) : null
    };
  }

  async sealDebate(debateLog, trade) {
    if (!debateLog || typeof debateLog.save !== 'function') {
      throw new Error('No se puede sellar evidencia sin un DebateLog persistible.');
    }

    const snapshot = this.createSnapshot(debateLog, trade);
    const receipt = this.createReceipt(snapshot);

    debateLog.auditReceipt = receipt;
    await debateLog.save();
    return receipt;
  }

  async getOverview(deskName, requestedLimit) {
    const filter = {};
    const limit = this.getRequestedLimit(requestedLimit);

    if (typeof deskName === 'string' && deskName.trim()) {
      filter.deskName = deskName.trim();
    }

    const debateLogs = await DebateLog.find(filter).sort({ timestamp: -1, _id: -1 }).limit(limit).lean();
    const tradeById = await this.loadLinkedTrades(debateLogs);
    const receipts = [];
    let verifiedReceipts = 0;
    let signedReceipts = 0;
    let hashOnlyReceipts = 0;
    let legacyRecords = 0;
    let integrityFailures = 0;

    for (let index = 0; index < debateLogs.length; index += 1) {
      const debateLog = debateLogs[index];
      const trade = tradeById[this.getIdentifier(debateLog.linkedTradeId)] || null;
      const verification = this.verifyDocument(debateLog, trade);

      receipts.push(verification);
      if (verification.receiptMode === 'signed') {
        signedReceipts += 1;
      }
      if (verification.receiptMode === 'hash_only') {
        hashOnlyReceipts += 1;
      }
      if (verification.verificationState === 'verified') {
        verifiedReceipts += 1;
      }
      if (verification.verificationState === 'legacy') {
        legacyRecords += 1;
      }
      if (verification.verificationState === 'altered' || verification.verificationState === 'signature_mismatch') {
        integrityFailures += 1;
      }
    }

    return {
      generatedAt: new Date(),
      methodology: {
        scope: 'Cada recibo fija el snapshot de mercado, las dos rondas, el veredicto, los controles de riesgo y el trade enlazado.',
        verification: 'El hash se recalcula sobre una serialización canónica. Cuando AUDIT_SIGNING_SECRET está configurada, el hash queda autenticado con HMAC-SHA256.',
        limitation: 'Un registro histórico previo al Proof Ledger se identifica como legacy. Un hash sin firma detecta cambios accidentales, pero no acredita autoría frente a quien controle también la base de datos.'
      },
      signing: this.getSigningStatus(),
      meta: {
        recordsAnalyzed: receipts.length,
        historyLimit: limit,
        verifiedReceipts: verifiedReceipts,
        signedReceipts: signedReceipts,
        hashOnlyReceipts: hashOnlyReceipts,
        legacyRecords: legacyRecords,
        integrityFailures: integrityFailures
      },
      latest: receipts.length ? receipts[0] : null,
      receipts: receipts
    };
  }

  async verifySession(sessionId) {
    const normalizedSessionId = typeof sessionId === 'string' ? sessionId.trim() : '';

    if (!normalizedSessionId) {
      throw new Error('El sessionId es obligatorio para verificar un recibo.');
    }

    const debateLog = await DebateLog.findOne({ sessionId: normalizedSessionId }).lean();
    if (!debateLog) {
      return null;
    }

    let trade = null;
    if (debateLog.linkedTradeId) {
      trade = await Trade.findById(debateLog.linkedTradeId).lean();
    }

    return this.verifyDocument(debateLog, trade);
  }

  async loadLinkedTrades(debateLogs) {
    const tradeIds = [];
    const tradeById = {};
    const logs = Array.isArray(debateLogs) ? debateLogs : [];

    for (let index = 0; index < logs.length; index += 1) {
      const tradeId = this.getIdentifier(logs[index] && logs[index].linkedTradeId);
      if (tradeId && tradeIds.indexOf(tradeId) === -1) {
        tradeIds.push(tradeId);
      }
    }

    if (!tradeIds.length) {
      return tradeById;
    }

    const trades = await Trade.find({ _id: { $in: tradeIds } }).lean();
    for (let index = 0; index < trades.length; index += 1) {
      tradeById[this.getIdentifier(trades[index]._id)] = trades[index];
    }

    return tradeById;
  }

  verifyDocument(debateLog, trade) {
    const log = this.toPlainRecord(debateLog);
    const receipt = this.getReceipt(log.auditReceipt);
    const base = {
      sessionId: this.getString(log.sessionId),
      deskName: this.getString(log.deskName) || 'Manual Desk',
      ticker: this.getString(log.ticker),
      timestamp: this.toIsoDate(log.timestamp || log.createdAt),
      action: this.getString(log.action) || 'no_action',
      weightedDecision: this.getVote(log.weightedDecision),
      receipt: receipt,
      receiptMode: receipt ? receipt.mode : 'legacy',
      verificationState: 'legacy',
      isIntact: false,
      isAuthentic: false,
      message: 'Registro histórico sin recibo de evidencia.'
    };

    if (!receipt || !receipt.receiptHash) {
      return base;
    }

    const snapshot = this.createSnapshot(log, trade);
    const recalculatedHash = this.createDigest(snapshot);
    if (!this.safeEquals(receipt.receiptHash, recalculatedHash)) {
      base.verificationState = 'altered';
      base.message = 'El hash recalculado no coincide con el recibo almacenado.';
      return base;
    }

    base.isIntact = true;
    if (receipt.mode !== 'signed') {
      base.verificationState = 'digest_matches';
      base.message = 'El digest coincide, pero el recibo no tiene firma autenticada.';
      return base;
    }

    const secret = this.getSigningSecret();
    if (!secret) {
      base.verificationState = 'unverifiable';
      base.message = 'El digest coincide; falta la clave de firma local para validar la autenticidad.';
      return base;
    }

    const expectedSignature = this.createSignature(receipt.receiptHash, secret);
    if (!receipt.signature || !this.safeEquals(receipt.signature, expectedSignature)) {
      base.verificationState = 'signature_mismatch';
      base.message = 'El digest coincide, pero la firma HMAC no es válida para la clave configurada.';
      return base;
    }

    base.verificationState = 'verified';
    base.isAuthentic = true;
    base.message = 'Recibo firmado y snapshot actual verificados.';
    return base;
  }

  createSnapshot(debateLog, trade) {
    const log = this.toPlainRecord(debateLog);
    const linkedTrade = this.toPlainRecord(trade);

    return {
      protocol: 'the-committee-decision-evidence',
      version: '1.0',
      sessionId: this.getString(log.sessionId),
      deskName: this.getString(log.deskName) || 'Manual Desk',
      ticker: this.getString(log.ticker),
      timestamp: this.toIsoDate(log.timestamp || log.createdAt),
      marketData: this.createMarketDataSnapshot(log.marketData),
      committee: {
        round1: this.createOpinionSnapshots(log.round1),
        round2: this.createOpinionSnapshots(log.round2),
        round1Failures: this.createFailureSnapshots(log.round1Failures),
        round2Failures: this.createFailureSnapshots(log.round2Failures),
        weightedDecision: this.getVote(log.weightedDecision),
        modelAgreement: this.createModelAgreementSnapshot(log.modelAgreement)
      },
      chairmanVerdict: this.createChairmanSnapshot(log.chairmanVerdict),
      risk: {
        riskVeto: log.riskVeto === true,
        riskAssessmentAvailable: log.riskAssessmentAvailable === true,
        portfolioRisk: this.createPortfolioRiskSnapshot(log.portfolioRisk)
      },
      action: this.getString(log.action) || 'no_action',
      decisionReason: this.getString(log.decisionReason),
      trade: this.createTradeSnapshot(linkedTrade)
    };
  }

  createReceipt(snapshot) {
    const canonicalSnapshot = this.serializeSnapshot(snapshot);
    const receiptHash = this.createDigestFromSerialized(canonicalSnapshot);
    const secret = this.getSigningSecret();
    const receipt = {
      protocol: 'the-committee-decision-evidence',
      version: '1.0',
      mode: secret ? 'signed' : 'hash_only',
      receiptHash: receiptHash,
      signature: secret ? this.createSignature(receiptHash, secret) : '',
      signatureAlgorithm: secret ? 'HMAC-SHA256' : 'SHA-256',
      keyId: secret ? this.createKeyId(secret) : '',
      snapshotBytes: Buffer.byteLength(canonicalSnapshot, 'utf8'),
      sealedAt: new Date()
    };

    return receipt;
  }

  createMarketDataSnapshot(value) {
    const marketData = this.toPlainRecord(value);
    const momentum = this.toPlainRecord(marketData.momentum);

    return {
      ticker: this.getString(marketData.ticker),
      price: this.getFiniteNumber(marketData.price),
      rsi: this.getFiniteNumber(marketData.rsi),
      atr: this.getFiniteNumber(marketData.atr),
      adx: this.getFiniteNumber(marketData.adx),
      change24h: this.getFiniteNumber(marketData.change24h),
      momentum: {
        oneHour: this.getFiniteNumber(momentum.oneHour),
        fourHours: this.getFiniteNumber(momentum.fourHours),
        twentyFourHours: this.getFiniteNumber(momentum.twentyFourHours)
      },
      volume: this.getFiniteNumber(marketData.volume),
      volumeChangePercent: this.getFiniteNumber(marketData.volumeChangePercent),
      marketState: this.getString(marketData.marketState),
      sourceTimestamp: this.toIsoDate(marketData.sourceTimestamp),
      collectedAt: this.toIsoDate(marketData.timestamp)
    };
  }

  createOpinionSnapshots(opinions) {
    const snapshots = [];
    const sourceOpinions = Array.isArray(opinions) ? opinions : [];

    for (let index = 0; index < sourceOpinions.length; index += 1) {
      const opinion = this.toPlainRecord(sourceOpinions[index]);
      snapshots.push({
        agentName: this.getString(opinion.agentName),
        opinion: this.getString(opinion.opinion),
        confidence: this.getFiniteNumber(opinion.confidence),
        vote: this.getVote(opinion.vote),
        weight: this.getFiniteNumber(opinion.weight),
        provider: this.getString(opinion.provider),
        requestedProvider: this.getString(opinion.requestedProvider),
        model: this.getString(opinion.model)
      });
    }

    return snapshots;
  }

  createFailureSnapshots(failures) {
    const snapshots = [];
    const sourceFailures = Array.isArray(failures) ? failures : [];

    for (let index = 0; index < sourceFailures.length; index += 1) {
      const failure = this.toPlainRecord(sourceFailures[index]);
      snapshots.push({
        agentName: this.getString(failure.agentName),
        message: this.getString(failure.message),
        requestedProvider: this.getString(failure.requestedProvider),
        model: this.getString(failure.model)
      });
    }

    return snapshots;
  }

  createChairmanSnapshot(value) {
    const verdict = this.toPlainRecord(value);

    return {
      finalDecision: this.getVote(verdict.finalDecision),
      rationale: this.getString(verdict.rationale),
      confidenceScore: this.getFiniteNumber(verdict.confidenceScore),
      provider: this.getString(verdict.provider),
      requestedProvider: this.getString(verdict.requestedProvider),
      model: this.getString(verdict.model)
    };
  }

  createModelAgreementSnapshot(value) {
    const agreement = this.toPlainRecord(value);

    return {
      round1: this.createAgreementMetricSnapshot(agreement.round1),
      final: this.createAgreementMetricSnapshot(agreement.final)
    };
  }

  createAgreementMetricSnapshot(value) {
    const metric = this.toPlainRecord(value);

    return {
      consensusVote: this.getVote(metric.consensusVote),
      totalVotes: this.getFiniteNumber(metric.totalVotes),
      agreeingVotes: this.getFiniteNumber(metric.agreeingVotes),
      agreementRate: this.getFiniteNumber(metric.agreementRate),
      uniqueProviderCount: this.getFiniteNumber(metric.uniqueProviderCount),
      uniqueModelCount: this.getFiniteNumber(metric.uniqueModelCount),
      uniqueRequestedProviderCount: this.getFiniteNumber(metric.uniqueRequestedProviderCount),
      isCrossProvider: metric.isCrossProvider === true
    };
  }

  createPortfolioRiskSnapshot(value) {
    const risk = this.toPlainRecord(value);

    return {
      allowed: risk.allowed === true,
      reason: this.getString(risk.reason),
      deskOpenPositions: this.getFiniteNumber(risk.deskOpenPositions),
      totalOpenPositions: this.getFiniteNumber(risk.totalOpenPositions),
      deskOpenNotional: this.getFiniteNumber(risk.deskOpenNotional),
      requestedNotional: this.getFiniteNumber(risk.requestedNotional),
      projectedDeskExposurePercent: this.getFiniteNumber(risk.projectedDeskExposurePercent),
      maxOpenPositionsPerDesk: this.getFiniteNumber(risk.maxOpenPositionsPerDesk),
      maxTotalOpenPositions: this.getFiniteNumber(risk.maxTotalOpenPositions),
      maxDeskExposurePercent: this.getFiniteNumber(risk.maxDeskExposurePercent),
      initialCapital: this.getFiniteNumber(risk.initialCapital)
    };
  }

  createTradeSnapshot(value) {
    const trade = this.toPlainRecord(value);

    if (!this.getIdentifier(trade._id)) {
      return null;
    }

    return {
      id: this.getIdentifier(trade._id),
      ticker: this.getString(trade.ticker),
      deskName: this.getString(trade.deskName),
      status: this.getString(trade.status),
      entryPrice: this.getFiniteNumber(trade.entryPrice),
      positionSize: this.getFiniteNumber(trade.positionSize),
      entryNotional: this.getFiniteNumber(trade.entryNotional),
      stopLossPrice: this.getFiniteNumber(trade.stopLossPrice),
      takeProfitPrice: this.getFiniteNumber(trade.takeProfitPrice),
      stopLossPercent: this.getFiniteNumber(trade.stopLossPercent),
      takeProfitPercent: this.getFiniteNumber(trade.takeProfitPercent),
      feeBps: this.getFiniteNumber(trade.feeBps),
      entryFee: this.getFiniteNumber(trade.entryFee),
      timestamp: this.toIsoDate(trade.timestamp)
    };
  }

  getReceipt(value) {
    const receipt = this.toPlainRecord(value);
    const receiptHash = this.getHash(receipt.receiptHash);

    if (!receiptHash) {
      return null;
    }

    return {
      protocol: this.getString(receipt.protocol),
      version: this.getString(receipt.version),
      mode: receipt.mode === 'signed' ? 'signed' : 'hash_only',
      receiptHash: receiptHash,
      signature: this.getHash(receipt.signature),
      signatureAlgorithm: this.getString(receipt.signatureAlgorithm),
      keyId: this.getString(receipt.keyId),
      snapshotBytes: this.getFiniteNumber(receipt.snapshotBytes),
      sealedAt: this.toIsoDate(receipt.sealedAt)
    };
  }

  serializeSnapshot(snapshot) {
    return JSON.stringify(this.canonicalize(snapshot));
  }

  canonicalize(value) {
    if (value instanceof Date) {
      return this.toIsoDate(value);
    }
    if (Array.isArray(value)) {
      const values = [];

      for (let index = 0; index < value.length; index += 1) {
        values.push(this.canonicalize(value[index]));
      }

      return values;
    }
    if (value && typeof value === 'object') {
      const source = this.toPlainRecord(value);
      const keys = Object.keys(source).sort();
      const normalized = {};

      for (let index = 0; index < keys.length; index += 1) {
        normalized[keys[index]] = this.canonicalize(source[keys[index]]);
      }

      return normalized;
    }
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    if (value === undefined) {
      return null;
    }

    return value;
  }

  createDigest(snapshot) {
    return this.createDigestFromSerialized(this.serializeSnapshot(snapshot));
  }

  createDigestFromSerialized(serializedSnapshot) {
    return crypto.createHash('sha256').update(serializedSnapshot, 'utf8').digest('hex');
  }

  createSignature(receiptHash, secret) {
    return crypto.createHmac('sha256', secret).update(receiptHash, 'utf8').digest('hex');
  }

  createKeyId(secret) {
    return crypto.createHash('sha256').update('the-committee-audit-key:' + secret, 'utf8').digest('hex').slice(0, 12);
  }

  safeEquals(left, right) {
    if (typeof left !== 'string' || typeof right !== 'string') {
      return false;
    }

    const leftBuffer = Buffer.from(left, 'utf8');
    const rightBuffer = Buffer.from(right, 'utf8');
    return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
  }

  getSigningSecret() {
    const value = typeof process.env.AUDIT_SIGNING_SECRET === 'string' ? process.env.AUDIT_SIGNING_SECRET.trim() : '';

    if (value.length < 32 || this.isPlaceholderSecret(value)) {
      return '';
    }

    return value;
  }

  isPlaceholderSecret(value) {
    const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';

    return !normalized || normalized === 'changeme' || normalized === 'example' || normalized.indexOf('your_') === 0 || normalized.indexOf('replace_') === 0 || normalized.indexOf('paste_') === 0;
  }

  getRequestedLimit(value) {
    const parsed = Number(value);

    if (Number.isInteger(parsed) && parsed > 0 && parsed <= this.historyLimit) {
      return parsed;
    }

    return this.historyLimit;
  }

  getPositiveInteger(value, fallback, maximum) {
    const parsed = Number(value);

    return Number.isInteger(parsed) && parsed > 0 && parsed <= maximum ? parsed : fallback;
  }

  getString(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  getVote(value) {
    const vote = this.getString(value).toLowerCase();

    return vote === 'buy' || vote === 'sell' || vote === 'hold' ? vote : null;
  }

  getFiniteNumber(value) {
    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? numericValue : null;
  }

  getIdentifier(value) {
    if (value === null || value === undefined) {
      return '';
    }

    const identifier = String(value).trim();
    return identifier && identifier !== '[object Object]' ? identifier : '';
  }

  getHash(value) {
    const hash = this.getString(value).toLowerCase();

    return /^[a-f0-9]{64}$/.test(hash) ? hash : '';
  }

  toIsoDate(value) {
    if (!value) {
      return null;
    }

    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  toPlainRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return {};
    }

    if (typeof value.toObject === 'function') {
      return value.toObject({ depopulate: true });
    }

    return value;
  }
}

module.exports = DecisionEvidenceService;
