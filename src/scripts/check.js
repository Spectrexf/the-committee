const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');
const Logger = require('../utils/Logger');

class ProjectChecker {
  constructor() {
    this.root = path.resolve(__dirname, '..', '..');
    this.files = [];
    this.errors = [];
  }

  run() {
    this.collectJavaScriptFiles(path.join(this.root, 'src'));
    this.collectJavaScriptFiles(path.join(this.root, 'public'));
    this.files.push(path.join(this.root, 'ecosystem.config.js'));

    for (let index = 0; index < this.files.length; index += 1) {
      this.checkFile(this.files[index]);
    }

    if (this.errors.length) {
      for (let index = 0; index < this.errors.length; index += 1) {
        Logger.error('CHECK · ' + this.errors[index]);
      }
      process.exitCode = 1;
      return;
    }

    Logger.info('CHECK · PASS', { files: this.files.length });
  }

  collectJavaScriptFiles(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true });

    for (let index = 0; index < entries.length; index += 1) {
      const fullPath = path.join(directory, entries[index].name);
      if (entries[index].isDirectory()) {
        this.collectJavaScriptFiles(fullPath);
      } else if (entries[index].isFile() && path.extname(entries[index].name) === '.js') {
        this.files.push(fullPath);
      }
    }
  }

  checkFile(filePath) {
    const syntaxResult = childProcess.spawnSync(process.execPath, ['--check', filePath], { encoding: 'utf8' });
    const content = fs.readFileSync(filePath, 'utf8');

    if (syntaxResult.status !== 0) {
      this.errors.push('Error de sintaxis en ' + this.relative(filePath) + ': ' + syntaxResult.stderr.trim());
    }
    if (new RegExp('=' + '>').test(content)) {
      this.errors.push('Arrow function encontrada en ' + this.relative(filePath) + '.');
    }
    if (new RegExp('\\.for' + 'Each\\s*\\(').test(content)) {
      this.errors.push('forEach encontrado en ' + this.relative(filePath) + '.');
    }
    if (new RegExp('\\bim' + 'port\\s|\\bex' + 'port\\s').test(content)) {
      this.errors.push('ES Module encontrado en ' + this.relative(filePath) + '.');
    }
  }

  relative(filePath) {
    return path.relative(this.root, filePath);
  }
}

const checker = new ProjectChecker();

checker.run();
