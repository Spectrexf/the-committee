const mongoose = require('mongoose');

const capitalHistorySchema = new mongoose.Schema({
  capital: { type: Number, required: true },
  timestamp: { type: Date, default: Date.now }
}, { _id: false });

const deskPerformanceSchema = new mongoose.Schema({
  deskName: { type: String, required: true, unique: true, index: true },
  currentCapital: { type: Number, required: true },
  allTimeHigh: { type: Number, required: true },
  totalTrades: { type: Number, required: true, default: 0 },
  winningTrades: { type: Number, required: true, default: 0 },
  totalPnL: { type: Number, required: true, default: 0 },
  lastUpdated: { type: Date, default: Date.now },
  capitalHistory: { type: [capitalHistorySchema], default: [] }
}, { timestamps: true });

deskPerformanceSchema.index({ currentCapital: -1, deskName: 1 });

module.exports = mongoose.model('DeskPerformance', deskPerformanceSchema);
