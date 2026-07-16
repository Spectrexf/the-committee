require('dotenv').config();

const assert = require('assert');
const childProcess = require('child_process');
const mongoose = require('mongoose');
const Logger = require('../utils/Logger');
const OpenAIService = require('../services/OpenAIService');
const DebateLog = require('../models/DebateLog');
const Trade = require('../models/Trade');
const AgentWeight = require('../models/AgentWeight');
const DeskPerformance = require('../models/DeskPerformance');
const FundLeaderboardService = require('../services/FundLeaderboardService');

class SmokeTest {
  constructor() {
    this.passed = 0;
    this.failed = 0;
    this.skipped = 0;
    this.firstFailure = null;
    this.desks = null;
    this.cryptoDesk = null;
    this.cycleResult = null;
    this.serverProcess = null;
    this.serverExitError = null;
    this.serverErrorOutput = '';
    this.adminApiKey = 'smoke-test-admin-key-012345678901234567890123456789';
    this.inferenceMode = this.getInferenceMode();
    this.port = Number(process.env.SMOKE_TEST_PORT) || 3100;
    this.timeoutMs = Number(process.env.SMOKE_TEST_TIMEOUT_MS) || 45000;
    this.mongoUri = this.resolveMongoUri();
    this.databasePrepared = false;
  }

  async run() {
    try {
      const mongoReady = await this.runStep('1. Ping real a MongoDB', this.testMongoConnection.bind(this));
      const inferenceReady = await this.runStep('2. Llamada a ' + this.getProviderLabel() + ' y JSON válido', this.testInferenceCompletion.bind(this));

      if (mongoReady && inferenceReady) {
        await this.runStep('3. Debate real BTC-USD del Crypto Desk', this.testCryptoDeskDebate.bind(this));
        await this.runStep('4. Trade vinculado por sessionId y deskName', this.testTradeLink.bind(this));
        await this.runStep('5. Recalculo de Fund Leaderboard', this.testLeaderboard.bind(this));
        await this.runStep('6. Endpoints HTTP, leaderboard y Decision Integrity Lab', this.testHttpEndpoints.bind(this));
      } else {
        this.skipStep('3. Debate real BTC-USD del Crypto Desk', 'Requiere MongoDB y el proveedor de inferencia operativo.');
        this.skipStep('4. Trade vinculado por sessionId y deskName', 'Requiere un debate completado.');
        this.skipStep('5. Recalculo de Fund Leaderboard', 'Requiere MongoDB y el proveedor de inferencia operativo.');
        this.skipStep('6. Endpoints HTTP, leaderboard y Decision Integrity Lab', 'Requiere que el servidor pueda iniciar.');
      }
    } finally {
      await this.cleanup();
      this.printSummary();
    }

    if (this.failed > 0) {
      process.exitCode = 1;
    }
  }

  async runStep(name, action) {
    Logger.info('SMOKE TEST · Inicio: ' + name);

    try {
      await action();
      this.passed += 1;
      Logger.info('SMOKE TEST · PASS: ' + name);
      return true;
    } catch (error) {
      this.failed += 1;
      if (!this.firstFailure) {
        this.firstFailure = name + ' — ' + this.getErrorMessage(error);
      }
      Logger.error('SMOKE TEST · FAIL: ' + name, error);
      return false;
    }
  }

  skipStep(name, reason) {
    this.skipped += 1;
    Logger.warn('SMOKE TEST · SKIP: ' + name, reason);
  }

  async testMongoConnection() {
    assert.ok(this.mongoUri, 'Falta MONGODB_URI o SMOKE_TEST_MONGODB_URI.');
    assert.ok(this.isIsolatedTestDatabase(this.mongoUri), 'Por seguridad, la base de datos del smoke test debe incluir "smoke" o "test" en su nombre.');
    await mongoose.connect(this.mongoUri);
    const result = await mongoose.connection.db.admin().ping();
    assert.strictEqual(result.ok, 1, 'MongoDB no devolvió un ping exitoso.');
    await this.clearTestCollections();
    this.databasePrepared = true;
    Logger.info('SMOKE TEST · Base de datos aislada preparada', { database: this.getDatabaseName(this.mongoUri) });
  }

  async testInferenceCompletion() {
    if (this.inferenceMode === 'groq') {
      assert.ok(process.env.GROQ_API_KEY, 'Falta GROQ_API_KEY.');
    }
    const service = new OpenAIService(this.inferenceMode);
    const response = await service.getCompletion(
      'Responde exclusivamente con un objeto JSON válido que tenga la clave status.',
      'Devuelve {"status":"ok"}.'
    );

    assert.ok(response && typeof response === 'object' && !Array.isArray(response), 'El proveedor de inferencia no devolvió un objeto JSON parseable.');
    if (this.inferenceMode === 'auto') {
      assert.ok(['groq', 'local'].indexOf(service.getLastProvider()) !== -1, 'El modo automático no informó un proveedor válido.');
    } else {
      assert.strictEqual(service.getLastProvider(), this.inferenceMode, 'El smoke test no usó el proveedor solicitado.');
    }
  }

  async testCryptoDeskDebate() {
    this.loadDesks();
    this.cryptoDesk = this.findDesk('Crypto Desk');
    assert.ok(this.cryptoDesk, 'No existe Crypto Desk.');

    this.cycleResult = await this.cryptoDesk.getOrchestrator().runDebateCycle('BTC-USD');
    assert.ok(this.cycleResult && this.cycleResult.sessionId, 'El ciclo no devolvió sessionId.');

    const debateLog = await DebateLog.findOne({ sessionId: this.cycleResult.sessionId });
    assert.ok(debateLog, 'No se persistió DebateLog.');
    assert.ok(debateLog.round1.length > 0, 'DebateLog.round1 está vacío.');
    assert.ok(debateLog.round2.length > 0, 'DebateLog.round2 está vacío.');
    assert.ok(debateLog.chairmanVerdict && debateLog.chairmanVerdict.finalDecision, 'Falta chairmanVerdict.');
    assert.ok(debateLog.marketData && Number.isFinite(debateLog.marketData.price), 'Falta el snapshot de mercado usado para el debate.');
    assert.ok(debateLog.auditReceipt && debateLog.auditReceipt.receiptHash, 'El debate no generó un recibo de evidencia.');
  }

  async testTradeLink() {
    assert.ok(this.cycleResult && this.cycleResult.sessionId, 'El paso 3 debe completarse antes de comprobar el trade.');
    const trade = await Trade.findOne({ sessionId: this.cycleResult.sessionId });

    if (this.cycleResult.action === 'open_position') {
      assert.ok(trade, 'La decisión open_position no creó Trade.');
      assert.strictEqual(trade.deskName, 'Crypto Desk', 'Trade.deskName no corresponde a Crypto Desk.');
      assert.strictEqual(String(trade.debateLogId), String(this.cycleResult.debateLog._id), 'Trade no está vinculado al DebateLog correcto.');
      assert.ok(trade.stopLossPrice < trade.entryPrice, 'El Trade no recibió un stop-loss válido.');
      assert.ok(trade.takeProfitPrice > trade.entryPrice, 'El Trade no recibió un take-profit válido.');
      assert.ok(this.cycleResult.debateLog.portfolioRisk && this.cycleResult.debateLog.portfolioRisk.allowed, 'El DebateLog no registró la aprobación de riesgo de cartera.');
    } else {
      assert.strictEqual(trade, null, 'Se creó un Trade a pesar de una decisión no operativa.');
    }
  }

  async testLeaderboard() {
    this.loadDesks();
    const service = new FundLeaderboardService(this.desks);
    const leaderboard = await service.recalculateLeaderboard();
    assert.strictEqual(leaderboard.length, 3, 'El leaderboard debe incluir exactamente 3 desks.');

    for (let index = 0; index < leaderboard.length; index += 1) {
      assert.ok(leaderboard[index].deskName, 'El leaderboard contiene un desk sin nombre.');
      assert.strictEqual(typeof leaderboard[index].currentCapital, 'number', 'El capital actual debe ser numérico.');
    }
  }

  async testHttpEndpoints() {
    assert.strictEqual(typeof fetch, 'function', 'Se requiere Node.js 18 o superior para fetch nativo.');
    await this.startServer();
    const healthResponse = await fetch(this.getUrl('/health'));
    const readinessResponse = await fetch(this.getUrl('/ready'));
    const leaderboardResponse = await fetch(this.getUrl('/api/leaderboard'));
    const integrityResponse = await fetch(this.getUrl('/api/analytics/decision-integrity'));
    const evidenceResponse = await fetch(this.getUrl('/api/audit/receipts'));
    const unauthenticatedResponse = await fetch(this.getUrl('/api/debate/run'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticker: 'BTC-USD' })
    });
    const authenticatedValidationResponse = await fetch(this.getUrl('/api/debate/run'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': this.adminApiKey },
      body: JSON.stringify({ ticker: 'INVALID TICKER' })
    });
    const invalidDeskResponse = await fetch(this.getUrl('/api/debate/run'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': this.adminApiKey },
      body: JSON.stringify({ ticker: 'BTC-USD', deskName: 'Desk inexistente' })
    });

    assert.strictEqual(healthResponse.status, 200, 'GET /health no devolvió HTTP 200.');
    assert.strictEqual(readinessResponse.status, 200, 'GET /ready no devolvió HTTP 200.');
    assert.strictEqual(leaderboardResponse.status, 200, 'GET /api/leaderboard no devolvió HTTP 200.');
    assert.strictEqual(integrityResponse.status, 200, 'GET /api/analytics/decision-integrity no devolvió HTTP 200.');
    assert.strictEqual(evidenceResponse.status, 200, 'GET /api/audit/receipts no devolvió HTTP 200.');
    assert.strictEqual(unauthenticatedResponse.status, 401, 'La operación administrativa sin clave no devolvió HTTP 401.');
    assert.strictEqual(authenticatedValidationResponse.status, 400, 'La validación de ticker autenticada no devolvió HTTP 400.');
    assert.strictEqual(invalidDeskResponse.status, 400, 'Un desk inexistente no devolvió HTTP 400.');

    const integrity = await integrityResponse.json();
    const evidence = await evidenceResponse.json();
    assert.ok(integrity && integrity.latest, 'La auditoría no devolvió el último debate.');
    assert.strictEqual(integrity.latest.sessionId, this.cycleResult.sessionId, 'La auditoría no está vinculada al debate del smoke test.');
    assert.ok(Array.isArray(integrity.latest.counterfactuals) && integrity.latest.counterfactuals.length > 0, 'La auditoría no generó escenarios contrafactuales.');
    assert.ok(evidence && evidence.latest, 'El Proof Ledger no devolvió el último recibo.');
    assert.strictEqual(evidence.latest.sessionId, this.cycleResult.sessionId, 'El recibo de evidencia no está vinculado al debate del smoke test.');
    assert.ok(evidence.latest.receipt && evidence.latest.receipt.receiptHash, 'El endpoint público no devolvió la huella del recibo.');
    assert.ok(['verified', 'digest_matches'].indexOf(evidence.latest.verificationState) !== -1, 'El recibo del smoke test no pasó la comprobación criptográfica.');
  }

  loadDesks() {
    if (!this.desks) {
      const previousMode = process.env.INFERENCE_MODE;
      const previousJuryMode = process.env.JURY_MODE;

      process.env.INFERENCE_MODE = this.inferenceMode;
      process.env.JURY_MODE = 'false';
      try {
        this.desks = require('../config/desks');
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
  }

  findDesk(name) {
    for (let index = 0; index < this.desks.length; index += 1) {
      if (this.desks[index].name === name) {
        return this.desks[index];
      }
    }

    return null;
  }

  async startServer() {
    if (this.serverProcess) {
      return;
    }

    const environment = Object.assign({}, process.env, {
      PORT: String(this.port),
      NODE_ENV: 'test',
      ADMIN_API_KEY: this.adminApiKey,
      MONGODB_URI: this.mongoUri,
      INFERENCE_MODE: this.inferenceMode,
      JURY_MODE: 'false',
      SCHEDULER_ENABLED: 'false'
    });
    this.serverProcess = childProcess.spawn(process.execPath, ['src/app.js'], {
      cwd: process.cwd(),
      env: environment,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    const smokeTest = this;

    this.serverProcess.on('exit', function(code, signal) {
      if (code !== 0 && code !== null) {
        smokeTest.serverExitError = new Error('El servidor terminó con código ' + code + ': ' + smokeTest.serverErrorOutput.trim());
      } else if (signal) {
        smokeTest.serverExitError = new Error('El servidor terminó por señal ' + signal + '.');
      }
    });
    this.serverProcess.stderr.on('data', function(chunk) {
      smokeTest.serverErrorOutput = (smokeTest.serverErrorOutput + chunk.toString()).slice(-2000);
    });

    await this.waitForHealth();
  }

  async waitForHealth() {
    const startedAt = Date.now();
    let lastError = null;

    while (Date.now() - startedAt < this.timeoutMs) {
      if (this.serverExitError) {
        throw this.serverExitError;
      }

      try {
        const response = await fetch(this.getUrl('/health'));
        if (response.status === 200) {
          return;
        }
        lastError = new Error('GET /health respondió HTTP ' + response.status + '.');
      } catch (error) {
        lastError = error;
      }

      await this.wait(500);
    }

    throw new Error('El servidor no estuvo listo en ' + this.timeoutMs + ' ms: ' + this.getErrorMessage(lastError));
  }

  getUrl(path) {
    return 'http://127.0.0.1:' + this.port + path;
  }

  getInferenceMode() {
    if (OpenAIService.isZeroCostModeEnabled()) {
      return 'local';
    }

    for (let index = 0; index < process.argv.length; index += 1) {
      if (process.argv[index] === '--provider=local' || process.argv[index] === '--local') {
        return 'local';
      }
      if (process.argv[index] === '--provider=groq' || process.argv[index] === '--groq') {
        return 'groq';
      }
      if (process.argv[index] === '--provider=auto' || process.argv[index] === '--auto') {
        return 'auto';
      }
    }

    return 'groq';
  }

  getProviderLabel() {
    if (this.inferenceMode === 'groq') {
      return 'Groq real';
    }

    return this.inferenceMode === 'local' ? 'respaldo local determinista' : 'modo automático Groq/local';
  }

  wait(milliseconds) {
    return new Promise(function(resolve) {
      setTimeout(resolve, milliseconds);
    });
  }

  waitForProcessExit(processToStop, timeoutMs) {
    return new Promise(function(resolve) {
      const timeout = setTimeout(function() {
        resolve();
      }, timeoutMs);
      processToStop.once('exit', function() {
        clearTimeout(timeout);
        resolve();
      });
    });
  }

  getErrorMessage(error) {
    return error && error.message ? error.message : String(error);
  }

  async cleanup() {
    try {
      if (this.serverProcess && !this.serverProcess.killed) {
        const processToStop = this.serverProcess;
        const exitPromise = this.waitForProcessExit(processToStop, 5000);
        processToStop.kill();
        await exitPromise;
      }
    } catch (error) {
      this.registerCleanupFailure('No se pudo detener el servidor temporal.', error);
    }

    this.serverProcess = null;

    try {
      if (this.databasePrepared && mongoose.connection.readyState === 1) {
        await this.clearTestCollections();
      }
    } catch (error) {
      this.registerCleanupFailure('No se pudo limpiar la base aislada del smoke test.', error);
    }

    try {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    } catch (error) {
      this.registerCleanupFailure('No se pudo cerrar la conexión MongoDB del smoke test.', error);
    }
  }

  printSummary() {
    Logger.info('SMOKE TEST · RESUMEN', {
      passed: this.passed,
      failed: this.failed,
      skipped: this.skipped,
      firstFailure: this.firstFailure || 'Ninguno'
    });
  }

  resolveMongoUri() {
    const explicitUri = typeof process.env.SMOKE_TEST_MONGODB_URI === 'string' ? process.env.SMOKE_TEST_MONGODB_URI.trim() : '';
    const sourceUri = explicitUri || (typeof process.env.MONGODB_URI === 'string' ? process.env.MONGODB_URI.trim() : '');

    if (!sourceUri) {
      return '';
    }

    return explicitUri || this.deriveSmokeDatabaseUri(sourceUri);
  }

  deriveSmokeDatabaseUri(sourceUri) {
    const protocolIndex = sourceUri.indexOf('://');
    const queryIndex = sourceUri.indexOf('?');
    const connectionPart = queryIndex === -1 ? sourceUri : sourceUri.slice(0, queryIndex);
    const queryPart = queryIndex === -1 ? '' : sourceUri.slice(queryIndex);

    if (protocolIndex === -1) {
      return '';
    }

    const pathIndex = connectionPart.indexOf('/', protocolIndex + 3);
    if (pathIndex === -1) {
      return connectionPart + '/the_committee_smoke' + queryPart;
    }

    const databaseName = connectionPart.slice(pathIndex + 1);
    const sanitizedName = databaseName ? databaseName.replace(/[^A-Za-z0-9_-]/g, '_') : 'the_committee';
    return connectionPart.slice(0, pathIndex + 1) + sanitizedName + '_smoke' + queryPart;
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

  async clearTestCollections() {
    const models = [Trade, DebateLog, DeskPerformance, AgentWeight];

    for (let index = 0; index < models.length; index += 1) {
      await models[index].deleteMany({});
    }
  }

  registerCleanupFailure(message, error) {
    this.failed += 1;
    if (!this.firstFailure) {
      this.firstFailure = message + ' — ' + this.getErrorMessage(error);
    }
    Logger.error('SMOKE TEST · ' + message, error);
  }
}

const smokeTest = new SmokeTest();

smokeTest.run().catch(function(error) {
  Logger.error('SMOKE TEST · Error no controlado', error);
  process.exitCode = 1;
});
