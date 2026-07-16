const express = require('express');

class EvidenceRoutes {
  constructor(controller) {
    this.controller = controller;
    this.router = express.Router();
    this.configureRoutes();
  }

  configureRoutes() {
    this.router.get('/audit/receipts', this.controller.getReceipts);
    this.router.get('/audit/receipts/:sessionId', this.controller.verifyReceipt);
  }

  getRouter() {
    return this.router;
  }
}

module.exports = EvidenceRoutes;
