const cron = require('node-cron');
const Logger = require('../utils/Logger');

class SchedulerService {
  constructor(desks, selfCorrectionEngine, fundLeaderboardService, selfCorrectionCronExpression) {
    this.desks = Array.isArray(desks) ? desks : [];
    this.selfCorrectionEngine = selfCorrectionEngine;
    this.fundLeaderboardService = fundLeaderboardService;
    this.selfCorrectionCronExpression = selfCorrectionCronExpression || process.env.SELF_CORRECTION_CRON || '0 * * * *';
    this.runningDeskNames = [];
    this.jobs = [];
    this.isStarted = false;
  }

  async start() {
    if (this.isStarted) {
      Logger.warn('El scheduler ya está iniciado.');
      return;
    }

    this.validateConfiguration();

    try {
      for (let index = 0; index < this.desks.length; index += 1) {
        const desk = this.desks[index];
        const deskJob = cron.schedule(desk.cronExpression, this.createDeskTask(desk));
        this.jobs.push(deskJob);
      }
      const correctionJob = cron.schedule(this.selfCorrectionCronExpression, this.createSelfCorrectionTask());
      this.jobs.push(correctionJob);
      this.isStarted = true;
      await this.recalculateLeaderboard();
      Logger.info('Scheduler iniciado', {
        desks: this.desks.length,
        selfCorrectionCron: this.selfCorrectionCronExpression
      });
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  stop() {
    for (let index = 0; index < this.jobs.length; index += 1) {
      this.jobs[index].stop();
      if (typeof this.jobs[index].destroy === 'function') {
        this.jobs[index].destroy();
      }
    }

    this.jobs = [];
    this.runningDeskNames = [];
    this.isStarted = false;
    Logger.info('Scheduler detenido.');
  }

  async runDeskCycle(desk) {
    const results = [];

    if (this.isDeskRunning(desk.name)) {
      Logger.warn('Se omite el ciclo solapado de ' + desk.name);
      return results;
    }

    this.runningDeskNames.push(desk.name);

    try {
      const orchestrator = desk.getOrchestrator();

      for (let index = 0; index < desk.watchlist.length; index += 1) {
        const ticker = desk.watchlist[index];

        try {
          if (await orchestrator.hasOpenPosition(ticker)) {
            Logger.info('Se omite ' + ticker + ' en ' + desk.name + ' porque tiene una posición abierta.');
            results.push({ ticker: ticker, action: 'skipped_open_position' });
            continue;
          }

          results.push(await orchestrator.runDebateCycle(ticker));
        } catch (error) {
          Logger.error('Error en debate programado para ' + ticker, error);
        }
      }
      await this.recalculateLeaderboard();
      return results;
    } catch (error) {
      Logger.error('Error en el ciclo programado de ' + desk.name, error);
      return results;
    } finally {
      this.removeRunningDesk(desk.name);
    }
  }

  isDeskRunning(deskName) {
    return this.runningDeskNames.indexOf(deskName) !== -1;
  }

  removeRunningDesk(deskName) {
    const index = this.runningDeskNames.indexOf(deskName);
    if (index !== -1) {
      this.runningDeskNames.splice(index, 1);
    }
  }

  async recalculateLeaderboard() {
    try {
      await this.fundLeaderboardService.recalculateLeaderboard();
    } catch (error) {
      Logger.error('Error al recalcular el leaderboard', error);
    }
  }

  async runSelfCorrection() {
    try {
      const results = await this.selfCorrectionEngine.evaluatePastTrades();
      if (results.length) {
        await this.recalculateLeaderboard();
      }
      return results;
    } catch (error) {
      Logger.error('Error en autocorrección programada', error);
      return [];
    }
  }

  validateConfiguration() {
    if (!cron.validate(this.selfCorrectionCronExpression)) {
      throw new Error('Una expresión cron configurada no es válida.');
    }

    for (let index = 0; index < this.desks.length; index += 1) {
      const desk = this.desks[index];
      if (!desk || typeof desk.name !== 'string' || !cron.validate(desk.cronExpression)) {
        throw new Error('La expresión cron del desk ' + (desk && desk.name ? desk.name : 'desconocido') + ' no es válida.');
      }
    }
  }

  createDeskTask(desk) {
    const scheduler = this;

    return function() {
      scheduler.runDeskCycle(desk).catch(function(error) {
        Logger.error('Error no controlado en el ciclo de ' + desk.name, error);
      });
    };
  }

  createSelfCorrectionTask() {
    const scheduler = this;

    return function() {
      scheduler.runSelfCorrection().catch(function(error) {
        Logger.error('Error no controlado en la autocorrección', error);
      });
    };
  }
}

module.exports = SchedulerService;
