import PDFDocument from 'pdfkit';
import type { Statement } from './statements.service.js';

// A4 in points, with 40pt margins.
const MARGIN = 40;
const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const WIDTH = PAGE_WIDTH - 2 * MARGIN;
/** Leave room for the footer. */
const BOTTOM = PAGE_HEIGHT - MARGIN - 30;

const GREY = '#666666';
const LINE = '#d0d0d0';

/** Table columns: label, width, and whether the cell is right-aligned. */
const COLUMNS = [
  { label: 'Date', width: 84, right: false },
  { label: 'Receipt no.', width: 100, right: false },
  { label: 'Description', width: 125, right: false },
  { label: 'Money in', width: 68, right: true },
  { label: 'Money out', width: 68, right: true },
  { label: 'Balance', width: 70, right: true },
] as const;
const PAD = 4;
const FONT_SIZE = 8.5;

/**
 * Draws a statement as an A4 PDF: who and which account, the month's
 * totals, then every entry with the running balance, and page numbers.
 * Uses the PDF built-in Helvetica, which covers Latin-script names.
 */
export function renderStatementPdf(s: Statement): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    bufferPages: true,
    info: {
      Title: `Statement ${s.account.accountNumber} ${s.month}`,
      Author: s.organisation,
      Subject: `Account statement for ${s.saver.fullName}`,
    },
  });
  const done = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  header(doc, s);
  table(doc, s);
  footers(doc, s);
  doc.end();
  return done;
}

function header(doc: PDFKit.PDFDocument, s: Statement) {
  const cur = s.account.currency;
  doc.font('Helvetica-Bold').fontSize(16).text(s.organisation, MARGIN, MARGIN);
  doc
    .font('Helvetica')
    .fontSize(11)
    .fillColor(GREY)
    .text(`Account statement, ${monthName(s.month)}`)
    .fillColor('black');
  doc.moveDown(1);

  const top = doc.y;
  const details: [string, string][] = [
    ['Name', s.saver.fullName],
    ['Customer no.', s.saver.customerNumber ?? '-'],
    ['Account no.', s.account.accountNumber],
    ['Currency', `${cur} (${s.account.currencyName})`],
    [
      'Period',
      `${s.from} to ${s.to}${s.partial ? ' (month not over yet)' : ''}`,
    ],
  ];
  doc.fontSize(9);
  for (const [label, value] of details) {
    const y = doc.y;
    doc.font('Helvetica').fillColor(GREY).text(label, MARGIN, y, { width: 80 });
    doc
      .font('Helvetica')
      .fillColor('black')
      .text(value, MARGIN + 85, y, {
        width: WIDTH / 2,
      });
    doc.moveDown(0.25);
  }
  const afterDetails = doc.y;

  // Totals box on the right.
  const boxX = MARGIN + WIDTH - 200;
  const totals: [string, string, boolean][] = [
    ['Opening balance', s.openingBalanceFormatted, false],
    ['Money in', s.moneyInFormatted, false],
    ['Money out', s.moneyOutFormatted, false],
    [
      s.partial ? 'Balance so far' : 'Closing balance',
      s.closingBalanceFormatted,
      true,
    ],
  ];
  doc
    .roundedRect(boxX, top - 4, 200, totals.length * 16 + 8, 3)
    .strokeColor(LINE)
    .stroke();
  totals.forEach(([label, value, bold], i) => {
    const y = top + i * 16;
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(9)
      .fillColor(bold ? 'black' : GREY)
      .text(label, boxX + 8, y, { width: 90 });
    doc
      .fillColor('black')
      .text(`${cur} ${value}`, boxX + 98, y, { width: 94, align: 'right' });
  });

  doc.x = MARGIN;
  doc.y = Math.max(afterDetails, top + totals.length * 16 + 8) + 18;
}

function table(doc: PDFKit.PDFDocument, s: Statement) {
  doc
    .font('Helvetica')
    .fontSize(FONT_SIZE)
    .fillColor(GREY)
    .text(`Amounts in ${s.account.currency}`, MARGIN, doc.y, {
      width: WIDTH,
      align: 'right',
    })
    .fillColor('black');
  doc.moveDown(0.3);
  columnHeads(doc);
  row(
    doc,
    [s.from, '', 'Opening balance', '', '', s.openingBalanceFormatted],
    true,
  );

  if (s.lines.length === 0) {
    doc
      .font('Helvetica-Oblique')
      .fontSize(FONT_SIZE)
      .fillColor(GREY)
      .text('No transactions this month.', MARGIN + PAD, doc.y + 6)
      .fillColor('black');
    doc.y += 6;
  }
  for (const line of s.lines) {
    row(doc, [
      `${line.date} ${line.time}`,
      line.receiptNumber,
      line.description,
      line.moneyInFormatted ?? '',
      line.moneyOutFormatted ?? '',
      line.balanceFormatted,
    ]);
  }
  row(
    doc,
    [
      s.to,
      '',
      s.partial ? 'Balance so far' : 'Closing balance',
      s.moneyInFormatted,
      s.moneyOutFormatted,
      s.closingBalanceFormatted,
    ],
    true,
  );
}

function columnHeads(doc: PDFKit.PDFDocument) {
  const y = doc.y;
  doc.rect(MARGIN, y, WIDTH, 18).fill('#f0f0f0').fillColor('black');
  let x = MARGIN;
  doc.font('Helvetica-Bold').fontSize(FONT_SIZE);
  for (const col of COLUMNS) {
    doc.text(col.label, x + PAD, y + 5, {
      width: col.width - 2 * PAD,
      align: col.right ? 'right' : 'left',
      lineBreak: false,
    });
    x += col.width;
  }
  doc.y = y + 18;
}

function row(doc: PDFKit.PDFDocument, cells: string[], bold = false) {
  doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(FONT_SIZE);
  const height =
    Math.max(
      ...cells.map((text, i) =>
        doc.heightOfString(text || ' ', { width: COLUMNS[i].width - 2 * PAD }),
      ),
    ) +
    2 * PAD;

  if (doc.y + height > BOTTOM) {
    doc.addPage();
    doc.y = MARGIN;
    columnHeads(doc);
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(FONT_SIZE);
  }

  const y = doc.y;
  let x = MARGIN;
  cells.forEach((text, i) => {
    const col = COLUMNS[i];
    doc.text(text, x + PAD, y + PAD, {
      width: col.width - 2 * PAD,
      align: col.right ? 'right' : 'left',
    });
    x += col.width;
  });
  doc
    .moveTo(MARGIN, y + height)
    .lineTo(MARGIN + WIDTH, y + height)
    .lineWidth(0.5)
    .strokeColor(LINE)
    .stroke();
  doc.x = MARGIN;
  doc.y = y + height;
}

/** Page numbers and a note on every page, drawn once all pages exist. */
function footers(doc: PDFKit.PDFDocument, s: Statement) {
  const range = doc.bufferedPageRange();
  const generated = s.generatedAt.toISOString().slice(0, 16).replace('T', ' ');
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    // Writing below the bottom margin would otherwise start a new page.
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(GREY)
      .text(
        `Only approved transactions are shown. Times are in ${s.timeZone}. Generated ${generated} UTC.`,
        MARGIN,
        PAGE_HEIGHT - MARGIN - 10,
        { width: WIDTH - 80, lineBreak: false },
      )
      .text(
        `Page ${i - range.start + 1} of ${range.count}`,
        MARGIN + WIDTH - 80,
        PAGE_HEIGHT - MARGIN - 10,
        { width: 80, align: 'right', lineBreak: false },
      );
    doc.page.margins.bottom = bottomMargin;
  }
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** 2026-11 -> "November 2026". */
function monthName(month: string) {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
