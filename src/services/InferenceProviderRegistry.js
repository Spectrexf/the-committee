class InferenceProviderRegistry {
  constructor() {
    this.providers = {
      groq: {
        id: 'groq',
        displayName: 'Groq',
        apiKeyEnvironment: 'GROQ_API_KEY',
        modelEnvironment: 'GROQ_MODEL',
        defaultModel: 'llama-3.3-70b-versatile',
        baseURL: 'https://api.groq.com/openai/v1',
        supportsJsonMode: true
      },
      mistral: {
        id: 'mistral',
        displayName: 'Mistral',
        apiKeyEnvironment: 'MISTRAL_API_KEY',
        modelEnvironment: 'MISTRAL_MODEL',
        defaultModel: 'mistral-small-latest',
        baseURL: 'https://api.mistral.ai/v1',
        supportsJsonMode: true
      },
      gemini: {
        id: 'gemini',
        displayName: 'Google Gemini',
        apiKeyEnvironment: 'GEMINI_API_KEY',
        modelEnvironment: 'GEMINI_MODEL',
        defaultModel: 'gemini-3.5-flash',
        baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
        supportsJsonMode: true
      },
      cerebras: {
        id: 'cerebras',
        displayName: 'Cerebras',
        apiKeyEnvironment: 'CEREBRAS_API_KEY',
        modelEnvironment: 'CEREBRAS_MODEL',
        defaultModel: '',
        baseURL: 'https://api.cerebras.ai/v1',
        supportsJsonMode: true,
        discoverModel: true
      },
      github: {
        id: 'github',
        displayName: 'GitHub Models',
        apiKeyEnvironment: 'GITHUB_MODELS_TOKEN',
        modelEnvironment: 'GITHUB_MODELS_MODEL',
        defaultModel: 'openai/gpt-4o',
        baseURL: 'https://models.github.ai/inference',
        supportsJsonMode: false,
        defaultHeaders: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2026-03-10'
        }
      }
    };
    this.aliases = {
      google: 'gemini',
      'google-gemini': 'gemini',
      'github-models': 'github'
    };
  }

  normalizeProviderName(value) {
    const normalizedValue = typeof value === 'string' ? value.trim().toLowerCase() : '';
    const providerName = this.aliases[normalizedValue] || normalizedValue;

    if (!Object.prototype.hasOwnProperty.call(this.providers, providerName)) {
      throw new Error('Proveedor de inferencia no soportado: ' + (normalizedValue || 'vacío') + '.');
    }

    return providerName;
  }

  getProvider(providerName) {
    const normalizedProviderName = this.normalizeProviderName(providerName);
    const provider = this.providers[normalizedProviderName];

    return {
      id: provider.id,
      displayName: provider.displayName,
      apiKeyEnvironment: provider.apiKeyEnvironment,
      modelEnvironment: provider.modelEnvironment,
      defaultModel: provider.defaultModel,
      baseURL: provider.baseURL,
      supportsJsonMode: provider.supportsJsonMode,
      discoverModel: provider.discoverModel === true,
      defaultHeaders: provider.defaultHeaders ? Object.assign({}, provider.defaultHeaders) : null
    };
  }

  getConfiguredApiKey(providerName) {
    const provider = this.getProvider(providerName);
    const value = typeof process.env[provider.apiKeyEnvironment] === 'string' ? process.env[provider.apiKeyEnvironment].trim() : '';

    return this.isPlaceholderSecret(value) ? '' : value;
  }

  getConfiguredModel(providerName) {
    const provider = this.getProvider(providerName);
    const value = typeof process.env[provider.modelEnvironment] === 'string' ? process.env[provider.modelEnvironment].trim() : '';

    return value || provider.defaultModel;
  }

  createClientOptions(providerName, apiKey, timeoutMs) {
    const provider = this.getProvider(providerName);
    const options = {
      apiKey: apiKey,
      baseURL: provider.baseURL,
      timeout: timeoutMs,
      maxRetries: 0
    };

    if (provider.defaultHeaders) {
      options.defaultHeaders = provider.defaultHeaders;
    }

    return options;
  }

  getDisplayName(providerName) {
    return this.getProvider(providerName).displayName;
  }

  getSupportedProviderNames() {
    return Object.keys(this.providers);
  }

  isPlaceholderSecret(value) {
    const normalizedValue = typeof value === 'string' ? value.trim().toLowerCase() : '';

    return !normalizedValue || normalizedValue === 'changeme' || normalizedValue === 'example' || normalizedValue.indexOf('your_') === 0 || normalizedValue.indexOf('replace_') === 0 || normalizedValue.indexOf('paste_') === 0;
  }
}

module.exports = InferenceProviderRegistry;
