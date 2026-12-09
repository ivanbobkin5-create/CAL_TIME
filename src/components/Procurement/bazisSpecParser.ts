import Papa from 'papaparse';
import { extractSpreadsheetSource } from '../ERP/utils/spreadsheetTableExtractor';
import { extractBazisXmlHardware } from '../ERP/utils/hardwareParser';
import type { BazisSpecItem } from './OrderBazisSpecificationModal';

export interface ProcurementCategoryRef {
  id: string;
  name: string;
  keywords: string[];
}

export interface WarehouseItemRef {
  id: string;
  name: string;
  article?: string;
  sku?: string;
  category?: string;
  stock?: number;
}

const SHEET_OR_EDGE_WORDS_RE =
  /(?:^|[^a-zа-яё0-9])(?:лдсп|дсп|мдф|хдф|двп|оргалит|кромк[аи]?|пвх|лент[аы]?|опилки|плит[аы]?)(?=$|[^a-zа-яё0-9])/i;

const EXPLICIT_HARDWARE_RE =
  /клипс|подклипсник|опор[аы\s\d.,-]|навес|накладк|петл|крепеж|креплен|заглушк|полкодержател|направляющ|монтажная планка|планка для|ручк|крючок|евровинт|конфирмат|саморез|шуруп|стяжк|эксцентрик|доводчик|подъемник|газлифт|светодиод|блок питания|трансформатор|сушк|лоток|корзин|бутылочниц|амортизатор|демпфер|шкант|дюбель|держател|соединител/i;

export function detectBazisCategoryName(
  name: string,
  rawCat: string | undefined,
  categories: ProcurementCategoryRef[]
): string {
  const text = `${name} ${rawCat || ''}`.toLowerCase();

  // 1. Edge banding always belongs to ЛДСП/Кромка/ХДФ (even if it mentions ПВХ/МДФ/столешница)
  if (/кромк[аи]?|кромочн/i.test(text)) {
    return 'ЛДСП/Кромка/ХДФ';
  }

  // 2. Explicit fittings & hardware (prevents "Клипса ... ПВХ" or "Площадка ... из ДСП" from going to ЛДСП)
  if (EXPLICIT_HARDWARE_RE.test(text)) {
    for (const cat of categories) {
      if (cat.keywords && cat.keywords.some(kw => kw && text.includes(kw.toLowerCase()))) {
        return cat.name;
      }
    }
    return 'Фурнитура';
  }

  // 3. Facades
  if (/фасад|мдф эмаль|шпон|акрил|массив|пленка пвх|фасадн/i.test(text)) {
    if (/пильн|лдсп фасад|пилить/i.test(text)) return 'Фасады пильные';
    return 'Фасады заказные';
  }

  // 4. Countertops & Wall Panels
  if (/столешниц|стенов|фартук|кедр|слотекс|скинали/i.test(text)) {
    if (/камень|компакт|акрил|кварц|гранит|мрамор/i.test(text)) {
      return 'Столешницы и стеновые камень/компактплиты';
    }
    return 'Столешницы и стеновые';
  }

  // 5. Sheet / Edge materials (ЛДСП, ДСП, МДФ, ХДФ)
  if (SHEET_OR_EDGE_WORDS_RE.test(text)) {
    return 'ЛДСП/Кромка/ХДФ';
  }

  // 6. Glass & Mirrors
  if (/зеркал|стекл|дверь купе|профиль купе|шпросс/i.test(text)) {
    return 'Зеркала/Двери/Стекла';
  }

  // 7. Custom procurement categories
  for (const cat of categories) {
    if (cat.keywords && cat.keywords.some(kw => kw && text.includes(kw.toLowerCase()))) {
      return cat.name;
    }
  }

  return 'Фурнитура';
}

interface DetectedHeader {
  headerIndex: number;
  nameCol: number;
  artCol: number;
  qtyCol: number;
  unitCol: number;
  catCol: number;
  priceCol: number;
}

const normalizeHeaderCell = (c: unknown): string =>
  c !== null && c !== undefined
    ? String(c).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
    : '';

function findSpecificationHeader(rawRows: unknown[][]): DetectedHeader | null {
  let bestHeaderIndex = -1;
  let bestScore = -1;
  let bestCols = {
    nameCol: -1,
    artCol: -1,
    qtyCol: -1,
    unitCol: -1,
    catCol: -1,
    priceCol: -1
  };

  for (let r = 0; r < Math.min(rawRows.length, 60); r++) {
    const row = rawRows[r];
    if (!row || !Array.isArray(row) || row.length === 0) continue;

    const strRow = row.map(normalizeHeaderCell);
    const fullRowText = strRow.filter(Boolean).join(' ');

    // Skip report title or order metadata rows (e.g. "Расчет стоимости материалов...", "Заказ", "Изделие", "Артикул изделия")
    if (
      /^(расчет стоимости|таблица общая|ведомость|спецификация|заказ|изделие|артикул изделия|заказчик|разработчик|количество изделий в заказе|отчет|приложение|утверждаю)(?=$|[^a-zа-яё0-9])/i.test(
        fullRowText
      ) &&
      !fullRowText.includes('наименование') &&
      !fullRowText.includes('ед. изм') &&
      !fullRowText.includes('ед.изм')
    ) {
      continue;
    }

    let nameCol = -1;
    let artCol = -1;
    let qtyCol = -1;
    let unitCol = -1;
    let catCol = -1;
    let priceCol = -1;

    strRow.forEach((cell, idx) => {
      if (!cell) return;

      if (nameCol === -1) {
        if (
          /^(?:наименование|название|номенклатура|товар|позиция|элемент|комплектующие|материал)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          cell.includes('наименов') ||
          cell.includes('номенклатур')
        ) {
          nameCol = idx;
          return;
        }
      }

      if (artCol === -1) {
        if (
          !cell.includes('изделия') &&
          (/^(?:№\s*)?(?:артикул|арт\.?|код|обозначение|sku)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
            cell.includes('артикул') ||
            cell === 'код товара')
        ) {
          artCol = idx;
          return;
        }
      }

      if (qtyCol === -1) {
        if (
          !cell.includes('изделий в заказе') &&
          (/^(?:кол-во|количество|кол|к-во|потребность|расход|всего|требуется|qty|count)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
            cell.includes('колич') ||
            cell.includes('кол-во') ||
            cell.includes('потреб') ||
            cell.includes('расход'))
        ) {
          qtyCol = idx;
          return;
        }
      }

      if (unitCol === -1) {
        if (
          /^(?:ед\.?\s*изм\.?|ед|единица|изм|unit)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          cell.includes('ед. изм') ||
          cell.includes('ед.изм')
        ) {
          unitCol = idx;
          return;
        }
      }

      if (catCol === -1) {
        if (
          /^(?:категория|группа|раздел|вид|папка)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
          cell.includes('категор') ||
          cell.includes('групп') ||
          cell.includes('раздел')
        ) {
          catCol = idx;
          return;
        }
      }

      if (priceCol === -1) {
        if (
          !cell.includes('расчет стоимости') &&
          (/^(?:цена|стоимост|сумма|price|total)(?=$|[^a-zа-яё0-9])/i.test(cell) ||
            cell.includes('цена') ||
            cell.includes('стоимост'))
        ) {
          priceCol = idx;
        }
      }
    });

    let score = 0;
    if (nameCol !== -1) score += 12;
    if (qtyCol !== -1) score += 10;
    if (artCol !== -1) score += 8;
    if (unitCol !== -1) score += 5;
    if (catCol !== -1) score += 4;
    if (priceCol !== -1) score += 3;

    if (score >= 16 && nameCol !== -1 && (qtyCol !== -1 || artCol !== -1 || unitCol !== -1)) {
      if (score > bestScore) {
        bestScore = score;
        bestHeaderIndex = r;
        bestCols = { nameCol, artCol, qtyCol, unitCol, catCol, priceCol };
      }
    }
  }

  if (bestHeaderIndex === -1) return null;

  return {
    headerIndex: bestHeaderIndex,
    ...bestCols
  };
}

function findWarehouseMatch(
  itemName: string,
  artVal: string,
  warehouseItems: WarehouseItemRef[]
): WarehouseItemRef | undefined {
  const targetArtLower = artVal.toLowerCase().trim();
  const targetNameLower = itemName.toLowerCase().trim();

  return warehouseItems.find(w => {
    const wArt = (w.article || w.sku || '').toLowerCase().trim();
    const wName = (w.name || '').toLowerCase().trim();

    if (targetArtLower && wArt && targetArtLower === wArt) return true;
    if (
      targetNameLower &&
      wName &&
      (wName === targetNameLower || wName.includes(targetNameLower) || targetNameLower.includes(wName))
    ) {
      return true;
    }
    return false;
  });
}

export function parseBazisTableRows(
  tables: unknown[][][],
  categories: ProcurementCategoryRef[],
  warehouseItems: WarehouseItemRef[]
): { items: BazisSpecItem[]; headerFound: boolean } {
  const extractedItems: BazisSpecItem[] = [];
  let headerFound = false;

  for (const rawRows of tables) {
    if (!rawRows || rawRows.length < 2) continue;
    const header = findSpecificationHeader(rawRows);
    if (!header) continue;

    headerFound = true;
    const { headerIndex, nameCol, artCol, qtyCol, unitCol, catCol, priceCol } = header;
    let currentSectionCat = '';

    for (let dr = headerIndex + 1; dr < rawRows.length; dr++) {
      const dataRow = rawRows[dr];
      if (!dataRow || !Array.isArray(dataRow)) continue;

      const nonEmptyCells = dataRow
        .map(c => (c !== null && c !== undefined ? String(c).replace(/\s+/g, ' ').trim() : ''))
        .filter(Boolean);

      // Section subheading row (single non-numeric text cell)
      if (nonEmptyCells.length === 1 && !/\d+/.test(nonEmptyCells[0])) {
        currentSectionCat = nonEmptyCells[0].replace(/[:;]$/, '').trim();
        continue;
      }

      const nameVal = nameCol !== -1 ? String(dataRow[nameCol] ?? '').replace(/\s+/g, ' ').trim() : '';
      const artVal = artCol !== -1 ? String(dataRow[artCol] ?? '').replace(/\s+/g, ' ').trim() : '';
      const rawQty = qtyCol !== -1 ? dataRow[qtyCol] : '';
      const unitVal = unitCol !== -1 ? String(dataRow[unitCol] ?? '').replace(/\s+/g, ' ').trim() : 'шт';
      const catVal =
        catCol !== -1
          ? String(dataRow[catCol] ?? '').replace(/\s+/g, ' ').trim()
          : currentSectionCat;
      const rawPrice = priceCol !== -1 ? dataRow[priceCol] : '';

      if (!nameVal && !artVal) continue;

      // Skip numeric column-numbering rows (e.g. "1 | 2 | 3 | 4 | 5")
      if (/^\d+$/.test(nameVal) && (!artVal || /^\d+$/.test(artVal))) continue;

      // Exclude summary and repeated technical headers (proper Cyrillic boundary)
      if (
        /^(?:итого|всего|страница|page|подпись|составил|проверил|лист|заказчик|руководитель|разработчик|наименование|название|номенклатура|значение|обозначение|тип|параметр|кол-во|количество|ед\.?\s*изм\.?|цена|сумма|артикул|примечание)(?=$|[^a-zа-яё0-9])/i.test(
          nameVal || artVal
        ) ||
        /[<>]|xmlns=|sheetData|worksheet|workbook/i.test(nameVal)
      ) {
        continue;
      }

      const qtyStr = String(rawQty ?? '').replace(/\s+/g, '').replace(',', '.');
      const parsedQty = parseFloat(qtyStr);
      const priceStr = String(rawPrice ?? '').replace(/\s+/g, '').replace(',', '.');
      const parsedPrice = parseFloat(priceStr) || 0;

      if (!Number.isFinite(parsedQty) || parsedQty <= 0) continue;

      const itemName = nameVal || artVal;
      if (itemName.length < 2) continue;

      const categoryName = detectBazisCategoryName(itemName, catVal, categories);
      const targetCatObj = categories.find(c => c.name === categoryName) || categories[0];
      const exactWarehouseMatch = findWarehouseMatch(itemName, artVal, warehouseItems);

      extractedItems.push({
        id: `spec_${Date.now()}_${extractedItems.length}_${Math.random().toString(36).slice(2, 7)}`,
        article: artVal,
        name: itemName,
        quantity: Math.round(parsedQty * 1000) / 1000,
        unit: unitVal || 'шт',
        rawCategory: catVal || 'Базис-Спецификация',
        matchedCategoryId: targetCatObj?.id,
        matchedCategoryName: categoryName,
        matchedWarehouseItemId: exactWarehouseMatch?.id,
        matchedWarehouseItemName: exactWarehouseMatch?.name,
        price: parsedPrice,
        totalAmount: Math.round(parsedQty * parsedPrice * 100) / 100,
        status: exactWarehouseMatch ? 'matched' : 'unmatched',
        procurementStatus: 'Не заказано'
      });
    }
  }

  return { items: extractedItems, headerFound };
}

export async function parseBazisSpecificationFile(
  uploadedFile: File,
  categories: ProcurementCategoryRef[],
  warehouseItems: WarehouseItemRef[]
): Promise<BazisSpecItem[]> {
  const source = await extractSpreadsheetSource(uploadedFile);

  if (source.kind === 'bazis_xml' && source.text) {
    const xmlHardware = extractBazisXmlHardware(source.text);
    if (xmlHardware.length === 0) {
      throw new Error('В XML-файле Базис не найдено позиций фурнитуры или материалов');
    }
    return xmlHardware.map((hw, idx) => {
      const categoryName = detectBazisCategoryName(hw.name, hw.category, categories);
      const targetCatObj = categories.find(c => c.name === categoryName) || categories[0];
      const exactWarehouseMatch = findWarehouseMatch(hw.name, hw.article || '', warehouseItems);
      return {
        id: `spec_xml_${Date.now()}_${idx}`,
        article: hw.article || '',
        name: hw.name,
        quantity: hw.quantity,
        unit: hw.unit || 'шт',
        rawCategory: hw.category || 'Базис XML',
        matchedCategoryId: targetCatObj?.id,
        matchedCategoryName: categoryName,
        matchedWarehouseItemId: exactWarehouseMatch?.id,
        matchedWarehouseItemName: exactWarehouseMatch?.name,
        price: 0,
        totalAmount: 0,
        status: exactWarehouseMatch ? 'matched' : 'unmatched',
        procurementStatus: 'Не заказано'
      };
    });
  }

  let tablesToScan: unknown[][][] = [];
  if (source.kind === 'tables' && source.tables.length > 0) {
    tablesToScan = source.tables;
  } else if (source.kind === 'text' && source.text) {
    const parsed = Papa.parse<unknown[]>(source.text, { header: false, skipEmptyLines: true });
    if (parsed.data && parsed.data.length > 0) {
      tablesToScan = [parsed.data];
    }
  }

  if (tablesToScan.length === 0) {
    throw new Error('Не удалось прочитать таблицу из файла. Проверьте формат (.xlsx, .xlsm, .xls, .csv)');
  }

  const { items, headerFound } = parseBazisTableRows(tablesToScan, categories, warehouseItems);

  if (!headerFound) {
    throw new Error(
      'Не найден заголовок таблицы («Наименование» и «Количество» / «Артикул»). Проверьте структуру файла.'
    );
  }

  if (items.length === 0) {
    throw new Error('Файл не содержит позиций с положительным количеством');
  }

  return items;
}
