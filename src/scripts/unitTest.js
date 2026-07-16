const assert = require('assert');
const Logger = require('../utils/Logger');
const MarketDataService = require('../services/MarketDataService');
const CommitteeOrchestrator = require('../orchestrator/CommitteeOrchestrator');
const FundLeaderboardService = require('../services/FundLeaderboardService');
const SchedulerService = require('../services/SchedulerService');
const SelfCorrectionEngine = require('../services/SelfCorrectionEngine');
const OpenAIService = require('../services/OpenAIService');
const LocalInferenceService = require('../services/LocalInferenceService');
const InferenceProviderRegistry = require('../services/InferenceProviderRegistry');
const ModelFingerprintService = require('../services/ModelFingerprintService');
const DecisionIntegrityService = require('../services/DecisionIntegrityService');
const DecisionEvidenceService = require('../services/DecisionEvidenceService');
const RateLimitMiddleware = require('../middleware/RateLimitMiddleware');
const Agent = require('../agents/Agent');
const ChairmanAgent = require('../agents/ChairmanAgent');
const QuantAgent = require('../agents/QuantAgent');
const RiskManagerAgent = require('../agents/RiskManagerAgent');
const MacroAgent = require('../agents/MacroAgent');
const SentimentAgent = require('../agents/SentimentAgent');
const ContrarianAgent = require('../agents/ContrarianAgent');

class TestAgent {
  constructor(name, weight) {
    this.name = name;
    this.weight = weight;
  }

  getWeight() {
    return this.weight;
  }
}

class UnitTestSuite {
  constructor() {
    this.passed = 0;
    this.failed = 0;
    this.firstFailure = null;
  }

  async run() {
    await this.runTest('Indicadores de mercado', this.testMarketIndicators.bind(this));
    await this.runTest('Votación, veto, consenso y tamaño de posición', this.testCommitteeCalculations.bind(this));
    await this.runTest('P&L neto y métricas del leaderboard', this.testFinancialCalculations.bind(this));
    await this.runTest('Validación de las salidas de agentes', this.testAgentValidation.bind(this));
    await this.runTest('Reintento y parseo del proveedor de inferencia', this.testInferenceRetry.bind(this));
    await this.runTest('Respaldo local determinista de inferencia', this.testLocalInference.bind(this));
    await this.runTest('Bloqueo estricto de coste cero', this.testStrictZeroCostMode.bind(this));
    await this.runTest('Modo de jurado sin fallback local', this.testJuryModeRejectsLocalFallback.bind(this));
    await this.runTest('Modo de jurado sin comité parcial', this.testJuryModeRejectsPartialCommittee.bind(this));
    await this.runTest('Conmutación automática ante credencial Groq inválida', this.testAutomaticLocalFallback.bind(this));
    await this.runTest('Registro y asignación multi-proveedor de agentes', this.testMultiProviderConfiguration.bind(this));
    await this.runTest('Acuerdo independiente y model fingerprints', this.testModelAgreementAndFingerprints.bind(this));
    await this.runTest('Auditoría contrafactual de integridad de decisiones', this.testDecisionIntegrity.bind(this));
    await this.runTest('Parser JSON tolerante para proveedores externos', this.testInferenceJsonNormalization.bind(this));
    await this.runTest('Recibos criptográficos de evidencia', this.testDecisionEvidenceReceipts.bind(this));
    await this.runTest('Estado del scheduler y rate limit administrativo', this.testSchedulerAndRateLimit.bind(this));
    Logger.info('UNIT TEST · RESUMEN', { passed: this.passed, failed: this.failed, firstFailure: this.firstFailure || 'Ninguno' });
    process.exitCode = this.failed ? 1 : 0;
  }

  async runTest(name, action) {
    try {
      await action();
      this.passed += 1;
      Logger.info('UNIT TEST · PASS: ' + name);
    } catch (error) {
      this.failed += 1;
      if (!this.firstFailure) {
        this.firstFailure = name + ' — ' + error.message;
      }
      Logger.error('UNIT TEST · FAIL: ' + name, error);
    }
  }

  async testMarketIndicators() {
    const service = new MarketDataService();
    const closes = [100, 101, 102, 101, 103, 104, 105, 106, 107, 106, 108, 109, 110, 111, 112, 113];
    const requestedIntervals = [];
    const quotesForStub = this.createQuotes(50);
    service.yahooFinance = {
      chart: async function(ticker, options) {
        requestedIntervals.push(options.interval);
        return { quotes: quotesForStub };
      }
    };
    const rsi = service.calculateRsi(closes);
    const quotes = this.createQuotes(45);
    const adx = service.calculateAdx(quotes);
    const momentum = service.calculateMomentum(quotes);
    const dailyQuotes = await service.getHistoricalQuotes('BTC-USD', 60);
    const intradayQuotes = await service.getIntradayQuotes('BTC-USD');

    assert.ok(rsi > 0 && rsi <= 100, 'RSI fuera de rango.');
    assert.ok(adx >= 0 && adx <= 100, 'ADX fuera de rango.');
    assert.strictEqual(typeof momentum.oneHour, 'number', 'Momentum de una hora no calculado.');
    assert.strictEqual(service.normalizeTicker(' btc-usd '), 'BTC-USD', 'Normalización de ticker incorrecta.');
    assert.strictEqual(dailyQuotes.length, quotesForStub.length, 'No se devolvieron las velas diarias del endpoint chart.');
    assert.strictEqual(intradayQuotes.length, quotesForStub.length, 'No se devolvieron las velas intradía del endpoint chart.');
    assert.deepStrictEqual(requestedIntervals, ['1d', '1h'], 'Los intervalos de Yahoo Chart no son correctos.');
    assert.throws(function() {
      service.normalizeTicker('BTC USD;DROP');
    }, /formato válido/);
  }

  testCommitteeCalculations() {
    const agents = [new TestAgent('QuantAgent', 1), new TestAgent('RiskManagerAgent', 1), new TestAgent('MacroAgent', 1)];
    const orchestrator = new CommitteeOrchestrator(agents, {}, 'Test Desk');
    const aggregate = orchestrator.aggregateVotes([
      { agentName: 'QuantAgent', vote: 'buy', confidence: 0.8, weight: 1 },
      { agentName: 'RiskManagerAgent', vote: 'hold', confidence: 0.5, weight: 1 },
      { agentName: 'MacroAgent', vote: 'sell', confidence: 0.3, weight: 1 }
    ]);
    const synthesis = orchestrator.createSynthesisOpinions([
      { agentName: 'RiskManagerAgent', vote: 'sell', confidence: 0.9, weight: 1 },
      { agentName: 'QuantAgent', vote: 'buy', confidence: 0.6, weight: 1 }
    ], [
      { agentName: 'QuantAgent', vote: 'buy', confidence: 0.8, weight: 1 }
    ]);
    const position = orchestrator.createPosition(200);

    assert.strictEqual(aggregate.buyScore, 0.8, 'Ponderación de compra incorrecta.');
    assert.strictEqual(aggregate.sellScore, 0.3, 'Ponderación de venta incorrecta.');
    assert.strictEqual(position.positionSize, 5, 'Tamaño de posición incorrecto.');
    assert.strictEqual(position.entryFee, 0.5, 'Comisión de entrada incorrecta.');
    assert.ok(position.stopLossPrice < 200, 'La posición no calculó un stop-loss válido.');
    assert.ok(position.takeProfitPrice > 200, 'La posición no calculó un take-profit válido.');
    assert.strictEqual(orchestrator.hasRiskVeto([{ agentName: 'RiskManagerAgent', vote: 'sell', confidence: 0.9 }]), true, 'No se aplicó el veto de riesgo.');
    assert.strictEqual(orchestrator.getWeightedDecision(aggregate), 'buy', 'El consenso ponderado debería favorecer compra.');
    assert.strictEqual(synthesis.length, 2, 'La síntesis debe conservar agentes ausentes de la segunda ronda.');
    assert.strictEqual(orchestrator.hasRiskAssessment(synthesis), true, 'La evaluación de riesgo de la primera ronda se perdió.');
  }

  testFinancialCalculations() {
    const service = new FundLeaderboardService([]);
    const correctionEngine = new SelfCorrectionEngine([], 24, []);
    const metrics = service.calculateMetrics(10000, [
      { profitLoss: 120, result: 'profit' },
      { profitLoss: -40, result: 'loss' },
      { profitLoss: 0, result: 'breakeven' }
    ]);
    const history = [];

    service.appendHistory(history, 10080);
    service.appendHistory(history, 10080);
    const outcome = correctionEngine.calculateOutcome({ entryPrice: 100, positionSize: 10, feeBps: 5, entryFee: 0.5 }, 110);

    assert.strictEqual(metrics.currentCapital, 10080, 'Capital acumulado incorrecto.');
    assert.strictEqual(metrics.totalTrades, 3, 'Número de trades incorrecto.');
    assert.strictEqual(metrics.winningTrades, 1, 'Número de trades ganadores incorrecto.');
    assert.strictEqual(history.length, 1, 'Historial de capital no actualizado.');
    assert.strictEqual(outcome.grossProfitLoss, 100, 'P&L bruto incorrecto.');
    assert.strictEqual(outcome.profitLoss, 98.95, 'P&L neto incorrecto.');
    assert.strictEqual(correctionEngine.isVoteCorrect('hold', 'breakeven'), true, 'Un voto hold debe acertar ante un resultado breakeven.');
  }

  async testInferenceRetry() {
    const service = Object.create(OpenAIService.prototype);
    let requests = 0;

    service.client = {
      chat: {
        completions: {
          create: async function() {
            requests += 1;
            if (requests === 2) {
              throw new Error('Connection error.');
            }
            return {
              choices: [{ message: { content: requests === 1 ? '{invalid-json' : '{"status":"ok"}' } }]
            };
          }
        }
      }
    };
    service.model = 'test-model';
    service.maxAttempts = 3;
    service.retryDelayMs = 1;
    service.wait = function() {
      return Promise.resolve();
    };

    const response = await service.getCompletion('Devuelve JSON.', 'Devuelve estado ok.');
    assert.strictEqual(response.status, 'ok', 'El proveedor no devolvió el JSON recuperado.');
    assert.strictEqual(requests, 3, 'No se realizaron los reintentos ante JSON malformado y fallo de conexión.');
  }

  async testLocalInference() {
    const service = new OpenAIService('local');
    const marketData = {
      ticker: 'BTC-USD',
      price: 100,
      rsi: 32,
      adx: 30,
      atr: 1.2,
      momentum: { oneHour: 0.8, fourHours: 1.1, twentyFourHours: 1.4 },
      volumeChangePercent: 15
    };
    const quantResponse = await service.getCompletion('Eres un experto cuantitativo.', 'Analiza estos datos: ' + JSON.stringify(marketData));
    const chairmanResponse = await service.getCompletion(
      'Eres el chairman y responde con finalDecision.',
      'Opiniones: ' + JSON.stringify([
        { agentName: 'QuantAgent', vote: 'buy', confidence: 0.8, weight: 1 },
        { agentName: 'RiskManagerAgent', vote: 'buy', confidence: 0.7, weight: 1 },
        { agentName: 'MacroAgent', vote: 'hold', confidence: 0.4, weight: 1 }
      ])
    );

    assert.ok(['buy', 'sell', 'hold'].indexOf(quantResponse.vote) !== -1, 'El proveedor local no devolvió un voto válido.');
    assert.ok(Number.isFinite(quantResponse.confidence) && quantResponse.confidence >= 0 && quantResponse.confidence <= 1, 'El proveedor local no devolvió una confianza válida.');
    assert.strictEqual(service.getLastProvider(), 'local', 'El modo local no informó el proveedor correcto.');
    assert.strictEqual(chairmanResponse.finalDecision, 'buy', 'El chairman local no sintetizó correctamente los votos ponderados.');
    assert.ok(Number.isFinite(chairmanResponse.confidenceScore), 'El chairman local no devolvió confianza numérica.');
  }

  async testStrictZeroCostMode() {
    const previousZeroCostMode = process.env.ZERO_COST_MODE;

    process.env.ZERO_COST_MODE = 'true';
    try {
      const service = new OpenAIService({ provider: 'groq', mode: 'groq' });
      const response = await service.getCompletion('Eres un experto cuantitativo.', 'Datos: ' + JSON.stringify({ price: 100, rsi: 35, adx: 28, momentum: {} }));

      assert.strictEqual(service.inferenceMode, 'local', 'El modo de coste cero no forzó inferencia local.');
      assert.strictEqual(service.client, null, 'El modo de coste cero instanció un cliente remoto.');
      assert.strictEqual(service.getLastProvider(), 'local', 'El modo de coste cero no usó el respaldo local.');
      assert.ok(['buy', 'sell', 'hold'].indexOf(response.vote) !== -1, 'El modo de coste cero no devolvió una deliberación válida.');
    } finally {
      if (previousZeroCostMode === undefined) {
        delete process.env.ZERO_COST_MODE;
      } else {
        process.env.ZERO_COST_MODE = previousZeroCostMode;
      }
    }
  }

  async testJuryModeRejectsLocalFallback() {
    const environmentNames = ['JURY_MODE', 'ZERO_COST_MODE', 'INFERENCE_MODE', 'GROQ_API_KEY', 'MISTRAL_API_KEY'];
    const previousValues = {};

    for (let index = 0; index < environmentNames.length; index += 1) {
      previousValues[environmentNames[index]] = process.env[environmentNames[index]];
    }

    try {
      process.env.JURY_MODE = 'true';
      process.env.ZERO_COST_MODE = 'false';
      process.env.INFERENCE_MODE = 'auto';
      process.env.GROQ_API_KEY = 'unit-test-groq-key';
      process.env.MISTRAL_API_KEY = 'unit-test-mistral-key';

      const readiness = OpenAIService.getPublicReadiness(['groq', 'mistral']);
      const service = new OpenAIService({ provider: 'groq', mode: 'auto' });

      assert.strictEqual(readiness.juryMode, true, 'El estado público no informó JURY_MODE.');
      assert.strictEqual(readiness.configurationReady, true, 'La configuración remota de prueba debería estar lista.');
      assert.strictEqual(readiness.remoteFallbackAllowed, false, 'JURY_MODE no debe permitir fallback local.');

      service.client = null;
      await assert.rejects(async function() {
        await service.getCompletion('Return only JSON.', 'Return a JSON object.');
      }, /JURY_MODE/);
    } finally {
      for (let index = 0; index < environmentNames.length; index += 1) {
        const environmentName = environmentNames[index];

        if (previousValues[environmentName] === undefined) {
          delete process.env[environmentName];
        } else {
          process.env[environmentName] = previousValues[environmentName];
        }
      }
    }
  }

  async testJuryModeRejectsPartialCommittee() {
    const previousJuryMode = process.env.JURY_MODE;
    const agents = [
      {
        name: 'WorkingAgent',
        getWeight: function() {
          return 1;
        },
        deliberate: async function() {
          return { opinion: 'Respuesta válida.', confidence: 0.6, vote: 'hold' };
        }
      },
      {
        name: 'FailingAgent',
        getWeight: function() {
          return 1;
        },
        deliberate: async function() {
          throw new Error('Proveedor no disponible.');
        }
      }
    ];
    const orchestrator = new CommitteeOrchestrator(agents, {}, 'Test Desk');

    process.env.JURY_MODE = 'true';
    try {
      await assert.rejects(async function() {
        await orchestrator.runRound({ ticker: 'BTC-USD' }, null, 'round1');
      }, /JURY_MODE exige una deliberación completa/);
    } finally {
      if (previousJuryMode === undefined) {
        delete process.env.JURY_MODE;
      } else {
        process.env.JURY_MODE = previousJuryMode;
      }
    }
  }

  async testAutomaticLocalFallback() {
    const service = Object.create(OpenAIService.prototype);
    const previousAuthenticationState = OpenAIService.groqAuthenticationUnavailable;
    const previousCircuitState = OpenAIService.groqUnavailableUntil;

    service.inferenceMode = 'auto';
    service.client = {
      chat: {
        completions: {
          create: async function() {
            const error = new Error('Invalid API Key');
            error.status = 401;
            throw error;
          }
        }
      }
    };
    service.model = 'test-model';
    service.maxAttempts = 1;
    service.retryDelayMs = 1;
    service.localInferenceService = new LocalInferenceService();
    service.lastProvider = null;

    try {
      OpenAIService.groqAuthenticationUnavailable = false;
      OpenAIService.groqUnavailableUntil = 0;
      const response = await service.getCompletion('Eres un experto cuantitativo.', 'Datos: ' + JSON.stringify({ price: 100, rsi: 40, adx: 20, momentum: {} }));

      assert.ok(['buy', 'sell', 'hold'].indexOf(response.vote) !== -1, 'La conmutación no devolvió una deliberación válida.');
      assert.strictEqual(service.getLastProvider(), 'local', 'La conmutación no activó el proveedor local.');
      assert.strictEqual(OpenAIService.groqAuthenticationUnavailable, true, 'La credencial inválida no abrió el circuito de Groq.');
    } finally {
      OpenAIService.groqAuthenticationUnavailable = previousAuthenticationState;
      OpenAIService.groqUnavailableUntil = previousCircuitState;
    }
  }

  testMultiProviderConfiguration() {
    const registry = new InferenceProviderRegistry();
    const agents = [new QuantAgent(), new RiskManagerAgent(), new MacroAgent(), new SentimentAgent(), new ContrarianAgent()];
    const expectedProviders = ['groq', 'mistral', 'gemini', 'cerebras', 'github'];
    const localMistralService = new OpenAIService({ provider: 'mistral', mode: 'local' });

    assert.strictEqual(registry.getProvider('groq').baseURL, 'https://api.groq.com/openai/v1', 'La configuración de Groq es incorrecta.');
    assert.strictEqual(registry.getProvider('gemini').baseURL, 'https://generativelanguage.googleapis.com/v1beta/openai/', 'La configuración de Gemini es incorrecta.');
    assert.strictEqual(registry.getProvider('github').baseURL, 'https://models.github.ai/inference', 'La configuración de GitHub Models es incorrecta.');
    assert.strictEqual(localMistralService.getRequestedProvider(), 'mistral', 'El servicio no conserva el proveedor solicitado.');

    for (let index = 0; index < agents.length; index += 1) {
      assert.strictEqual(agents[index].getPreferredProvider(), expectedProviders[index], 'La asignación del agente ' + agents[index].name + ' no es diversa.');
    }
  }

  testModelAgreementAndFingerprints() {
    const agents = [new TestAgent('QuantAgent', 1), new TestAgent('RiskManagerAgent', 1), new TestAgent('MacroAgent', 1)];
    const orchestrator = new CommitteeOrchestrator(agents, {}, 'Test Desk');
    const round1 = [
      { agentName: 'QuantAgent', vote: 'buy', confidence: 0.8, weight: 1, provider: 'groq', requestedProvider: 'groq', model: 'llama-3.3-70b-versatile' },
      { agentName: 'RiskManagerAgent', vote: 'buy', confidence: 0.7, weight: 1, provider: 'mistral', requestedProvider: 'mistral', model: 'mistral-small-latest' },
      { agentName: 'MacroAgent', vote: 'hold', confidence: 0.6, weight: 1, provider: 'gemini', requestedProvider: 'gemini', model: 'gemini-3.5-flash' }
    ];
    const agreement = orchestrator.createModelAgreement(round1, round1);
    const fingerprintService = new ModelFingerprintService();
    const fingerprints = fingerprintService.calculateFingerprints([
      { round1: round1 }
    ], [
      {
        status: 'closed',
        result: 'profit',
        agentVotes: [
          { agentName: 'QuantAgent', vote: 'buy', confidence: 0.8, provider: 'groq', model: 'llama-3.3-70b-versatile' },
          { agentName: 'RiskManagerAgent', vote: 'buy', confidence: 0.7, provider: 'mistral', model: 'mistral-small-latest' },
          { agentName: 'MacroAgent', vote: 'hold', confidence: 0.6, provider: 'gemini', model: 'gemini-3.5-flash' }
        ]
      }
    ]);
    let groqFingerprint = null;

    for (let index = 0; index < fingerprints.providers.length; index += 1) {
      if (fingerprints.providers[index].provider === 'groq') {
        groqFingerprint = fingerprints.providers[index];
        break;
      }
    }

    assert.strictEqual(agreement.round1.consensusVote, 'buy', 'El consenso independiente no se calculó correctamente.');
    assert.strictEqual(agreement.round1.agreementRate, 66.67, 'La tasa de acuerdo independiente es incorrecta.');
    assert.strictEqual(agreement.round1.uniqueProviderCount, 3, 'No se registró diversidad de proveedores.');
    assert.strictEqual(agreement.round1.isCrossProvider, true, 'El acuerdo no reconoce múltiples proveedores.');
    assert.strictEqual(fingerprints.meta.actualProviderCount, 3, 'El fingerprint no separó los proveedores.');
    assert.strictEqual(fingerprints.meta.hasCrossProviderEvidence, true, 'El fingerprint no detectó evidencia multi-proveedor.');
    assert.ok(groqFingerprint, 'Falta el fingerprint de Groq.');
    assert.strictEqual(groqFingerprint.bullBias, 100, 'El sesgo bull de Groq es incorrecto.');
    assert.strictEqual(groqFingerprint.calibrationAccuracy, 100, 'La calibración de Groq no usa trades cerrados.');
  }

  testDecisionIntegrity() {
    const service = new DecisionIntegrityService();
    const report = service.calculateReport([
      {
        sessionId: 'decision-integrity-test',
        ticker: 'BTC-USD',
        deskName: 'Crypto Desk',
        timestamp: new Date('2026-07-15T18:00:00.000Z'),
        action: 'no_action',
        weightedDecision: 'buy',
        chairmanVerdict: { finalDecision: 'buy', confidenceScore: 0.72 },
        round1: [
          { agentName: 'QuantAgent', vote: 'buy', confidence: 0.9, weight: 1, provider: 'groq' },
          { agentName: 'RiskManagerAgent', vote: 'buy', confidence: 0.8, weight: 1, provider: 'mistral' },
          { agentName: 'MacroAgent', vote: 'sell', confidence: 0.85, weight: 1, provider: 'gemini' }
        ],
        round2: [
          { agentName: 'QuantAgent', vote: 'buy', confidence: 0.9, weight: 1, provider: 'groq' }
        ]
      }
    ]);
    const latest = report.latest;
    let quantScenario = null;

    for (let index = 0; index < latest.counterfactuals.length; index += 1) {
      if (latest.counterfactuals[index].agentName === 'QuantAgent') {
        quantScenario = latest.counterfactuals[index];
        break;
      }
    }

    assert.strictEqual(report.meta.debatesAnalyzed, 1, 'La auditoría no analizó el debate esperado.');
    assert.strictEqual(latest.weightedDecision, 'buy', 'La decisión ponderada base es incorrecta.');
    assert.strictEqual(latest.summary.actualProviderCount, 3, 'La evidencia de proveedores reales es incorrecta.');
    assert.strictEqual(latest.summary.isCrossProvider, true, 'La auditoría no detectó proveedores diversos.');
    assert.strictEqual(latest.summary.pivotalAgents, 1, 'La auditoría no detectó el voto decisivo.');
    assert.ok(quantScenario, 'Falta el escenario contrafactual del agente cuantitativo.');
    assert.strictEqual(quantScenario.changesWeightedDecision, true, 'Retirar el agente cuantitativo debería cambiar la decisión.');
    assert.strictEqual(quantScenario.counterfactualDecision, 'sell', 'La decisión contrafactual esperada es sell.');
    assert.ok(latest.integrityScore > 0 && latest.integrityScore <= 100, 'El índice de integridad está fuera de rango.');
    assert.ok(report.methodology.counterfactualScope.indexOf('No simula un nuevo veredicto') !== -1, 'La metodología no limita honestamente el alcance contrafactual.');
  }

  testInferenceJsonNormalization() {
    const service = Object.create(OpenAIService.prototype);
    const fencedResponse = service.parseCompletionJson('Respuesta del modelo:\n```json\n{"opinion":"Señal válida","confidence":0.71,"vote":"buy"}\n```', 'groq');
    const embeddedResponse = service.parseCompletionJson('Resultado: {"status":"ok","value":3} Fin.', 'groq');

    assert.strictEqual(fencedResponse.vote, 'buy', 'El parser no extrajo JSON dentro de un bloque Markdown.');
    assert.strictEqual(fencedResponse.confidence, 0.71, 'El parser alteró un valor JSON válido.');
    assert.strictEqual(embeddedResponse.status, 'ok', 'El parser no extrajo JSON embebido en texto.');
  }

  testDecisionEvidenceReceipts() {
    const previousSecret = process.env.AUDIT_SIGNING_SECRET;
    const service = new DecisionEvidenceService();
    const debateLog = {
      sessionId: 'evidence-unit-test',
      deskName: 'Crypto Desk',
      ticker: 'BTC-USD',
      timestamp: new Date('2026-07-15T18:00:00.000Z'),
      marketData: {
        ticker: 'BTC-USD',
        price: 100,
        rsi: 42,
        atr: 1.2,
        adx: 28,
        change24h: 1.4,
        momentum: { oneHour: 0.5, fourHours: 0.8, twentyFourHours: 1.1 },
        volume: 5000,
        volumeChangePercent: 10,
        marketState: 'REGULAR',
        sourceTimestamp: new Date('2026-07-15T17:59:00.000Z'),
        timestamp: new Date('2026-07-15T18:00:00.000Z')
      },
      round1: [{ agentName: 'QuantAgent', opinion: 'Momentum positivo.', confidence: 0.8, vote: 'buy', weight: 1, provider: 'groq', requestedProvider: 'groq', model: 'test-model' }],
      round2: [],
      round1Failures: [],
      round2Failures: [],
      weightedDecision: 'buy',
      modelAgreement: { round1: { consensusVote: 'buy', totalVotes: 1, agreeingVotes: 1, agreementRate: 100, uniqueProviderCount: 1, uniqueModelCount: 1, uniqueRequestedProviderCount: 1, isCrossProvider: false }, final: null },
      chairmanVerdict: { finalDecision: 'buy', rationale: 'Aprobado.', confidenceScore: 0.8, provider: 'groq', requestedProvider: 'groq', model: 'test-model' },
      riskVeto: false,
      riskAssessmentAvailable: true,
      portfolioRisk: { allowed: true, reason: 'Dentro de límite.', deskOpenPositions: 0, totalOpenPositions: 0, deskOpenNotional: 0, requestedNotional: 1000, projectedDeskExposurePercent: 10, maxOpenPositionsPerDesk: 2, maxTotalOpenPositions: 6, maxDeskExposurePercent: 30, initialCapital: 10000 },
      action: 'open_position',
      decisionReason: 'Aprobada.'
    };

    process.env.AUDIT_SIGNING_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    try {
      debateLog.auditReceipt = service.createReceipt(service.createSnapshot(debateLog, null));
      const verified = service.verifyDocument(debateLog, null);
      const originalDecision = debateLog.weightedDecision;

      assert.strictEqual(debateLog.auditReceipt.mode, 'signed', 'La clave de auditoría no generó un recibo firmado.');
      assert.strictEqual(verified.verificationState, 'verified', 'Un recibo firmado válido no se verificó.');
      assert.strictEqual(verified.isIntact, true, 'El recibo válido no se marcó intacto.');
      assert.strictEqual(verified.isAuthentic, true, 'El recibo válido no se marcó auténtico.');

      debateLog.weightedDecision = 'sell';
      const altered = service.verifyDocument(debateLog, null);
      assert.strictEqual(altered.verificationState, 'altered', 'Cambiar un dato sellado no invalidó el recibo.');
      debateLog.weightedDecision = originalDecision;
    } finally {
      if (previousSecret === undefined) {
        delete process.env.AUDIT_SIGNING_SECRET;
      } else {
        process.env.AUDIT_SIGNING_SECRET = previousSecret;
      }
    }
  }

  testAgentValidation() {
    const agent = Object.create(Agent.prototype);
    const chairman = Object.create(ChairmanAgent.prototype);
    agent.weight = 1;

    const deliberation = agent.validateDeliberation({ opinion: ' Compra prudente ', confidence: '0.7', vote: 'BUY' });
    const structuredDeliberation = agent.validateDeliberation({ opinion: { atr_risk: 'elevado', volatility: 'alta' }, confidence: '95%', vote: 'SELL' });
    const verdict = chairman.validateVerdict({ finalDecision: ' HOLD ', rationale: ' Esperar confirmación. ', confidenceScore: '0.4' });

    assert.deepStrictEqual(deliberation, { opinion: 'Compra prudente', confidence: 0.7, vote: 'buy' }, 'La deliberación no se normalizó correctamente.');
    assert.deepStrictEqual(structuredDeliberation, { opinion: 'atr risk: elevado. volatility: alta', confidence: 0.95, vote: 'sell' }, 'Una opinión estructurada no se normalizó correctamente.');
    assert.deepStrictEqual(verdict, { finalDecision: 'hold', rationale: 'Esperar confirmación.', confidenceScore: 0.4 }, 'El veredicto no se normalizó correctamente.');
    assert.throws(function() {
      agent.validateDeliberation(null);
    }, /formato esperado/);
    assert.throws(function() {
      agent.setWeight(2.1);
    }, /entre 0.2 y 2.0/);
  }

  testSchedulerAndRateLimit() {
    const scheduler = new SchedulerService([], {}, { recalculateLeaderboard: async function() {} });
    const rateLimit = new RateLimitMiddleware(1, 60000);
    const request = { ip: '127.0.0.1' };
    const response = this.createResponseMock();
    let nextCalls = 0;

    scheduler.runningDeskNames.push('Crypto Desk');
    assert.strictEqual(scheduler.isDeskRunning('Crypto Desk'), true, 'El scheduler no detecta un desk en ejecución.');
    scheduler.removeRunningDesk('Crypto Desk');
    assert.strictEqual(scheduler.isDeskRunning('Crypto Desk'), false, 'El scheduler no libera un desk finalizado.');
    rateLimit.limit(request, response, function() {
      nextCalls += 1;
    });
    rateLimit.limit(request, response, function() {
      nextCalls += 1;
    });
    assert.strictEqual(nextCalls, 1, 'El rate limit dejó pasar más solicitudes de las permitidas.');
    assert.strictEqual(response.statusCode, 429, 'El rate limit no devolvió HTTP 429.');
  }

  createQuotes(length) {
    const quotes = [];

    for (let index = 0; index < length; index += 1) {
      const close = 100 + index * 0.8;
      quotes.push({
        date: new Date(Date.UTC(2026, 0, index + 1)),
        high: close + 1.5,
        low: close - 1.2,
        close: close,
        volume: 1000 + index * 25
      });
    }

    return quotes;
  }

  createResponseMock() {
    return {
      statusCode: null,
      body: null,
      set: function() {
        return this;
      },
      status: function(statusCode) {
        this.statusCode = statusCode;
        return this;
      },
      json: function(body) {
        this.body = body;
        return this;
      }
    };
  }
}

const suite = new UnitTestSuite();

suite.run().catch(function(error) {
  Logger.error('UNIT TEST · Error no controlado', error);
  process.exitCode = 1;
});
