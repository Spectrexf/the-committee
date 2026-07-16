const Logger = require('../utils/Logger');
const crypto = require('crypto');

class AdminAuthMiddleware {
  constructor() {
    this.apiKey = process.env.ADMIN_API_KEY || '';
    this.hasLoggedMissingKey = false;
    this.requireAdmin = this.requireAdmin.bind(this);
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  requireAdmin(request, response, next) {
    if (!this.isConfigured()) {
      if (!this.hasLoggedMissingKey) {
        Logger.warn('ADMIN_API_KEY no está configurada; se permite una operación administrativa local.');
        this.hasLoggedMissingKey = true;
      }
      return next();
    }

    const authorization = request.get('authorization') || '';
    const bearerToken = authorization.indexOf('Bearer ') === 0 ? authorization.slice(7) : '';
    const providedKey = request.get('x-api-key') || bearerToken;

    if (!this.isValidKey(providedKey)) {
      return response.status(401).json({ error: 'No autorizado.' });
    }

    return next();
  }

  isValidKey(providedKey) {
    if (typeof providedKey !== 'string') {
      return false;
    }

    const expectedBuffer = Buffer.from(this.apiKey);
    const providedBuffer = Buffer.from(providedKey);

    if (expectedBuffer.length !== providedBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
  }
}

module.exports = AdminAuthMiddleware;
