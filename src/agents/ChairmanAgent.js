const OpenAIService = require('../services/OpenAIService');

class ChairmanAgent {
  constructor(provider) {
    this.name = 'ChairmanAgent';
    this.preferredProvider = provider || process.env.CHAIRMAN_AGENT_PROVIDER || 'groq';
    this.openAIService = new OpenAIService({ provider: this.preferredProvider });
    this.systemPrompt = 'Eres el chairman de un comité de inversión simulado. Evalúa las opiniones de la segunda ronda y sus pesos. Decide buy, sell o hold. Responde exclusivamente JSON con finalDecision, rationale y confidenceScore entre 0 y 1.';
  }

  async synthesize(round2Opinions) {
    const message = 'Opiniones de la ronda 2 con pesos: ' + JSON.stringify(round2Opinions);
    const verdict = await this.openAIService.getCompletion(this.systemPrompt, message);

    const validatedVerdict = this.validateVerdict(verdict);
    validatedVerdict.provider = this.openAIService.getLastProvider();
    validatedVerdict.model = this.openAIService.getLastModel();
    validatedVerdict.requestedProvider = this.openAIService.getRequestedProvider();
    return validatedVerdict;
  }

  getPreferredProvider() {
    return this.preferredProvider;
  }

  validateVerdict(verdict) {
    const decisions = ['buy', 'sell', 'hold'];
    const response = verdict && typeof verdict === 'object' && !Array.isArray(verdict) ? verdict : {};
    const confidenceScore = Number(response.confidenceScore);
    const finalDecision = typeof response.finalDecision === 'string' ? response.finalDecision.trim().toLowerCase() : '';
    const rationale = typeof response.rationale === 'string' ? response.rationale.trim() : '';

    if (decisions.indexOf(finalDecision) === -1 || !rationale || !Number.isFinite(confidenceScore) || confidenceScore < 0 || confidenceScore > 1) {
      throw new Error('El veredicto del chairman no cumple el formato esperado.');
    }

    return {
      finalDecision: finalDecision,
      rationale: rationale,
      confidenceScore: confidenceScore
    };
  }
}

module.exports = ChairmanAgent;
