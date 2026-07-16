require('dotenv').config();

const assert = require('assert');
const mongoose = require('mongoose');
const Logger = require('../utils/Logger');
const Trade = require('../models/Trade');
const DebateLog = require('../models/DebateLog');
const AgentWeight = require('../models/AgentWeight');
const DeskPerformance = require('../models/DeskPerformance');
const SelfCorrectionEngine = require('../services/SelfCorrectionEngine');
const FundLeaderboardService = require('../services/FundLeaderboardService');
const PortfolioRiskService = require('../services/PortfolioRiskService');
const AnalyticsService = require('../services/AnalyticsService');
const CommitteeOrchestrator = require('../orchestrator/CommitteeOrchestrator');
const QuantAgent = require('../agents/QuantAgent');
const RiskManagerAgent = require('../agents/RiskManagerAgent');
const MacroAgent = require('../agents/MacroAgent');
const SentimentAgent = require('../agents/SentimentAgent');
const ContrarianAgent = require('../agents/ContrarianAgent');
const ChairmanAgent = require('../agents/ChairmanAgent');

class TestAgent {
  constructor(name) {
    this.name = name;
    this.weight = 1.0;
  }

  getWeight() {
    return this.weight;
  }

  setWeight(weight) {
    this.weight = weight;
  }
}

class TestDesk {
  constructor(name, watchlist, agents, initialCapital) {
    this.name = name;
    this.watchlist = watchlist;
    this.agents = agents;
    this.initialCapital = initialCapital;
  }
}

class StubMarketDataService {
  constructor(exitPrice, currentData) {
    this.exitPrice = exitPrice;
    this.currentData = currentData || null;
  }

  async getCurrentData(ticker) {
    if (this.currentData) {
      return Object.assign({}, this.currentData, { ticker: this.normalizeTicker(ticker) });
    }

    return { ticker: ticker, price: this.exitPrice };
  }

  normalizeTicker(ticker) {
    return typeof ticker === 'string' ? ticker.trim().toUpperCase() : '';
  }
}

class DatabaseIntegrationTest {
  constructor() {
    this.passed = 0;
    this.failed = 0;
    this.firstFailure = null;
    this.databasePrepared = false;
    this.mongoUri = this.resolveMongoUri();
    this.agents = [new TestAgent('QuantAgent'), new TestAgent('RiskManagerAgent'), new TestAgent('MacroAgent')];
    this.desk = new TestDesk('Database Test Desk', ['BTC-USD'], this.agents, 10000);
    this.lifecycleDesk = new TestDesk('Lifecycle Test Desk', ['ETH-USD'], [], 10000);
    this.selfCorrectionEngine = new SelfCorrectionEngine(this.agents, 24, [this.desk]);
    this.selfCorrectionEngine.marketDataService = new StubMarketDataService(110);
    this.fundLeaderboardService = new FundLeaderboardService([this.desk]);
    this.primaryTrade = null;
    this.lifecycleTrade = null;
    this.stopLossTrade = null;
  }

  async run() {
    try {
      const connected = await this.runStep('Conexión aislada e índices de MongoDB', this.prepareDatabase.bind(this));

      if (connected) {
        await this.runStep('Comité real con respaldo local sin red', this.testLocalCommittee.bind(this));
        await this.runStep('Índice único de posición abierta', this.testOpenTradeConstraint.bind(this));
        await this.runStep('Límites de cartera por desk y exposición', this.testPortfolioRiskLimits.bind(this));
        await this.runStep('Autocorrección, P&L y pesos', this.testSelfCorrection.bind(this));
        await this.runStep('Leaderboard y capital acumulado', this.testLeaderboard.bind(this));
        await this.runStep('Cierre automático por take-profit', this.testPositionLifecycle.bind(this));
        await this.runStep('Cierre automático por stop-loss', this.testStopLossLifecycle.bind(this));
        await this.runStep('Analítica de cartera y precisión de agentes', this.testAnalytics.bind(this));
        await this.runStep('Nueva posición tras cerrar la anterior', this.testReplacementOpenTrade.bind(this));
      }
    } finally {
      await this.cleanup();
      this.printSummary();
    }

    if (this.failed) {
      process.exitCode = 1;
    }
  }

  async runStep(name, action) {
    Logger.info('DATABASE TEST · Inicio: ' + name);

    try {
      await action();
      this.passed += 1;
      Logger.info('DATABASE TEST · PASS: ' + name);
      return true;
    } catch (error) {
      this.failed += 1;
      if (!this.firstFailure) {
        this.firstFailure = name + ' — ' + this.getErrorMessage(error);
      }
      Logger.error('DATABASE TEST · FAIL: ' + name, error);
      return false;
    }
  }

  async prepareDatabase() {
    assert.ok(this.mongoUri, 'Falta MONGODB_URI o DATABASE_TEST_MONGODB_URI.');
    assert.ok(this.isIsolatedTestDatabase(this.mongoUri), 'Por seguridad, la base de datos de prueba debe incluir "test" o "smoke" en su nombre.');
    await mongoose.connect(this.mongoUri);
    await Trade.init();
    await DebateLog.init();
    await AgentWeight.init();
    await DeskPerformance.init();
    await this.clearCollections();
    this.databasePrepared = true;
  }

  async testOpenTradeConstraint() {
    const firstDebate = await this.createDebate('primary');
    const duplicateDebate = await this.createDebate('duplicate');
    this.primaryTrade = await this.createOpenTrade(firstDebate, new Date(Date.now() - 26 * 60 * 60 * 1000));
    let duplicateRejected = false;

    try {
      await this.createOpenTrade(duplicateDebate, new Date());
    } catch (error) {
      duplicateRejected = Boolean(error && error.code === 11000);
    }

    assert.strictEqual(duplicateRejected, true, 'MongoDB no rechazó una segunda posición abierta del mismo desk y ticker.');
  }

  async testLocalCommittee() {
    const previousMode = process.env.INFERENCE_MODE;
    const previousJuryMode = process.env.JURY_MODE;
    const agents = [];

    process.env.INFERENCE_MODE = 'local';
    process.env.JURY_MODE = 'false';
    try {
      agents.push(new QuantAgent(), new RiskManagerAgent(), new MacroAgent(), new SentimentAgent(), new ContrarianAgent());
      const chairman = new ChairmanAgent();
      const orchestrator = new CommitteeOrchestrator(agents, chairman, 'Local Inference Test Desk');
      orchestrator.marketDataService = new StubMarketDataService(100, {
        price: 100,
        rsi: 32,
        atr: 1.2,
        adx: 30,
        change24h: 1.4,
        momentum: { oneHour: 0.8, fourHours: 1.1, twentyFourHours: 1.4 },
        volume: 10000,
        volumeChangePercent: 15,
        timestamp: new Date()
      });

      const result = await orchestrator.runDebateCycle('btc-usd');
      const debateLog = await DebateLog.findOne({ sessionId: result.sessionId }).lean();

      assert.ok(result.sessionId, 'El comité local no devolvió sessionId.');
      assert.ok(debateLog, 'El comité local no persistió DebateLog.');
      assert.strictEqual(debateLog.ticker, 'BTC-USD', 'El ticker del debate local no se normalizó.');
      assert.strictEqual(debateLog.round1.length, 5, 'La primera ronda local no contiene los cinco agentes.');
      assert.strictEqual(debateLog.round2.length, 5, 'La segunda ronda local no contiene los cinco agentes.');
      assert.ok(debateLog.chairmanVerdict && debateLog.chairmanVerdict.finalDecision, 'El chairman local no emitió un veredicto.');
      assert.strictEqual(debateLog.chairmanVerdict.provider, 'local', 'El DebateLog no registró el proveedor del chairman.');
      assert.strictEqual(debateLog.chairmanVerdict.model, 'local-deterministic-v1', 'El DebateLog no registró el modelo local del chairman.');
      assert.ok(debateLog.modelAgreement && debateLog.modelAgreement.round1, 'El DebateLog no persistió el acuerdo entre modelos.');
      assert.ok(debateLog.marketData && debateLog.marketData.price === 100, 'El DebateLog no preservó el snapshot de mercado usado por el comité.');
      assert.ok(debateLog.auditReceipt && debateLog.auditReceipt.receiptHash, 'El DebateLog no selló un recibo de evidencia.');
      assert.ok(['signed', 'hash_only'].indexOf(debateLog.auditReceipt.mode) !== -1, 'El recibo de evidencia no declaró un modo criptográfico válido.');
      assert.strictEqual(debateLog.modelAgreement.round1.uniqueProviderCount, 1, 'El fallback local no debe fingir diversidad de proveedores.');
      assert.strictEqual(debateLog.modelAgreement.round1.uniqueRequestedProviderCount, 5, 'No se persistió la diversidad de proveedores solicitada.');

      for (let index = 0; index < agents.length; index += 1) {
        assert.strictEqual(agents[index].openAIService.getLastProvider(), 'local', 'Un agente intentó usar un proveedor distinto al local.');
        assert.strictEqual(debateLog.round1[index].provider, 'local', 'El DebateLog no registró el proveedor local de la primera ronda.');
        assert.strictEqual(debateLog.round2[index].provider, 'local', 'El DebateLog no registró el proveedor local de la segunda ronda.');
        assert.strictEqual(debateLog.round1[index].model, 'local-deterministic-v1', 'El DebateLog no registró el modelo local de la primera ronda.');
      }
      assert.strictEqual(chairman.openAIService.getLastProvider(), 'local', 'El chairman no usó el proveedor local.');
      await Trade.deleteMany({ deskName: 'Local Inference Test Desk' });
      await DebateLog.deleteMany({ deskName: 'Local Inference Test Desk' });
    } finally {
      if (previousMode === undefined) {
        delete process.env.INFERENCE_MODE;
      } else {
        process.env.INFERENCE_MODE = previousMode;
      }
      if (previousJuryMode === undefined) {
        delete process.env.JURY_MODE;
      } else {
        process.env.JURY_MODE = previousJuryMode;
      }
    }
  }

  async testSelfCorrection() {
    const results = await this.selfCorrectionEngine.evaluatePastTrades();
    const closedTrade = await Trade.findById(this.primaryTrade._id).lean();
    const weights = await AgentWeight.find().sort({ agentName: 1 }).lean();

    assert.strictEqual(results.length, 1, 'La autocorrección no evaluó el trade abierto.');
    assert.strictEqual(closedTrade.status, 'closed', 'El trade no se cerró.');
    assert.strictEqual(closedTrade.result, 'profit', 'El resultado del trade debería ser profit.');
    assert.strictEqual(closedTrade.grossProfitLoss, 100, 'El P&L bruto no es correcto.');
    assert.strictEqual(closedTrade.profitLoss, 98.95, 'El P&L neto no descuenta ambas comisiones.');
    assert.strictEqual(closedTrade.closeReason, 'evaluation_window', 'El trade antiguo debe cerrarse por ventana de evaluación.');
    assert.strictEqual(this.findWeight(weights, 'Database Test Desk:QuantAgent'), 1.05, 'El agente que votó buy no ganó peso.');
    assert.strictEqual(this.findWeight(weights, 'Database Test Desk:RiskManagerAgent'), 0.95, 'El agente que votó sell no perdió peso.');
    assert.strictEqual(this.agents[0].getWeight(), 1.05, 'El peso activo del QuantAgent no se sincronizó.');
  }

  async testLeaderboard() {
    const leaderboard = await this.fundLeaderboardService.recalculateLeaderboard();
    const performance = await DeskPerformance.findOne({ deskName: this.desk.name }).lean();

    assert.strictEqual(leaderboard.length, 1, 'El leaderboard de prueba debe incluir un desk.');
    assert.strictEqual(performance.currentCapital, 10098.95, 'El capital acumulado es incorrecto.');
    assert.strictEqual(performance.totalTrades, 1, 'El número de trades cerrados es incorrecto.');
    assert.strictEqual(performance.winningTrades, 1, 'El número de trades ganadores es incorrecto.');
    assert.strictEqual(performance.capitalHistory.length, 1, 'No se persistió el histórico de capital.');
  }

  async testPortfolioRiskLimits() {
    const previousDeskLimit = process.env.RISK_MAX_OPEN_POSITIONS_PER_DESK;
    const previousTotalLimit = process.env.RISK_MAX_TOTAL_OPEN_POSITIONS;
    const previousExposureLimit = process.env.RISK_MAX_DESK_EXPOSURE_PERCENT;

    try {
      process.env.RISK_MAX_OPEN_POSITIONS_PER_DESK = '1';
      process.env.RISK_MAX_TOTAL_OPEN_POSITIONS = '10';
      process.env.RISK_MAX_DESK_EXPOSURE_PERCENT = '50';
      const perDeskService = new PortfolioRiskService();
      const perDeskDecision = await perDeskService.evaluateOpenPosition(this.desk.name, this.desk.initialCapital, 1000);

      assert.strictEqual(perDeskDecision.allowed, false, 'El límite de posiciones por desk no bloqueó una segunda posición.');

      process.env.RISK_MAX_OPEN_POSITIONS_PER_DESK = '5';
      process.env.RISK_MAX_TOTAL_OPEN_POSITIONS = '10';
      process.env.RISK_MAX_DESK_EXPOSURE_PERCENT = '15';
      const exposureService = new PortfolioRiskService();
      const exposureDecision = await exposureService.evaluateOpenPosition(this.desk.name, this.desk.initialCapital, 1000);

      assert.strictEqual(exposureDecision.allowed, false, 'El límite de exposición no bloqueó el nocional excesivo.');
      assert.strictEqual(exposureDecision.projectedDeskExposurePercent, 20, 'La exposición proyectada no es correcta.');
    } finally {
      this.restoreEnvironmentVariable('RISK_MAX_OPEN_POSITIONS_PER_DESK', previousDeskLimit);
      this.restoreEnvironmentVariable('RISK_MAX_TOTAL_OPEN_POSITIONS', previousTotalLimit);
      this.restoreEnvironmentVariable('RISK_MAX_DESK_EXPOSURE_PERCENT', previousExposureLimit);
    }
  }

  async testPositionLifecycle() {
    const debateLog = await this.createDebate('lifecycle', this.lifecycleDesk.name, 'ETH-USD');
    this.lifecycleTrade = await Trade.create({
      ticker: 'ETH-USD',
      deskName: this.lifecycleDesk.name,
      sessionId: debateLog.sessionId,
      debateLogId: debateLog._id,
      entryPrice: 100,
      positionSize: 10,
      entryNotional: 1000,
      stopLossPrice: 95,
      takeProfitPrice: 105,
      stopLossPercent: 5,
      takeProfitPercent: 5,
      feeBps: 5,
      entryFee: 0.5,
      timestamp: new Date(),
      decision: 'open_position',
      agentVotes: [
        { agentName: 'QuantAgent', vote: 'buy', confidence: 0.9, weight: 1.0 },
        { agentName: 'RiskManagerAgent', vote: 'buy', confidence: 0.8, weight: 1.0 },
        { agentName: 'MacroAgent', vote: 'hold', confidence: 0.5, weight: 1.0 }
      ],
      status: 'open'
    });
    const lifecycleEngine = new SelfCorrectionEngine([], 24, []);
    lifecycleEngine.marketDataService = new StubMarketDataService(110);
    const results = await lifecycleEngine.evaluatePastTrades();
    const closedTrade = await Trade.findById(this.lifecycleTrade._id).lean();

    assert.strictEqual(results.length, 1, 'El take-profit no activó una evaluación de cierre.');
    assert.strictEqual(closedTrade.status, 'closed', 'La posición con take-profit no se cerró.');
    assert.strictEqual(closedTrade.closeReason, 'take_profit', 'El cierre no registró el motivo take_profit.');
    assert.strictEqual(closedTrade.result, 'profit', 'El cierre de take-profit debería ser rentable.');
  }

  async testAnalytics() {
    const analyticsService = new AnalyticsService([this.desk, this.lifecycleDesk]);
    const overview = await analyticsService.getOverview();
    const databaseDeskAnalytics = await analyticsService.getDeskAnalytics(this.desk.name);
    const lifecycleDeskAnalytics = await analyticsService.getDeskAnalytics(this.lifecycleDesk.name);

    assert.strictEqual(overview.portfolio.closedTrades, 3, 'La analítica no contabilizó los tres trades cerrados.');
    assert.strictEqual(overview.portfolio.openPositions, 0, 'La analítica detectó posiciones abiertas inexistentes.');
    assert.ok(overview.portfolio.realizedPnL > 0, 'La analítica no acumuló el P&L realizado.');
    assert.strictEqual(overview.desks.length, 2, 'La analítica no devolvió los desks configurados.');
    assert.ok(overview.agents.length >= 3, 'La analítica no calculó precisión por agente.');
    assert.ok(databaseDeskAnalytics && databaseDeskAnalytics.closeReasons.evaluationWindow === 1, 'La analítica no clasificó los cierres por ventana de evaluación.');
    assert.ok(lifecycleDeskAnalytics && lifecycleDeskAnalytics.closeReasons.takeProfit === 1, 'La analítica no clasificó el take-profit.');
    assert.ok(lifecycleDeskAnalytics && lifecycleDeskAnalytics.closeReasons.stopLoss === 1, 'La analítica no clasificó el stop-loss.');
  }

  async testStopLossLifecycle() {
    const debateLog = await this.createDebate('stop-loss', this.lifecycleDesk.name, 'ETH-USD');
    this.stopLossTrade = await Trade.create({
      ticker: 'ETH-USD',
      deskName: this.lifecycleDesk.name,
      sessionId: debateLog.sessionId,
      debateLogId: debateLog._id,
      entryPrice: 100,
      positionSize: 10,
      entryNotional: 1000,
      stopLossPrice: 95,
      takeProfitPrice: 105,
      stopLossPercent: 5,
      takeProfitPercent: 5,
      feeBps: 5,
      entryFee: 0.5,
      timestamp: new Date(),
      decision: 'open_position',
      agentVotes: [
        { agentName: 'QuantAgent', vote: 'buy', confidence: 0.9, weight: 1.0 },
        { agentName: 'RiskManagerAgent', vote: 'hold', confidence: 0.7, weight: 1.0 },
        { agentName: 'MacroAgent', vote: 'sell', confidence: 0.8, weight: 1.0 }
      ],
      status: 'open'
    });
    const lifecycleEngine = new SelfCorrectionEngine([], 24, []);
    lifecycleEngine.marketDataService = new StubMarketDataService(90);
    const results = await lifecycleEngine.evaluatePastTrades();
    const closedTrade = await Trade.findById(this.stopLossTrade._id).lean();

    assert.strictEqual(results.length, 1, 'El stop-loss no activó una evaluación de cierre.');
    assert.strictEqual(closedTrade.status, 'closed', 'La posición con stop-loss no se cerró.');
    assert.strictEqual(closedTrade.closeReason, 'stop_loss', 'El cierre no registró el motivo stop_loss.');
    assert.strictEqual(closedTrade.result, 'loss', 'El cierre de stop-loss debería ser una pérdida.');
  }

  async testReplacementOpenTrade() {
    const replacementDebate = await this.createDebate('replacement');
    const replacementTrade = await this.createOpenTrade(replacementDebate, new Date());

    assert.ok(replacementTrade._id, 'No se pudo abrir una nueva posición después de cerrar la anterior.');
  }

  async createDebate(label, deskName, ticker) {
    const sessionId = 'database-test-' + label + '-' + Date.now() + '-' + Math.random().toString(16).slice(2);

    return DebateLog.create({
      sessionId: sessionId,
      ticker: ticker || 'BTC-USD',
      deskName: deskName || this.desk.name,
      chairmanVerdict: { finalDecision: 'buy', rationale: 'Trade de prueba de base de datos.', confidenceScore: 0.9 },
      weightedDecision: 'buy',
      riskAssessmentAvailable: true,
      action: 'open_position'
    });
  }

  async createOpenTrade(debateLog, timestamp) {
    return Trade.create({
      ticker: 'BTC-USD',
      deskName: this.desk.name,
      sessionId: debateLog.sessionId,
      debateLogId: debateLog._id,
      entryPrice: 100,
      positionSize: 10,
      entryNotional: 1000,
      feeBps: 5,
      entryFee: 0.5,
      timestamp: timestamp,
      decision: 'open_position',
      agentVotes: [
        { agentName: 'QuantAgent', vote: 'buy', confidence: 0.9, weight: 1.0 },
        { agentName: 'RiskManagerAgent', vote: 'sell', confidence: 0.8, weight: 1.0 },
        { agentName: 'MacroAgent', vote: 'hold', confidence: 0.6, weight: 1.0 }
      ],
      status: 'open'
    });
  }

  findWeight(weights, agentName) {
    for (let index = 0; index < weights.length; index += 1) {
      if (weights[index].agentName === agentName) {
        return weights[index].weight;
      }
    }

    return null;
  }

  restoreEnvironmentVariable(name, value) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }

  resolveMongoUri() {
    const explicitUri = typeof process.env.DATABASE_TEST_MONGODB_URI === 'string' ? process.env.DATABASE_TEST_MONGODB_URI.trim() : '';
    const sourceUri = explicitUri || (typeof process.env.MONGODB_URI === 'string' ? process.env.MONGODB_URI.trim() : '');

    if (!sourceUri) {
      return '';
    }

    return explicitUri || this.deriveTestDatabaseUri(sourceUri);
  }

  deriveTestDatabaseUri(sourceUri) {
    const protocolIndex = sourceUri.indexOf('://');
    const queryIndex = sourceUri.indexOf('?');
    const connectionPart = queryIndex === -1 ? sourceUri : sourceUri.slice(0, queryIndex);
    const queryPart = queryIndex === -1 ? '' : sourceUri.slice(queryIndex);

    if (protocolIndex === -1) {
      return '';
    }

    const pathIndex = connectionPart.indexOf('/', protocolIndex + 3);
    if (pathIndex === -1) {
      return connectionPart + '/the_committee_database_test' + queryPart;
    }

    const databaseName = connectionPart.slice(pathIndex + 1);
    const sanitizedName = databaseName ? databaseName.replace(/[^A-Za-z0-9_-]/g, '_') : 'the_committee';
    return connectionPart.slice(0, pathIndex + 1) + sanitizedName + '_database_test' + queryPart;
  }

  isIsolatedTestDatabase(uri) {
    return /(smoke|test)/i.test(this.getDatabaseName(uri));
  }

  getDatabaseName(uri) {
    const withoutQuery = uri.split('?')[0];
    const protocolIndex = withoutQuery.indexOf('://');
    const pathIndex = protocolIndex === -1 ? -1 : withoutQuery.indexOf('/', protocolIndex + 3);
    const databaseName = pathIndex === -1 ? '' : withoutQuery.slice(pathIndex + 1);

    try {
      return decodeURIComponent(databaseName);
    } catch (error) {
      return databaseName;
    }
  }

  async clearCollections() {
    const models = [Trade, DebateLog, AgentWeight, DeskPerformance];

    for (let index = 0; index < models.length; index += 1) {
      await models[index].deleteMany({});
    }
  }

  async cleanup() {
    try {
      if (this.databasePrepared && mongoose.connection.readyState === 1) {
        await this.clearCollections();
      }
    } catch (error) {
      this.recordCleanupFailure('No se pudo limpiar la base aislada.', error);
    }

    try {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    } catch (error) {
      this.recordCleanupFailure('No se pudo cerrar MongoDB.', error);
    }
  }

  recordCleanupFailure(message, error) {
    this.failed += 1;
    if (!this.firstFailure) {
      this.firstFailure = message + ' — ' + this.getErrorMessage(error);
    }
    Logger.error('DATABASE TEST · ' + message, error);
  }

  getErrorMessage(error) {
    return error && error.message ? error.message : String(error);
  }

  printSummary() {
    Logger.info('DATABASE TEST · RESUMEN', {
      passed: this.passed,
      failed: this.failed,
      firstFailure: this.firstFailure || 'Ninguno'
    });
  }
}

const databaseTest = new DatabaseIntegrationTest();

databaseTest.run().catch(function(error) {
  Logger.error('DATABASE TEST · Error no controlado', error);
  process.exitCode = 1;
});
