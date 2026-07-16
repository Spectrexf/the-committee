const Desk = require('../desks/Desk');
const QuantAgent = require('../agents/QuantAgent');
const RiskManagerAgent = require('../agents/RiskManagerAgent');
const MacroAgent = require('../agents/MacroAgent');
const SentimentAgent = require('../agents/SentimentAgent');
const ContrarianAgent = require('../agents/ContrarianAgent');

class DeskConfiguration {
  static createAgents() {
    return [new QuantAgent(), new RiskManagerAgent(), new MacroAgent(), new SentimentAgent(), new ContrarianAgent()];
  }

  static createDesks() {
    // Las frecuencias son deliberadamente bajas: 3 desks x 5 agentes x 2 rondas no debe agotar créditos de API.
    return [
      new Desk('Crypto Desk', ['BTC-USD', 'ETH-USD'], DeskConfiguration.createAgents(), 10000, '0 * * * *'),
      new Desk('Commodities Desk', ['GC=F', 'CL=F'], DeskConfiguration.createAgents(), 10000, '0 */4 * * *'),
      new Desk('Macro Desk', ['^GSPC', 'DX-Y.NYB'], DeskConfiguration.createAgents(), 10000, '0 */6 * * *')
    ];
  }
}

module.exports = DeskConfiguration.createDesks();
