class Logger {
  static info(message, metadata) {
    Logger.write('INFO', message, metadata);
  }

  static warn(message, metadata) {
    Logger.write('WARN', message, metadata);
  }

  static error(message, metadata) {
    Logger.write('ERROR', message, metadata);
  }

  static write(level, message, metadata) {
    const timestamp = new Date().toISOString();
    const details = metadata ? ' ' + Logger.stringifyMetadata(metadata) : '';
    const line = '[' + timestamp + '] [' + level + '] ' + message + details;

    if (level === 'ERROR') {
      console.error(line);
      return;
    }

    console.log(line);
  }

  static stringifyMetadata(metadata) {
    if (metadata instanceof Error) {
      return JSON.stringify({ name: metadata.name, message: metadata.message, stack: metadata.stack });
    }

    try {
      return JSON.stringify(metadata);
    } catch (error) {
      return String(metadata);
    }
  }
}

module.exports = Logger;
