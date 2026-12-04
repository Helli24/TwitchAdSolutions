// Collapses long [AD DEBUG] console logs in issue bodies and comments into a <details> block.
// Used by .github/workflows/collapse-logs.yml; tested by tests/test.js.
//
// Rules: only the log part is touched (text before and after stays as written), only logs with at least
// MIN_LINES lines, and never twice (the summary text marks a body that was already handled).
// Logs pasted inside a code fence keep their fence; logs pasted as plain text get one, so their line
// breaks survive.
'use strict';

const MIN_LINES = 30;
const MARKER = 'collapsed automatically by GitHub Actions';
const LOG_PATTERN = /\[AD DEBUG\]/;

function summaryLine(lineCount) {
    return '<summary>[AD DEBUG] log, ' + lineCount + ' lines (' + MARKER + ')</summary>';
}

function wrap(fenceLines, lineCount) {
    return ['<details>', summaryLine(lineCount), '', ...fenceLines, '', '</details>'];
}

// Returns the new body, or null when nothing has to change.
function collapseLogs(body) {
    if (typeof body !== 'string' || !LOG_PATTERN.test(body) || body.includes(MARKER)) {
        return null;
    }
    const lines = body.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let changed = false;
    let i = 0;
    while (i < lines.length) {
        // A fenced code block: keep it as it is, collapse it when it holds a long log
        const fence = lines[i].match(/^\s*(`{3,}|~{3,})/);
        if (fence) {
            let end = i + 1;
            while (end < lines.length && !lines[end].trim().startsWith(fence[1])) {
                end++;
            }
            const block = lines.slice(i, Math.min(end + 1, lines.length));
            const content = block.slice(1, end < lines.length ? -1 : undefined);
            if (end < lines.length && content.length >= MIN_LINES && content.some((l) => LOG_PATTERN.test(l))) {
                out.push(...wrap(block, content.length));
                changed = true;
            } else {
                out.push(...block);
            }
            i = end + 1;
            continue;
        }
        // Plain text: paragraphs (separated by blank lines) that contain [AD DEBUG] lines form one log,
        // as long as only blank lines lie between them
        if (lines[i].trim() !== '' && paragraphHasLog(lines, i)) {
            const logLines = [];
            let j = i;
            while (j < lines.length) {
                if (lines[j].trim() === '') {
                    let next = j;
                    while (next < lines.length && lines[next].trim() === '') {
                        next++;
                    }
                    if (next < lines.length && !/^\s*(`{3,}|~{3,})/.test(lines[next]) && paragraphHasLog(lines, next)) {
                        j = next;
                        continue;
                    }
                    break;
                }
                if (/^\s*(`{3,}|~{3,})/.test(lines[j])) {
                    break;
                }
                logLines.push(lines[j]);
                j++;
            }
            if (logLines.length >= MIN_LINES) {
                out.push(...wrap(['````text', ...logLines, '````'], logLines.length));
                changed = true;
            } else {
                out.push(...lines.slice(i, j));
            }
            i = j;
            continue;
        }
        out.push(lines[i]);
        i++;
    }
    return changed ? out.join('\n') : null;
}

function paragraphHasLog(lines, start) {
    for (let k = start; k < lines.length && lines[k].trim() !== ''; k++) {
        if (/^\s*(`{3,}|~{3,})/.test(lines[k])) {
            return false;
        }
        if (LOG_PATTERN.test(lines[k])) {
            return true;
        }
    }
    return false;
}

module.exports = { collapseLogs, MIN_LINES, MARKER };

// CLI: node collapse-logs.js <input> <output> — writes <output> and exits 0 when the body changed,
// exits 3 when nothing has to change.
if (require.main === module) {
    const fs = require('fs');
    const [input, output] = process.argv.slice(2);
    const result = collapseLogs(fs.readFileSync(input, 'utf8'));
    if (result === null) {
        process.exit(3);
    }
    fs.writeFileSync(output, result);
}
