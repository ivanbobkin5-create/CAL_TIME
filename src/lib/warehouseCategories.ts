export const WAREHOUSE_SHEET_CATEGORIES = [
  'ЛДСП',
  'МДФ',
  'Фасады',
  'Кромка',
] as const;

export const WAREHOUSE_PRODUCT_CATEGORIES = [
  'Столешницы и стеновые',
  'Крепежные элементы и цоколь',
  'Ручки и крючки',
  'Мойки и аксессуары',
  'Петли',
  'Системы выдвижения',
  'Выдвижные корзины',
  'Посудосушители',
  'Подъёмные механизмы',
  'Освещение',
  'Оснащение шкафов',
  'Кухонные модули',
  'Сопутствующие товары',
  'Мебельные ноги и опоры',
] as const;

export const WAREHOUSE_AUX_CATEGORIES = [
  'Химия и клей',
  'Упаковка',
  'Инструменты',
  'Другое',
] as const;

export const CANONICAL_WAREHOUSE_CATEGORIES: string[] = [
  ...WAREHOUSE_SHEET_CATEGORIES,
  ...WAREHOUSE_PRODUCT_CATEGORIES,
  ...WAREHOUSE_AUX_CATEGORIES,
];

const CANONICAL_BY_LOWER = new Map<string, string>(
  CANONICAL_WAREHOUSE_CATEGORIES.map((c) => [c.toLowerCase(), c])
);

const LEGACY_TO_CANONICAL_MAP: Record<string, string> = {
  'столешницы': 'Столешницы и стеновые',
  'столешница': 'Столешницы и стеновые',
  'стеновые панели': 'Столешницы и стеновые',
  'стеновая панель': 'Столешницы и стеновые',
  'метизы и крепеж': 'Крепежные элементы и цоколь',
  'метизы и крепёж': 'Крепежные элементы и цоколь',
  'метизы': 'Крепежные элементы и цоколь',
  'крепеж': 'Крепежные элементы и цоколь',
  'крепёж': 'Крепежные элементы и цоколь',
  'профили и цоколи': 'Крепежные элементы и цоколь',
  'профили': 'Крепежные элементы и цоколь',
  'цоколи': 'Крепежные элементы и цоколь',
  'цоколь': 'Крепежные элементы и цоколь',
  'кромочные материалы': 'Кромка',
  'кромки': 'Кромка',
  'посудосушитель': 'Посудосушители',
  'подъемные механизмы': 'Подъёмные механизмы',
  'подъёмный механизм': 'Подъёмные механизмы',
  'подъемный механизм': 'Подъёмные механизмы',
  'ручки': 'Ручки и крючки',
  'мойки': 'Мойки и аксессуары',
  'ножки и опоры': 'Мебельные ноги и опоры',
  'опоры': 'Мебельные ноги и опоры',
  'ножки': 'Мебельные ноги и опоры',
  'подсветка': 'Освещение',
  'деловые обрезки': 'Деловые обрезки',
};

function inferProductCategoryFromName(textLower: string): string | null {
  if (/петл|hinge|sensys|intermat|clip\s*top|ответн.*планк|монтажн.*планк/i.test(textLower)) {
    return 'Петли';
  }
  if (/направляющ|ящик|тандембокс|tandembox|legrabox|metabox|m-tech|modern\s*box|иннотех|innotech|атлантик|бокс\b|выдвижен/i.test(textLower)) {
    return 'Системы выдвижения';
  }
  if (/бутылочниц|карго|выдвижн.*корзин|волшебн.*угол|карусел|корзин/i.test(textLower)) {
    return 'Выдвижные корзины';
  }
  if (/посудосуш|сушк.*посуд|сушител/i.test(textLower)) {
    return 'Посудосушители';
  }
  if (/подъемник|подъёмник|aventos|авентос|газлифт|газ-лифт|лифт\s*мебельн|барн.*механизм/i.test(textLower)) {
    return 'Подъёмные механизмы';
  }
  if (/ручк|крюч|кнопк.*мебельн|рейлинг.*ручк|торцев.*ручк|профиль.*ручк|gola|гола/i.test(textLower)) {
    return 'Ручки и крючки';
  }
  if (/мойк|смесител|дозатор.*мойк|сифон|коландер/i.test(textLower)) {
    return 'Мойки и аксессуары';
  }
  if (/подсветк|светильник|светодиод|лент.*led|\bled\b|блок\s*питан|выключател.*сенсор|диммер|рассеивател/i.test(textLower)) {
    return 'Освещение';
  }
  if (/штанга|пантограф|брючниц|обувниц|галстучниц|вешал.*шкаф|лоток.*прибор|органайзер|ведро.*мусор|оснащени/i.test(textLower)) {
    return 'Оснащение шкафов';
  }
  if (/опор|ножк|подпятник|колес.*мебельн|ролик.*мебельн/i.test(textLower)) {
    return 'Мебельные ноги и опоры';
  }
  if (/кухонн.*модул|нижний\s*модул|верхний\s*модул|пенал\s*\d|антресол/i.test(textLower)) {
    return 'Кухонные модули';
  }
  if (/столешниц|стенов.*панел|фартук|плинтус.*столеш|еврозапил|компакт-ламинат|компакт\s*ламинат/i.test(textLower)) {
    return 'Столешницы и стеновые';
  }
  if (/конфирмат|евровинт|эксцентрик|шкант|саморез|стяжк|уголок|винт|болт|гайк|футорк|полкодержател|метиз|крепеж|крепёж|цокол|навес.*шкаф|шин.*монтаж|демпфер|заглушк/i.test(textLower)) {
    return 'Крепежные элементы и цоколь';
  }
  return null;
}

/**
 * Normalizes any legacy warehouse or product category into the unified canonical category list.
 * Product categories take priority over legacy warehouse categories to prevent duplicates.
 */
export function normalizeWarehouseCategory(rawCategory?: string, itemName?: string): string {
  const cleaned = String(rawCategory || '').trim();
  const lower = cleaned.toLowerCase();

  if (cleaned) {
    const exactCanonical = CANONICAL_BY_LOWER.get(lower);
    if (exactCanonical) return exactCanonical;

    const mappedLegacy = LEGACY_TO_CANONICAL_MAP[lower];
    if (mappedLegacy) return mappedLegacy;

    if (lower === 'фурнитура') {
      const inferred = inferProductCategoryFromName(String(itemName || '').toLowerCase());
      return inferred || 'Сопутствующие товары';
    }

    // Preserve non-duplicate custom product categories
    return cleaned;
  }

  return detectWarehouseCategory(itemName || '', '');
}

/**
 * Detects the canonical warehouse category for a catalog product or material.
 * Always prioritizes the item's explicit product category if present.
 */
export function detectWarehouseCategory(name: string, rawCat?: string): string {
  const cleanRaw = String(rawCat || '').trim();
  const rawLower = cleanRaw.toLowerCase();

  // 1. Direct match or priority mapping from explicit product/material category
  if (cleanRaw) {
    const exactCanonical = CANONICAL_BY_LOWER.get(rawLower);
    if (exactCanonical) return exactCanonical;

    const mappedLegacy = LEGACY_TO_CANONICAL_MAP[rawLower];
    if (mappedLegacy) return mappedLegacy;

    if (rawLower === 'фурнитура') {
      const inferred = inferProductCategoryFromName(String(name || '').toLowerCase());
      return inferred || 'Сопутствующие товары';
    }

    // If it's a non-empty custom category from Products, keep it rather than overwriting with legacy buckets
    if (rawLower !== 'все категории' && rawLower !== 'товары' && rawLower !== 'каталог' && rawLower !== 'разное') {
      return cleanRaw;
    }
  }

  // 2. Fallback keyword detection by item name (returning canonical categories only)
  const text = `${name} ${cleanRaw}`.toLowerCase();

  const inferredProduct = inferProductCategoryFromName(text);
  if (inferredProduct) return inferredProduct;

  if (/фасад|эмаль|шпон|пленк.*пвх|фрезеровк/i.test(text)) {
    return 'Фасады';
  }
  if (/кромк|пвх\s*0[.,]4|пвх\s*1|пвх\s*2|абс\s*\d|кант\s*врезн/i.test(text)) {
    return 'Кромка';
  }
  if (/лдсп|дсп|плита\s*16|плита\s*18|плита\s*25|egger|эггер|lamarty|ламарти|кроношпан|kronospan/i.test(text)) {
    return 'ЛДСП';
  }
  if (/мдф|хдф|двп|оргалит/i.test(text)) {
    return 'МДФ';
  }
  if (/клей|герметик|скотч|очистител|воск|химия|растворител/i.test(text)) {
    return 'Химия и клей';
  }
  if (/упаковк|стрейч|гофрокартон|картон|пленк.*пузыр/i.test(text)) {
    return 'Упаковка';
  }
  if (/инструмент|фрез|пил.*диск|сверл|бит.*шуруп/i.test(text)) {
    return 'Инструменты';
  }
  if (/blum|hettich|boyard|hafele|firmax|gtv|samet|фурнитур/i.test(text)) {
    return 'Сопутствующие товары';
  }

  return 'Другое';
}

/**
 * Builds a deduplicated ordered list of warehouse categories,
 * merging canonical categories with any extra custom product/warehouse categories.
 */
export function buildWarehouseCategoriesList(
  extraCategories: Array<string | undefined | null> = [],
  includeAllOption: boolean = true,
  includeResiduals: boolean = false
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushUnique = (cat: string) => {
    const trimmed = cat.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(trimmed);
  };

  if (includeAllOption) {
    pushUnique('Все категории');
  }

  for (const cat of WAREHOUSE_SHEET_CATEGORIES) {
    pushUnique(cat);
  }
  for (const cat of WAREHOUSE_PRODUCT_CATEGORIES) {
    pushUnique(cat);
  }

  // Merge any extra custom categories (normalized so legacy names never create duplicates)
  for (const raw of extraCategories) {
    if (!raw || typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toLowerCase() === 'все категории') continue;
    if (trimmed.toLowerCase() === 'деловые обрезки' && !includeResiduals) continue;
    const normalized = normalizeWarehouseCategory(trimmed);
    if (normalized === 'Деловые обрезки' && !includeResiduals) continue;
    pushUnique(normalized);
  }

  for (const cat of WAREHOUSE_AUX_CATEGORIES) {
    pushUnique(cat);
  }

  if (includeResiduals) {
    pushUnique('Деловые обрезки');
  }

  return result;
}
