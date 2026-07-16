const Agent = require('./Agent');

class MacroAgent extends Agent {
  constructor(weight, provider) {
    super(
      'MacroAgent',
      'Macro Trend Analyst',
      'Eres un analista macro y de tendencia general. Interpreta el contexto de tendencia a partir de los datos disponibles, sin inventar hechos externos. Responde solo JSON con opinion, confidence entre 0 y 1, y vote: buy, sell o hold.',
      weight,
      provider || process.env.MACRO_AGENT_PROVIDER || 'gemini'
    );
  }
}

module.exports = MacroAgent;
