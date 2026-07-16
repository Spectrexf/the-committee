const express = require('express');

class AnalyticsRoutes {
  constructor(controller) {
    this.controller = controller;
    this.router = express.Router();
    this.configureRoutes();
  }

  configureRoutes() {
    this.router.get('/analytics/overview', this.controller.getOverview);
    this.router.get('/analytics/desks/:deskName', this.controller.getDeskAnalytics);
    this.router.get('/analytics/decision-integrity', this.controller.getDecisionIntegrity);
    this.router.get('/models/fingerprints', this.controller.getModelFingerprints);
  }

  getRouter() {
    return this.router;
  }
}

module.exports = AnalyticsRoutes;
