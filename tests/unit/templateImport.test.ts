import { describe, expect, it } from 'vitest';
import { draftPdf } from '../../src/lib/pdfDocs';
import {
  cleanText,
  detectFields,
  docxToText,
  docxXmlToText,
  fileToText,
  keyFor,
  makeField,
  mergeFields,
  removeField,
  renameField,
  reviewOf,
  segments,
  toTemplateParts,
} from '../../src/lib/templateImport';
import { fillTemplate } from '../../src/lib/templates';
import { docx, para, sampleDocx, zip } from '../fixtures/docx';

const file = (name: string, bytes: Uint8Array | string) => {
  const b = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  return { name, size: b.length, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer };
};

describe('detectFields', () => {
  it('keeps {{key}} placeholders as fields', () => {
    const s = detectFields('IN THE {{court}}\n{{petitioner_name}} v. State\nAgain {{court}}');
    expect(s.body).toBe('IN THE {{court}}\n{{petitioner_name}} v. State\nAgain {{court}}');
    expect(s.fields.map((f) => [f.key, f.label])).toEqual([
      ['court', 'Court'],
      ['petitioner_name', 'Petitioner name'],
    ]);
  });

  it('turns [square bracket] blanks into fields, one field for the same words', () => {
    const s = detectFields('[Name of petitioner] son of [Father name]\nVerified by [name of petitioner].');
    expect(s.fields.map((f) => f.label)).toEqual(['Name of petitioner', 'Father name']);
    expect(s.body).toBe('{{name_of_petitioner}} son of {{father_name}}\nVerified by {{name_of_petitioner}}.');
  });

  it('leaves citations, footnotes and empty brackets alone', () => {
    const s = detectFields('Reported as [2019] PLD 1 [1] and [ ] and [sic].');
    expect(s.fields).toEqual([]);
    expect(s.body).toBe('Reported as [2019] PLD 1 [1] and [ ] and [sic].');
  });

  it('turns runs of underscores and dots into fields named from the words before them', () => {
    const s = detectFields('FIR No. ______ Police Station ________\nDated ........');
    expect(s.fields.map((f) => f.label)).toEqual(['FIR No.', 'Police Station', 'Dated']);
    expect(s.body).toBe('FIR No. {{fir_no}} Police Station {{police_station}}\nDated {{dated}}');
    expect(s.fields.map((f) => f.orig)).toEqual(['______', '________', '........']);
  });

  it('names a blank at the start of a line from the words after it, and numbers repeats', () => {
    const s = detectFields('______ Petitioner\nName ____ and Name ____');
    expect(s.fields.map((f) => f.label)).toEqual(['Petitioner', 'Name', 'Name (2)']);
  });

  it('keeps dot leaders to a party title ("Ali ......... Petitioner") as text', () => {
    const s = detectFields('[Name of petitioner] ......... Petitioner\nThe State ......... Respondent');
    expect(s.fields.map((f) => f.label)).toEqual(['Name of petitioner']);
    expect(s.body).toBe('{{name_of_petitioner}} ......... Petitioner\nThe State ......... Respondent');
  });

  it('does not touch three dots, short underscores or text inside an existing placeholder', () => {
    const s = detectFields('Wait... a__b {{x}}');
    expect(s.fields.map((f) => f.key)).toEqual(['x']);
    expect(s.body).toBe('Wait... a__b {{x}}');
  });

  it('a blank with no words around it is "Blank n"', () => {
    expect(detectFields('______').fields[0].label).toBe('Blank 1');
  });
});

describe('reviewing fields', () => {
  const base = () => detectFields('Petitioner: [Name] son of ______\nSigned: [Name]\nAccused ______');

  it('rename changes only the label', () => {
    const s = renameField(base(), 'name', 'Petitioner name');
    expect(s.fields[0]).toMatchObject({ key: 'name', label: 'Petitioner name' });
    expect(s.body).toBe(base().body);
  });

  it('merge makes two blanks one field', () => {
    const s0 = base();
    const [, sonOf, accused] = s0.fields;
    const s = mergeFields(s0, accused.key, sonOf.key);
    expect(s.fields.map((f) => f.key)).toEqual(['name', sonOf.key]);
    expect(s.body.match(new RegExp(`\\{\\{${sonOf.key}\\}\\}`, 'g'))).toHaveLength(2);
  });

  it('remove puts the original text back', () => {
    const s = removeField(removeField(base(), 'name'), base().fields[1].key);
    expect(s.body).toBe('Petitioner: [Name] son of ______\nSigned: [Name]\nAccused {{accused}}');
    expect(s.fields.map((f) => f.key)).toEqual(['accused']);
  });

  it('make a field from selected text, at one place or everywhere', () => {
    const text = 'Ali Raza v. The State\nAli Raza is innocent.';
    const one = makeField(detectFields(text), 'Ali Raza', { at: 22 });
    expect(one.body).toBe('Ali Raza v. The State\n{{ali_raza}} is innocent.');
    const all = makeField(detectFields(text), ' Ali Raza ', { all: true, label: 'Petitioner' });
    expect(all.body).toBe('{{petitioner}} v. The State\n{{petitioner}} is innocent.');
    expect(all.fields).toEqual([{ key: 'petitioner', label: 'Petitioner', type: 'text', orig: 'Ali Raza' }]);
  });

  it('make-a-field refuses text that is missing, empty, spans lines or holds a field', () => {
    const s = detectFields('Hello {{name}}\nWorld');
    expect(() => makeField(s, 'Absent')).toThrow(/not in the draft/);
    expect(() => makeField(s, '  ')).toThrow(/Select or type/);
    expect(() => makeField(s, 'Hello\nWorld')).toThrow(/one line/);
    expect(() => makeField(s, '{{name}}')).toThrow(/already contains a field/);
    // Text that only appears inside a placeholder is not in the draft.
    expect(() => makeField(s, 'name')).toThrow(/not in the draft/);
  });

  it('long-answer fields are guessed from their label', () => {
    expect(detectFields('[Grounds of bail]').fields[0].type).toBe('textarea');
    expect(detectFields('[Petitioner]').fields[0].type).toBe('text');
  });

  it('segments split the body into text and fields with their offsets', () => {
    expect(segments('A {{x}} B')).toEqual([
      { text: 'A ', start: 0 },
      { key: 'x', start: 2 },
      { text: ' B', start: 7 },
    ]);
  });

  it('keys are unique, lowercase and safe', () => {
    expect(keyFor('FIR No. & date', [])).toBe('fir_no_date');
    expect(keyFor('Court', ['court'])).toBe('court_2');
    expect(keyFor('درخواست گزار', [])).toBe('field');
  });

  it('toTemplateParts drops unused fields and orders them by first use; reviewOf reopens a template', () => {
    const parts = toTemplateParts({ body: 'B {{b}} A {{a}} {{c}}', fields: [{ key: 'a', label: 'A', type: 'text' }, { key: 'b', label: '', type: 'date' }, { key: 'gone', label: 'G', type: 'text' }] });
    expect(parts.fields).toEqual([
      { key: 'b', label: 'B', type: 'date' },
      { key: 'a', label: 'A', type: 'text' },
      { key: 'c', label: 'C', type: 'text' },
    ]);
    expect(reviewOf(parts).fields.map((f) => f.key)).toEqual(['b', 'a', 'c']);
    expect(() => toTemplateParts({ body: '  ', fields: [] })).toThrow(/empty/);
  });
});

describe('reading uploaded drafts', () => {
  it('a .txt file: BOM, Windows line endings and tabs tidied', async () => {
    const text = await fileToText(file('bail.txt', '﻿IN THE COURT\r\n\r\nName:\t______  \r\n'));
    expect(text).toBe('IN THE COURT\n\nName:    ______');
  });

  it('a UTF-16 .txt file (as Notepad sometimes saves) is read too', async () => {
    const s = 'درخواست ضمانت [Name]';
    const b = new Uint8Array(2 + s.length * 2);
    b[0] = 0xff;
    b[1] = 0xfe;
    for (let i = 0; i < s.length; i++) {
      b[2 + i * 2] = s.charCodeAt(i) & 0xff;
      b[3 + i * 2] = s.charCodeAt(i) >> 8;
    }
    expect(await fileToText(file('urdu.txt', b))).toBe(s);
  });

  it('old .doc, .pdf and other files are refused with what to do instead', async () => {
    await expect(fileToText(file('old.doc', 'x'))).rejects.toThrow(/save it as \.docx/);
    await expect(fileToText(file('scan.pdf', 'x'))).rejects.toThrow(/\.docx and \.txt/);
    await expect(fileToText(file('pic.png', 'x'))).rejects.toThrow(/\.docx and \.txt/);
  });

  it('a .docx: paragraphs, split runs, tabs, & entities and list numbering come across', async () => {
    const text = await fileToText(file('Bail petition.docx', sampleDocx()));
    expect(text).toBe(
      [
        'IN THE COURT OF [Name of Court]',
        '',
        '[Name of petitioner] ......... Petitioner',
        'VERSUS',
        'The State ......... Respondent',
        'FIR No. ______    Police Station ________',
        '1. That the petitioner is innocent & has been falsely implicated.',
        '2. That the investigation is complete.',
        '    (a) No previous record.',
        'Through {{advocate}}',
      ].join('\n'),
    );
  });

  it('a .docx stored without compression is read as well', async () => {
    const bytes = zip({ 'word/document.xml': '<w:document><w:body><w:p><w:r><w:t>Plain</w:t></w:r></w:p></w:body></w:document>' }, false);
    expect(await docxToText(bytes)).toBe('Plain');
  });

  it('a broken or non-Word zip says it cannot be read', async () => {
    await expect(fileToText(file('x.docx', 'not a zip at all'))).rejects.toThrow(/could not be read as a Word document/);
    await expect(fileToText(file('x.docx', zip({ 'other.xml': '<a/>' })))).rejects.toThrow(/could not be read as a Word document/);
  });

  it('deleted text, field codes and line breaks inside a paragraph', () => {
    const xml =
      '<w:body><w:p><w:r><w:t>Keep</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:br/><w:t xml:space="preserve"> next &lt;line&gt;</w:t></w:r></w:p><w:p/></w:body>';
    expect(docxXmlToText(xml)).toBe('Keep\n next <line>\n');
  });

  it('a text box does not swallow the paragraph it is attached to, and its words come once, after it', () => {
    const run = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`;
    const box = (...ps: string[]) => `<w:txbxContent>${ps.map((p) => `<w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run(p)}</w:p>`).join('')}</w:txbxContent>`;
    // Word writes the box twice: once for new versions, once (Fallback) for old ones
    const modern = (...ps: string[]) =>
      `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx>${box(...ps)}</wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:textbox>${box(...ps)}</v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r>`;
    const old = (...ps: string[]) => `<w:r><w:pict><v:shape><v:textbox>${box(...ps)}</v:textbox></v:shape></w:pict></w:r>`;
    const next = `<w:p>${run('Next.')}</w:p>`;
    const text = (p: string) => docxXmlToText(`<w:body>${p}${next}</w:body>`).split('\n');
    expect(text(`<w:p>${run('Before')}${modern('Court fee', 'Rs. 500')}${run(' that the petitioner is a law-abiding citizen.')}</w:p>`)).toEqual([
      'Before that the petitioner is a law-abiding citizen.',
      'Court fee',
      'Rs. 500',
      'Next.',
    ]);
    // anchored at the start of the paragraph, and the older form with no wrapper
    expect(text(`<w:p>${modern('Stamp')}${run('1. That the facts are these.')}</w:p>`)).toEqual(['1. That the facts are these.', 'Stamp', 'Next.']);
    expect(text(`<w:p>${old('Stamp')}${run('1. That the facts are these.')}</w:p>`)).toEqual(['1. That the facts are these.', 'Stamp', 'Next.']);
  });

  it('custom tab stops are layout, not typed tabs', () => {
    const stops = '<w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/><w:tab w:val="left" w:pos="1440"/><w:tab w:val="right" w:pos="9000"/></w:tabs></w:pPr>';
    expect(docxXmlToText(`<w:body><w:p>${stops}<w:r><w:t>IN THE LAHORE</w:t><w:tab/><w:t>HIGH COURT</w:t></w:r></w:p></w:body>`)).toBe('IN THE LAHORE\tHIGH COURT');
  });

  it('cleanText keeps Urdu joiners but drops zero-width spaces and non-breaking spaces', () => {
    expect(cleanText('a​b c‌d\n\n\n\n\ne')).toBe('ab c‌d\n\n\ne');
  });
});

describe('a .docx draft becomes a template that fills and exports like a built-in one', () => {
  it('upload → detect → save parts → fill → PDF', async () => {
    const text = await fileToText(file('bail.docx', sampleDocx()));
    let s = detectFields(text);
    expect(s.fields.map((f) => f.label)).toEqual(['Name of Court', 'Name of petitioner', 'FIR No.', 'Police Station', 'Advocate']);
    s = renameField(s, 'name_of_court', 'Court');
    const parts = toTemplateParts(s);
    const filled = fillTemplate(parts.body, parts.fields, { name_of_court: 'SESSIONS COURT LAHORE', name_of_petitioner: 'Ali Raza', fir_no: '123/2026', advocate: 'A. Advocate' });
    expect(filled).toContain('IN THE COURT OF SESSIONS COURT LAHORE');
    expect(filled).toContain('Ali Raza ......... Petitioner');
    expect(filled).toContain('FIR No. 123/2026    Police Station [Police Station]');
    const pdf = await draftPdf('Bail petition', filled);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
  });

  it('a .docx whose list has no numbering part still reads, numbered 1, 2, 3', async () => {
    const bytes = zip({ 'word/document.xml': `<w:document><w:body>${para('One', { numId: 4 })}${para('Two', { numId: 4 })}</w:body></w:document>` });
    expect(await docxToText(bytes)).toBe('1. One\n2. Two');
    expect(docx([para('x')]).length).toBeGreaterThan(100);
  });
});
