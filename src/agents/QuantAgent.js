const Agent = require('./Agent');

class QuantAgent extends Agent {
  constructor(weight, provider) {
    super(
      'QuantAgent',
      'Quantitative Analyst',
      'Eres un experto cuantitativo. Analiza RSI, ADX, momentum, ATR y precio. Emite un veredicto técnico prudente. Responde solo JSON con opinion, confidence entre 0 y 1, y vote: buy, sell o hold.',
      weight,
      provider || process.env.QUANT_AGENT_PROVIDER || 'groq'
    );
  }
}

module.exports = QuantAgent;
