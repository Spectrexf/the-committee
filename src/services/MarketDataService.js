const YahooFinance = require('yahoo-finance2').default;

class MarketDataService {
  constructor() {
    this.yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
    this.indicatorPeriod = 14;
    this.maxAttempts = this.getPositiveInteger(process.env.MARKET_DATA_MAX_RETRIES, 3, 5);
    this.retryDelayMs = this.getPositiveInteger(process.env.MARKET_DATA_RETRY_DELAY_MS, 500, 30000);
  }

  async getCurrentData(ticker) {
    const normalizedTicker = this.normalizeTicker(ticker);
    return this.executeWithRetries('datos de mercado para ' + normalizedTicker, this.getCurrentDataOnce.bind(this), normalizedTicker);
  }

  async getCurrentDataOnce(normalizedTicker) {
    const quote = await this.yahooFinance.quote(normalizedTicker);
    const history = await this.getHistoricalQuotes(normalizedTicker, 60);
    const intraday = await this.getIntradayQuotes(normalizedTicker);
    const closes = [];
    const trueRanges = [];
    const price = this.getCurrentPrice(quote);

    if (!history.length) {
      throw new Error('No hay suficientes datos históricos para ' + normalizedTicker + '.');
    }

    for (let index = 0; index < history.length; index += 1) {
      closes.push(history[index].close);
      if (index > 0) {
        trueRanges.push(this.calculateTrueRange(history[index], history[index - 1].close));
      }
    }

    return {
      ticker: normalizedTicker,
      price: price,
      rsi: this.calculateRsi(closes),
      atr: this.calculateAverage(trueRanges, this.indicatorPeriod),
      adx: this.calculateAdx(history),
      change24h: this.getChange24h(quote, price, closes),
      momentum: this.calculateMomentum(intraday),
      volume: Number.isFinite(quote.regularMarketVolume) ? quote.regularMarketVolume : null,
      volumeChangePercent: this.calculateVolumeChange(intraday),
      marketState: this.getMarketState(quote),
      sourceTimestamp: this.getQuoteTimestamp(quote),
      timestamp: new Date()
    };
  }

  async executeWithRetries(operationName, operation, argument) {
    let lastError;

    for (let attempt = 0; attempt < this.maxAttempts; attempt += 1) {
      try {
        return await operation(argument);
      } catch (error) {
        lastError = error;
        if (attempt < this.maxAttempts - 1) {
          await this.wait(this.retryDelayMs * (attempt + 1));
        }
      }
    }

    throw new Error('No se pudo obtener ' + operationName + ' tras ' + this.maxAttempts + ' intentos: ' + lastError.message);
  }

  wait(milliseconds) {
    return new Promise(function(resolve) {
      setTimeout(resolve, milliseconds);
    });
  }

  async getHistoricalPrice(ticker, date) {
    const targetDate = new Date(date);

    if (Number.isNaN(targetDate.getTime())) {
      throw new Error('La fecha histórica no es válida.');
    }

    const normalizedTicker = this.normalizeTicker(ticker);
    const startDate = new Date(Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), targetDate.getUTCDate()));

    return this.executeWithRetries('precio histórico para ' + normalizedTicker, this.getHistoricalPriceOnce.bind(this), {
      ticker: normalizedTicker,
      startDate: startDate
    });
  }

  async getHistoricalPriceOnce(request) {
    const endDate = new Date(request.startDate.getTime() + 24 * 60 * 60 * 1000);
    const result = await this.yahooFinance.chart(request.ticker, {
      period1: request.startDate,
      period2: endDate,
      interval: '1d',
      return: 'array'
    });
    const quotes = this.sortQuotes(this.getChartQuotes(result));

    if (!quotes.length) {
      throw new Error('No hay precio histórico disponible para ' + request.ticker + ' en la fecha indicada.');
    }

    return quotes[0].close;
  }

  async getHistoricalQuotes(ticker, days) {
    const period2 = new Date();
    const period1 = new Date(period2.getTime() - days * 24 * 60 * 60 * 1000);
    const result = await this.yahooFinance.chart(this.normalizeTicker(ticker), {
      period1: period1,
      period2: period2,
      interval: '1d',
      return: 'array'
    });
    return this.sortQuotes(this.getChartQuotes(result));
  }

  async getIntradayQuotes(ticker) {
    const period2 = new Date();
    const period1 = new Date(period2.getTime() - 48 * 60 * 60 * 1000);

    try {
      const result = await this.yahooFinance.chart(this.normalizeTicker(ticker), {
        period1: period1,
        period2: period2,
        interval: '1h',
        return: 'array'
      });
      return this.sortQuotes(this.getChartQuotes(result));
    } catch (error) {
      return [];
    }
  }

  calculateMomentum(quotes) {
    if (!quotes.length) {
      return { oneHour: null, fourHours: null, twentyFourHours: null };
    }

    const lastClose = quotes[quotes.length - 1].close;
    return {
      oneHour: this.getPercentageChange(lastClose, this.getCloseAtOffset(quotes, 1)),
      fourHours: this.getPercentageChange(lastClose, this.getCloseAtOffset(quotes, 4)),
      twentyFourHours: this.getPercentageChange(lastClose, this.getCloseAtOffset(quotes, 24))
    };
  }

  calculateVolumeChange(quotes) {
    if (quotes.length < 2) {
      return null;
    }

    const latestVolume = quotes[quotes.length - 1].volume;
    const previousVolume = quotes[quotes.length - 2].volume;
    return this.getPercentageChange(latestVolume, previousVolume);
  }

  getCloseAtOffset(quotes, offset) {
    const index = quotes.length - 1 - offset;
    return index >= 0 ? quotes[index].close : null;
  }

  getPercentageChange(currentValue, previousValue) {
    if (!Number.isFinite(currentValue) || !Number.isFinite(previousValue) || previousValue === 0) {
      return null;
    }

    return Number(((currentValue - previousValue) / previousValue * 100).toFixed(2));
  }

  calculateRsi(closes) {
    if (closes.length <= this.indicatorPeriod) {
      return null;
    }

    let gains = 0;
    let losses = 0;
    const startIndex = closes.length - this.indicatorPeriod;

    for (let index = startIndex; index < closes.length; index += 1) {
      const change = closes[index] - closes[index - 1];
      if (change >= 0) {
        gains += change;
      } else {
        losses += Math.abs(change);
      }
    }

    if (losses === 0 && gains === 0) {
      return 50;
    }

    if (losses === 0) {
      return 100;
    }

    return Number((100 - 100 / (1 + gains / losses)).toFixed(2));
  }

  calculateAdx(quotes) {
    const period = this.indicatorPeriod;

    if (quotes.length < period * 2 + 1) {
      return null;
    }

    let smoothedTrueRange = 0;
    let smoothedPlusDirectionalMovement = 0;
    let smoothedMinusDirectionalMovement = 0;
    const directionalIndexes = [];

    for (let index = 1; index <= period; index += 1) {
      const movement = this.getDirectionalMovement(quotes[index], quotes[index - 1]);
      smoothedTrueRange += movement.trueRange;
      smoothedPlusDirectionalMovement += movement.plusDirectionalMovement;
      smoothedMinusDirectionalMovement += movement.minusDirectionalMovement;
    }

    for (let index = period + 1; index < quotes.length; index += 1) {
      const movement = this.getDirectionalMovement(quotes[index], quotes[index - 1]);
      smoothedTrueRange = smoothedTrueRange - smoothedTrueRange / period + movement.trueRange;
      smoothedPlusDirectionalMovement = smoothedPlusDirectionalMovement - smoothedPlusDirectionalMovement / period + movement.plusDirectionalMovement;
      smoothedMinusDirectionalMovement = smoothedMinusDirectionalMovement - smoothedMinusDirectionalMovement / period + movement.minusDirectionalMovement;
      directionalIndexes.push(this.calculateDirectionalIndex(smoothedTrueRange, smoothedPlusDirectionalMovement, smoothedMinusDirectionalMovement));
    }

    return this.calculateAverage(directionalIndexes, period);
  }

  getDirectionalMovement(current, previous) {
    const upwardMove = current.high - previous.high;
    const downwardMove = previous.low - current.low;

    return {
      trueRange: this.calculateTrueRange(current, previous.close),
      plusDirectionalMovement: upwardMove > downwardMove && upwardMove > 0 ? upwardMove : 0,
      minusDirectionalMovement: downwardMove > upwardMove && downwardMove > 0 ? downwardMove : 0
    };
  }

  calculateDirectionalIndex(smoothedTrueRange, plusDirectionalMovement, minusDirectionalMovement) {
    if (smoothedTrueRange <= 0) {
      return 0;
    }

    const plusDirectionalIndex = 100 * plusDirectionalMovement / smoothedTrueRange;
    const minusDirectionalIndex = 100 * minusDirectionalMovement / smoothedTrueRange;
    const denominator = plusDirectionalIndex + minusDirectionalIndex;

    return denominator === 0 ? 0 : 100 * Math.abs(plusDirectionalIndex - minusDirectionalIndex) / denominator;
  }

  normalizeTicker(ticker) {
    const normalizedTicker = typeof ticker === 'string' ? ticker.trim().toUpperCase() : '';

    if (!/^[A-Z0-9^.=/-]{1,20}$/.test(normalizedTicker)) {
      throw new Error('El ticker no tiene un formato válido.');
    }

    return normalizedTicker;
  }

  getCurrentPrice(quote) {
    if (!quote || typeof quote !== 'object') {
      throw new Error('Yahoo Finance no devolvió una cotización válida.');
    }

    const candidates = [quote.regularMarketPrice, quote.postMarketPrice, quote.preMarketPrice];

    for (let index = 0; index < candidates.length; index += 1) {
      if (typeof candidates[index] === 'number' && Number.isFinite(candidates[index]) && candidates[index] > 0) {
        return candidates[index];
      }
    }

    throw new Error('Yahoo Finance no devolvió un precio de mercado válido.');
  }

  getMarketState(quote) {
    const marketState = quote && typeof quote.marketState === 'string' ? quote.marketState.trim().toUpperCase() : '';

    return marketState || 'UNKNOWN';
  }

  getQuoteTimestamp(quote) {
    const candidates = quote ? [quote.regularMarketTime, quote.postMarketTime, quote.preMarketTime] : [];

    for (let index = 0; index < candidates.length; index += 1) {
      const timestamp = this.toValidDate(candidates[index]);
      if (timestamp) {
        return timestamp;
      }
    }

    return null;
  }

  toValidDate(value) {
    if (value === null || value === undefined || value === '') {
      return null;
    }

    let date;
    if (value instanceof Date) {
      date = new Date(value.getTime());
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      date = new Date(value < 100000000000 ? value * 1000 : value);
    } else {
      date = new Date(value);
    }

    return Number.isNaN(date.getTime()) ? null : date;
  }

  getChange24h(quote, price, closes) {
    if (typeof quote.regularMarketChangePercent === 'number' && Number.isFinite(quote.regularMarketChangePercent)) {
      return quote.regularMarketChangePercent;
    }

    return this.getPercentageChange(price, closes.length > 1 ? closes[closes.length - 2] : null);
  }

  sortQuotes(quotes) {
    const validQuotes = [];

    for (let index = 0; index < quotes.length; index += 1) {
      if (this.isValidQuote(quotes[index])) {
        validQuotes.push(quotes[index]);
      }
    }

    return validQuotes.sort(function(left, right) {
      return new Date(left.date).getTime() - new Date(right.date).getTime();
    });
  }

  getChartQuotes(result) {
    return result && Array.isArray(result.quotes) ? result.quotes : [];
  }

  isValidQuote(quote) {
    return quote && !Number.isNaN(new Date(quote.date).getTime()) && Number.isFinite(quote.high) && Number.isFinite(quote.low) && Number.isFinite(quote.close) && quote.high >= quote.low && quote.close > 0;
  }

  calculateTrueRange(current, previousClose) {
    return Math.max(current.high - current.low, Math.abs(current.high - previousClose), Math.abs(current.low - previousClose));
  }

  calculateAverage(values, period) {
    if (!values.length) {
      return null;
    }

    const startIndex = Math.max(0, values.length - period);
    let sum = 0;

    for (let index = startIndex; index < values.length; index += 1) {
      sum += values[index];
    }

    return Number((sum / (values.length - startIndex)).toFixed(4));
  }

  getPositiveInteger(value, fallback, maximum) {
    const parsedValue = Number(value);

    if (Number.isInteger(parsedValue) && parsedValue > 0 && parsedValue <= maximum) {
      return parsedValue;
    }

    return fallback;
  }
}

module.exports = MarketDataService;
