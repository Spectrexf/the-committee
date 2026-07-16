require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const QuantAgent = require('./agents/QuantAgent');
const RiskManagerAgent = require('./agents/RiskManagerAgent');
const MacroAgent = require('./agents/MacroAgent');
const SentimentAgent = require('./agents/SentimentAgent');
const ContrarianAgent = require('./agents/ContrarianAgent');
const ChairmanAgent = require('./agents/ChairmanAgent');
const AgentWeight = require('./models/AgentWeight');
const Trade = require('./models/Trade');
const DebateLog = require('./models/DebateLog');
const DeskPerformance = require('./models/DeskPerformance');
const CommitteeOrchestrator = require('./orchestrator/CommitteeOrchestrator');
const SelfCorrectionEngine = require('./services/SelfCorrectionEngine');
const DebateController = require('./controllers/DebateController');
const DebateRoutes = require('./routes/debateRoutes');
const SchedulerService = require('./services/SchedulerService');
const FundLeaderboardService = require('./services/FundLeaderboardService');
const AnalyticsService = require('./services/AnalyticsService');
const ModelFingerprintService = require('./services/ModelFingerprintService');
const DecisionIntegrityService = require('./services/DecisionIntegrityService');
const DecisionEvidenceService = require('./services/DecisionEvidenceService');
const OpenAIService = require('./services/OpenAIService');
const Logger = require('./utils/Logger');
const desks = require('./config/desks');
const LeaderboardController = require('./controllers/LeaderboardController');
const LeaderboardRoutes = require('./routes/leaderboardRoutes');
const AnalyticsController = require('./controllers/AnalyticsController');
const AnalyticsRoutes = require('./routes/analyticsRoutes');
const EvidenceController = require('./controllers/EvidenceController');
const EvidenceRoutes = require('./routes/evidenceRoutes');
const AdminAuthMiddleware = require('./middleware/AdminAuthMiddleware');
const RateLimitMiddleware = require('./middleware/RateLimitMiddleware');
const http = require('http');

class Application {
  constructor() {
    this.app = express();
    this.agents = [new QuantAgent(), new RiskManagerAgent(), new MacroAgent(), new SentimentAgent(), new ContrarianAgent()];
    this.desks = desks;
    this.chairman = new ChairmanAgent();
    this.server = null;
    this.scheduler = null;
    this.routesConfigured = false;
    this.getPublicStatus = this.getPublicStatus.bind(this);
    this.configureMiddleware();
  }

  configureMiddleware() {
    this.app.set('trust proxy', process.env.TRUST_PROXY === 'true');
    this.app.disable('x-powered-by');
    this.app.use(this.setSecurityHeaders);
    this.app.use(express.json({ limit: '100kb' }));
    this.app.use('/vendor/chart.js', express.static(path.join(__dirname, '..', 'node_modules', 'chart.js', 'dist'), {
      maxAge: '7d',
      etag: true,
      immutable: true
    }));
    this.app.use(express.static(path.join(__dirname, '..', 'public'), {
      maxAge: '1h',
      etag: true,
      setHeaders: function(response, filePath) {
        const extension = path.extname(filePath).toLowerCase();

        if (extension === '.html' || extension === '.js' || extension === '.css') {
          response.set('Cache-Control', 'no-cache, max-age=0');
        }
      }
    }));
    this.app.use('/api', this.disableApiCaching);
  }

  setSecurityHeaders(request, response, next) {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('X-Frame-Options', 'DENY');
    response.set('Referrer-Policy', 'no-referrer');
    response.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
    response.set('Cross-Origin-Opener-Policy', 'same-origin');
    response.set('Content-Security-Policy', "default-src 'self'; base-uri 'self'; connect-src 'self'; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:; object-src 'none'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'");
    return next();
  }

  disableApiCaching(request, response, next) {
    response.set('Cache-Control', 'no-store, max-age=0');
    return next();
  }

  async loadWeights() {
    const storedWeights = await AgentWeight.find();

    for (let agentIndex = 0; agentIndex < this.agents.length; agentIndex += 1) {
      for (let weightIndex = 0; weightIndex < storedWeights.length; weightIndex += 1) {
        if (this.agents[agentIndex].name === storedWeights[weightIndex].agentName) {
          this.applyStoredWeight(this.agents[agentIndex], storedWeights[weightIndex].weight);
        }
      }
    }

    for (let deskIndex = 0; deskIndex < this.desks.length; deskIndex += 1) {
      for (let agentIndex = 0; agentIndex < this.desks[deskIndex].agents.length; agentIndex += 1) {
        const agent = this.desks[deskIndex].agents[agentIndex];
        const weightKey = this.desks[deskIndex].name + ':' + agent.name;
        for (let weightIndex = 0; weightIndex < storedWeights.length; weightIndex += 1) {
          if (storedWeights[weightIndex].agentName === weightKey) {
            this.applyStoredWeight(agent, storedWeights[weightIndex].weight);
          }
        }
      }
    }
  }

  async initializeDatabaseModels() {
    const models = [Trade, DebateLog, AgentWeight, DeskPerformance];

    for (let index = 0; index < models.length; index += 1) {
      await models[index].init();
    }

    Logger.info('Índices de MongoDB verificados.');
  }

  configureRoutes() {
    if (this.routesConfigured) {
      return;
    }

    this.orchestrator = new CommitteeOrchestrator(this.agents, this.chairman);
    this.selfCorrectionEngine = new SelfCorrectionEngine(this.agents, null, this.desks);
    this.fundLeaderboardService = new FundLeaderboardService(this.desks);
    this.analyticsService = new AnalyticsService(this.desks);
    this.modelFingerprintService = new ModelFingerprintService();
    this.decisionIntegrityService = new DecisionIntegrityService();
    this.decisionEvidenceService = new DecisionEvidenceService();
    const controller = new DebateController(this.orchestrator, this.selfCorrectionEngine, this.agents, this.desks, this.fundLeaderboardService);
    const adminAuthMiddleware = new AdminAuthMiddleware();
    const adminRateLimitMiddleware = new RateLimitMiddleware(process.env.ADMIN_RATE_LIMIT_MAX, process.env.ADMIN_RATE_LIMIT_WINDOW_MS);
    const debateRoutes = new DebateRoutes(controller, adminAuthMiddleware, adminRateLimitMiddleware);
    const leaderboardController = new LeaderboardController(this.fundLeaderboardService);
    const leaderboardRoutes = new LeaderboardRoutes(leaderboardController);
    const analyticsController = new AnalyticsController(this.analyticsService, this.modelFingerprintService, this.decisionIntegrityService);
    const analyticsRoutes = new AnalyticsRoutes(analyticsController);
    const evidenceController = new EvidenceController(this.decisionEvidenceService);
    const evidenceRoutes = new EvidenceRoutes(evidenceController);

    this.app.use('/api', debateRoutes.getRouter());
    this.app.use('/api', leaderboardRoutes.getRouter());
    this.app.use('/api', analyticsRoutes.getRouter());
    this.app.use('/api', evidenceRoutes.getRouter());
    this.app.get('/api/status', this.getPublicStatus);
    this.app.get('/health', this.getHealth);
    this.app.get('/ready', this.getReadiness);
    this.app.use(this.handleNotFound);
    this.app.use(this.handleError);
    this.routesConfigured = true;
  }

  applyStoredWeight(agent, weight) {
    const numericWeight = Number(weight);
    const safeWeight = Number.isFinite(numericWeight) ? Math.max(0.2, Math.min(2.0, numericWeight)) : 1.0;

    if (safeWeight !== numericWeight) {
      Logger.warn('Se corrigió un peso persistido fuera de rango.', { agentName: agent.name, previousWeight: weight, correctedWeight: safeWeight });
    }

    agent.setWeight(safeWeight);
  }

  handleError(error, request, response, next) {
    if (response.headersSent) {
      return next(error);
    }

    const status = error instanceof SyntaxError && Object.prototype.hasOwnProperty.call(error, 'body') ? 400 : 500;
    Logger.error('Error HTTP no controlado', error);
    response.status(status).json({ error: status === 400 ? 'JSON inválido.' : 'Error interno del servidor.' });
  }

  handleNotFound(request, response) {
    if (request.path.indexOf('/api/') === 0) {
      return response.status(404).json({ error: 'Ruta de API no encontrada.' });
    }

    return response.status(404).send('Recurso no encontrado.');
  }

  getHealth(request, response) {
    response.status(200).json({ status: 'ok', service: 'the-committee', timestamp: new Date() });
  }

  getPublicStatus(request, response) {
    const databaseConnected = mongoose.connection.readyState === 1;
    const inferenceMode = this.getInferenceMode();
    const inferenceReadiness = OpenAIService.getPublicReadiness(this.getRequiredProviderNames());
    const deskNames = [];

    for (let index = 0; index < this.desks.length; index += 1) {
      deskNames.push(this.desks[index].name);
    }

    return response.status(databaseConnected ? 200 : 503).json({
      status: databaseConnected ? 'operational' : 'degraded',
      database: databaseConnected ? 'connected' : 'disconnected',
      inferenceMode: inferenceMode,
      zeroCostMode: OpenAIService.isZeroCostModeEnabled(),
      remoteInferenceAllowed: !OpenAIService.isZeroCostModeEnabled(),
      inferenceReadiness: inferenceReadiness,
      demoSafeMode: OpenAIService.isDemoSafeModeEnabled(),
      auditReceipts: this.decisionEvidenceService ? this.decisionEvidenceService.getSigningStatus() : { enabled: false, algorithm: 'SHA-256', keyId: null },
      schedulerEnabled: this.isSchedulerEnabled(),
      desks: deskNames,
      timestamp: new Date()
    });
  }

  async getReadiness(request, response) {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return response.status(503).json({ status: 'not_ready', database: 'disconnected' });
    }

    try {
      const result = await mongoose.connection.db.admin().ping();
      if (!result || result.ok !== 1) {
        return response.status(503).json({ status: 'not_ready', database: 'unresponsive' });
      }

      return response.status(200).json({ status: 'ready', database: 'connected' });
    } catch (error) {
      Logger.error('El ping de readiness a MongoDB falló', error);
      return response.status(503).json({ status: 'not_ready', database: 'unresponsive' });
    }
  }

  async start() {
    if (!process.env.MONGODB_URI) {
      throw new Error('Falta la variable de entorno MONGODB_URI.');
    }

    this.validateProductionConfiguration();
    this.validateJuryConfiguration();

    try {
      await mongoose.connect(process.env.MONGODB_URI, {
        maxPoolSize: this.getPositiveInteger(process.env.MONGODB_MAX_POOL_SIZE, 10, 100),
        serverSelectionTimeoutMS: this.getPositiveInteger(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS, 10000, 120000)
      });
      await this.initializeDatabaseModels();
      await this.loadWeights();
      this.configureRoutes();
      if (this.isSchedulerEnabled()) {
        this.scheduler = new SchedulerService(this.desks, this.selfCorrectionEngine, this.fundLeaderboardService);
        await this.scheduler.start();
      } else {
        await this.fundLeaderboardService.recalculateLeaderboard();
        Logger.info('Scheduler desactivado mediante SCHEDULER_ENABLED=false.');
      }
      await this.listen(this.getPort(process.env.PORT));
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async listen(port) {
    const application = this;

    await new Promise(function(resolve, reject) {
      const onError = function(error) {
        reject(error);
      };

      application.server = http.createServer(application.app);
      application.server.once('error', onError);
      application.server.listen(port, function() {
        application.server.removeListener('error', onError);
        resolve();
      });
    });
    Logger.info('The Committee escuchando en el puerto ' + port);
  }

  validateProductionConfiguration() {
    const adminKey = process.env.ADMIN_API_KEY || '';

    if (process.env.NODE_ENV === 'production' && (adminKey.length < 32 || adminKey.indexOf('replace_') === 0)) {
      throw new Error('Configura una ADMIN_API_KEY aleatoria de al menos 32 caracteres para producción.');
    }
  }

  validateJuryConfiguration() {
    if (!OpenAIService.isJuryModeEnabled()) {
      return;
    }

    const readiness = OpenAIService.getPublicReadiness(this.getRequiredProviderNames());

    if (!readiness.configurationReady) {
      throw new Error('JURY_MODE requires ZERO_COST_MODE=false, INFERENCE_MODE=auto, and credentials for every required provider. Missing: ' + (readiness.missingProviders.join(', ') || 'none') + '.');
    }
  }

  getRequiredProviderNames() {
    const providerNames = [];
    const participants = this.agents.slice();

    if (this.chairman) {
      participants.push(this.chairman);
    }

    for (let index = 0; index < participants.length; index += 1) {
      const participant = participants[index];
      const providerName = participant && typeof participant.getPreferredProvider === 'function' ? participant.getPreferredProvider() : '';

      if (typeof providerName === 'string' && providerName && providerNames.indexOf(providerName) === -1) {
        providerNames.push(providerName);
      }
    }

    return providerNames;
  }

  isSchedulerEnabled() {
    const configuredValue = typeof process.env.SCHEDULER_ENABLED === 'string' ? process.env.SCHEDULER_ENABLED.trim().toLowerCase() : '';

    return configuredValue !== 'false' && configuredValue !== '0' && configuredValue !== 'off';
  }

  getInferenceMode() {
    if (OpenAIService.isZeroCostModeEnabled()) {
      return 'local';
    }

    const configuredValue = typeof process.env.INFERENCE_MODE === 'string' ? process.env.INFERENCE_MODE.trim().toLowerCase() : '';

    if (configuredValue === 'local' || configuredValue === 'groq' || configuredValue === 'auto') {
      return configuredValue;
    }

    return 'auto';
  }

  getPositiveInteger(value, fallback, maximum) {
    const parsedValue = Number(value);

    if (Number.isInteger(parsedValue) && parsedValue > 0 && parsedValue <= maximum) {
      return parsedValue;
    }

    return fallback;
  }

  getPort(value) {
    const port = Number(value);

    if (Number.isInteger(port) && port >= 1 && port <= 65535) {
      return port;
    }

    return 3000;
  }

  async stop() {
    const application = this;

    if (this.scheduler) {
      this.scheduler.stop();
      this.scheduler = null;
    }

    if (this.server) {
      await new Promise(function(resolve, reject) {
        application.server.close(function(error) {
          if (error && error.code === 'ERR_SERVER_NOT_RUNNING') {
            return resolve();
          }
          if (error) {
            return reject(error);
          }
          return resolve();
        });
      });
      this.server = null;
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    Logger.info('The Committee detenido correctamente.');
  }
}

const application = new Application();

if (require.main === module) {
  application.start().then(function() {
    const shutdown = function(signal) {
      Logger.info('Señal ' + signal + ' recibida; cerrando The Committee.');
      application.stop().then(function() {
        process.exit(0);
      }).catch(function(error) {
        Logger.error('Error durante la parada ordenada', error);
        process.exit(1);
      });
    };

    process.once('SIGINT', function() {
      shutdown('SIGINT');
    });
    process.once('SIGTERM', function() {
      shutdown('SIGTERM');
    });
  }).catch(function(error) {
    Logger.error('No se pudo iniciar The Committee', error);
    process.exit(1);
  });
}

module.exports = Application;
