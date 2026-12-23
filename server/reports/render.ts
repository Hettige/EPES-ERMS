import PDFDocument from 'pdfkit';
import writeExcelFile from 'write-excel-file/node';
import type { Report, Section } from './build.ts';

const DEEP = '#0f1b2d', BRAND = '#1e3a5f', ACCENT = '#1d4ed8', INK = '#111827', MUTED = '#5b6472', LINE = '#e2e6ec', TINT = '#f1f4f8';
const ORG = 'Employee Performance Evaluation and Electronic Records Management System';

/** The built-in PDF fonts cover Latin text only. */
const latin = (v: unknown) => String(v).replace(/\u2192/g, '->').replace(/[^\x20-\x7e\xa0-\xff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\n]/g, '?');

export function toPdf(report: Report): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true,
    info: { Title: `${report.title} - EPES & ERMS`, Author: latin(report.generatedBy) } });
  const chunks: Buffer[] = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  const left = 36, width = doc.page.width - 72, bottom = () => doc.page.height - 56;

  // Letterhead
  doc.rect(0, 0, doc.page.width, 78).fill(DEEP);
  doc.rect(0, 78, doc.page.width, 4).fill(ACCENT);
  doc.roundedRect(left, 16, 46, 46, 2).lineWidth(1.5).stroke(ACCENT);
  doc.fill('#fff').font('Helvetica-Bold').fontSize(11).text('EPES\nERMS', left, 25, { width: 46, align: 'center' });
  doc.fill('#fff').font('Helvetica-Bold').fontSize(19).text(report.title, left + 62, 20);
  doc.font('Helvetica').fontSize(10).text(`${ORG}  |  Confidential when exported`, left + 62, 46);
  doc.y = 96;
  doc.fill(MUTED).fontSize(9).text(latin(`Generated ${report.generatedAt} by ${report.generatedBy}`), left, doc.y);
  doc.text(latin(report.filters.length ? `Filters: ${report.filters.join('  |  ')}` : 'Filters: none (all records you may see)'), left, doc.y + 2, { width });

  // Key figures
  const gap = 8, box = (width - gap * (report.summary.length - 1)) / report.summary.length;
  const top = doc.y + 10;
  report.summary.forEach(([label, value], i) => {
    const x = left + i * (box + gap);
    doc.roundedRect(x, top, box, 44, 6).fill(TINT);
    doc.fill(DEEP).font('Helvetica-Bold').fontSize(17).text(String(value), x + 8, top + 8, { width: box - 16 });
    doc.fill(MUTED).font('Helvetica').fontSize(8).text(label, x + 8, top + 29, { width: box - 16 });
  });
  doc.y = top + 60;

  const table = (section: Section) => {
    const total = section.widths.reduce((a, b) => a + b, 0);
    const widths = section.widths.map((w) => (w / total) * width);
    const height = (cells: (string | number)[], font: string) => {
      doc.font(font).fontSize(8.5);
      return Math.max(...cells.map((c, i) => doc.heightOfString(latin(c), { width: widths[i] - 8 }))) + 9;
    };
    const draw = (cells: (string | number)[], font: string, colour: string, fill?: string) => {
      const h = height(cells, font), y = doc.y;
      if (fill) doc.rect(left, y, width, h).fill(fill);
      doc.fill(colour).font(font).fontSize(8.5);
      let x = left;
      cells.forEach((c, i) => { doc.text(latin(c), x + 4, y + 5, { width: widths[i] - 8 }); x += widths[i]; });
      doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).stroke(LINE);
      doc.x = left;
      doc.y = y + h;
    };
    const head = () => draw(section.columns, 'Helvetica-Bold', '#fff', BRAND);

    if (doc.y + 70 > bottom()) { doc.addPage(); doc.y = 36; }
    doc.fill(INK).font('Helvetica-Bold').fontSize(12).text(section.title, left, doc.y + 6);
    doc.y += 4;
    head();
    if (!section.rows.length) draw(['No records match these filters.', ...section.columns.slice(1).map(() => '')], 'Helvetica', MUTED);
    section.rows.forEach((row, i) => {
      if (doc.y + height(row, 'Helvetica') > bottom()) { doc.addPage(); doc.y = 36; head(); }
      draw(row, 'Helvetica', INK, i % 2 ? '#f7f8fa' : undefined);
    });
    doc.y += 12;
  };
  report.sections.forEach(table);

  const pages = doc.bufferedPageRange().count;
  for (let i = 0; i < pages; i++) {
    doc.switchToPage(i);
    // Writing below the bottom margin would otherwise start a new page.
    doc.page.margins.bottom = 0;
    doc.fill(MUTED).font('Helvetica').fontSize(8)
      .text('EPES & ERMS - internal document', left, doc.page.height - 30, { lineBreak: false })
      .text(`Page ${i + 1} of ${pages}`, left, doc.page.height - 30, { width, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}

export function toExcel(report: Report): Promise<Buffer> {
  const bold = (value: string | number, extra: object = {}) => ({ value, fontWeight: 'bold' as const, ...extra });
  const overview = [
    [bold(report.title, { fontSize: 16, textColor: DEEP })], [ORG], [`Generated ${report.generatedAt} by ${report.generatedBy}`],
    [report.filters.length ? `Filters: ${report.filters.join(' | ')}` : 'Filters: none'], [],
    ...report.summary.map(([label, value]) => [bold(label), value]),
  ];
  const sheets = report.sections.map((section) => ({
    sheet: section.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31),
    data: [
      section.columns.map((c) => bold(c, { backgroundColor: BRAND, textColor: '#ffffff' })),
      ...section.rows,
    ],
    columns: section.widths.map((w) => ({ width: Math.max(w, 8) })),
    stickyRowsCount: 1,
  }));
  return writeExcelFile([{ sheet: 'Overview', data: overview, columns: [{ width: 28 }, { width: 18 }] }, ...sheets]).toBuffer();
}

export function toCsv(report: Report): string {
  // Prefix cells that a spreadsheet would treat as formulas.
  const cell = (v: unknown) => `"${String(v).replace(/^[=+\-@\t\r](?!$)/, "'$&").replaceAll('"', '""')}"`;
  const line = (cells: unknown[]) => cells.map(cell).join(',');
  const parts = report.sections.map((s) => [line([s.title]), line(s.columns), ...s.rows.map(line)].join('\r\n'));
  return '\ufeff' + parts.join('\r\n\r\n');
}
