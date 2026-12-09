import Papa from 'papaparse';
import { OrderHardwareItem } from '../types';
import { extractSpreadsheetSource } from './spreadsheetTableExtractor';
import { extractBazisXmlHardware } from './hardwareParser';

export interface HardwareParseResult {
  fileName: string;
  fileSize: number;
  uploadedAt: string;
  items: OrderHardwareItem[];
  detectedMaterials: OrderHardwareItem[]; // Найденные листовые материалы, фасады и кромка для выбора пользователем
  totalItemsCount: number;
  totalQuantity: number;
  categoriesSummary: Array<{ category: string; count: number; totalQuantity: number }>;
  rawTextPreview?: string;
}

// Default recognized aliases for Hardware columns in Excel / CSV / TSV
export const DEFAULT_HARDWARE_COLUMN_MAPPING: Record<string, string[]> = {
  article: [
    'арт', 'артикул', 'код', 'код товара', 'номенклатурный номер', 'article', 'code', 'art_no', 'item_code', 'код номенклатуры', 'обозначение'
  ],
  name: [
    'наименование', 'наименование материала', 'название', 'номенклатура', 'товар', 'фурнитура', 'позиция', 'элемент', 'комплектующие', 'материал/фурнитура', 'name', 'item', 'description'
  ],
  quantity: [
    'кол', 'количество', 'количество в заказе', 'кол-во', 'кол-во в заказе', 'к-во', 'qty', 'count', 'число', 'потребность', 'кол-во факт', 'кол-во шт'
  ],
  unit: [
    'ед', 'ед. изм.', 'ед.изм', 'ед.изм.', 'ед_изм', 'ед изм', 'unit', 'единица', 'базовая единица'
  ],
  category: [
    'группа', 'категория', 'тип', 'раздел', 'вид', 'category', 'group', 'группа номенклатуры', 'вид фурнитуры'
  ],
  notes: [
    'примеч', 'примечание', 'коммент', 'комментарий', 'производитель', 'бренд', 'note', 'brand', 'поставщик', 'папка', 'узел'
  ]
};

// Automatic categorization keywords when category is not explicitly provided in the file
export const HARDWARE_CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Петли и доводчики': [
    'петл', 'петля', 'доводчик', 'clip-top', 'clip top', 'clip-on', 'blumotion', 'sensys', 'intermat', 'интермат', 'ответная планка', 'монтажная планка', 'планка под петлю', 'samet'
  ],
  'Направляющие и ящики': [
    'направляющ', 'тандем', 'tandem', 'legrabox', 'antaro', 'merivobox', 'квадро', 'quadro', 'шариков', 'роликов', 'метабокс', 'боярд', 'boyard', 'b-slide', 'скр. напр', 'скрытого монтажа', 'ящик', 'боковина ящика', 'царга', 'тандембокс'
  ],
  'Подъемные механизмы': [
    'aventos', 'авентос', 'подъемник', 'газлифт', 'газовый лифт', 'лифт фасада', 'механизм подъема'
  ],
  'Крепеж и метизы': [
    'конфирмат', 'евровинт', 'стяжк', 'эксцентрик', 'шкант', 'саморез', 'винт', 'болт', 'гайка', 'шайба', 'уголок', 'дюбель', 'минификс', 'рафикс', 'шуруп', 'полкодержател', 'навес', 'подвес', 'планка для 806', 'накладка декоративная для навеса'
  ],
  'Лицевая фурнитура': [
    'ручк', 'ручка', 'кнопк', 'скоб', 'рейлинг', 'профиль-ручка', 'gola', 'гола', 'крючок', 'замок'
  ],
  'Опоры и цоколи': [
    'опор', 'опора', 'ножк', 'ножка', 'подпятник', 'цокол', 'цоколь', 'клипс', 'подклипсник', 'подпят', 'нога'
  ],
  'Раздвижные системы': [
    'купе', 'раздвижн', 'ролик верх', 'ролик нижн', 'направляющ верх', 'направляющ нижн', 'шлегель', 'стопор', 'доводчик купе', 'система купе'
  ],
  'Наполнение и аксессуары': [
    'сушк', 'сушка', 'бутылочниц', 'карго', 'корзин', 'лоток', 'ведро', 'мусорн', 'брючниц', 'пантограф', 'штанга', 'держатель штанги', 'посудосушитель'
  ],
  'Подсветка и электрика': [
    'лент', 'led', 'блок питан', 'трансформатор', 'выключател', 'датчик', 'профиль led', 'рассеивател', 'провод', 'кабель', 'светильник', 'подсветка'
  ],
  'Заглушки и уплотнители': [
    'заглушк', 'заглушка', 'наклейк', 'уплотнитель', 'демпфер', 'амортизатор', 'отбойник', 'бампер'
  ]
};

// Patterns to detect sheet board materials, edging, facades, countertops
const SHEET_AND_FACADE_PATTERNS = [
  /(?:^|[^a-zа-яё0-9])кромк/i,
  /(?:^|[^a-zа-яё0-9])лдсп(?=$|[^a-zа-яё0-9])/i,
  /(?:^|[^a-zа-яё0-9])дсп(?=$|[^a-zа-яё0-9])/i,
  /(?:^|[^a-zа-яё0-9])хдф(?=$|[^a-zа-яё0-9])/i,
  /(?:^|[^a-zа-яё0-9])двп(?=$|[^a-zа-яё0-9])/i,
  /(?:^|[^a-zа-яё0-9])мдф(?=$|[^a-zа-яё0-9])/i,
  /(?:^|[^a-zа-яё0-9])фасад/i,
  /(?:^|[^a-zа-яё0-9])фанера(?=$|[^a-zа-яё0-9])/i,
  /столешниц/i,
  /стеновая\s+панел/i,
  /(?:^|[^a-zа-яё0-9])плита(?=$|[^a-zа-яё0-9])/i,
  /(?:^|[^a-zа-яё0-9])стекло(?=$|[^a-zа-яё0-9])/i,
  /(?:^|[^a-zа-яё0-9])зеркало(?=$|[^a-zа-яё0-9])/i,
  /профиль.*ал/i,
  /аллюминий|алюминий/i
];

export function detectCategoryByName(name: string, fallbackCategory: string = 'Разное / Крепеж'): string {
  const lower = name.toLowerCase();
  if (/фасад/i.test(lower)) {
    return 'Фасады и двери';
  }
  if (/(?:^|[^a-zа-яё0-9])кромк/i.test(lower)) {
    return 'Кромка и облицовка';
  }
  if ((/(?:^|[^a-zа-яё0-9])(лдсп|хдф|двп|мдф)(?=$|[^a-zа-яё0-9])/i.test(lower) || /фанера|столешниц|стеновая/i.test(lower)) && !/(клипс|подклипсник|креплен|заглушк|опор|навес|петл)/i.test(lower)) {
    return 'Материалы и плиты';
  }
  for (const [catName, keywords] of Object.entries(HARDWARE_CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) {
        return catName;
      }
    }
  }
  return fallbackCategory;
}

export function isMaterialOrFacadeItem(
  name: string,
  excludeKeywords?: string[],
  reviewKeywords?: string[],
  article?: string
): boolean {
  const lower = name.toLowerCase();

  // Explicit hardware / fittings terms that should ALWAYS be treated as hardware, even if they mention "фасад", "дверь", "дсп", "пвх", "цоколь" etc.
  const HARDWARE_FITTINGS_TERMS = [
    'толкатель', 'нажимной', 'выталкиватель', 'петл', 'стяжк', 'крепеж', 'уголок', 'ручк', 'доводчик',
    'защелк', 'механизм', 'подъемник', 'направляющ', 'опор', 'держатель', 'амортизатор',
    'демпфер', 'клипс', 'подклипсник', 'фиксатор', 'заглушк', 'эксцентрик', 'евровинт', 'конфирмат',
    'подвес', 'навес', 'трафарет', 'адаптер', 'соединитель', 'крючок', 'замок', 'монтажная планка', 'полкодержател'
  ];

  if (HARDWARE_FITTINGS_TERMS.some(term => lower.includes(term))) {
    return false;
  }

  // If item has a specific SKU / Article number, treat as specific hardware unless it clearly starts with sheet/edging/facade term
  if (article && article.trim().length > 0) {
    return false;
  }

  // Check custom review keywords configured in settings
  if (reviewKeywords && reviewKeywords.length > 0) {
    if (reviewKeywords.some(kw => kw && kw.trim() && lower.includes(kw.toLowerCase().trim()))) {
      return true;
    }
  }

  // Check custom exclude keywords
  if (excludeKeywords && excludeKeywords.length > 0) {
    if (excludeKeywords.some(kw => kw && kw.trim() && lower.includes(kw.toLowerCase().trim()))) {
      return true;
    }
  }

  // Fallback built-in patterns
  return SHEET_AND_FACADE_PATTERNS.some(pat => pat.test(lower));
}

export function isExcludedSheetMaterial(name: string): boolean {
  return isMaterialOrFacadeItem(name);
}

function mergeColumnMapping(customMapping?: Record<string, string[]>): Record<string, string[]> {
  const merged: Record<string, string[]> = {};
  for (const key of Object.keys(DEFAULT_HARDWARE_COLUMN_MAPPING)) {
    const customList = Array.isArray(customMapping?.[key]) ? customMapping![key] : [];
    merged[key] = Array.from(
      new Set([...customList, ...DEFAULT_HARDWARE_COLUMN_MAPPING[key]].map(s => s.toLowerCase().trim()).filter(Boolean))
    );
  }
  return merged;
}

/**
 * Main parser for Hardware / Kitting manifest file
 */
export async function parseHardwareFile(
  file: File,
  customMapping?: Record<string, string[]>,
  excludeKeywords?: string[],
  reviewKeywords?: string[]
): Promise<HardwareParseResult> {
  const mapping = mergeColumnMapping(customMapping);
  const fileName = file.name;
  const fileSize = file.size;

  const source = await extractSpreadsheetSource(file);

  let rawItems: Array<{
    article?: string;
    name: string;
    quantity: number;
    unit?: string;
    category?: string;
    notes?: string;
  }> = [];

  const rawTextPreview = source.rawTextPreview;

  if (source.kind === 'bazis_xml' && source.text) {
    const bazisItems = extractBazisXmlHardware(source.text);
    rawItems = bazisItems.map(it => ({
      article: it.article,
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
      category: it.category,
      notes: it.notes
    }));
  } else if (source.kind === 'tables' && source.tables.length > 0) {
    // Parse all tables across sheets and aggregate items (or pick best tables with valid headers)
    for (const tableRows of source.tables) {
      const parsed = parseTableRows(tableRows, mapping);
      if (parsed.length > 0) {
        rawItems = rawItems.concat(parsed);
      }
    }
  } else if (source.kind === 'text' && source.text) {
    // CSV / TSV / TXT text parsing
    const parsedCsv = Papa.parse<string[]>(source.text, {
      skipEmptyLines: true
    });

    if (parsedCsv.data && parsedCsv.data.length > 0) {
      rawItems = parseTableRows(parsedCsv.data, mapping);
    }

    // Fallback plain-text line parser (only if text doesn't look like XML/HTML markup)
    if (rawItems.length === 0 && !source.text.trim().startsWith('<')) {
      rawItems = parseTextLineByLine(source.text);
    }
  }

  // Deduplicate and aggregate identical hardware items (same name & article)
  const aggregatedHardwareMap = new Map<string, {
    article?: string;
    name: string;
    quantity: number;
    unit: string;
    category: string;
    notes?: string;
  }>();

  const aggregatedMaterialsMap = new Map<string, {
    article?: string;
    name: string;
    quantity: number;
    unit: string;
    category: string;
    notes?: string;
  }>();

  for (const item of rawItems) {
    const cleanName = item.name.replace(/\s+/g, ' ').trim();
    if (!cleanName || cleanName.length < 2) continue;

    // Never allow markup fragments or binary noise as item names
    if (/[<>]|xmlns=|sheetData|worksheet|workbook|<\/?/i.test(cleanName)) continue;

    const cleanArticle = (item.article || '').trim();
    const isMaterial = isMaterialOrFacadeItem(cleanName, excludeKeywords, reviewKeywords, cleanArticle);
    const key = `${cleanArticle}:::${cleanName.toLowerCase()}`;
    const parsedNum = Number(item.quantity);
    const qty = !isNaN(parsedNum) && parsedNum > 0 ? Math.round(parsedNum * 100) / 100 : 1;
    const unit = (item.unit || 'шт').trim() || 'шт';
    const category = item.category?.trim() || detectCategoryByName(cleanName);
    const notes = item.notes?.trim();

    const targetMap = isMaterial ? aggregatedMaterialsMap : aggregatedHardwareMap;

    if (targetMap.has(key)) {
      const existing = targetMap.get(key)!;
      existing.quantity = Math.round((existing.quantity + qty) * 100) / 100;
      if (!existing.notes && notes) existing.notes = notes;
    } else {
      targetMap.set(key, {
        article: cleanArticle || undefined,
        name: cleanName,
        quantity: qty,
        unit,
        category,
        notes: notes || undefined
      });
    }
  }

  const items: OrderHardwareItem[] = Array.from(aggregatedHardwareMap.values()).map((val, idx) => ({
    id: `hw-${Date.now()}-${idx + 1}`,
    article: val.article,
    name: val.name,
    quantity: val.quantity,
    unit: val.unit,
    category: val.category,
    packedQuantity: 0,
    notes: val.notes
  }));

  const detectedMaterials: OrderHardwareItem[] = Array.from(aggregatedMaterialsMap.values()).map((val, idx) => ({
    id: `mat-${Date.now()}-${idx + 1}`,
    article: val.article,
    name: val.name,
    quantity: val.quantity,
    unit: val.unit,
    category: val.category,
    packedQuantity: 0,
    notes: val.notes
  }));

  const catSummaryMap = new Map<string, { count: number; totalQuantity: number }>();
  let totalQuantity = 0;

  for (const item of items) {
    totalQuantity += item.quantity;
    const cat = item.category || 'Разное / Крепеж';
    if (!catSummaryMap.has(cat)) {
      catSummaryMap.set(cat, { count: 0, totalQuantity: 0 });
    }
    const catData = catSummaryMap.get(cat)!;
    catData.count += 1;
    catData.totalQuantity = Math.round((catData.totalQuantity + item.quantity) * 100) / 100;
  }

  const categoriesSummary = Array.from(catSummaryMap.entries())
    .map(([category, stats]) => ({
      category,
      count: stats.count,
      totalQuantity: stats.totalQuantity
    }))
    .sort((a, b) => b.totalQuantity - a.totalQuantity);

  return {
    fileName,
    fileSize,
    uploadedAt: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' ' + new Date().toLocaleDateString('ru-RU'),
    items,
    detectedMaterials,
    totalItemsCount: items.length,
    totalQuantity: Math.round(totalQuantity * 100) / 100,
    categoriesSummary,
    rawTextPreview
  };
}

/**
 * Parses rows (from Excel, HTML table, SpreadsheetML, or CSV) matching column headers using aliases
 */
function parseTableRows(
  rows: any[][],
  mapping: Record<string, string[]>
): Array<{ article?: string; name: string; quantity: number; unit?: string; category?: string; notes?: string }> {
  if (!rows || rows.length < 2) return [];

  let bestHeaderIndex = -1;
  let bestScore = -1;
  let bestCols: Record<string, number> = { name: -1, article: -1, quantity: -1, unit: -1, category: -1, notes: -1 };

  const normalizeHeaderCell = (val: unknown): string =>
    val !== null && val !== undefined
      ? String(val).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
      : '';

  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    const row = rows[r];
    if (!row || !Array.isArray(row) || row.length === 0) continue;

    const stringRow = row.map(normalizeHeaderCell);
    const fullRowText = stringRow.filter(Boolean).join(' ');

    // Skip single-cell title or order-metadata rows (e.g. "Заказ", "Изделие", "Артикул изделия", "Количество изделий в заказе")
    if (
      /^(ведомость|спецификация|заказ|изделие|заказчик|разработчик|расчет стоимости|таблица общая|отчет|приложение|утверждаю)(?=$|[\s:.,;])/i.test(fullRowText) &&
      !fullRowText.includes('наименование') &&
      !fullRowText.includes('ед. изм') &&
      !fullRowText.includes('ед.изм')
    ) {
      continue;
    }

    const tempCols: Record<string, number> = { name: -1, article: -1, quantity: -1, unit: -1, category: -1, notes: -1 };

    stringRow.forEach((cell, idx) => {
      if (!cell) return;

      if (tempCols.name === -1) {
        if (
          /^(?:наименование|название|номенклатура|товар|позиция|элемент|комплектующие|материал)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          (mapping.name || []).some(
            alias =>
              cell === alias ||
              (alias.length > 4 && cell.includes(alias) && !cell.includes('ведомость') && !cell.includes('расчет стоимости'))
          )
        ) {
          tempCols.name = idx;
          return;
        }
      }

      if (tempCols.article === -1) {
        if (
          /^(?:№\s*)?(?:артикул|арт\.?|код|обозначение)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          (mapping.article || []).some(
            alias => cell === alias || (alias.length > 3 && cell.includes(alias) && !cell.includes('изделия'))
          )
        ) {
          tempCols.article = idx;
          return;
        }
      }

      if (tempCols.quantity === -1) {
        if (
          /^(?:кол-во|количество|кол|к-во|потребность|расход|всего|требуется|qty|count)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          (mapping.quantity || []).some(
            alias => cell === alias || (alias.length > 3 && cell.includes(alias) && !cell.includes('изделий в заказе'))
          )
        ) {
          tempCols.quantity = idx;
          return;
        }
      }

      if (tempCols.unit === -1) {
        if (
          /^(?:ед\.?\s*изм\.?|ед|единица|unit)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          (mapping.unit || []).some(alias => cell === alias || (alias.length > 2 && cell.includes(alias)))
        ) {
          tempCols.unit = idx;
          return;
        }
      }

      if (tempCols.category === -1) {
        if (
          /^(?:категория|группа|тип|раздел|папка|вид)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          (mapping.category || []).some(alias => cell === alias)
        ) {
          tempCols.category = idx;
          return;
        }
      }

      if (tempCols.notes === -1) {
        if (
          /^(?:примечание|комментарий|модуль|производитель|бренд)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          (mapping.notes || []).some(alias => cell === alias || (alias.length > 4 && cell.includes(alias)))
        ) {
          tempCols.notes = idx;
        }
      }
    });

    let score = 0;
    if (tempCols.name !== -1) score += 12;
    if (tempCols.quantity !== -1) score += 10;
    if (tempCols.article !== -1) score += 8;
    if (tempCols.unit !== -1) score += 5;
    if (tempCols.category !== -1) score += 4;
    if (tempCols.notes !== -1) score += 3;

    // Require Name + at least one other real table column (Quantity, Article, or Unit)
    if (score >= 16 && tempCols.name !== -1 && (tempCols.quantity !== -1 || tempCols.article !== -1 || tempCols.unit !== -1)) {
      if (score > bestScore) {
        bestScore = score;
        bestHeaderIndex = r;
        bestCols = tempCols;
      }
    }
  }

  // Secondary relaxed header scan
  if (bestHeaderIndex === -1) {
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const stringRow = rows[r].map(normalizeHeaderCell);
      const nIdx = stringRow.findIndex(c => c.includes('наименов') || c.includes('номенклатур'));
      const aIdx = stringRow.findIndex(c => (c.includes('артикул') && !c.includes('изделия')) || c.includes('обозначение') || c === 'код' || c === 'арт');
      const qIdx = stringRow.findIndex(c => (c.includes('кол') && !c.includes('изделий в заказе')) || c.includes('qty') || c.includes('потреб'));

      if (nIdx !== -1 && (qIdx !== -1 || aIdx !== -1)) {
        bestHeaderIndex = r;
        bestCols = {
          name: nIdx,
          article: aIdx,
          quantity: qIdx !== -1 ? qIdx : nIdx + 1,
          unit: stringRow.findIndex(c => c.includes('ед')),
          category: stringRow.findIndex(c => c.includes('категор') || c.includes('групп')),
          notes: stringRow.findIndex(c => c.includes('примеч'))
        };
        break;
      }
    }
  }

  // If no valid table header row was detected at all, do NOT blindly treat row 0/1 metadata as items
  if (bestHeaderIndex === -1) {
    return [];
  }

  const results: Array<{ article?: string; name: string; quantity: number; unit?: string; category?: string; notes?: string }> = [];
  let currentGroupCategory = '';

  for (let i = bestHeaderIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || !Array.isArray(row) || row.length === 0) continue;

    // Detect single-cell section headers (e.g. "Петли", "Крепеж:") without numeric values
    const nonEmptyCells = row.map(c => (c !== null && c !== undefined ? String(c).trim() : '')).filter(Boolean);
    if (nonEmptyCells.length === 1 && !/\d/.test(nonEmptyCells[0]) && nonEmptyCells[0].length <= 60) {
      currentGroupCategory = nonEmptyCells[0].replace(/[:;]$/, '').trim();
      continue;
    }

    const rawName = bestCols.name !== -1 && row[bestCols.name] !== undefined && row[bestCols.name] !== null
      ? String(row[bestCols.name]).replace(/\s+/g, ' ').trim()
      : '';
    const rawArticle = bestCols.article !== -1 && row[bestCols.article] !== undefined && row[bestCols.article] !== null
      ? String(row[bestCols.article]).replace(/\s+/g, ' ').trim()
      : '';

    if (!rawName && !rawArticle) continue;

    // Skip totals, signatures, repeated headers, and Bazis report metadata rows
    if (
      /^(итого|всего|total|подпись|сдал|принял|руководитель|заказчик|разработчик|страница|page)(?=$|[^a-zа-яё0-9])/i.test(rawName || rawArticle) ||
      (/^(наименование|артикул|номенклатура)/i.test(rawName) && (/^(артикул|код|количество)/i.test(rawArticle) || /^(ед|кол)/i.test(String(row[bestCols.unit] || ''))))
    ) {
      continue;
    }

    const name = rawName || rawArticle;
    if (name.length < 2) continue;

    let quantity = 1;
    let hasExplicitQuantity = false;
    if (bestCols.quantity !== -1 && row[bestCols.quantity] !== undefined && row[bestCols.quantity] !== null) {
      const rawQ = String(row[bestCols.quantity]).trim();
      if (rawQ !== '') {
        const qStr = rawQ.replace(',', '.').replace(/[^\d.]/g, '');
        const parsedQ = parseFloat(qStr);
        if (!isNaN(parsedQ) && parsedQ > 0) {
          quantity = Math.round(parsedQ * 100) / 100;
          hasExplicitQuantity = true;
        }
      }
    }

    if (!hasExplicitQuantity) {
      const qtyMatch = name.match(/[\(\[\{]\s*(\d+(?:[.,]\d+)?)\s*(?:шт|компл|уп|п\.м\.?)\s*[\)\]\}]/i);
      if (qtyMatch) {
        const parsed = parseFloat(qtyMatch[1].replace(',', '.'));
        if (!isNaN(parsed) && parsed > 0) {
          quantity = Math.round(parsed * 100) / 100;
        }
      }
    }

    let unit = 'шт';
    if (bestCols.unit !== -1 && row[bestCols.unit]) {
      unit = String(row[bestCols.unit]).trim() || 'шт';
    }

    let category = currentGroupCategory;
    if (bestCols.category !== -1 && row[bestCols.category]) {
      category = String(row[bestCols.category]).trim();
    }

    let notes = '';
    if (bestCols.notes !== -1 && row[bestCols.notes]) {
      notes = String(row[bestCols.notes]).trim();
    }

    results.push({
      article: rawArticle || undefined,
      name,
      quantity,
      unit,
      category: category || undefined,
      notes: notes || undefined
    });
  }

  return results;
}

/**
 * Fallback line-by-line parser for plain text specification (e.g. copy-pasted or Bazis text export)
 */
function parseTextLineByLine(
  text: string
): Array<{ article?: string; name: string; quantity: number; unit?: string; category?: string; notes?: string }> {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const items: Array<{ article?: string; name: string; quantity: number; unit?: string; category?: string; notes?: string }> = [];

  for (const line of lines) {
    if (line.startsWith('---') || line.startsWith('===') || line.startsWith('***')) continue;
    if (line.includes('<') && line.includes('>')) continue;
    if (/^(наименование|ведомость|спецификация|заказ|фурнитура)/i.test(line) && line.length < 50) continue;

    const matchWithUnit = line.match(
      /^(?:(?:\d+[\.\)]\s*)?(?:\[([^\]]+)\]\s*)?)(.+?)(?:[\s—–:-]+|\t+)(\d+(?:[.,]\d+)?)\s*(шт|компл|п\.м|уп|комплекта?|штук[аи]?)?(?:\s*\((.*?)\))?$/i
    );
    if (matchWithUnit) {
      const article = matchWithUnit[1]?.trim();
      const name = matchWithUnit[2].trim();
      const qty = parseFloat(matchWithUnit[3].replace(',', '.'));
      const unit = matchWithUnit[4] || 'шт';
      const notes = matchWithUnit[5]?.trim();

      if (name && !isNaN(qty) && qty > 0) {
        items.push({
          article: article || undefined,
          name,
          quantity: qty,
          unit,
          notes: notes || undefined
        });
        continue;
      }
    }

    const tabParts = line.split(/\t+|\s{2,}/).map(p => p.trim()).filter(Boolean);
    if (tabParts.length >= 2) {
      const lastPart = tabParts[tabParts.length - 1];
      const qtyNum = parseFloat(lastPart.replace(',', '.'));
      if (!isNaN(qtyNum) && qtyNum > 0) {
        const name = tabParts.slice(0, tabParts.length - 1).join(' ');
        items.push({
          name,
          quantity: qtyNum,
          unit: 'шт'
        });
      }
    }
  }

  return items;
}
