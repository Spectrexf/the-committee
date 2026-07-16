class RateLimitMiddleware {
  constructor(maxRequests, windowMs) {
    this.maxRequests = this.getPositiveInteger(maxRequests, 10, 1000);
    this.windowMs = this.getPositiveInteger(windowMs, 60000, 24 * 60 * 60 * 1000);
    this.maxTrackedClients = 10000;
    this.clients = new Map();
    this.limit = this.limit.bind(this);
  }

  limit(request, response, next) {
    const now = Date.now();
    const clientKey = this.getClientKey(request);
    const existingRecord = this.clients.get(clientKey);

    this.removeExpiredClients(now);

    if (!existingRecord || existingRecord.resetAt <= now) {
      this.clients.set(clientKey, { count: 1, resetAt: now + this.windowMs });
      this.removeExpiredClients(now);
      return next();
    }

    if (existingRecord.count >= this.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existingRecord.resetAt - now) / 1000));
      response.set('Retry-After', String(retryAfterSeconds));
      return response.status(429).json({ error: 'Demasiadas solicitudes administrativas. Inténtalo de nuevo más tarde.' });
    }

    existingRecord.count += 1;
    return next();
  }

  getClientKey(request) {
    return request.ip || (request.socket && request.socket.remoteAddress) || 'unknown-client';
  }

  removeExpiredClients(now) {
    if (this.clients.size <= this.maxTrackedClients) {
      return;
    }

    const keys = Array.from(this.clients.keys());

    for (let index = 0; index < keys.length; index += 1) {
      const record = this.clients.get(keys[index]);
      if (!record || record.resetAt <= now) {
        this.clients.delete(keys[index]);
      }
    }

    while (this.clients.size > this.maxTrackedClients) {
      const oldestKey = this.clients.keys().next().value;
      if (!oldestKey) {
        break;
      }
      this.clients.delete(oldestKey);
    }
  }

  getPositiveInteger(value, fallback, maximum) {
    const parsedValue = Number(value);

    if (Number.isInteger(parsedValue) && parsedValue > 0 && parsedValue <= maximum) {
      return parsedValue;
    }

    return fallback;
  }
}

module.exports = RateLimitMiddleware;
