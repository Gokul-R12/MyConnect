const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");
const AppError = require("./apiError");

const MAX_PDF_ROWS = 2000;

const sanitizeSpreadsheetValue = (value) => {
    if (value === null || value === undefined) {
        return "";
    }
    if (typeof value === "number" || typeof value === "boolean") {
        return value;
    }
    const str = String(value);
    if (/^[=+\-@\t\r]/.test(str)) {
        return `'${str}`;
    }
    return str;
};

const formatExportDate = (val) => {
    if (!val) return "";
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? String(val) : d.toISOString();
};

/**
 * Generates an Excel (.xlsx) workbook buffer with Summary & Data sheets.
 */
const generateXlsxBuffer = async ({ title, metadata, headers, rows }) => {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "MY CONNECT";
    workbook.created = new Date();

    const metaSheet = workbook.addWorksheet("Summary");
    metaSheet.columns = [
        { header: "Property", key: "prop", width: 28 },
        { header: "Value", key: "val", width: 48 },
    ];
    metaSheet.getRow(1).font = { bold: true };
    metaSheet.addRows([
        { prop: "Platform", val: "MY CONNECT — Enterprise Telecalling ERP & CRM" },
        { prop: "Report", val: title },
        { prop: "Generated At", val: metadata?.generatedAt || new Date().toISOString() },
        { prop: "Date Preset", val: metadata?.dateRange?.preset || "all" },
        { prop: "Date From", val: formatExportDate(metadata?.dateRange?.from) || "N/A" },
        { prop: "Date To", val: formatExportDate(metadata?.dateRange?.to) || "N/A" },
        { prop: "Total Records", val: metadata?.totalRecords ?? rows.length },
    ]);

    const dataSheet = workbook.addWorksheet("Report Data", {
        views: [{ state: "frozen", ySplit: 1 }],
    });

    const headerRow = dataSheet.addRow(headers);
    headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
    headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF1E293B" },
    };
    headerRow.alignment = { vertical: "middle", horizontal: "left" };

    const colWidths = headers.map((h) => Math.max(12, String(h).length + 4));

    for (const row of rows) {
        const sanitizedRow = row.map((cell, idx) => {
            const val = sanitizeSpreadsheetValue(cell);
            const len = String(val).length + 3;
            if (len > colWidths[idx]) {
                colWidths[idx] = Math.min(44, len);
            }
            return val;
        });
        dataSheet.addRow(sanitizedRow);
    }

    dataSheet.columns = colWidths.map((width) => ({ width }));
    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
};

/**
 * Generates a paginated landscape PDF report buffer using PDFKit.
 */
const generatePdfBuffer = ({ title, metadata, headers, rows }) =>
    new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({
                layout: "landscape",
                size: "A4",
                margin: 28,
                bufferPages: true,
            });
            const chunks = [];
            doc.on("data", (chunk) => chunks.push(chunk));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            doc.on("error", reject);

            const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
            const bottomLimit = doc.page.height - doc.page.margins.bottom - 24;

            doc.fontSize(15).font("Helvetica-Bold").fillColor("#0f172a").text(`MY CONNECT — ${title}`);
            doc.moveDown(0.2);
            doc.fontSize(9)
                .font("Helvetica")
                .fillColor("#475569")
                .text(
                    `Generated: ${metadata?.generatedAt || new Date().toISOString()}   |   Date Range: ${
                        metadata?.dateRange?.preset || "all"
                    }   |   Records: ${rows.length}`
                );
            doc.moveDown(0.6);

            const renderRows = rows.slice(0, MAX_PDF_ROWS);
            const colWidth = pageWidth / Math.max(1, headers.length);

            const drawHeaderRow = (startY) => {
                doc.save();
                doc.rect(doc.page.margins.left, startY, pageWidth, 20).fill("#1e293b");
                doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(7.5);
                headers.forEach((h, i) => {
                    doc.text(String(h), doc.page.margins.left + i * colWidth + 4, startY + 6, {
                        width: colWidth - 8,
                        height: 12,
                        ellipsis: true,
                        lineBreak: false,
                    });
                });
                doc.restore();
                return startY + 20;
            };

            let y = drawHeaderRow(doc.y);

            renderRows.forEach((row, rowIdx) => {
                if (y + 18 > bottomLimit) {
                    doc.addPage();
                    y = drawHeaderRow(doc.page.margins.top);
                }
                if (rowIdx % 2 === 1) {
                    doc.save();
                    doc.rect(doc.page.margins.left, y, pageWidth, 18).fill("#f8fafc");
                    doc.restore();
                }
                doc.fillColor("#0f172a").font("Helvetica").fontSize(7.5);
                row.forEach((cell, i) => {
                    const textVal =
                        cell === null || cell === undefined ? "" : String(sanitizeSpreadsheetValue(cell));
                    doc.text(textVal, doc.page.margins.left + i * colWidth + 4, y + 5, {
                        width: colWidth - 8,
                        height: 12,
                        ellipsis: true,
                        lineBreak: false,
                    });
                });
                y += 18;
            });

            if (rows.length > MAX_PDF_ROWS) {
                doc.moveDown(0.5);
                doc.fontSize(8)
                    .fillColor("#b45309")
                    .text(
                        `Note: PDF export truncated at ${MAX_PDF_ROWS} rows. Use CSV or Excel export for the full dataset.`
                    );
            }

            const range = doc.bufferedPageRange();
            for (let i = 0; i < range.count; i += 1) {
                doc.switchToPage(i);
                doc.fontSize(7.5)
                    .fillColor("#64748b")
                    .text(
                        `MY CONNECT Enterprise Report · Page ${i + 1} of ${range.count}`,
                        doc.page.margins.left,
                        doc.page.height - doc.page.margins.bottom - 12,
                        { width: pageWidth, align: "right" }
                    );
            }

            doc.end();
        } catch (err) {
            reject(err);
        }
    });

const VALID_EXPORT_FORMATS = new Set(["json", "csv", "xlsx", "pdf"]);

const parseExportFormat = (query = {}) => {
    const fmt = String(query.format || "json").trim().toLowerCase();
    if (!VALID_EXPORT_FORMATS.has(fmt)) {
        throw new AppError(`Invalid export format "${query.format}". Supported: json, csv, xlsx, pdf.`, 400);
    }
    return fmt;
};

module.exports = {
    parseExportFormat,
    generateXlsxBuffer,
    generatePdfBuffer,
};
