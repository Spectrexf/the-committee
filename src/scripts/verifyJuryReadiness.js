require('dotenv').config();

const Logger = require('../utils/Logger');
const OpenAIService = require('../services/OpenAIService');

class JuryReadinessVerifier {
  constructor() {
    this.providers = ['groq', 'mistral', 'gemini', 'cerebras', 'github'];
    this.passed = 0;
    this.failed = 0;
    this.firstFailure = null;
  }

  async run() {
    process.env.JURY_MODE = 'true';

    Logger.info('JURY VERIFY · Starting live remote-provider verification.');

    for (let index = 0; index < this.providers.length; index += 1) {
      await this.verifyProvider(this.providers[index]);
    }

    Logger.info('JURY VERIFY · Summary', {
      passed: this.passed,
      failed: this.failed,
      firstFailure: this.firstFailure || 'None'
    });

    process.exitCode = this.failed ? 1 : 0;
  }

  async verifyProvider(providerName) {
    try {
      const service = new OpenAIService({ provider: providerName, mode: 'auto' });
      const response = await service.getCompletion(
        'Return only a JSON object with exactly these fields: opinion, confidence, vote. vote must be hold and confidence must be between 0 and 1.',
        'This is a connectivity verification. Return: {"opinion":"Remote verification passed.","confidence":0.5,"vote":"hold"}'
      );
      const actualProvider = service.getLastProvider();
      const model = service.getLastModel();

      if (actualProvider !== providerName) {
        throw new Error('Expected ' + providerName + ' but received ' + (actualProvider || 'no provider') + '.');
      }
      if (!model || model === 'local-deterministic-v1') {
        throw new Error('No remote model provenance was recorded.');
      }
      if (!response || typeof response !== 'object' || Array.isArray(response)) {
        throw new Error('The provider did not return a JSON object.');
      }

      this.passed += 1;
      Logger.info('JURY VERIFY · PASS: ' + providerName, { provider: actualProvider, model: model });
    } catch (error) {
      this.failed += 1;
      if (!this.firstFailure) {
        this.firstFailure = providerName + ' — ' + this.getSafeErrorMessage(error);
      }
      Logger.error('JURY VERIFY · FAIL: ' + providerName, new Error(this.getSafeErrorMessage(error)));
    }
  }

  getSafeErrorMessage(error) {
    const message = error && error.message ? String(error.message) : 'Unknown error';

    return message.replace(/(sk-|gsk_|github_pat_)[A-Za-z0-9_\-]+/g, '[redacted]').slice(0, 500);
  }
}

const verifier = new JuryReadinessVerifier();

verifier.run();
