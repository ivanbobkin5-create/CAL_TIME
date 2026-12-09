import * as XLSX from 'xlsx';
import { smartDecodeFile } from '../../../utils/fileEncodingDetector';

export interface ExtractedSpreadsheetSource {
  kind: 'tables' | 'bazis_xml' | 'text';
  tables: string[][][];
  text?: string;
  rawTextPreview: string;
}

const WIN1252_REVERSE_MAP: Record<number, number> = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
  0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92,
  0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C,
  0x017E: 0x9E, 0x0178: 0x9F
};

/**
 * Fixes strings where Windows-1251 bytes were mistakenly interpreted as Latin-1 / Windows-1252
 * (common in older BIFF5 .xls exports from 1C / Bazis-Smeta without codepage records).
 */
export function fixWindows1251Mojibake(raw: string): string {
  if (!raw) return '';
  // If string already has valid Cyrillic characters, leave it alone
  if (/[а-яА-ЯёЁ]/.test(raw)) return raw;

  // Check if string has >= 2 high Latin-1 characters typical of CP1251 mojibake
  const highLatinMatches = raw.match(/[\u00C0-\u00FF]/g);
  if (!highLatinMatches || highLatinMatches.length < 2) return raw;

  try {
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const code = raw.charCodeAt(i);
      if (code <= 0xff) {
        bytes[i] = code;
      } else if (WIN1252_REVERSE_MAP[code] !== undefined) {
        bytes[i] = WIN1252_REVERSE_MAP[code];
      } else {
        // Not pure single-byte Latin1/Win1252 mojibake
        return raw;
      }
    }
    const decoded = new TextDecoder('windows-1251').decode(bytes);
    if (/[а-яА-ЯёЁ]/.test(decoded)) {
      return decoded;
    }
  } catch {
    // Ignore decode failure
  }
  return raw;
}

export function cleanCellValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? '' : val.toLocaleDateString('ru-RU');
  }
  const str = String(val).replace(/\u00A0/g, ' ').trim();
  return fixWindows1251Mojibake(str);
}

function isZipBinary(uint8: Uint8Array): boolean {
  return uint8.length >= 4 && uint8[0] === 0x50 && uint8[1] === 0x4b && uint8[2] === 0x03 && uint8[3] === 0x04;
}

function isOle2Binary(uint8: Uint8Array): boolean {
  return (
    uint8.length >= 8 &&
    uint8[0] === 0xd0 &&
    uint8[1] === 0xcf &&
    uint8[2] === 0x11 &&
    uint8[3] === 0xe0 &&
    uint8[4] === 0xa1 &&
    uint8[5] === 0xb1 &&
    uint8[6] === 0x1a &&
    uint8[7] === 0xe1
  );
}

function extractHtmlTables(htmlText: string): string[][][] {
  if (typeof DOMParser === 'undefined') return [];
  try {
    // If MHTML, strip headers before first <html or <table
    let cleanHtml = htmlText;
    const htmlStart = cleanHtml.search(/<!doctype|<html|<table/i);
    if (htmlStart > 0) {
      cleanHtml = cleanHtml.slice(htmlStart);
    }

    const doc = new DOMParser().parseFromString(cleanHtml, 'text/html');
    const tableEls = Array.from(doc.querySelectorAll('table'));
    const extracted: string[][][] = [];

    for (const table of tableEls) {
      // Skip outer wrapper tables that simply nest inner data tables
      if (table.querySelector('table')) continue;

      const rows: string[][] = [];
      const trs = Array.from(table.querySelectorAll('tr'));
      for (const tr of trs) {
        const rowCells: string[] = [];
        const cells = Array.from(tr.children).filter(
          el => el.tagName === 'TD' || el.tagName === 'TH'
        );
        for (const cell of cells) {
          const text = (cell.textContent || '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
          const colspan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
          rowCells.push(text);
          for (let c = 1; c < colspan; c++) {
            rowCells.push('');
          }
        }
        if (rowCells.some(Boolean)) {
          rows.push(rowCells);
        }
      }
      if (rows.length > 0) {
        extracted.push(rows);
      }
    }
    return extracted;
  } catch (e) {
    console.warn('HTML table extraction failed:', e);
    return [];
  }
}

function extractSpreadsheetMlTables(xmlText: string): string[][][] {
  if (typeof DOMParser === 'undefined') return [];
  try {
    const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
    const worksheets = Array.from(doc.getElementsByTagNameNS('*', 'Worksheet'));
    const fallbackSheets = worksheets.length > 0 ? worksheets : Array.from(doc.getElementsByTagName('Worksheet'));

    const tables: string[][][] = [];
    for (const ws of fallbackSheets) {
      const tableEl =
        ws.getElementsByTagNameNS('*', 'Table')[0] || ws.getElementsByTagName('Table')[0];
      if (!tableEl) continue;

      const rowEls = Array.from(tableEl.children).filter(el => el.localName === 'Row');
      const rows: string[][] = [];

      for (const rowEl of rowEls) {
        const rowArr: string[] = [];
        let colCursor = 0;
        const cellEls = Array.from(rowEl.children).filter(el => el.localName === 'Cell');

        for (const cellEl of cellEls) {
          const ssIndex =
            cellEl.getAttribute('ss:Index') || cellEl.getAttribute('Index');
          if (ssIndex) {
            const targetIdx = Math.max(0, parseInt(ssIndex, 10) - 1);
            while (colCursor < targetIdx) {
              rowArr.push('');
              colCursor++;
            }
          }

          const dataEl = Array.from(cellEl.children).find(el => el.localName === 'Data');
          const rawText = (dataEl ? dataEl.textContent : cellEl.textContent) || '';
          const cleaned = rawText.replace(/\u00A0/g, ' ').trim();
          rowArr.push(cleaned);
          colCursor++;

          const mergeAcross = parseInt(
            cellEl.getAttribute('ss:MergeAcross') || cellEl.getAttribute('MergeAcross') || '0',
            10
          );
          if (mergeAcross > 0) {
            for (let m = 0; m < mergeAcross; m++) {
              rowArr.push('');
              colCursor++;
            }
          }
        }

        if (rowArr.some(Boolean)) {
          rows.push(rowArr);
        }
      }

      if (rows.length > 0) {
        tables.push(rows);
      }
    }
    return tables;
  } catch (e) {
    console.warn('SpreadsheetML extraction failed:', e);
    return [];
  }
}

/**
 * Extracts normalized 2D tables or XML/text cleanly from any uploaded hardware/kitting file.
 * Prevents binary .xlsx/.xls files from ever falling back to raw ZIP/XML text parsing.
 */
export async function extractSpreadsheetSource(file: File): Promise<ExtractedSpreadsheetSource> {
  const buffer = await file.arrayBuffer();
  const uint8 = new Uint8Array(buffer);
  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  const zipBin = isZipBinary(uint8);
  const ole2Bin = isOle2Binary(uint8);

  // 1. Check text-based formats disguised as .xls / .xml / .html before binary Workbook reading
  if (!zipBin && !ole2Bin) {
    const decoded = await smartDecodeFile(uint8);
    const trimmed = decoded.text.trim();
    const prefixLower = trimmed.slice(0, 1500).toLowerCase();

    // Bazis unified XML
    if (
      (prefixLower.startsWith('<?xml') || prefixLower.startsWith('<')) &&
      decoded.text.includes('<Изделие>') &&
      decoded.text.includes('<СписокЭлементов>')
    ) {
      return {
        kind: 'bazis_xml',
        tables: [],
        text: decoded.text,
        rawTextPreview: decoded.text.slice(0, 1000)
      };
    }

    // SpreadsheetML 2003 XML (often exported by Bazis/1C with .xls or .xml extension)
    if (
      (prefixLower.includes('<workbook') || prefixLower.includes('urn:schemas-microsoft-com:office:spreadsheet')) &&
      prefixLower.includes('<worksheet')
    ) {
      const mlTables = extractSpreadsheetMlTables(decoded.text);
      if (mlTables.length > 0) {
        return {
          kind: 'tables',
          tables: mlTables,
          rawTextPreview: mlTables[0].slice(0, 15).map(r => r.join('\t')).join('\n')
        };
      }
    }

    // HTML / MHTML saved as .xls or .html (very common in 1C / Bazis-Smeta)
    if (
      prefixLower.startsWith('<!doctype') ||
      prefixLower.startsWith('<html') ||
      prefixLower.startsWith('<table') ||
      (prefixLower.includes('mime-version:') && prefixLower.includes('<table'))
    ) {
      const htmlTables = extractHtmlTables(decoded.text);
      if (htmlTables.length > 0) {
        return {
          kind: 'tables',
          tables: htmlTables,
          rawTextPreview: htmlTables[0].slice(0, 15).map(r => r.join('\t')).join('\n')
        };
      }
    }

    // Generic XML item tags (<item>/<part>/<позиция>/<элемент>)
    if (ext === 'xml' || prefixLower.startsWith('<?xml') || (prefixLower.startsWith('<') && /<\/(?:item|part|element|row|позиция|деталь|фурнитура|материал)>/i.test(decoded.text))) {
      const xmlRows: string[][] = [];
      const tagRegex = /<(?:item|part|element|row|позиция|деталь|фурнитура|материал)[\s>]([\s\S]*?)<\/(?:item|part|element|row|позиция|деталь|фурнитура|материал)>/gi;
      let match;
      while ((match = tagRegex.exec(decoded.text)) !== null) {
        const block = match[1];
        const nameMatch = block.match(/<(?:name|наименование|название)>([^<]+)<\//i);
        const qtyMatch = block.match(/<(?:count|quantity|кол-во|количество)>([^<]+)<\//i);
        const artMatch = block.match(/<(?:code|article|арт|артикул)>([^<]+)<\//i);
        const unitMatch = block.match(/<(?:unit|ед|ед_изм)>([^<]+)<\//i);
        const catMatch = block.match(/<(?:category|group|группа)>([^<]+)<\//i);

        if (nameMatch) {
          xmlRows.push([
            artMatch ? artMatch[1].trim() : '',
            nameMatch[1].trim(),
            unitMatch ? unitMatch[1].trim() : 'шт',
            qtyMatch ? qtyMatch[1].trim() : '1',
            catMatch ? catMatch[1].trim() : ''
          ]);
        }
      }
      if (xmlRows.length > 0) {
        const withHeader = [
          ['Артикул', 'Наименование', 'Ед. изм.', 'Количество', 'Категория'],
          ...xmlRows
        ];
        return {
          kind: 'tables',
          tables: [withHeader],
          rawTextPreview: withHeader.slice(0, 15).map(r => r.join('\t')).join('\n')
        };
      }
    }

    // Plain CSV / TSV / TXT
    return {
      kind: 'text',
      tables: [],
      text: decoded.text,
      rawTextPreview: decoded.text.slice(0, 1000)
    };
  }

  // 2. Binary Excel (.xlsx, .xlsm, .xlsb, .xls)
  if (zipBin || ole2Bin || ['xlsx', 'xls', 'xlsm', 'xlsb'].includes(ext)) {
    const tryReadWorkbook = (codepage?: number): string[][][] => {
      const workbook = XLSX.read(uint8, {
        type: 'array',
        cellDates: true,
        ...(codepage ? { codepage } : {})
      });
      const sheetTables: string[][][] = [];
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) continue;
        const rawRows: any[][] = XLSX.utils.sheet_to_json(sheet, {
          header: 1,
          raw: false,
          defval: ''
        });
        const cleaned = rawRows
          .filter(r => Array.isArray(r) && r.some(c => c !== null && c !== undefined && String(c).trim() !== ''))
          .map(r => r.map(cleanCellValue));
        if (cleaned.length > 0) {
          sheetTables.push(cleaned);
        }
      }
      return sheetTables;
    };

    try {
      let tables = tryReadWorkbook();
      // If OLE2 .xls produced zero Cyrillic and suspicious high-Latin characters, retry with explicit CP1251
      if (ole2Bin && tables.length > 0) {
        const sample = tables[0].slice(0, 25).flat().join(' ');
        if (!/[а-яА-ЯёЁ]/.test(sample) && /[\u00C0-\u00FF]{2,}/.test(sample)) {
          const cp1251Tables = tryReadWorkbook(1251);
          if (cp1251Tables.length > 0) {
            tables = cp1251Tables;
          }
        }
      }

      return {
        kind: 'tables',
        tables,
        rawTextPreview: (tables[0] || []).slice(0, 15).map(r => r.join('\t')).join('\n')
      };
    } catch (e) {
      console.warn('Binary Excel workbook read failed:', e);
      // Do NOT fall back to decoding raw OOXML/OLE2 binary as text!
      return {
        kind: 'tables',
        tables: [],
        rawTextPreview: ''
      };
    }
  }

  // Fallback for unknown text file
  const decoded = await smartDecodeFile(uint8);
  return {
    kind: 'text',
    tables: [],
    text: decoded.text,
    rawTextPreview: decoded.text.slice(0, 1000)
  };
}
