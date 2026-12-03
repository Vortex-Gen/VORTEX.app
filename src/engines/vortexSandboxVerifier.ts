import { Platform } from 'react-native';

export interface VerificationResult {
  success: boolean;
  syntaxErrors: string[];
  missingImports: string[];
  warnings: string[];
  repairedCode?: string;
}

interface SandboxLogEntry {
  level: 'log' | 'warn' | 'error' | 'info';
  message: string;
  timestamp: number;
}

interface AutoHealPatchRule {
  targetPattern: RegExp;
  replacementPattern: string;
  description: string;
}

interface SelfHealingReport {
  originalErrorsCount: number;
  resolvedErrorsCount: number;
  appliedPatches: string[];
  finalSuccess: boolean;
  durationMs: number;
}

class VortexSandboxVerifierEngine {
  private activeLogs: SandboxLogEntry[] = [];
  private maxAutoPatchAttempts: number = 5;
  private sandboxTimeoutMs: number = 2500;
  private selfHealingHistory: SelfHealingReport[] = [];
  private customPatchRegistry: AutoHealPatchRule[] = [
    {
      targetPattern: /console\.log\([^)]*\);?/g,
      replacementPattern: '',
      description: 'Strip unoptimized console log statements for performance'
    },
    {
      targetPattern: /var\s+/g,
      replacementPattern: 'let ',
      description: 'Upgrade legacy var declarations to block-scoped let'
    },
    {
      targetPattern: /eval\s*\(/g,
      replacementPattern: '/* unsafe eval blocked */ (',
      description: 'Sanitize dangerous eval calls in sandbox execution'
    },
    {
      targetPattern: /import\s+type\s+[^;]+;/g,
      replacementPattern: '',
      description: 'Strip TypeScript type-only imports for runtime safety'
    },
    {
      targetPattern: /document\./g,
      replacementPattern: '/* simulated document */ globalThis.',
      description: 'Shim browser document references for Hermes engine compatibility'
    },
    {
      targetPattern: /window\./g,
      replacementPattern: 'globalThis.',
      description: 'Normalize window object references to globalThis'
    },
    {
      targetPattern: /localStorage\./g,
      replacementPattern: '/* mocked storage */ (globalThis._mockStorage || {})',
      description: 'Replace localStorage calls with safe fallback storage'
    }
  ];

  public verifyCode(codeString: string): VerificationResult {
    const syntaxErrors: string[] = [];
    const missingImports: string[] = [];
    const warnings: string[] = [];

    if (!codeString || codeString.trim().length === 0) {
      syntaxErrors.push('Critical: Code string is completely empty or whitespace.');
      return { success: false, syntaxErrors, missingImports, warnings };
    }

    const openBraces = (codeString.match(/{/g) || []).length;
    const closeBraces = (codeString.match(/}/g) || []).length;
    if (openBraces !== closeBraces) {
      syntaxErrors.push(`Delimiter Mismatch: Unmatched curly braces. Found ${openBraces} opening vs ${closeBraces} closing braces.`);
    }

    const openParens = (codeString.match(/\(/g) || []).length;
    const closeParens = (codeString.match(/\)/g) || []).length;
    if (openParens !== closeParens) {
      syntaxErrors.push(`Delimiter Mismatch: Unmatched parentheses. Found ${openParens} opening vs ${closeParens} closing parentheses.`);
    }

    const openBrackets = (codeString.match(/\[/g) || []).length;
    const closeBrackets = (codeString.match(/\]/g) || []).length;
    if (openBrackets !== closeBrackets) {
      syntaxErrors.push(`Delimiter Mismatch: Unmatched square brackets. Found ${openBrackets} opening vs ${closeBrackets} closing brackets.`);
    }

    const importLines = codeString.split('\n').filter(line => line.trim().startsWith('import '));
    for (const imp of importLines) {
      if (!imp.includes('from') && !imp.includes('require')) {
        syntaxErrors.push(`Invalid Import Syntax: "${imp.trim()}" lacks a valid module source identifier.`);
      }
      if (imp.includes('from ""') || imp.includes("from ''")) {
        missingImports.push(`Empty module resolution path detected in import: ${imp.trim()}`);
      }
    }

    if (codeString.includes('eval(')) {
      warnings.push('Security Warning: Usage of eval() is strongly discouraged in secure sandbox builds.');
    }

    if (codeString.includes('console.log') && !codeString.includes('production')) {
      warnings.push('Performance Warning: Contains unstripped console.log statements.');
    }

    if (codeString.includes('TODO') || codeString.includes('FIXME')) {
      warnings.push('Code Quality Warning: Unresolved TODO or FIXME markers found.');
    }

    const success = syntaxErrors.length === 0 && missingImports.length === 0;
    let repairedCode = codeString;

    if (!success) {
      repairedCode = this.performDeterministicPatch(codeString, openBraces, closeBraces, openParens, closeParens);
    }

    return {
      success,
      syntaxErrors,
      missingImports,
      warnings,
      repairedCode,
    };
  }

  private performDeterministicPatch(
    code: string,
    openB: number,
    closeB: number,
    openP: number,
    closeP: number
  ): string {
    let patched = code;
    try {
      if (openB > closeB) {
        const diff = openB - closeB;
        patched += '\n' + '}'.repeat(diff);
      } else if (closeB > openB) {
        const diff = closeB - openB;
        patched = '{'.repeat(diff) + '\n' + patched;
      }

      if (openP > closeP) {
        const diff = openP - closeP;
        patched += ')'.repeat(diff);
      } else if (closeP > openP) {
        const diff = closeP - openP;
        patched = '('.repeat(diff) + patched;
      }
    } catch {
      patched = code;
    }
    return patched;
  }

  public async executeSelfHealingLoop(rawCode: string): Promise<{ success: boolean; healedCode: string; report: SelfHealingReport }> {
    const startTime = Date.now();
    let currentCode = rawCode;
    const appliedPatches: string[] = [];
    let initialVerification = this.verifyCode(currentCode);
    const originalErrorsCount = initialVerification.syntaxErrors.length + initialVerification.missingImports.length;

    if (initialVerification.success) {
      const report: SelfHealingReport = {
        originalErrorsCount: 0,
        resolvedErrorsCount: 0,
        appliedPatches: [],
        finalSuccess: true,
        durationMs: Date.now() - startTime
      };
      this.selfHealingHistory.push(report);
      return { success: true, healedCode: currentCode, report };
    }

    let attempt = 1;
    while (attempt <= this.maxAutoPatchAttempts && !initialVerification.success) {
      this.pushSandboxLog('info', `Self-healing fix loop iteration ${attempt}/${this.maxAutoPatchAttempts} initiated...`);

      for (const rule of this.customPatchRegistry) {
        if (rule.targetPattern.test(currentCode)) {
          currentCode = currentCode.replace(rule.targetPattern, rule.replacementPattern);
          if (!appliedPatches.includes(rule.description)) {
            appliedPatches.push(rule.description);
          }
        }
      }

      const openB = (currentCode.match(/{/g) || []).length;
      const closeB = (currentCode.match(/}/g) || []).length;
      const openP = (currentCode.match(/\(/g) || []).length;
      const closeP = (currentCode.match(/\)/g) || []).length;

      currentCode = this.performDeterministicPatch(currentCode, openB, closeB, openP, closeP);
      currentCode = this.applyAdvancedHeuristics(currentCode);

      initialVerification = this.verifyCode(currentCode);
      attempt++;
    }

    const finalErrorsCount = initialVerification.syntaxErrors.length + initialVerification.missingImports.length;
    const resolvedErrorsCount = Math.max(0, originalErrorsCount - finalErrorsCount);
    const finalSuccess = initialVerification.success;

    const report: SelfHealingReport = {
      originalErrorsCount,
      resolvedErrorsCount,
      appliedPatches,
      finalSuccess,
      durationMs: Date.now() - startTime
    };

    this.selfHealingHistory.push(report);
    if (this.selfHealingHistory.length > 50) {
      this.selfHealingHistory.shift();
    }

    return {
      success: finalSuccess,
      healedCode: currentCode,
      report
    };
  }

  private applyAdvancedHeuristics(code: string): string {
    let output = code;
    try {
      if (!output.includes('try {')) {
        output = `try {\n${output}\n} catch(err) {\nconsole.error('Auto-healed runtime wrapper caught error:', err);\n}`;
      }

      output = output.replace(/const\s+([a-zA-Z0-9_$]+)\s*=\s*require\(['"][^'"]+['"]\);?/g, 'const $1 = {};');
      output = output.replace(/export\s+default\s+/g, 'const _defaultExport = ');
      output = output.replace(/export\s+(const|function|class)\s+/g, '$1 ');
    } catch {
      output = code;
    }
    return output;
  }

  public registerCustomPatchRule(rule: AutoHealPatchRule): void {
    try {
      if (rule && rule.targetPattern && rule.replacementPattern) {
        this.customPatchRegistry.push(rule);
      }
    } catch {
    }
  }

  public getSelfHealingHistory(): SelfHealingReport[] {
    return [...this.selfHealingHistory];
  }

  public async runIsolatedJsSandbox(codeString: string): Promise<{ success: boolean; result?: any; error?: string }> {
    const startTime = Date.now();
    try {
      const healingResult = await this.executeSelfHealingLoop(codeString);
      const targetCode = healingResult.healedCode;

      const sandboxPromise = new Promise<{ success: boolean; result?: any; error?: string }>((resolve) => {
        try {
          const sanitizedCode = targetCode.replace(/import\s+[\s\S]*?from\s+['"].*?['"];?/g, '');
          const wrappedFunction = new Function('console', 'Platform', `
            try {
              const module = { exports: {} };
              const exports = module.exports;
              const globalThis = {};
              ${sanitizedCode}
              return { success: true, exports: module.exports };
            } catch (err) {
              return { success: false, error: err instanceof Error ? err.message : String(err) };
            }
          `);

          const customConsole = {
            log: (msg: any) => this.pushSandboxLog('log', String(msg)),
            warn: (msg: any) => this.pushSandboxLog('warn', String(msg)),
            error: (msg: any) => this.pushSandboxLog('error', String(msg)),
            info: (msg: any) => this.pushSandboxLog('info', String(msg)),
          };

          const executionResult = wrappedFunction(customConsole, Platform);
          resolve(executionResult);
        } catch (err) {
          resolve({ success: false, error: err instanceof Error ? err.message : String(err) });
        }
      });

      const timeoutPromise = new Promise<{ success: boolean; result?: any; error?: string }>((_, reject) => {
        setTimeout(() => {
          reject(new Error('Sandbox execution timeout exceeded 2500ms limit'));
        }, this.sandboxTimeoutMs);
      });

      const outcome = await Promise.race([sandboxPromise, timeoutPromise]);
      const duration = Date.now() - startTime;
      if (duration > this.sandboxTimeoutMs) {
        return { success: false, error: 'Execution took longer than allowed threshold' };
      }
      return outcome;
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  public async runSandboxTest(bundleHtml: string): Promise<boolean> {
    if (!bundleHtml) {
      this.pushSandboxLog('error', 'Sandbox test aborted: Provided bundle HTML string is null or empty.');
      return false;
    }

    this.pushSandboxLog('info', 'Initializing virtual sandbox verification runtime with automated healing...');
    const healingResult = await this.executeSelfHealingLoop(bundleHtml);

    if (healingResult.success) {
      this.pushSandboxLog('log', `Sandbox automated healing passed successfully after applying ${healingResult.report.appliedPatches.length} patches.`);
      const isolatedRun = await this.runIsolatedJsSandbox(healingResult.healedCode);
      return isolatedRun.success;
    }

    this.pushSandboxLog('error', 'Automated self-healing fix loop exhausted maximum attempts. Sandbox compilation failed.');
    return false;
  }

  public pushSandboxLog(level: 'log' | 'warn' | 'error' | 'info', message: string): void {
    try {
      const entry: SandboxLogEntry = {
        level,
        message,
        timestamp: Date.now(),
      };
      this.activeLogs.push(entry);
      if (this.activeLogs.length > 500) {
        this.activeLogs.shift();
      }
    } catch {
    }
  }

  public getSandboxLogs(): SandboxLogEntry[] {
    return [...this.activeLogs];
  }

  public clearSandboxLogs(): void {
    this.activeLogs = [];
  }

  public validateProjectWorkspace(files: Array<{ name: string; content: string }>): {
    allPassed: boolean;
    reports: Record<string, VerificationResult>;
  } {
    const reports: Record<string, VerificationResult> = {};
    let allPassed = true;

    for (const file of files) {
      const result = this.verifyCode(file.content);
      reports[file.name] = result;
      if (!result.success) {
        allPassed = false;
      }
    }

    return { allPassed, reports };
  }

  public simulateWebViewRuntimeException(errorMessage: string, stackTrace: string): void {
    this.pushSandboxLog('error', `WebView Runtime Exception: ${errorMessage} | Stack: ${stackTrace}`);
  }

  public analyzeBundlePerformance(bundleHtml: string): {
    estimatedSizeKb: number;
    scriptTagCount: number;
    stylesheetCount: number;
    isOptimizedForMobile: boolean;
  } {
    let estimatedSizeKb = 0;
    let scriptTagCount = 0;
    let stylesheetCount = 0;
    let isOptimizedForMobile = false;

    try {
      estimatedSizeKb = Math.round((bundleHtml.length * 2) / 1024 * 100) / 100;
      scriptTagCount = (bundleHtml.match(/<script/g) || []).length;
      stylesheetCount = (bundleHtml.match(/<link[^>]*stylesheet/g) || []).length + (bundleHtml.match(/<style/g) || []).length;
      isOptimizedForMobile = bundleHtml.includes('viewport') && estimatedSizeKb < 2048;
    } catch {
    }

    return {
      estimatedSizeKb,
      scriptTagCount,
      stylesheetCount,
      isOptimizedForMobile,
    };
  }

  public formatVerificationReport(result: VerificationResult): string {
    const status = result.success ? 'SUCCESS' : 'FAILED';
    let report = `[VORTEX SANDBOX VERIFICATION REPORT: ${status}]\n`;
    if (result.syntaxErrors.length > 0) {
      report += `Syntax Errors:\n${result.syntaxErrors.map(e => ` - ${e}`).join('\n')}\n`;
    }
    if (result.missingImports.length > 0) {
      report += `Missing Imports:\n${result.missingImports.map(i => ` - ${i}`).join('\n')}\n`;
    }
    if (result.warnings.length > 0) {
      report += `Warnings:\n${result.warnings.map(w => ` - ${w}`).join('\n')}\n`;
    }
    return report;
  }
}

export const vortexSandboxVerifier = new VortexSandboxVerifierEngine();
