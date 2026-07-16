const mongoose = require('mongoose');

const providerNames = ['groq', 'mistral', 'gemini', 'cerebras', 'github', 'local'];

const agentVoteSchema = new mongoose.Schema({
  agentName: { type: String, required: true },
  vote: { type: String, enum: ['buy', 'sell', 'hold'], required: true },
  confidence: { type: Number, min: 0, max: 1, required: true },
  weight: { type: Number, min: 0.2, max: 2.0, required: true },
  provider: { type: String, enum: providerNames },
  requestedProvider: { type: String, enum: providerNames },
  model: { type: String, trim: true, maxlength: 200 }
}, { _id: false });

const tradeSchema = new mongoose.Schema({
  ticker: { type: String, required: true, uppercase: true, trim: true },
  deskName: { type: String, default: 'Manual Desk', index: true },
  sessionId: { type: String, required: true, index: true },
  debateLogId: { type: mongoose.Schema.Types.ObjectId, ref: 'DebateLog', required: true },
  entryPrice: { type: Number, required: true, min: 0.00000001 },
  positionSize: { type: Number, default: 1, min: 0.00000001 },
  entryNotional: { type: Number, default: 0, min: 0 },
  stopLossPrice: { type: Number, min: 0.00000001 },
  takeProfitPrice: { type: Number, min: 0.00000001 },
  stopLossPercent: { type: Number, min: 0.01, max: 99 },
  takeProfitPercent: { type: Number, min: 0.01, max: 1000 },
  exitNotional: { type: Number, min: 0 },
  feeBps: { type: Number, default: 0, min: 0, max: 1000 },
  entryFee: { type: Number, default: 0, min: 0 },
  exitFee: { type: Number, min: 0 },
  grossProfitLoss: { type: Number },
  timestamp: { type: Date, default: Date.now },
  decision: { type: String, enum: ['open_position'], required: true },
  agentVotes: { type: [agentVoteSchema], required: true },
  status: { type: String, enum: ['open', 'closed'], default: 'open' },
  exitPrice: { type: Number },
  closedAt: { type: Date },
  closeReason: { type: String, enum: ['evaluation_window', 'stop_loss', 'take_profit'] },
  result: { type: String, enum: ['profit', 'loss', 'breakeven'] },
  profitLoss: { type: Number }
}, { timestamps: true });

tradeSchema.index({ deskName: 1, ticker: 1, status: 1 });
tradeSchema.index({ status: 1, timestamp: 1 });
tradeSchema.index({ status: 1, stopLossPrice: 1, takeProfitPrice: 1 });
tradeSchema.index({ deskName: 1, status: 1, closedAt: 1 });
tradeSchema.index({ deskName: 1, ticker: 1 }, {
  unique: true,
  partialFilterExpression: { status: 'open' }
});

module.exports = mongoose.model('Trade', tradeSchema);
