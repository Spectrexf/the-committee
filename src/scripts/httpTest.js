require('dotenv').config();

const assert = require('assert');
const childProcess = require('child_process');
const mongoose = require('mongoose');
const Logger = require('../utils/Logger');
const Trade = require('../models/Trade');
const DebateLog = require('../models/DebateLog');
const AgentWeight = require('../models/AgentWeight');
const DeskPerformance = require('../models/DeskPerformance');

class HttpIntegrationTest {
  constructor() {
    this.passed = 0;
    this.failed = 0;
    this.skipped = 0;
    this.firstFailure = null;
    this.serverProcess = null;
    this.serverExitError = null;
    this.serverOutput = '';
    this.isStopping = false;
    this.databasePrepared = false;
    this.port = this.getPort(process.env.HTTP_TEST_PORT);
    this.timeoutMs = this.getPositiveInteger(process.env.HTTP_TEST_TIMEOUT_MS, 30000, 120000);
    this.adminApiKey = 'http-test-admin-key-012345678901234567890123456789';
    this.mongoUri = this.resolveMongoUri();
  }

  async run() {
    try {
      const databaseReady = await this.runStep('1. Base MongoDB aislada para HTTP', this.prepareDatabase.bind(this));

      if (databaseReady) {
        const applicationReady = await this.runStep('2. Arranque real sin scheduler ni inferencia', this.startApplication.bind(this));

        if (applicationReady) {
          await this.runStep('3. Health, readiness, API pública y protección administrativa', this.testEndpoints.bind(this));
        } else {
          this.skipStep('3. Health, readiness, API pública y protección administrativa', 'El servidor no pudo iniciar.');
        }
      } else {
        this.skipStep('2. Arranque real sin scheduler ni inferencia', 'No fue posible preparar MongoDB.');
        this.skipStep('3. Health, readiness, API pública y protección administrativa', 'No fue posible preparar MongoDB.');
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
    Logger.info('HTTP TEST · Inicio: ' + name);

    try {
      await action();
      this.passed += 1;
      Logger.info('HTTP TEST · PASS: ' + name);
      return true;
    } catch (error) {
      this.failed += 1;
      if (!this.firstFailure) {
        this.firstFailure = name + ' — ' + this.getErrorMessage(error);
      }
      Logger.error('HTTP TEST · FAIL: ' + name, error);
      return false;
    }
  }

  skipStep(name, reason) {
    this.skipped += 1;
    Logger.warn('HTTP TEST · SKIP: ' + name, reason);
  }

  async prepareDatabase() {
    assert.ok(this.mongoUri, 'Falta MONGODB_URI o HTTP_TEST_MONGODB_URI.');
    assert.ok(this.isIsolatedTestDatabase(this.mongoUri), 'Por seguridad, la base HTTP de prueba debe incluir "test" o "smoke" en su nombre.');
    await this.connectDatabase();
    const result = await mongoose.connection.db.admin().ping();
    assert.strictEqual(result.ok, 1, 'MongoDB no devolvió un ping exitoso.');
    await this.clearCollections();
    await mongoose.disconnect();
    this.databasePrepared = true;
  }

  async startApplication() {
    await this.startServer();
  }

  async testEndpoints() {
    assert.strictEqual(typeof fetch, 'function', 'Se requiere Node.js 18 o superior para fetch nativo.');
    const healthResponse = await fetch(this.getUrl('/health'));
    const readinessResponse = await fetch(this.getUrl('/ready'));
    const statusResponse = await fetch(this.getUrl('/api/status'));
    const leaderboardResponse = await fetch(this.getUrl('/api/leaderboard'));
    const analyticsResponse = await fetch(this.getUrl('/api/analytics/overview'));
    const integrityResponse = await fetch(this.getUrl('/api/analytics/decision-integrity'));
    const fingerprintsResponse = await fetch(this.getUrl('/api/models/fingerprints'));
    const evidenceResponse = await fetch(this.getUrl('/api/audit/receipts'));
    const dashboardResponse = await fetch(this.getUrl('/'));
    const chartFallbackResponse = await fetch(this.getUrl('/vendor/chart.js/chart.umd.js'));
    const latestDebateResponse = await fetch(this.getUrl('/api/debate/latest'));
    const missingRouteResponse = await fetch(this.getUrl('/api/ruta-inexistente'));
    const unauthenticatedResponse = await fetch(this.getUrl('/api/debate/run'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticker: 'BTC-USD' })
    });
    const invalidTickerResponse = await fetch(this.getUrl('/api/debate/run'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': this.adminApiKey },
      body: JSON.stringify({ ticker: 'BTC USD' })
    });
    const health = await healthResponse.json();
    const readiness = await readinessResponse.json();
    const status = await statusResponse.json();
    const leaderboard = await leaderboardResponse.json();
    const analytics = await analyticsResponse.json();
    const integrity = await integrityResponse.json();
    const fingerprints = await fingerprintsResponse.json();
    const evidence = await evidenceResponse.json();
    const dashboard = await dashboardResponse.text();

    assert.strictEqual(healthResponse.status, 200, 'GET /health no devolvió HTTP 200.');
    assert.strictEqual(health.status, 'ok', 'GET /health no devolvió estado ok.');
    assert.strictEqual(readinessResponse.status, 200, 'GET /ready no devolvió HTTP 200.');
    assert.strictEqual(readiness.status, 'ready', 'GET /ready no devolvió estado ready.');
    assert.strictEqual(statusResponse.status, 200, 'GET /api/status no devolvió HTTP 200.');
    assert.strictEqual(status.status, 'operational', 'GET /api/status no devolvió estado operational.');
    assert.strictEqual(status.database, 'connected', 'GET /api/status no informó MongoDB conectado.');
    assert.ok(Array.isArray(status.desks) && status.desks.length === 3, 'GET /api/status no devolvió los tres desks.');
    assert.strictEqual(typeof status.zeroCostMode, 'boolean', 'GET /api/status no informa el bloqueo de coste cero.');
    assert.strictEqual(status.remoteInferenceAllowed, !status.zeroCostMode, 'GET /api/status informa permisos remotos inconsistentes.');
    assert.ok(status.inferenceReadiness && typeof status.inferenceReadiness === 'object', 'GET /api/status no informa la preparación de inferencia.');
    assert.strictEqual(status.inferenceReadiness.effectiveInferenceMode, status.inferenceMode, 'GET /api/status informa un modo de inferencia incoherente.');
    assert.ok(Array.isArray(status.inferenceReadiness.providers), 'GET /api/status no enumera la procedencia de proveedores esperada.');
    assert.strictEqual(typeof status.demoSafeMode, 'boolean', 'GET /api/status no informa el modo seguro de demostración.');
    assert.strictEqual(leaderboardResponse.status, 200, 'GET /api/leaderboard no devolvió HTTP 200.');
    assert.strictEqual(analyticsResponse.status, 200, 'GET /api/analytics/overview no devolvió HTTP 200.');
    assert.strictEqual(integrityResponse.status, 200, 'GET /api/analytics/decision-integrity no devolvió HTTP 200.');
    assert.strictEqual(fingerprintsResponse.status, 200, 'GET /api/models/fingerprints no devolvió HTTP 200.');
    assert.strictEqual(evidenceResponse.status, 200, 'GET /api/audit/receipts no devolvió HTTP 200.');
    assert.ok((leaderboardResponse.headers.get('cache-control') || '').indexOf('no-store') !== -1, 'La API pública debe desactivar la caché.');
    assert.ok((dashboardResponse.headers.get('content-security-policy') || '').indexOf("frame-ancestors 'none'") !== -1, 'El dashboard no incluye la política CSP esperada.');
    assert.ok((dashboardResponse.headers.get('cache-control') || '').indexOf('no-cache') !== -1, 'El HTML del dashboard debe evitar caché obsoleta.');
    assert.strictEqual(dashboardResponse.status, 200, 'GET / no devolvió HTTP 200.');
    assert.ok(dashboard.indexOf('id="leaderboard-section"') !== -1, 'El dashboard no contiene la sección Fund Leaderboard.');
    assert.ok(dashboard.indexOf('id="analytics-section"') !== -1, 'El dashboard no contiene la sección de analítica.');
    assert.ok(dashboard.indexOf('id="models-section"') !== -1, 'El dashboard no contiene la sección de modelos.');
    assert.ok(dashboard.indexOf('id="integrity-section"') !== -1, 'El dashboard no contiene el laboratorio de integridad de decisiones.');
    assert.ok(dashboard.indexOf('id="evidence-section"') !== -1, 'El dashboard no contiene el Proof Ledger.');
    assert.ok(dashboard.indexOf('id="refresh-button"') !== -1, 'El dashboard no contiene la actualización manual.');
    assert.ok(dashboard.indexOf('id="language-selector"') !== -1, 'El dashboard no contiene el selector de idioma.');
    assert.ok(dashboard.indexOf('/i18n.js') !== -1, 'El dashboard no carga el servicio de internacionalización.');
    assert.ok(dashboard.indexOf('desk-filter') !== -1, 'El dashboard no contiene el filtro de desk.');
    assert.ok(dashboard.indexOf('agreement-summary') !== -1, 'El dashboard no contiene el resumen de acuerdo entre modelos.');
    assert.strictEqual(chartFallbackResponse.status, 200, 'El respaldo local de Chart.js no devolvió HTTP 200.');
    assert.ok((chartFallbackResponse.headers.get('content-type') || '').indexOf('javascript') !== -1, 'El respaldo local de Chart.js no se sirvió como JavaScript.');
    assert.strictEqual(latestDebateResponse.status, 404, 'Sin debates, GET /api/debate/latest debe devolver HTTP 404.');
    assert.strictEqual(missingRouteResponse.status, 404, 'Una ruta API inexistente debe devolver HTTP 404.');
    assert.strictEqual(unauthenticatedResponse.status, 401, 'Una operación administrativa sin clave debe devolver HTTP 401.');
    assert.strictEqual(invalidTickerResponse.status, 400, 'Un ticker inválido autenticado debe devolver HTTP 400 antes de llamar a inferencia.');
    assert.ok(Array.isArray(leaderboard), 'El leaderboard debe devolver un array.');
    assert.ok(analytics && Array.isArray(analytics.desks), 'La analítica no devolvió desks.');
    assert.ok(integrity && Array.isArray(integrity.history), 'La auditoría de decisiones no devolvió historial.');
    assert.ok(fingerprints && Array.isArray(fingerprints.providers), 'Los fingerprints no devolvieron proveedores.');
    assert.ok(evidence && Array.isArray(evidence.receipts), 'El Proof Ledger no devolvió recibos.');
    assert.ok(status.auditReceipts && typeof status.auditReceipts.enabled === 'boolean', 'El estado público no informa la capacidad de firma de recibos.');
    assert.strictEqual(leaderboard.length, 3, 'El leaderboard inicial debe incluir los tres desks.');
    assert.strictEqual(analytics.desks.length, 3, 'La analítica inicial debe incluir los tres desks.');
    this.assertDeskNames(leaderboard);
  }

  assertDeskNames(leaderboard) {
    const expectedNames = ['Crypto Desk', 'Commodities Desk', 'Macro Desk'];

    for (let expectedIndex = 0; expectedIndex < expectedNames.length; expectedIndex += 1) {
      let found = false;
      for (let deskIndex = 0; deskIndex < leaderboard.length; deskIndex += 1) {
        if (leaderboard[deskIndex].deskName === expectedNames[expectedIndex]) {
          found = true;
          break;
        }
      }
      assert.strictEqual(found, true, 'Falta ' + expectedNames[expectedIndex] + ' en el leaderboard inicial.');
    }
  }

  async startServer() {
    const httpTest = this;
    const environment = Object.assign({}, process.env, {
      PORT: String(this.port),
      NODE_ENV: 'production',
      ADMIN_API_KEY: this.adminApiKey,
      GROQ_API_KEY: 'gsk_http_integration_test_no_network_calls',
      MONGODB_URI: this.mongoUri,
      JURY_MODE: 'false',
      SCHEDULER_ENABLED: 'false'
    });

    this.serverProcess = childProcess.spawn(process.execPath, ['src/app.js'], {
      cwd: process.cwd(),
      env: environment,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    this.serverProcess.stdout.on('data', function(chunk) {
      httpTest.appendServerOutput(chunk);
    });
    this.serverProcess.stderr.on('data', function(chunk) {
      httpTest.appendServerOutput(chunk);
    });
    this.serverProcess.on('exit', function(code, signal) {
      if (!httpTest.isStopping) {
        httpTest.serverExitError = new Error('El servidor de prueba terminó inesperadamente con código ' + code + (signal ? ' y señal ' + signal : '') + ': ' + httpTest.serverOutput.trim());
      }
    });

    await this.waitForHealth();
  }

  appendServerOutput(chunk) {
    this.serverOutput = (this.serverOutput + String(chunk)).slice(-3000);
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

      await this.wait(300);
    }

    throw new Error('El servidor no estuvo listo en ' + this.timeoutMs + ' ms: ' + this.getErrorMessage(lastError));
  }

  async cleanup() {
    await this.stopServer();

    try {
      if (this.databasePrepared) {
        await this.connectDatabase();
        await this.clearCollections();
      }
    } catch (error) {
      this.registerCleanupFailure('No se pudo limpiar la base aislada de HTTP.', error);
    }

    try {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    } catch (error) {
      this.registerCleanupFailure('No se pudo cerrar MongoDB al finalizar HTTP TEST.', error);
    }
  }

  async stopServer() {
    if (!this.serverProcess || this.serverProcess.exitCode !== null) {
      return;
    }

    this.isStopping = true;
    const processToStop = this.serverProcess;
    const gracefulExit = this.waitForProcessExit(processToStop, 5000);
    processToStop.kill();
    await gracefulExit;

    if (processToStop.exitCode === null) {
      const forcedExit = this.waitForProcessExit(processToStop, 2000);
      processToStop.kill('SIGKILL');
      await forcedExit;
    }
  }

  waitForProcessExit(processToStop, timeoutMs) {
    return new Promise(function(resolve) {
      let completed = false;
      const finish = function() {
        if (completed) {
          return;
        }
        completed = true;
        clearTimeout(timeout);
        resolve();
      };
      const timeout = setTimeout(finish, timeoutMs);

      if (processToStop.exitCode !== null) {
        finish();
        return;
      }

      processToStop.once('exit', finish);
    });
  }

  async connectDatabase() {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(this.mongoUri);
    }
  }

  async clearCollections() {
    const models = [Trade, DebateLog, AgentWeight, DeskPerformance];

    for (let index = 0; index < models.length; index += 1) {
      await models[index].deleteMany({});
    }
  }

  getUrl(path) {
    return 'http://127.0.0.1:' + this.port + path;
  }

  wait(milliseconds) {
    return new Promise(function(resolve) {
      setTimeout(resolve, milliseconds);
    });
  }

  resolveMongoUri() {
    const explicitUri = typeof process.env.HTTP_TEST_MONGODB_URI === 'string' ? process.env.HTTP_TEST_MONGODB_URI.trim() : '';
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
      return connectionPart + '/the_committee_http_test' + queryPart;
    }

    const databaseName = connectionPart.slice(pathIndex + 1);
    const sanitizedName = databaseName ? databaseName.replace(/[^A-Za-z0-9_-]/g, '_') : 'the_committee';
    return connectionPart.slice(0, pathIndex + 1) + sanitizedName + '_http_test' + queryPart;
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

  getPort(value) {
    const parsedValue = Number(value);

    if (Number.isInteger(parsedValue) && parsedValue >= 1024 && parsedValue <= 65535) {
      return parsedValue;
    }

    return 3200;
  }

  getPositiveInteger(value, fallback, maximum) {
    const parsedValue = Number(value);

    if (Number.isInteger(parsedValue) && parsedValue > 0 && parsedValue <= maximum) {
      return parsedValue;
    }

    return fallback;
  }

  getErrorMessage(error) {
    return error && error.message ? error.message : String(error);
  }

  registerCleanupFailure(message, error) {
    this.failed += 1;
    if (!this.firstFailure) {
      this.firstFailure = message + ' — ' + this.getErrorMessage(error);
    }
    Logger.error('HTTP TEST · ' + message, error);
  }

  printSummary() {
    Logger.info('HTTP TEST · RESUMEN', {
      passed: this.passed,
      failed: this.failed,
      skipped: this.skipped,
      firstFailure: this.firstFailure || 'Ninguno'
    });
  }
}

const httpTest = new HttpIntegrationTest();

httpTest.run().catch(function(error) {
  Logger.error('HTTP TEST · Error no controlado', error);
  process.exitCode = 1;
});
