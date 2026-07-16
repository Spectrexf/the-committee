class LeaderboardController {
  constructor(fundLeaderboardService) {
    this.fundLeaderboardService = fundLeaderboardService;
    this.getLeaderboard = this.getLeaderboard.bind(this);
  }

  async getLeaderboard(request, response, next) {
    try {
      const leaderboard = await this.fundLeaderboardService.getLeaderboard();
      return response.status(200).json(leaderboard);
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = LeaderboardController;
