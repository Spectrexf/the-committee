class EvidenceController {
  constructor(decisionEvidenceService) {
    this.decisionEvidenceService = decisionEvidenceService;
    this.getReceipts = this.getReceipts.bind(this);
    this.verifyReceipt = this.verifyReceipt.bind(this);
  }

  async getReceipts(request, response, next) {
    try {
      const deskName = this.getOptionalString(request.query.deskName, 100);
      if (request.query.deskName !== undefined && !deskName) {
        return response.status(400).json({ error: 'deskName debe ser una cadena válida.' });
      }

      const limit = request.query.limit === undefined ? undefined : Number(request.query.limit);
      if (request.query.limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 200)) {
        return response.status(400).json({ error: 'limit debe ser un entero entre 1 y 200.' });
      }

      const overview = await this.decisionEvidenceService.getOverview(deskName, limit);
      return response.status(200).json(overview);
    } catch (error) {
      return next(error);
    }
  }

  async verifyReceipt(request, response, next) {
    try {
      const sessionId = this.getOptionalString(request.params.sessionId, 200);
      if (!sessionId) {
        return response.status(400).json({ error: 'sessionId debe ser una cadena válida.' });
      }

      const receipt = await this.decisionEvidenceService.verifySession(sessionId);
      if (!receipt) {
        return response.status(404).json({ error: 'No existe un debate para ese sessionId.' });
      }

      return response.status(200).json(receipt);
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

module.exports = EvidenceController;
