class AnalyticsController {
  constructor(analyticsService, modelFingerprintService, decisionIntegrityService) {
    this.analyticsService = analyticsService;
    this.modelFingerprintService = modelFingerprintService;
    this.decisionIntegrityService = decisionIntegrityService;
    this.getOverview = this.getOverview.bind(this);
    this.getDeskAnalytics = this.getDeskAnalytics.bind(this);
    this.getModelFingerprints = this.getModelFingerprints.bind(this);
    this.getDecisionIntegrity = this.getDecisionIntegrity.bind(this);
  }

  async getOverview(request, response, next) {
    try {
      const overview = await this.analyticsService.getOverview();
      return response.status(200).json(overview);
    } catch (error) {
      return next(error);
    }
  }

  async getDeskAnalytics(request, response, next) {
    try {
      const deskName = this.getOptionalString(request.params.deskName, 100);
      if (!deskName) {
        return response.status(400).json({ error: 'deskName debe ser una cadena válida.' });
      }

      const analytics = await this.analyticsService.getDeskAnalytics(deskName);
      if (!analytics) {
        return response.status(404).json({ error: 'El desk indicado no existe.' });
      }

      return response.status(200).json(analytics);
    } catch (error) {
      return next(error);
    }
  }

  async getModelFingerprints(request, response, next) {
    try {
      if (!this.modelFingerprintService) {
        return response.status(503).json({ error: 'La analítica de modelos no está disponible.' });
      }

      const fingerprints = await this.modelFingerprintService.getFingerprints();
      return response.status(200).json(fingerprints);
    } catch (error) {
      return next(error);
    }
  }

  async getDecisionIntegrity(request, response, next) {
    try {
      if (!this.decisionIntegrityService) {
        return response.status(503).json({ error: 'La auditoría de decisiones no está disponible.' });
      }

      let deskName = null;
      if (request.query.deskName !== undefined) {
        deskName = this.getOptionalString(request.query.deskName, 100);
        if (!deskName) {
          return response.status(400).json({ error: 'deskName debe ser una cadena válida.' });
        }
      }

      const report = await this.decisionIntegrityService.getDecisionIntegrity(deskName);
      return response.status(200).json(report);
    } catch (error) {
      return next(error);
    }
  }

  getOptionalString(value, maximumLength) {
    if (typeof value !== 'string') {
      return null;
    }

    const trimmedValue = value.trim();
    return trimmedValue && trimmedValue.length <= maximumLength ? trimmedValue : null;
  }
}

module.exports = AnalyticsController;
