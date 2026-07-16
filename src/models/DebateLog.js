const mongoose = require('mongoose');

const providerNames = ['groq', 'mistral', 'gemini', 'cerebras', 'github', 'local'];

const opinionSchema = new mongoose.Schema({
  agentName: { type: String, required: true },
  opinion: { type: String, required: true },
  confidence: { type: Number, min: 0, max: 1, required: true },
  vote: { type: String, enum: ['buy', 'sell', 'hold'], required: true },
  weight: { type: Number, min: 0.2, max: 2.0, required: true },
  provider: { type: String, enum: providerNames },
  requestedProvider: { type: String, enum: providerNames },
  model: { type: String, trim: true, maxlength: 200 }
}, { _id: false });

const failureSchema = new mongoose.Schema({
  agentName: { type: String, required: true },
  message: { type: String, required: true },
  requestedProvider: { type: String, enum: providerNames },
  model: { type: String, trim: true, maxlength: 200 }
}, { _id: false });

const chairmanVerdictSchema = new mongoose.Schema({
  finalDecision: { type: String, enum: ['buy', 'sell', 'hold'], required: true },
  rationale: { type: String, required: true },
  confidenceScore: { type: Number, min: 0, max: 1, required: true },
  provider: { type: String, enum: providerNames },
  requestedProvider: { type: String, enum: providerNames },
  model: { type: String, trim: true, maxlength: 200 }
}, { _id: false });

const agreementMetricSchema = new mongoose.Schema({
  consensusVote: { type: String, enum: ['buy', 'sell', 'hold'], required: true },
  totalVotes: { type: Number, min: 0, required: true },
  agreeingVotes: { type: Number, min: 0, required: true },
  agreementRate: { type: Number, min: 0, max: 100, required: true },
  uniqueProviderCount: { type: Number, min: 0, required: true },
  uniqueModelCount: { type: Number, min: 0, required: true },
  uniqueRequestedProviderCount: { type: Number, min: 0, required: true },
  isCrossProvider: { type: Boolean, required: true }
}, { _id: false });

const modelAgreementSchema = new mongoose.Schema({
  round1: { type: agreementMetricSchema, default: null },
  final: { type: agreementMetricSchema, default: null }
}, { _id: false });

const portfolioRiskSchema = new mongoose.Schema({
  allowed: { type: Boolean, required: true },
  reason: { type: String, required: true },
  deskOpenPositions: { type: Number, min: 0, required: true },
  totalOpenPositions: { type: Number, min: 0, required: true },
  deskOpenNotional: { type: Number, min: 0, required: true },
  requestedNotional: { type: Number, min: 0, required: true },
  projectedDeskExposurePercent: { type: Number, min: 0, required: true },
  maxOpenPositionsPerDesk: { type: Number, min: 1, required: true },
  maxTotalOpenPositions: { type: Number, min: 1, required: true },
  maxDeskExposurePercent: { type: Number, min: 0, max: 100, required: true },
  initialCapital: { type: Number, min: 0, required: true }
}, { _id: false });

const momentumSnapshotSchema = new mongoose.Schema({
  oneHour: { type: Number },
  fourHours: { type: Number },
  twentyFourHours: { type: Number }
}, { _id: false });

const marketDataSnapshotSchema = new mongoose.Schema({
  ticker: { type: String, uppercase: true, trim: true },
  price: { type: Number, min: 0.00000001 },
  rsi: { type: Number, min: 0, max: 100 },
  atr: { type: Number, min: 0 },
  adx: { type: Number, min: 0, max: 100 },
  change24h: { type: Number },
  momentum: { type: momentumSnapshotSchema, default: null },
  volume: { type: Number, min: 0 },
  volumeChangePercent: { type: Number },
  marketState: { type: String, trim: true, maxlength: 50 },
  sourceTimestamp: { type: Date },
  timestamp: { type: Date }
}, { _id: false });

const auditReceiptSchema = new mongoose.Schema({
  protocol: { type: String, required: true, trim: true, maxlength: 100 },
  version: { type: String, required: true, trim: true, maxlength: 20 },
  mode: { type: String, enum: ['signed', 'hash_only'], required: true },
  receiptHash: { type: String, required: true, match: /^[a-f0-9]{64}$/i },
  signature: { type: String, default: '', match: /^$|^[a-f0-9]{64}$/i },
  signatureAlgorithm: { type: String, enum: ['HMAC-SHA256', 'SHA-256'], required: true },
  keyId: { type: String, default: '', maxlength: 64 },
  snapshotBytes: { type: Number, required: true, min: 1 },
  sealedAt: { type: Date, required: true }
}, { _id: false });

const debateLogSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, unique: true, index: true },
  ticker: { type: String, required: true, uppercase: true, trim: true },
  deskName: { type: String, default: 'Manual Desk', index: true },
  round1: { type: [opinionSchema], default: [] },
  round2: { type: [opinionSchema], default: [] },
  round1Failures: { type: [failureSchema], default: [] },
  round2Failures: { type: [failureSchema], default: [] },
  chairmanVerdict: { type: chairmanVerdictSchema, required: true },
  weightedDecision: { type: String, enum: ['buy', 'sell', 'hold'], default: 'hold' },
  riskVeto: { type: Boolean, default: false },
  riskAssessmentAvailable: { type: Boolean, default: false },
  modelAgreement: { type: modelAgreementSchema, default: null },
  portfolioRisk: { type: portfolioRiskSchema, default: null },
  marketData: { type: marketDataSnapshotSchema, default: null },
  action: { type: String, enum: ['open_position', 'no_action'], default: 'no_action' },
  decisionReason: { type: String, default: '' },
  timestamp: { type: Date, default: Date.now },
  linkedTradeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trade', default: null },
  auditReceipt: { type: auditReceiptSchema, default: null }
}, { timestamps: true });

debateLogSchema.index({ deskName: 1, timestamp: -1 });
debateLogSchema.index({ ticker: 1, timestamp: -1 });

module.exports = mongoose.model('DebateLog', debateLogSchema);
