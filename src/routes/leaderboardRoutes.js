const express = require('express');

class LeaderboardRoutes {
  constructor(controller) {
    this.controller = controller;
    this.router = express.Router();
    this.configureRoutes();
  }

  configureRoutes() {
    this.router.get('/leaderboard', this.controller.getLeaderboard);
  }

  getRouter() {
    return this.router;
  }
}

module.exports = LeaderboardRoutes;
