class LocalInferenceService {
  async getCompletion(systemPrompt, userMessage) {
    if (this.isChairmanPrompt(systemPrompt)) {
      return this.createChairmanVerdict(this.extractOpinions(userMessage));
    }

    return this.createAgentDeliberation(systemPrompt, this.extractMarketData(userMessage), this.extractPeerOpinions(userMessage));
  }

  isChairmanPrompt(systemPrompt) {
    const prompt = typeof systemPrompt === 'string' ? systemPrompt.toLowerCase() : '';

    return prompt.indexOf('chairman') !== -1 || prompt.indexOf('finaldecision') !== -1;
  }

  createAgentDeliberation(systemPrompt, marketData, peerOpinions) {
    const prompt = typeof systemPrompt === 'string' ? systemPrompt.toLowerCase() : '';

    if (prompt.indexOf('riesgo') !== -1 || prompt.indexOf('risk manager') !== -1) {
      return this.createRiskDeliberation(marketData);
    }
    if (prompt.indexOf('sentimiento') !== -1 || prompt.indexOf('sentiment') !== -1) {
      return this.createSentimentDeliberation(marketData);
    }
    if (prompt.indexOf('contrarian') !== -1) {
      return this.createContrarianDeliberation(marketData, peerOpinions);
    }
    if (prompt.indexOf('macro') !== -1 || prompt.indexOf('tendencia general') !== -1) {
      return this.createMacroDeliberation(marketData);
    }

    return this.createQuantDeliberation(marketData);
  }

  createQuantDeliberation(marketData) {
    const rsi = this.getNumber(marketData.rsi);
    const adx = this.getNumber(marketData.adx);
    const momentum = this.getMomentumSignal(marketData);
    let score = 0;

    if (rsi !== null) {
      if (rsi <= 35) {
        score += 1;
      } else if (rsi >= 70) {
        score -= 1;
      }
    }
    score += momentum.direction;
    if (adx !== null && adx >= 25 && momentum.direction !== 0) {
      score += momentum.direction;
    }

    return this.createScoredDeliberation(score, 'El análisis técnico local combina RSI, ADX y momentum');
  }

  createRiskDeliberation(marketData) {
    const price = this.getNumber(marketData.price);
    const atr = this.getNumber(marketData.atr);
    const rsi = this.getNumber(marketData.rsi);
    const momentum = this.getMomentumSignal(marketData);
    const atrPercent = price && atr !== null ? atr / price * 100 : null;

    if (atrPercent !== null && atrPercent >= 5) {
      return this.createDeliberation('sell', 0.9, 'La volatilidad relativa medida por ATR es elevada (' + atrPercent.toFixed(2) + '%); se activa una postura defensiva local.');
    }
    if (rsi !== null && rsi >= 78 && momentum.direction >= 0) {
      return this.createDeliberation('sell', 0.8, 'El mercado está muy extendido al alza según RSI; el modo local prioriza preservar capital.');
    }
    if (atrPercent !== null && atrPercent <= 2.5 && momentum.direction > 0 && (rsi === null || rsi < 70)) {
      return this.createDeliberation('buy', 0.64, 'La volatilidad relativa es contenida y el impulso acompaña; el riesgo local es aceptable.');
    }

    return this.createDeliberation('hold', 0.68, 'No hay una combinación suficiente de volatilidad e impulso para asumir riesgo adicional.');
  }

  createMacroDeliberation(marketData) {
    const rsi = this.getNumber(marketData.rsi);
    const adx = this.getNumber(marketData.adx);
    const momentum = this.getMomentumSignal(marketData);
    let score = momentum.direction;

    if (adx !== null && adx >= 25 && momentum.direction !== 0) {
      score += momentum.direction;
    }
    if (rsi !== null && rsi >= 72) {
      score -= 1;
    }
    if (rsi !== null && rsi <= 28) {
      score += 1;
    }

    return this.createScoredDeliberation(score, 'La lectura macro local se basa en tendencia, fuerza y extensión del movimiento');
  }

  createSentimentDeliberation(marketData) {
    const momentum = this.getMomentumSignal(marketData);
    const volumeChange = this.getNumber(marketData.volumeChangePercent);
    let score = momentum.direction;

    if (volumeChange !== null && Math.abs(volumeChange) >= 10 && momentum.direction !== 0) {
      score += momentum.direction;
    }

    return this.createScoredDeliberation(score, 'El sentimiento local usa momentum intradía y variación de volumen');
  }

  createContrarianDeliberation(marketData, peerOpinions) {
    const consensus = this.getPeerConsensus(peerOpinions);
    const rsi = this.getNumber(marketData.rsi);
    const momentum = this.getMomentumSignal(marketData);

    if (consensus === 'buy') {
      if ((rsi !== null && rsi >= 65) || momentum.strength >= 1) {
        return this.createDeliberation('sell', 0.63, 'El consenso comprador parece extendido; el análisis contrarian local identifica riesgo de seguimiento tardío.');
      }
      return this.createDeliberation('hold', 0.61, 'El consenso comprador no tiene una confirmación extrema; la postura contrarian local es esperar.');
    }
    if (consensus === 'sell') {
      if ((rsi !== null && rsi <= 35) || momentum.strength <= -1) {
        return this.createDeliberation('buy', 0.63, 'El consenso vendedor parece extendido; el análisis contrarian local busca una posible reversión.');
      }
      return this.createDeliberation('hold', 0.61, 'El consenso vendedor no muestra agotamiento suficiente; la postura contrarian local es esperar.');
    }

    return this.createDeliberation('hold', 0.6, 'No existe un consenso claro que justifique una postura contraria fuerte.');
  }

  createScoredDeliberation(score, explanation) {
    const absoluteScore = Math.abs(score);

    if (score >= 2) {
      return this.createDeliberation('buy', this.getConfidence(absoluteScore), explanation + ' y favorece una compra prudente.');
    }
    if (score <= -2) {
      return this.createDeliberation('sell', this.getConfidence(absoluteScore), explanation + ' y favorece una venta defensiva.');
    }

    return this.createDeliberation('hold', this.getConfidence(absoluteScore), explanation + ' pero no alcanza un umbral de convicción suficiente.');
  }

  createDeliberation(vote, confidence, opinion) {
    return {
      opinion: opinion,
      confidence: this.round(this.clamp(confidence, 0, 1), 2),
      vote: vote
    };
  }

  createChairmanVerdict(opinions) {
    let buyScore = 0;
    let sellScore = 0;
    let holdScore = 0;
    let riskVeto = false;

    for (let index = 0; index < opinions.length; index += 1) {
      const opinion = opinions[index] || {};
      const confidence = this.getNumber(opinion.confidence);
      const weight = this.getNumber(opinion.weight);
      const score = (confidence === null ? 0 : confidence) * (weight === null ? 1 : weight);

      if (opinion.vote === 'buy') {
        buyScore += score;
      } else if (opinion.vote === 'sell') {
        sellScore += score;
      } else {
        holdScore += score;
      }

      if (opinion.agentName === 'RiskManagerAgent' && opinion.vote === 'sell' && confidence !== null && confidence >= 0.75) {
        riskVeto = true;
      }
    }

    const totalScore = buyScore + sellScore + holdScore;
    let finalDecision = 'hold';
    let winningScore = holdScore;

    if (!riskVeto && buyScore > sellScore && buyScore > holdScore) {
      finalDecision = 'buy';
      winningScore = buyScore;
    } else if (sellScore > buyScore && sellScore > holdScore) {
      finalDecision = 'sell';
      winningScore = sellScore;
    }

    if (riskVeto) {
      finalDecision = 'hold';
      winningScore = Math.max(holdScore, sellScore);
    }

    const confidenceScore = totalScore > 0 ? this.clamp(winningScore / totalScore, 0.5, 0.95) : 0.5;
    const rationale = riskVeto ? 'El Risk Manager aplica un veto defensivo; el chairman local mantiene la posición en espera.' : 'El chairman local sintetiza los votos ponderados y determina ' + finalDecision + '.';

    return {
      finalDecision: finalDecision,
      rationale: rationale,
      confidenceScore: this.round(confidenceScore, 2)
    };
  }

  getMomentumSignal(marketData) {
    const momentum = marketData && marketData.momentum && typeof marketData.momentum === 'object' ? marketData.momentum : {};
    const oneHour = this.getNumber(momentum.oneHour);
    const fourHours = this.getNumber(momentum.fourHours);
    const twentyFourHours = this.getNumber(momentum.twentyFourHours);
    let weightedMomentum = 0;
    let totalWeight = 0;

    if (oneHour !== null) {
      weightedMomentum += oneHour * 0.2;
      totalWeight += 0.2;
    }
    if (fourHours !== null) {
      weightedMomentum += fourHours * 0.3;
      totalWeight += 0.3;
    }
    if (twentyFourHours !== null) {
      weightedMomentum += twentyFourHours * 0.5;
      totalWeight += 0.5;
    }

    if (!totalWeight) {
      return { direction: 0, strength: 0 };
    }

    const value = weightedMomentum / totalWeight;
    return {
      direction: value >= 0.4 ? 1 : value <= -0.4 ? -1 : 0,
      strength: value >= 1 ? 1 : value <= -1 ? -1 : 0
    };
  }

  getPeerConsensus(peerOpinions) {
    const scores = { buy: 0, sell: 0, hold: 0 };
    const opinions = Array.isArray(peerOpinions) ? peerOpinions : [];

    for (let index = 0; index < opinions.length; index += 1) {
      const vote = opinions[index] && typeof opinions[index].vote === 'string' ? opinions[index].vote.toLowerCase() : '';
      const confidence = this.getNumber(opinions[index] && opinions[index].confidence);

      if (Object.prototype.hasOwnProperty.call(scores, vote)) {
        scores[vote] += confidence === null ? 0.5 : confidence;
      }
    }

    if (scores.buy > scores.sell && scores.buy > scores.hold) {
      return 'buy';
    }
    if (scores.sell > scores.buy && scores.sell > scores.hold) {
      return 'sell';
    }

    return 'hold';
  }

  getConfidence(absoluteScore) {
    return this.clamp(0.56 + absoluteScore * 0.1, 0.56, 0.86);
  }

  extractMarketData(userMessage) {
    const value = this.extractJsonValue(userMessage, 0);

    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  extractPeerOpinions(userMessage) {
    const marker = 'Esta es la segunda ronda';
    const markerIndex = typeof userMessage === 'string' ? userMessage.indexOf(marker) : -1;
    const value = markerIndex === -1 ? null : this.extractJsonValue(userMessage, markerIndex);

    return Array.isArray(value) ? value : [];
  }

  extractOpinions(userMessage) {
    const value = this.extractJsonValue(userMessage, 0);

    return Array.isArray(value) ? value : [];
  }

  extractJsonValue(message, startIndex) {
    const source = typeof message === 'string' ? message : '';
    let openingIndex = -1;

    for (let index = startIndex || 0; index < source.length; index += 1) {
      if (source[index] === '{' || source[index] === '[') {
        openingIndex = index;
        break;
      }
    }

    if (openingIndex === -1) {
      return null;
    }

    const openingCharacter = source[openingIndex];
    const closingCharacter = openingCharacter === '{' ? '}' : ']';
    let depth = 0;
    let insideString = false;
    let escaped = false;

    for (let index = openingIndex; index < source.length; index += 1) {
      const character = source[index];

      if (insideString) {
        if (escaped) {
          escaped = false;
        } else if (character === '\\') {
          escaped = true;
        } else if (character === '"') {
          insideString = false;
        }
        continue;
      }

      if (character === '"') {
        insideString = true;
      } else if (character === openingCharacter) {
        depth += 1;
      } else if (character === closingCharacter) {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(source.slice(openingIndex, index + 1));
          } catch (error) {
            return null;
          }
        }
      }
    }

    return null;
  }

  getNumber(value) {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const numericValue = Number(value);

    return Number.isFinite(numericValue) ? numericValue : null;
  }

  clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  round(value, decimals) {
    const factor = Math.pow(10, decimals);

    return Math.round(value * factor) / factor;
  }
}

module.exports = LocalInferenceService;
