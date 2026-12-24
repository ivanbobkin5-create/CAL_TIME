import type express from "express";
import crypto from "crypto";
import fs from "fs";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";
import { jsPDF } from "jspdf";
import {
  extractPublicPricelists,
  calculateFurnitureWithTiers,
  buildDraftProjectFromEstimate,
  buildThreeTierVariantProjects,
  normalizeKitchenLayoutType,
  stripMarkdownForVk,
  extractRussianPhone,
  type CompanyPricingContext,
  type ParametricFurnitureRequest,
  type FurnitureThreeTierEstimateResult,
  type VkBotCalcTemplateConfig,
  type ContractSumIncludesConfig,
  type BotTierTemplateConfig,
} from "../shared/calculatorCore";

export interface VkAiManagerDeps {
  prisma: any;
  localStore: any;
  isPostgresAvailable: () => boolean;
  dbQueryWithRetry: <T>(fn: () => Promise<T>, retries?: number) => Promise<T>;
  jwtSecret: string;
  superAdminEmails: Set<string>;
  resolveBitrixPortalTransport: (
    companyId: string,
    compData: any,
  ) => Promise<{
    hasTransport: boolean;
    portalOrigin: string;
    b24Domain: string;
    appId: string;
    callMethod: (method: string, bodyObj?: any) => Promise<{ ok: boolean; result?: any; error?: any }>;
  }>;
  invalidateCache?: (docPath: string) => void;
}

interface VkIntegrationRecord {
  id: string;
  companyId: string;
  vkGroupId: string;
  vkAccessToken: string;
  vkConfirmationToken: string;
  vkSecretKey: string | null;
  defaultPriceProfile: string;
  defaultCalcMethod: string;
  isActive: boolean;
  sendToBitrix24: boolean;
  followUpEnabled: boolean;
  leadMagnetText: string | null;
  aiBalanceRub: number;
  totalTokensUsed: number;
  customPromptNote: string | null;
  lowBalanceNotifiedAt: string | null;
  zeroBalanceNotifiedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

interface VkDialogSessionRecord {
  id: string;
  companyId: string;
  vkGroupId: string;
  vkPeerId: string;
  isPaused: boolean;
  pausedReason: string | null;
  pausedAt: string | null;
  activeBitrixDealId: string | null;
  activeBitrixContactId: string | null;
  activeProjectId: string | null;
  activeVariantGroupId: string | null;
  initialDealStageId: string | null;
  clientName: string | null;
  clientPhone: string | null;
  leadTemperature: string | null;
  preferredCallTime: string | null;
  clientComment: string | null;
  dailyReplyDate: string | null;
  dailyReplyCount: number;
  lastCalculatedAt: string | null;
  lastEstimateSummary: string | null;
  lastUserMessageAt: string | null;
  lastBotMessageAt: string | null;
  followUpStage: number;
  createdAt?: string;
  updatedAt?: string;
}

interface VkUsageLogRecord {
  id: string;
  companyId: string;
  vkGroupId: string;
  vkPeerId: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costRub: number;
  model: string | null;
  createdAt: string;
}

interface VkMessageRecord {
  id: string;
  companyId: string;
  vkGroupId: string;
  vkPeerId: string;
  vkEventId: string | null;
  role: "user" | "assistant";
  content: string;
  imageUrl: string | null;
  createdAt: string;
}

interface DebounceBucket {
  timer: NodeJS.Timeout;
  integration: VkIntegrationRecord;
  peerId: string;
  texts: string[];
  photoUrls: string[];
  eventKeys: string[];
}

const DAILY_REPLY_LIMIT_PER_PEER = 20;
const DEBOUNCE_WINDOW_MS = 6000;
const LOW_BALANCE_THRESHOLD_RUB = 30;
const DEFAULT_WELCOME_BONUS_RUB = 100;
let followUpSchedulerStarted = false;
let delayedEstimateWorkerStarted = false;
let cachedDejaVuRegularB64: string | null = null;
let cachedDejaVuBoldB64: string | null = null;

function getDejaVuFontsBase64(): { regular: string | null; bold: string | null } {
  try {
    if (cachedDejaVuRegularB64 === null) {
      const regPath = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf";
      cachedDejaVuRegularB64 = fs.existsSync(regPath) ? fs.readFileSync(regPath).toString("base64") : "";
    }
    if (cachedDejaVuBoldB64 === null) {
      const boldPath = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf";
      cachedDejaVuBoldB64 = fs.existsSync(boldPath) ? fs.readFileSync(boldPath).toString("base64") : "";
    }
  } catch {
    return { regular: null, bold: null };
  }
  return {
    regular: cachedDejaVuRegularB64 || null,
    bold: cachedDejaVuBoldB64 || null,
  };
}

// ---------------------------------------------------------------------------
// SECURITY, TIME & VK API HELPERS
// ---------------------------------------------------------------------------

function safeCompareSecret(a: string, b: string): boolean {
  if (!a || !b) return false;
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function maskToken(val: string | null | undefined): string {
  const s = String(val || "").trim();
  if (!s) return "";
  if (s.length <= 10) return "••••••••";
  return `${s.slice(0, 6)}••••••${s.slice(-4)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function getMoscowDateAndHour(now = new Date()): { dateStr: string; hour: number } {
  const mskMs = now.getTime() + 3 * 60 * 60 * 1000;
  const msk = new Date(mskMs);
  const y = msk.getUTCFullYear();
  const m = String(msk.getUTCMonth() + 1).padStart(2, "0");
  const d = String(msk.getUTCDate()).padStart(2, "0");
  return { dateStr: `${y}-${m}-${d}`, hour: msk.getUTCHours() };
}

function parseEnvTariffs(): { inputRubPer1k: number; outputRubPer1k: number } {
  const inputRaw = Number(process.env.AI_TARIFF_INPUT_RUB_PER_1K);
  const outputRaw = Number(process.env.AI_TARIFF_OUTPUT_RUB_PER_1K);
  return {
    inputRubPer1k: Number.isFinite(inputRaw) && inputRaw >= 0 ? inputRaw : 0.45,
    outputRubPer1k: Number.isFinite(outputRaw) && outputRaw >= 0 ? outputRaw : 1.8,
  };
}

function computeCostRubWithTariffs(
  promptTokens: number,
  completionTokens: number,
  tariffs: { inputRubPer1k: number; outputRubPer1k: number },
): number {
  const cost =
    (Math.max(0, promptTokens) / 1000) * tariffs.inputRubPer1k +
    (Math.max(0, completionTokens) / 1000) * tariffs.outputRubPer1k;
  return Number(cost.toFixed(6));
}

function normalizeIntegration(row: any): VkIntegrationRecord {
  return {
    id: String(row.id),
    companyId: String(row.companyId),
    vkGroupId: String(row.vkGroupId || ""),
    vkAccessToken: String(row.vkAccessToken || ""),
    vkConfirmationToken: String(row.vkConfirmationToken || ""),
    vkSecretKey: row.vkSecretKey ? String(row.vkSecretKey) : null,
    defaultPriceProfile: String(row.defaultPriceProfile || "retail"),
    defaultCalcMethod: String(row.defaultCalcMethod || "auto"),
    isActive: Boolean(row.isActive),
    sendToBitrix24: Boolean(row.sendToBitrix24),
    followUpEnabled: Boolean(row.followUpEnabled),
    leadMagnetText: row.leadMagnetText ? String(row.leadMagnetText) : null,
    aiBalanceRub: Number(row.aiBalanceRub ?? 0),
    totalTokensUsed: Number(row.totalTokensUsed ?? 0),
    customPromptNote: row.customPromptNote ? String(row.customPromptNote) : null,
    lowBalanceNotifiedAt: row.lowBalanceNotifiedAt ? new Date(row.lowBalanceNotifiedAt).toISOString() : null,
    zeroBalanceNotifiedAt: row.zeroBalanceNotifiedAt ? new Date(row.zeroBalanceNotifiedAt).toISOString() : null,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : undefined,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
  };
}

function normalizeSession(row: any): VkDialogSessionRecord {
  return {
    id: String(row.id || `${row.companyId}:${row.vkPeerId}`),
    companyId: String(row.companyId),
    vkGroupId: String(row.vkGroupId || ""),
    vkPeerId: String(row.vkPeerId),
    isPaused: Boolean(row.isPaused),
    pausedReason: row.pausedReason ? String(row.pausedReason) : null,
    pausedAt: row.pausedAt ? new Date(row.pausedAt).toISOString() : null,
    activeBitrixDealId: row.activeBitrixDealId ? String(row.activeBitrixDealId) : null,
    activeBitrixContactId: row.activeBitrixContactId ? String(row.activeBitrixContactId) : null,
    activeProjectId: row.activeProjectId ? String(row.activeProjectId) : null,
    activeVariantGroupId: row.activeVariantGroupId ? String(row.activeVariantGroupId) : null,
    initialDealStageId: row.initialDealStageId ? String(row.initialDealStageId) : null,
    clientName: row.clientName ? String(row.clientName) : null,
    clientPhone: row.clientPhone ? String(row.clientPhone) : null,
    leadTemperature: row.leadTemperature ? String(row.leadTemperature) : null,
    preferredCallTime: row.preferredCallTime ? String(row.preferredCallTime) : null,
    clientComment: row.clientComment ? String(row.clientComment) : null,
    dailyReplyDate: row.dailyReplyDate ? String(row.dailyReplyDate) : null,
    dailyReplyCount: Number(row.dailyReplyCount || 0),
    lastCalculatedAt: row.lastCalculatedAt ? new Date(row.lastCalculatedAt).toISOString() : null,
    lastEstimateSummary: row.lastEstimateSummary ? String(row.lastEstimateSummary) : null,
    lastUserMessageAt: row.lastUserMessageAt ? new Date(row.lastUserMessageAt).toISOString() : null,
    lastBotMessageAt: row.lastBotMessageAt ? new Date(row.lastBotMessageAt).toISOString() : null,
    followUpStage: Number(row.followUpStage || 0),
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : undefined,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
  };
}

function getTimewebCompletionsUrl(): string {
  const raw = String(process.env.TIMEWEB_OPENAI_URL || "").trim().replace(/\/+$/, "");
  if (!raw) return "";
  if (raw.endsWith("/chat/completions")) return raw;
  return `${raw}/chat/completions`;
}

function extractBestPhotoUrls(attachments: any[], maxPhotos = 4): string[] {
  if (!Array.isArray(attachments)) return [];
  const urls: string[] = [];
  for (const att of attachments) {
    if (att?.type !== "photo" || !att.photo) continue;
    let bestUrl = "";
    if (Array.isArray(att.photo.sizes) && att.photo.sizes.length > 0) {
      const sorted = [...att.photo.sizes].sort(
        (a: any, b: any) =>
          (Number(b.width) || 0) * (Number(b.height) || 0) -
          (Number(a.width) || 0) * (Number(a.height) || 0),
      );
      bestUrl = String(sorted[0]?.url || sorted[0]?.src || "");
    }
    if (!bestUrl && att.photo.orig_photo?.url) {
      bestUrl = String(att.photo.orig_photo.url);
    }
    if (bestUrl && /^https?:\/\//i.test(bestUrl) && !urls.includes(bestUrl)) {
      urls.push(bestUrl);
    }
    if (urls.length >= maxPhotos) break;
  }
  return urls;
}

function hasOnlyUnsupportedNonTextAttachment(text: string, attachments: any[]): boolean {
  if (String(text || "").trim().length > 0) return false;
  if (!Array.isArray(attachments) || attachments.length === 0) return false;
  const hasPhoto = attachments.some((a) => a?.type === "photo");
  if (hasPhoto) return false;
  return attachments.some((a) =>
    ["audio_message", "audio", "sticker"].includes(String(a?.type || "").toLowerCase()),
  );
}

function splitLongVkMessage(text: string, maxLen = 3900): string[] {
  const clean = stripMarkdownForVk(text);
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const chunks: string[] = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let splitAt = remaining.lastIndexOf("\n", maxLen);
    if (splitAt < maxLen * 0.5) splitAt = remaining.lastIndexOf(" ", maxLen);
    if (splitAt < maxLen * 0.5) splitAt = maxLen;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function callVkApi(
  method: string,
  accessToken: string,
  paramsObj: Record<string, string | number>,
): Promise<{ ok: boolean; response?: any; errorCode?: number; error?: string }> {
  const apiVersion = String(process.env.VK_API_VERSION || "5.199").trim();
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(paramsObj)) {
    params.set(k, String(v));
  }
  params.set("access_token", accessToken);
  params.set("v", apiVersion);

  const resp = await fetch(`https://api.vk.com/method/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    signal: AbortSignal.timeout(10000),
  });
  const data: any = await resp.json().catch(() => ({}));
  if (!resp.ok || data.error) {
    return {
      ok: false,
      errorCode: Number(data.error?.error_code || resp.status),
      error: data.error?.error_msg || `VK HTTP ${resp.status}`,
    };
  }
  return { ok: true, response: data.response };
}

function formatLeadTempRu(temp?: string | null): string {
  const t = String(temp || "").toLowerCase().trim();
  if (t === "hot" || t.includes("горяч")) return "Горячий";
  if (t === "warm" || t.includes("тепл")) return "Теплый";
  if (t === "browsing" || t.includes("прицен") || t.includes("холод")) return "Приценивается";
  return temp ? String(temp) : "Не указана";
}

async function uploadVkDocumentAttachment(
  accessToken: string,
  peerId: string,
  fileBuffer: Buffer,
  fileName: string,
): Promise<string | null> {
  try {
    const srvRes = await callVkApi("docs.getMessagesUploadServer", accessToken, {
      type: "doc",
      peer_id: peerId,
    });
    const uploadUrl = String(srvRes.response?.upload_url || "").trim();
    if (!srvRes.ok || !uploadUrl) return null;

    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(fileBuffer)], { type: "application/pdf" }), fileName);

    const upResp = await fetch(uploadUrl, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20000),
    });
    const upJson: any = await upResp.json().catch(() => ({}));
    if (!upResp.ok || !upJson?.file) return null;

    const saveRes = await callVkApi("docs.save", accessToken, {
      file: String(upJson.file),
      title: fileName.slice(0, 100),
    });
    const savedDoc = saveRes.response?.doc || (Array.isArray(saveRes.response) ? saveRes.response[0] : null);
    if (!saveRes.ok || !savedDoc?.owner_id || !savedDoc?.id) return null;
    return `doc${savedDoc.owner_id}_${savedDoc.id}`;
  } catch (err: any) {
    console.warn("[VK-BOT] uploadVkDocumentAttachment failed:", err?.message || err);
    return null;
  }
}

export function generateKpPdfBuffer(params: {
  companyName: string;
  generalDoc: any;
  compData: any;
  clientName?: string;
  estimate: FurnitureThreeTierEstimateResult;
  primaryVariantDoc?: any;
}): Buffer {
  const { companyName, generalDoc, compData, clientName, estimate, primaryVariantDoc } = params;
  const specCfg = generalDoc?.specificationConfig || {};
  const compInfo = generalDoc?.companyInfo || {};
  const fonts = getDejaVuFontsBase64();

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  let fontName = "helvetica";
  if (fonts.regular) {
    doc.addFileToVFS("DejaVuSans.ttf", fonts.regular);
    doc.addFont("DejaVuSans.ttf", "DejaVuSans", "normal");
    if (fonts.bold) {
      doc.addFileToVFS("DejaVuSans-Bold.ttf", fonts.bold);
      doc.addFont("DejaVuSans-Bold.ttf", "DejaVuSans", "bold");
    } else {
      doc.addFont("DejaVuSans.ttf", "DejaVuSans", "bold");
    }
    fontName = "DejaVuSans";
  }

  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > 278) {
      doc.addPage();
      y = 16;
    }
  };

  // Header banner
  doc.setFillColor(30, 41, 59);
  doc.rect(0, 0, pageW, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont(fontName, "bold");
  doc.setFontSize(14);
  doc.text(String(companyName || compData?.name || "Мебельная компания"), marginX, 11);

  doc.setFont(fontName, "normal");
  doc.setFontSize(8.5);
  const contacts: string[] = [];
  if (specCfg.companyPhone || compInfo.phone) contacts.push(`Тел.: ${specCfg.companyPhone || compInfo.phone}`);
  if (compInfo.email) contacts.push(compInfo.email);
  if (specCfg.telegramLink) contacts.push(`TG: ${specCfg.telegramLink}`);
  if (specCfg.maxLink) contacts.push(`MAX: ${specCfg.maxLink}`);
  if (contacts.length > 0) {
    const wrappedContacts = doc.splitTextToSize(contacts.join("  |  "), contentW);
    doc.text(wrappedContacts.slice(0, 2), marginX, 18.5);
  }

  y = 36;
  doc.setTextColor(15, 23, 42);
  doc.setFont(fontName, "bold");
  doc.setFontSize(13);
  const titleText = String(specCfg.proposalTitle || "КОММЕРЧЕСКОЕ ПРЕДЛОЖЕНИЕ").toUpperCase();
  doc.text(titleText, marginX, y);
  y += 6;

  doc.setFont(fontName, "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const dateStr = new Date().toLocaleDateString("ru-RU");
  const metaLine = [
    `Дата: ${dateStr}`,
    clientName ? `Клиент: ${clientName}` : "",
    `Изделие: ${estimate.furnitureLabel}`,
  ]
    .filter(Boolean)
    .join("   •   ");
  doc.text(metaLine, marginX, y);
  y += 5;
  doc.text(`Габариты: ${estimate.dimensionsSummary}`, marginX, y);
  y += 6;

  if (specCfg.proposalIntroText && String(specCfg.proposalIntroText).trim()) {
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    const introLines = doc.splitTextToSize(String(specCfg.proposalIntroText).trim(), contentW);
    ensureSpace(introLines.length * 4.5 + 4);
    doc.text(introLines, marginX, y);
    y += introLines.length * 4.3 + 4;
  }

  // 3-Tier comparison table
  ensureSpace(45);
  doc.setFont(fontName, "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text("Варианты комплектаций и ориентировочная стоимость:", marginX, y);
  y += 5;

  // Table header
  doc.setFillColor(241, 245, 249);
  doc.rect(marginX, y, contentW, 7.5, "F");
  doc.setFontSize(8.5);
  doc.text("Комплектация", marginX + 2, y + 5);
  doc.text("Фасады и фурнитура", marginX + 45, y + 5);
  doc.text("Стоимость", pageW - marginX - 2, y + 5, { align: "right" });
  y += 8.5;

  for (const tier of estimate.tiers || []) {
    const descParts = [tier.facadeLabel, tier.hardwareLabel, tier.countertopLabel || ""].filter(Boolean).join(" • ");
    const descLines = doc.splitTextToSize(descParts, 96);
    const rowH = Math.max(9, descLines.length * 4.2 + 4);
    ensureSpace(rowH + 2);

    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y - 1, contentW, rowH);

    doc.setFont(fontName, "bold");
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(tier.tierName, marginX + 2, y + 4);

    doc.setFont(fontName, "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(descLines, marginX + 45, y + 4);

    doc.setFont(fontName, "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${Number(tier.totalClientPriceRub || 0).toLocaleString("ru-RU")} ₽`, pageW - marginX - 2, y + 4.5, {
      align: "right",
    });
    y += rowH + 1.5;
  }

  y += 3;

  // What is included in contract price
  const csi = estimate.contractSumIncludes || specCfg.contractSumIncludes || {};
  const includedParts: string[] = ["материалы", "фурнитура", "изготовление"];
  if (csi.delivery === true) includedParts.push("доставка");
  if (csi.assembly !== false) includedParts.push("сборка и монтаж");
  const extraNotes: string[] = [];
  if (csi.delivery !== true && Number(estimate.separateDeliveryCostRub) > 0) {
    extraNotes.push(`доставка ориентировочно от ${estimate.separateDeliveryCostRub!.toLocaleString("ru-RU")} ₽`);
  }
  if (csi.assembly === false && Number(estimate.separateAssemblyCostRub) > 0) {
    extraNotes.push(`сборка/монтаж отдельно ~${estimate.separateAssemblyCostRub!.toLocaleString("ru-RU")} ₽`);
  }
  ensureSpace(14);
  doc.setFillColor(248, 250, 252);
  doc.rect(marginX, y, contentW, extraNotes.length > 0 ? 12 : 8, "F");
  doc.setFont(fontName, "normal");
  doc.setFontSize(8.3);
  doc.setTextColor(30, 41, 59);
  doc.text(`В стоимость расчёта включены: ${includedParts.join(", ")}.`, marginX + 3, y + 5);
  if (extraNotes.length > 0) {
    doc.text(`Дополнительные услуги (не входят в сумму): ${extraNotes.join("; ")}.`, marginX + 3, y + 9.8);
    y += 15;
  } else {
    y += 11;
  }

  // Materials & Hardware specification from primary variant
  const projData = primaryVariantDoc?.data || {};
  const showHardwarePrices = specCfg.showHardwarePrices !== false;
  const selDecor = projData.selectedDecor || {};
  const edgeDec = projData.edgeDecor || {};
  const edgeTh = projData.edgeThickness || {};
  const addedProducts: any[] = Array.isArray(projData.addedProducts) ? projData.addedProducts : [];

  ensureSpace(24);
  doc.setFont(fontName, "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text("Спецификация материалов и фурнитуры (вариант Оптима):", marginX, y);
  y += 5.5;

  doc.setFont(fontName, "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  for (const [key, val] of Object.entries(selDecor)) {
    const typeLabel = key.split("|")[0] || "Материал";
    const edgeInfo = edgeDec[key] ? `  |  Кромка: ${edgeDec[key]} (${edgeTh[key] || "0.4"} мм)` : "";
    const lineText = `• ${typeLabel}: ${val}${edgeInfo}`;
    const wrapped = doc.splitTextToSize(lineText, contentW);
    ensureSpace(wrapped.length * 4.2 + 1);
    doc.text(wrapped, marginX + 1, y);
    y += wrapped.length * 4.2 + 1;
  }

  if (addedProducts.length > 0) {
    y += 3;
    ensureSpace(14);
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, y, contentW, 6.5, "F");
    doc.setFont(fontName, "bold");
    doc.setFontSize(8.3);
    doc.setTextColor(15, 23, 42);
    doc.text("Комплектующие и фурнитура", marginX + 2, y + 4.5);
    doc.text("Кол-во", pageW - marginX - (showHardwarePrices ? 34 : 4), y + 4.5, { align: "right" });
    if (showHardwarePrices) {
      doc.text("Цена/ед.", pageW - marginX - 2, y + 4.5, { align: "right" });
    }
    y += 7.5;

    for (const item of addedProducts.slice(0, 22)) {
      const nameStr = String(item.name || "Комплектующее");
      const qtyStr = `${Number(item.qty || item.quantity || 1)} ${item.unit || "шт."}`;
      const priceVal = Number(item.price || 0);
      const wrappedName = doc.splitTextToSize(nameStr, showHardwarePrices ? contentW - 58 : contentW - 30);
      const rH = Math.max(5.5, wrappedName.length * 4 + 1.5);
      ensureSpace(rH + 1);
      doc.setFont(fontName, "normal");
      doc.setFontSize(8.2);
      doc.setTextColor(30, 41, 59);
      doc.text(wrappedName, marginX + 2, y + 3.5);
      doc.text(qtyStr, pageW - marginX - (showHardwarePrices ? 34 : 4), y + 3.5, { align: "right" });
      if (showHardwarePrices) {
        doc.text(priceVal > 0 ? `${priceVal.toLocaleString("ru-RU")} ₽` : "по каталогу", pageW - marginX - 2, y + 3.5, {
          align: "right",
        });
      }
      doc.setDrawColor(241, 245, 249);
      doc.line(marginX, y + rH, pageW - marginX, y + rH);
      y += rH + 0.5;
    }
  }

  y += 5;
  ensureSpace(14);
  doc.setFont(fontName, "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "Расчет является предварительным. Точная смета и 3D-проект фиксируются после бесплатного замера помещения.",
    marginX,
    y,
  );

  const arrBuf = doc.output("arraybuffer");
  return Buffer.from(arrBuf);
}

// ---------------------------------------------------------------------------
// MAIN REGISTRATION FUNCTION
// ---------------------------------------------------------------------------

export interface VkAiManagerHandle {
  topUpBalanceAtomic: (
    companyId: string,
    amountRub: number,
    adminEmail: string,
    note?: string,
  ) => Promise<{ companyId: string; aiBalanceRub: number }>;
}

export function registerVkAiManagerRoutes(app: express.Application, deps: VkAiManagerDeps): VkAiManagerHandle {
  const {
    prisma,
    localStore,
    isPostgresAvailable,
    dbQueryWithRetry,
    jwtSecret,
    superAdminEmails,
    resolveBitrixPortalTransport,
    invalidateCache,
  } = deps;

  // In-memory dedupe set + 6-second debounce buffers per (companyId:peerId)
  const recentVkEvents = new Map<string, number>();
  const debounceBuffers = new Map<string, DebounceBucket>();

  const markEventProcessedInMemory = (eventKey: string): boolean => {
    const now = Date.now();
    if (recentVkEvents.size > 3000) {
      for (const [k, ts] of recentVkEvents.entries()) {
        if (now - ts > 15 * 60 * 1000) recentVkEvents.delete(k);
      }
    }
    if (recentVkEvents.has(eventKey)) return false;
    recentVkEvents.set(eventKey, now);
    return true;
  };

  // --- Helper: Read/Write DbDocument ---
  async function readDocJson(docPath: string): Promise<any | null> {
    if (isPostgresAvailable()) {
      try {
        const pgDoc = await dbQueryWithRetry<any>(() =>
          prisma.dbDocument.findUnique({ where: { path: docPath } }),
        );
        if (pgDoc?.data) {
          return typeof pgDoc.data === "string" ? JSON.parse(pgDoc.data) : pgDoc.data;
        }
      } catch (_) {}
    }
    try {
      const localDoc = localStore.getDoc(docPath);
      if (localDoc?.data) {
        return typeof localDoc.data === "string" ? JSON.parse(localDoc.data) : localDoc.data;
      }
    } catch (_) {}
    return null;
  }

  async function writeDocJson(docPath: string, collection: string, docId: string, obj: any): Promise<void> {
    const str = JSON.stringify(obj);
    localStore.setDoc(docPath, collection, docId, str, false, !isPostgresAvailable());
    if (typeof invalidateCache === "function") {
      try {
        invalidateCache(docPath);
      } catch (_) {}
    }
    if (isPostgresAvailable()) {
      try {
        await dbQueryWithRetry(() =>
          prisma.dbDocument.upsert({
            where: { path: docPath },
            create: { path: docPath, collection, docId, data: str },
            update: { data: str, updatedAt: new Date() },
          }),
        );
      } catch (e: any) {
        console.warn(`[VK-BOT] writeDocJson PG fallback for ${docPath}:`, e?.message || e);
        localStore.setDoc(docPath, collection, docId, str, false, true);
        if (typeof invalidateCache === "function") {
          try {
            invalidateCache(docPath);
          } catch (_) {}
        }
      }
    }
  }

  async function readCollectionDocs(collectionPath: string): Promise<Array<{ id: string; path: string; data: any }>> {
    if (isPostgresAvailable()) {
      try {
        const rows = await dbQueryWithRetry<any[]>(() =>
          prisma.dbDocument.findMany({ where: { collection: collectionPath } }),
        );
        if (Array.isArray(rows) && rows.length > 0) {
          return rows
            .map((r) => {
              try {
                const parsed = typeof r.data === "string" ? JSON.parse(r.data) : r.data;
                return { id: String(r.docId || parsed?.id || ""), path: String(r.path), data: parsed };
              } catch {
                return null;
              }
            })
            .filter(Boolean) as Array<{ id: string; path: string; data: any }>;
        }
      } catch (_) {}
    }
    try {
      const localDocs = localStore.getCollection(collectionPath) || [];
      return localDocs
        .map((d: any) => {
          try {
            const parsed = typeof d.data === "string" ? JSON.parse(d.data) : d.data;
            const docId = String(d.docId || d.id || parsed?.id || "");
            return { id: docId, path: String(d.path || `${collectionPath}/${docId}`), data: parsed };
          } catch {
            return null;
          }
        })
        .filter(Boolean) as Array<{ id: string; path: string; data: any }>;
    } catch {
      return [];
    }
  }

  // --- SuperAdmin System AI Tariffs & Welcome Bonus (DB -> system/admin_settings -> .env fallback) ---
  interface SystemAiTariffSettings {
    aiTariffInputRubPer1k: number;
    aiTariffOutputRubPer1k: number;
    welcomeAiBonusRub: number;
    source: "database" | "env";
    updatedAt?: string | null;
    updatedBy?: string | null;
  }

  let cachedAiSettings: { value: SystemAiTariffSettings; expiresAt: number } | null = null;

  async function getSystemAiSettings(forceRefresh = false): Promise<SystemAiTariffSettings> {
    if (!forceRefresh && cachedAiSettings && Date.now() < cachedAiSettings.expiresAt) {
      return cachedAiSettings.value;
    }

    const envDefaults = parseEnvTariffs();
    let dbInput: number | null = null;
    let dbOutput: number | null = null;
    let dbBonus: number | null = null;
    let updatedAt: string | null = null;
    let updatedBy: string | null = null;

    if (isPostgresAvailable() && prisma.systemAiSettings) {
      try {
        const row = await dbQueryWithRetry<any>(() =>
          prisma.systemAiSettings.findUnique({ where: { id: "default" } }),
        );
        if (row) {
          if (row.aiTariffInputRubPer1k !== null && row.aiTariffInputRubPer1k !== undefined) {
            const n = Number(row.aiTariffInputRubPer1k);
            if (Number.isFinite(n) && n >= 0) dbInput = n;
          }
          if (row.aiTariffOutputRubPer1k !== null && row.aiTariffOutputRubPer1k !== undefined) {
            const n = Number(row.aiTariffOutputRubPer1k);
            if (Number.isFinite(n) && n >= 0) dbOutput = n;
          }
          if (row.welcomeAiBonusRub !== null && row.welcomeAiBonusRub !== undefined) {
            const n = Number(row.welcomeAiBonusRub);
            if (Number.isFinite(n) && n >= 0) dbBonus = n;
          }
          updatedAt = row.updatedAt ? new Date(row.updatedAt).toISOString() : null;
          updatedBy = row.updatedBy ? String(row.updatedBy) : null;
        }
      } catch (_) {}
    }

    // Also check DbDocument system/admin_settings mirror as fallback
    if (dbInput === null || dbOutput === null || dbBonus === null) {
      const adminDoc = await readDocJson("system/admin_settings");
      if (adminDoc && typeof adminDoc === "object") {
        if (dbInput === null && adminDoc.aiTariffInputRubPer1k !== undefined && adminDoc.aiTariffInputRubPer1k !== null && adminDoc.aiTariffInputRubPer1k !== "") {
          const n = Number(adminDoc.aiTariffInputRubPer1k);
          if (Number.isFinite(n) && n >= 0) dbInput = n;
        }
        if (dbOutput === null && adminDoc.aiTariffOutputRubPer1k !== undefined && adminDoc.aiTariffOutputRubPer1k !== null && adminDoc.aiTariffOutputRubPer1k !== "") {
          const n = Number(adminDoc.aiTariffOutputRubPer1k);
          if (Number.isFinite(n) && n >= 0) dbOutput = n;
        }
        if (dbBonus === null && adminDoc.welcomeAiBonusRub !== undefined && adminDoc.welcomeAiBonusRub !== null && adminDoc.welcomeAiBonusRub !== "") {
          const n = Number(adminDoc.welcomeAiBonusRub);
          if (Number.isFinite(n) && n >= 0) dbBonus = n;
        }
      }
    }

    const resolved: SystemAiTariffSettings = {
      aiTariffInputRubPer1k: dbInput !== null ? dbInput : envDefaults.inputRubPer1k,
      aiTariffOutputRubPer1k: dbOutput !== null ? dbOutput : envDefaults.outputRubPer1k,
      welcomeAiBonusRub: dbBonus !== null ? dbBonus : DEFAULT_WELCOME_BONUS_RUB,
      source: dbInput !== null || dbOutput !== null ? "database" : "env",
      updatedAt,
      updatedBy,
    };

    cachedAiSettings = { value: resolved, expiresAt: Date.now() + 30_000 };
    return resolved;
  }

  async function saveSystemAiSettings(params: {
    aiTariffInputRubPer1k: number;
    aiTariffOutputRubPer1k: number;
    welcomeAiBonusRub: number;
    updatedBy: string;
  }): Promise<SystemAiTariffSettings> {
    const cleanInput = Math.max(0, Number(params.aiTariffInputRubPer1k.toFixed(4)));
    const cleanOutput = Math.max(0, Number(params.aiTariffOutputRubPer1k.toFixed(4)));
    const cleanBonus = Math.max(0, Number(params.welcomeAiBonusRub.toFixed(2)));

    if (isPostgresAvailable() && prisma.systemAiSettings) {
      try {
        await dbQueryWithRetry(() =>
          prisma.systemAiSettings.upsert({
            where: { id: "default" },
            create: {
              id: "default",
              aiTariffInputRubPer1k: cleanInput,
              aiTariffOutputRubPer1k: cleanOutput,
              welcomeAiBonusRub: cleanBonus,
              updatedBy: params.updatedBy,
            },
            update: {
              aiTariffInputRubPer1k: cleanInput,
              aiTariffOutputRubPer1k: cleanOutput,
              welcomeAiBonusRub: cleanBonus,
              updatedBy: params.updatedBy,
            },
          }),
        );
      } catch (e: any) {
        console.warn("[VK-BOT] PG saveSystemAiSettings fallback:", e?.message || e);
      }
    }

    // Mirror into system/admin_settings document so localStore / admin view stays in sync
    const existingAdminDoc = (await readDocJson("system/admin_settings")) || {};
    await writeDocJson("system/admin_settings", "system", "admin_settings", {
      ...existingAdminDoc,
      aiTariffInputRubPer1k: cleanInput,
      aiTariffOutputRubPer1k: cleanOutput,
      welcomeAiBonusRub: cleanBonus,
      aiTariffsUpdatedAt: new Date().toISOString(),
      aiTariffsUpdatedBy: params.updatedBy,
    });

    cachedAiSettings = null;
    return getSystemAiSettings(true);
  }

  async function computeCostRubAsync(promptTokens: number, completionTokens: number): Promise<number> {
    const settings = await getSystemAiSettings();
    return computeCostRubWithTariffs(promptTokens, completionTokens, {
      inputRubPer1k: settings.aiTariffInputRubPer1k,
      outputRubPer1k: settings.aiTariffOutputRubPer1k,
    });
  }

  // --- Data Layer (Prisma PG primary + localStore fallback) ---
  const LOCAL_INT_COL = "vk_bot_integrations";
  const LOCAL_LOG_COL = "vk_bot_usage_logs";
  const LOCAL_MSG_COL = "vk_bot_messages";
  const LOCAL_SESS_COL = "vk_bot_sessions";
  const LOCAL_SENT_COL = "vk_bot_sent_messages";

  async function listAllIntegrations(): Promise<VkIntegrationRecord[]> {
    if (isPostgresAvailable() && prisma.vkBotIntegration) {
      try {
        const rows = await dbQueryWithRetry<any[]>(() => prisma.vkBotIntegration.findMany());
        return rows.map(normalizeIntegration);
      } catch (_) {}
    }
    const localDocs = localStore.getCollection(LOCAL_INT_COL) || [];
    return localDocs
      .map((d: any) => {
        try {
          return normalizeIntegration(typeof d.data === "string" ? JSON.parse(d.data) : d.data);
        } catch {
          return null;
        }
      })
      .filter(Boolean) as VkIntegrationRecord[];
  }

  async function getIntegrationByCompanyId(companyId: string): Promise<VkIntegrationRecord | null> {
    if (isPostgresAvailable() && prisma.vkBotIntegration) {
      try {
        const row = await dbQueryWithRetry(() =>
          prisma.vkBotIntegration.findUnique({ where: { companyId } }),
        );
        if (row) return normalizeIntegration(row);
      } catch (_) {}
    }
    const localDoc = localStore.getDoc(`${LOCAL_INT_COL}/${companyId}`);
    if (localDoc?.data) {
      try {
        return normalizeIntegration(typeof localDoc.data === "string" ? JSON.parse(localDoc.data) : localDoc.data);
      } catch (_) {}
    }
    return null;
  }

  async function getIntegrationByGroupId(vkGroupId: string): Promise<VkIntegrationRecord | null> {
    const cleanGroupId = String(vkGroupId || "").replace(/\D+/g, "");
    if (!cleanGroupId) return null;
    if (isPostgresAvailable() && prisma.vkBotIntegration) {
      try {
        const row = await dbQueryWithRetry(() =>
          prisma.vkBotIntegration.findUnique({ where: { vkGroupId: cleanGroupId } }),
        );
        if (row) return normalizeIntegration(row);
      } catch (_) {}
    }
    const allLocal = localStore.getCollection(LOCAL_INT_COL) || [];
    for (const d of allLocal) {
      try {
        const parsed = typeof d.data === "string" ? JSON.parse(d.data) : d.data;
        if (String(parsed?.vkGroupId || "") === cleanGroupId) {
          return normalizeIntegration(parsed);
        }
      } catch (_) {}
    }
    return null;
  }

  async function upsertIntegration(
    companyId: string,
    payload: {
      vkGroupId: string;
      vkAccessToken: string;
      vkConfirmationToken: string;
      vkSecretKey: string | null;
      defaultPriceProfile: string;
      defaultCalcMethod: string;
      isActive: boolean;
      sendToBitrix24: boolean;
      followUpEnabled: boolean;
      leadMagnetText: string | null;
      customPromptNote: string | null;
    },
  ): Promise<VkIntegrationRecord> {
    const existing = await getIntegrationByCompanyId(companyId);
    const ownerOfGroup = await getIntegrationByGroupId(payload.vkGroupId);
    if (ownerOfGroup && ownerOfGroup.companyId !== companyId) {
      throw new Error("Эта группа ВКонтакте уже подключена к другой компании в Мебель План.");
    }

    // Credit welcomeAiBonusRub automatically on first-time setup if configured in SuperAdmin
    let initialBalance = existing?.aiBalanceRub ?? 0;
    if (!existing) {
      const sysSettings = await getSystemAiSettings();
      if (sysSettings.welcomeAiBonusRub > 0) {
        initialBalance = sysSettings.welcomeAiBonusRub;
      }
    }

    if (isPostgresAvailable() && prisma.vkBotIntegration) {
      try {
        const saved = await dbQueryWithRetry(() =>
          prisma.vkBotIntegration.upsert({
            where: { companyId },
            create: {
              companyId,
              vkGroupId: payload.vkGroupId,
              vkAccessToken: payload.vkAccessToken,
              vkConfirmationToken: payload.vkConfirmationToken,
              vkSecretKey: payload.vkSecretKey,
              defaultPriceProfile: payload.defaultPriceProfile,
              defaultCalcMethod: payload.defaultCalcMethod,
              isActive: payload.isActive,
              sendToBitrix24: payload.sendToBitrix24,
              followUpEnabled: payload.followUpEnabled,
              leadMagnetText: payload.leadMagnetText,
              customPromptNote: payload.customPromptNote,
              aiBalanceRub: initialBalance,
              totalTokensUsed: BigInt(existing?.totalTokensUsed ?? 0),
            },
            update: {
              vkGroupId: payload.vkGroupId,
              vkAccessToken: payload.vkAccessToken,
              vkConfirmationToken: payload.vkConfirmationToken,
              vkSecretKey: payload.vkSecretKey,
              defaultPriceProfile: payload.defaultPriceProfile,
              defaultCalcMethod: payload.defaultCalcMethod,
              isActive: payload.isActive,
              sendToBitrix24: payload.sendToBitrix24,
              followUpEnabled: payload.followUpEnabled,
              leadMagnetText: payload.leadMagnetText,
              customPromptNote: payload.customPromptNote,
            },
          }),
        );
        const norm = normalizeIntegration(saved);
        localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(norm), false, false);
        return norm;
      } catch (e: any) {
        if (String(e?.code) === "P2002") {
          throw new Error("Эта группа ВКонтакте уже подключена к другой компании.");
        }
        console.warn("[VK-BOT] PG upsertIntegration fallback to localStore:", e?.message || e);
      }
    }

    const now = new Date().toISOString();
    const record: VkIntegrationRecord = {
      id: existing?.id || crypto.randomUUID(),
      companyId,
      vkGroupId: payload.vkGroupId,
      vkAccessToken: payload.vkAccessToken,
      vkConfirmationToken: payload.vkConfirmationToken,
      vkSecretKey: payload.vkSecretKey,
      defaultPriceProfile: payload.defaultPriceProfile,
      defaultCalcMethod: payload.defaultCalcMethod,
      isActive: payload.isActive,
      sendToBitrix24: payload.sendToBitrix24,
      followUpEnabled: payload.followUpEnabled,
      leadMagnetText: payload.leadMagnetText,
      aiBalanceRub: initialBalance,
      totalTokensUsed: existing?.totalTokensUsed ?? 0,
      customPromptNote: payload.customPromptNote,
      lowBalanceNotifiedAt: existing?.lowBalanceNotifiedAt ?? null,
      zeroBalanceNotifiedAt: existing?.zeroBalanceNotifiedAt ?? null,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(record), false, true);
    localStore.flushNow?.();
    return record;
  }

  // --- Dialog Session Persistence ---
  async function getDialogSession(companyId: string, vkPeerId: string): Promise<VkDialogSessionRecord | null> {
    if (isPostgresAvailable() && prisma.vkBotDialogSession) {
      try {
        const row = await dbQueryWithRetry(() =>
          prisma.vkBotDialogSession.findUnique({
            where: { companyId_vkPeerId: { companyId, vkPeerId } },
          }),
        );
        if (row) return normalizeSession(row);
      } catch (_) {}
    }
    const localDoc = localStore.getDoc(`${LOCAL_SESS_COL}/${companyId}/${vkPeerId}`);
    if (localDoc?.data) {
      try {
        return normalizeSession(typeof localDoc.data === "string" ? JSON.parse(localDoc.data) : localDoc.data);
      } catch (_) {}
    }
    return null;
  }

  async function listDialogSessions(companyId: string, limit = 100): Promise<VkDialogSessionRecord[]> {
    if (isPostgresAvailable() && prisma.vkBotDialogSession) {
      try {
        const rows = await dbQueryWithRetry<any[]>(() =>
          prisma.vkBotDialogSession.findMany({
            where: { companyId },
            orderBy: { updatedAt: "desc" },
            take: limit,
          }),
        );
        return rows.map(normalizeSession);
      } catch (_) {}
    }
    const col = `${LOCAL_SESS_COL}/${companyId}`;
    const docs = localStore.getCollection(col) || [];
    return docs
      .map((d: any) => {
        try {
          return normalizeSession(typeof d.data === "string" ? JSON.parse(d.data) : d.data);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort(
        (a: any, b: any) =>
          new Date(b.updatedAt || b.createdAt || 0).getTime() -
          new Date(a.updatedAt || a.createdAt || 0).getTime(),
      )
      .slice(0, limit) as VkDialogSessionRecord[];
  }

  async function upsertDialogSession(
    companyId: string,
    vkGroupId: string,
    vkPeerId: string,
    patch: Partial<VkDialogSessionRecord>,
  ): Promise<VkDialogSessionRecord> {
    const existing = await getDialogSession(companyId, vkPeerId);
    const nowIso = new Date().toISOString();

    const toDateOrNull = (val: string | null | undefined, fallback: string | null): Date | null => {
      if (val === undefined) return fallback ? new Date(fallback) : null;
      return val ? new Date(val) : null;
    };

    const merged: VkDialogSessionRecord = {
      id: existing?.id || crypto.randomUUID(),
      companyId,
      vkGroupId: vkGroupId || existing?.vkGroupId || "",
      vkPeerId,
      isPaused: patch.isPaused !== undefined ? patch.isPaused : existing?.isPaused ?? false,
      pausedReason: patch.pausedReason !== undefined ? patch.pausedReason : existing?.pausedReason ?? null,
      pausedAt: patch.pausedAt !== undefined ? patch.pausedAt : existing?.pausedAt ?? null,
      activeBitrixDealId:
        patch.activeBitrixDealId !== undefined ? patch.activeBitrixDealId : existing?.activeBitrixDealId ?? null,
      activeBitrixContactId:
        patch.activeBitrixContactId !== undefined
          ? patch.activeBitrixContactId
          : existing?.activeBitrixContactId ?? null,
      activeProjectId: patch.activeProjectId !== undefined ? patch.activeProjectId : existing?.activeProjectId ?? null,
      activeVariantGroupId:
        patch.activeVariantGroupId !== undefined ? patch.activeVariantGroupId : existing?.activeVariantGroupId ?? null,
      initialDealStageId:
        patch.initialDealStageId !== undefined ? patch.initialDealStageId : existing?.initialDealStageId ?? null,
      clientName: patch.clientName !== undefined ? patch.clientName : existing?.clientName ?? null,
      clientPhone: patch.clientPhone !== undefined ? patch.clientPhone : existing?.clientPhone ?? null,
      leadTemperature: patch.leadTemperature !== undefined ? patch.leadTemperature : existing?.leadTemperature ?? null,
      preferredCallTime:
        patch.preferredCallTime !== undefined ? patch.preferredCallTime : existing?.preferredCallTime ?? null,
      clientComment: patch.clientComment !== undefined ? patch.clientComment : existing?.clientComment ?? null,
      dailyReplyDate: patch.dailyReplyDate !== undefined ? patch.dailyReplyDate : existing?.dailyReplyDate ?? null,
      dailyReplyCount: patch.dailyReplyCount !== undefined ? patch.dailyReplyCount : existing?.dailyReplyCount ?? 0,
      lastCalculatedAt:
        patch.lastCalculatedAt !== undefined ? patch.lastCalculatedAt : existing?.lastCalculatedAt ?? null,
      lastEstimateSummary:
        patch.lastEstimateSummary !== undefined ? patch.lastEstimateSummary : existing?.lastEstimateSummary ?? null,
      lastUserMessageAt:
        patch.lastUserMessageAt !== undefined ? patch.lastUserMessageAt : existing?.lastUserMessageAt ?? null,
      lastBotMessageAt:
        patch.lastBotMessageAt !== undefined ? patch.lastBotMessageAt : existing?.lastBotMessageAt ?? null,
      followUpStage: patch.followUpStage !== undefined ? patch.followUpStage : existing?.followUpStage ?? 0,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    if (isPostgresAvailable() && prisma.vkBotDialogSession) {
      try {
        const saved = await dbQueryWithRetry(() =>
          prisma.vkBotDialogSession.upsert({
            where: { companyId_vkPeerId: { companyId, vkPeerId } },
            create: {
              companyId,
              vkGroupId: merged.vkGroupId,
              vkPeerId,
              isPaused: merged.isPaused,
              pausedReason: merged.pausedReason,
              pausedAt: toDateOrNull(merged.pausedAt, null),
              activeBitrixDealId: merged.activeBitrixDealId,
              activeBitrixContactId: merged.activeBitrixContactId,
              activeProjectId: merged.activeProjectId,
              activeVariantGroupId: merged.activeVariantGroupId,
              initialDealStageId: merged.initialDealStageId,
              clientName: merged.clientName,
              clientPhone: merged.clientPhone,
              leadTemperature: merged.leadTemperature,
              preferredCallTime: merged.preferredCallTime,
              clientComment: merged.clientComment,
              dailyReplyDate: merged.dailyReplyDate,
              dailyReplyCount: merged.dailyReplyCount,
              lastCalculatedAt: toDateOrNull(merged.lastCalculatedAt, null),
              lastEstimateSummary: merged.lastEstimateSummary,
              lastUserMessageAt: toDateOrNull(merged.lastUserMessageAt, null),
              lastBotMessageAt: toDateOrNull(merged.lastBotMessageAt, null),
              followUpStage: merged.followUpStage,
            },
            update: {
              vkGroupId: merged.vkGroupId,
              isPaused: merged.isPaused,
              pausedReason: merged.pausedReason,
              pausedAt: toDateOrNull(merged.pausedAt, null),
              activeBitrixDealId: merged.activeBitrixDealId,
              activeBitrixContactId: merged.activeBitrixContactId,
              activeProjectId: merged.activeProjectId,
              activeVariantGroupId: merged.activeVariantGroupId,
              initialDealStageId: merged.initialDealStageId,
              clientName: merged.clientName,
              clientPhone: merged.clientPhone,
              leadTemperature: merged.leadTemperature,
              preferredCallTime: merged.preferredCallTime,
              clientComment: merged.clientComment,
              dailyReplyDate: merged.dailyReplyDate,
              dailyReplyCount: merged.dailyReplyCount,
              lastCalculatedAt: toDateOrNull(merged.lastCalculatedAt, null),
              lastEstimateSummary: merged.lastEstimateSummary,
              lastUserMessageAt: toDateOrNull(merged.lastUserMessageAt, null),
              lastBotMessageAt: toDateOrNull(merged.lastBotMessageAt, null),
              followUpStage: merged.followUpStage,
            },
          }),
        );
        const norm = normalizeSession(saved);
        localStore.setDoc(
          `${LOCAL_SESS_COL}/${companyId}/${vkPeerId}`,
          `${LOCAL_SESS_COL}/${companyId}`,
          vkPeerId,
          JSON.stringify(norm),
          false,
          false,
        );
        return norm;
      } catch (e: any) {
        console.warn("[VK-BOT] PG upsertDialogSession fallback:", e?.message || e);
      }
    }

    localStore.setDoc(
      `${LOCAL_SESS_COL}/${companyId}/${vkPeerId}`,
      `${LOCAL_SESS_COL}/${companyId}`,
      vkPeerId,
      JSON.stringify(merged),
      false,
      true,
    );
    return merged;
  }

  // --- Bot-Sent Message Registry (for message_reply human/robot takeover detection) ---
  const recentBotSentMessageIds = new Set<string>();
  // Track random_id generated BEFORE calling VK API so late/out-of-order `message_reply` callbacks never self-pause
  const recentBotSentRandomIds = new Set<string>();
  // Pre-send lock (`${groupId}_${peerId}` -> timestamp ms) to avoid race condition where VK fires
  // `message_reply` before `messages.send` returns and records the message ID.
  const botSendingTimestamps = new Map<string, number>();

  async function recordBotSentMessage(
    companyId: string,
    vkGroupId: string,
    vkPeerId: string,
    vkMessageId: string | number,
  ): Promise<void> {
    const cleanId = String(vkMessageId || "").trim();
    if (!cleanId || cleanId === "0") return;
    const memKey = `${vkGroupId}:${cleanId}`;
    recentBotSentMessageIds.add(memKey);
    if (recentBotSentMessageIds.size > 5000) {
      const first = recentBotSentMessageIds.values().next().value;
      if (first) recentBotSentMessageIds.delete(first);
    }

    if (isPostgresAvailable() && prisma.vkBotSentMessage) {
      try {
        await dbQueryWithRetry(() =>
          prisma.vkBotSentMessage.upsert({
            where: { vkGroupId_vkMessageId: { vkGroupId, vkMessageId: cleanId } },
            create: { companyId, vkGroupId, vkPeerId, vkMessageId: cleanId },
            update: {},
          }),
        );
      } catch (_) {}
    }

    localStore.setDoc(
      `${LOCAL_SENT_COL}/${vkGroupId}/${cleanId}`,
      `${LOCAL_SENT_COL}/${vkGroupId}`,
      cleanId,
      JSON.stringify({ companyId, vkGroupId, vkPeerId, vkMessageId: cleanId, createdAt: new Date().toISOString() }),
      false,
      false,
    );
  }

  async function wasMessageSentByOurBot(vkGroupId: string, vkMessageId: string | number): Promise<boolean> {
    const cleanId = String(vkMessageId || "").trim();
    if (!cleanId) return false;
    if (recentBotSentMessageIds.has(`${vkGroupId}:${cleanId}`)) return true;

    if (isPostgresAvailable() && prisma.vkBotSentMessage) {
      try {
        const found = await dbQueryWithRetry(() =>
          prisma.vkBotSentMessage.findUnique({
            where: { vkGroupId_vkMessageId: { vkGroupId, vkMessageId: cleanId } },
          }),
        );
        if (found) return true;
      } catch (_) {}
    }

    const localDoc = localStore.getDoc(`${LOCAL_SENT_COL}/${vkGroupId}/${cleanId}`);
    return Boolean(localDoc);
  }

  // Send message to VK + strip Markdown + record returned message_id in VkBotSentMessage
  async function sendTrackedVkMessage(params: {
    companyId: string;
    vkGroupId: string;
    accessToken: string;
    peerId: string;
    text: string;
    useUserId?: boolean;
    attachments?: string[];
  }): Promise<{ ok: boolean; messageIds: string[]; errorCode?: number; error?: string }> {
    const { companyId, vkGroupId, accessToken, peerId, text, useUserId, attachments } = params;
    const chunks = splitLongVkMessage(text);
    const messageIds: string[] = [];

    const lockKey = `${vkGroupId}_${peerId}`;
    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      const chunk = chunks[cIdx];
      const randomId = crypto.randomInt(1, 2147483647);
      const payload: Record<string, string | number> = {
        random_id: randomId,
        message: chunk,
      };
      if (useUserId) {
        payload.user_id = String(peerId);
      } else {
        payload.peer_id = String(peerId);
      }
      if (cIdx === chunks.length - 1 && Array.isArray(attachments) && attachments.length > 0) {
        payload.attachment = attachments.join(",");
      }

      // Pre-register random_id & 20-second lock BEFORE calling VK API so fast/late `message_reply` callbacks never self-pause
      const randomIdKey = `${vkGroupId}:${randomId}`;
      recentBotSentRandomIds.add(randomIdKey);
      if (recentBotSentRandomIds.size > 5000) {
        const first = recentBotSentRandomIds.values().next().value;
        if (first) recentBotSentRandomIds.delete(first);
      }
      botSendingTimestamps.set(lockKey, Date.now());
      if (botSendingTimestamps.size > 2000) {
        const cutoff = Date.now() - 60_000;
        for (const [k, ts] of botSendingTimestamps.entries()) {
          if (ts < cutoff) botSendingTimestamps.delete(k);
        }
      }

      const res = await callVkApi("messages.send", accessToken, payload);
      if (!res.ok) {
        return { ok: false, messageIds, errorCode: res.errorCode, error: res.error };
      }
      botSendingTimestamps.set(lockKey, Date.now());
      const rawResp = res.response;
      const msgId = String(
        typeof rawResp === "object" && rawResp !== null
          ? (Array.isArray(rawResp) ? rawResp[0]?.message_id : rawResp.message_id) ?? ""
          : rawResp ?? "",
      ).trim();
      if (msgId && msgId !== "0") {
        messageIds.push(msgId);
        await recordBotSentMessage(companyId, vkGroupId, String(peerId), msgId);
      }
      // Also persist randomId in localStore so even server restarts don't cause false pause on delayed retries
      localStore.setDoc(
        `${LOCAL_SENT_COL}/${vkGroupId}/rand_${randomId}`,
        `${LOCAL_SENT_COL}/${vkGroupId}`,
        `rand_${randomId}`,
        JSON.stringify({ companyId, vkGroupId, vkPeerId: String(peerId), randomId: String(randomId), createdAt: new Date().toISOString() }),
        false,
        false,
      );
    }
    return { ok: true, messageIds };
  }

  interface VkBotAlertSettings {
    lowBalanceThresholdRub: number;
    notifyChannel: "app" | "email" | "both";
    hasToppedUp: boolean;
    updatedAt?: string;
  }

  async function getVkAlertSettings(
    companyId: string,
    existingIntegration?: VkIntegrationRecord | null,
  ): Promise<VkBotAlertSettings> {
    const raw = await readDocJson(`companies/${companyId}/settings/vk_bot_alerts`);
    let hasToppedUp = Boolean(raw?.hasToppedUp);
    if (!hasToppedUp) {
      const topups = await readCollectionDocs(`companies/${companyId}/vk_bot_topups`);
      if (Array.isArray(topups) && topups.length > 0) {
        hasToppedUp = true;
      } else if (existingIntegration && Number(existingIntegration.aiBalanceRub || 0) > DEFAULT_WELCOME_BONUS_RUB + 0.01) {
        hasToppedUp = true;
      }
    }
    const rawThresh = Number(raw?.lowBalanceThresholdRub);
    const lowBalanceThresholdRub =
      Number.isFinite(rawThresh) && rawThresh >= 1 && rawThresh <= 50000
        ? Math.round(rawThresh)
        : LOW_BALANCE_THRESHOLD_RUB;
    const notifyChannel: "app" | "email" | "both" =
      raw?.notifyChannel === "app" || raw?.notifyChannel === "email" || raw?.notifyChannel === "both"
        ? raw.notifyChannel
        : "both";
    return {
      lowBalanceThresholdRub,
      notifyChannel,
      hasToppedUp,
      updatedAt: raw?.updatedAt || undefined,
    };
  }

  async function saveVkAlertSettings(
    companyId: string,
    patch: Partial<VkBotAlertSettings>,
    existingIntegration?: VkIntegrationRecord | null,
  ): Promise<VkBotAlertSettings> {
    const current = await getVkAlertSettings(companyId, existingIntegration);
    const next: VkBotAlertSettings = {
      lowBalanceThresholdRub:
        patch.lowBalanceThresholdRub !== undefined &&
        Number.isFinite(patch.lowBalanceThresholdRub) &&
        patch.lowBalanceThresholdRub >= 1 &&
        patch.lowBalanceThresholdRub <= 50000
          ? Math.round(patch.lowBalanceThresholdRub)
          : current.lowBalanceThresholdRub,
      notifyChannel:
        patch.notifyChannel === "app" || patch.notifyChannel === "email" || patch.notifyChannel === "both"
          ? patch.notifyChannel
          : current.notifyChannel,
      hasToppedUp: patch.hasToppedUp !== undefined ? Boolean(patch.hasToppedUp) : current.hasToppedUp,
      updatedAt: new Date().toISOString(),
    };
    await writeDocJson(`companies/${companyId}/settings/vk_bot_alerts`, `companies/${companyId}/settings`, "vk_bot_alerts", next);
    return next;
  }

  async function getCompanyAdminEmails(companyId: string, compData: any): Promise<string[]> {
    const emails = new Set<string>();
    const addEmail = (val: any) => {
      const em = String(val || "").toLowerCase().trim();
      if (em && em.includes("@") && !em.endsWith("@bitrix24.ru")) {
        emails.add(em);
      }
    };
    addEmail(compData?.ownerEmail);
    addEmail(compData?.adminEmail);
    const emps = await readCollectionDocs(`companies/${companyId}/employees`);
    for (const emp of emps) {
      const empData = emp?.data || {};
      if (String(empData.role || "").toLowerCase() === "admin") {
        addEmail(empData.email);
      }
    }
    if (emails.size === 0) {
      addEmail(compData?.email);
    }
    return Array.from(emails);
  }

  // --- Low / Zero Balance Notification to Company Admins Only ---
  async function maybeSendBalanceAlert(integration: VkIntegrationRecord, newBalanceRub: number): Promise<void> {
    const alertCfg = await getVkAlertSettings(integration.companyId, integration);
    const threshold = alertCfg.lowBalanceThresholdRub;
    const isZero = newBalanceRub <= 0;
    const isLow = !isZero && newBalanceRub < threshold;
    if (!isZero && !isLow) return;

    if (isZero && integration.zeroBalanceNotifiedAt) return;
    if (isLow && integration.lowBalanceNotifiedAt) return;

    const nowDate = new Date();
    const nowIso = nowDate.toISOString();

    // Mark notified first to prevent duplicate concurrent emails
    const updateData = isZero ? { zeroBalanceNotifiedAt: nowDate } : { lowBalanceNotifiedAt: nowDate };
    if (isPostgresAvailable() && prisma.vkBotIntegration) {
      try {
        await dbQueryWithRetry(() =>
          prisma.vkBotIntegration.update({
            where: { companyId: integration.companyId },
            data: updateData,
          }),
        );
      } catch (_) {}
    }
    const updatedLocal: VkIntegrationRecord = {
      ...integration,
      aiBalanceRub: newBalanceRub,
      ...(isZero ? { zeroBalanceNotifiedAt: nowIso } : { lowBalanceNotifiedAt: nowIso }),
    };
    localStore.setDoc(
      `${LOCAL_INT_COL}/${integration.companyId}`,
      LOCAL_INT_COL,
      integration.companyId,
      JSON.stringify(updatedLocal),
      false,
      false,
    );

    if (alertCfg.notifyChannel === "app") return;

    try {
      const compData = await readDocJson(`companies/${integration.companyId}`);
      const adminEmails = await getCompanyAdminEmails(integration.companyId, compData);
      const smtpHost = String(process.env.SMTP_HOST || "").trim();
      const smtpUser = String(process.env.SMTP_USER || "").trim();
      const smtpPass = String(process.env.SMTP_PASS || "").trim();
      if (adminEmails.length === 0 || !smtpHost || !smtpUser || !smtpPass) return;

      const smtpPort = Number(process.env.SMTP_PORT || 465);
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
        tls: { rejectUnauthorized: false },
      });

      const appUrl = String(process.env.APP_URL || "https://mebel-plan.ru").replace(/\/+$/, "");
      const subject = isZero
        ? "Мебель План: ИИ-менеджер ВКонтакте остановлен (баланс 0 ₽)"
        : `Мебель План: низкий баланс ИИ-менеджера ВКонтакте (${newBalanceRub.toFixed(2)} ₽)`;
      const bodyText = isZero
        ? `Здравствуйте!\n\nБаланс ИИ-менеджера ВКонтакте компании «${compData?.name || integration.companyId}» достиг 0 ₽. Бот временно приостановил ответы покупателям.\n\nПополните баланс в разделе «Настройки → Бот ВКонтакте (ИИ)»: ${appUrl}`
        : `Здравствуйте!\n\nНа балансе ИИ-менеджера ВКонтакте компании «${compData?.name || integration.companyId}» осталось ${newBalanceRub.toFixed(2)} ₽ (порог уведомления: ${threshold} ₽).\n\nРекомендуем пополнить баланс в разделе «Настройки → Бот ВКонтакте (ИИ)», чтобы бот не прерывал диалоги с клиентами: ${appUrl}`;

      await transporter.sendMail({
        from: process.env.SMTP_FROM || `"Мебель План" <${smtpUser}>`,
        to: adminEmails.join(", "),
        subject,
        text: bodyText,
      });
    } catch (mailErr: any) {
      console.warn("[VK-BOT] Balance alert email failed:", mailErr?.message || mailErr);
    }
  }

  async function deductBalanceAndLogUsage(params: {
    integration: VkIntegrationRecord;
    vkPeerId: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costRub: number;
    model: string | null;
  }): Promise<{ newBalanceRub: number }> {
    const { integration, vkPeerId, promptTokens, completionTokens, totalTokens, costRub, model } = params;
    const { companyId, vkGroupId } = integration;
    const safeCost = Math.max(0, Number(costRub) || 0);
    const safeTotal = Math.max(0, Math.round(totalTokens || promptTokens + completionTokens));

    let newBalance = Number(((integration.aiBalanceRub ?? 0) - safeCost).toFixed(4));
    let savedToPg = false;

    if (isPostgresAvailable() && prisma.vkBotIntegration && prisma.vkBotUsageLog) {
      try {
        const result = await dbQueryWithRetry(async () => {
          return prisma.$transaction(async (tx: any) => {
            const updated = await tx.vkBotIntegration.update({
              where: { companyId },
              data: {
                aiBalanceRub: { decrement: safeCost },
                totalTokensUsed: { increment: BigInt(safeTotal) },
              },
            });
            await tx.vkBotUsageLog.create({
              data: {
                companyId,
                vkGroupId,
                vkPeerId,
                promptTokens,
                completionTokens,
                totalTokens: safeTotal,
                costRub: safeCost,
                model,
              },
            });
            return updated;
          });
        });
        const norm = normalizeIntegration(result);
        newBalance = norm.aiBalanceRub;
        localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(norm), false, false);
        savedToPg = true;
      } catch (e: any) {
        console.warn("[VK-BOT] PG atomic deduct fallback to localStore:", e?.message || e);
      }
    }

    if (!savedToPg) {
      const existing = (await getIntegrationByCompanyId(companyId)) || integration;
      newBalance = Number(((existing.aiBalanceRub ?? 0) - safeCost).toFixed(4));
      const updated: VkIntegrationRecord = {
        ...existing,
        aiBalanceRub: newBalance,
        totalTokensUsed: (existing.totalTokensUsed || 0) + safeTotal,
        updatedAt: new Date().toISOString(),
      };
      localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(updated), false, true);

      const logId = crypto.randomUUID();
      const logEntry: VkUsageLogRecord = {
        id: logId,
        companyId,
        vkGroupId,
        vkPeerId,
        promptTokens,
        completionTokens,
        totalTokens: safeTotal,
        costRub: safeCost,
        model,
        createdAt: new Date().toISOString(),
      };
      localStore.setDoc(
        `${LOCAL_LOG_COL}/${companyId}/${logId}`,
        `${LOCAL_LOG_COL}/${companyId}`,
        logId,
        JSON.stringify(logEntry),
        false,
        true,
      );
      localStore.flushNow?.();
    }

    // Trigger low (<50 RUB) or zero (<=0 RUB) balance alert asynchronously
    maybeSendBalanceAlert(integration, newBalance).catch(() => {});
    return { newBalanceRub: newBalance };
  }

  async function topUpBalanceAtomic(
    companyId: string,
    amountRub: number,
    adminEmail: string,
    note?: string,
  ): Promise<VkIntegrationRecord> {
    let existing = await getIntegrationByCompanyId(companyId);
    const alertCfg = await getVkAlertSettings(companyId, existing);
    const cleanAmount = Number(amountRub.toFixed(2));

    // Allow SuperAdmin to top up AI balance even before the company finishes VK group setup
    if (!existing) {
      const sysSettings = await getSystemAiSettings();
      const startingBalance = Number(((sysSettings.welcomeAiBonusRub || DEFAULT_WELCOME_BONUS_RUB) + cleanAmount).toFixed(2));
      const placeholderGroupId = `pending_${companyId}`;
      const nowIso = new Date().toISOString();
      if (isPostgresAvailable() && prisma.vkBotIntegration) {
        try {
          const created = await dbQueryWithRetry(() =>
            prisma.vkBotIntegration.create({
              data: {
                companyId,
                vkGroupId: placeholderGroupId,
                vkAccessToken: "",
                vkConfirmationToken: "",
                defaultPriceProfile: "retail",
                defaultCalcMethod: "auto",
                isActive: false,
                sendToBitrix24: false,
                followUpEnabled: false,
                aiBalanceRub: startingBalance,
                totalTokensUsed: BigInt(0),
              },
            }),
          );
          const norm = normalizeIntegration(created);
          localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(norm), false, false);
          const topupId = `topup_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
          await writeDocJson(`companies/${companyId}/vk_bot_topups/${topupId}`, `companies/${companyId}/vk_bot_topups`, topupId, {
            id: topupId,
            companyId,
            amountRub: cleanAmount,
            balanceAfterRub: norm.aiBalanceRub,
            adminEmail,
            note: note || "Пополнение ИИ-баланса администратором",
            createdAt: nowIso,
          });
          await saveVkAlertSettings(companyId, { hasToppedUp: true }, norm);
          return norm;
        } catch (e: any) {
          console.warn("[VK-BOT] PG create-on-topUp fallback to localStore:", e?.message || e);
        }
      }
      const createdLocal: VkIntegrationRecord = {
        id: crypto.randomUUID(),
        companyId,
        vkGroupId: placeholderGroupId,
        vkAccessToken: "",
        vkConfirmationToken: "",
        vkSecretKey: null,
        defaultPriceProfile: "retail",
        defaultCalcMethod: "auto",
        isActive: false,
        sendToBitrix24: false,
        followUpEnabled: false,
        leadMagnetText: null,
        aiBalanceRub: startingBalance,
        totalTokensUsed: 0,
        customPromptNote: null,
        lowBalanceNotifiedAt: null,
        zeroBalanceNotifiedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(createdLocal), false, true);
      localStore.flushNow?.();
      const topupId = `topup_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
      await writeDocJson(`companies/${companyId}/vk_bot_topups/${topupId}`, `companies/${companyId}/vk_bot_topups`, topupId, {
        id: topupId,
        companyId,
        amountRub: cleanAmount,
        balanceAfterRub: createdLocal.aiBalanceRub,
        adminEmail,
        note: note || "Пополнение ИИ-баланса администратором",
        createdAt: nowIso,
      });
      await saveVkAlertSettings(companyId, { hasToppedUp: true }, createdLocal);
      return createdLocal;
    }

    const projectedBalance = existing.aiBalanceRub + cleanAmount;
    const resetFlags = {
      ...(projectedBalance >= alertCfg.lowBalanceThresholdRub ? { lowBalanceNotifiedAt: null } : {}),
      ...(projectedBalance > 0 ? { zeroBalanceNotifiedAt: null } : {}),
    };

    let updatedRec: VkIntegrationRecord | null = null;
    if (isPostgresAvailable() && prisma.vkBotIntegration) {
      try {
        const updated = await dbQueryWithRetry(() =>
          prisma.vkBotIntegration.update({
            where: { companyId },
            data: {
              aiBalanceRub: { increment: cleanAmount },
              ...resetFlags,
            },
          }),
        );
        updatedRec = normalizeIntegration(updated);
        localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(updatedRec), false, false);
      } catch (e: any) {
        console.warn("[VK-BOT] PG topUp fallback to localStore:", e?.message || e);
      }
    }

    if (!updatedRec) {
      updatedRec = {
        ...existing,
        aiBalanceRub: Number((existing.aiBalanceRub + cleanAmount).toFixed(4)),
        ...(projectedBalance >= alertCfg.lowBalanceThresholdRub ? { lowBalanceNotifiedAt: null } : {}),
        ...(projectedBalance > 0 ? { zeroBalanceNotifiedAt: null } : {}),
        updatedAt: new Date().toISOString(),
      };
      localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(updatedRec), false, true);
      localStore.flushNow?.();
    }

    const topupId = `topup_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
    await writeDocJson(
      `companies/${companyId}/vk_bot_topups/${topupId}`,
      `companies/${companyId}/vk_bot_topups`,
      topupId,
      {
        id: topupId,
        companyId,
        amountRub: cleanAmount,
        balanceAfterRub: updatedRec.aiBalanceRub,
        adminEmail,
        note: note || "Пополнение ИИ-баланса администратором",
        createdAt: new Date().toISOString(),
      },
    );
    await saveVkAlertSettings(companyId, { hasToppedUp: true }, updatedRec);

    return updatedRec;
  }

  async function getRecentHistory(companyId: string, vkPeerId: string, limit = 10): Promise<VkMessageRecord[]> {
    if (isPostgresAvailable() && prisma.vkBotConversationMessage) {
      try {
        const rows = await dbQueryWithRetry<any[]>(() =>
          prisma.vkBotConversationMessage.findMany({
            where: { companyId, vkPeerId },
            orderBy: { createdAt: "desc" },
            take: limit,
          }),
        );
        return rows.reverse().map((r) => ({
          id: String(r.id),
          companyId: String(r.companyId),
          vkGroupId: String(r.vkGroupId),
          vkPeerId: String(r.vkPeerId),
          vkEventId: r.vkEventId ? String(r.vkEventId) : null,
          role: r.role === "assistant" ? "assistant" : "user",
          content: String(r.content || ""),
          imageUrl: r.imageUrl ? String(r.imageUrl) : null,
          createdAt: new Date(r.createdAt).toISOString(),
        }));
      } catch (_) {}
    }

    const col = `${LOCAL_MSG_COL}/${companyId}/${vkPeerId}`;
    const docs = localStore.getCollection(col) || [];
    return docs
      .map((d: any) => {
        try {
          return typeof d.data === "string" ? JSON.parse(d.data) : d.data;
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .slice(-limit);
  }

  async function saveConversationMessage(
    msg: Omit<VkMessageRecord, "id" | "createdAt">,
  ): Promise<{ duplicate: boolean }> {
    if (isPostgresAvailable() && prisma.vkBotConversationMessage) {
      try {
        await dbQueryWithRetry(() =>
          prisma.vkBotConversationMessage.create({
            data: {
              companyId: msg.companyId,
              vkGroupId: msg.vkGroupId,
              vkPeerId: msg.vkPeerId,
              vkEventId: msg.vkEventId || null,
              role: msg.role,
              content: msg.content,
              imageUrl: msg.imageUrl || null,
            },
          }),
        );
        return { duplicate: false };
      } catch (e: any) {
        if (String(e?.code) === "P2002") {
          return { duplicate: true };
        }
        console.warn("[VK-BOT] PG saveConversationMessage fallback:", e?.message || e);
      }
    }

    const col = `${LOCAL_MSG_COL}/${msg.companyId}/${msg.vkPeerId}`;
    if (msg.vkEventId) {
      const existingDocs = localStore.getCollection(col) || [];
      for (const d of existingDocs) {
        try {
          const parsed = typeof d.data === "string" ? JSON.parse(d.data) : d.data;
          if (parsed?.vkEventId && parsed.vkEventId === msg.vkEventId) {
            return { duplicate: true };
          }
        } catch (_) {}
      }
    }
    const id = crypto.randomUUID();
    const rec: VkMessageRecord = {
      id,
      ...msg,
      createdAt: new Date().toISOString(),
    };
    localStore.setDoc(`${col}/${id}`, col, id, JSON.stringify(rec), false, true);
    return { duplicate: false };
  }

  async function getUsageLogsForMonth(
    companyId: string,
    monthStr: string,
  ): Promise<{ logs: VkUsageLogRecord[]; summary: { totalRequests: number; totalTokens: number; totalCostRub: number } }> {
    const match = /^(\d{4})-(\d{2})$/.exec(monthStr || "");
    const now = new Date();
    const year = match ? Number(match[1]) : now.getUTCFullYear();
    const monthIdx = match ? Number(match[2]) - 1 : now.getUTCMonth();
    const startDate = new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, monthIdx + 1, 1, 0, 0, 0));

    let logs: VkUsageLogRecord[] = [];
    if (isPostgresAvailable() && prisma.vkBotUsageLog) {
      try {
        const rows = await dbQueryWithRetry<any[]>(() =>
          prisma.vkBotUsageLog.findMany({
            where: {
              companyId,
              createdAt: { gte: startDate, lt: endDate },
            },
            orderBy: { createdAt: "desc" },
            take: 500,
          }),
        );
        logs = rows.map((r) => ({
          id: String(r.id),
          companyId: String(r.companyId),
          vkGroupId: String(r.vkGroupId),
          vkPeerId: String(r.vkPeerId),
          promptTokens: Number(r.promptTokens || 0),
          completionTokens: Number(r.completionTokens || 0),
          totalTokens: Number(r.totalTokens || 0),
          costRub: Number(r.costRub || 0),
          model: r.model ? String(r.model) : null,
          createdAt: new Date(r.createdAt).toISOString(),
        }));
      } catch (_) {}
    } else {
      const col = `${LOCAL_LOG_COL}/${companyId}`;
      const docs = localStore.getCollection(col) || [];
      logs = docs
        .map((d: any) => {
          try {
            return typeof d.data === "string" ? JSON.parse(d.data) : d.data;
          } catch {
            return null;
          }
        })
        .filter((r: any) => {
          if (!r?.createdAt) return false;
          const t = new Date(r.createdAt).getTime();
          return t >= startDate.getTime() && t < endDate.getTime();
        })
        .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 500);
    }

    const totalTokens = logs.reduce((s, l) => s + (l.totalTokens || 0), 0);
    const totalCostRub = Number(logs.reduce((s, l) => s + (l.costRub || 0), 0).toFixed(4));
    return {
      logs,
      summary: {
        totalRequests: logs.length,
        totalTokens,
        totalCostRub,
      },
    };
  }

  // --- Strictly load a single tenant's pricing context by companyId (with linked manufacturer fallback) ---
  function mergeNonZeroPriceMap(fallbackMap: any, ownMap: any): Record<string, number> {
    const out: Record<string, number> = {};
    if (fallbackMap && typeof fallbackMap === "object") {
      for (const [k, v] of Object.entries(fallbackMap)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) out[k] = n;
      }
    }
    if (ownMap && typeof ownMap === "object") {
      for (const [k, v] of Object.entries(ownMap)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) out[k] = n;
        else if (!(k in out) && Number.isFinite(n)) out[k] = n;
      }
    }
    return out;
  }

  const CALC_TPL_COL = "vk_bot_calc_templates";
  const DELAYED_EST_COL = "vk_bot_delayed_estimates";

  interface DelayedEstimateJob {
    id: string;
    companyId: string;
    vkGroupId: string;
    vkPeerId: string;
    sendAt: string;
    replyText: string;
    sendPdfKp: boolean;
    companyName: string;
    clientName?: string;
    estimate: FurnitureThreeTierEstimateResult;
    primaryVariantDoc?: any;
    dealId?: string;
    createdAt: string;
  }

  const activeTurnResults = new Map<
    string,
    {
      delayed?: boolean;
      estimate?: FurnitureThreeTierEstimateResult;
      primaryVariantDoc?: any;
      companyName?: string;
      generalDoc?: any;
      compData?: any;
      sendPdfKp?: boolean;
      clientName?: string;
      createdAt: number;
    }
  >();

  function getDefaultBotCalcTemplate(): VkBotCalcTemplateConfig {
    return {
      basicLdspDecor: "",
      premiumLdspDecor: "",
      edgeThicknessCarcass: "0.4",
      edgeThicknessFacade: "1.0",
      defaultDrawerDepthMm: 500,
      tiers: {
        basic: { facadeType: "ЛДСП" },
        optimal: { facadeType: "Пленка" },
        premium: { facadeType: "Эмаль" },
      },
      askQuestionsBeforeCalc: true,
      qualifyingChecklist: {
        dishwasher: true,
        washer: true,
        fridgeType: true,
        microwave: true,
        countertopMaterial: true,
        sinkType: true,
        appliancesDimensions: true,
      },
      customQuestionsNote: "",
      estimateDelayMinutes: 0,
      delayAckMessage: "",
      sendPdfKp: true,
    };
  }

  async function getBotCalcTemplate(companyId: string): Promise<VkBotCalcTemplateConfig> {
    const def = getDefaultBotCalcTemplate();
    const raw = await readDocJson(`${CALC_TPL_COL}/${companyId}`);
    if (!raw || typeof raw !== "object") return def;
    return {
      ...def,
      ...raw,
      defaultDrawerDepthMm: Math.max(250, Math.min(550, Math.round(Number(raw.defaultDrawerDepthMm) || 500))),
      estimateDelayMinutes: Math.max(0, Math.min(60, Math.round(Number(raw.estimateDelayMinutes) || 0))),
      tiers: {
        basic: { ...(def.tiers?.basic || {}), ...(raw.tiers?.basic || {}) },
        optimal: { ...(def.tiers?.optimal || {}), ...(raw.tiers?.optimal || {}) },
        premium: { ...(def.tiers?.premium || {}), ...(raw.tiers?.premium || {}) },
      },
      qualifyingChecklist: {
        ...(def.qualifyingChecklist || {}),
        ...(raw.qualifyingChecklist || {}),
      },
    };
  }

  async function saveBotCalcTemplate(companyId: string, tpl: VkBotCalcTemplateConfig): Promise<VkBotCalcTemplateConfig> {
    const def = getDefaultBotCalcTemplate();
    const clean: VkBotCalcTemplateConfig = {
      ...def,
      ...tpl,
      defaultDrawerDepthMm: Math.max(250, Math.min(550, Math.round(Number(tpl.defaultDrawerDepthMm) || 500))),
      estimateDelayMinutes: Math.max(0, Math.min(60, Math.round(Number(tpl.estimateDelayMinutes) || 0))),
      tiers: {
        basic: { ...(def.tiers?.basic || {}), ...(tpl.tiers?.basic || {}) },
        optimal: { ...(def.tiers?.optimal || {}), ...(tpl.tiers?.optimal || {}) },
        premium: { ...(def.tiers?.premium || {}), ...(tpl.tiers?.premium || {}) },
      },
      qualifyingChecklist: {
        ...(def.qualifyingChecklist || {}),
        ...(tpl.qualifyingChecklist || {}),
      },
    };
    await writeDocJson(`${CALC_TPL_COL}/${companyId}`, CALC_TPL_COL, companyId, clean);
    return clean;
  }

  async function loadCompanyCatalogProducts(
    companyId: string,
    compData: any,
    prodDoc: any,
  ): Promise<any[]> {
    const linkedMfgId = String(compData?.manufacturerId || prodDoc?.productionId || "").trim();
    const [rawCatalogProducts, rawMfgCatalogProducts] = await Promise.all([
      readCollectionDocs(`companies/${companyId}/products`),
      linkedMfgId && linkedMfgId !== companyId
        ? readCollectionDocs(`companies/${linkedMfgId}/products`)
        : Promise.resolve([]),
    ]);
    const seenIds = new Set<string>();
    const list: any[] = [];
    for (const entry of rawCatalogProducts) {
      if (!entry || !entry.id) continue;
      seenIds.add(String(entry.id));
      list.push({ id: entry.id, ...(entry.data && typeof entry.data === "object" ? entry.data : {}) });
    }
    for (const entry of rawMfgCatalogProducts) {
      if (!entry || !entry.id || seenIds.has(String(entry.id))) continue;
      seenIds.add(String(entry.id));
      list.push({
        id: entry.id,
        ...(entry.data && typeof entry.data === "object" ? entry.data : {}),
        isManufacturer: true,
        fromProduction: true,
        source: "manufacturer",
      });
    }
    return list;
  }

  function buildDelayedEstimateBuyerText(estimate: FurnitureThreeTierEstimateResult): string {
    const lines: string[] = [
      `Готов предварительный расчет: ${estimate.furnitureLabel} (${estimate.dimensionsSummary})`,
      ``,
    ];
    for (const t of estimate.tiers || []) {
      lines.push(
        `• ${t.tierName}: ~${Number(t.totalClientPriceRub || 0).toLocaleString("ru-RU")} ₽ (${t.facadeLabel}; ${t.hardwareLabel}${t.countertopLabel ? `; ${t.countertopLabel}` : ""})`,
      );
    }
    const csi = estimate.contractSumIncludes;
    const notes: string[] = [];
    if (csi?.delivery === false && Number(estimate.separateDeliveryCostRub) > 0) {
      notes.push(`доставка от ${estimate.separateDeliveryCostRub!.toLocaleString("ru-RU")} ₽`);
    }
    if (csi?.assembly === false && Number(estimate.separateAssemblyCostRub) > 0) {
      notes.push(`сборка ~${estimate.separateAssemblyCostRub!.toLocaleString("ru-RU")} ₽`);
    }
    if (notes.length > 0) {
      lines.push(``, `Дополнительно (в базовую сумму не включено): ${notes.join(", ")}.`);
    }
    lines.push(
      ``,
      `Если хотите уточнить материалы или записаться на бесплатный замер с образцами — напишите удобный день и номер телефона, наш дизайнер свяжется с вами.`,
    );
    return lines.join("\n");
  }

  async function loadCompanyPricingContext(
    companyId: string,
  ): Promise<{ ctx: CompanyPricingContext; compData: any; manufacturerId?: string; generalDoc?: any }> {
    const [compData, generalDoc, prodDoc, pricesDoc, botTemplate] = await Promise.all([
      readDocJson(`companies/${companyId}`),
      readDocJson(`companies/${companyId}/settings/general`),
      readDocJson(`companies/${companyId}/settings/production`),
      readDocJson(`companies/${companyId}/settings/prices`),
      getBotCalcTemplate(companyId),
    ]);

    const manufacturerId = String(compData?.manufacturerId || prodDoc?.productionId || "").trim();
    let mfgProdDoc: any = null;
    let mfgPricesDoc: any = null;
    if (manufacturerId && manufacturerId !== companyId) {
      [mfgProdDoc, mfgPricesDoc] = await Promise.all([
        readDocJson(`companies/${manufacturerId}/settings/production`),
        readDocJson(`companies/${manufacturerId}/settings/prices`),
      ]);
    }

    const mergedProduction: any = {
      ...(mfgProdDoc && typeof mfgProdDoc === "object" ? mfgProdDoc : {}),
      ...(prodDoc && typeof prodDoc === "object" ? prodDoc : {}),
    };
    if (
      (!Array.isArray(prodDoc?.ldspBrands) || prodDoc.ldspBrands.length === 0) &&
      Array.isArray(mfgProdDoc?.ldspBrands) &&
      mfgProdDoc.ldspBrands.length > 0
    ) {
      mergedProduction.ldspBrands = mfgProdDoc.ldspBrands;
    }
    if (
      (!prodDoc?.facadeSettings || Object.keys(prodDoc.facadeSettings).length === 0) &&
      mfgProdDoc?.facadeSettings
    ) {
      mergedProduction.facadeSettings = mfgProdDoc.facadeSettings;
    }
    if (
      (!prodDoc?.enamelSettings || Object.keys(prodDoc.enamelSettings).length === 0) &&
      mfgProdDoc?.enamelSettings
    ) {
      mergedProduction.enamelSettings = mfgProdDoc.enamelSettings;
    }
    if (
      (!Array.isArray(prodDoc?.extraFacadeTypes) || prodDoc.extraFacadeTypes.length === 0) &&
      Array.isArray(mfgProdDoc?.extraFacadeTypes) &&
      mfgProdDoc.extraFacadeTypes.length > 0
    ) {
      mergedProduction.extraFacadeTypes = mfgProdDoc.extraFacadeTypes;
    }

    const rawCsi = generalDoc?.specificationConfig?.contractSumIncludes;
    const contractSumIncludes: ContractSumIncludesConfig = rawCsi && typeof rawCsi === "object"
      ? {
          materials: rawCsi.materials !== false,
          hardware: rawCsi.hardware !== false,
          services: rawCsi.services !== false,
          delivery: Boolean(rawCsi.delivery),
          assembly: rawCsi.assembly !== false,
        }
      : { materials: true, hardware: true, services: true, delivery: false, assembly: true };

    const ctx: CompanyPricingContext = {
      companyId,
      companyName: compData?.name || generalDoc?.companyInfo?.name || "Мебельная компания",
      companyType: compData?.type || "Мебельное производство",
      general: generalDoc || {},
      production: mergedProduction,
      prices: mergeNonZeroPriceMap(mfgPricesDoc?.prices, pricesDoc?.prices),
      edgePrices: mergeNonZeroPriceMap(mfgPricesDoc?.edgePrices, pricesDoc?.edgePrices),
      botTemplate,
      contractSumIncludes,
    };
    return { ctx, compData: compData || {}, manufacturerId: manufacturerId || undefined, generalDoc: generalDoc || {} };
  }

  // --- Verify JWT and resolve user's authorized companyId and admin privileges ---
  async function resolveAuthenticatedUser(req: express.Request): Promise<{
    ok: boolean;
    status?: number;
    error?: string;
    uid?: string;
    email?: string;
    isSuperAdmin?: boolean;
    isAdmin?: boolean;
    companyId?: string;
  }> {
    const authHeader = String(req.headers.authorization || "");
    if (!authHeader.startsWith("Bearer ")) {
      return { ok: false, status: 401, error: "Требуется авторизация" };
    }
    const token = authHeader.slice(7).trim();
    if (!token) return { ok: false, status: 401, error: "Пустой токен авторизации" };

    let decoded: any;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch {
      return { ok: false, status: 401, error: "Недействительный или просроченный токен авторизации" };
    }

    const uid = String(decoded?.uid || "");
    const email = String(decoded?.email || "").toLowerCase().trim();
    const isSuperAdmin =
      (email && superAdminEmails.has(email)) ||
      decoded?.role === "superadmin" ||
      Boolean(decoded?.isRoot) ||
      Boolean(decoded?.isSuperAdmin);

    const requestedCompanyId = String(req.query.companyId || req.body?.companyId || "").trim();

    let userCompanyId = "";
    let userRole = String(decoded?.role || "");
    if (uid) {
      const userProfile = await readDocJson(`users/${uid}`);
      if (userProfile?.companyId) userCompanyId = String(userProfile.companyId);
      if (userProfile?.role) userRole = String(userProfile.role);
    }
    if (!userCompanyId && decoded?.companyId) {
      userCompanyId = String(decoded.companyId);
    }
    if (!userCompanyId && email) {
      const allCompanies = localStore.getCollection("companies") || [];
      for (const compDoc of allCompanies) {
        try {
          const comp = typeof compDoc.data === "string" ? JSON.parse(compDoc.data) : compDoc.data;
          const cid = String(comp?.id || compDoc.docId || "");
          if (comp?.ownerEmail && String(comp.ownerEmail).toLowerCase().trim() === email) {
            userCompanyId = cid;
            userRole = "admin";
            break;
          }
          const emps = localStore.getCollection(`companies/${cid}/employees`) || [];
          for (const empDoc of emps) {
            const emp = typeof empDoc.data === "string" ? JSON.parse(empDoc.data) : empDoc.data;
            if (emp?.email && String(emp.email).toLowerCase().trim() === email) {
              userCompanyId = cid;
              if (emp.role) userRole = String(emp.role);
              break;
            }
          }
          if (userCompanyId) break;
        } catch (_) {}
      }
    }

    let isAdmin = isSuperAdmin || userRole.toLowerCase() === "admin";
    if (!isAdmin && userCompanyId) {
      try {
        const compDoc = await readDocJson(`companies/${userCompanyId}`);
        const ownerEm = String(compDoc?.ownerEmail || compDoc?.adminEmail || "").toLowerCase().trim();
        if (email && ownerEm && ownerEm === email) {
          isAdmin = true;
        } else if (uid || email) {
          const emps = await readCollectionDocs(`companies/${userCompanyId}/employees`);
          const matchedEmp = emps.find((e) => {
            const ed = e?.data || {};
            return (
              (uid && (String(e.id || "") === uid || String(ed.uid || "") === uid)) ||
              (email && String(ed.email || "").toLowerCase().trim() === email)
            );
          });
          if (matchedEmp?.data?.role) {
            isAdmin = String(matchedEmp.data.role).toLowerCase() === "admin";
          }
        }
      } catch (_) {}
    }

    if (isSuperAdmin) {
      return {
        ok: true,
        uid,
        email,
        isSuperAdmin: true,
        isAdmin: true,
        companyId: requestedCompanyId || userCompanyId,
      };
    }

    if (!userCompanyId) {
      return { ok: false, status: 403, error: "Аккаунт не привязан к компании" };
    }
    if (requestedCompanyId && requestedCompanyId !== userCompanyId) {
      return { ok: false, status: 403, error: "Нет прав доступа к настройкам другой компании" };
    }

    return {
      ok: true,
      uid,
      email,
      isSuperAdmin: false,
      isAdmin,
      companyId: userCompanyId,
    };
  }

  // --- Bitrix24 Helpers: Upsert Contact, Upsert Deal (no duplicates!), Timeline Comment, Stage Check ---

  async function addDealTimelineComment(
    companyId: string,
    compData: any,
    dealId: string,
    commentText: string,
  ): Promise<void> {
    if (!dealId || !commentText.trim()) return;
    try {
      const transport = await resolveBitrixPortalTransport(companyId, compData);
      if (!transport.hasTransport) return;
      await transport.callMethod("crm.timeline.comment.add", {
        fields: {
          ENTITY_ID: Number(dealId) || dealId,
          ENTITY_TYPE: "deal",
          COMMENT: commentText.slice(0, 3500),
        },
      });
    } catch (_) {}
  }

  async function checkDealStillInInitialStage(
    companyId: string,
    compData: any,
    session: VkDialogSessionRecord,
  ): Promise<{ shouldPause: boolean; reason?: string; isOpen: boolean; currentStage?: string; semantic?: string }> {
    if (!session.activeBitrixDealId) return { shouldPause: false, isOpen: false };
    try {
      const transport = await resolveBitrixPortalTransport(companyId, compData);
      if (!transport.hasTransport) return { shouldPause: false, isOpen: true };
      const dealRes = await transport.callMethod("crm.deal.get", { id: session.activeBitrixDealId });
      if (!dealRes.ok || !dealRes.result) {
        return { shouldPause: false, isOpen: false };
      }
      const deal = dealRes.result;
      const semantic = String(deal.STAGE_SEMANTIC_ID || "P").toUpperCase();
      const currentStage = String(deal.STAGE_ID || "");
      if (semantic !== "P") {
        return {
          shouldPause: true,
          isOpen: false,
          currentStage,
          semantic,
          reason: `Сделка #${session.activeBitrixDealId} закрыта в Битрикс24 (${semantic})`,
        };
      }
      if (session.initialDealStageId && currentStage && currentStage !== session.initialDealStageId) {
        return {
          shouldPause: true,
          isOpen: true,
          currentStage,
          semantic,
          reason: `Сделка #${session.activeBitrixDealId} переведена менеджером на стадию ${currentStage}`,
        };
      }
      return { shouldPause: false, isOpen: true, currentStage, semantic };
    } catch {
      return { shouldPause: false, isOpen: true };
    }
  }

  async function upsertBitrix24ContactAndBind(params: {
    companyId: string;
    compData: any;
    vkGroupId: string;
    vkPeerId?: string;
    session: VkDialogSessionRecord | null;
    clientName?: string;
    clientPhone?: string;
    leadTemperature?: string;
    preferredCallTime?: string;
    clientComment?: string;
  }): Promise<{ ok: boolean; contactId?: string; dealId?: string; error?: string }> {
    const {
      companyId,
      compData,
      vkGroupId,
      vkPeerId,
      session,
      clientName,
      clientPhone,
      leadTemperature,
      preferredCallTime,
      clientComment,
    } = params;
    const transport = await resolveBitrixPortalTransport(companyId, compData);
    if (!transport.hasTransport) {
      return { ok: false, error: "Битрикс24 не подключен у этой компании" };
    }

    const cleanName = String(clientName || session?.clientName || "").trim();
    const cleanPhone = String(clientPhone || session?.clientPhone || "").trim();
    const vkLink = vkPeerId ? `https://vk.com/gim${vkGroupId}?sel=${vkPeerId}` : `https://vk.com/club${vkGroupId}`;

    const commentLines = [
      `Диалог ВК: ${vkLink}`,
      ...(leadTemperature ? [`Срочность: ${formatLeadTempRu(leadTemperature)}`] : []),
      ...(preferredCallTime ? [`Удобное время звонка: ${preferredCallTime}`] : []),
      ...(clientComment ? [`Комментарий: ${clientComment}`] : []),
    ];

    let contactId = session?.activeBitrixContactId || undefined;
    if (cleanName || cleanPhone) {
      const contactFields: Record<string, any> = {
        ...(cleanName ? { NAME: cleanName } : !contactId ? { NAME: "Клиент из ВКонтакте" } : {}),
        SOURCE_ID: "WEB",
        COMMENTS: commentLines.join("\n"),
      };
      if (cleanPhone) {
        contactFields.PHONE = [{ VALUE: cleanPhone, VALUE_TYPE: "MOBILE" }];
      }

      if (contactId) {
        await transport.callMethod("crm.contact.update", { id: contactId, fields: contactFields });
      } else {
        const created = await transport.callMethod("crm.contact.add", { fields: contactFields });
        if (created.ok && created.result) {
          contactId = String(created.result);
        }
      }
    }

    const dealId = session?.activeBitrixDealId || undefined;
    if (dealId && contactId) {
      await transport.callMethod("crm.deal.contact.add", {
        id: dealId,
        fields: { CONTACT_ID: Number(contactId) || contactId },
      });
    }

    if (dealId) {
      const timelineLines = [
        `📞 Обновлены контакты и квалификация клиента (ВК ИИ-менеджер):`,
        ...(cleanName ? [`Имя: ${cleanName}`] : []),
        ...(cleanPhone ? [`Телефон: ${cleanPhone}`] : []),
        ...(leadTemperature ? [`Степень срочности: ${formatLeadTempRu(leadTemperature)}`] : []),
        ...(preferredCallTime ? [`Удобное время звонка: ${preferredCallTime}`] : []),
        ...(clientComment ? [`Комментарий: ${clientComment}`] : []),
        `Диалог ВК: ${vkLink}`,
      ];
      await addDealTimelineComment(companyId, compData, dealId, timelineLines.join("\n"));
    }

    return { ok: true, contactId, dealId };
  }

  async function upsertBitrix24DealFromEstimate(params: {
    companyId: string;
    compData: any;
    vkGroupId: string;
    vkPeerId?: string;
    session: VkDialogSessionRecord | null;
    projectId: string;
    clientName?: string;
    clientPhone?: string;
    clientComment?: string;
    estimate: FurnitureThreeTierEstimateResult;
  }): Promise<{ created: boolean; updated: boolean; dealId?: string; contactId?: string; initialStageId?: string; error?: string }> {
    const {
      companyId,
      compData,
      vkGroupId,
      vkPeerId,
      session,
      projectId,
      clientName,
      clientPhone,
      clientComment,
      estimate,
    } = params;
    const transport = await resolveBitrixPortalTransport(companyId, compData);
    if (!transport.hasTransport) {
      return { created: false, updated: false, error: "Битрикс24 не подключен у этой компании" };
    }

    const cleanName = String(clientName || session?.clientName || "").trim();
    const cleanPhone = String(clientPhone || session?.clientPhone || "").trim();
    let contactId = session?.activeBitrixContactId || undefined;

    if (cleanName || cleanPhone) {
      const contactRes = await upsertBitrix24ContactAndBind({
        companyId,
        compData,
        vkGroupId,
        vkPeerId,
        session,
        clientName: cleanName,
        clientPhone: cleanPhone,
        clientComment,
      });
      if (contactRes.contactId) contactId = contactRes.contactId;
    }

    const vkLink = vkPeerId ? `https://vk.com/gim${vkGroupId}?sel=${vkPeerId}` : `https://vk.com/club${vkGroupId}`;
    const tierLines = (estimate.tiers || [])
      .map(
        (t) =>
          `• ${t.tierName}: ~${t.totalClientPriceRub.toLocaleString("ru-RU")} ₽ (${t.facadeLabel}, ${t.hardwareLabel})`,
      )
      .join("\n");
    const breakdownLines = estimate.breakdown
      .map((b) => `• ${b.title} (${b.spec}): ${b.clientPriceRub.toLocaleString("ru-RU")} ₽`)
      .join("\n");

    const commentsParts = [
      `🤖 Расчет от ИИ-менеджера ВКонтакте`,
      `Изделие: ${estimate.furnitureLabel}`,
      `Габариты: ${estimate.dimensionsSummary}`,
      `Базовый расчет: ${estimate.totalClientPriceRub.toLocaleString("ru-RU")} ₽`,
      ``,
      `3 комплектации:`,
      tierLines,
      ``,
      `Детализация:`,
      breakdownLines,
      ``,
      `Черновик проекта в Мебель План: ID ${projectId}`,
      ...(cleanName ? [`Клиент: ${cleanName}`] : []),
      ...(cleanPhone ? [`Телефон: ${cleanPhone}`] : []),
      ...(clientComment ? [`Комментарий: ${clientComment}`] : []),
      `Ссылка на диалог ВК: ${vkLink}`,
    ];

    const title = `ВК (ИИ): ${estimate.furnitureLabel} (${estimate.dimensionsSummary})${cleanName ? ` — ${cleanName}` : ""}`;

    // Check if we already have an open activeBitrixDealId -> UPDATE instead of creating a duplicate!
    if (session?.activeBitrixDealId) {
      const check = await checkDealStillInInitialStage(companyId, compData, session);
      if (check.isOpen) {
        const updateRes = await transport.callMethod("crm.deal.update", {
          id: session.activeBitrixDealId,
          fields: {
            TITLE: title,
            OPPORTUNITY: estimate.totalClientPriceRub,
            CURRENCY_ID: "RUB",
            COMMENTS: commentsParts.join("\n"),
            ...(contactId ? { CONTACT_ID: Number(contactId) || contactId } : {}),
          },
        });
        if (updateRes.ok) {
          if (contactId) {
            await transport.callMethod("crm.deal.contact.add", {
              id: session.activeBitrixDealId,
              fields: { CONTACT_ID: Number(contactId) || contactId },
            });
          }
          await addDealTimelineComment(
            companyId,
            compData,
            session.activeBitrixDealId,
            `🔄 Перерасчет мебели в чате ВК:\n${estimate.furnitureLabel} (${estimate.dimensionsSummary})\nНовая сумма: ${estimate.totalClientPriceRub.toLocaleString("ru-RU")} ₽\n\n${tierLines}`,
          );
          return {
            created: false,
            updated: true,
            dealId: session.activeBitrixDealId,
            contactId,
            initialStageId: session.initialDealStageId || undefined,
          };
        }
      }
    }

    const dealFields: Record<string, any> = {
      TITLE: title,
      OPPORTUNITY: estimate.totalClientPriceRub,
      CURRENCY_ID: "RUB",
      COMMENTS: commentsParts.join("\n"),
      ...(contactId ? { CONTACT_ID: Number(contactId) || contactId } : {}),
      ...(compData?.bitrix24?.categoryId ? { CATEGORY_ID: String(compData.bitrix24.categoryId) } : {}),
      ...(compData?.bitrix24?.stageId ? { STAGE_ID: String(compData.bitrix24.stageId) } : {}),
    };

    const dealRes = await transport.callMethod("crm.deal.add", { fields: dealFields });
    if (!dealRes.ok) {
      return { created: false, updated: false, contactId, error: String(dealRes.error || "Ошибка создания сделки в Битрикс24") };
    }
    const newDealId = String(dealRes.result || "");
    let initialStageId = compData?.bitrix24?.stageId ? String(compData.bitrix24.stageId) : undefined;
    if (newDealId && !initialStageId) {
      const createdDeal = await transport.callMethod("crm.deal.get", { id: newDealId });
      if (createdDeal.ok && createdDeal.result?.STAGE_ID) {
        initialStageId = String(createdDeal.result.STAGE_ID);
      }
    }
    if (newDealId) {
      await addDealTimelineComment(companyId, compData, newDealId, commentsParts.join("\n"));
    }

    return { created: true, updated: false, dealId: newDealId, contactId, initialStageId };
  }

  // --- Shared Timeweb OpenAI-compatible AI Agent Call ---
  async function invokeTimewebAgent(params: {
    vkGroupIdForTools: string;
    vkPeerId: string;
    defaultPriceProfile: string;
    defaultCalcMethod: string;
    customPromptNote?: string | null;
    leadMagnetText?: string | null;
    history: Array<{ role: "user" | "assistant"; content: string }>;
    userText: string;
    photoUrls: string[];
    isSandbox?: boolean;
  }): Promise<{
    ok: boolean;
    replyText: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    model: string;
    error?: string;
  }> {
    const timewebUrl = getTimewebCompletionsUrl();
    const timewebApiKey = String(process.env.TIMEWEB_API_KEY || "").trim();
    const timewebModel = String(process.env.TIMEWEB_MODEL || "default").trim();
    if (!timewebUrl || !timewebApiKey) {
      return {
        ok: false,
        replyText: "",
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        model: timewebModel,
        error: "Не настроены переменные окружения TIMEWEB_OPENAI_URL или TIMEWEB_API_KEY.",
      };
    }

    let tenantBotTpl: VkBotCalcTemplateConfig | null = null;
    let tenantCsi: ContractSumIncludesConfig | null = null;
    try {
      let resolvedCid = "";
      if (params.vkGroupIdForTools.startsWith("sandbox:")) {
        resolvedCid = params.vkGroupIdForTools.slice("sandbox:".length).trim();
      } else {
        const integ = await getIntegrationByGroupId(params.vkGroupIdForTools);
        resolvedCid = integ?.companyId || "";
      }
      if (resolvedCid) {
        const loaded = await loadCompanyPricingContext(resolvedCid);
        tenantBotTpl = loaded.ctx.botTemplate || null;
        tenantCsi = loaded.ctx.contractSumIncludes || null;
      }
    } catch (_) {}

    const checklistLabels: string[] = [];
    if (tenantBotTpl?.askQuestionsBeforeCalc !== false && tenantBotTpl?.qualifyingChecklist) {
      const qc = tenantBotTpl.qualifyingChecklist;
      if (qc.dishwasher) checklistLabels.push("будет ли посудомоечная машина (встроенная 450/600 мм или отдельностоящая)");
      if (qc.washer) checklistLabels.push("планируется ли стиральная машина");
      if (qc.fridgeType) checklistLabels.push("тип холодильника (встроенный или отдельностоящий)");
      if (qc.microwave) checklistLabels.push("будет ли встроенная СВЧ и духовка в пенале или под столешницей");
      if (qc.countertopMaterial) checklistLabels.push("пожелания по материалу столешницы (пластик 38 мм или компакт/камень)");
      if (qc.sinkType) checklistLabels.push("тип мойки (накладная или подстольного монтажа)");
      if (qc.appliancesDimensions) checklistLabels.push("габариты стен/ниши и высота потолков");
    }

    const delayMins = !params.isSandbox ? Math.max(0, Math.min(60, Math.round(Number(tenantBotTpl?.estimateDelayMinutes) || 0))) : 0;

    const systemContextLines = [
      `КОНТЕКСТ ТЕКУЩЕГО ДИАЛОГА (ОБЯЗАТЕЛЬНО ИСПОЛЬЗОВАТЬ В MCP-ИНСТРУМЕНТАХ):`,
      `- vk_group_id: "${params.vkGroupIdForTools}" (передавай это точное значение в каждый вызов get_pricelists, calculate_furniture, save_client_contact и handoff_to_manager!)`,
      `- vk_peer_id: "${params.vkPeerId}" (передавай в calculate_furniture, save_client_contact и handoff_to_manager)`,
      `- default_price_profile: "${params.defaultPriceProfile}"`,
      `- default_calc_method: "${params.defaultCalcMethod}"`,
      `- Формат ответа: пиши чистым текстом БЕЗ Markdown-звездочек (** / * / ### / \`). При расчете озвучивай все 3 комплектации (Базовый, Оптима, Премиум) из результата calculate_furniture. Никогда не упоминай в тексте клиенту CRM, Битрикс24, ID сделок, ID проектов или закупочные цены.`,
      tenantCsi
        ? `- ПОЛИТИКА ДОСТАВКИ И СБОРКИ КОМПАНИИ: Доставка ${tenantCsi.delivery ? "ВКЛЮЧЕНА" : "НЕ включена (считается отдельно)"}; Сборка и монтаж ${tenantCsi.assembly !== false ? "ВКЛЮЧЕНА" : "НЕ включена (считается отдельно)"}. Обязательно честно уточняй это клиенту при озвучивании стоимости (не говори «под ключ со сборкой», если сборка/доставка не включены!).`
        : "",
      tenantBotTpl
        ? `- СТАНДАРТ КРОМКИ И ЯЩИКОВ КОМПАНИИ: кромка корпуса ${tenantBotTpl.edgeThicknessCarcass || "0.4"} мм, фасадов ${tenantBotTpl.edgeThicknessFacade || "1.0"} мм, стандартная глубина ящиков ${tenantBotTpl.defaultDrawerDepthMm || 500} мм.${tenantBotTpl.sendPdfKp ? " После расчета система автоматически сформирует и прикрепит PDF коммерческое предложение." : ""}`
        : "",
      checklistLabels.length > 0 || tenantBotTpl?.customQuestionsNote?.trim()
        ? `- УТОЧНЯЮЩИЕ ВОПРОСЫ ДО РАСЧЕТА (ОБЯЗАТЕЛЬНО): если клиент еще не ответил на важные вопросы по составу мебели и сам явно не настаивает «посчитайте прямо сейчас примерно без вопросов» — ПЕРЕД вызовом calculate_furniture сначала вежливо поблагодари за обращение/фото и в одном компактном сообщении уточни недостающие пункты: ${checklistLabels.join("; ")}.${tenantBotTpl?.customQuestionsNote?.trim() ? ` Дополнительно уточни: ${tenantBotTpl.customQuestionsNote.trim()}` : ""} Как только клиент ответит (или если эти данные уже есть в переписке), сразу вызывай calculate_furniture.`
        : "",
      delayMins > 0
        ? `- ОТЛОЖЕННАЯ ОТПРАВКА РАСЧЕТА (${delayMins} мин): при вызове calculate_furniture система вернет delayedMode: true и поставит отправку готового 3-вариантного расчета (и PDF КП) в отложенную очередь на ${delayMins} мин. В таком случае НЕ озвучивай цены и НЕ придумывай цифры в текущем ответе — просто напиши клиенту живое подтверждение: «${tenantBotTpl?.delayAckMessage?.trim() || `Принял ваши параметры, передаю конструктору на просчёт! Вернусь с подробным расчётом в 3 комплектациях примерно через ${delayMins} мин.`}»`
        : "",
      `- ПЕРЕДАЧА МЕНЕДЖЕРУ (handoff_to_manager): как только клиент соглашается на замер, называет удобную дату/время ("удобно в среду", "давайте на выходных"), оставляет телефон или просит связаться с менеджером/дизайнером — ОБЯЗАТЕЛЬНО вызови save_client_contact (если есть контакты/время) И handoff_to_manager с причиной, чтобы мгновенно пригласить ответственного менеджера и уведомить его.`,
      `- РАСЧЕТ КУХНИ ПО ФОТО (3D-СЦЕНА — СТРОГО ПОВТОРЯЙ СТРУКТУРУ ФОТО):
  1) layout_type: "straight" (прямая) | "l_left" (крыло слева от зрителя) | "l_right" (крыло справа от зрителя) | "u_shape" (П-образная). НИКОГДА не ставь "straight", если на фото есть угол!
  2) Всегда передавай длины ВСЕХ стен в мм: wall_center_length, wall_left_length (если есть левое крыло), wall_right_length (если есть правое крыло). Сумма ширин нижних модулей на каждой стене должна быть близка к длине этой стены (не оставляй пустые дыры между духовкой и углом!).
  3) СКАНИРУЙ КАЖДУЮ СТЕНУ ПОЛНОСТЬЮ ОТ КРАЯ ДО КРАЯ:
     - НИКОГДА не теряй холодильник на краю стены! Встроенный пенал = T-600-FRIDGE, отдельностоящий холодильник = T-600-FRIDGE-FREE.
     - Если над холодильником есть шкаф/антресоль — ОБЯЗАТЕЛЬНО добавляй A-600-UPPER или A-600-LIFT (он не считается верхним шкафом с фартуком).
     - Если есть открытые полки/ниши без фасадов под верхними шкафами — используй U-600-OPEN.
     - Различай количество ящиков: 2 глубоких = L-800-2DR, 3 ящика = L-600-3DR, 4 ящика = L-400-4DR.
  4) ВЕНТИЛЯЦИОННАЯ ШАХТА / ВЫСТУП СТЕНЫ / КОЛОННА: если на фото виден короб/выступ стены (вентшахта), который прерывает верхние шкафы (при этом столешница и нижние шкафы могут идти перед ним) — ОБЯЗАТЕЛЬНО передай его в obstacles[] с точными wall, type: "vent_shaft", position_x_mm (расстояние от угла/начала стены), width_mm и depth_mm! Верхние шкафы автоматически обойдут шахту.
  5) Порядок modules[]: на "center" строго слева направо; на "left" и "right" строго от угла к зрителю (к краю кухни). УГЛОВОЙ модуль (L-1000-CORNER / L-900-CORNER-SINK / U-600-CORNER) ВСЕГДА относи к wall: "center" и НЕ дублируй на боковых крыльях!
  6) НЕ ставь верхние шкафы (U-*) поверх пеналов (T-*). Если на фото ракурс спорный или без размеров — сначала перечисли, какие шкафы/холодильник/вентшахту видишь, и явно укажи ориентировочные габариты, либо задай 1–2 коротких уточняющих вопроса.
  7) Коды модулей: угловые L-1000-CORNER / L-900-CORNER-SINK / U-600-CORNER, пеналы T-600-FRIDGE / T-600-FRIDGE-FREE / T-600-OVEN-MW-2D / T-450-PANTRY, антресоли A-600-LIFT / A-600-UPPER, нижние L-600-SINK / L-600-3DR / L-800-2DR / L-600-OVEN / L-600-DW / L-600-2D / L-450-1D / L-200-BOTTLE, верхние U-600-DRYER / U-600-HOOD / U-600-2D / U-450-1D / U-800-LIFT / U-600-OPEN.
  8) СТОЛЕШНИЦА: если длина рабочей зоны <= 3000 мм, прямо говори клиенту, что достаточно 1 целого полотна 3000 мм (из результата calculate_furniture -> layoutSummary.countertopSlabsCount).`,
    ].filter(Boolean);
    if (params.isSandbox) {
      systemContextLines.push(`- РЕЖИМ ПЕСОЧНИЦЫ: это тестовый чат владельца компании в личном кабинете для проверки расчетов по его прайсам.`);
    }
    if (params.leadMagnetText && params.leadMagnetText.trim()) {
      systemContextLines.push(
        ``,
        `ЛИД-МАГНИТ КОМПАНИИ (предлагай, если клиент не готов сразу оставить телефон):`,
        params.leadMagnetText.trim(),
      );
    }
    if (params.customPromptNote && params.customPromptNote.trim()) {
      systemContextLines.push(``, `ДОПОЛНИТЕЛЬНЫЕ УСЛОВИЯ ЭТОЙ КОМПАНИИ:`, params.customPromptNote.trim());
    }

    const messages: any[] = [{ role: "system", content: systemContextLines.join("\n") }];
    for (const h of params.history) {
      messages.push({ role: h.role, content: h.content });
    }

    if (params.photoUrls.length > 0) {
      const contentParts: any[] = [
        {
          type: "text",
          text:
            params.userText ||
            "Клиент прислал фото мебели. Проанализируй изображение, уточни недостающие размеры или сделай расчет в 3 комплектациях.",
        },
        ...params.photoUrls.map((url) => ({
          type: "image_url",
          image_url: { url },
        })),
      ];
      messages.push({ role: "user", content: contentParts });
    } else {
      messages.push({ role: "user", content: params.userText });
    }

    const aiResp = await fetch(timewebUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${timewebApiKey}`,
      },
      body: JSON.stringify({
        model: timewebModel,
        messages,
      }),
      signal: AbortSignal.timeout(90000),
    });

    const aiJson: any = await aiResp.json().catch(() => ({}));
    if (!aiResp.ok) {
      return {
        ok: false,
        replyText: "",
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        model: timewebModel,
        error: aiJson?.error?.message || `Timeweb HTTP ${aiResp.status}`,
      };
    }

    const rawContent = aiJson?.choices?.[0]?.message?.content;
    let replyText = "";
    if (typeof rawContent === "string") {
      replyText = rawContent.trim();
    } else if (Array.isArray(rawContent)) {
      replyText = rawContent
        .map((p: any) => (typeof p === "string" ? p : p?.text || ""))
        .join("\n")
        .trim();
    }

    const usage = aiJson?.usage || {};
    const promptTokens = Math.max(0, Number(usage.prompt_tokens || 0));
    const completionTokens = Math.max(0, Number(usage.completion_tokens || 0));
    const totalTokens = Math.max(0, Number(usage.total_tokens || promptTokens + completionTokens));

    return {
      ok: true,
      replyText: stripMarkdownForVk(replyText),
      promptTokens,
      completionTokens,
      totalTokens,
      model: String(aiJson?.model || timewebModel || ""),
    };
  }

  // =========================================================================
  // 1. UNIFIED VK CALLBACK API WEBHOOK: POST /api/vk/webhook
  //    Handles: confirmation, message_new (with 6s debounce), message_reply, wall_reply_new
  // =========================================================================

  async function processDebouncedUserTurn(bucket: DebounceBucket): Promise<void> {
    const { integration, peerId, texts, photoUrls, eventKeys } = bucket;
    const companyId = integration.companyId;
    const combinedText = texts.filter(Boolean).join("\n").trim();

    // 1. Refresh integration & session state
    const fresh = await getIntegrationByCompanyId(companyId);
    if (!fresh || !fresh.isActive || Number(fresh.aiBalanceRub) <= 0) {
      return;
    }

    let session =
      (await getDialogSession(companyId, peerId)) ||
      (await upsertDialogSession(companyId, fresh.vkGroupId, peerId, {}));

    // 2. Check pause flag
    if (session.isPaused) {
      console.log(`[VK-BOT] Skipped paused dialog company=${companyId}, peer=${peerId} (${session.pausedReason})`);
      return;
    }

    // 3. Check Bitrix24 deal stage (Task 5: auto-pause if moved from initial stage or closed)
    const { compData } = await loadCompanyPricingContext(companyId);
    if (session.activeBitrixDealId && fresh.sendToBitrix24) {
      const stageCheck = await checkDealStillInInitialStage(companyId, compData, session);
      if (stageCheck.shouldPause) {
        await upsertDialogSession(companyId, fresh.vkGroupId, peerId, {
          isPaused: true,
          pausedReason: stageCheck.reason || "Сделка взята в работу в Битрикс24",
          pausedAt: new Date().toISOString(),
        });
        console.log(`[VK-BOT] Auto-paused dialog company=${companyId}, peer=${peerId}: ${stageCheck.reason}`);
        return;
      }
    }

    // 4. Daily anti-spam limit: max 20 bot replies per day per vk_peer_id (Task 2)
    const { dateStr: todayMsk } = getMoscowDateAndHour();
    const currentDayCount = session.dailyReplyDate === todayMsk ? session.dailyReplyCount : 0;
    if (currentDayCount >= DAILY_REPLY_LIMIT_PER_PEER) {
      console.log(`[VK-BOT] Daily limit (${DAILY_REPLY_LIMIT_PER_PEER}) reached for company=${companyId}, peer=${peerId}`);
      return;
    }

    // 5. Auto-extract Russian phone number from customer's text (Task 8)
    const detectedPhone = extractRussianPhone(combinedText);
    if (detectedPhone && detectedPhone !== session.clientPhone) {
      session = await upsertDialogSession(companyId, fresh.vkGroupId, peerId, {
        clientPhone: detectedPhone,
      });
      if (fresh.sendToBitrix24) {
        const b24Sync = await upsertBitrix24ContactAndBind({
          companyId,
          compData,
          vkGroupId: fresh.vkGroupId,
          vkPeerId: peerId,
          session,
          clientPhone: detectedPhone,
        }).catch(() => ({ ok: false, contactId: undefined }));
        if (b24Sync.ok && b24Sync.contactId && b24Sync.contactId !== session.activeBitrixContactId) {
          session = await upsertDialogSession(companyId, fresh.vkGroupId, peerId, {
            activeBitrixContactId: b24Sync.contactId,
          });
        }
      }
      // Also update all linked draft project variants' phone if exists
      const targetGroupId = session.activeVariantGroupId;
      if (targetGroupId || session.activeProjectId) {
        const allProjs = await readCollectionDocs(`companies/${companyId}/projects`);
        const toUpdate = allProjs.filter((entry) => {
          const proj = entry.data || {};
          return (
            (targetGroupId && proj.variantGroupId === targetGroupId) ||
            (session?.activeProjectId && entry.id === session.activeProjectId)
          );
        });
        const nowIso = new Date().toISOString();
        await Promise.all(
          toUpdate.map((entry) => {
            const proj = entry.data || {};
            const updatedProj = {
              ...proj,
              id: entry.id,
              clientInfo: { ...(proj.clientInfo || {}), phone: detectedPhone },
              data: proj.data ? { ...proj.data, clientPhone: detectedPhone } : proj.data,
              lastMessageAt: nowIso,
              updatedAt: nowIso,
            };
            return writeDocJson(
              `companies/${companyId}/projects/${entry.id}`,
              `companies/${companyId}/projects`,
              entry.id,
              updatedProj,
            );
          }),
        );
      }
    }

    // 6. Load recent conversation history & save user message
    const history = await getRecentHistory(companyId, peerId, 9);
    const savedUser = await saveConversationMessage({
      companyId,
      vkGroupId: fresh.vkGroupId,
      vkPeerId: peerId,
      vkEventId: eventKeys[0] || null,
      role: "user",
      content: combinedText || "[Фотография от клиента]",
      imageUrl: photoUrls[0] || null,
    });
    if (savedUser.duplicate) {
      return;
    }

    // Update lastUserMessageAt & reset followUpStage if user replied after a follow-up
    session = await upsertDialogSession(companyId, fresh.vkGroupId, peerId, {
      lastUserMessageAt: new Date().toISOString(),
      followUpStage: 0,
    });

    // 7. Live manager effect (Task 3): send typing immediately + refresh every 5s, cleared in finally
    const startedAt = Date.now();
    const sendTyping = () => {
      callVkApi("messages.setActivity", fresh.vkAccessToken, {
        peer_id: peerId,
        type: "typing",
      }).catch(() => {});
    };
    sendTyping();
    const typingInterval = setInterval(sendTyping, 5000);

    try {
      const aiRes = await invokeTimewebAgent({
        vkGroupIdForTools: fresh.vkGroupId,
        vkPeerId: peerId,
        defaultPriceProfile: fresh.defaultPriceProfile,
        defaultCalcMethod: fresh.defaultCalcMethod,
        customPromptNote: fresh.customPromptNote,
        leadMagnetText: fresh.leadMagnetText,
        history: history.map((h) => ({ role: h.role, content: h.content })),
        userText: combinedText,
        photoUrls,
      });

      if (!aiRes.ok) {
        console.error(`[VK-BOT] Timeweb error (company=${companyId}, peer=${peerId}):`, aiRes.error);
        return;
      }

      // Billing: deduct RUB atomically & log usage (reads DB tariffs with .env fallback)
      const costRub = await computeCostRubAsync(aiRes.promptTokens, aiRes.completionTokens);
      await deductBalanceAndLogUsage({
        integration: fresh,
        vkPeerId: peerId,
        promptTokens: aiRes.promptTokens,
        completionTokens: aiRes.completionTokens,
        totalTokens: aiRes.totalTokens,
        costRub,
        model: aiRes.model,
      });

      const cleanReply = stripMarkdownForVk(aiRes.replyText);
      if (!cleanReply) return;

      // Re-check pause flag right before sending (in case human manager replied while AI was generating!)
      const latestSession = await getDialogSession(companyId, peerId);
      if (latestSession?.isPaused) {
        console.log(`[VK-BOT] Aborted sending reply because manager took over during generation (peer=${peerId})`);
        return;
      }

      // Natural typing pause: if < 4s elapsed, wait remaining + 1..2s based on text length
      const elapsed = Date.now() - startedAt;
      if (elapsed < 4000) {
        const lengthBonus = Math.min(2000, Math.max(1000, Math.round(cleanReply.length * 3)));
        const waitMs = 4000 - elapsed + lengthBonus;
        await sleep(waitMs);
      }

      // Send reply to VK & record sent message_id (attach branded PDF KP when immediate calc produced one)
      const turnKey = `${companyId}:${peerId}`;
      const turnInfo = activeTurnResults.get(turnKey);
      if (turnInfo) activeTurnResults.delete(turnKey);
      const attachments: string[] = [];
      if (turnInfo && !turnInfo.delayed && turnInfo.sendPdfKp && turnInfo.estimate) {
        try {
          const pdfBuf = generateKpPdfBuffer({
            companyName: turnInfo.companyName || "Мебельная компания",
            generalDoc: turnInfo.generalDoc || {},
            compData: turnInfo.compData || compData || {},
            clientName: turnInfo.clientName || latestSession?.clientName || undefined,
            estimate: turnInfo.estimate,
            primaryVariantDoc: turnInfo.primaryVariantDoc,
          });
          const docAtt = await uploadVkDocumentAttachment(
            fresh.vkAccessToken,
            peerId,
            pdfBuf,
            `КП_${(turnInfo.estimate.furnitureLabel || "Мебель").replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_")}.pdf`,
          );
          if (docAtt) attachments.push(docAtt);
        } catch (pdfErr: any) {
          console.warn("[VK-BOT] PDF KP generation/upload failed:", pdfErr?.message || pdfErr);
        }
      }

      const vkSend = await sendTrackedVkMessage({
        companyId,
        vkGroupId: fresh.vkGroupId,
        accessToken: fresh.vkAccessToken,
        peerId,
        text: cleanReply,
        attachments,
      });

      if (!vkSend.ok) {
        console.error(`[VK-BOT] VK messages.send failed (company=${companyId}, peer=${peerId}):`, vkSend.error);
        return;
      }

      // Save assistant reply + increment daily counter
      await saveConversationMessage({
        companyId,
        vkGroupId: fresh.vkGroupId,
        vkPeerId: peerId,
        vkEventId: null,
        role: "assistant",
        content: attachments.length > 0 ? `${cleanReply}\n[Прикреплено PDF КП]` : cleanReply,
        imageUrl: null,
      });

      const postSession = await upsertDialogSession(companyId, fresh.vkGroupId, peerId, {
        dailyReplyDate: todayMsk,
        dailyReplyCount: currentDayCount + 1,
        lastBotMessageAt: new Date().toISOString(),
      });

      // Task 9: Write exchange to Bitrix24 Deal Timeline if linked deal exists
      if (fresh.sendToBitrix24 && postSession.activeBitrixDealId) {
        const transcript = [
          `💬 Диалог ВКонтакте (ИИ-менеджер):`,
          `Покупатель: ${combinedText || "[Фотография]"}`,
          `ИИ-менеджер: ${cleanReply}`,
        ].join("\n");
        await addDealTimelineComment(companyId, compData, postSession.activeBitrixDealId, transcript);
      }
    } finally {
      clearInterval(typingInterval);
    }
  }

  // Task 10: Wall Comment Interception (wall_reply_new)
  async function processWallReplyAsync(integration: VkIntegrationRecord, body: any): Promise<void> {
    const commentObj = body?.object;
    if (!commentObj) return;

    const fromId = Number(commentObj.from_id || 0);
    const postId = Number(commentObj.post_id || 0);
    const commentId = Number(commentObj.id || 0);
    const commentText = String(commentObj.text || "").trim();

    // Ignore comments from the community itself or anonymous/system accounts
    if (fromId <= 0 || String(Math.abs(fromId)) === integration.vkGroupId || !postId || !commentId) {
      return;
    }

    const eventKey = `wall:${integration.vkGroupId}:${commentId}`;
    if (!markEventProcessedInMemory(eventKey)) return;

    const fresh = await getIntegrationByCompanyId(integration.companyId);
    if (!fresh || !fresh.isActive || Number(fresh.aiBalanceRub) <= 0) return;

    // Fetch original post text + attached photos via VK API wall.getById
    const postRes = await callVkApi("wall.getById", fresh.vkAccessToken, {
      posts: `-${fresh.vkGroupId}_${postId}`,
    });
    const postItem = Array.isArray(postRes.response?.items)
      ? postRes.response.items[0]
      : Array.isArray(postRes.response)
        ? postRes.response[0]
        : null;

    const postText = String(postItem?.text || "").trim();
    const postPhotos = extractBestPhotoUrls(postItem?.attachments || [], 3);
    const commentPhotos = extractBestPhotoUrls(commentObj.attachments || [], 2);
    const allPhotos = [...postPhotos, ...commentPhotos].slice(0, 4);

    const peerId = String(fromId);
    const combinedPrompt = [
      `Клиент оставил комментарий под постом в группе ВКонтакте.`,
      postText ? `Текст поста: «${postText}»` : "",
      commentText ? `Комментарий клиента: «${commentText}»` : "",
      `Проанализируй фото и описание из поста и комментарий клиента, сделай ориентировочный расчет (в 3 комплектациях, если достаточно данных) и напиши дружелюбный ответ для отправки клиенту в личные сообщения ВК.`,
    ]
      .filter(Boolean)
      .join("\n");

    const aiRes = await invokeTimewebAgent({
      vkGroupIdForTools: fresh.vkGroupId,
      vkPeerId: peerId,
      defaultPriceProfile: fresh.defaultPriceProfile,
      defaultCalcMethod: fresh.defaultCalcMethod,
      customPromptNote: fresh.customPromptNote,
      leadMagnetText: fresh.leadMagnetText,
      history: [],
      userText: combinedPrompt,
      photoUrls: allPhotos,
    });

    if (!aiRes.ok) {
      console.error(`[VK-BOT] wall_reply_new Timeweb error:`, aiRes.error);
      return;
    }

    const costRub = await computeCostRubAsync(aiRes.promptTokens, aiRes.completionTokens);
    await deductBalanceAndLogUsage({
      integration: fresh,
      vkPeerId: peerId,
      promptTokens: aiRes.promptTokens,
      completionTokens: aiRes.completionTokens,
      totalTokens: aiRes.totalTokens,
      costRub,
      model: aiRes.model,
    });

    const cleanReply = stripMarkdownForVk(aiRes.replyText);
    if (!cleanReply) return;

    // 1. Send calculation to commenter's DM via messages.send (user_id)
    const dmRes = await sendTrackedVkMessage({
      companyId: fresh.companyId,
      vkGroupId: fresh.vkGroupId,
      accessToken: fresh.vkAccessToken,
      peerId,
      text: cleanReply,
      useUserId: true,
    });

    const negativeOwnerId = -Math.abs(Number(fresh.vkGroupId));

    if (dmRes.ok) {
      await saveConversationMessage({
        companyId: fresh.companyId,
        vkGroupId: fresh.vkGroupId,
        vkPeerId: peerId,
        vkEventId: eventKey,
        role: "user",
        content: `[Комментарий под постом #${postId}]: ${commentText || "(запрос расчета)"}`,
        imageUrl: allPhotos[0] || null,
      });
      await saveConversationMessage({
        companyId: fresh.companyId,
        vkGroupId: fresh.vkGroupId,
        vkPeerId: peerId,
        vkEventId: null,
        role: "assistant",
        content: cleanReply,
        imageUrl: null,
      });
      await upsertDialogSession(fresh.companyId, fresh.vkGroupId, peerId, {
        lastUserMessageAt: new Date().toISOString(),
        lastBotMessageAt: new Date().toISOString(),
      });

      // 2. Reply in comment thread from community name
      await callVkApi("wall.createComment", fresh.vkAccessToken, {
        owner_id: negativeOwnerId,
        post_id: Number(postId),
        reply_to_comment: Number(commentId),
        from_group: 1,
        message: "Отправили подробный расчет в личные сообщения! 👇",
      });
    } else {
      // Graceful fallback when user's VK privacy blocks community DMs (error 901/902)
      const fallbackMsg =
        dmRes.errorCode === 901 || dmRes.errorCode === 902
          ? "Не удалось написать вам в ЛС (закрыты сообщения) — напишите нам в сообщения сообщества, и мы сразу отправим расчет! 👇"
          : "Не удалось отправить расчет в личные сообщения — напишите нам в сообщения сообщества, и мы сразу отправим расчет! 👇";
      await callVkApi("wall.createComment", fresh.vkAccessToken, {
        owner_id: negativeOwnerId,
        post_id: Number(postId),
        reply_to_comment: Number(commentId),
        from_group: 1,
        message: fallbackMsg,
      });
    }
  }

  app.post("/api/vk/webhook", async (req, res) => {
    try {
      const body = req.body || {};
      const eventType = String(body.type || "");
      const groupId = String(body.group_id || "").replace(/\D+/g, "");

      if (!groupId) {
        return res.status(400).type("text/plain").send("missing group_id");
      }

      const integration = await getIntegrationByGroupId(groupId);
      if (!integration) {
        return res.status(404).type("text/plain").send("unknown group");
      }

      if (integration.vkSecretKey) {
        const providedSecret = String(body.secret || "");
        if (!safeCompareSecret(providedSecret, integration.vkSecretKey)) {
          return res.status(403).type("text/plain").send("invalid secret");
        }
      }

      if (eventType === "confirmation") {
        return res.status(200).type("text/plain").send(integration.vkConfirmationToken || "");
      }

      // Immediately respond 200 ok so VK never times out or retries
      res.status(200).type("text/plain").send("ok");

      // Task 5: Outgoing reply from community (`message_reply`) -> detect human/Bitrix24 robot takeover!
      if (eventType === "message_reply") {
        setImmediate(async () => {
          try {
            const msg = body?.object;
            const peerId = String(msg?.peer_id || "");
            const msgId = String(msg?.id || "");
            const randomId = String(msg?.random_id || "");
            if (!peerId) return;

            // 1. Exact deterministic match by random_id generated BEFORE our `messages.send` call
            if (randomId && randomId !== "0") {
              if (recentBotSentRandomIds.has(`${integration.vkGroupId}:${randomId}`)) {
                return;
              }
              const localRand = localStore.getDoc(`${LOCAL_SENT_COL}/${integration.vkGroupId}/rand_${randomId}`);
              if (localRand) {
                return;
              }
            }

            // 2. Exact match by returned VK message_id
            const isOurBot = msgId ? await wasMessageSentByOurBot(integration.vkGroupId, msgId) : false;
            if (isOurBot) return;

            // 3. Short pre-send race lock ONLY if message wasn't explicitly sent by a human VK admin
            const adminAuthorId = Number(msg?.admin_author_id || 0);
            const lockKey = `${integration.vkGroupId}_${peerId}`;
            const lastBotSendTs = botSendingTimestamps.get(lockKey);
            if (!adminAuthorId && lastBotSendTs && Date.now() - lastBotSendTs < 20_000) {
              console.log(`[VK-BOT] Ignored message_reply during pre-send lock peer=${peerId}, msgId=${msgId}, randomId=${randomId}`);
              return;
            }

            // Cancel any pending debounce buffer for this peer so bot doesn't talk over the manager!
            const bufKey = `${integration.companyId}:${peerId}`;
            const pending = debounceBuffers.get(bufKey);
            if (pending) {
              clearTimeout(pending.timer);
              debounceBuffers.delete(bufKey);
            }
            const pauseReason = adminAuthorId
              ? `Менеджер ответил в чате ВК (admin #${adminAuthorId})`
              : "Менеджер или робот Битрикс24 ответил в чате";
            await upsertDialogSession(integration.companyId, integration.vkGroupId, peerId, {
              isPaused: true,
              pausedReason: pauseReason,
              pausedAt: new Date().toISOString(),
            });
            console.log(
              `[VK-BOT] Human/robot takeover detected via message_reply -> paused peer=${peerId}, msgId=${msgId}, randomId=${randomId}, adminAuthorId=${adminAuthorId}`,
            );
          } catch (err) {
            console.error("[VK-BOT] message_reply error:", err);
          }
        });
        return;
      }

      // Task 10: Wall comment interception (`wall_reply_new`)
      if (eventType === "wall_reply_new") {
        setImmediate(() => {
          processWallReplyAsync(integration, body).catch((err) => {
            console.error("[VK-BOT] wall_reply_new error:", err);
          });
        });
        return;
      }

      // Task 1 & 2: Incoming message (`message_new`) with unsupported-attachment guard & 6s debounce
      if (eventType === "message_new") {
        setImmediate(async () => {
          try {
            const msg = body?.object?.message || body?.object;
            if (!msg) return;
            const fromId = Number(msg.from_id || 0);
            const peerId = String(msg.peer_id || msg.from_id || "");
            if (!peerId || msg.out === 1 || fromId < 0 || String(Math.abs(fromId)) === integration.vkGroupId) {
              return;
            }

            const rawEventId = String(body.event_id || msg.id || `${peerId}_${msg.date || Date.now()}`);
            const eventKey = `${integration.vkGroupId}:${rawEventId}`;
            if (!markEventProcessedInMemory(eventKey)) {
              return;
            }

            const userText = String(msg.text || "").trim();
            const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];

            // Task 2: Voice / audio / sticker without text -> instant template reply without LLM!
            if (hasOnlyUnsupportedNonTextAttachment(userText, attachments)) {
              const fresh = await getIntegrationByCompanyId(integration.companyId);
              if (!fresh || !fresh.isActive || Number(fresh.aiBalanceRub) <= 0) return;
              const sess = await getDialogSession(fresh.companyId, peerId);
              if (sess?.isPaused) return;

              await sendTrackedVkMessage({
                companyId: fresh.companyId,
                vkGroupId: fresh.vkGroupId,
                accessToken: fresh.vkAccessToken,
                peerId,
                text: "Подскажите, пожалуйста, текстом, чтобы я ничего не упустил при расчете",
              });
              return;
            }

            const photoUrls = extractBestPhotoUrls(attachments, 4);
            if (!userText && photoUrls.length === 0) return;

            // Task 1: 6-second Debounce buffer per (companyId:peerId)
            const bufKey = `${integration.companyId}:${peerId}`;
            const existingBucket = debounceBuffers.get(bufKey);
            if (existingBucket) {
              clearTimeout(existingBucket.timer);
              if (userText) existingBucket.texts.push(userText);
              for (const u of photoUrls) {
                if (!existingBucket.photoUrls.includes(u) && existingBucket.photoUrls.length < 4) {
                  existingBucket.photoUrls.push(u);
                }
              }
              existingBucket.eventKeys.push(eventKey);
              existingBucket.timer = setTimeout(() => {
                const toFlush = debounceBuffers.get(bufKey);
                debounceBuffers.delete(bufKey);
                if (toFlush) {
                  processDebouncedUserTurn(toFlush).catch((err) =>
                    console.error("[VK-BOT] Debounced turn error:", err),
                  );
                }
              }, DEBOUNCE_WINDOW_MS);
            } else {
              const newBucket: DebounceBucket = {
                integration,
                peerId,
                texts: userText ? [userText] : [],
                photoUrls: [...photoUrls],
                eventKeys: [eventKey],
                timer: setTimeout(() => {
                  const toFlush = debounceBuffers.get(bufKey);
                  debounceBuffers.delete(bufKey);
                  if (toFlush) {
                    processDebouncedUserTurn(toFlush).catch((err) =>
                      console.error("[VK-BOT] Debounced turn error:", err),
                    );
                  }
                }, DEBOUNCE_WINDOW_MS),
              };
              debounceBuffers.set(bufKey, newBucket);
            }
          } catch (err) {
            console.error("[VK-BOT] message_new handler error:", err);
          }
        });
      }
    } catch (err: any) {
      console.error("[VK-BOT] Webhook error:", err);
      if (!res.headersSent) {
        res.status(500).type("text/plain").send("error");
      }
    }
  });

  // =========================================================================
  // 2. PROTECTED MCP SERVER: POST /api/mcp (JSON-RPC 2.0 / Streamable HTTP)
  //    Tools: get_pricelists, calculate_furniture (3 tiers + Project + Deal), save_client_contact
  // =========================================================================

  const MCP_TOOLS = [
    {
      name: "get_pricelists",
      description:
        "Возвращает доступные прайс-профили, бренды материалов корпуса (ЛДСП/МДФ), типы/категории/фрезеровки фасадов и методы расчета строго для мебельной компании, которой принадлежит указанная группа ВКонтакте. Никогда не раскрывает закупочные цены.",
      inputSchema: {
        type: "object",
        properties: {
          vk_group_id: {
            type: "string",
            description: "ID группы ВКонтакте из системного контекста диалога.",
          },
        },
        required: ["vk_group_id"],
      },
    },
    {
      name: "calculate_furniture",
      description:
        "Выполняет точный расчет клиентской стоимости мебели сразу в 3 комплектациях (Базовый / Оптима / Премиум) по прайсам компании и строит 3D-модель кухни по распознанным с фото стенам и модулям. Возвращает только клиентские цены и спецификацию.",
      inputSchema: {
        type: "object",
        properties: {
          vk_group_id: { type: "string", description: "ID группы ВКонтакте из системного контекста." },
          vk_peer_id: { type: "string", description: "ID диалога ВК (vk_peer_id из контекста)." },
          furniture_type: {
            type: "string",
            enum: [
              "kitchen",
              "wardrobe_sliding",
              "wardrobe_swing",
              "dresser",
              "tv_stand",
              "hallway",
              "bathroom_vanity",
              "custom",
            ],
            description: "Тип мебели.",
          },
          width_mm: { type: "number", description: "Ширина изделия или длина основной стены кухни в мм." },
          height_mm: { type: "number", description: "Высота изделия в мм." },
          depth_mm: { type: "number", description: "Глубина изделия в мм." },
          layout_type: {
            type: "string",
            enum: ["straight", "l_left", "l_right", "u_shape"],
            description:
              "Конфигурация кухни для 3D-сцены: straight (прямая), l_left (Г-образная с крылом слева), l_right (Г-образная с крылом справа), u_shape (П-образная).",
          },
          wall_center_length: { type: "number", description: "Длина основной (центральной) стены кухни в мм." },
          wall_left_length: { type: "number", description: "Длина левого крыла кухни в мм (для l_left и u_shape)." },
          wall_right_length: { type: "number", description: "Длина правого крыла кухни в мм (для l_right и u_shape)." },
          modules: {
            type: "array",
            description:
              "Распознанные с фото модули кухни строго в порядке слева направо вдоль каждой стены (center / left / right).",
            items: {
              type: "object",
              properties: {
                wall: {
                  type: "string",
                  enum: ["center", "left", "right"],
                  description: "Стена размещения модуля.",
                },
                category: {
                  type: "string",
                  enum: ["lower", "upper", "tall", "anthresole"],
                  description: "Ярус модуля: lower (нижний), upper (верхний), tall (пенал), anthresole (антресоль).",
                },
                template_code: {
                  type: "string",
                  enum: [
                    "L-1000-CORNER",
                    "L-900-CORNER-SINK",
                    "L-600-SINK",
                    "L-600-3DR",
                    "L-800-2DR",
                    "L-600-2DR-IN",
                    "L-400-4DR",
                    "L-600-OVEN",
                    "L-600-DW",
                    "L-450-DW",
                    "L-600-DW-FREE",
                    "L-450-DW-FREE",
                    "L-650-WASHER-FREE",
                    "L-600-WASHER-BUILTIN",
                    "L-600-2D",
                    "L-450-1D",
                    "L-200-BOTTLE",
                    "U-600-CORNER",
                    "U-600-OPEN",
                    "U-600-DRYER",
                    "U-600-HOOD",
                    "U-600-2D",
                    "U-450-1D",
                    "U-800-LIFT",
                    "T-600-OVEN-MW-1D",
                    "T-600-OVEN-MW-2D",
                    "T-600-OVEN-MW",
                    "T-600-FRIDGE",
                    "T-600-FRIDGE-FREE",
                    "T-450-PANTRY",
                    "A-600-LIFT",
                    "A-600-UPPER",
                  ],
                  description: "Точный код модуля из 3D-каталога.",
                },
                width_mm: { type: "number", description: "Ширина модуля в мм." },
              },
              required: ["wall", "category", "template_code"],
            },
          },
          obstacles: {
            type: "array",
            description:
              "Архитектурные выступы помещения (вентшахта, короб, колонна, простенок), которые необходимо отобразить в 3D-сцене и обойти верхними шкафами.",
            items: {
              type: "object",
              properties: {
                type: {
                  type: "string",
                  enum: ["vent_shaft", "column", "partition_wall", "window", "door"],
                  description: "Тип выступа/препятствия.",
                },
                wall: {
                  type: "string",
                  enum: ["center", "left", "right"],
                  description: "Стена, на которой находится выступ.",
                },
                position_x_mm: { type: "number", description: "Расстояние от начала стены (от угла для left/right) в мм." },
                width_mm: { type: "number", description: "Ширина выступа вдоль стены в мм." },
                depth_mm: { type: "number", description: "Глубина выступа в помещение в мм." },
                height_mm: { type: "number", description: "Высота выступа в мм (обычно 2600 для вентшахты)." },
              },
              required: ["type", "wall", "position_x_mm", "width_mm"],
            },
          },
          layout_shape: { type: "string", enum: ["straight", "l_shaped", "u_shaped"], description: "Устаревший алиас формы кухни (предпочтительно использовать layout_type)." },
          second_wall_mm: { type: "number", description: "Длина второй стены кухни в мм (алиас wall_left_length/wall_right_length)." },
          third_wall_mm: { type: "number", description: "Длина третьей стены П-образной кухни в мм (алиас wall_right_length)." },
          upper_cabinets: { type: "boolean", description: "Наличие верхних шкафов кухни." },
          anthresole: { type: "boolean", description: "Наличие антресолей до потолка." },
          carcass_brand: { type: "string", description: "Бренд ЛДСП корпуса (Egger, Lamarty, Kronospan)." },
          carcass_thickness_mm: { type: "number", description: "Толщина ЛДСП корпуса (16, 18, 22, 25)." },
          facade_type: { type: "string", description: "Тип фасада: ЛДСП, Пленка, Эмаль, Пластик, AGT." },
          facade_category: { type: "string", description: "Категория фасада." },
          facade_milling: { type: "string", description: "Фрезеровка фасада." },
          facade_thickness_mm: { type: "number", description: "Толщина фасада в мм." },
          drawers_count: { type: "number", description: "Количество выдвижных ящиков." },
          sections_count: { type: "number", description: "Количество секций." },
          has_countertop: { type: "boolean", description: "Включать ли столешницу." },
          countertop_type: { type: "string", enum: ["laminated", "compact", "stone"], description: "Тип столешницы." },
          hardware_tier: { type: "string", enum: ["standard", "comfort", "premium"], description: "Уровень фурнитуры." },
          include_assembly: { type: "boolean", description: "Включать ли сборку и монтаж." },
          price_profile: { type: "string", description: "ID прайс-профиля компании." },
          calc_method: { type: "string", enum: ["auto", "area", "sheet", "coefficients"], description: "Метод расчета." },
          client_name: { type: "string", description: "Имя покупателя." },
          client_phone: { type: "string", description: "Телефон покупателя." },
          client_comment: { type: "string", description: "Пожелания клиента." },
        },
        required: ["vk_group_id", "furniture_type"],
      },
    },
    {
      name: "save_client_contact",
      description:
        "Сохраняет имя, телефон, степень срочности (Горячий / Теплый / Приценивается) и удобное время звонка покупателя для передачи дизайнеру на замер.",
      inputSchema: {
        type: "object",
        properties: {
          vk_group_id: { type: "string", description: "ID группы ВКонтакте из системного контекста." },
          vk_peer_id: { type: "string", description: "ID диалога ВК из системного контекста." },
          client_name: { type: "string", description: "Имя покупателя." },
          client_phone: { type: "string", description: "Номер телефона покупателя." },
          lead_temperature: {
            type: "string",
            enum: ["hot", "warm", "browsing"],
            description: "Степень срочности: hot (Горячий), warm (Теплый), browsing (Приценивается).",
          },
          preferred_call_time: { type: "string", description: "Удобное время для звонка или замера." },
          client_comment: { type: "string", description: "Дополнительный комментарий (адрес, пожелания)." },
          ready_for_handoff: { type: "boolean", description: "true, если клиент готов к замеру/звонку и нужно сразу передать диалог менеджеру." },
        },
        required: ["vk_group_id", "vk_peer_id"],
      },
    },
    {
      name: "handoff_to_manager",
      description:
        "Приглашает ответственного менеджера из очереди в диалог (ставит бота на паузу, назначает сделку в Битрикс24, отправляет уведомление колокольчиком и задачу менеджеру).",
      inputSchema: {
        type: "object",
        properties: {
          vk_group_id: { type: "string", description: "ID группы ВКонтакте из системного контекста." },
          vk_peer_id: { type: "string", description: "ID диалога ВК из системного контекста." },
          reason: { type: "string", description: "Причина передачи (например: клиент согласен на замер в среду)." },
          preferred_time: { type: "string", description: "Удобная дата/время для замера или звонка." },
        },
        required: ["vk_group_id", "vk_peer_id"],
      },
    },
  ];

  function verifyMcpBearer(req: express.Request): boolean {
    const expected = String(process.env.AI_AGENT_SECRET_TOKEN || "").trim();
    if (!expected) return false;
    const authHeader = String(req.headers.authorization || "");
    if (!authHeader.startsWith("Bearer ")) return false;
    const provided = authHeader.slice(7).trim();
    return safeCompareSecret(provided, expected);
  }

  app.get("/api/mcp", (req, res) => {
    if (!verifyMcpBearer(req)) {
      return res.status(401).json({ error: "Unauthorized MCP request" });
    }
    res.json({
      name: "mebel-plan-mcp",
      version: "2.0.0",
      protocolVersion: "2024-11-05",
      tools: MCP_TOOLS.map((t) => t.name),
    });
  });

  app.post("/api/mcp", async (req, res) => {
    if (!verifyMcpBearer(req)) {
      return res.status(401).json({
        jsonrpc: "2.0",
        id: req.body?.id ?? null,
        error: { code: -32001, message: "Unauthorized: invalid Bearer token" },
      });
    }

    const rpc = req.body || {};
    const rpcId = rpc.id ?? null;
    const method = String(rpc.method || "");
    const params = rpc.params || {};

    try {
      if (method === "initialize") {
        return res.json({
          jsonrpc: "2.0",
          id: rpcId,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: "mebel-plan-mcp", version: "2.0.0" },
          },
        });
      }

      if (method === "notifications/initialized" || method === "ping") {
        return res.json({ jsonrpc: "2.0", id: rpcId, result: {} });
      }

      if (method === "tools/list") {
        return res.json({
          jsonrpc: "2.0",
          id: rpcId,
          result: { tools: MCP_TOOLS },
        });
      }

      if (method === "tools/call") {
        const toolName = String(params.name || "");
        const args = (params.arguments && typeof params.arguments === "object" ? params.arguments : {}) as Record<string, any>;
        const rawGroupId = String(args.vk_group_id || "").trim();

        if (!rawGroupId) {
          return res.json({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              isError: true,
              content: [{ type: "text", text: "Ошибка: не передан обязательный параметр vk_group_id." }],
            },
          });
        }

        // Sandbox support: "sandbox:{companyId}" runs strictly read-only calculations for that company
        const isSandboxCall = rawGroupId.startsWith("sandbox:");
        let tenantCompanyId = "";
        let integration: VkIntegrationRecord | null = null;

        if (isSandboxCall) {
          tenantCompanyId = rawGroupId.slice("sandbox:".length).trim();
          if (!tenantCompanyId || !/^[a-zA-Z0-9_-]{2,80}$/.test(tenantCompanyId)) {
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: { isError: true, content: [{ type: "text", text: "Некорректный идентификатор песочницы." }] },
            });
          }
          integration = await getIntegrationByCompanyId(tenantCompanyId);
        } else {
          const vkGroupId = rawGroupId.replace(/\D+/g, "");
          integration = await getIntegrationByGroupId(vkGroupId);
          if (!integration) {
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: {
                isError: true,
                content: [{ type: "text", text: `Группа ВКонтакте ${vkGroupId} не найдена в настройках Мебель План.` }],
              },
            });
          }
          if (!integration.isActive || Number(integration.aiBalanceRub) <= 0) {
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: {
                isError: true,
                content: [{ type: "text", text: "ИИ-бот для этой компании временно приостановлен (неактивен или исчерпан баланс)." }],
              },
            });
          }
          tenantCompanyId = integration.companyId;
        }

        const { ctx, compData } = await loadCompanyPricingContext(tenantCompanyId);
        const defaultPriceProfile = integration?.defaultPriceProfile || "retail";
        const defaultCalcMethod = integration?.defaultCalcMethod || "auto";

        // 1. get_pricelists
        if (toolName === "get_pricelists") {
          const publicPricelists = extractPublicPricelists(ctx, defaultPriceProfile, defaultCalcMethod);
          return res.json({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              content: [{ type: "text", text: JSON.stringify(publicPricelists, null, 2) }],
            },
          });
        }

        // 2. calculate_furniture (3 tiers + Draft Project + Bitrix24 Deal without duplicates)
        if (toolName === "calculate_furniture") {
          const parsedModules = Array.isArray(args.modules)
            ? args.modules
                .filter((m: any) => m && typeof m === "object" && (m.template_code || m.templateCode))
                .map((m: any) => {
                  const rawCode = String(m.template_code || m.templateCode || "").trim().toUpperCase();
                  const rawWall = String(m.wall || "").trim().toLowerCase();
                  const rawCat = String(m.category || "").trim().toLowerCase();
                  const inferredCat: "lower" | "upper" | "tall" | "anthresole" =
                    rawCat === "lower" || rawCat === "upper" || rawCat === "tall" || rawCat === "anthresole"
                      ? (rawCat as "lower" | "upper" | "tall" | "anthresole")
                      : rawCode.startsWith("U-")
                        ? "upper"
                        : rawCode.startsWith("T-")
                          ? "tall"
                          : rawCode.startsWith("A-")
                            ? "anthresole"
                            : "lower";
                  const rawWidth = m.width_mm ?? m.width;
                  return {
                    wall: (rawWall === "left" || rawWall === "right" ? rawWall : "center") as
                      | "center"
                      | "left"
                      | "right",
                    category: inferredCat,
                    template_code: rawCode,
                    ...(rawWidth !== undefined && Number(rawWidth) > 0 ? { width_mm: Number(rawWidth) } : {}),
                  };
                })
            : undefined;

          const wallCenterRaw = args.wall_center_length ?? args.wallCenterLength;
          const wallLeftRaw = args.wall_left_length ?? args.wallLeftLength;
          const wallRightRaw = args.wall_right_length ?? args.wallRightLength;
          const wallCenterLen = wallCenterRaw !== undefined && Number(wallCenterRaw) > 0 ? Number(wallCenterRaw) : undefined;
          const wallLeftLen = wallLeftRaw !== undefined && Number(wallLeftRaw) > 0 ? Number(wallLeftRaw) : undefined;
          const wallRightLen = wallRightRaw !== undefined && Number(wallRightRaw) > 0 ? Number(wallRightRaw) : undefined;
          const secondWallRaw = args.second_wall_mm ?? args.secondWallMm;
          const thirdWallRaw = args.third_wall_mm ?? args.thirdWallMm;
          const secondWallLen = secondWallRaw !== undefined && Number(secondWallRaw) > 0 ? Number(secondWallRaw) : undefined;
          const thirdWallLen = thirdWallRaw !== undefined && Number(thirdWallRaw) > 0 ? Number(thirdWallRaw) : undefined;

          let validLayoutType =
            normalizeKitchenLayoutType(args.layout_type ?? args.layoutType) ||
            normalizeKitchenLayoutType(args.layout_shape ?? args.layoutShape);

          const hasLeftMods = Boolean(parsedModules?.some((m) => m.wall === "left"));
          const hasRightMods = Boolean(parsedModules?.some((m) => m.wall === "right"));
          const hasCornerMod = Boolean(parsedModules?.some((m) => m.template_code.includes("CORNER")));

          if (!validLayoutType || validLayoutType === "straight") {
            if ((hasLeftMods && hasRightMods) || (wallLeftLen && wallRightLen) || (secondWallLen && thirdWallLen)) {
              validLayoutType = "u_shape";
            } else if (hasLeftMods || wallLeftLen) {
              validLayoutType = "l_left";
            } else if (hasRightMods || wallRightLen) {
              validLayoutType = "l_right";
            } else if (secondWallLen || hasCornerMod) {
              validLayoutType = "l_left";
            }
          }

          const derivedLayoutShape: "straight" | "l_shaped" | "u_shaped" | undefined =
            validLayoutType === "u_shape"
              ? "u_shaped"
              : validLayoutType === "l_left" || validLayoutType === "l_right"
                ? "l_shaped"
                : validLayoutType === "straight"
                  ? "straight"
                  : args.layout_shape;

          const calcRequest: ParametricFurnitureRequest = {
            furniture_type: args.furniture_type || "custom",
            width_mm: Number(wallCenterLen || args.width_mm) || 2400,
            height_mm: args.height_mm !== undefined ? Number(args.height_mm) : undefined,
            depth_mm: args.depth_mm !== undefined ? Number(args.depth_mm) : undefined,
            layout_type: validLayoutType,
            wall_center_length: wallCenterLen,
            wall_left_length: wallLeftLen,
            wall_right_length: wallRightLen,
            modules: parsedModules && parsedModules.length > 0 ? parsedModules : undefined,
            obstacles: Array.isArray(args.obstacles) ? args.obstacles : undefined,
            layout_shape: derivedLayoutShape,
            second_wall_mm: secondWallLen ?? wallLeftLen ?? wallRightLen ?? undefined,
            third_wall_mm:
              thirdWallLen ??
              (validLayoutType === "u_shape" ? wallRightLen : undefined),
            upper_cabinets: args.upper_cabinets,
            anthresole: args.anthresole,
            carcass_brand: args.carcass_brand,
            carcass_thickness_mm: args.carcass_thickness_mm !== undefined ? Number(args.carcass_thickness_mm) : undefined,
            facade_type: args.facade_type,
            facade_category: args.facade_category,
            facade_milling: args.facade_milling,
            facade_thickness_mm: args.facade_thickness_mm !== undefined ? Number(args.facade_thickness_mm) : undefined,
            drawers_count: args.drawers_count !== undefined ? Number(args.drawers_count) : undefined,
            sections_count: args.sections_count !== undefined ? Number(args.sections_count) : undefined,
            has_countertop: args.has_countertop,
            countertop_type: args.countertop_type,
            hardware_tier: args.hardware_tier,
            include_assembly: args.include_assembly,
            price_profile: args.price_profile || defaultPriceProfile,
            calc_method: args.calc_method || defaultCalcMethod,
          };

          // Load company's + linked manufacturer's catalog products BEFORE pricing so countertops/materials use real prices
          const [catalogProducts, existingProjectsList] = await Promise.all([
            loadCompanyCatalogProducts(tenantCompanyId, compData, ctx.production),
            isSandboxCall ? Promise.resolve([]) : readCollectionDocs(`companies/${tenantCompanyId}/projects`),
          ]);

          const ctxWithCatalog = { ...ctx, catalogProducts };
          const estimate = calculateFurnitureWithTiers(ctxWithCatalog, calcRequest, defaultPriceProfile, defaultCalcMethod);

          // Sanitized buyer-facing estimate (no internal breakdown bloat or CRM IDs)
          const cleanEstimate = {
            furnitureLabel: estimate.furnitureLabel,
            dimensionsSummary: estimate.dimensionsSummary,
            calcMethodUsed: estimate.calcMethodUsed,
            priceProfileUsed: estimate.priceProfileUsed,
            ...(estimate.separateAssemblyCostRub ? { separateAssemblyCostRub: estimate.separateAssemblyCostRub } : {}),
            ...(estimate.separateDeliveryCostRub ? { separateDeliveryCostRub: estimate.separateDeliveryCostRub } : {}),
            ...(estimate.contractSumIncludes ? { contractSumIncludes: estimate.contractSumIncludes } : {}),
            ...(estimate.layoutSummary ? { layoutSummary: estimate.layoutSummary } : {}),
            tiers: estimate.tiers.map((t) => ({
              tierKey: t.tierKey,
              tierName: t.tierName,
              tagline: t.tagline,
              facadeLabel: t.facadeLabel,
              hardwareLabel: t.hardwareLabel,
              ...(t.countertopLabel ? { countertopLabel: t.countertopLabel } : {}),
              totalClientPriceRub: t.totalClientPriceRub,
              priceRangeMinRub: t.priceRangeMinRub,
              priceRangeMaxRub: t.priceRangeMaxRub,
            })),
            breakdown: estimate.breakdown,
            totalClientPriceRub: estimate.totalClientPriceRub,
            priceRangeMinRub: estimate.priceRangeMinRub,
            priceRangeMaxRub: estimate.priceRangeMaxRub,
            assumptions: estimate.assumptions,
          };

          if (isSandboxCall) {
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({ estimate: cleanEstimate }, null, 2),
                  },
                ],
              },
            });
          }

          const vkPeerId = args.vk_peer_id ? String(args.vk_peer_id) : "";
          const vkGroupId = integration!.vkGroupId;
          let session = vkPeerId ? await getDialogSession(tenantCompanyId, vkPeerId) : null;

          // Shared variantGroupId per VK dialog so all 3 tiers (and any recalculated configs) stay inside 1 native Project Card
          const safePeerSlug = (vkPeerId || `tmp_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "");
          const variantGroupId =
            session?.activeVariantGroupId || `vk_ai_${vkGroupId.replace(/\D+/g, "")}_${safePeerSlug}`;

          const existingById: Record<string, any> = {};
          for (const entry of existingProjectsList) {
            if (entry && entry.id && entry.data) existingById[entry.id] = entry.data;
          }

          const clientNameResolved = args.client_name ? String(args.client_name).trim() : session?.clientName || undefined;
          const clientPhoneResolved = args.client_phone ? String(args.client_phone).trim() : session?.clientPhone || undefined;
          const clientCommentResolved = args.client_comment ? String(args.client_comment).trim() : session?.clientComment || undefined;

          const variantEntries = buildThreeTierVariantProjects({
            companyId: tenantCompanyId,
            req: calcRequest,
            estimate,
            vkGroupId,
            vkPeerId: vkPeerId || undefined,
            variantGroupId,
            clientName: clientNameResolved,
            clientPhone: clientPhoneResolved,
            clientComment: clientCommentResolved,
            leadTemperature: session?.leadTemperature ? formatLeadTempRu(session.leadTemperature) : undefined,
            preferredCallTime: session?.preferredCallTime || undefined,
            bitrixDealId: session?.activeBitrixDealId || undefined,
            catalogProducts,
            ctx,
            existingById,
            lastMessageAt: session?.lastUserMessageAt || new Date().toISOString(),
          });

          const primaryVariantId = variantEntries[1]?.projectId || variantEntries[0]?.projectId;
          const primaryVariantDoc = variantEntries[1]?.doc || variantEntries[0]?.doc;
          const existingDealId = session?.activeBitrixDealId ? String(session.activeBitrixDealId) : undefined;

          // Save all 3 variants IMMEDIATELY so they appear in Projects without waiting for Bitrix24 network latency
          await Promise.all(
            variantEntries.map(({ projectId, doc }) => {
              const initialDoc = existingDealId ? { ...doc, bitrix24DealId: existingDealId } : doc;
              return writeDocJson(
                `companies/${tenantCompanyId}/projects/${projectId}`,
                `companies/${tenantCompanyId}/projects`,
                projectId,
                initialDoc,
              );
            }),
          );

          // Sync with Bitrix24 afterwards (never delays project creation or appears in AI response)
          let bitrixResult: any = null;
          if (integration!.sendToBitrix24) {
            try {
              bitrixResult = await upsertBitrix24DealFromEstimate({
                companyId: tenantCompanyId,
                compData,
                vkGroupId,
                vkPeerId: vkPeerId || undefined,
                session,
                projectId: primaryVariantId,
                clientName: clientNameResolved,
                clientPhone: clientPhoneResolved,
                clientComment: clientCommentResolved,
                estimate,
              });
            } catch (b24Err: any) {
              console.error("[MCP] Bitrix24 upsert failed:", b24Err?.message || b24Err);
              bitrixResult = null;
            }
          }

          const dealIdForProj = bitrixResult?.dealId ? String(bitrixResult.dealId) : existingDealId;
          if (bitrixResult?.dealId && String(bitrixResult.dealId) !== existingDealId) {
            await Promise.all(
              variantEntries.map(({ projectId, doc }) =>
                writeDocJson(
                  `companies/${tenantCompanyId}/projects/${projectId}`,
                  `companies/${tenantCompanyId}/projects`,
                  projectId,
                  { ...doc, bitrix24DealId: String(bitrixResult.dealId) },
                ),
              ),
            );
          }

          if (vkPeerId) {
            session = await upsertDialogSession(tenantCompanyId, vkGroupId, vkPeerId, {
              activeProjectId: primaryVariantId,
              activeVariantGroupId: variantGroupId,
              ...(dealIdForProj ? { activeBitrixDealId: dealIdForProj } : {}),
              ...(bitrixResult?.contactId ? { activeBitrixContactId: bitrixResult.contactId } : {}),
              ...(bitrixResult?.initialStageId && !session?.initialDealStageId
                ? { initialDealStageId: bitrixResult.initialStageId }
                : {}),
              ...(clientNameResolved ? { clientName: clientNameResolved } : {}),
              ...(clientPhoneResolved ? { clientPhone: clientPhoneResolved } : {}),
              ...(clientCommentResolved ? { clientComment: clientCommentResolved } : {}),
              lastCalculatedAt: new Date().toISOString(),
              lastEstimateSummary: `${estimate.furnitureLabel} (${estimate.dimensionsSummary}) — от ${estimate.tiers[0].totalClientPriceRub.toLocaleString("ru-RU")} до ${estimate.tiers[2].totalClientPriceRub.toLocaleString("ru-RU")} ₽`,
            });
          }

          const botTpl = ctx.botTemplate;
          const delayMins = vkPeerId ? Math.max(0, Math.min(60, Math.round(Number(botTpl?.estimateDelayMinutes) || 0))) : 0;
          if (vkPeerId && delayMins > 0) {
            const jobId = `${tenantCompanyId}_${vkPeerId}`;
            const job: DelayedEstimateJob = {
              id: jobId,
              companyId: tenantCompanyId,
              vkGroupId,
              vkPeerId,
              sendAt: new Date(Date.now() + delayMins * 60_000).toISOString(),
              replyText: buildDelayedEstimateBuyerText(estimate),
              sendPdfKp: Boolean(botTpl?.sendPdfKp),
              companyName: ctx.companyName || compData?.name || "Мебельная компания",
              clientName: clientNameResolved,
              estimate,
              primaryVariantDoc,
              dealId: dealIdForProj,
              createdAt: new Date().toISOString(),
            };
            await writeDocJson(`${DELAYED_EST_COL}/${jobId}`, DELAYED_EST_COL, jobId, job);
            activeTurnResults.set(`${tenantCompanyId}:${vkPeerId}`, {
              delayed: true,
              createdAt: Date.now(),
            });
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify(
                      {
                        delayedMode: true,
                        delayMinutes: delayMins,
                        ackInstruction:
                          botTpl?.delayAckMessage?.trim() ||
                          `Принял ваши параметры, передаю конструктору на просчёт! Вернусь с подробным расчётом в 3 комплектациях примерно через ${delayMins} мин.`,
                      },
                      null,
                      2,
                    ),
                  },
                ],
              },
            });
          }

          if (vkPeerId) {
            activeTurnResults.set(`${tenantCompanyId}:${vkPeerId}`, {
              delayed: false,
              estimate,
              primaryVariantDoc,
              companyName: ctx.companyName || compData?.name || "Мебельная компания",
              generalDoc: ctx.general,
              compData,
              sendPdfKp: Boolean(botTpl?.sendPdfKp),
              clientName: clientNameResolved,
              createdAt: Date.now(),
            });
          }

          // Return strictly buyer-safe estimate JSON (zero CRM/project/deal IDs)
          return res.json({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify({ estimate: cleanEstimate }, null, 2),
                },
              ],
            },
          });
        }

        // 3. save_client_contact (Task 8)
        if (toolName === "save_client_contact") {
          if (isSandboxCall) {
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      saved: true,
                      clientName: args.client_name ? String(args.client_name).trim() : null,
                      clientPhone: args.client_phone ? String(args.client_phone).trim() : null,
                    }),
                  },
                ],
              },
            });
          }

          const vkPeerId = String(args.vk_peer_id || "").trim();
          if (!vkPeerId) {
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: { isError: true, content: [{ type: "text", text: "Не передан vk_peer_id." }] },
            });
          }

          const rawPhone = args.client_phone ? String(args.client_phone).trim() : "";
          const normalizedPhone = extractRussianPhone(rawPhone) || rawPhone;
          const cleanName = args.client_name ? String(args.client_name).trim() : undefined;
          const cleanTemp = args.lead_temperature ? String(args.lead_temperature).trim() : undefined;
          const cleanCallTime = args.preferred_call_time ? String(args.preferred_call_time).trim() : undefined;
          const cleanComment = args.client_comment ? String(args.client_comment).trim() : undefined;

          let session = await upsertDialogSession(tenantCompanyId, integration!.vkGroupId, vkPeerId, {
            ...(cleanName ? { clientName: cleanName } : {}),
            ...(normalizedPhone ? { clientPhone: normalizedPhone } : {}),
            ...(cleanTemp ? { leadTemperature: cleanTemp } : {}),
            ...(cleanCallTime ? { preferredCallTime: cleanCallTime } : {}),
            ...(cleanComment ? { clientComment: cleanComment } : {}),
          });

          // Sync contact details across ALL variants in the dialog's variantGroupId (plus activeProjectId fallback)
          const targetGroupId = session.activeVariantGroupId;
          if (targetGroupId || session.activeProjectId) {
            const allProjs = await readCollectionDocs(`companies/${tenantCompanyId}/projects`);
            const toUpdate = allProjs.filter((entry) => {
              const proj = entry.data || {};
              return (
                (targetGroupId && proj.variantGroupId === targetGroupId) ||
                (session?.activeProjectId && entry.id === session.activeProjectId)
              );
            });
            const nowIso = new Date().toISOString();
            await Promise.all(
              toUpdate.map((entry) => {
                const proj = entry.data || {};
                const nextClientInfo = {
                  ...(proj.clientInfo || {}),
                  ...(cleanName ? { name: cleanName } : {}),
                  ...(normalizedPhone ? { phone: normalizedPhone } : {}),
                  ...(cleanTemp ? { leadTemperature: formatLeadTempRu(cleanTemp) } : {}),
                  ...(cleanCallTime ? { preferredCallTime: cleanCallTime } : {}),
                  ...(cleanComment ? { comment: cleanComment } : {}),
                };
                const nextData = proj.data
                  ? {
                      ...proj.data,
                      ...(cleanName ? { clientName: cleanName } : {}),
                      ...(normalizedPhone ? { clientPhone: normalizedPhone } : {}),
                      ...(cleanComment ? { comment: cleanComment } : {}),
                    }
                  : proj.data;
                const nextAiGroupTitle =
                  cleanName && typeof proj.aiGroupTitle === "string"
                    ? proj.aiGroupTitle.replace(/^ВК \(ИИ\):\s*[^—]+—/, `ВК (ИИ): ${cleanName} —`)
                    : proj.aiGroupTitle;
                const updatedProj = {
                  ...proj,
                  id: entry.id,
                  ...(nextAiGroupTitle ? { aiGroupTitle: nextAiGroupTitle } : {}),
                  clientInfo: nextClientInfo,
                  data: nextData,
                  updatedAt: nowIso,
                };
                return writeDocJson(
                  `companies/${tenantCompanyId}/projects/${entry.id}`,
                  `companies/${tenantCompanyId}/projects`,
                  entry.id,
                  updatedProj,
                );
              }),
            );
          }

          if (integration!.sendToBitrix24) {
            try {
              const bitrixRes = await upsertBitrix24ContactAndBind({
                companyId: tenantCompanyId,
                compData,
                vkGroupId: integration!.vkGroupId,
                vkPeerId,
                session,
                clientName: cleanName,
                clientPhone: normalizedPhone,
                leadTemperature: cleanTemp,
                preferredCallTime: cleanCallTime,
                clientComment: cleanComment,
              });
              if (bitrixRes.contactId && bitrixRes.contactId !== session.activeBitrixContactId) {
                session = await upsertDialogSession(tenantCompanyId, integration!.vkGroupId, vkPeerId, {
                  activeBitrixContactId: bitrixRes.contactId,
                });
              }
            } catch (b24Err: any) {
              console.error("[MCP] Bitrix24 contact sync failed:", b24Err?.message || b24Err);
            }
          }

          if (args.ready_for_handoff || cleanCallTime) {
            await triggerDialogHandoff({
              companyId: tenantCompanyId,
              vkGroupId: integration!.vkGroupId,
              vkPeerId,
              session,
              compData,
              reason: cleanCallTime
                ? `Клиент согласовал время замера/звонка: ${cleanCallTime}`
                : "Клиент оставил заявку и готов к передаче менеджеру",
              preferredTime: cleanCallTime,
            }).catch((err) => console.error("[VK-BOT] handoff error on save_client_contact:", err));
          }

          // Return strictly buyer-safe confirmation (zero CRM/deal/contact IDs)
          return res.json({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(
                    {
                      saved: true,
                      clientName: session.clientName,
                      clientPhone: session.clientPhone,
                      leadTemperature: formatLeadTempRu(session.leadTemperature),
                      preferredCallTime: session.preferredCallTime,
                    },
                    null,
                    2,
                  ),
                },
              ],
            },
          });
        }

        // 4. handoff_to_manager
        if (toolName === "handoff_to_manager") {
          if (isSandboxCall) {
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: {
                content: [{ type: "text", text: JSON.stringify({ handedOff: true, sandbox: true }) }],
              },
            });
          }
          const vkPeerId = String(args.vk_peer_id || "").trim();
          if (!vkPeerId) {
            return res.json({
              jsonrpc: "2.0",
              id: rpcId,
              result: { isError: true, content: [{ type: "text", text: "Не передан vk_peer_id." }] },
            });
          }
          const session = await getDialogSession(tenantCompanyId, vkPeerId);
          const handoffRes = await triggerDialogHandoff({
            companyId: tenantCompanyId,
            vkGroupId: integration!.vkGroupId,
            vkPeerId,
            session,
            compData,
            reason: args.reason ? String(args.reason).trim() : "Клиент готов к замеру / запросил менеджера",
            preferredTime: args.preferred_time ? String(args.preferred_time).trim() : undefined,
          });
          return res.json({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    handedOff: true,
                    assignedManagerName: handoffRes?.assignedUserName || null,
                    message: "Ответственный менеджер уведомлён и скоро подключится к диалогу.",
                  }),
                },
              ],
            },
          });
        }

        return res.json({
          jsonrpc: "2.0",
          id: rpcId,
          error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
        });
      }

      return res.json({
        jsonrpc: "2.0",
        id: rpcId,
        error: { code: -32601, message: `Method not found: ${method}` },
      });
    } catch (err: any) {
      console.error("[MCP] Error handling request:", err);
      return res.status(500).json({
        jsonrpc: "2.0",
        id: rpcId,
        error: { code: -32603, message: err?.message || "Internal MCP server error" },
      });
    }
  });

  // =========================================================================
  // 3. FOLLOW-UP SCHEDULER (Task 11: runs every 15 minutes)
  // =========================================================================

  async function runFollowUpCycle(): Promise<void> {
    try {
      const { hour: mskHour } = getMoscowDateAndHour();
      const integrations = await listAllIntegrations();
      const nowMs = Date.now();

      for (const integ of integrations) {
        if (!integ.isActive || !integ.followUpEnabled || Number(integ.aiBalanceRub) <= 0 || !integ.vkAccessToken) {
          continue;
        }

        const sessions = await listDialogSessions(integ.companyId, 200);
        for (const sess of sessions) {
          if (sess.isPaused || !sess.lastCalculatedAt || (sess.clientPhone && sess.clientPhone.trim())) {
            continue;
          }
          if (sess.followUpStage >= 2) continue;

          const lastBotMs = sess.lastBotMessageAt ? new Date(sess.lastBotMessageAt).getTime() : 0;
          const lastUserMs = sess.lastUserMessageAt ? new Date(sess.lastUserMessageAt).getTime() : 0;
          const refMs = Math.max(lastBotMs, lastUserMs);
          if (!refMs) continue;
          const silenceHours = (nowMs - refMs) / (1000 * 60 * 60);

          // Stage 0 -> 1: after 2 hours of silence (gentle daytime guard 09:00–21:00 MSK)
          if (sess.followUpStage === 0 && silenceHours >= 2 && mskHour >= 9 && mskHour < 21) {
            const msg1 =
              "Здравствуйте! Удалось посмотреть расчет? Если нужно, могу быстро пересчитать этот же проект в другом материале фасадов или подобрать более бюджетную комплектацию.";
            const sent = await sendTrackedVkMessage({
              companyId: integ.companyId,
              vkGroupId: integ.vkGroupId,
              accessToken: integ.vkAccessToken,
              peerId: sess.vkPeerId,
              text: msg1,
            });
            if (sent.ok) {
              await upsertDialogSession(integ.companyId, integ.vkGroupId, sess.vkPeerId, {
                followUpStage: 1,
                lastBotMessageAt: new Date().toISOString(),
              });
              await saveConversationMessage({
                companyId: integ.companyId,
                vkGroupId: integ.vkGroupId,
                vkPeerId: sess.vkPeerId,
                vkEventId: null,
                role: "assistant",
                content: msg1,
                imageUrl: null,
              });
            }
          }
          // Stage 1 -> 2: after 24 hours of silence, STRICTLY in 10:00–20:00 MSK window
          else if (sess.followUpStage === 1 && silenceHours >= 24 && mskHour >= 10 && mskHour < 20) {
            const magnetPart =
              integ.leadMagnetText && integ.leadMagnetText.trim()
                ? `\n\nТакже делимся полезным материалом для планирования: ${integ.leadMagnetText.trim()}`
                : "";
            const msg2 = `Добрый день! Подскажите, актуален ли еще вопрос по мебели? Можем записать вас на бесплатный замер с образцами материалов — это ни к чему не обязывает, зато вы получите точную финальную смету.${magnetPart}`;

            const sent = await sendTrackedVkMessage({
              companyId: integ.companyId,
              vkGroupId: integ.vkGroupId,
              accessToken: integ.vkAccessToken,
              peerId: sess.vkPeerId,
              text: msg2,
            });
            if (sent.ok) {
              await upsertDialogSession(integ.companyId, integ.vkGroupId, sess.vkPeerId, {
                followUpStage: 2,
                lastBotMessageAt: new Date().toISOString(),
              });
              await saveConversationMessage({
                companyId: integ.companyId,
                vkGroupId: integ.vkGroupId,
                vkPeerId: sess.vkPeerId,
                vkEventId: null,
                role: "assistant",
                content: msg2,
                imageUrl: null,
              });
            }
          }
        }
      }
    } catch (err) {
      console.error("[VK-BOT] Follow-up scheduler error:", err);
    }
  }

  if (!followUpSchedulerStarted) {
    followUpSchedulerStarted = true;
    setInterval(() => {
      runFollowUpCycle().catch(() => {});
    }, 15 * 60 * 1000);
  }

  // =========================================================================
  // 4. CABINET ROUTES (JWT + STRICT COMPANY OWNERSHIP)
  // =========================================================================

  app.get("/api/vk-bot/config", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const companyId = auth.companyId;
      const [integration, pricingBundle] = await Promise.all([
        getIntegrationByCompanyId(companyId),
        loadCompanyPricingContext(companyId),
      ]);

      const alertCfg = await getVkAlertSettings(companyId, integration);
      const publicPricelists = extractPublicPricelists(
        pricingBundle.ctx,
        integration?.defaultPriceProfile || "retail",
        integration?.defaultCalcMethod || "auto",
      );

      const b24 = pricingBundle.compData?.bitrix24 || {};
      const bitrix24Connected = Boolean(b24.webhookUrl || (b24.domain && b24.accessToken));
      const baseAppUrl = String(process.env.APP_URL || "https://mebel-plan.ru").trim().replace(/\/+$/, "");
      const sysAi = await getSystemAiSettings();
      const tariffs = {
        inputRubPer1k: sysAi.aiTariffInputRubPer1k,
        outputRubPer1k: sysAi.aiTariffOutputRubPer1k,
      };
      const bal = integration
        ? Number(integration.aiBalanceRub.toFixed(2))
        : Number(sysAi.welcomeAiBonusRub.toFixed(2));
      const visibleGroupId =
        integration && !integration.vkGroupId.startsWith("pending_") ? integration.vkGroupId : "";
      const alertState =
        !auth.isAdmin
          ? "ok"
          : bal <= 0
            ? "zero"
            : bal < alertCfg.lowBalanceThresholdRub
              ? "low"
              : "ok";

      res.json({
        companyId,
        isSuperAdmin: Boolean(auth.isSuperAdmin),
        isAdmin: Boolean(auth.isAdmin),
        webhookUrl: `${baseAppUrl}/api/vk/webhook`,
        bitrix24Connected,
        tariffs,
        lowBalanceThresholdRub: alertCfg.lowBalanceThresholdRub,
        notifyChannel: alertCfg.notifyChannel,
        hasToppedUp: alertCfg.hasToppedUp,
        lowBalanceAlert: alertState,
        availablePriceProfiles: publicPricelists.priceProfiles,
        availableCalcMethods: publicPricelists.availableCalcMethods,
        config: integration
          ? {
              vkGroupId: visibleGroupId,
              hasAccessToken: Boolean(integration.vkAccessToken),
              vkAccessTokenMasked: maskToken(integration.vkAccessToken),
              vkConfirmationToken: integration.vkConfirmationToken,
              hasSecretKey: Boolean(integration.vkSecretKey),
              vkSecretKeyMasked: maskToken(integration.vkSecretKey),
              defaultPriceProfile: integration.defaultPriceProfile,
              defaultCalcMethod: integration.defaultCalcMethod,
              isActive: integration.isActive,
              sendToBitrix24: integration.sendToBitrix24,
              followUpEnabled: integration.followUpEnabled,
              leadMagnetText: integration.leadMagnetText || "",
              aiBalanceRub: bal,
              totalTokensUsed: integration.totalTokensUsed,
              customPromptNote: integration.customPromptNote || "",
              updatedAt: integration.updatedAt,
            }
          : {
              vkGroupId: "",
              hasAccessToken: false,
              vkAccessTokenMasked: "",
              vkConfirmationToken: "",
              hasSecretKey: false,
              vkSecretKeyMasked: "",
              defaultPriceProfile: "retail",
              defaultCalcMethod: "auto",
              isActive: false,
              sendToBitrix24: false,
              followUpEnabled: false,
              leadMagnetText: "",
              aiBalanceRub: bal,
              totalTokensUsed: 0,
              customPromptNote: "",
            },
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки настроек ИИ-бота" });
    }
  });

  app.get("/api/vk-bot/admin-alert", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      if (!auth.isAdmin) {
        return res.json({ showAlert: false });
      }
      const companyId = auth.companyId;
      const integration = await getIntegrationByCompanyId(companyId);
      if (!integration) {
        return res.json({ showAlert: false });
      }
      const alertCfg = await getVkAlertSettings(companyId, integration);
      const bal = Number(integration.aiBalanceRub.toFixed(2));
      const level = bal <= 0 ? "zero" : bal < alertCfg.lowBalanceThresholdRub ? "low" : "ok";
      const channelAllowsApp = alertCfg.notifyChannel === "app" || alertCfg.notifyChannel === "both";
      res.json({
        showAlert: channelAllowsApp && level !== "ok",
        level,
        balanceRub: bal,
        thresholdRub: alertCfg.lowBalanceThresholdRub,
        notifyChannel: alertCfg.notifyChannel,
      });
    } catch (e: any) {
      res.status(500).json({ showAlert: false });
    }
  });

  app.put("/api/vk-bot/config", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const companyId = auth.companyId;
      const existing = await getIntegrationByCompanyId(companyId);

      // Update admin-only balance notification preferences if supplied
      const hasAlertFields =
        req.body?.lowBalanceThresholdRub !== undefined || req.body?.notifyChannel !== undefined;
      if (hasAlertFields && !auth.isAdmin) {
        return res.status(403).json({
          error: "Настраивать порог уведомлений о балансе может только администратор компании.",
        });
      }

      let savedAlertCfg = await getVkAlertSettings(companyId, existing);
      if (auth.isAdmin && hasAlertFields && savedAlertCfg.hasToppedUp) {
        savedAlertCfg = await saveVkAlertSettings(
          companyId,
          {
            lowBalanceThresholdRub:
              req.body?.lowBalanceThresholdRub !== undefined
                ? Number(req.body.lowBalanceThresholdRub)
                : undefined,
            notifyChannel: req.body?.notifyChannel,
          },
          existing,
        );
      }

      const vkGroupId = String(req.body?.vkGroupId || "").replace(/\D+/g, "");
      if (!vkGroupId) {
        return res.status(400).json({ error: "Укажите числовой ID группы ВКонтакте (vk_group_id)." });
      }

      const incomingAccessToken = String(req.body?.vkAccessToken || "").trim();
      const vkAccessToken = incomingAccessToken || existing?.vkAccessToken || "";
      if (!vkAccessToken) {
        return res.status(400).json({ error: "Укажите токен доступа сообщества ВКонтакте (vk_access_token)." });
      }

      const vkConfirmationToken = String(req.body?.vkConfirmationToken ?? existing?.vkConfirmationToken ?? "").trim();
      if (!vkConfirmationToken) {
        return res.status(400).json({ error: "Укажите строку подтверждения Callback API (vk_confirmation_token)." });
      }

      let vkSecretKey: string | null = existing?.vkSecretKey ?? null;
      if (req.body?.clearSecretKey === true) {
        vkSecretKey = null;
      } else if (typeof req.body?.vkSecretKey === "string" && req.body.vkSecretKey.trim()) {
        vkSecretKey = req.body.vkSecretKey.trim();
      }

      const allowedMethods = new Set(["auto", "area", "sheet", "coefficients"]);
      const defaultCalcMethod = allowedMethods.has(String(req.body?.defaultCalcMethod || ""))
        ? String(req.body.defaultCalcMethod)
        : existing?.defaultCalcMethod || "auto";

      const saved = await upsertIntegration(companyId, {
        vkGroupId,
        vkAccessToken,
        vkConfirmationToken,
        vkSecretKey,
        defaultPriceProfile: String(req.body?.defaultPriceProfile || existing?.defaultPriceProfile || "retail").trim(),
        defaultCalcMethod,
        isActive: Boolean(req.body?.isActive),
        sendToBitrix24: Boolean(req.body?.sendToBitrix24),
        followUpEnabled: Boolean(req.body?.followUpEnabled),
        leadMagnetText:
          typeof req.body?.leadMagnetText === "string"
            ? req.body.leadMagnetText.trim().slice(0, 1500) || null
            : existing?.leadMagnetText ?? null,
        customPromptNote:
          typeof req.body?.customPromptNote === "string"
            ? req.body.customPromptNote.trim().slice(0, 2000) || null
            : existing?.customPromptNote ?? null,
      });

      res.json({
        success: true,
        lowBalanceThresholdRub: savedAlertCfg.lowBalanceThresholdRub,
        notifyChannel: savedAlertCfg.notifyChannel,
        hasToppedUp: savedAlertCfg.hasToppedUp,
        config: {
          vkGroupId: saved.vkGroupId,
          hasAccessToken: Boolean(saved.vkAccessToken),
          vkAccessTokenMasked: maskToken(saved.vkAccessToken),
          vkConfirmationToken: saved.vkConfirmationToken,
          hasSecretKey: Boolean(saved.vkSecretKey),
          vkSecretKeyMasked: maskToken(saved.vkSecretKey),
          defaultPriceProfile: saved.defaultPriceProfile,
          defaultCalcMethod: saved.defaultCalcMethod,
          isActive: saved.isActive,
          sendToBitrix24: saved.sendToBitrix24,
          followUpEnabled: saved.followUpEnabled,
          leadMagnetText: saved.leadMagnetText || "",
          aiBalanceRub: Number(saved.aiBalanceRub.toFixed(2)),
          totalTokensUsed: saved.totalTokensUsed,
          customPromptNote: saved.customPromptNote || "",
          updatedAt: saved.updatedAt,
        },
      });
    } catch (e: any) {
      res.status(400).json({ error: e?.message || "Не удалось сохранить настройки ИИ-бота" });
    }
  });

  app.post("/api/vk-bot/test-vk", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const existing = await getIntegrationByCompanyId(auth.companyId);
      const groupId = String(req.body?.vkGroupId || existing?.vkGroupId || "").replace(/\D+/g, "");
      const accessToken = String(req.body?.vkAccessToken || "").trim() || existing?.vkAccessToken || "";

      if (!groupId || !accessToken) {
        return res.status(400).json({ error: "Укажите ID группы ВК и токен доступа сообщества для проверки." });
      }

      const apiRes = await callVkApi("groups.getById", accessToken, { group_id: groupId });
      if (!apiRes.ok) {
        return res.status(400).json({ ok: false, error: apiRes.error || "Ошибка VK API" });
      }

      const groupObj = apiRes.response?.groups?.[0] || apiRes.response?.[0];
      res.json({
        ok: true,
        groupName: groupObj?.name || `Сообщество #${groupId}`,
        screenName: groupObj?.screen_name || "",
      });
    } catch (e: any) {
      res.status(500).json({ ok: false, error: e?.message || "Ошибка соединения с VK API" });
    }
  });

  // Task 5: Dialogs list & manual pause/resume control
  app.get("/api/vk-bot/dialogs", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const sessions = await listDialogSessions(auth.companyId, 100);
      const handoffStates = await Promise.all(
        sessions.map((s) => getDialogHandoffState(auth.companyId!, s.vkPeerId)),
      );
      res.json({
        dialogs: sessions.map((s, idx) => ({
          vkPeerId: s.vkPeerId,
          vkGroupId: s.vkGroupId,
          vkDialogUrl: s.vkGroupId ? `https://vk.com/gim${s.vkGroupId}?sel=${s.vkPeerId}` : "",
          isPaused: s.isPaused,
          pausedReason: s.pausedReason,
          pausedAt: s.pausedAt,
          clientName: s.clientName,
          clientPhone: s.clientPhone,
          leadTemperature: s.leadTemperature ? formatLeadTempRu(s.leadTemperature) : null,
          preferredCallTime: s.preferredCallTime,
          activeBitrixDealId: s.activeBitrixDealId,
          activeProjectId: s.activeProjectId,
          lastEstimateSummary: s.lastEstimateSummary,
          dailyReplyCount: s.dailyReplyCount,
          followUpStage: s.followUpStage,
          lastUserMessageAt: s.lastUserMessageAt,
          lastBotMessageAt: s.lastBotMessageAt,
          updatedAt: s.updatedAt,
          handoff: handoffStates[idx] || null,
        })),
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки списка диалогов" });
    }
  });

  app.post("/api/vk-bot/dialogs/:peerId/toggle-pause", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const peerId = String(req.params.peerId || "").trim();
      if (!peerId) return res.status(400).json({ error: "Не указан vk_peer_id" });

      const existing = await getDialogSession(auth.companyId, peerId);
      const integration = await getIntegrationByCompanyId(auth.companyId);
      const nextPaused =
        typeof req.body?.isPaused === "boolean" ? req.body.isPaused : !(existing?.isPaused ?? false);

      const resumePatch: Partial<VkDialogSessionRecord> = {};
      if (!nextPaused && existing) {
        // Reset daily anti-spam counter on explicit manual resume so testing/recovery works immediately
        resumePatch.dailyReplyCount = 0;

        // Prevent immediate auto-re-pause on the very next incoming message from an old closed/moved Bitrix24 deal
        if (existing.activeBitrixDealId && integration?.sendToBitrix24) {
          try {
            const { compData } = await loadCompanyPricingContext(auth.companyId);
            const stageCheck = await checkDealStillInInitialStage(auth.companyId, compData, existing);
            if (!stageCheck.isOpen) {
              // Closed/lost/won or deleted deal -> detach so the signed contract is untouched and bot starts fresh
              resumePatch.activeBitrixDealId = null;
              resumePatch.initialDealStageId = null;
              resumePatch.activeProjectId = null;
              resumePatch.activeVariantGroupId = null;
            } else if (stageCheck.currentStage && stageCheck.currentStage !== existing.initialDealStageId) {
              // Open deal moved by manager -> accept its current stage as the new baseline upon manual resume
              resumePatch.initialDealStageId = stageCheck.currentStage;
            }
          } catch (_) {
            // If Bitrix24 check fails transiently, still allow manual resume
          }
        }
      }

      const updated = await upsertDialogSession(
        auth.companyId,
        existing?.vkGroupId || integration?.vkGroupId || "",
        peerId,
        {
          isPaused: nextPaused,
          pausedReason: nextPaused ? "Поставлено на паузу вручную в кабинете" : null,
          pausedAt: nextPaused ? new Date().toISOString() : null,
          ...resumePatch,
        },
      );

      res.json({
        success: true,
        vkPeerId: peerId,
        isPaused: updated.isPaused,
        pausedReason: updated.pausedReason,
        activeBitrixDealId: updated.activeBitrixDealId,
        dailyReplyCount: updated.dailyReplyCount,
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Не удалось изменить статус паузы" });
    }
  });

  // Task 12: Built-in Sandbox Chat ("Протестировать бота прямо здесь")
  app.post("/api/vk-bot/sandbox-chat", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const companyId = auth.companyId;
      const message = String(req.body?.message || "").trim().slice(0, 3000);
      const imageDataUrl = typeof req.body?.imageDataUrl === "string" ? req.body.imageDataUrl.trim() : "";
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];

      if (!message && !imageDataUrl) {
        return res.status(400).json({ error: "Введите сообщение или прикрепите фотографию мебели." });
      }

      const photoUrls: string[] = [];
      if (imageDataUrl) {
        if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(imageDataUrl)) {
          return res.status(400).json({ error: "Поддерживаются только изображения PNG, JPG или WEBP." });
        }
        if (imageDataUrl.length > 7 * 1024 * 1024) {
          return res.status(400).json({ error: "Размер изображения превышает 5 МБ." });
        }
        photoUrls.push(imageDataUrl);
      }

      const cleanHistory = rawHistory
        .slice(-10)
        .filter((h: any) => h && (h.role === "user" || h.role === "assistant") && typeof h.content === "string")
        .map((h: any) => ({ role: h.role as "user" | "assistant", content: h.content.slice(0, 2000) }));

      const integration = await getIntegrationByCompanyId(companyId);

      const aiRes = await invokeTimewebAgent({
        vkGroupIdForTools: `sandbox:${companyId}`,
        vkPeerId: "sandbox_test",
        defaultPriceProfile: integration?.defaultPriceProfile || "retail",
        defaultCalcMethod: integration?.defaultCalcMethod || "auto",
        customPromptNote: integration?.customPromptNote || null,
        leadMagnetText: integration?.leadMagnetText || null,
        history: cleanHistory,
        userText: message,
        photoUrls,
        isSandbox: true,
      });

      if (!aiRes.ok) {
        return res.status(502).json({ error: aiRes.error || "Не удалось получить ответ от ИИ-агента Timeweb." });
      }

      const estimatedCostRub = await computeCostRubAsync(aiRes.promptTokens, aiRes.completionTokens);
      res.json({
        reply: aiRes.replyText || "Не удалось сформировать ответ. Попробуйте уточнить размеры изделия.",
        usage: {
          promptTokens: aiRes.promptTokens,
          completionTokens: aiRes.completionTokens,
          totalTokens: aiRes.totalTokens,
        },
        estimatedCostRub,
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка тестового чата" });
    }
  });

  app.get("/api/vk-bot/usage", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const now = new Date();
      const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
      const month = String(req.query.month || defaultMonth);
      const data = await getUsageLogsForMonth(auth.companyId, month);
      res.json({ month, ...data });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки журнала расходов" });
    }
  });

  app.post("/api/vk-bot/topup-request", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const amountRub = Math.round(Number(req.body?.amountRub || 0));
      if (!Number.isFinite(amountRub) || amountRub < 100 || amountRub > 500000) {
        return res.status(400).json({ error: "Укажите сумму пополнения от 100 до 500 000 ₽." });
      }
      const contact = String(req.body?.contact || auth.email || "").trim().slice(0, 200);
      const reqId = `topup_req_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

      await writeDocJson(`vk_bot_topup_requests/${reqId}`, "vk_bot_topup_requests", reqId, {
        id: reqId,
        companyId: auth.companyId,
        requestedByEmail: auth.email || "",
        contact,
        amountRub,
        status: "pending",
        createdAt: new Date().toISOString(),
      });

      res.json({
        success: true,
        requestId: reqId,
        message: `Заявка на пополнение ИИ-баланса на ${amountRub.toLocaleString("ru-RU")} ₽ принята. Администратор свяжется с вами для выставления счета и зачисления средств.`,
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Не удалось создать заявку на пополнение" });
    }
  });

  app.post("/api/vk-bot/topup", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      if (!auth.isSuperAdmin) {
        return res.status(403).json({ error: "Прямое начисление баланса доступно только суперадминистратору." });
      }
      const targetCompanyId = String(req.body?.companyId || auth.companyId || "").trim();
      const amountRub = Number(req.body?.amountRub || 0);
      const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 300) : "";

      if (!targetCompanyId) {
        return res.status(400).json({ error: "Укажите companyId для пополнения." });
      }
      if (!Number.isFinite(amountRub) || amountRub <= 0 || amountRub > 1000000) {
        return res.status(400).json({ error: "Укажите корректную сумму пополнения (от 1 до 1 000 000 ₽)." });
      }

      const updated = await topUpBalanceAtomic(targetCompanyId, amountRub, auth.email || "superadmin", note);
      res.json({
        success: true,
        companyId: targetCompanyId,
        aiBalanceRub: Number(updated.aiBalanceRub.toFixed(2)),
      });
    } catch (e: any) {
      res.status(400).json({ error: e?.message || "Ошибка пополнения баланса" });
    }
  });

  // Full conversation history for "История чата" modal in Projects ("Расчеты ИИ" tab)
  app.get("/api/vk-bot/dialogs/:peerId/messages", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const peerId = String(req.params.peerId || "").trim();
      if (!peerId) {
        return res.status(400).json({ error: "Не указан vkPeerId" });
      }
      const [messages, session, integration] = await Promise.all([
        getRecentHistory(auth.companyId, peerId, 200),
        getDialogSession(auth.companyId, peerId),
        getIntegrationByCompanyId(auth.companyId),
      ]);
      const vkGroupId =
        session?.vkGroupId ||
        (integration && !integration.vkGroupId.startsWith("pending_") ? integration.vkGroupId : "");
      res.json({
        messages: messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          imageUrl: m.imageUrl,
          createdAt: m.createdAt,
        })),
        dialog: {
          vkPeerId: peerId,
          vkGroupId,
          vkDialogUrl: vkGroupId ? `https://vk.com/gim${vkGroupId}?sel=${peerId}` : "",
          clientName: session?.clientName || null,
          clientPhone: session?.clientPhone || null,
          leadTemperature: session?.leadTemperature ? formatLeadTempRu(session.leadTemperature) : null,
          isPaused: Boolean(session?.isPaused),
        },
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки истории чата" });
    }
  });

  // Promote AI project group (all variants in variantGroupId) to regular manual Projects
  app.post("/api/vk-bot/projects/promote", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const companyId =
        auth.isSuperAdmin && typeof req.body?.companyId === "string" && req.body.companyId.trim()
          ? req.body.companyId.trim()
          : auth.companyId;
      const variantGroupId =
        typeof req.body?.variantGroupId === "string" ? req.body.variantGroupId.trim() : "";
      const projectIds: string[] = Array.isArray(req.body?.projectIds)
        ? req.body.projectIds.map((id: any) => String(id || "").trim()).filter(Boolean)
        : [];

      if (!variantGroupId && projectIds.length === 0) {
        return res.status(400).json({ error: "Укажите variantGroupId или projectIds для переноса." });
      }

      const allProjs = await readCollectionDocs(`companies/${companyId}/projects`);
      const idSet = new Set(projectIds);
      const matching = allProjs.filter((entry) => {
        const proj = entry.data || {};
        return (
          entry &&
          entry.id &&
          ((variantGroupId && proj.variantGroupId === variantGroupId) || idSet.has(String(entry.id)))
        );
      });

      const nowIso = new Date().toISOString();
      const updatedIds: string[] = [];
      await Promise.all(
        matching.map((entry) => {
          const proj = entry.data || {};
          updatedIds.push(String(entry.id));
          const updatedDoc = {
            ...proj,
            id: String(entry.id),
            source: "manual",
            data: proj.data ? { ...proj.data, source: "manual" } : proj.data,
            promotedFromAiAt: nowIso,
            updatedAt: nowIso,
          };
          return writeDocJson(
            `companies/${companyId}/projects/${entry.id}`,
            `companies/${companyId}/projects`,
            String(entry.id),
            updatedDoc,
          );
        }),
      );

      res.json({ success: true, updatedIds });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Не удалось перенести расчет в Проекты" });
    }
  });

  // SuperAdmin: global AI tariffs & welcome bonus settings
  app.get("/api/admin/vk-bot/settings", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      if (!auth.isSuperAdmin) {
        return res.status(403).json({ error: "Доступ только для суперадминистратора." });
      }
      const settings = await getSystemAiSettings(true);
      res.json({ settings });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки настроек тарифов ИИ" });
    }
  });

  app.put("/api/admin/vk-bot/settings", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      if (!auth.isSuperAdmin) {
        return res.status(403).json({ error: "Доступ только для суперадминистратора." });
      }
      const aiTariffInputRubPer1k = Number(req.body?.aiTariffInputRubPer1k);
      const aiTariffOutputRubPer1k = Number(req.body?.aiTariffOutputRubPer1k);
      const welcomeAiBonusRub = Number(req.body?.welcomeAiBonusRub);

      if (
        !Number.isFinite(aiTariffInputRubPer1k) ||
        aiTariffInputRubPer1k < 0 ||
        !Number.isFinite(aiTariffOutputRubPer1k) ||
        aiTariffOutputRubPer1k < 0 ||
        !Number.isFinite(welcomeAiBonusRub) ||
        welcomeAiBonusRub < 0
      ) {
        return res.status(400).json({ error: "Укажите корректные неотрицательные числовые значения." });
      }

      const settings = await saveSystemAiSettings({
        aiTariffInputRubPer1k,
        aiTariffOutputRubPer1k,
        welcomeAiBonusRub,
        updatedBy: auth.email || "superadmin",
      });
      res.json({ success: true, settings });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка сохранения настроек тарифов ИИ" });
    }
  });

  // SuperAdmin: AI balances across all companies
  app.get("/api/admin/vk-bot/balances", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      if (!auth.isSuperAdmin) {
        return res.status(403).json({ error: "Доступ только для суперадминистратора." });
      }
      const integrations = await listAllIntegrations();
      const balances: Record<
        string,
        {
          aiBalanceRub: number;
          totalTokensUsed: number;
          isActive: boolean;
          vkGroupId: string;
        }
      > = {};
      for (const item of integrations) {
        balances[item.companyId] = {
          aiBalanceRub: Number(item.aiBalanceRub.toFixed(2)),
          totalTokensUsed: item.totalTokensUsed,
          isActive: item.isActive,
          vkGroupId: item.vkGroupId.startsWith("pending_") ? "" : item.vkGroupId,
        };
      }
      res.json({ balances });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки ИИ-балансов компаний" });
    }
  });

  // =========================================================================
  // --- Manager Handoff Queue, Bitrix24 Notifications & Escalation Worker ---
  // =========================================================================
  const HANDOFF_CFG_COL = "vk_bot_handoff_configs";
  const handoffSessionCol = (companyId: string) => `vk_bot_handoff_sessions_${companyId}`;

  interface HandoffManagerItem {
    bitrixUserId: string;
    name: string;
  }

  interface HandoffConfig {
    enabled: boolean;
    queue: HandoffManagerItem[];
    timeoutMinutes: number;
    handoffStageId: string;
  }

  interface HandoffSessionState {
    vkPeerId: string;
    status: "none" | "waiting" | "accepted";
    queueIndex: number;
    assignedUserId: string | null;
    assignedUserName: string | null;
    startedAt: string | null;
    lastNotifiedAt: string | null;
    acceptedAt: string | null;
    acceptedByName: string | null;
    reason: string | null;
    preferredTime: string | null;
  }

  async function getHandoffConfig(companyId: string): Promise<HandoffConfig> {
    const raw = await readDocJson(`${HANDOFF_CFG_COL}/${companyId}`);
    return {
      enabled: Boolean(raw?.enabled),
      queue: Array.isArray(raw?.queue)
        ? raw.queue
            .filter((q: any) => q && String(q.bitrixUserId || "").trim())
            .map((q: any) => ({
              bitrixUserId: String(q.bitrixUserId).trim(),
              name: String(q.name || `Пользователь #${q.bitrixUserId}`).trim(),
            }))
        : [],
      timeoutMinutes: Math.max(5, Math.min(1440, Math.round(Number(raw?.timeoutMinutes) || 60))),
      handoffStageId: typeof raw?.handoffStageId === "string" ? raw.handoffStageId.trim() : "",
    };
  }

  async function saveHandoffConfig(companyId: string, cfg: HandoffConfig): Promise<void> {
    await writeDocJson(`${HANDOFF_CFG_COL}/${companyId}`, HANDOFF_CFG_COL, companyId, cfg);
  }

  async function getDialogHandoffState(companyId: string, vkPeerId: string): Promise<HandoffSessionState | null> {
    const col = handoffSessionCol(companyId);
    const raw = await readDocJson(`${col}/${vkPeerId}`);
    if (!raw || !raw.status) return null;
    return raw as HandoffSessionState;
  }

  async function saveDialogHandoffState(companyId: string, state: HandoffSessionState): Promise<void> {
    const col = handoffSessionCol(companyId);
    await writeDocJson(`${col}/${state.vkPeerId}`, col, state.vkPeerId, state);
  }

  async function notifyBitrixManagerForHandoff(params: {
    companyId: string;
    compData: any;
    vkGroupId: string;
    vkPeerId: string;
    session: VkDialogSessionRecord | null;
    manager: HandoffManagerItem | null;
    reason: string;
    preferredTime?: string;
    handoffStageId?: string;
    isEscalation?: boolean;
    prevManagerName?: string | null;
  }): Promise<void> {
    const {
      companyId,
      compData,
      vkGroupId,
      vkPeerId,
      session,
      manager,
      reason,
      preferredTime,
      handoffStageId,
      isEscalation,
      prevManagerName,
    } = params;

    const dealId = session?.activeBitrixDealId || null;
    const vkDialogUrl = vkGroupId ? `https://vk.com/gim${vkGroupId}?sel=${vkPeerId}` : "";
    const clientLabel = session?.clientName || `Покупатель ВК #${vkPeerId}`;

    const lines = [
      isEscalation
        ? `⏰ Эскалация диалога ВК (${prevManagerName || "предыдущий менеджер"} не принял за установленное время):`
        : `🔥 Бот ИИ передал диалог менеджеру:`,
      `Клиент: ${clientLabel}${session?.clientPhone ? ` · ${session.clientPhone}` : ""}`,
      `Причина: ${reason}`,
      ...(preferredTime ? [`Удобное время: ${preferredTime}`] : []),
      ...(session?.lastEstimateSummary ? [`Расчёт: ${session.lastEstimateSummary}`] : []),
      ...(dealId ? [`Сделка Б24: #${dealId}`] : []),
      ...(vkDialogUrl ? [`Чат ВК: ${vkDialogUrl}`] : []),
    ];
    const message = lines.join("\n");

    try {
      const transport = await resolveBitrixPortalTransport(companyId, compData);
      if (!transport.hasTransport) return;

      if (dealId) {
        const updateFields: Record<string, any> = {};
        if (manager?.bitrixUserId) updateFields.ASSIGNED_BY_ID = Number(manager.bitrixUserId) || manager.bitrixUserId;
        if (!isEscalation && handoffStageId) updateFields.STAGE_ID = handoffStageId;
        if (Object.keys(updateFields).length > 0) {
          await transport.callMethod("crm.deal.update", { id: dealId, fields: updateFields }).catch(() => {});
        }

        await addDealTimelineComment(companyId, compData, dealId, message);

        // Create a CRM To-Do activity so it stands out in the deal card
        const deadlineIso = new Date(Date.now() + 30 * 60_000).toISOString();
        await transport
          .callMethod("crm.activity.todo.add", {
            ownerTypeId: 2, // Deal
            ownerId: Number(dealId) || dealId,
            title: isEscalation
              ? `СРОЧНО (эскалация): связаться с ${clientLabel}`
              : `Вывести на замер: ${clientLabel}`,
            description: message,
            deadline: deadlineIso,
            ...(manager?.bitrixUserId ? { responsibleId: Number(manager.bitrixUserId) || manager.bitrixUserId } : {}),
          })
          .catch(() => {});
      }

      if (manager?.bitrixUserId) {
        await transport
          .callMethod("im.notify.personal.add", {
            USER_ID: Number(manager.bitrixUserId) || manager.bitrixUserId,
            MESSAGE: message,
            TAG: `MEBELPLAN_HANDOFF_${vkPeerId}`,
          })
          .catch(() => {});
      }
    } catch (err: any) {
      console.error("[VK-BOT] notifyBitrixManagerForHandoff error:", err?.message || err);
    }
  }

  async function triggerDialogHandoff(params: {
    companyId: string;
    vkGroupId: string;
    vkPeerId: string;
    session: VkDialogSessionRecord | null;
    compData: any;
    reason: string;
    preferredTime?: string;
  }): Promise<HandoffSessionState | null> {
    const { companyId, vkGroupId, vkPeerId, session, compData, reason, preferredTime } = params;
    const cfg = await getHandoffConfig(companyId);
    const existingState = await getDialogHandoffState(companyId, vkPeerId);

    const firstManager = cfg.enabled && cfg.queue.length > 0 ? cfg.queue[0] : null;
    const nowIso = new Date().toISOString();

    // Pause bot cleanly so it doesn't talk over the manager
    await upsertDialogSession(companyId, vkGroupId, vkPeerId, {
      isPaused: true,
      pausedReason: firstManager
        ? `Передано менеджеру: ${firstManager.name} (ожидает принятия)`
        : `Передано менеджеру: ${reason}`,
      pausedAt: nowIso,
      ...(preferredTime ? { preferredCallTime: preferredTime } : {}),
    });

    const nextState: HandoffSessionState = {
      vkPeerId,
      status: firstManager ? "waiting" : "accepted",
      queueIndex: 0,
      assignedUserId: firstManager?.bitrixUserId || null,
      assignedUserName: firstManager?.name || null,
      startedAt: existingState?.status === "waiting" && existingState.startedAt ? existingState.startedAt : nowIso,
      lastNotifiedAt: nowIso,
      acceptedAt: firstManager ? null : nowIso,
      acceptedByName: null,
      reason,
      preferredTime: preferredTime || existingState?.preferredTime || session?.preferredCallTime || null,
    };
    await saveDialogHandoffState(companyId, nextState);

    await notifyBitrixManagerForHandoff({
      companyId,
      compData,
      vkGroupId,
      vkPeerId,
      session,
      manager: firstManager,
      reason,
      preferredTime,
      handoffStageId: cfg.handoffStageId || undefined,
    });

    return nextState;
  }

  // Background escalation timer (every 60s): move unaccepted handoffs to next manager in queue after timeoutMinutes
  setInterval(async () => {
    try {
      const integrations = await listAllIntegrations();
      const nowMs = Date.now();
      for (const integ of integrations) {
        if (!integ.isActive || !integ.sendToBitrix24) continue;
        const cfg = await getHandoffConfig(integ.companyId);
        if (!cfg.enabled || cfg.queue.length < 2) continue;

        const col = handoffSessionCol(integ.companyId);
        const docs = await readCollectionDocs(col);
        for (const entry of docs) {
          const st = entry.data as HandoffSessionState | null;
          if (!st || st.status !== "waiting" || !st.lastNotifiedAt) continue;
          const elapsedMs = nowMs - new Date(st.lastNotifiedAt).getTime();
          if (elapsedMs < cfg.timeoutMinutes * 60_000) continue;

          const nextIdx = st.queueIndex + 1;
          if (nextIdx >= cfg.queue.length) continue; // Already notified last manager in queue

          const nextManager = cfg.queue[nextIdx];
          const prevName = st.assignedUserName;
          const session = await getDialogSession(integ.companyId, st.vkPeerId);
          // Skip if manager already resumed bot or manually paused
          if (!session || !session.isPaused) continue;

          const { compData } = await loadCompanyPricingContext(integ.companyId);
          const nowIso = new Date().toISOString();
          const escalated: HandoffSessionState = {
            ...st,
            queueIndex: nextIdx,
            assignedUserId: nextManager.bitrixUserId,
            assignedUserName: nextManager.name,
            lastNotifiedAt: nowIso,
          };
          await saveDialogHandoffState(integ.companyId, escalated);
          await upsertDialogSession(integ.companyId, integ.vkGroupId, st.vkPeerId, {
            pausedReason: `Эскалация — передано менеджеру: ${nextManager.name} (ожидает принятия)`,
          });
          await notifyBitrixManagerForHandoff({
            companyId: integ.companyId,
            compData,
            vkGroupId: integ.vkGroupId,
            vkPeerId: st.vkPeerId,
            session,
            manager: nextManager,
            reason: st.reason || "Ожидает ответа менеджера",
            preferredTime: st.preferredTime || undefined,
            isEscalation: true,
            prevManagerName: prevName,
          });
          console.log(`[VK-BOT] Handoff escalated peer=${st.vkPeerId}: ${prevName} -> ${nextManager.name}`);
        }
      }
    } catch (err) {
      console.error("[VK-BOT] Handoff escalation worker error:", err);
    }
  }, 60_000);

  // Handoff queue config endpoints
  app.get("/api/vk-bot/handoff-config", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const companyId =
        auth.isSuperAdmin && typeof req.query.companyId === "string" && req.query.companyId.trim()
          ? req.query.companyId.trim()
          : auth.companyId;
      const config = await getHandoffConfig(companyId);
      res.json({ config });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки настроек очереди" });
    }
  });

  app.post("/api/vk-bot/handoff-config", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const companyId =
        auth.isSuperAdmin && typeof req.body?.companyId === "string" && req.body.companyId.trim()
          ? req.body.companyId.trim()
          : auth.companyId;
      const nextCfg: HandoffConfig = {
        enabled: Boolean(req.body?.enabled),
        queue: Array.isArray(req.body?.queue)
          ? req.body.queue
              .filter((q: any) => q && String(q.bitrixUserId || "").trim())
              .map((q: any) => ({
                bitrixUserId: String(q.bitrixUserId).trim(),
                name: String(q.name || `Пользователь #${q.bitrixUserId}`).trim(),
              }))
          : [],
        timeoutMinutes: Math.max(5, Math.min(1440, Math.round(Number(req.body?.timeoutMinutes) || 60))),
        handoffStageId: typeof req.body?.handoffStageId === "string" ? req.body.handoffStageId.trim() : "",
      };
      await saveHandoffConfig(companyId, nextCfg);
      res.json({ success: true, config: nextCfg });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка сохранения настроек очереди" });
    }
  });

  app.get("/api/vk-bot/bitrix-users", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const { compData } = await loadCompanyPricingContext(auth.companyId);
      const transport = await resolveBitrixPortalTransport(auth.companyId, compData);
      if (!transport.hasTransport) {
        return res.status(400).json({ error: "Битрикс24 не подключён в настройках компании." });
      }
      const resp = await transport.callMethod("user.get", { ACTIVE: true });
      if (!resp.ok || !Array.isArray(resp.result)) {
        return res.status(400).json({ error: resp.error || "Не удалось загрузить сотрудников из Битрикс24." });
      }
      const users = resp.result.map((u: any) => ({
        bitrixUserId: String(u.ID),
        name: [u.NAME, u.LAST_NAME].filter(Boolean).join(" ").trim() || u.EMAIL || `ID ${u.ID}`,
      }));
      res.json({ users });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка получения списка сотрудников Битрикс24" });
    }
  });

  app.get("/api/vk-bot/bitrix-stages", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const { compData } = await loadCompanyPricingContext(auth.companyId);
      const transport = await resolveBitrixPortalTransport(auth.companyId, compData);
      if (!transport.hasTransport) {
        return res.status(400).json({ error: "Битрикс24 не подключён в настройках компании." });
      }
      const resp = await transport.callMethod("crm.dealcategory.stage.list", { id: 0 });
      if (!resp.ok || !Array.isArray(resp.result)) {
        return res.status(400).json({ error: resp.error || "Не удалось загрузить стадии сделок." });
      }
      res.json({
        stages: resp.result.map((s: any) => ({
          stageId: String(s.STATUS_ID),
          name: String(s.NAME || s.STATUS_ID),
        })),
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки стадий Битрикс24" });
    }
  });

  app.post("/api/vk-bot/dialogs/:peerId/accept-handoff", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const peerId = String(req.params.peerId || "").trim();
      if (!peerId) return res.status(400).json({ error: "Не указан vk_peer_id" });
      const existing = await getDialogHandoffState(auth.companyId, peerId);
      const integration = await getIntegrationByCompanyId(auth.companyId);
      const nowIso = new Date().toISOString();
      const acceptedBy = req.body?.managerName || auth.email || "Менеджер";
      const updatedState: HandoffSessionState = {
        vkPeerId: peerId,
        status: "accepted",
        queueIndex: existing?.queueIndex ?? 0,
        assignedUserId: existing?.assignedUserId || null,
        assignedUserName: existing?.assignedUserName || String(acceptedBy),
        startedAt: existing?.startedAt || nowIso,
        lastNotifiedAt: existing?.lastNotifiedAt || nowIso,
        acceptedAt: nowIso,
        acceptedByName: String(acceptedBy),
        reason: existing?.reason || null,
        preferredTime: existing?.preferredTime || null,
      };
      await saveDialogHandoffState(auth.companyId, updatedState);
      await upsertDialogSession(auth.companyId, integration?.vkGroupId || "", peerId, {
        isPaused: true,
        pausedReason: `Диалог принят менеджером (${acceptedBy})`,
        pausedAt: nowIso,
      });
      res.json({ success: true, handoff: updatedState });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка принятия диалога" });
    }
  });

  // Direct manager reply to VK buyer right from Mebel-Plan (works without Bitrix24 Open Lines!)
  app.post("/api/vk-bot/dialogs/:peerId/send-reply", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const peerId = String(req.params.peerId || "").trim();
      const text = String(req.body?.text || "").trim();
      if (!peerId || !text) {
        return res.status(400).json({ error: "Укажите получателя и текст сообщения." });
      }
      const integration = await getIntegrationByCompanyId(auth.companyId);
      if (!integration?.vkAccessToken || !integration?.vkGroupId) {
        return res.status(400).json({ error: "ВКонтакте не подключён." });
      }
      const sent = await sendTrackedVkMessage({
        companyId: auth.companyId,
        vkGroupId: integration.vkGroupId,
        accessToken: integration.vkAccessToken,
        peerId,
        text,
      });
      if (!sent.ok) {
        return res.status(400).json({ error: sent.error || "Не удалось отправить сообщение в ВК" });
      }
      await saveConversationMessage({
        companyId: auth.companyId,
        vkGroupId: integration.vkGroupId,
        vkPeerId: peerId,
        vkEventId: null,
        role: "assistant",
        content: `[Менеджер] ${text}`,
        imageUrl: null,
      });
      await upsertDialogSession(auth.companyId, integration.vkGroupId, peerId, {
        isPaused: true,
        pausedReason: `Диалог ведёт менеджер (${auth.email || "кабинет"})`,
        pausedAt: new Date().toISOString(),
      });
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка отправки сообщения в ВК" });
    }
  });

  // =========================================================================
  // 5. CALCULATION TEMPLATE ENDPOINTS & DELAYED ESTIMATE WORKER
  // =========================================================================

  app.get("/api/vk-bot/calc-template", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const companyId =
        auth.isSuperAdmin && typeof req.query.companyId === "string" && req.query.companyId.trim()
          ? req.query.companyId.trim()
          : auth.companyId;

      const { ctx, compData, generalDoc } = await loadCompanyPricingContext(companyId);
      const catalogProducts = await loadCompanyCatalogProducts(companyId, compData, ctx.production);
      const template = ctx.botTemplate || getDefaultBotCalcTemplate();
      const publicPricelists = extractPublicPricelists(ctx, "retail", "auto");

      // Extract clean unique LDSP decor names from company prices
      const ldspSet = new Set<string>();
      for (const [k, rawV] of Object.entries(ctx.prices || {})) {
        const v = Number(rawV);
        if (!Number.isFinite(v) || v < 700 || v > 60000) continue;
        const lk = k.toLowerCase();
        if (
          lk.startsWith("manual_") ||
          lk.startsWith("edgeprice_") ||
          lk.includes("хдф") ||
          lk.includes("hdf") ||
          lk.includes("двп") ||
          lk.includes("распил") ||
          lk.includes("обработка") ||
          lk.includes("радиус") ||
          lk.includes("кромк") ||
          lk.includes("столешниц")
        ) {
          continue;
        }
        const parts = k.split("|");
        const lastPart = parts[parts.length - 1]?.trim() || "";
        const base = /^\d{1,2}$/.test(lastPart) && parts.length >= 2 ? parts.slice(0, -1).join("|") : k;
        const clean = base.replace(/\|+/g, " ").replace(/\s+/g, " ").trim();
        if (clean.length >= 3) ldspSet.add(clean);
      }

      const activeCatalog = catalogProducts.filter((p) => {
        if (!p || p.isDeleted || p.archived) return false;
        const pr = Number(p.price) || Number(p.purchasePrice) || Number(p.sellingPrice) || Number(p.retailPrice) || 0;
        const hasVarPr = Array.isArray(p.variations) && p.variations.some((v: any) => (Number(v?.price) || Number(v?.purchasePrice) || 0) > 0);
        return pr > 0 || hasVarPr;
      });

      const pickOptions = (
        keywords: string[],
        exclude: string[],
        cats: string[],
      ) =>
        activeCatalog
          .filter((p) => {
            const catLow = String(p.category || "").toLowerCase().replace(/ё/g, "е");
            const hay = `${p.name || ""} ${p.category || ""} ${p.subcategory || ""} ${p.brand || ""}`
              .toLowerCase()
              .replace(/ё/g, "е");
            if (exclude.some((ex) => hay.includes(ex))) return false;
            const catHit = cats.some((c) => catLow.includes(c));
            const kwHit = keywords.some((k) => hay.includes(k));
            return catHit || kwHit;
          })
          .slice(0, 120)
          .map((p) => ({
            id: String(p.id),
            name: String(p.name || ""),
            category: String(p.category || ""),
            price: Number(p.price) || Number(p.purchasePrice) || Number(p.sellingPrice) || 0,
          }));

      const catalogGroups = {
        hinges: pickOptions(["петля", "петли"], ["вешал", "ручк", "заглуш", "огранич", "демпфер"], ["петл"]),
        drawerSlides: pickOptions(
          ["направляющ", "тандем", "tandem", "legrabox", "ящик", "скрытого", "шариков", "телескоп"],
          ["вешал", "купе", "заглушк", "держатель"],
          ["выдвиж"],
        ),
        handles: pickOptions(
          ["ручка", "ручки", "gola", "гола", "скоб", "кнопк"],
          ["крючок", "вешал", "заглуш", "соединит", "push", "толкат", "магнит", "адаптер", "поводок", "демпфер"],
          ["ручк", "лицевая фурнитура"],
        ),
        countertops: pickOptions(
          ["столешниц", "постформинг", "слотекс", "скиф", "кедр", "компакт"],
          ["стеновая", "стеновой", "фартук", "вырез", "стык", "планк", "плинтус", "кромк", "заглуш"],
          ["столешниц"],
        ),
        dryers: pickOptions(
          ["сушил", "посудосуш", "сушк"],
          ["поддон для", "держатель", "вставка"],
          ["сушил", "посудосуш"],
        ),
        supports: pickOptions(
          ["опора", "ножк"],
          ["цокол", "клипса", "заглуш", "угол", "барн", "столешниц", "v-образ", "подстоль"],
          ["опор"],
        ),
        plinths: pickOptions(
          ["цоколь", "цокольный"],
          ["угол", "углов", "соединен", "стык", "заглуш", "клипса", "опора", "ножк"],
          ["цокол"],
        ),
        plinthCorners: activeCatalog
          .filter((p) => {
            const hay = `${p.name || ""} ${p.category || ""}`.toLowerCase().replace(/ё/g, "е");
            return hay.includes("цокол") && (hay.includes("угол") || hay.includes("соедин"));
          })
          .map((p) => ({
            id: String(p.id),
            name: String(p.name || ""),
            category: String(p.category || ""),
            price: Number(p.price) || Number(p.purchasePrice) || 0,
          })),
        lifts: pickOptions(
          ["подъем", "подъём", "газлифт", "aventos", "авентос", "лифт"],
          ["выдвиж", "бутылоч"],
          ["подъем", "подъём"],
        ),
      };

      res.json({
        template,
        options: {
          ldspDecors: Array.from(ldspSet).sort((a, b) => a.localeCompare(b, "ru")),
          facadeTypes: publicPricelists.facadeTypes,
          catalogGroups,
          specificationSummary: {
            contractSumIncludes: ctx.contractSumIncludes,
            assemblyPercentage: Number(generalDoc?.assemblyPercentage || 0),
            minAssemblyPrice: Number(generalDoc?.minAssemblyPrice || 0),
            deliveryBasePrice: Number(generalDoc?.deliveryTariffs?.basePrice || 0),
          },
        },
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки шаблона расчёта ИИ-бота" });
    }
  });

  app.post("/api/vk-bot/calc-template", async (req, res) => {
    try {
      const auth = await resolveAuthenticatedUser(req);
      if (!auth.ok || !auth.companyId) {
        return res.status(auth.status || 401).json({ error: auth.error || "Требуется авторизация" });
      }
      const companyId =
        auth.isSuperAdmin && typeof req.body?.companyId === "string" && req.body.companyId.trim()
          ? req.body.companyId.trim()
          : auth.companyId;
      const incoming = (req.body?.template && typeof req.body.template === "object"
        ? req.body.template
        : req.body) as VkBotCalcTemplateConfig;
      const saved = await saveBotCalcTemplate(companyId, incoming);
      res.json({ success: true, template: saved });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка сохранения шаблона расчёта ИИ-бота" });
    }
  });

  // Background delayed estimate worker (every 10s)
  if (!delayedEstimateWorkerStarted) {
    delayedEstimateWorkerStarted = true;
    setInterval(async () => {
      try {
        // Cleanup stale activeTurnResults (> 10 min)
        const nowMs = Date.now();
        for (const [k, v] of activeTurnResults.entries()) {
          if (nowMs - v.createdAt > 10 * 60_000) activeTurnResults.delete(k);
        }

        const jobs = await readCollectionDocs(DELAYED_EST_COL);
        for (const entry of jobs) {
          const job = entry?.data as DelayedEstimateJob | null;
          if (!job || !job.sendAt || !job.companyId || !job.vkPeerId) continue;
          if (new Date(job.sendAt).getTime() > nowMs) continue;

          // Delete job immediately to avoid double-sends across ticks
          await localStore.deleteDoc?.(`${DELAYED_EST_COL}/${job.id}`);
          if (isPostgresAvailable()) {
            try {
              await dbQueryWithRetry(() =>
                prisma.dbDocument.deleteMany({ where: { path: `${DELAYED_EST_COL}/${job.id}` } }),
              );
            } catch (_) {}
          }

          const fresh = await getIntegrationByCompanyId(job.companyId);
          if (!fresh || !fresh.isActive || !fresh.vkAccessToken || Number(fresh.aiBalanceRub) <= 0) continue;

          const session = await getDialogSession(job.companyId, job.vkPeerId);
          if (session?.isPaused) {
            console.log(`[VK-BOT] Canceled delayed estimate because dialog is paused: ${job.companyId}:${job.vkPeerId}`);
            continue;
          }

          const attachments: string[] = [];
          if (job.sendPdfKp && job.estimate) {
            try {
              const { compData, generalDoc } = await loadCompanyPricingContext(job.companyId);
              const pdfBuf = generateKpPdfBuffer({
                companyName: job.companyName || compData?.name || "Мебельная компания",
                generalDoc: generalDoc || {},
                compData: compData || {},
                clientName: job.clientName || session?.clientName || undefined,
                estimate: job.estimate,
                primaryVariantDoc: job.primaryVariantDoc,
              });
              const docAtt = await uploadVkDocumentAttachment(
                fresh.vkAccessToken,
                job.vkPeerId,
                pdfBuf,
                `КП_${(job.estimate.furnitureLabel || "Мебель").replace(/[^a-zA-Zа-яА-Я0-9_-]/g, "_")}.pdf`,
              );
              if (docAtt) attachments.push(docAtt);
            } catch (pdfErr: any) {
              console.warn("[VK-BOT] Delayed PDF KP generation failed:", pdfErr?.message || pdfErr);
            }
          }

          const sent = await sendTrackedVkMessage({
            companyId: job.companyId,
            vkGroupId: fresh.vkGroupId,
            accessToken: fresh.vkAccessToken,
            peerId: job.vkPeerId,
            text: job.replyText,
            attachments,
          });
          if (sent.ok) {
            await saveConversationMessage({
              companyId: job.companyId,
              vkGroupId: fresh.vkGroupId,
              vkPeerId: job.vkPeerId,
              vkEventId: null,
              role: "assistant",
              content: attachments.length > 0 ? `${job.replyText}\n[Прикреплено PDF КП]` : job.replyText,
              imageUrl: null,
            });
            await upsertDialogSession(job.companyId, fresh.vkGroupId, job.vkPeerId, {
              lastBotMessageAt: new Date().toISOString(),
            });
            if (fresh.sendToBitrix24 && job.dealId) {
              const { compData } = await loadCompanyPricingContext(job.companyId);
              await addDealTimelineComment(
                job.companyId,
                compData,
                job.dealId,
                `⏱ Отложенный расчёт отправлен покупателю в ВК:\n${job.replyText}`,
              );
            }
          }
        }
      } catch (err) {
        console.error("[VK-BOT] Delayed estimate worker error:", err);
      }
    }, 10_000);
  }

  return {
    topUpBalanceAtomic: async (companyId: string, amountRub: number, adminEmail: string, note?: string) => {
      const updated = await topUpBalanceAtomic(companyId, amountRub, adminEmail, note);
      return {
        companyId: updated.companyId,
        aiBalanceRub: Number(updated.aiBalanceRub.toFixed(2)),
      };
    },
  };
}
