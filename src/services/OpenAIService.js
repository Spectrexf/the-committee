const OpenAI = require('openai');
const Logger = require('../utils/Logger');
const LocalInferenceService = require('./LocalInferenceService');
const InferenceProviderRegistry = require('./InferenceProviderRegistry');

class OpenAIService {
  static groqAuthenticationUnavailable = false;

  static groqUnavailableUntil = 0;

  static providerCircuitStates = {};

  static discoveredModels = {};

  static localFallbackLogged = false;

  static localFallbackLoggedProviders = {};

  static isEnabledEnvironmentValue(environmentName) {
    const configuredValue = typeof process.env[environmentName] === 'string' ? process.env[environmentName].trim().toLowerCase() : '';

    return configuredValue === 'true' || configuredValue === '1' || configuredValue === 'yes' || configuredValue === 'on';
  }

  static isZeroCostModeEnabled() {
    return OpenAIService.isEnabledEnvironmentValue('ZERO_COST_MODE');
  }

  static isJuryModeEnabled() {
    return OpenAIService.isEnabledEnvironmentValue('JURY_MODE');
  }

  static isDemoSafeModeEnabled() {
    return OpenAIService.isEnabledEnvironmentValue('DEMO_SAFE_MODE');
  }

  static getConfiguredInferenceMode() {
    const configuredValue = typeof process.env.INFERENCE_MODE === 'string' ? process.env.INFERENCE_MODE.trim().toLowerCase() : '';
    const validModes = ['auto', 'groq', 'local'];

    return validModes.indexOf(configuredValue) !== -1 ? configuredValue : 'auto';
  }

  static getPublicReadiness(providerNames) {
    const registry = new InferenceProviderRegistry();
    const requestedNames = Array.isArray(providerNames) ? providerNames : [];
    const uniqueProviderNames = [];
    const providers = [];
    const missingProviders = [];
    const zeroCostMode = OpenAIService.isZeroCostModeEnabled();
    const configuredInferenceMode = OpenAIService.getConfiguredInferenceMode();

    for (let index = 0; index < requestedNames.length; index += 1) {
      try {
        const providerName = registry.normalizeProviderName(requestedNames[index]);

        if (uniqueProviderNames.indexOf(providerName) === -1) {
          uniqueProviderNames.push(providerName);
        }
      } catch (error) {
        continue;
      }
    }

    for (let index = 0; index < uniqueProviderNames.length; index += 1) {
      const providerName = uniqueProviderNames[index];
      const provider = registry.getProvider(providerName);
      const configured = Boolean(registry.getConfiguredApiKey(providerName));
      const configuredModel = registry.getConfiguredModel(providerName);
      const model = configuredModel || (provider.discoverModel ? 'automatic-discovery' : 'missing');

      providers.push({
        provider: providerName,
        displayName: provider.displayName,
        configured: configured,
        model: model
      });

      if (!configured) {
        missingProviders.push(providerName);
      }
    }

    return {
      juryMode: OpenAIService.isJuryModeEnabled(),
      zeroCostMode: zeroCostMode,
      configuredInferenceMode: configuredInferenceMode,
      effectiveInferenceMode: zeroCostMode ? 'local' : configuredInferenceMode,
      remoteFallbackAllowed: !OpenAIService.isJuryModeEnabled(),
      expectedProviderCount: uniqueProviderNames.length,
      configuredProviderCount: uniqueProviderNames.length - missingProviders.length,
      missingProviders: missingProviders,
      configurationReady: !zeroCostMode && configuredInferenceMode === 'auto' && missingProviders.length === 0,
      providers: providers
    };
  }

  constructor(options, mode) {
    const constructorOptions = this.resolveConstructorOptions(options, mode);

    this.registry = new InferenceProviderRegistry();
    this.zeroCostMode = OpenAIService.isZeroCostModeEnabled();
    this.juryMode = OpenAIService.isJuryModeEnabled();
    this.inferenceMode = this.zeroCostMode ? 'local' : this.resolveInferenceMode(constructorOptions.mode);
    this.requestedProvider = this.resolveRequestedProvider(constructorOptions.provider);
    this.remoteProvider = this.resolveRemoteProvider();
    this.providerConfig = this.registry.getProvider(this.remoteProvider);
    this.timeoutMs = this.getPositiveInteger(process.env.INFERENCE_TIMEOUT_MS || process.env.GROQ_TIMEOUT_MS, 20000, 120000);
    this.maxAttempts = this.getPositiveInteger(process.env.INFERENCE_MAX_RETRIES || process.env.GROQ_MAX_RETRIES, 3, 5);
    this.retryDelayMs = this.getPositiveInteger(process.env.INFERENCE_RETRY_DELAY_MS || process.env.GROQ_RETRY_DELAY_MS, 750, 30000);
    this.model = this.registry.getConfiguredModel(this.remoteProvider);
    this.localInferenceService = new LocalInferenceService();
    this.client = null;
    this.lastProvider = null;
    this.lastModel = null;

    if (!this.model && !this.providerConfig.discoverModel && this.inferenceMode !== 'local') {
      throw new Error('La variable de entorno ' + this.providerConfig.modelEnvironment + ' no puede estar vacía.');
    }

    const apiKey = this.registry.getConfiguredApiKey(this.remoteProvider);
    this.validateJuryModeConfiguration(apiKey);
    if (!apiKey && this.inferenceMode === 'groq') {
      throw new Error('Falta la variable de entorno GROQ_API_KEY para INFERENCE_MODE=groq.');
    }

    if (apiKey && this.inferenceMode !== 'local') {
      this.client = new OpenAI(this.registry.createClientOptions(this.remoteProvider, apiKey, this.timeoutMs));
    }
  }

  resolveConstructorOptions(options, mode) {
    if (typeof options === 'string') {
      const normalizedOption = options.trim().toLowerCase();

      if (normalizedOption === 'auto' || normalizedOption === 'groq' || normalizedOption === 'local') {
        return { provider: 'groq', mode: normalizedOption };
      }

      return { provider: options, mode: mode };
    }

    if (options && typeof options === 'object' && !Array.isArray(options)) {
      return { provider: options.provider, mode: options.mode || mode };
    }

    return { provider: 'groq', mode: mode };
  }

  resolveRequestedProvider(providerName) {
    const requestedProvider = typeof providerName === 'string' && providerName.trim() ? providerName : 'groq';

    return this.registry.normalizeProviderName(requestedProvider);
  }

  resolveRemoteProvider() {
    if (this.inferenceMode === 'groq') {
      return 'groq';
    }

    return this.requestedProvider;
  }

  async getCompletion(systemPrompt, userMessage) {
    if (!this.isNonEmptyString(systemPrompt) || !this.isNonEmptyString(userMessage)) {
      throw new Error('El prompt de sistema y el mensaje de usuario son obligatorios.');
    }

    const providerName = this.getRemoteProvider();
    if (this.zeroCostMode) {
      if (this.juryMode) {
        throw this.createJuryModeError('ZERO_COST_MODE=true bloquea la inferencia remota.');
      }
      return this.getLocalCompletion(systemPrompt, userMessage, 'ZERO_COST_MODE=true bloquea la inferencia remota.');
    }
    if (this.inferenceMode === 'local') {
      if (this.juryMode) {
        throw this.createJuryModeError('INFERENCE_MODE=local no es válido para una demostración de jurado.');
      }
      return this.getLocalCompletion(systemPrompt, userMessage, 'INFERENCE_MODE=local.');
    }
    if (this.inferenceMode === 'auto' && (!this.client || this.isProviderCircuitOpen(providerName))) {
      if (this.juryMode) {
        throw this.createJuryModeError(this.getAutoFallbackReason(providerName));
      }
      return this.getLocalCompletion(systemPrompt, userMessage, this.getAutoFallbackReason(providerName));
    }

    try {
      const response = await this.getProviderCompletion(systemPrompt, userMessage);
      this.clearProviderCircuit(providerName);
      this.lastProvider = providerName;
      this.lastModel = this.model || 'unknown-model';
      return response;
    } catch (error) {
      if (this.inferenceMode !== 'auto' || this.juryMode) {
        throw error;
      }

      this.openProviderCircuit(providerName, error);
      return this.getLocalCompletion(systemPrompt, userMessage, this.getProviderDisplayName(providerName) + ' no respondió de forma utilizable: ' + this.getErrorMessage(error));
    }
  }

  async getProviderCompletion(systemPrompt, userMessage) {
    let lastError;
    let attemptsMade = 0;
    const providerName = this.getRemoteProvider();
    const providerConfig = this.getProviderConfig();
    const model = await this.resolveModel();

    if (!this.client) {
      throw new Error('No hay una credencial configurada para ' + this.getProviderDisplayName(providerName) + '.');
    }

    for (let attempt = 0; attempt < this.maxAttempts; attempt += 1) {
      attemptsMade = attempt + 1;
      try {
        const request = {
          model: model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage }
          ]
        };

        if (providerConfig.supportsJsonMode !== false) {
          request.response_format = { type: 'json_object' };
        }

        const completion = await this.client.chat.completions.create(request);
        const content = this.getCompletionContent(completion);

        if (typeof content !== 'string' || !content.trim()) {
          throw this.createRetryableError(this.getProviderDisplayName(providerName) + ' devolvió una respuesta vacía.');
        }

        return this.parseCompletionJson(content, providerName);
      } catch (error) {
        lastError = error;
        if (attempt < this.maxAttempts - 1 && this.shouldRetry(error)) {
          Logger.warn('Reintentando la inferencia de ' + this.getProviderDisplayName(providerName) + '.', {
            attempt: attempt + 1,
            maxAttempts: this.maxAttempts,
            message: this.getErrorMessage(error)
          });
          await this.wait(this.retryDelayMs * (attempt + 1));
        } else {
          break;
        }
      }
    }

    const finalError = new Error('El servicio de inferencia de ' + this.getProviderDisplayName(providerName) + ' no pudo obtener JSON válido tras ' + attemptsMade + ' intentos: ' + this.getErrorMessage(lastError));
    finalError.cause = lastError;
    throw finalError;
  }

  async getGroqCompletion(systemPrompt, userMessage) {
    return this.getProviderCompletion(systemPrompt, userMessage);
  }

  getCompletionContent(completion) {
    const content = completion && completion.choices && completion.choices.length ? completion.choices[0].message.content : null;

    if (typeof content === 'string') {
      return content;
    }
    if (Array.isArray(content)) {
      let text = '';

      for (let index = 0; index < content.length; index += 1) {
        if (content[index] && typeof content[index].text === 'string') {
          text += content[index].text;
        }
      }
      return text;
    }

    return content;
  }

  parseCompletionJson(content, providerName) {
    const source = typeof content === 'string' ? content.trim() : '';
    const candidates = [source, this.extractFencedJson(source), this.extractEmbeddedJson(source)];

    for (let index = 0; index < candidates.length; index += 1) {
      const parsed = this.tryParseJsonObject(candidates[index]);
      if (parsed) {
        return parsed;
      }
    }

    throw this.createRetryableError(this.getProviderDisplayName(providerName) + ' no devolvió un objeto JSON válido.');
  }

  tryParseJsonObject(value) {
    if (typeof value !== 'string' || !value.trim()) {
      return null;
    }

    try {
      const parsed = JSON.parse(value.trim());
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (error) {
      return null;
    }
  }

  extractFencedJson(content) {
    const source = typeof content === 'string' ? content : '';
    const match = source.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);

    return match && typeof match[1] === 'string' ? match[1].trim() : '';
  }

  extractEmbeddedJson(content) {
    const source = typeof content === 'string' ? content : '';
    let openingIndex = -1;

    for (let index = 0; index < source.length; index += 1) {
      if (source[index] === '{') {
        openingIndex = index;
        break;
      }
    }

    if (openingIndex === -1) {
      return '';
    }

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
      } else if (character === '{') {
        depth += 1;
      } else if (character === '}') {
        depth -= 1;
        if (depth === 0) {
          return source.slice(openingIndex, index + 1);
        }
      }
    }

    return '';
  }

  async resolveModel() {
    if (this.model) {
      return this.model;
    }

    const providerName = this.getRemoteProvider();
    const providerConfig = this.getProviderConfig();
    if (!providerConfig.discoverModel) {
      throw new Error('No hay modelo configurado para ' + this.getProviderDisplayName(providerName) + '.');
    }

    if (OpenAIService.discoveredModels[providerName]) {
      this.model = OpenAIService.discoveredModels[providerName];
      return this.model;
    }
    if (!this.client || !this.client.models || typeof this.client.models.list !== 'function') {
      throw new Error('No se pudo consultar el catálogo de modelos de ' + this.getProviderDisplayName(providerName) + '.');
    }

    const response = await this.client.models.list();
    const models = response && Array.isArray(response.data) ? response.data : [];
    const selectedModel = this.selectDiscoveredModel(models);

    if (!selectedModel) {
      throw new Error('El catálogo de ' + this.getProviderDisplayName(providerName) + ' no devolvió un modelo de chat utilizable.');
    }

    OpenAIService.discoveredModels[providerName] = selectedModel;
    this.model = selectedModel;
    return selectedModel;
  }

  selectDiscoveredModel(models) {
    const preferredFragments = ['llama', 'gpt-oss', 'qwen', 'glm', 'mistral'];
    const candidates = [];

    for (let index = 0; index < models.length; index += 1) {
      const model = models[index] || {};
      const identifier = typeof model.id === 'string' ? model.id.trim() : '';
      const normalizedIdentifier = identifier.toLowerCase();

      if (identifier && normalizedIdentifier.indexOf('embed') === -1 && normalizedIdentifier.indexOf('audio') === -1 && normalizedIdentifier.indexOf('image') === -1) {
        candidates.push(identifier);
      }
    }

    for (let fragmentIndex = 0; fragmentIndex < preferredFragments.length; fragmentIndex += 1) {
      for (let candidateIndex = 0; candidateIndex < candidates.length; candidateIndex += 1) {
        if (candidates[candidateIndex].toLowerCase().indexOf(preferredFragments[fragmentIndex]) !== -1) {
          return candidates[candidateIndex];
        }
      }
    }

    return candidates.length ? candidates[0] : '';
  }

  async getLocalCompletion(systemPrompt, userMessage, reason) {
    this.logLocalFallback(reason);
    const response = await this.localInferenceService.getCompletion(systemPrompt, userMessage);

    if (!response || typeof response !== 'object' || Array.isArray(response)) {
      throw new Error('El proveedor local no devolvió un objeto JSON válido.');
    }

    this.lastProvider = 'local';
    this.lastModel = 'local-deterministic-v1';
    return response;
  }

  logLocalFallback(reason) {
    const providerName = this.getRemoteProvider();

    if (OpenAIService.localFallbackLoggedProviders[providerName]) {
      return;
    }

    OpenAIService.localFallbackLoggedProviders[providerName] = true;
    OpenAIService.localFallbackLogged = true;
    Logger.warn('Se activa el respaldo local determinista de inferencia.', { provider: providerName, reason: reason });
  }

  getLastProvider() {
    return this.lastProvider;
  }

  getLastModel() {
    return this.lastModel;
  }

  getRequestedProvider() {
    return this.requestedProvider || 'groq';
  }

  getRemoteProvider() {
    return this.remoteProvider || this.requestedProvider || 'groq';
  }

  getProviderConfig() {
    if (this.providerConfig) {
      return this.providerConfig;
    }

    this.providerConfig = this.getRegistry().getProvider(this.getRemoteProvider());
    return this.providerConfig;
  }

  getRegistry() {
    if (!this.registry) {
      this.registry = new InferenceProviderRegistry();
    }

    return this.registry;
  }

  getProviderDisplayName(providerName) {
    try {
      return this.getRegistry().getDisplayName(providerName);
    } catch (error) {
      return providerName || 'el proveedor configurado';
    }
  }

  validateJuryModeConfiguration(apiKey) {
    if (!this.juryMode) {
      return;
    }

    if (this.zeroCostMode) {
      throw this.createJuryModeError('ZERO_COST_MODE debe ser false.');
    }
    if (this.inferenceMode !== 'auto') {
      throw this.createJuryModeError('INFERENCE_MODE debe ser auto para preservar la asignación por agente.');
    }
    if (!apiKey) {
      throw this.createJuryModeError('Falta la credencial ' + this.providerConfig.apiKeyEnvironment + ' para ' + this.getProviderDisplayName(this.remoteProvider) + '.');
    }
  }

  createJuryModeError(reason) {
    return new Error('JURY_MODE exige inferencia remota verificable y no permite fallback local: ' + reason);
  }

  isGroqCircuitOpen() {
    return this.isProviderCircuitOpen('groq');
  }

  isProviderCircuitOpen(providerName) {
    const state = this.getProviderCircuitState(providerName);

    return state.authenticationUnavailable || state.unavailableUntil > Date.now();
  }

  getProviderCircuitState(providerName) {
    if (providerName === 'groq') {
      return {
        authenticationUnavailable: OpenAIService.groqAuthenticationUnavailable,
        unavailableUntil: OpenAIService.groqUnavailableUntil
      };
    }

    if (!OpenAIService.providerCircuitStates[providerName]) {
      OpenAIService.providerCircuitStates[providerName] = {
        authenticationUnavailable: false,
        unavailableUntil: 0
      };
    }

    return OpenAIService.providerCircuitStates[providerName];
  }

  clearProviderCircuit(providerName) {
    if (providerName === 'groq') {
      OpenAIService.groqAuthenticationUnavailable = false;
      OpenAIService.groqUnavailableUntil = 0;
      return;
    }

    const state = this.getProviderCircuitState(providerName);
    state.authenticationUnavailable = false;
    state.unavailableUntil = 0;
  }

  openProviderCircuit(providerName, error) {
    const state = this.getProviderCircuitState(providerName);

    if (this.isAuthenticationError(error)) {
      state.authenticationUnavailable = true;
    } else {
      state.unavailableUntil = Date.now() + this.getCircuitBreakerDuration();
    }

    if (providerName === 'groq') {
      OpenAIService.groqAuthenticationUnavailable = state.authenticationUnavailable;
      OpenAIService.groqUnavailableUntil = state.unavailableUntil;
    }
  }

  getAutoFallbackReason(providerName) {
    const displayName = this.getProviderDisplayName(providerName);

    if (!this.client) {
      const config = this.getProviderConfig();
      return 'No hay ' + config.apiKeyEnvironment + ' configurada para ' + displayName + '.';
    }
    if (this.getProviderCircuitState(providerName).authenticationUnavailable) {
      return 'La autenticación de ' + displayName + ' no está disponible en este proceso.';
    }

    return 'El circuito temporal de ' + displayName + ' permanece abierto para evitar reintentos repetidos.';
  }

  resolveInferenceMode(mode) {
    const configuredMode = typeof mode === 'string' ? mode : process.env.INFERENCE_MODE || 'auto';
    const normalizedMode = configuredMode.trim().toLowerCase();
    const validModes = ['auto', 'groq', 'local'];

    if (validModes.indexOf(normalizedMode) === -1) {
      throw new Error('INFERENCE_MODE debe ser auto, groq o local.');
    }

    return normalizedMode;
  }

  wait(milliseconds) {
    return new Promise(function(resolve) {
      setTimeout(resolve, milliseconds);
    });
  }

  getPositiveInteger(value, fallback, maximum) {
    const parsedValue = Number(value);

    if (Number.isInteger(parsedValue) && parsedValue > 0 && parsedValue <= maximum) {
      return parsedValue;
    }

    return fallback;
  }

  getCircuitBreakerDuration() {
    return this.getPositiveInteger(process.env.INFERENCE_CIRCUIT_BREAKER_MS || process.env.GROQ_CIRCUIT_BREAKER_MS, 60000, 60 * 60 * 1000);
  }

  shouldRetry(error) {
    const status = Number(error && error.status);
    const code = error && error.code ? String(error.code).toUpperCase() : '';
    const message = this.getErrorMessage(error).toLowerCase();

    if (error && error.retryable) {
      return true;
    }
    if (error instanceof SyntaxError) {
      return true;
    }
    if (Number.isFinite(status)) {
      return status === 429 || status >= 500;
    }

    return code === 'ECONNABORTED' || code === 'ECONNRESET' || code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT' || (error && (error.name === 'APIConnectionError' || error.name === 'APIConnectionTimeoutError')) || message.indexOf('connection error') !== -1 || message.indexOf('network') !== -1 || message.indexOf('fetch failed') !== -1 || message.indexOf('timeout') !== -1 || message.indexOf('timed out') !== -1 || message.indexOf('socket') !== -1;
  }

  isAuthenticationError(error) {
    const status = Number(error && error.status);
    const message = this.getErrorMessage(error).toLowerCase();

    return status === 401 || status === 403 || message.indexOf('invalid api key') !== -1 || message.indexOf('authentication') !== -1 || message.indexOf('unauthorized') !== -1;
  }

  isPlaceholderApiKey(apiKey) {
    return this.getRegistry().isPlaceholderSecret(apiKey);
  }

  createRetryableError(message) {
    const error = new Error(message);
    error.retryable = true;
    return error;
  }

  getErrorMessage(error) {
    return error && error.message ? error.message : String(error || 'Error desconocido');
  }

  isNonEmptyString(value) {
    return typeof value === 'string' && Boolean(value.trim());
  }
}

module.exports = OpenAIService;
