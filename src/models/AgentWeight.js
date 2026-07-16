const mongoose = require('mongoose');

const agentWeightSchema = new mongoose.Schema({
  agentName: { type: String, required: true, unique: true, trim: true },
  weight: { type: Number, required: true, min: 0.2, max: 2.0, default: 1.0 }
}, { timestamps: true });

module.exports = mongoose.model('AgentWeight', agentWeightSchema);
