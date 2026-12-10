/**
 * Parses RFC-4180 compliant CSV text into header keys and row objects.
 * Supports UTF-8 BOM, quoted fields, escaped quotes (""), and CRLF/LF newlines.
 */
const parseCsvRows = (rawText) => {
    if (typeof rawText !== "string") {
        return { headers: [], rows: [] };
    }

    const text = rawText.replace(/^\uFEFF/, "");
    const matrix = [];
    let currentRow = [];
    let currentField = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        const next = text[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                currentField += '"';
                i += 1;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                currentField += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ",") {
            currentRow.push(currentField);
            currentField = "";
        } else if (ch === "\r" && next === "\n") {
            currentRow.push(currentField);
            matrix.push(currentRow);
            currentRow = [];
            currentField = "";
            i += 1;
        } else if (ch === "\n" || ch === "\r") {
            currentRow.push(currentField);
            matrix.push(currentRow);
            currentRow = [];
            currentField = "";
        } else {
            currentField += ch;
        }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
        currentRow.push(currentField);
        matrix.push(currentRow);
    }

    const nonEmptyMatrix = matrix.filter((row) => row.some((cell) => cell.trim() !== ""));
    if (nonEmptyMatrix.length === 0) {
        return { headers: [], rows: [] };
    }

    const headers = nonEmptyMatrix[0].map((h) => h.trim());
    const rows = nonEmptyMatrix.slice(1).map((cells, idx) => {
        const record = {};
        for (let c = 0; c < headers.length; c += 1) {
            const key = headers[c];
            if (key) {
                record[key] = (cells[c] ?? "").trim();
            }
        }
        return {
            rowNumber: idx + 2, // 1-indexed including header row
            raw: record,
        };
    });

    return { headers, rows };
};

const normalizeHeaderName = (header) => {
    return String(header || "")
        .trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, "");
};

module.exports = {
    parseCsvRows,
    normalizeHeaderName,
};
