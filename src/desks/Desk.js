const CommitteeOrchestrator = require('../orchestrator/CommitteeOrchestrator');
const ChairmanAgent = require('../agents/ChairmanAgent');

class Desk {
  constructor(name, watchlist, agents, initialCapital, cronExpression) {
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error('Cada desk debe tener un nombre válido.');
    }
    if (!Array.isArray(watchlist) || !watchlist.length) {
      throw new Error('Cada desk debe tener al menos un ticker en su watchlist.');
    }
    if (!Array.isArray(agents) || !agents.length) {
      throw new Error('Cada desk debe tener al menos un agente.');
    }
    if (typeof cronExpression !== 'string' || !cronExpression.trim()) {
      throw new Error('Cada desk debe tener una expresión cron válida.');
    }

    const capital = typeof initialCapital === 'number' ? initialCapital : 10000;
    if (!Number.isFinite(capital) || capital <= 0) {
      throw new Error('El capital inicial del desk debe ser positivo.');
    }

    const normalizedWatchlist = [];
    for (let tickerIndex = 0; tickerIndex < watchlist.length; tickerIndex += 1) {
      const ticker = typeof watchlist[tickerIndex] === 'string' ? watchlist[tickerIndex].trim().toUpperCase() : '';
      if (!/^[A-Z0-9^.=/-]{1,20}$/.test(ticker)) {
        throw new Error('La watchlist del desk contiene un ticker inválido.');
      }
      normalizedWatchlist.push(ticker);
    }

    for (let agentIndex = 0; agentIndex < agents.length; agentIndex += 1) {
      if (!agents[agentIndex] || typeof agents[agentIndex].deliberate !== 'function' || typeof agents[agentIndex].getWeight !== 'function') {
        throw new Error('La lista de agentes del desk no es válida.');
      }
    }

    this.name = name.trim();
    this.watchlist = normalizedWatchlist;
    this.agents = agents.slice();
    this.initialCapital = capital;
    this.cronExpression = cronExpression.trim();
    this.chairman = new ChairmanAgent();
    this.orchestrator = new CommitteeOrchestrator(this.agents, this.chairman, this.name, this.initialCapital);
  }

  getOrchestrator() {
    return this.orchestrator;
  }
}

module.exports = Desk;
