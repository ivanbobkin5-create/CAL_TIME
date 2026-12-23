import type express from "express";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import {
  extractPublicPricelists,
  calculateParametricFurniture,
  type CompanyPricingContext,
  type ParametricFurnitureRequest,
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
  aiBalanceRub: number;
  totalTokensUsed: number;
  customPromptNote: string | null;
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

// ---------------------------------------------------------------------------
// SECURITY & HELPER UTILITIES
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

function parseTariffs(): { inputRubPer1k: number; outputRubPer1k: number } {
  const inputRaw = Number(process.env.AI_TARIFF_INPUT_RUB_PER_1K);
  const outputRaw = Number(process.env.AI_TARIFF_OUTPUT_RUB_PER_1K);
  return {
    inputRubPer1k: Number.isFinite(inputRaw) && inputRaw >= 0 ? inputRaw : 0.45,
    outputRubPer1k: Number.isFinite(outputRaw) && outputRaw >= 0 ? outputRaw : 1.8,
  };
}

function computeCostRub(promptTokens: number, completionTokens: number): number {
  const { inputRubPer1k, outputRubPer1k } = parseTariffs();
  const cost = (Math.max(0, promptTokens) / 1000) * inputRubPer1k + (Math.max(0, completionTokens) / 1000) * outputRubPer1k;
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
    aiBalanceRub: Number(row.aiBalanceRub ?? 0),
    totalTokensUsed: Number(row.totalTokensUsed ?? 0),
    customPromptNote: row.customPromptNote ? String(row.customPromptNote) : null,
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

function extractBestPhotoUrls(attachments: any[]): string[] {
  if (!Array.isArray(attachments)) return [];
  const urls: string[] = [];
  for (const att of attachments) {
    if (att?.type !== "photo" || !att.photo) continue;
    let bestUrl = "";
    if (Array.isArray(att.photo.sizes) && att.photo.sizes.length > 0) {
      const sorted = [...att.photo.sizes].sort(
        (a: any, b: any) => (Number(b.width) || 0) * (Number(b.height) || 0) - (Number(a.width) || 0) * (Number(a.height) || 0),
      );
      bestUrl = String(sorted[0]?.url || sorted[0]?.src || "");
    }
    if (!bestUrl && att.photo.orig_photo?.url) {
      bestUrl = String(att.photo.orig_photo.url);
    }
    if (bestUrl && /^https?:\/\//i.test(bestUrl)) {
      urls.push(bestUrl);
    }
    if (urls.length >= 3) break;
  }
  return urls;
}

function splitLongVkMessage(text: string, maxLen = 3900): string[] {
  const clean = String(text || "").trim();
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

async function sendVkMessage(accessToken: string, peerId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const apiVersion = String(process.env.VK_API_VERSION || "5.199").trim();
  const chunks = splitLongVkMessage(text);
  for (const chunk of chunks) {
    const randomId = crypto.randomInt(1, 2147483647);
    const params = new URLSearchParams({
      peer_id: String(peerId),
      random_id: String(randomId),
      message: chunk,
      access_token: accessToken,
      v: apiVersion,
    });
    const resp = await fetch("https://api.vk.com/method/messages.send", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
      signal: AbortSignal.timeout(10000),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok || data.error) {
      return { ok: false, error: data.error?.error_msg || `VK HTTP ${resp.status}` };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// MAIN REGISTRATION FUNCTION
// ---------------------------------------------------------------------------

export function registerVkAiManagerRoutes(app: express.Application, deps: VkAiManagerDeps): void {
  const {
    prisma,
    localStore,
    isPostgresAvailable,
    dbQueryWithRetry,
    jwtSecret,
    superAdminEmails,
    resolveBitrixPortalTransport,
  } = deps;

  // In-memory dedupe set for ultra-fast VK callback retry filtering (complements DB unique vkEventId)
  const recentVkEvents = new Map<string, number>();
  const markEventProcessedInMemory = (eventKey: string): boolean => {
    const now = Date.now();
    // Prune entries older than 10 minutes
    if (recentVkEvents.size > 2000) {
      for (const [k, ts] of recentVkEvents.entries()) {
        if (now - ts > 10 * 60 * 1000) recentVkEvents.delete(k);
      }
    }
    if (recentVkEvents.has(eventKey)) return false;
    recentVkEvents.set(eventKey, now);
    return true;
  };

  // --- Helper: Read any DbDocument from Prisma or localStore ---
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
    if (isPostgresAvailable()) {
      try {
        await dbQueryWithRetry(() =>
          prisma.dbDocument.upsert({
            where: { path: docPath },
            create: { path: docPath, collection, docId, data: str },
            update: { data: str },
          }),
        );
      } catch (e: any) {
        console.warn(`[VK-BOT] writeDocJson PG fallback for ${docPath}:`, e?.message || e);
      }
    }
  }

  // --- Data Layer for VkBotIntegration / UsageLog / Messages (PG primary + localStore fallback) ---
  const LOCAL_INT_COL = "vk_bot_integrations";
  const LOCAL_LOG_COL = "vk_bot_usage_logs";
  const LOCAL_MSG_COL = "vk_bot_messages";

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
      customPromptNote: string | null;
    },
  ): Promise<VkIntegrationRecord> {
    const existing = await getIntegrationByCompanyId(companyId);

    // Check unique vkGroupId conflict with another company
    const ownerOfGroup = await getIntegrationByGroupId(payload.vkGroupId);
    if (ownerOfGroup && ownerOfGroup.companyId !== companyId) {
      throw new Error("Эта группа ВКонтакте уже подключена к другой компании в Мебель План.");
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
              customPromptNote: payload.customPromptNote,
              aiBalanceRub: existing?.aiBalanceRub ?? 0,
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
      aiBalanceRub: existing?.aiBalanceRub ?? 0,
      totalTokensUsed: existing?.totalTokensUsed ?? 0,
      customPromptNote: payload.customPromptNote,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(record), false, true);
    localStore.flushNow?.();
    return record;
  }

  async function deductBalanceAndLogUsage(params: {
    companyId: string;
    vkGroupId: string;
    vkPeerId: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costRub: number;
    model: string | null;
  }): Promise<{ newBalanceRub: number }> {
    const { companyId, vkGroupId, vkPeerId, promptTokens, completionTokens, totalTokens, costRub, model } = params;
    const safeCost = Math.max(0, Number(costRub) || 0);
    const safeTotal = Math.max(0, Math.round(totalTokens || promptTokens + completionTokens));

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
        localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(norm), false, false);
        return { newBalanceRub: norm.aiBalanceRub };
      } catch (e: any) {
        console.warn("[VK-BOT] PG atomic deduct fallback to localStore:", e?.message || e);
      }
    }

    const existing = await getIntegrationByCompanyId(companyId);
    const newBalance = Number(((existing?.aiBalanceRub ?? 0) - safeCost).toFixed(4));
    if (existing) {
      const updated: VkIntegrationRecord = {
        ...existing,
        aiBalanceRub: newBalance,
        totalTokensUsed: (existing.totalTokensUsed || 0) + safeTotal,
        updatedAt: new Date().toISOString(),
      };
      localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(updated), false, true);
    }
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
    localStore.setDoc(`${LOCAL_LOG_COL}/${companyId}/${logId}`, `${LOCAL_LOG_COL}/${companyId}`, logId, JSON.stringify(logEntry), false, true);
    localStore.flushNow?.();
    return { newBalanceRub: newBalance };
  }

  async function topUpBalanceAtomic(companyId: string, amountRub: number, adminEmail: string, note?: string): Promise<VkIntegrationRecord> {
    const existing = await getIntegrationByCompanyId(companyId);
    if (!existing) {
      throw new Error("Сначала сохраните настройки интеграции ВКонтакте для этой компании.");
    }
    const cleanAmount = Number(amountRub.toFixed(2));
    let updatedRec: VkIntegrationRecord | null = null;

    if (isPostgresAvailable() && prisma.vkBotIntegration) {
      try {
        const updated = await dbQueryWithRetry(() =>
          prisma.vkBotIntegration.update({
            where: { companyId },
            data: { aiBalanceRub: { increment: cleanAmount } },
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
        updatedAt: new Date().toISOString(),
      };
      localStore.setDoc(`${LOCAL_INT_COL}/${companyId}`, LOCAL_INT_COL, companyId, JSON.stringify(updatedRec), false, true);
      localStore.flushNow?.();
    }

    // Record audit entry in company topup history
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
        return rows
          .reverse()
          .map((r) => ({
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

  async function saveConversationMessage(msg: Omit<VkMessageRecord, "id" | "createdAt">): Promise<{ duplicate: boolean }> {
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

  // --- Helper: Strictly load a single tenant's pricing context by companyId ---
  async function loadCompanyPricingContext(companyId: string): Promise<{ ctx: CompanyPricingContext; compData: any }> {
    const [compData, generalDoc, prodDoc, pricesDoc] = await Promise.all([
      readDocJson(`companies/${companyId}`),
      readDocJson(`companies/${companyId}/settings/general`),
      readDocJson(`companies/${companyId}/settings/production`),
      readDocJson(`companies/${companyId}/settings/prices`),
    ]);

    const ctx: CompanyPricingContext = {
      companyId,
      companyName: compData?.name || generalDoc?.companyInfo?.name || "Мебельная компания",
      companyType: compData?.type || "Мебельное производство",
      general: generalDoc || {},
      production: prodDoc || {},
      prices: pricesDoc?.prices || {},
      edgePrices: pricesDoc?.edgePrices || {},
    };
    return { ctx, compData: compData || {} };
  }

  // --- Helper: Verify JWT and resolve user's authorized companyId ---
  async function resolveAuthenticatedUser(req: express.Request): Promise<{
    ok: boolean;
    status?: number;
    error?: string;
    uid?: string;
    email?: string;
    isSuperAdmin?: boolean;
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
      (email && superAdminEmails.has(email)) || decoded?.role === "superadmin" || Boolean(decoded?.isRoot);

    const requestedCompanyId = String(req.query.companyId || req.body?.companyId || "").trim();

    // Resolve user's bound companyId
    let userCompanyId = "";
    if (uid) {
      const userProfile = await readDocJson(`users/${uid}`);
      if (userProfile?.companyId) userCompanyId = String(userProfile.companyId);
    }
    if (!userCompanyId && email) {
      const allCompanies = localStore.getCollection("companies") || [];
      for (const compDoc of allCompanies) {
        try {
          const comp = typeof compDoc.data === "string" ? JSON.parse(compDoc.data) : compDoc.data;
          const cid = String(comp?.id || compDoc.docId || "");
          if (comp?.ownerEmail && String(comp.ownerEmail).toLowerCase().trim() === email) {
            userCompanyId = cid;
            break;
          }
          const emps = localStore.getCollection(`companies/${cid}/employees`) || [];
          for (const empDoc of emps) {
            const emp = typeof empDoc.data === "string" ? JSON.parse(empDoc.data) : empDoc.data;
            if (emp?.email && String(emp.email).toLowerCase().trim() === email) {
              userCompanyId = cid;
              break;
            }
          }
          if (userCompanyId) break;
        } catch (_) {}
      }
    }

    if (isSuperAdmin) {
      return {
        ok: true,
        uid,
        email,
        isSuperAdmin: true,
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
      companyId: userCompanyId,
    };
  }

  // --- Helper: Create Contact + Deal in Bitrix24 strictly for this company ---
  async function createBitrix24LeadAndDeal(params: {
    companyId: string;
    compData: any;
    vkGroupId: string;
    vkPeerId?: string;
    clientName?: string;
    clientPhone?: string;
    clientComment?: string;
    estimate: ReturnType<typeof calculateParametricFurniture>;
  }): Promise<{ created: boolean; dealId?: string; contactId?: string; error?: string }> {
    const { companyId, compData, vkGroupId, vkPeerId, clientName, clientPhone, clientComment, estimate } = params;
    const transport = await resolveBitrixPortalTransport(companyId, compData);
    if (!transport.hasTransport) {
      return { created: false, error: "Битрикс24 не подключен у этой компании" };
    }

    let contactId: string | undefined;
    const cleanName = String(clientName || "").trim();
    const cleanPhone = String(clientPhone || "").trim();

    if (cleanName || cleanPhone) {
      const contactFields: Record<string, any> = {
        NAME: cleanName || "Клиент из ВКонтакте",
        SOURCE_ID: "WEB",
        COMMENTS: vkPeerId ? `Диалог ВК: https://vk.com/gim${vkGroupId}?sel=${vkPeerId}` : `Заявка из группы ВК #${vkGroupId}`,
      };
      if (cleanPhone) {
        contactFields.PHONE = [{ VALUE: cleanPhone, VALUE_TYPE: "MOBILE" }];
      }
      const contactRes = await transport.callMethod("crm.contact.add", { fields: contactFields });
      if (contactRes.ok && contactRes.result) {
        contactId = String(contactRes.result);
      }
    }

    const vkLink = vkPeerId ? `https://vk.com/gim${vkGroupId}?sel=${vkPeerId}` : `https://vk.com/club${vkGroupId}`;
    const breakdownLines = estimate.breakdown
      .map((b) => `• ${b.title} (${b.spec}): ${b.clientPriceRub.toLocaleString("ru-RU")} ₽`)
      .join("\n");

    const commentsParts = [
      `🤖 Заявка от ИИ-менеджера ВКонтакте`,
      `Изделие: ${estimate.furnitureLabel}`,
      `Габариты: ${estimate.dimensionsSummary}`,
      `Ориентировочная стоимость: ${estimate.totalClientPriceRub.toLocaleString("ru-RU")} ₽ (диапазон ${estimate.priceRangeMinRub.toLocaleString("ru-RU")} – ${estimate.priceRangeMaxRub.toLocaleString("ru-RU")} ₽)`,
      ``,
      `Смета:`,
      breakdownLines,
      ``,
      ...(cleanName ? [`Клиент: ${cleanName}`] : []),
      ...(cleanPhone ? [`Телефон: ${cleanPhone}`] : []),
      ...(clientComment ? [`Комментарий: ${clientComment}`] : []),
      `Ссылка на диалог ВК: ${vkLink}`,
    ];

    const dealFields: Record<string, any> = {
      TITLE: `ВК (ИИ): ${estimate.furnitureLabel} (${estimate.dimensionsSummary})${cleanName ? ` — ${cleanName}` : ""}`,
      OPPORTUNITY: estimate.totalClientPriceRub,
      CURRENCY_ID: "RUB",
      COMMENTS: commentsParts.join("\n"),
      ...(contactId ? { CONTACT_ID: contactId } : {}),
      ...(compData?.bitrix24?.categoryId ? { CATEGORY_ID: String(compData.bitrix24.categoryId) } : {}),
      ...(compData?.bitrix24?.stageId ? { STAGE_ID: String(compData.bitrix24.stageId) } : {}),
    };

    const dealRes = await transport.callMethod("crm.deal.add", { fields: dealFields });
    if (!dealRes.ok) {
      return { created: false, contactId, error: String(dealRes.error || "Ошибка создания сделки в Битрикс24") };
    }
    return { created: true, dealId: String(dealRes.result || ""), contactId };
  }

  // =========================================================================
  // 1. UNIFIED VK CALLBACK API WEBHOOK: POST /api/vk/webhook
  // =========================================================================

  async function processVkMessageAsync(integration: VkIntegrationRecord, body: any): Promise<void> {
    const msg = body?.object?.message || body?.object;
    if (!msg) return;

    const fromId = Number(msg.from_id || 0);
    const peerId = String(msg.peer_id || msg.from_id || "");
    if (!peerId || msg.out === 1 || fromId < 0 || String(Math.abs(fromId)) === integration.vkGroupId) {
      return;
    }

    // Deduplicate VK callback retries
    const rawEventId = String(body.event_id || msg.id || `${peerId}_${msg.date || Date.now()}`);
    const eventKey = `${integration.vkGroupId}:${rawEventId}`;
    if (!markEventProcessedInMemory(eventKey)) {
      return;
    }

    // Re-fetch fresh integration state to verify live balance & active flag
    const fresh = await getIntegrationByCompanyId(integration.companyId);
    if (!fresh || !fresh.isActive) {
      console.log(`[VK-BOT] Skipped message for company=${integration.companyId} (bot inactive)`);
      return;
    }
    if (Number(fresh.aiBalanceRub) <= 0) {
      console.log(`[VK-BOT] Skipped message for company=${integration.companyId} (aiBalanceRub=${fresh.aiBalanceRub} <= 0)`);
      return;
    }

    const userText = String(msg.text || "").trim();
    const photoUrls = extractBestPhotoUrls(msg.attachments || []);
    if (!userText && photoUrls.length === 0) {
      return;
    }

    // Load recent conversation history (last 9 messages) BEFORE persisting current turn
    const history = await getRecentHistory(fresh.companyId, peerId, 9);

    // Save incoming user turn with unique vkEventId (guards against multi-instance / restart duplicates)
    const savedUser = await saveConversationMessage({
      companyId: fresh.companyId,
      vkGroupId: fresh.vkGroupId,
      vkPeerId: peerId,
      vkEventId: eventKey,
      role: "user",
      content: userText || "[Фотография от клиента]",
      imageUrl: photoUrls[0] || null,
    });
    if (savedUser.duplicate) {
      return;
    }

    const timewebUrl = getTimewebCompletionsUrl();
    const timewebApiKey = String(process.env.TIMEWEB_API_KEY || "").trim();
    const timewebModel = String(process.env.TIMEWEB_MODEL || "default").trim();
    if (!timewebUrl || !timewebApiKey) {
      console.error("[VK-BOT] TIMEWEB_OPENAI_URL or TIMEWEB_API_KEY is not configured.");
      return;
    }

    // Build guaranteed runtime system context containing vk_group_id, vk_peer_id, and company's customPromptNote
    const systemContextLines = [
      `КОНТЕКСТ ТЕКУЩЕГО ДИАЛОГА ВКОНТАКТЕ (ОБЯЗАТЕЛЬНО ИСПОЛЬЗОВАТЬ В MCP-ИНСТРУМЕНТАХ):`,
      `- vk_group_id: "${fresh.vkGroupId}" (передавай это точное значение в каждый вызов get_pricelists и calculate_furniture!)`,
      `- vk_peer_id: "${peerId}" (передавай в calculate_furniture для привязки ссылки на диалог ВК в Битрикс24)`,
      `- default_price_profile: "${fresh.defaultPriceProfile}"`,
      `- default_calc_method: "${fresh.defaultCalcMethod}"`,
    ];
    if (fresh.customPromptNote && fresh.customPromptNote.trim()) {
      systemContextLines.push(``, `ДОПОЛНИТЕЛЬНЫЕ УСЛОВИЯ ЭТОЙ КОМПАНИИ:`, fresh.customPromptNote.trim());
    }

    const messages: any[] = [
      { role: "system", content: systemContextLines.join("\n") },
    ];

    for (const h of history) {
      messages.push({
        role: h.role,
        content: h.content,
      });
    }

    if (photoUrls.length > 0) {
      const contentParts: any[] = [
        {
          type: "text",
          text: userText || "Клиент прислал фото мебели. Проанализируй изображение, уточни недостающие размеры/материалы или сделай расчет.",
        },
        ...photoUrls.map((url) => ({
          type: "image_url",
          image_url: { url },
        })),
      ];
      messages.push({ role: "user", content: contentParts });
    } else {
      messages.push({ role: "user", content: userText });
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
      console.error(`[VK-BOT] Timeweb API error (${aiResp.status}):`, JSON.stringify(aiJson).slice(0, 500));
      return;
    }

    // Extract text reply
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

    // Billing: read usage tokens and atomically deduct RUB cost
    const usage = aiJson?.usage || {};
    const promptTokens = Math.max(0, Number(usage.prompt_tokens || 0));
    const completionTokens = Math.max(0, Number(usage.completion_tokens || 0));
    const totalTokens = Math.max(0, Number(usage.total_tokens || promptTokens + completionTokens));
    const costRub = computeCostRub(promptTokens, completionTokens);

    await deductBalanceAndLogUsage({
      companyId: fresh.companyId,
      vkGroupId: fresh.vkGroupId,
      vkPeerId: peerId,
      promptTokens,
      completionTokens,
      totalTokens,
      costRub,
      model: String(aiJson?.model || timewebModel || ""),
    });

    if (!replyText) {
      console.warn(`[VK-BOT] Empty assistant reply from Timeweb for company=${fresh.companyId}, peer=${peerId}`);
      return;
    }

    // Persist assistant reply
    await saveConversationMessage({
      companyId: fresh.companyId,
      vkGroupId: fresh.vkGroupId,
      vkPeerId: peerId,
      vkEventId: null,
      role: "assistant",
      content: replyText,
      imageUrl: null,
    });

    // Send reply to VK
    const vkRes = await sendVkMessage(fresh.vkAccessToken, peerId, replyText);
    if (!vkRes.ok) {
      console.error(`[VK-BOT] Failed to send VK reply (company=${fresh.companyId}, peer=${peerId}):`, vkRes.error);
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

      // Optional Callback API secret key validation
      if (integration.vkSecretKey) {
        const providedSecret = String(body.secret || "");
        if (!safeCompareSecret(providedSecret, integration.vkSecretKey)) {
          return res.status(403).type("text/plain").send("invalid secret");
        }
      }

      if (eventType === "confirmation") {
        return res.status(200).type("text/plain").send(integration.vkConfirmationToken || "");
      }

      // Always respond "ok" immediately so VK never retries on long AI calls
      res.status(200).type("text/plain").send("ok");

      if (eventType === "message_new") {
        setImmediate(() => {
          processVkMessageAsync(integration, body).catch((err) => {
            console.error("[VK-BOT] Async message_new processing error:", err);
          });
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
            description: "Числовой ID группы ВКонтакте из системного контекста диалога.",
          },
        },
        required: ["vk_group_id"],
      },
    },
    {
      name: "calculate_furniture",
      description:
        "Выполняет точный расчет клиентской стоимости мебели по прайсам и формулам компании — владельца группы ВКонтакте (через ядро калькулятора Мебель План). При включенной интеграции с Битрикс24 и наличии контакта/запроса автоматически создает Контакт и Сделку со сметой и ссылкой на диалог ВК.",
      inputSchema: {
        type: "object",
        properties: {
          vk_group_id: {
            type: "string",
            description: "Числовой ID группы ВКонтакте из системного контекста диалога.",
          },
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
            description: "Тип мебели (kitchen — кухня, wardrobe_sliding — шкаф-купе, wardrobe_swing — распашной шкаф, dresser — комод, tv_stand — ТВ-тумба, hallway — прихожая, bathroom_vanity — тумба в ванную, custom — другое).",
          },
          width_mm: { type: "number", description: "Ширина изделия или длина основной стены кухни в миллиметрах (например 2400)." },
          height_mm: { type: "number", description: "Высота изделия в миллиметрах (например 2400 для шкафа или 2160/2500 для кухни)." },
          depth_mm: { type: "number", description: "Глубина изделия в миллиметрах (например 600)." },
          layout_shape: {
            type: "string",
            enum: ["straight", "l_shaped", "u_shaped"],
            description: "Форма кухни: прямая (straight), угловая (l_shaped), П-образная (u_shaped).",
          },
          second_wall_mm: { type: "number", description: "Длина второй стены для угловой/П-образной кухни в мм." },
          third_wall_mm: { type: "number", description: "Длина третьей стены для П-образной кухни в мм." },
          upper_cabinets: { type: "boolean", description: "Есть ли верхние шкафы (для кухни, по умолчанию true)." },
          anthresole: { type: "boolean", description: "Есть ли антресольный ряд до потолка." },
          carcass_brand: { type: "string", description: "Бренд ЛДСП корпуса (например Egger, Lamarty, Kronospan)." },
          carcass_thickness_mm: { type: "number", description: "Толщина ЛДСП корпуса (16, 18, 22, 25)." },
          facade_type: { type: "string", description: "Тип фасада: ЛДСП, Пленка, Эмаль, Пластик, AGT." },
          facade_category: { type: "string", description: "Категория фасада из прайса компании (если применимо)." },
          facade_milling: { type: "string", description: "Фрезеровка фасада (если применимо)." },
          facade_thickness_mm: { type: "number", description: "Толщина фасада в мм (обычно 16, 18 или 19)." },
          drawers_count: { type: "number", description: "Количество выдвижных ящиков." },
          sections_count: { type: "number", description: "Количество секций (для шкафа/комода)." },
          has_countertop: { type: "boolean", description: "Включать ли столешницу в расчет." },
          countertop_type: {
            type: "string",
            enum: ["laminated", "compact", "stone"],
            description: "Тип столешницы: laminated (пластик 38 мм), compact (компакт-плита), stone (искусственный камень).",
          },
          hardware_tier: {
            type: "string",
            enum: ["standard", "comfort", "premium"],
            description: "Уровень фурнитуры: standard (базовая), comfort (с доводчиками), premium (Blum/Hettich).",
          },
          include_assembly: { type: "boolean", description: "Включать ли сборку и монтаж (по умолчанию true)." },
          price_profile: { type: "string", description: "ID прайс-профиля (если не указан — используется профиль компании по умолчанию)." },
          calc_method: {
            type: "string",
            enum: ["auto", "area", "sheet", "coefficients"],
            description: "Метод расчета (если не указан — используется метод компании по умолчанию).",
          },
          client_name: { type: "string", description: "Имя покупателя (если он представился) для передачи в Битрикс24." },
          client_phone: { type: "string", description: "Телефон покупателя (если он оставил номер) для создания контакта в Битрикс24." },
          vk_peer_id: { type: "string", description: "ID диалога ВК (vk_peer_id из системного контекста) для ссылки в Битрикс24." },
          client_comment: { type: "string", description: "Дополнительные пожелания клиента (цвет, сроки, адрес замера)." },
        },
        required: ["vk_group_id", "furniture_type", "width_mm"],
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
      version: "1.0.0",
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
            serverInfo: { name: "mebel-plan-mcp", version: "1.0.0" },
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
        const vkGroupId = String(args.vk_group_id || "").replace(/\D+/g, "");

        if (!vkGroupId) {
          return res.json({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              isError: true,
              content: [{ type: "text", text: "Ошибка: не передан обязательный параметр vk_group_id." }],
            },
          });
        }

        // STRICT TENANT ISOLATION: companyId is resolved EXCLUSIVELY on the server from vk_group_id
        const integration = await getIntegrationByGroupId(vkGroupId);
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

        const tenantCompanyId = integration.companyId;
        const { ctx, compData } = await loadCompanyPricingContext(tenantCompanyId);

        if (toolName === "get_pricelists") {
          const publicPricelists = extractPublicPricelists(
            ctx,
            integration.defaultPriceProfile,
            integration.defaultCalcMethod,
          );
          return res.json({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(publicPricelists, null, 2),
                },
              ],
            },
          });
        }

        if (toolName === "calculate_furniture") {
          const calcRequest: ParametricFurnitureRequest = {
            furniture_type: args.furniture_type || "custom",
            width_mm: Number(args.width_mm) || 2000,
            height_mm: args.height_mm !== undefined ? Number(args.height_mm) : undefined,
            depth_mm: args.depth_mm !== undefined ? Number(args.depth_mm) : undefined,
            layout_shape: args.layout_shape,
            second_wall_mm: args.second_wall_mm !== undefined ? Number(args.second_wall_mm) : undefined,
            third_wall_mm: args.third_wall_mm !== undefined ? Number(args.third_wall_mm) : undefined,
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
            price_profile: args.price_profile || integration.defaultPriceProfile,
            calc_method: args.calc_method || integration.defaultCalcMethod,
          };

          const estimate = calculateParametricFurniture(
            ctx,
            calcRequest,
            integration.defaultPriceProfile,
            integration.defaultCalcMethod,
          );

          let bitrixResult: { created: boolean; dealId?: string; contactId?: string; error?: string } | null = null;
          if (integration.sendToBitrix24) {
            try {
              bitrixResult = await createBitrix24LeadAndDeal({
                companyId: tenantCompanyId,
                compData,
                vkGroupId: integration.vkGroupId,
                vkPeerId: args.vk_peer_id ? String(args.vk_peer_id) : undefined,
                clientName: args.client_name ? String(args.client_name) : undefined,
                clientPhone: args.client_phone ? String(args.client_phone) : undefined,
                clientComment: args.client_comment ? String(args.client_comment) : undefined,
                estimate,
              });
            } catch (b24Err: any) {
              bitrixResult = { created: false, error: b24Err?.message || String(b24Err) };
            }
          }

          return res.json({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(
                    {
                      estimate,
                      bitrix24: bitrixResult,
                    },
                    null,
                    2,
                  ),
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
  // 3. CABINET ROUTES (JWT + STRICT COMPANY OWNERSHIP)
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

      const publicPricelists = extractPublicPricelists(
        pricingBundle.ctx,
        integration?.defaultPriceProfile || "retail",
        integration?.defaultCalcMethod || "auto",
      );

      const b24 = pricingBundle.compData?.bitrix24 || {};
      const bitrix24Connected = Boolean(b24.webhookUrl || (b24.domain && b24.accessToken));
      const baseAppUrl = String(process.env.APP_URL || "https://mebel-plan.ru").trim().replace(/\/+$/, "");
      const tariffs = parseTariffs();

      res.json({
        companyId,
        isSuperAdmin: Boolean(auth.isSuperAdmin),
        webhookUrl: `${baseAppUrl}/api/vk/webhook`,
        bitrix24Connected,
        tariffs,
        availablePriceProfiles: publicPricelists.priceProfiles,
        availableCalcMethods: publicPricelists.availableCalcMethods,
        config: integration
          ? {
              vkGroupId: integration.vkGroupId,
              hasAccessToken: Boolean(integration.vkAccessToken),
              vkAccessTokenMasked: maskToken(integration.vkAccessToken),
              vkConfirmationToken: integration.vkConfirmationToken,
              hasSecretKey: Boolean(integration.vkSecretKey),
              vkSecretKeyMasked: maskToken(integration.vkSecretKey),
              defaultPriceProfile: integration.defaultPriceProfile,
              defaultCalcMethod: integration.defaultCalcMethod,
              isActive: integration.isActive,
              sendToBitrix24: integration.sendToBitrix24,
              aiBalanceRub: Number(integration.aiBalanceRub.toFixed(2)),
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
              aiBalanceRub: 0,
              totalTokensUsed: 0,
              customPromptNote: "",
            },
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Ошибка загрузки настроек ИИ-бота" });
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
        customPromptNote:
          typeof req.body?.customPromptNote === "string"
            ? req.body.customPromptNote.trim().slice(0, 2000) || null
            : existing?.customPromptNote ?? null,
      });

      res.json({
        success: true,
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

      const apiVersion = String(process.env.VK_API_VERSION || "5.199").trim();
      const params = new URLSearchParams({
        group_id: groupId,
        access_token: accessToken,
        v: apiVersion,
      });
      const resp = await fetch(`https://api.vk.com/method/groups.getById?${params.toString()}`, {
        method: "GET",
        signal: AbortSignal.timeout(8000),
      });
      const json: any = await resp.json().catch(() => ({}));
      if (!resp.ok || json.error) {
        return res.status(400).json({
          ok: false,
          error: json.error?.error_msg || `Ошибка VK API (HTTP ${resp.status})`,
        });
      }

      const groupObj = json.response?.groups?.[0] || json.response?.[0];
      res.json({
        ok: true,
        groupName: groupObj?.name || `Сообщество #${groupId}`,
        screenName: groupObj?.screen_name || "",
      });
    } catch (e: any) {
      res.status(500).json({ ok: false, error: e?.message || "Ошибка соединения с VK API" });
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

  // Company request for balance top-up (ready for future acquiring integration)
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

      await writeDocJson(
        `vk_bot_topup_requests/${reqId}`,
        "vk_bot_topup_requests",
        reqId,
        {
          id: reqId,
          companyId: auth.companyId,
          requestedByEmail: auth.email || "",
          contact,
          amountRub,
          status: "pending",
          createdAt: new Date().toISOString(),
        },
      );

      res.json({
        success: true,
        requestId: reqId,
        message: `Заявка на пополнение ИИ-баланса на ${amountRub.toLocaleString("ru-RU")} ₽ принята. Администратор свяжется с вами для выставления счета и зачисления средств.`,
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Не удалось создать заявку на пополнение" });
    }
  });

  // Protected SuperAdmin-only direct balance top-up endpoint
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
}
