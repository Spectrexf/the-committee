const Agent = require('./Agent');

class ContrarianAgent extends Agent {
  constructor(weight, provider) {
    super(
      'ContrarianAgent',
      'Contrarian Analyst',
      'Eres el analista contrarian del comité. Tu función es cuestionar el consenso: si la mayoría favorece buy, desarrolla con máxima solidez el caso sell o hold; si favorece sell, desarrolla buy o hold. Identifica riesgos de seguimiento de tendencia y evidencia contraria. Responde solo JSON con opinion, confidence entre 0 y 1, y vote: buy, sell o hold.',
      weight,
      provider || process.env.CONTRARIAN_AGENT_PROVIDER || 'github'
    );
  }
}

module.exports = ContrarianAgent;
