import express from "express";
import crypto from "crypto";
import jwt from "jsonwebtoken";

export type FeatureIdeaStatus = "new" | "in_progress" | "implemented" | "declined";

export interface FeatureIdeaRecord {
  id: string;
  title: string;
  description: string;
  screenshots: string[];
  authorUid: string;
  authorName: string;
  authorEmail?: string;
  authorPhoto?: string;
  companyId: string;
  companyName: string;
  status: FeatureIdeaStatus;
  votes: Record<string, "up" | "down">;
  adminComment?: string;
  rewardAmountRub?: number | null;
  rewardCreditedAt?: string | null;
  rewardCompanyId?: string | null;
  rewardCompanyName?: string | null;
  implementedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FeatureIdeasSettings {
  autoRewardOnImplement: boolean;
  rewardAmountRub: number;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  uid: string;
  name: string;
  photoUrl: string;
  companyId: string;
  companyName: string;
  ideasCount: number;
  implementedCount: number;
  votesUpFromOthers: number;
  votesDownFromOthers: number;
  score: number;
  totalRewardRub: number;
  isCurrentUser?: boolean;
}

export interface FeatureIdeasDeps {
  prisma: any;
  localStore: any;
  isPostgresAvailable: () => boolean;
  dbQueryWithRetry: <T>(fn: () => Promise<T>) => Promise<T>;
  jwtSecret: string;
  superAdminEmails: Set<string>;
  topUpCompanyAiBalance: (
    companyId: string,
    amountRub: number,
    adminEmail: string,
    note?: string,
  ) => Promise<{ companyId: string; aiBalanceRub: number }>;
  invalidateCache?: (path?: string) => void;
}

const IDEAS_COLLECTION = "system_feature_ideas";
const IDEAS_SETTINGS_PATH = "system/feature_ideas_settings";
const IDEAS_SETTINGS_COL = "system";
const IDEAS_SETTINGS_DOC_ID = "feature_ideas_settings";

const DEFAULT_SETTINGS: FeatureIdeasSettings = {
  autoRewardOnImplement: true,
  rewardAmountRub: 500,
  updatedAt: null,
  updatedBy: null,
};

function isSafeImageSrc(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) {
    return s.length <= 3 * 1024 * 1024;
  }
  try {
    const parsed = new URL(s);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeStatus(raw: unknown): FeatureIdeaStatus {
  const s = String(raw || "").trim();
  if (s === "in_progress" || s === "implemented" || s === "declined") return s;
  return "new";
}

export function registerFeatureIdeasRoutes(app: express.Application, deps: FeatureIdeasDeps): void {
  const {
    prisma,
    localStore,
    isPostgresAvailable,
    dbQueryWithRetry,
    jwtSecret,
    superAdminEmails,
    topUpCompanyAiBalance,
    invalidateCache,
  } = deps;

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
        console.warn(`[IDEAS] writeDocJson PG fallback for ${docPath}:`, e?.message || e);
        localStore.setDoc(docPath, collection, docId, str, false, true);
      }
    }
  }

  async function deleteDocJson(docPath: string): Promise<void> {
    localStore.deleteDoc(docPath);
    if (typeof invalidateCache === "function") {
      try {
        invalidateCache(docPath);
      } catch (_) {}
    }
    if (isPostgresAvailable()) {
      try {
        await dbQueryWithRetry(() => prisma.dbDocument.deleteMany({ where: { path: docPath } }));
      } catch (_) {}
    }
  }

  async function readCollectionDocs(collectionPath: string): Promise<Array<{ id: string; path: string; data: any }>> {
    const merged = new Map<string, { id: string; path: string; data: any }>();

    try {
      const localDocs = localStore.getCollection(collectionPath) || [];
      for (const d of localDocs) {
        try {
          const parsed = typeof d.data === "string" ? JSON.parse(d.data) : d.data;
          const docId = String(d.docId || d.id || parsed?.id || "");
          if (docId) {
            merged.set(docId, {
              id: docId,
              path: String(d.path || `${collectionPath}/${docId}`),
              data: parsed,
            });
          }
        } catch (_) {}
      }
    } catch (_) {}

    if (isPostgresAvailable()) {
      try {
        const rows = await dbQueryWithRetry<any[]>(() =>
          prisma.dbDocument.findMany({ where: { collection: collectionPath } }),
        );
        for (const r of rows || []) {
          try {
            const parsed = typeof r.data === "string" ? JSON.parse(r.data) : r.data;
            const docId = String(r.docId || parsed?.id || "");
            if (docId) {
              merged.set(docId, {
                id: docId,
                path: String(r.path),
                data: parsed,
              });
            }
          } catch (_) {}
        }
      } catch (_) {}
    }

    return Array.from(merged.values());
  }

  async function resolveUserContext(req: express.Request): Promise<{
    authenticated: boolean;
    uid: string;
    email: string;
    name: string;
    photoUrl: string;
    companyId: string;
    companyName: string;
    isSuperAdmin: boolean;
  }> {
    const authHeader = String(req.headers.authorization || "");
    if (!authHeader.startsWith("Bearer ")) {
      return {
        authenticated: false,
        uid: "",
        email: "",
        name: "",
        photoUrl: "",
        companyId: "",
        companyName: "",
        isSuperAdmin: false,
      };
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      return {
        authenticated: false,
        uid: "",
        email: "",
        name: "",
        photoUrl: "",
        companyId: "",
        companyName: "",
        isSuperAdmin: false,
      };
    }

    let decoded: any;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch {
      return {
        authenticated: false,
        uid: "",
        email: "",
        name: "",
        photoUrl: "",
        companyId: "",
        companyName: "",
        isSuperAdmin: false,
      };
    }

    const uid = String(decoded?.uid || "").trim();
    const email = String(decoded?.email || "").toLowerCase().trim();
    const isSuperAdmin =
      (Boolean(email) && superAdminEmails.has(email)) ||
      decoded?.role === "superadmin" ||
      Boolean(decoded?.isRoot) ||
      Boolean(decoded?.isSuperAdmin);

    let name = String(decoded?.displayName || decoded?.name || "").trim();
    let photoUrl = String(decoded?.photoURL || decoded?.avatarUrl || decoded?.photo || "").trim();
    let companyId = String(decoded?.companyId || "").trim();
    let companyName = "";

    if (uid) {
      const userProfile = await readDocJson(`users/${uid}`);
      if (userProfile) {
        if (!name) name = String(userProfile.displayName || userProfile.name || "").trim();
        else if (userProfile.displayName || userProfile.name) {
          name = String(userProfile.displayName || userProfile.name).trim();
        }
        const profPhoto = String(
          userProfile.photoURL || userProfile.avatarUrl || userProfile.photoUrl || userProfile.photo || "",
        ).trim();
        if (profPhoto) photoUrl = profPhoto;
        if (userProfile.companyId) companyId = String(userProfile.companyId).trim();
      }
    }

    if (!companyId && email) {
      const allCompanies = await readCollectionDocs("companies");
      for (const comp of allCompanies) {
        const c = comp.data || {};
        if (c.ownerEmail && String(c.ownerEmail).toLowerCase().trim() === email) {
          companyId = comp.id;
          companyName = String(c.name || "").trim();
          break;
        }
        const emps = await readCollectionDocs(`companies/${comp.id}/employees`);
        const matchEmp = emps.find(
          (e) =>
            (uid && (e.id === uid || String(e.data?.uid || "") === uid)) ||
            (email && String(e.data?.email || "").toLowerCase().trim() === email),
        );
        if (matchEmp) {
          companyId = comp.id;
          companyName = String(c.name || "").trim();
          if (!name && matchEmp.data?.name) name = String(matchEmp.data.name).trim();
          if (!photoUrl && (matchEmp.data?.photoURL || matchEmp.data?.avatarUrl || matchEmp.data?.photo)) {
            photoUrl = String(
              matchEmp.data.photoURL || matchEmp.data.avatarUrl || matchEmp.data.photo,
            ).trim();
          }
          break;
        }
      }
    }

    if (companyId && !companyName) {
      const compDoc = await readDocJson(`companies/${companyId}`);
      if (compDoc?.name) companyName = String(compDoc.name).trim();
    }

    if (companyId && (!name || !photoUrl)) {
      const emps = await readCollectionDocs(`companies/${companyId}/employees`);
      const matchEmp = emps.find(
        (e) =>
          (uid && (e.id === uid || String(e.data?.uid || "") === uid)) ||
          (email && String(e.data?.email || "").toLowerCase().trim() === email),
      );
      if (matchEmp?.data) {
        if (!name && matchEmp.data.name) name = String(matchEmp.data.name).trim();
        if (!photoUrl) {
          photoUrl = String(
            matchEmp.data.photoURL || matchEmp.data.avatarUrl || matchEmp.data.photo || "",
          ).trim();
        }
      }
    }

    return {
      authenticated: Boolean(uid || email),
      uid: uid || email,
      email,
      name: name || (email ? email.split("@")[0] : "Пользователь"),
      photoUrl,
      companyId,
      companyName: companyName || "Без компании",
      isSuperAdmin,
    };
  }

  async function getIdeasSettings(): Promise<FeatureIdeasSettings> {
    const raw = await readDocJson(IDEAS_SETTINGS_PATH);
    if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
    return {
      autoRewardOnImplement: raw.autoRewardOnImplement !== undefined ? Boolean(raw.autoRewardOnImplement) : true,
      rewardAmountRub:
        Number.isFinite(Number(raw.rewardAmountRub)) && Number(raw.rewardAmountRub) >= 0
          ? Number(raw.rewardAmountRub)
          : DEFAULT_SETTINGS.rewardAmountRub,
      updatedAt: raw.updatedAt || null,
      updatedBy: raw.updatedBy || null,
    };
  }

  async function loadAllNormalizedIdeas(): Promise<FeatureIdeaRecord[]> {
    const docs = await readCollectionDocs(IDEAS_COLLECTION);
    return docs
      .map((d) => {
        const raw = d.data || {};
        const votesObj: Record<string, "up" | "down"> = {};
        if (raw.votes && typeof raw.votes === "object") {
          for (const [k, v] of Object.entries(raw.votes)) {
            if (v === "up" || v === "down") votesObj[k] = v;
          }
        }
        return {
          id: String(raw.id || d.id),
          title: String(raw.title || "").trim(),
          description: String(raw.description || "").trim(),
          screenshots: Array.isArray(raw.screenshots) ? raw.screenshots.filter(isSafeImageSrc).slice(0, 4) : [],
          authorUid: String(raw.authorUid || "").trim(),
          authorName: String(raw.authorName || "Пользователь").trim(),
          authorEmail: raw.authorEmail ? String(raw.authorEmail).trim() : "",
          authorPhoto: String(raw.authorPhoto || "").trim(),
          companyId: String(raw.companyId || "").trim(),
          companyName: String(raw.companyName || "Без компании").trim(),
          status: normalizeStatus(raw.status),
          votes: votesObj,
          adminComment: typeof raw.adminComment === "string" ? raw.adminComment.trim() : "",
          rewardAmountRub: raw.rewardAmountRub != null ? Number(raw.rewardAmountRub) : null,
          rewardCreditedAt: raw.rewardCreditedAt || null,
          rewardCompanyId: raw.rewardCompanyId || null,
          rewardCompanyName: raw.rewardCompanyName || null,
          implementedAt: raw.implementedAt || null,
          createdAt: String(raw.createdAt || new Date().toISOString()),
          updatedAt: String(raw.updatedAt || raw.createdAt || new Date().toISOString()),
        } satisfies FeatureIdeaRecord;
      })
      .filter((i) => i.id && i.title);
  }

  async function buildIdeasResponsePayload(currentUser: {
    uid: string;
    name: string;
    photoUrl: string;
    companyId: string;
    companyName: string;
  }) {
    const [ideas, userDocs, companyDocs, settings] = await Promise.all([
      loadAllNormalizedIdeas(),
      readCollectionDocs("users"),
      readCollectionDocs("companies"),
      getIdeasSettings(),
    ]);

    const userMap = new Map<string, any>();
    for (const u of userDocs) {
      if (u.id) userMap.set(u.id, u.data);
      if (u.data?.uid) userMap.set(String(u.data.uid), u.data);
      if (u.data?.email) userMap.set(String(u.data.email).toLowerCase().trim(), u.data);
    }

    const companyMap = new Map<string, any>();
    for (const c of companyDocs) {
      if (c.id) companyMap.set(c.id, c.data);
    }

    const authorStatsMap = new Map<
      string,
      {
        uid: string;
        name: string;
        photoUrl: string;
        companyId: string;
        companyName: string;
        ideasCount: number;
        implementedCount: number;
        votesUpFromOthers: number;
        votesDownFromOthers: number;
        totalRewardRub: number;
      }
    >();

    const enrichedIdeas = ideas.map((idea) => {
      const liveUser =
        userMap.get(idea.authorUid) ||
        (idea.authorEmail ? userMap.get(idea.authorEmail.toLowerCase().trim()) : null);
      const resolvedCompanyId = String(liveUser?.companyId || idea.companyId || "").trim();
      const liveComp = resolvedCompanyId ? companyMap.get(resolvedCompanyId) : null;

      const authorName = String(
        liveUser?.displayName || liveUser?.name || idea.authorName || "Пользователь",
      ).trim();
      const authorPhoto = String(
        liveUser?.photoURL || liveUser?.avatarUrl || liveUser?.photoUrl || liveUser?.photo || idea.authorPhoto || "",
      ).trim();
      const companyName = String(liveComp?.name || idea.companyName || "Без компании").trim();

      let votesUp = 0;
      let votesDown = 0;
      let votesUpFromOthers = 0;
      let votesDownFromOthers = 0;

      for (const [voterUid, dir] of Object.entries(idea.votes || {})) {
        if (dir === "up") {
          votesUp += 1;
          if (voterUid !== idea.authorUid) votesUpFromOthers += 1;
        } else if (dir === "down") {
          votesDown += 1;
          if (voterUid !== idea.authorUid) votesDownFromOthers += 1;
        }
      }

      const authorKey = idea.authorUid || `name:${authorName}`;
      const existingAuthor = authorStatsMap.get(authorKey) || {
        uid: authorKey,
        name: authorName,
        photoUrl: authorPhoto,
        companyId: resolvedCompanyId,
        companyName,
        ideasCount: 0,
        implementedCount: 0,
        votesUpFromOthers: 0,
        votesDownFromOthers: 0,
        totalRewardRub: 0,
      };
      existingAuthor.ideasCount += 1;
      if (idea.status === "implemented") existingAuthor.implementedCount += 1;
      existingAuthor.votesUpFromOthers += votesUpFromOthers;
      existingAuthor.votesDownFromOthers += votesDownFromOthers;
      if (idea.rewardAmountRub && idea.rewardCreditedAt) {
        existingAuthor.totalRewardRub += Number(idea.rewardAmountRub || 0);
      }
      if (!existingAuthor.photoUrl && authorPhoto) existingAuthor.photoUrl = authorPhoto;
      authorStatsMap.set(authorKey, existingAuthor);

      const myVote = currentUser.uid ? idea.votes?.[currentUser.uid] || null : null;

      return {
        id: idea.id,
        title: idea.title,
        description: idea.description,
        screenshots: idea.screenshots,
        authorUid: idea.authorUid,
        authorName,
        authorPhoto,
        companyId: resolvedCompanyId,
        companyName,
        status: idea.status,
        adminComment: idea.adminComment || "",
        rewardAmountRub: idea.rewardAmountRub || null,
        rewardCreditedAt: idea.rewardCreditedAt || null,
        rewardCompanyId: idea.rewardCompanyId || null,
        rewardCompanyName: idea.rewardCompanyName || null,
        implementedAt: idea.implementedAt || null,
        createdAt: idea.createdAt,
        updatedAt: idea.updatedAt,
        votesUp,
        votesDown,
        score: votesUp - votesDown,
        myVote,
      };
    });

    const sortedAuthors = Array.from(authorStatsMap.values())
      .map((a) => ({
        ...a,
        score: a.votesUpFromOthers - a.votesDownFromOthers,
      }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.votesUpFromOthers !== a.votesUpFromOthers) return b.votesUpFromOthers - a.votesUpFromOthers;
        if (b.implementedCount !== a.implementedCount) return b.implementedCount - a.implementedCount;
        if (b.ideasCount !== a.ideasCount) return b.ideasCount - a.ideasCount;
        return a.name.localeCompare(b.name, "ru");
      });

    const rankedAll: LeaderboardEntry[] = sortedAuthors.map((a, idx) => ({
      rank: idx + 1,
      ...a,
      isCurrentUser: Boolean(currentUser.uid && a.uid === currentUser.uid),
    }));

    let myRankEntry: LeaderboardEntry | null =
      rankedAll.find((r) => currentUser.uid && r.uid === currentUser.uid) || null;

    if (!myRankEntry && currentUser.uid) {
      myRankEntry = {
        rank: rankedAll.length + 1,
        uid: currentUser.uid,
        name: currentUser.name,
        photoUrl: currentUser.photoUrl,
        companyId: currentUser.companyId,
        companyName: currentUser.companyName || "Без компании",
        ideasCount: 0,
        implementedCount: 0,
        votesUpFromOthers: 0,
        votesDownFromOthers: 0,
        score: 0,
        totalRewardRub: 0,
        isCurrentUser: true,
      };
    }

    const top3 = rankedAll.slice(0, 3);
    const top100 = rankedAll.slice(0, 100);

    return {
      ideas: enrichedIdeas,
      top3,
      top100,
      totalAuthors: rankedAll.length,
      myRankEntry,
      settings,
      stats: {
        total: enrichedIdeas.length,
        newCount: enrichedIdeas.filter((i) => i.status === "new").length,
        inProgressCount: enrichedIdeas.filter((i) => i.status === "in_progress").length,
        implementedCount: enrichedIdeas.filter((i) => i.status === "implemented").length,
      },
    };
  }

  app.get("/api/ideas", async (req, res) => {
    try {
      const userCtx = await resolveUserContext(req);
      const payload = await buildIdeasResponsePayload(userCtx);
      res.json({ success: true, ...payload });
    } catch (e: any) {
      console.error("[IDEAS] GET /api/ideas failed:", e);
      res.status(500).json({ error: e?.message || "Не удалось загрузить предложения и идеи" });
    }
  });

  app.post("/api/ideas", async (req, res) => {
    try {
      const userCtx = await resolveUserContext(req);
      if (!userCtx.authenticated || !userCtx.uid) {
        return res.status(401).json({ error: "Требуется авторизация для публикации идеи" });
      }

      const title = String(req.body?.title || "").trim().slice(0, 140);
      const description = String(req.body?.description || "").trim().slice(0, 4000);
      const rawScreens = Array.isArray(req.body?.screenshots) ? req.body.screenshots : [];
      const screenshots = rawScreens.filter(isSafeImageSrc).slice(0, 4);

      if (title.length < 3) {
        return res.status(400).json({ error: "Укажите заголовок идеи (минимум 3 символа)" });
      }
      if (description.length < 5) {
        return res.status(400).json({ error: "Опишите суть предложения (минимум 5 символов)" });
      }

      const fallbackAuthorName = String(req.body?.authorName || "").trim();
      const fallbackAuthorPhoto = isSafeImageSrc(req.body?.authorPhoto) ? String(req.body.authorPhoto).trim() : "";
      const fallbackCompanyId = String(req.body?.companyId || "").trim();
      const fallbackCompanyName = String(req.body?.companyName || "").trim();

      const nowIso = new Date().toISOString();
      const ideaId = `idea_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

      const record: FeatureIdeaRecord = {
        id: ideaId,
        title,
        description,
        screenshots,
        authorUid: userCtx.uid,
        authorName: userCtx.name || fallbackAuthorName || "Пользователь",
        authorEmail: userCtx.email,
        authorPhoto: userCtx.photoUrl || fallbackAuthorPhoto || "",
        companyId: userCtx.companyId || fallbackCompanyId || "",
        companyName:
          (userCtx.companyName && userCtx.companyName !== "Без компании"
            ? userCtx.companyName
            : fallbackCompanyName) || "Без компании",
        status: "new",
        votes: {},
        adminComment: "",
        rewardAmountRub: null,
        rewardCreditedAt: null,
        rewardCompanyId: null,
        rewardCompanyName: null,
        implementedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await writeDocJson(`${IDEAS_COLLECTION}/${ideaId}`, IDEAS_COLLECTION, ideaId, record);

      const payload = await buildIdeasResponsePayload(userCtx);
      res.json({ success: true, ideaId, ...payload });
    } catch (e: any) {
      console.error("[IDEAS] POST /api/ideas failed:", e);
      res.status(500).json({ error: e?.message || "Не удалось сохранить идею" });
    }
  });

  app.post("/api/ideas/:id/vote", async (req, res) => {
    try {
      const userCtx = await resolveUserContext(req);
      if (!userCtx.authenticated || !userCtx.uid) {
        return res.status(401).json({ error: "Требуется авторизация для голосования" });
      }

      const ideaId = String(req.params.id || "").trim();
      if (!ideaId) return res.status(400).json({ error: "Не указан ID идеи" });

      const rawDoc = await readDocJson(`${IDEAS_COLLECTION}/${ideaId}`);
      if (!rawDoc) {
        return res.status(404).json({ error: "Идея не найдена" });
      }

      if (rawDoc.authorUid && String(rawDoc.authorUid) === userCtx.uid) {
        return res.status(400).json({ error: "Нельзя голосовать за собственную идею" });
      }

      const voteReq = String(req.body?.vote || "").trim();
      if (voteReq !== "up" && voteReq !== "down" && voteReq !== "clear") {
        return res.status(400).json({ error: "Некорректный тип голоса" });
      }

      const votes: Record<string, "up" | "down"> = { ...(rawDoc.votes || {}) };
      const currentVote = votes[userCtx.uid];

      if (voteReq === "clear" || currentVote === voteReq) {
        delete votes[userCtx.uid];
      } else {
        votes[userCtx.uid] = voteReq;
      }

      const updated: FeatureIdeaRecord = {
        ...rawDoc,
        votes,
        updatedAt: new Date().toISOString(),
      };

      await writeDocJson(`${IDEAS_COLLECTION}/${ideaId}`, IDEAS_COLLECTION, ideaId, updated);
      const payload = await buildIdeasResponsePayload(userCtx);
      res.json({ success: true, ...payload });
    } catch (e: any) {
      console.error("[IDEAS] POST /api/ideas/:id/vote failed:", e);
      res.status(500).json({ error: e?.message || "Не удалось обновить голос" });
    }
  });

  app.get("/api/admin/ideas/settings", async (req, res) => {
    try {
      const userCtx = await resolveUserContext(req);
      if (!userCtx.authenticated || !userCtx.isSuperAdmin) {
        return res.status(403).json({ error: "Доступ разрешён только суперадминистратору" });
      }
      const settings = await getIdeasSettings();
      res.json({ success: true, settings });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Не удалось загрузить настройки" });
    }
  });

  app.patch("/api/admin/ideas/settings", async (req, res) => {
    try {
      const userCtx = await resolveUserContext(req);
      if (!userCtx.authenticated || !userCtx.isSuperAdmin) {
        return res.status(403).json({ error: "Доступ разрешён только суперадминистратору" });
      }

      const current = await getIdeasSettings();
      const autoRewardOnImplement =
        req.body?.autoRewardOnImplement !== undefined
          ? Boolean(req.body.autoRewardOnImplement)
          : current.autoRewardOnImplement;
      const rawAmount = Number(req.body?.rewardAmountRub);
      if (req.body?.rewardAmountRub !== undefined && (!Number.isFinite(rawAmount) || rawAmount < 0 || rawAmount > 1000000)) {
        return res.status(400).json({ error: "Укажите корректную сумму награды от 0 до 1 000 000 ₽" });
      }

      const next: FeatureIdeasSettings = {
        autoRewardOnImplement,
        rewardAmountRub: req.body?.rewardAmountRub !== undefined ? Number(rawAmount.toFixed(2)) : current.rewardAmountRub,
        updatedAt: new Date().toISOString(),
        updatedBy: userCtx.email || "superadmin",
      };

      await writeDocJson(IDEAS_SETTINGS_PATH, IDEAS_SETTINGS_COL, IDEAS_SETTINGS_DOC_ID, next);
      res.json({ success: true, settings: next });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Не удалось сохранить настройки начисления" });
    }
  });

  app.patch("/api/admin/ideas/:id/status", async (req, res) => {
    try {
      const userCtx = await resolveUserContext(req);
      if (!userCtx.authenticated || !userCtx.isSuperAdmin) {
        return res.status(403).json({ error: "Управление статусами идей доступно только суперадминистратору" });
      }

      const ideaId = String(req.params.id || "").trim();
      const rawDoc = await readDocJson(`${IDEAS_COLLECTION}/${ideaId}`);
      if (!rawDoc) {
        return res.status(404).json({ error: "Идея не найдена" });
      }

      const nextStatus = normalizeStatus(req.body?.status);
      const adminComment =
        req.body?.adminComment !== undefined
          ? String(req.body.adminComment || "").trim().slice(0, 1000)
          : String(rawDoc.adminComment || "");

      const nowIso = new Date().toISOString();
      const updated: FeatureIdeaRecord = {
        ...rawDoc,
        status: nextStatus,
        adminComment,
        updatedAt: nowIso,
        implementedAt:
          nextStatus === "implemented" ? rawDoc.implementedAt || nowIso : rawDoc.implementedAt || null,
      };

      let creditedReward: { companyId: string; companyName: string; amountRub: number; aiBalanceRub: number } | null = null;
      let rewardWarning: string | null = null;

      if (nextStatus === "implemented" && !rawDoc.rewardCreditedAt) {
        const settings = await getIdeasSettings();
        const customOverride =
          req.body?.customRewardAmountRub !== undefined && req.body?.customRewardAmountRub !== null
            ? Number(req.body.customRewardAmountRub)
            : null;
        const rewardAmount =
          customOverride !== null && Number.isFinite(customOverride) && customOverride > 0
            ? Number(customOverride.toFixed(2))
            : settings.autoRewardOnImplement
              ? Number(settings.rewardAmountRub || 0)
              : 0;

        if (rewardAmount > 0) {
          let targetCompanyId = String(rawDoc.companyId || "").trim();
          if (!targetCompanyId && rawDoc.authorUid) {
            const authorDoc = await readDocJson(`users/${rawDoc.authorUid}`);
            if (authorDoc?.companyId) targetCompanyId = String(authorDoc.companyId).trim();
          }

          if (targetCompanyId) {
            const compDoc = await readDocJson(`companies/${targetCompanyId}`);
            const targetCompanyName = String(compDoc?.name || rawDoc.companyName || "Компания").trim();
            const creditRes = await topUpCompanyAiBalance(
              targetCompanyId,
              rewardAmount,
              userCtx.email || "superadmin",
              `Бонус за реализованную идею: «${String(rawDoc.title || "").slice(0, 80)}»`,
            );
            updated.rewardAmountRub = rewardAmount;
            updated.rewardCreditedAt = nowIso;
            updated.rewardCompanyId = targetCompanyId;
            updated.rewardCompanyName = targetCompanyName;
            creditedReward = {
              companyId: targetCompanyId,
              companyName: targetCompanyName,
              amountRub: rewardAmount,
              aiBalanceRub: creditRes.aiBalanceRub,
            };
          } else {
            rewardWarning = "У автора идеи не указана компания — бонус ИИ-баланса не начислен.";
          }
        }
      }

      await writeDocJson(`${IDEAS_COLLECTION}/${ideaId}`, IDEAS_COLLECTION, ideaId, updated);
      const payload = await buildIdeasResponsePayload(userCtx);
      res.json({
        success: true,
        creditedReward,
        rewardWarning,
        ...payload,
      });
    } catch (e: any) {
      console.error("[IDEAS] PATCH /api/admin/ideas/:id/status failed:", e);
      res.status(500).json({ error: e?.message || "Не удалось обновить статус идеи" });
    }
  });

  app.delete("/api/admin/ideas/:id", async (req, res) => {
    try {
      const userCtx = await resolveUserContext(req);
      if (!userCtx.authenticated || !userCtx.isSuperAdmin) {
        return res.status(403).json({ error: "Удаление идей доступно только суперадминистратору" });
      }
      const ideaId = String(req.params.id || "").trim();
      await deleteDocJson(`${IDEAS_COLLECTION}/${ideaId}`);
      const payload = await buildIdeasResponsePayload(userCtx);
      res.json({ success: true, ...payload });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Не удалось удалить идею" });
    }
  });
}
