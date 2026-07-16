const express = require('express');

class DebateRoutes {
  constructor(controller, adminAuthMiddleware, adminRateLimitMiddleware) {
    this.controller = controller;
    this.adminAuthMiddleware = adminAuthMiddleware;
    this.adminRateLimitMiddleware = adminRateLimitMiddleware;
    this.router = express.Router();
    this.configureRoutes();
  }

  configureRoutes() {
    this.router.post('/debate/run', this.adminAuthMiddleware.requireAdmin, this.adminRateLimitMiddleware.limit, this.controller.runDebate);
    this.router.get('/debate/history', this.controller.getHistory);
    this.router.get('/agents/weights', this.controller.getWeights);
    this.router.post('/debate/self-correct', this.adminAuthMiddleware.requireAdmin, this.adminRateLimitMiddleware.limit, this.controller.runSelfCorrection);
    this.router.get('/debate/latest', this.controller.getLatestDebate);
    this.router.get('/debate/transcript/:sessionId', this.controller.getTranscript);
  }

  getRouter() {
    return this.router;
  }
}

module.exports = DebateRoutes;
