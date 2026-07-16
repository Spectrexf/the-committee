const OpenAIService = require('../services/OpenAIService');

class Agent {
  constructor(name, role, systemPrompt, weight, preferredProvider) {
    if (!this.isNonEmptyString(name) || !this.isNonEmptyString(role) || !this.isNonEmptyString(systemPrompt)) {
      throw new Error('Un agente necesita nombre, rol y system prompt válidos.');
    }

    this.name = name;
    this.role = role;
    this.systemPrompt = systemPrompt;
    this.weight = 1.0;
    this.preferredProvider = typeof preferredProvider === 'string' && preferredProvider.trim() ? preferredProvider.trim().toLowerCase() : 'groq';
    this.setWeight(typeof weight === 'number' ? weight : 1.0);
    this.openAIService = new OpenAIService({ provider: this.preferredProvider });
  }

  async deliberate(marketData, peerOpinions) {
    let userMessage = 'Analiza estos datos de mercado. Devuelve exclusivamente un objeto JSON con esta forma exacta: {"opinion":"una frase breve en texto plano","confidence":0.0,"vote":"buy|sell|hold"}. El campo opinion debe ser texto, nunca un objeto ni un array. Datos: ' + JSON.stringify(marketData);

    if (peerOpinions && peerOpinions.length) {
      userMessage += ' Esta es la segunda ronda. Considera las opiniones de los demás agentes, mantén o revisa tu postura y conserva exactamente el mismo formato JSON: ' + JSON.stringify(peerOpinions);
    }
    const response = await this.openAIService.getCompletion(this.systemPrompt, userMessage);

    const deliberation = this.validateDeliberation(response);
    deliberation.provider = this.openAIService.getLastProvider();
    deliberation.model = this.openAIService.getLastModel();
    deliberation.requestedProvider = this.openAIService.getRequestedProvider();
    return deliberation;
  }

  validateDeliberation(response) {
    const validVotes = ['buy', 'sell', 'hold'];
    const deliberation = response && typeof response === 'object' && !Array.isArray(response) ? response : {};
    const confidence = this.normalizeConfidence(deliberation.confidence !== undefined ? deliberation.confidence : deliberation.confidenceScore);
    const vote = this.normalizeVote(deliberation.vote !== undefined ? deliberation.vote : deliberation.decision);
    const opinion = this.normalizeOpinion(deliberation.opinion, deliberation);

    if (!opinion || validVotes.indexOf(vote) === -1 || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
      throw new Error('La deliberación del agente no cumple el formato esperado.');
    }

    return {
      opinion: opinion,
      confidence: confidence,
      vote: vote
    };
  }

  normalizeConfidence(value) {
    let confidence;
    const rawValue = typeof value === 'string' ? value.trim() : value;

    if (typeof rawValue === 'string') {
      const hasPercentSign = rawValue.indexOf('%') !== -1;
      confidence = Number(rawValue.replace('%', '').replace(',', '.'));
      if (hasPercentSign && Number.isFinite(confidence)) {
        confidence /= 100;
      }
    } else {
      confidence = Number(rawValue);
    }

    if (Number.isFinite(confidence) && confidence > 1 && confidence <= 100) {
      confidence /= 100;
    }

    return Number.isFinite(confidence) ? Number(confidence.toFixed(4)) : NaN;
  }

  normalizeVote(value) {
    const normalizedValue = typeof value === 'string' ? value.trim().toLowerCase() : '';
    const aliases = {
      buy: 'buy',
      long: 'buy',
      bullish: 'buy',
      comprar: 'buy',
      compra: 'buy',
      sell: 'sell',
      short: 'sell',
      bearish: 'sell',
      vender: 'sell',
      venta: 'sell',
      hold: 'hold',
      neutral: 'hold',
      wait: 'hold',
      mantener: 'hold',
      esperar: 'hold'
    };

    return aliases[normalizedValue] || normalizedValue;
  }

  normalizeOpinion(value, response) {
    const candidates = [
      value,
      response && response.rationale,
      response && response.reasoning,
      response && response.analysis,
      response && response.explanation
    ];

    for (let index = 0; index < candidates.length; index += 1) {
      const candidate = candidates[index];
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim();
      }
      if (candidate && typeof candidate === 'object') {
        const summary = this.createStructuredOpinionSummary(candidate);
        if (summary) {
          return summary;
        }
      }
    }

    return '';
  }

  createStructuredOpinionSummary(value) {
    const parts = [];
    const objectValue = Array.isArray(value) ? { observations: value } : value;
    const keys = objectValue && typeof objectValue === 'object' ? Object.keys(objectValue) : [];

    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      const item = objectValue[key];
      let itemText = '';

      if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
        itemText = String(item);
      } else if (item !== undefined && item !== null) {
        try {
          itemText = JSON.stringify(item);
        } catch (error) {
          itemText = '';
        }
      }

      if (itemText) {
        parts.push(key.replace(/_/g, ' ') + ': ' + itemText);
      }
    }

    return parts.join('. ').trim();
  }

  getWeight() {
    return this.weight;
  }

  getPreferredProvider() {
    return this.preferredProvider;
  }

  setWeight(newWeight) {
    if (typeof newWeight !== 'number' || !Number.isFinite(newWeight) || newWeight < 0.2 || newWeight > 2.0) {
      throw new Error('El peso debe ser un número entre 0.2 y 2.0.');
    }

    this.weight = newWeight;
  }

  isNonEmptyString(value) {
    return typeof value === 'string' && Boolean(value.trim());
  }
}

module.exports = Agent;
