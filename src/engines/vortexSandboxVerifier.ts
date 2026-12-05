export interface VerificationResult {
  passed: boolean;
  errors: string[];
  sanitizedCode: string;
}

export function verifyCodeSandbox(filePath: string, rawCode: string): VerificationResult {
  const errors: string[] = [];
  const sanitized = rawCode
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => (line.trim().startsWith('//') ? '' : line))
    .join('\n')
    .trim();

  if (sanitized.length === 0) {
    errors.push('EMPTY_FILE_CONTENT');
    return { passed: false, errors, sanitizedCode: sanitized };
  }

  if (filePath.endsWith('.html')) {
    if (!/<html|<body|<!doctype|<div|<script/i.test(sanitized)) {
      errors.push('INVALID_HTML_STRUCTURE');
    }
    const scriptMatches = sanitized.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi);
    for (const m of scriptMatches) {
      const jsBody = (m[1] || '').trim();
      if (!jsBody) continue;
      try {
        new Function(jsBody);
      } catch (e: any) {
        errors.push(`HTML_SCRIPT_ERR:${e?.message || 'SYNTAX_ERROR'}`);
      }
    }
    return {
      passed: errors.length === 0,
      errors,
      sanitizedCode: sanitized,
    };
  }

  const stack: string[] = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  for (let i = 0; i < sanitized.length; i++) {
    const ch = sanitized[i];
    const prev = sanitized[i - 1] || '';
    const next = sanitized[i + 1] || '';
    if (prev === '\\') continue;
    const isWordApostrophe = /[a-zA-Z]/.test(prev) && /[a-zA-Z]/.test(next);
    if (ch === "'" && !isWordApostrophe && !inDouble && !inTemplate) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && !inTemplate) inDouble = !inDouble;
    else if (ch === '`' && !inSingle && !inDouble) inTemplate = !inTemplate;
    if (inSingle || inDouble || inTemplate) continue;

    if (ch === '(' || ch === '[' || ch === '{') {
      stack.push(ch);
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const top = stack.pop();
      if (top !== pairs[ch]) {
        errors.push(`UNMATCHED_DELIMITER_${ch}_AT_${i}`);
        break;
      }
    }
  }
  if (stack.length > 0) {
    errors.push(`UNCLOSED_DELIMITER_${stack[stack.length - 1]}`);
  }

  if (filePath.endsWith('.json')) {
    try {
      JSON.parse(sanitized);
    } catch (e: any) {
      errors.push(`JSON_PARSE_ERR:${e?.message || 'INVALID_JSON'}`);
    }
  }

  if (filePath.endsWith('.js')) {
    try {
      new Function(sanitized);
    } catch (e: any) {
      errors.push(`JS_SYNTAX_ERR:${e?.message || 'SYNTAX_ERROR'}`);
    }
  }

  return {
    passed: errors.length === 0,
    errors,
    sanitizedCode: sanitized,
  };
}

export function injectWebViewErrorBridge(htmlContent: string): string {
  const bridgeScript = `<script>
window.onerror = function(msg, src, line, col) {
  if (window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'RUNTIME_ERROR', message: String(msg), line: line }));
  }
};
console.error = function() {
  var args = Array.prototype.slice.call(arguments).join(' ');
  if (window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CONSOLE_ERROR', message: args }));
  }
};
</script>`;
  if (htmlContent.includes('<head>')) {
    return htmlContent.replace('<head>', `<head>\n${bridgeScript}`);
  }
  return `${bridgeScript}\n${htmlContent}`;
}
