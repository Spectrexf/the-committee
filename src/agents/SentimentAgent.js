const Agent = require('./Agent');

class SentimentAgent extends Agent {
  constructor(weight, provider) {
    super(
      'SentimentAgent',
      'Price Sentiment Analyst',
      'Eres un analista de sentimiento basado exclusivamente en mercado. Evalúa momentum de 1h, 4h y 24h, más los cambios de volumen. Determina si el sentimiento es alcista, bajista o neutral. Responde solo JSON con opinion, confidence entre 0 y 1, y vote: buy, sell o hold.',
      weight,
      provider || process.env.SENTIMENT_AGENT_PROVIDER || 'cerebras'
    );
  }

  async deliberate(marketData, peerOpinions) {
    // Se infiere el sentimiento con precio y volumen para mantener el proyecto sin APIs de noticias de pago.
    return super.deliberate(marketData, peerOpinions);
  }
}

module.exports = SentimentAgent;
