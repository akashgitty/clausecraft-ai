import PDFDocument from 'pdfkit';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle } from 'docx';

const DISCLAIMER = 'Drafted with ClauseCraft AI, an AI drafting assistant. A qualified lawyer should review important agreements before signing.';

export function pdfBuffer({ title, clauses, parties,signatures = [] }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 64, bottom: 64, left: 64, right: 64 }, info: { Title: title, Producer: 'ClauseCraft AI' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.font('Times-Bold').fontSize(20).text(title.toUpperCase(), { align: 'center' });
    doc.moveDown(1.2);
    clauses.forEach((c, i) => {
      doc.font('Times-Bold').fontSize(12).text(`${i + 1}. ${c.title}`, { continued: false });
      doc.moveDown(0.25);
      doc.font('Times-Roman').fontSize(11).text(c.text, { align: 'justify', lineGap: 2 });
      doc.moveDown(0.9);
    });
    doc.moveDown(1.5);
    if (doc.y > 620) doc.addPage();
    doc.font('Times-Bold').fontSize(12).text('SIGNATURES');
    doc.moveDown(1);
    const y = doc.y;
    const list = parties.length ? parties : [{ role: 'Party 1' }, { role: 'Party 2' }];
    list.slice(0, 2).forEach((p, i) => {
      const x = 64 + i * 250;
      const sig = p.signature || (signatures && signatures[i]); if (sig) {
  try {
    const base64 = sig.split(',').pop();
    const imgBuf = Buffer.from(base64, 'base64');
    doc.image(imgBuf, x, y - 5, { width: 130, height: 32 });
  } catch(e) {}
}
      doc.font('Times-Roman').fontSize(11);
      doc.text('_____________________________', x, y + 30, { width: 230 });
      doc.text(p.name ? `${p.name}` : '', x, y + 46, { width: 230 });
      doc.font('Times-Bold').text(p.role, x, y + 60, { width: 230 });
      doc.font('Times-Roman').text('Date: ______________', x, y + 78, { width: 230 });
    });
    doc.page.margins.bottom = 0;
    doc.font('Times-Italic').fontSize(8.5).fillColor('#666').text(DISCLAIMER, 64, 770, { width: 467, align: 'center' });
    doc.end();
  });
}

export async function docxBuffer({ title, clauses, parties = [] }) {
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const borders = { top: none, bottom: none, left: none, right: none };
  const list = parties.length ? parties : [{ role: 'Party 1' }, { role: 'Party 2' }];
  const sigCell = (p) =>
    new TableCell({
      borders, width: { size: 50, type: WidthType.PERCENTAGE },
      children: [
        new Paragraph({ text: '' }), new Paragraph({ text: '' }),
        new Paragraph({ children: [new TextRun('______________________________')] }),
        new Paragraph({ children: [new TextRun({ text: p.name || '', size: 22 })] }),
        new Paragraph({ children: [new TextRun({ text: p.role, bold: true })] }),
        new Paragraph({ children: [new TextRun('Date: ______________')] }),
      ],
    });
  const doc = new Document({
    creator: 'ClauseCraft AI', title,
    styles: { default: { document: { run: { font: 'Times New Roman', size: 22 } } } },
    sections: [{
      children: [
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 300 }, children: [new TextRun({ text: title.toUpperCase(), bold: true, size: 36 })] }),
        ...clauses.flatMap((c, i) => [
          new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 80 }, children: [new TextRun({ text: `${i + 1}. ${c.title}`, bold: true, size: 24 })] }),
          ...String(c.text).split('\n').map((line) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 100 }, children: [new TextRun(line)] })),
        ]),
        new Paragraph({ spacing: { before: 400 }, children: [new TextRun({ text: 'SIGNATURES', bold: true, size: 24 })] }),
        new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ children: list.slice(0, 2).map(sigCell) })] }),
        new Paragraph({ spacing: { before: 400 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: DISCLAIMER, italics: true, size: 17, color: '666666' })] }),
      ],
    }],
  });
  return Packer.toBuffer(doc);
}
