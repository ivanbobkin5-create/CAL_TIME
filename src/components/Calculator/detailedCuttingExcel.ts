import * as XLSX from "xlsx";
import { LDSP_DATABASE } from "../../constants";
import { DEFAULT_SYSTEM_BRANDS, SystemBrandItem, parseFormatDimensions } from "../../constants/systemBrands";

export type DetailedMaterialType = "ЛДСП" | "МДФ" | "ХДФ" | "ДВП" | "Фасад";

export interface DetailedCuttingMaterialGroup {
  id: string;
  type: DetailedMaterialType;
  brand: string;
  decor: string;
  thickness: number;
  sheetWidth: number;
  sheetHeight: number;
  edgeThickness: string;
  edgeDecor: string;
  allowRotation: boolean;
  textureAligned?: boolean;
  rawMaterialLabel?: string;
}

export interface DetailedCuttingPartRow {
  id: string;
  materialId: string;
  name: string;
  length: number;
  width: number;
  qty: number;
  edgeTop: boolean;
  edgeBottom: boolean;
  edgeLeft: boolean;
  edgeRight: boolean;
  edgeThicknessOverride?: string;
  canRotate: boolean;
}

export interface ParsedExcelMaterialCluster {
  clusterId: string;
  rawMaterial: string;
  rawDecor: string;
  rawThickness: string;
  displayRawLabel: string;
  matchConfidence: "exact" | "fuzzy" | "unmatched";
  matchedType: DetailedMaterialType;
  matchedBrand: string;
  matchedDecor: string;
  matchedThickness: number;
  matchedSheetWidth: number;
  matchedSheetHeight: number;
  matchedEdgeThickness: string;
  parts: Array<{
    name: string;
    length: number;
    width: number;
    qty: number;
    edgeTop: boolean;
    edgeBottom: boolean;
    edgeLeft: boolean;
    edgeRight: boolean;
    edgeThicknessOverride?: string;
    canRotate: boolean;
  }>;
}

export interface ParsedDetailedCuttingExcelResult {
  clusters: ParsedExcelMaterialCluster[];
  totalPartsCount: number;
  skippedRowsCount: number;
  detectedColumns: string[];
}

export interface BrandDirectoryEntry {
  brand: string;
  type: DetailedMaterialType;
  sheetWidth: number;
  sheetHeight: number;
  thicknesses: string[];
}

export function buildBrandDirectory(
  ldspBrands?: Array<{ brand: string; format?: string; type?: string }>,
  systemBrands: SystemBrandItem[] = DEFAULT_SYSTEM_BRANDS,
): BrandDirectoryEntry[] {
  const map = new Map<string, BrandDirectoryEntry>();

  systemBrands.forEach((sb) => {
    const key = `${sb.type}|${sb.brand.toLowerCase()}`;
    map.set(key, {
      brand: sb.brand,
      type: (sb.type === "МДФ" ? "МДФ" : sb.type === "ХДФ" ? "ХДФ" : "ЛДСП"),
      sheetWidth: sb.width || 2800,
      sheetHeight: sb.height || 2070,
      thicknesses: Array.isArray(sb.thicknesses) && sb.thicknesses.length > 0 ? sb.thicknesses : ["16"],
    });
  });

  if (Array.isArray(ldspBrands)) {
    ldspBrands.forEach((b) => {
      if (!b?.brand) return;
      const rawType = String(b.type || "ЛДСП").toUpperCase();
      const matType: DetailedMaterialType = rawType.includes("ХДФ")
        ? "ХДФ"
        : rawType.includes("ДВП")
          ? "ДВП"
          : rawType.includes("МДФ")
            ? "МДФ"
            : rawType.includes("ФАСАД")
              ? "Фасад"
              : "ЛДСП";
      const dims = parseFormatDimensions(b.format, 2800, 2070);
      const key = `${matType}|${b.brand.trim().toLowerCase()}`;
      const existing = map.get(key);
      map.set(key, {
        brand: b.brand.trim(),
        type: matType,
        sheetWidth: dims.width,
        sheetHeight: dims.height,
        thicknesses: existing?.thicknesses || (matType === "ХДФ" || matType === "ДВП" ? ["3", "4"] : ["10", "16", "18", "22"]),
      });
    });
  }

  return Array.from(map.values());
}

export function getAllDecorOptions(
  catalogMaterials?: Record<string, string[]>,
): Array<{ brand: string; name: string }> {
  const seen = new Set<string>();
  const list: Array<{ brand: string; name: string }> = [];

  const pushEntry = (brand: string, name: string) => {
    const cleanBrand = String(brand || "").trim();
    const cleanName = String(name || "").trim();
    if (!cleanName) return;
    const key = `${cleanBrand.toLowerCase()}|${cleanName.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ brand: cleanBrand, name: cleanName });
  };

  if (catalogMaterials && typeof catalogMaterials === "object") {
    Object.entries(catalogMaterials).forEach(([brand, decors]) => {
      if (Array.isArray(decors)) {
        decors.forEach((d) => pushEntry(brand, d));
      }
    });
  }

  Object.entries(LDSP_DATABASE).forEach(([brand, decors]) => {
    if (Array.isArray(decors)) {
      decors.forEach((d) => pushEntry(brand, d));
    }
  });

  return list;
}

export function buildDetailedCuttingWorkbook(options: {
  companyName?: string;
  catalogMaterials?: Record<string, string[]>;
  ldspBrands?: Array<{ brand: string; format?: string; type?: string }>;
  groups?: DetailedCuttingMaterialGroup[];
  parts?: DetailedCuttingPartRow[];
  clientMeta?: {
    clientName?: string;
    clientPhone?: string;
    clientEmail?: string;
    comment?: string;
    createdAt?: string;
  };
}): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const headerRow = [
    "Материал",
    "Декор",
    "Толщина (мм)",
    "Наименование детали",
    "Длина (мм)",
    "Ширина (мм)",
    "Количество (шт)",
    "Кромка L1 (длина, мм)",
    "Кромка L2 (длина, мм)",
    "Кромка W1 (ширина, мм)",
    "Кромка W2 (ширина, мм)",
    "Вращать (Да/Нет)",
  ];

  const rows: any[][] = [headerRow];
  const groups = options.groups || [];
  const parts = options.parts || [];

  if (groups.length > 0 && parts.length > 0) {
    const groupMap = new Map(groups.map((g) => [g.id, g]));
    parts.forEach((part) => {
      const mat = groupMap.get(part.materialId);
      if (!mat) return;
      const edgeThick = part.edgeThicknessOverride || mat.edgeThickness || (mat.type === "ХДФ" || mat.type === "ДВП" ? "" : "0.4");
      const matLabel = mat.brand && !mat.type.toLowerCase().includes(mat.brand.toLowerCase())
        ? `${mat.type} ${mat.brand}`
        : mat.type;
      rows.push([
        matLabel,
        mat.decor || "Без декора",
        mat.thickness || 16,
        part.name || "Деталь",
        part.length || 0,
        part.width || 0,
        part.qty || 1,
        part.edgeLeft ? edgeThick || "Да" : "",
        part.edgeRight ? edgeThick || "Да" : "",
        part.edgeTop ? edgeThick || "Да" : "",
        part.edgeBottom ? edgeThick || "Да" : "",
        part.canRotate ? "Да" : "Нет",
      ]);
    });
  } else {
    // Clean sample rows so client understands exact format immediately
    rows.push([
      "ЛДСП Egger",
      "W1100 Белый Альпийский",
      16,
      "Боковина левая (пример)",
      720,
      560,
      2,
      "0.4",
      "0.4",
      "0.4",
      "",
      "Нет",
    ]);
    rows.push([
      "ЛДСП Egger",
      "W1100 Белый Альпийский",
      16,
      "Полка съемная (пример)",
      568,
      520,
      4,
      "1.0",
      "",
      "",
      "",
      "Нет",
    ]);
    rows.push([
      "ХДФ",
      "Белый",
      3,
      "Задняя стенка (пример)",
      716,
      596,
      1,
      "",
      "",
      "",
      "",
      "Да",
    ]);
  }

  const wsDetails = XLSX.utils.aoa_to_sheet(rows);
  wsDetails["!cols"] = [
    { wch: 20 },
    { wch: 28 },
    { wch: 13 },
    { wch: 28 },
    { wch: 12 },
    { wch: 13 },
    { wch: 16 },
    { wch: 17 },
    { wch: 17 },
    { wch: 17 },
    { wch: 17 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetails, "Детали");

  // Sheet 2: Client metadata (if widget submission) & Material catalog reference
  const refRows: any[][] = [];
  if (options.clientMeta) {
    refRows.push(["Информация о заказе"]);
    refRows.push(["Клиент", options.clientMeta.clientName || ""]);
    refRows.push(["Телефон", options.clientMeta.clientPhone || ""]);
    refRows.push(["Email", options.clientMeta.clientEmail || ""]);
    refRows.push(["Комментарий", options.clientMeta.comment || ""]);
    refRows.push(["Дата", options.clientMeta.createdAt || new Date().toLocaleString("ru-RU")]);
    refRows.push([]);
  }

  refRows.push(["Памятка по заполнению шаблона раскроя", options.companyName ? `Компания: ${options.companyName}` : ""]);
  refRows.push(["1. Заполните лист «Детали». Строки с пометкой «(пример)» замените своими или удалите."]);
  refRows.push(["2. Длина и Ширина указываются в миллиметрах (мм), например: 720 и 560."]);
  refRows.push(["3. Для кромки укажите толщину (0.4, 0.8, 1.0, 2.0) или слово «Да» в нужных столбцах (Верх, Низ, Лево, Право)."]);
  refRows.push(["4. Поворот / Вращать: напишите «Да», если текстура не важна и деталь можно вращать на листе, или «Нет»."]);
  refRows.push([]);
  refRows.push(["Доступные форматы и бренды", "Тип", "Формат листа (мм)"]);

  const directory = buildBrandDirectory(options.ldspBrands);
  directory.forEach((entry) => {
    refRows.push([entry.brand, entry.type, `${entry.sheetWidth}x${entry.sheetHeight}`]);
  });

  const allDecors = getAllDecorOptions(options.catalogMaterials);
  if (allDecors.length > 0) {
    refRows.push([]);
    refRows.push(["Популярные декоры из базы (Бренд)", "Название декора"]);
    allDecors.slice(0, 250).forEach((d) => {
      refRows.push([d.brand, d.name]);
    });
  }

  const wsRef = XLSX.utils.aoa_to_sheet(refRows);
  wsRef["!cols"] = [{ wch: 48 }, { wch: 36 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, wsRef, "Справочник");

  return wb;
}

export function downloadDetailedCuttingTemplate(options: {
  companyName?: string;
  catalogMaterials?: Record<string, string[]>;
  ldspBrands?: Array<{ brand: string; format?: string; type?: string }>;
  groups?: DetailedCuttingMaterialGroup[];
  parts?: DetailedCuttingPartRow[];
  fileName?: string;
}) {
  const wb = buildDetailedCuttingWorkbook(options);
  const defaultName =
    options.fileName ||
    (options.parts && options.parts.length > 0
      ? `подетальный_расчет_${new Date().toISOString().slice(0, 10)}.xlsx`
      : "шаблон_подетального_раскроя.xlsx");
  XLSX.writeFile(wb, defaultName);
}

export function buildDetailedCuttingWorkbookBuffer(options: {
  companyName?: string;
  catalogMaterials?: Record<string, string[]>;
  ldspBrands?: Array<{ brand: string; format?: string; type?: string }>;
  groups: DetailedCuttingMaterialGroup[];
  parts: DetailedCuttingPartRow[];
  clientMeta?: {
    clientName?: string;
    clientPhone?: string;
    clientEmail?: string;
    comment?: string;
    createdAt?: string;
  };
}): Uint8Array {
  const wb = buildDetailedCuttingWorkbook(options);
  return XLSX.write(wb, { type: "array", bookType: "xlsx" }) as Uint8Array;
}

const normalizeStr = (v: any): string =>
  String(v ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const parseNumericMm = (v: any): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const cleaned = String(v ?? "")
    .replace(/\s/g, "")
    .replace(/мм|mm/gi, "")
    .replace(",", ".");
  const match = cleaned.match(/-?\d+(\.\d+)?/);
  return match ? parseFloat(match[0]) : 0;
};

const parseEdgeCell = (v: any): { active: boolean; thickness?: string } => {
  const raw = normalizeStr(v).toLowerCase();
  if (!raw || raw === "0" || raw === "-" || raw === "нет" || raw === "no" || raw === "false" || raw === "—") {
    return { active: false };
  }
  const numMatch = raw.replace(",", ".").match(/(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const numVal = parseFloat(numMatch[1]);
    if (numVal <= 0) return { active: false };
    if (numVal === 0.4 || numVal === 0.45) return { active: true, thickness: "0.4" };
    if (numVal === 0.8) return { active: true, thickness: "0.8" };
    if (numVal === 1) return { active: true, thickness: "1.0" };
    if (numVal === 2) return { active: true, thickness: "2.0" };
    if (numVal <= 3) return { active: true, thickness: String(numVal) };
    // e.g. "1" as boolean flag or "2" sides? Usually 0.4 / 0.8 / 1 / 2 in edge column means active edge
    return { active: true };
  }
  if (["да", "yes", "+", "x", "х", "true", "✓", "кромка", "есть"].some((t) => raw.includes(t))) {
    return { active: true };
  }
  return { active: raw.length > 0 };
};

const parseBoolRotate = (v: any): boolean => {
  const raw = normalizeStr(v).toLowerCase();
  return ["да", "yes", "1", "true", "+", "можно", "вращать"].some((t) => raw === t || raw.includes(t));
};

function matchMaterialAgainstCatalog(
  rawMaterial: string,
  rawDecor: string,
  rawThickness: string,
  brandDirectory: BrandDirectoryEntry[],
  allDecors: Array<{ brand: string; name: string }>,
): {
  confidence: "exact" | "fuzzy" | "unmatched";
  type: DetailedMaterialType;
  brand: string;
  decor: string;
  thickness: number;
  sheetWidth: number;
  sheetHeight: number;
  edgeThickness: string;
} {
  const combined = `${rawMaterial} ${rawDecor} ${rawThickness}`.toLowerCase();
  const parsedThick = parseNumericMm(rawThickness) || (() => {
    const m = combined.match(/\b(3|3\.2|4|6|8|10|16|18|19|22|25|26|28|32|38)\s*(?:мм|mm)?\b/);
    return m ? parseFloat(m[1]) : 0;
  })();

  let detectedType: DetailedMaterialType = "ЛДСП";
  if (combined.includes("хдф") || combined.includes("hdf")) detectedType = "ХДФ";
  else if (combined.includes("двп") || combined.includes("dvp")) detectedType = "ДВП";
  else if (combined.includes("мдф") || combined.includes("mdf") || combined.includes("agt") || combined.includes("evogloss") || combined.includes("evosoft") || combined.includes("alvic") || combined.includes("arkopa")) detectedType = "МДФ";
  else if (combined.includes("фасад")) detectedType = "Фасад";
  else if (parsedThick > 0 && parsedThick <= 5) detectedType = "ХДФ";

  const effectiveThickness = parsedThick > 0 ? parsedThick : detectedType === "ХДФ" || detectedType === "ДВП" ? 3 : 16;

  // Match brand in directory
  let matchedBrandEntry: BrandDirectoryEntry | undefined;
  const brandQuery = `${rawMaterial} ${rawDecor}`.toLowerCase();
  matchedBrandEntry = brandDirectory.find((b) => {
    const bn = b.brand.toLowerCase();
    return brandQuery.includes(bn) && (detectedType === b.type || !rawMaterial.toLowerCase().includes("лдсп"));
  }) || brandDirectory.find((b) => brandQuery.includes(b.brand.toLowerCase()));

  // Match decor in catalog
  const cleanDecorNeedle = normalizeStr(rawDecor || rawMaterial).toLowerCase();
  let matchedDecorObj: { brand: string; name: string } | undefined;

  if (cleanDecorNeedle) {
    // 1. Exact name match
    matchedDecorObj = allDecors.find((d) => d.name.toLowerCase() === cleanDecorNeedle);
    // 2. Decor code match (e.g. W1100, H1180, U708, 0101)
    if (!matchedDecorObj) {
      const codeMatch = cleanDecorNeedle.match(/\b([a-zа-я]{0,3}\d{3,5})\b/i);
      if (codeMatch && codeMatch[1].length >= 3) {
        const code = codeMatch[1].toLowerCase();
        matchedDecorObj = allDecors.find((d) => {
          const dn = d.name.toLowerCase();
          return dn.includes(code) && (!matchedBrandEntry || d.brand.toLowerCase() === matchedBrandEntry.brand.toLowerCase());
        }) || allDecors.find((d) => d.name.toLowerCase().includes(code));
      }
    }
    // 3. Substring fuzzy match
    if (!matchedDecorObj && cleanDecorNeedle.length >= 4) {
      matchedDecorObj = allDecors.find((d) => {
        const dn = d.name.toLowerCase();
        return dn.includes(cleanDecorNeedle) || cleanDecorNeedle.includes(dn);
      });
    }
  }

  if (matchedDecorObj && !matchedBrandEntry) {
    matchedBrandEntry = brandDirectory.find((b) => b.brand.toLowerCase() === matchedDecorObj!.brand.toLowerCase());
  }

  const finalBrand = matchedBrandEntry?.brand || matchedDecorObj?.brand || "Egger";
  const finalType: DetailedMaterialType = matchedBrandEntry?.type || detectedType;
  const finalDecor = matchedDecorObj?.name || normalizeStr(rawDecor) || normalizeStr(rawMaterial) || "Без декора";

  let confidence: "exact" | "fuzzy" | "unmatched" = "unmatched";
  if (matchedDecorObj && matchedBrandEntry && parsedThick > 0) {
    confidence = matchedDecorObj.name.toLowerCase() === cleanDecorNeedle ? "exact" : "fuzzy";
  } else if (matchedDecorObj || matchedBrandEntry) {
    confidence = "fuzzy";
  }

  return {
    confidence,
    type: finalType,
    brand: finalBrand,
    decor: finalDecor,
    thickness: effectiveThickness,
    sheetWidth: matchedBrandEntry?.sheetWidth || (finalType === "ХДФ" ? 2800 : 2800),
    sheetHeight: matchedBrandEntry?.sheetHeight || (finalType === "ХДФ" ? 2070 : 2070),
    edgeThickness: finalType === "ХДФ" || finalType === "ДВП" ? "" : finalType === "Фасад" ? "1.0" : "0.4",
  };
}

export async function parseDetailedCuttingExcelFile(
  input: File | ArrayBuffer,
  options?: {
    catalogMaterials?: Record<string, string[]>;
    ldspBrands?: Array<{ brand: string; format?: string; type?: string }>;
  },
): Promise<ParsedDetailedCuttingExcelResult> {
  let buffer: ArrayBuffer;
  if (input instanceof ArrayBuffer) {
    buffer = input;
  } else {
    buffer = await input.arrayBuffer();
  }

  const workbook = XLSX.read(buffer, { type: "array", codepage: 65001 });
  const targetSheetName =
    workbook.SheetNames.find((n) => /детал|раскрой|list|spec|detail/i.test(n)) ||
    workbook.SheetNames[0];

  if (!targetSheetName) {
    return { clusters: [], totalPartsCount: 0, skippedRowsCount: 0, detectedColumns: [] };
  }

  const sheet = workbook.Sheets[targetSheetName];
  const rawRows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: "" });

  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return { clusters: [], totalPartsCount: 0, skippedRowsCount: 0, detectedColumns: [] };
  }

  // Locate header row within top 15 rows
  let headerRowIdx = -1;
  let colMap = {
    material: -1,
    decor: -1,
    thickness: -1,
    name: -1,
    length: -1,
    width: -1,
    dimsCombined: -1,
    qty: -1,
    edgeTop: -1,
    edgeBottom: -1,
    edgeLeft: -1,
    edgeRight: -1,
    edgeGeneric: -1,
    rotate: -1,
  };

  for (let r = 0; r < Math.min(rawRows.length, 15); r++) {
    const row = rawRows[r];
    if (!Array.isArray(row)) continue;
    const cells = row.map((c) => normalizeStr(c).toLowerCase());
    const lenIdx = cells.findIndex((c) => /длин|высот|length|height|\bl\b/.test(c));
    const widIdx = cells.findIndex((c) => /ширин|width|\bw\b/.test(c));
    const dimsIdx = cells.findIndex((c) => /размер|габарит|size/.test(c));
    const qtyIdx = cells.findIndex((c) => /кол|qty|шт|count/.test(c));

    if ((lenIdx !== -1 && widIdx !== -1) || (dimsIdx !== -1 && qtyIdx !== -1)) {
      headerRowIdx = r;
      colMap.material = cells.findIndex((c) => /материал|плита|тип\s*материал|material/.test(c) && !/декор/.test(c));
      colMap.decor = cells.findIndex((c) => /декор|цвет|оттенок|артикул\s*материал|decor|color/.test(c));
      colMap.thickness = cells.findIndex((c) => /толщ|thick/.test(c));
      colMap.name = cells.findIndex((c) => /наимен|назван|деталь|part|name/.test(c) && !/материал/.test(c));
      colMap.length = lenIdx;
      colMap.width = widIdx;
      colMap.dimsCombined = dimsIdx;
      colMap.qty = qtyIdx;
      colMap.edgeLeft = cells.findIndex((c) => /лев|left|длин.*1|кромка\s*1|\bl1\b/.test(c));
      colMap.edgeRight = cells.findIndex((c) => /прав|right|длин.*2|кромка\s*2|\bl2\b/.test(c));
      colMap.edgeTop = cells.findIndex((c) => /верх|top|ширин.*1|кромка\s*3|\bw1\b/.test(c));
      colMap.edgeBottom = cells.findIndex((c) => /низ|bottom|ширин.*2|кромка\s*4|\bw2\b/.test(c));
      colMap.edgeGeneric = cells.findIndex((c) => /^кромка$|^кромление$|^edge$/.test(c));
      colMap.rotate = cells.findIndex((c) => /вращ|поворот|текстур|rotat/.test(c));
      break;
    }
  }

  // Fallback column order matching our official template if no explicit header matched
  if (headerRowIdx === -1) {
    headerRowIdx = -1;
    colMap = {
      material: 0,
      decor: 1,
      thickness: 2,
      name: 3,
      length: 4,
      width: 5,
      dimsCombined: -1,
      qty: 6,
      edgeLeft: 7,
      edgeRight: 8,
      edgeTop: 9,
      edgeBottom: 10,
      edgeGeneric: -1,
      rotate: 11,
    };
  }

  const brandDirectory = buildBrandDirectory(options?.ldspBrands);
  const allDecors = getAllDecorOptions(options?.catalogMaterials);

  const clusterMap = new Map<string, ParsedExcelMaterialCluster>();
  let totalPartsCount = 0;
  let skippedRowsCount = 0;

  let lastMaterialStr = "";
  let lastDecorStr = "";
  let lastThicknessStr = "";

  for (let r = headerRowIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row) || row.every((c) => !normalizeStr(c))) continue;

    let length = colMap.length !== -1 ? parseNumericMm(row[colMap.length]) : 0;
    let width = colMap.width !== -1 ? parseNumericMm(row[colMap.width]) : 0;

    if ((length <= 0 || width <= 0) && colMap.dimsCombined !== -1) {
      const dimRaw = normalizeStr(row[colMap.dimsCombined]).replace(/[×*х]/gi, "x");
      const parts = dimRaw.split("x").map((s) => parseNumericMm(s));
      if (parts.length >= 2) {
        length = parts[0];
        width = parts[1];
      }
    }

    if (length <= 0 || width <= 0) {
      skippedRowsCount++;
      continue;
    }

    const qtyRaw = colMap.qty !== -1 ? parseNumericMm(row[colMap.qty]) : 1;
    const qty = Math.max(1, Math.round(qtyRaw || 1));

    const rawMatCell = colMap.material !== -1 ? normalizeStr(row[colMap.material]) : "";
    const rawDecorCell = colMap.decor !== -1 ? normalizeStr(row[colMap.decor]) : "";
    const rawThickCell = colMap.thickness !== -1 ? normalizeStr(row[colMap.thickness]) : "";

    // Support merged/blank repeated material cells like standard client spreadsheets
    const effectiveMat = rawMatCell || (rawDecorCell || rawThickCell ? "" : lastMaterialStr);
    const effectiveDecor = rawDecorCell || (rawMatCell || rawThickCell ? "" : lastDecorStr);
    const effectiveThick = rawThickCell || (rawMatCell || rawDecorCell ? "" : lastThicknessStr);

    if (rawMatCell) lastMaterialStr = rawMatCell;
    if (rawDecorCell) lastDecorStr = rawDecorCell;
    if (rawThickCell) lastThicknessStr = rawThickCell;

    const partName = (colMap.name !== -1 ? normalizeStr(row[colMap.name]) : "") || `Деталь ${totalPartsCount + 1}`;

    const eTop = colMap.edgeTop !== -1 ? parseEdgeCell(row[colMap.edgeTop]) : { active: false };
    const eBottom = colMap.edgeBottom !== -1 ? parseEdgeCell(row[colMap.edgeBottom]) : { active: false };
    const eLeft = colMap.edgeLeft !== -1 ? parseEdgeCell(row[colMap.edgeLeft]) : { active: false };
    const eRight = colMap.edgeRight !== -1 ? parseEdgeCell(row[colMap.edgeRight]) : { active: false };
    const eGeneric = colMap.edgeGeneric !== -1 ? parseEdgeCell(row[colMap.edgeGeneric]) : { active: false };

    const edgeTop = eTop.active || eGeneric.active;
    const edgeBottom = eBottom.active || eGeneric.active;
    const edgeLeft = eLeft.active || eGeneric.active;
    const edgeRight = eRight.active || eGeneric.active;
    const edgeThicknessOverride =
      eTop.thickness || eBottom.thickness || eLeft.thickness || eRight.thickness || eGeneric.thickness;

    const canRotate = colMap.rotate !== -1 ? parseBoolRotate(row[colMap.rotate]) : false;

    const clusterKey = `${effectiveMat.toLowerCase()}|${effectiveDecor.toLowerCase()}|${effectiveThick.toLowerCase()}`;
    let cluster = clusterMap.get(clusterKey);

    if (!cluster) {
      const match = matchMaterialAgainstCatalog(
        effectiveMat || "Не указан",
        effectiveDecor,
        effectiveThick,
        brandDirectory,
        allDecors,
      );
      const displayParts = [effectiveMat, effectiveDecor, effectiveThick ? `${effectiveThick} мм` : ""].filter(Boolean);
      cluster = {
        clusterId: `imp_${clusterMap.size}_${Math.random().toString(36).slice(2, 7)}`,
        rawMaterial: effectiveMat || "Не указан",
        rawDecor: effectiveDecor,
        rawThickness: effectiveThick,
        displayRawLabel: displayParts.length > 0 ? displayParts.join(" • ") : "Материал не указан в файле",
        matchConfidence: !effectiveMat && !effectiveDecor ? "unmatched" : match.confidence,
        matchedType: match.type,
        matchedBrand: match.brand,
        matchedDecor: match.decor,
        matchedThickness: match.thickness,
        matchedSheetWidth: match.sheetWidth,
        matchedSheetHeight: match.sheetHeight,
        matchedEdgeThickness: match.edgeThickness,
        parts: [],
      };
      clusterMap.set(clusterKey, cluster);
    }

    cluster.parts.push({
      name: partName,
      length,
      width,
      qty,
      edgeTop,
      edgeBottom,
      edgeLeft,
      edgeRight,
      edgeThicknessOverride,
      canRotate,
    });
    totalPartsCount += qty;
  }

  return {
    clusters: Array.from(clusterMap.values()),
    totalPartsCount,
    skippedRowsCount,
    detectedColumns: headerRowIdx >= 0 ? (rawRows[headerRowIdx] || []).map(normalizeStr).filter(Boolean) : [],
  };
}
