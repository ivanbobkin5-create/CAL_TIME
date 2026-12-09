import JSZip from 'jszip';
import { smartDecodeFile } from '../../../utils/fileEncodingDetector';
import { ProductionOrder } from '../types';
import { getSmartOrderDisplay } from '../utils';
import { extractSpreadsheetSource } from './spreadsheetTableExtractor';

export interface FileOrderCheckResult {
  hasMismatch: boolean;
  targetOrderNumber: string;
  targetOrderDisplay: string;
  detectedOrderLabel: string;
  detectedSource: string;
  extractedCandidates: string[];
  fileName: string;
}

/**
 * Normalize an order identifier so "00МП-001234", "№ 1234", "#1234" can be compared reliably.
 */
function normalizeOrderToken(raw: string): string {
  if (!raw) return '';
  let s = String(raw).toLowerCase().trim();
  s = s.replace(/^[#№\s]+/, '');
  // Remove common Cyrillic prefixes like "00мп-", "мп-", "зак-", "зк-", "заказ", "проект"
  s = s.replace(/^(?:заказ|проект|сделка|договор|order|project)\s*[:#№\-_\s]*/i, '');
  s = s.replace(/^(?:0*мп[-_\s]*|зк[-_\s]*)/i, '');
  // Collapse whitespace
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function extractNumericCores(raw: string): string[] {
  const matches = String(raw || '').match(/\d{3,10}/g) || [];
  return matches.map((m) => m.replace(/^0+/, '') || '0');
}

function tokenizeWords(raw: string): string[] {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3);
}

function candidateMatchesTarget(candidate: string, order: ProductionOrder): boolean {
  const smart = getSmartOrderDisplay(order);
  const targets = [
    order.orderNumber,
    smart.orderNumber,
    smart.displayTitle,
    order.projectName,
    order.clientName,
    order.bitrixDealTitle,
    order.bitrixDealId
  ]
    .filter(Boolean)
    .map((v) => String(v));

  const candNorm = normalizeOrderToken(candidate);
  if (!candNorm) return true;

  const candCores = extractNumericCores(candNorm);
  const candWords = tokenizeWords(candidate).filter(
    (w) => !['заказ', 'проект', 'кухня', 'шкаф', 'гардероб', 'тумба', 'ведомость', 'спецификация', 'бирки', 'фурнитура', 'изделие', 'лист', 'xml', 'xlsx', 'csv'].includes(w)
  );

  for (const t of targets) {
    const tNorm = normalizeOrderToken(t);
    if (!tNorm) continue;

    if (tNorm === candNorm || tNorm.includes(candNorm) || candNorm.includes(tNorm)) {
      return true;
    }

    const tCores = extractNumericCores(tNorm);
    if (candCores.length > 0 && tCores.length > 0) {
      for (const cc of candCores) {
        if (cc.length >= 3 && tCores.some((tc) => tc === cc || (tc.length >= 4 && tc.endsWith(cc)) || (cc.length >= 4 && cc.endsWith(tc)))) {
          return true;
        }
      }
    }

    if (candWords.length > 0) {
      const tWords = tokenizeWords(t);
      const overlap = candWords.filter((cw) => tWords.some((tw) => tw === cw || (cw.length >= 4 && tw.includes(cw))));
      if (overlap.length > 0) {
        return true;
      }
    }
  }

  return false;
}

function extractCandidatesFromText(text: string): Array<{ value: string; source: string }> {
  const results: Array<{ value: string; source: string }> = [];
  if (!text) return results;

  const pushUnique = (val: string, source: string) => {
    const clean = String(val || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length < 2 || clean.length > 90) return;
    // Filter out meaningless tokens
    if (/^(да|нет|true|false|default|null|undefined|1|0|лист\s*1|sheet1|проект|заказ)$/i.test(clean)) return;
    if (!results.some((r) => r.value.toLowerCase() === clean.toLowerCase())) {
      results.push({ value: clean, source });
    }
  };

  // 1. Bazis / generic XML tags & attributes
  const xmlPatterns: Array<{ re: RegExp; src: string }> = [
    { re: /<Заказ>\s*([^<]{2,80})\s*<\/Заказ>/i, src: 'XML тег <Заказ>' },
    { re: /<НомерЗаказа>\s*([^<]{2,80})\s*<\/НомерЗаказа>/i, src: 'XML тег <НомерЗаказа>' },
    { re: /<Изделие[^>]*>[\s\S]{0,600}?<Заказ>\s*([^<]{2,80})\s*<\/Заказ>/i, src: 'XML изделия <Заказ>' },
    { re: /<Изделие[^>]*>[\s\S]{0,600}?<Наименование>\s*([^<]{2,80})\s*<\/Наименование>/i, src: 'XML изделия <Наименование>' },
    { re: /<Проект[^>]*Наименование=["']([^"']{2,80})["']/i, src: 'XML атрибут <Проект Наименование>' },
    { re: /<OrderNumber>\s*([^<]{2,80})\s*<\/OrderNumber>/i, src: 'XML тег <OrderNumber>' },
    { re: /<ProjectName>\s*([^<]{2,80})\s*<\/ProjectName>/i, src: 'XML тег <ProjectName>' }
  ];

  const headerChunk = text.slice(0, 6000);
  for (const pat of xmlPatterns) {
    const m = headerChunk.match(pat.re);
    if (m && m[1]) {
      pushUnique(m[1], pat.src);
    }
  }

  // 2. Plain text / CSV / INI / Excel preview header lines
  const lines = headerChunk.split(/\r?\n/).slice(0, 35);
  for (const line of lines) {
    const cleanLine = line.trim();
    if (!cleanLine) continue;

    // INI / key-value or colon-delimited
    const kvMatch = cleanLine.match(/(?:^|[\t;|,])\s*(?:№\s*заказа|номер\s*заказа|заказ\s*№?|проект|договор|сделка|order(?:\s*no|\s*id)?|project)\s*[:=\t;|,]+\s*([^;\t\r\n|]{2,70})/i);
    if (kvMatch && kvMatch[1]) {
      const candidate = kvMatch[1].trim();
      // Ignore table column header names
      if (!/^(наименование|артикул|количество|позиция|длина|ширина|материал|примечание)$/i.test(candidate)) {
        pushUnique(candidate, 'строка документа');
      }
    }

    // Standard order number formats anywhere in top lines: 00МП-12345, ЗК-12345, № 12345
    const codeMatch = cleanLine.match(/\b((?:0*МП|М|ЗК|ORD)[-_]\d{3,8})\b/i);
    if (codeMatch && codeMatch[1]) {
      pushUnique(codeMatch[1], 'код заказа в файле');
    }
  }

  return results;
}

function extractCandidatesFromFileName(fileName: string): Array<{ value: string; source: string }> {
  const results: Array<{ value: string; source: string }> = [];
  const baseName = fileName.replace(/\.[^.]+$/, '');

  const codeMatch = baseName.match(/(?:0*МП|М|ЗК|ORD)[-_]\d{3,8}/i);
  if (codeMatch) {
    results.push({ value: codeMatch[0], source: 'имя файла' });
  }

  const numMatches = baseName.match(/(?:^|[_\s№#-])(\d{4,8})(?=$|[_\s.\-])/g);
  if (numMatches) {
    for (const raw of numMatches) {
      const digits = raw.replace(/\D/g, '');
      // Ignore years like 2025, 2026 unless preceded by № or order keyword
      if (digits && !/^20[2-3]\d$/.test(digits)) {
        results.push({ value: digits, source: 'номер в имени файла' });
      }
    }
  }

  return results;
}

/**
 * Inspects any uploaded ERP file (XML, BIR, BRX, XLSX, XLS, CSV, TXT, ZIP, NC/MPR, PDF)
 * and detects whether the file explicitly refers to a DIFFERENT order than the target `order`.
 */
export async function checkFileMatchesOrder(
  file: File,
  order: ProductionOrder
): Promise<FileOrderCheckResult> {
  const smart = getSmartOrderDisplay(order);
  const targetOrderNumber = smart.orderNumber || order.orderNumber || order.id;
  const targetOrderDisplay = `${!smart.isBitrixIdAsNumber && smart.orderNumber ? `№${smart.orderNumber} — ` : ''}${smart.displayTitle}`;

  const candidates: Array<{ value: string; source: string }> = [];
  const ext = (file.name.split('.').pop() || '').toLowerCase();

  try {
    if (['xlsx', 'xls', 'xlsm', 'xlsb'].includes(ext)) {
      const source = await extractSpreadsheetSource(file);
      const rows = source.tables[0] || [];
      if (rows.length > 0) {
        const topText = rows
          .slice(0, 25)
          .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()).filter(Boolean).join('\t') : ''))
          .filter(Boolean)
          .join('\n');
        candidates.push(...extractCandidatesFromText(topText));

        for (let r = 0; r < Math.min(rows.length, 20); r++) {
          const row = rows[r];
          if (!Array.isArray(row)) continue;
          const lowerRow = row.map((c) => String(c ?? '').trim().toLowerCase());
          const orderColIdx = lowerRow.findIndex((c) => c === 'заказ' || c === 'номер заказа' || c === '№ заказа' || c === 'order');
          if (orderColIdx !== -1 && rows[r + 1] && rows[r + 1][orderColIdx]) {
            const val = String(rows[r + 1][orderColIdx]).trim();
            if (val && !/^(изделие|артикул изделия|заказчик|разработчик|количество изделий)$/i.test(val)) {
              candidates.push({ value: val, source: 'столбец «Заказ» в Excel' });
            }
            break;
          }
        }
      }
    } else if (ext === 'zip') {
      const zip = await JSZip.loadAsync(file);
      const entryNames = Object.keys(zip.files).filter((fn) => !zip.files[fn].dir && !fn.startsWith('__MACOSX/'));
      const firstTextEntry = entryNames.find((fn) => /\.(xml|bir|brx|csv|txt|tsv)$/i.test(fn)) || entryNames[0];
      if (firstTextEntry) {
        const uint8 = await zip.files[firstTextEntry].async('uint8array');
        const decoded = await smartDecodeFile(uint8.slice(0, 24000));
        candidates.push(...extractCandidatesFromText(decoded.text));
        candidates.push(...extractCandidatesFromFileName(firstTextEntry));
      }
    } else if (ext !== 'pdf') {
      const sliceBuf = await file.slice(0, 32000).arrayBuffer();
      const uint8 = new Uint8Array(sliceBuf);
      const decoded = await smartDecodeFile(uint8);
      candidates.push(...extractCandidatesFromText(decoded.text));
    }
  } catch (err) {
    console.warn('File order check non-fatal read error:', err);
  }

  candidates.push(...extractCandidatesFromFileName(file.name));

  // Deduplicate candidates
  const uniqueCandidates: Array<{ value: string; source: string }> = [];
  for (const c of candidates) {
    if (!uniqueCandidates.some((u) => u.value.toLowerCase() === c.value.toLowerCase())) {
      uniqueCandidates.push(c);
    }
  }

  // If no order info was detected in file at all, allow silently
  if (uniqueCandidates.length === 0) {
    return {
      hasMismatch: false,
      targetOrderNumber,
      targetOrderDisplay,
      detectedOrderLabel: '',
      detectedSource: '',
      extractedCandidates: [],
      fileName: file.name
    };
  }

  // If ANY strong candidate matches the target order, consider it valid!
  const anyMatches = uniqueCandidates.some((c) => candidateMatchesTarget(c.value, order));
  if (anyMatches) {
    return {
      hasMismatch: false,
      targetOrderNumber,
      targetOrderDisplay,
      detectedOrderLabel: uniqueCandidates[0].value,
      detectedSource: uniqueCandidates[0].source,
      extractedCandidates: uniqueCandidates.map((c) => c.value),
      fileName: file.name
    };
  }

  // Filter out pure text project names if there's an explicit order number candidate, otherwise pick first
  const primaryCandidate =
    uniqueCandidates.find((c) => /\d{3,}/.test(c.value)) || uniqueCandidates[0];

  return {
    hasMismatch: true,
    targetOrderNumber,
    targetOrderDisplay,
    detectedOrderLabel: primaryCandidate.value,
    detectedSource: primaryCandidate.source,
    extractedCandidates: uniqueCandidates.map((c) => c.value),
    fileName: file.name
  };
}
