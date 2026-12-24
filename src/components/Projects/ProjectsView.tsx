import React, { useState, useEffect, useMemo } from "react";
import {
  FolderOpen,
  Search,
  Calendar,
  User,
  Plus,
  ArrowRight,
  Trash2,
  Edit2,
  FileText,
  ClipboardList,
  Combine,
  CheckCircle2,
  Send,
  Link,
  TrendingUp,
  MoreVertical,
  ChevronDown,
  ChevronUp,
  Layers,
  FolderPlus,
  Unlink,
  Package,
  Box,
  X,
  Check,
  AlertTriangle,
  MessageSquare,
  Copy,
  Bot,
  Phone,
  ExternalLink,
  Clock,
  FolderInput,
  Flame,
  RotateCcw,
  Building2,
} from "lucide-react";
import { B2BOrderChatModal } from "../Bitrix24/B2BOrderChatModal";
// TimeWeb DB Setup
const db = {};
const handleDbError = (e: any, op: any, path: string) => console.warn("Database error:", op, path, e);
enum OperationType { LIST = "LIST", UPDATE = "UPDATE", GET = "GET", DELETE = "DELETE", WRITE = "WRITE", CREATE = "CREATE" }
function collection(db: any, ...pathParts: string[]) {
  return { path: pathParts.join('/') };
}
function doc(db: any, ...pathParts: string[]) {
  return { path: pathParts.join('/') };
}
function quickPayloadSig(str: string): string {
  const len = str.length;
  if (len === 0) return "0";
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(len / 512));
  for (let i = 0; i < len; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${len}:${(h >>> 0).toString(16)}`;
}

async function setDoc(docRef: any, data: any, options?: any) {
  await fetch(`/api/db/doc/${docRef.path}`, {
    method: options?.merge ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, merge: Boolean(options?.merge) })
  });
}
async function updateDoc(docRef: any, data: any, options?: any) {
  await fetch(`/api/db/doc/${docRef.path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, merge: options?.merge })
  });
}
function writeBatch(db: any) {
  const operations: any[] = [];
  return {
    set: (ref: any, data: any) => operations.push({ type: 'set', ref, data }),
    update: (ref: any, data: any, options?: any) => operations.push({ type: 'update', ref, data, options }),
    delete: (ref: any) => operations.push({ type: 'delete', ref }),
    commit: async () => {
      await Promise.all(operations.map(async (op) => {
        if (op.type === 'set') await setDoc(op.ref, op.data, op.options);
        if (op.type === 'update') await updateDoc(op.ref, op.data, op.options);
        if (op.type === 'delete') await deleteDoc(op.ref);
      }));
    }
  };
}
async function deleteDoc(docRef: any) {
  await fetch(`/api/db/doc/${docRef.path}`, { method: 'DELETE' });
}
function onSnapshot(ref: any, callback: (snap: any) => void) {
  const isCol = ref.path.split('/').length % 2 !== 0;
  let lastSig: string | null = null;
  let disposed = false;
  const fetchData = async () => {
    if (disposed || document.hidden) return;
    try {
      const url = isCol ? `/api/db/col/${ref.path}` : `/api/db/doc/${ref.path}`;
      const res = await fetch(url);
      if (res.ok && !disposed) {
        const text = await res.text();
        const sig = quickPayloadSig(text);
        if (sig === lastSig) return;
        lastSig = sig;
        const data = JSON.parse(text);
        if (isCol) {
          callback({
            docs: data.map((d: any) => ({
              id: d.id,
              data: () => d.data,
              exists: () => true
            })),
            size: data.length
          });
        } else {
          callback({
            id: ref.path.split('/').pop(),
            data: () => data,
            exists: () => true
          });
        }
      }
    } catch (e) {
      console.error("Snapshot error:", e);
    }
  };
  
  fetchData();
  
  const interval = setInterval(fetchData, 45000);
  
  const handleSync = (ev: Event) => {
    const detailPath: string | null | undefined = (ev as CustomEvent)?.detail?.path;
    if (detailPath && detailPath !== ref.path && !detailPath.startsWith(`${ref.path}/`) && !ref.path.startsWith(`${detailPath}/`)) {
      return;
    }
    fetchData();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("meb_sync_completed", handleSync);
  }

  return () => {
    disposed = true;
    clearInterval(interval);
    if (typeof window !== "undefined") {
      window.removeEventListener("meb_sync_completed", handleSync);
    }
  };
}
function query(ref: any, ...constraints: any[]) { return ref; }
function where(field: string, op: string, value: any) { return {}; }
function orderBy(field: string, dir: string) { return {}; }
function or(...constraints: any[]) { return {}; }
function limit(n: number) { return {}; }
async function getDocs(ref: any) {
  const res = await fetch(`/api/db/col/${ref.path}`);
  if (res.ok) {
    const data = await res.json();
    return {
      docs: data.map((d: any) => ({
        id: d.id,
        data: () => d.data,
      })),
      size: data.length
    };
  }
  return { docs: [], size: 0 };
}

import { cn } from "../../lib/utils";
import { ProjectSpecificationModal } from "./ProjectSpecificationModal";
import { Bitrix24Modal } from "./Bitrix24Modal";
import { ProjectAnalyticsModal } from "./ProjectAnalyticsModal";
import { TransferProjectModal } from "./TransferProjectModal";
import { getCoefficientDifferences, extractUsedCoefficientKeys } from "./CoefficientDiffBanner";
import { DealAnalysisModal } from "./DealAnalysisModal";


interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt?: string;
  createdBy: string;
  createdByName: string;
  data: any;
  status?: string;
  sketches?: string[];
  specification?: any;
  sourceCompanyId?: string;
  sourceProjectId?: string;
  transferredAt?: string;
  bitrix24DealId?: string;
  setId?: string;
  revisionComment?: string;
  totalPrice?: number;
  isDeleted?: boolean;
  deletedAt?: string;
  createdByPhoto?: string;
  source?: string;
  vkGroupId?: string;
  vkPeerId?: string;
  aiGroupTitle?: string;
  variantGroupId?: string;
  lastMessageAt?: string;
  clientInfo?: any;
}

function isAiVkProject(p: any): boolean {
  if (!p) return false;
  const src = p.source || p.data?.source;
  if (src === "manual") return false;
  if (src === "ai_vk") return true;
  if (src === "ВК (ИИ-менеджер)") return true;
  if (p.createdBy === "vk_ai_bot") return true;
  const vg = String(p.variantGroupId || p.data?.variantGroupId || "");
  if (vg.startsWith("vk_ai_")) return true;
  return false;
}

function getVkPeerIdFromProject(p: any): string {
  return String(
    p?.vkPeerId || p?.data?.vkPeerId || p?.clientInfo?.vkPeerId || "",
  ).trim();
}

function getVkGroupIdFromProject(p: any): string {
  return String(
    p?.vkGroupId || p?.data?.vkGroupId || p?.clientInfo?.vkGroupId || "",
  ).trim();
}

export const ProjectsView = ({
  companyId,
  userId,
  userRole,
  onLoadProject,
  onOpenSpecification,
  onOpenProposal,
  companyType,
  manufacturerId,
  showConfirm,
  showAlert,
  onCreateSet,
  onOpenSetProposal,
  companyData,
  projects = [],
  sets = [],
  isProjectsLoading = false,
  isSetsLoading = false,
  onDeleteProject,
  onDuplicateProject,
  onProjectDealUpdated,
  currentCoefficients,
  currentUser,
  onCheckoutProjects,
  onOpenBitrixSettings,
  allCompanies = [],
}: {
  companyId?: string;
  userId?: string;
  userRole?: string;
  onLoadProject: (project: Project) => void;
  onOpenSpecification: (project: Project) => void;
  onOpenProposal?: (project: Project) => void;
  companyType?: string;
  manufacturerId?: string;
  showConfirm: (title: string, message: string, onConfirm: () => void) => void;
  showAlert?: (title: string, message: string) => void;
  onCreateSet?: (projects: Project[], set?: any) => void;
  onOpenSetProposal?: (set: any, projects: Project[]) => void;
  companyData?: any;
  projects?: Project[];
  sets?: any[];
  isProjectsLoading?: boolean;
  isSetsLoading?: boolean;
  onDeleteProject?: (projectId: string) => void;
  onDuplicateProject?: (project: Project) => void;
  onProjectDealUpdated?: (projectId: string, newDealId: string | null) => void;
  currentCoefficients?: any;
  currentUser?: any;
  onCheckoutProjects?: (projects: Project[]) => void;
  onOpenBitrixSettings?: () => void;
  allCompanies?: any[];
}) => {
  console.log("DEBUG: companyData in ProjectsView:", companyData);
  const companySettings = companyData;
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(() => projects.length === 0 && (isProjectsLoading || Boolean(companyId)));
  const [loadingSets, setLoadingSets] = useState(() => sets.length === 0 && (isSetsLoading || Boolean(companyId)));

  // Removed old useEffect for companySettings fetch



  const bitrixBaseUrl = useMemo(() => {
    const url = companySettings?.bitrix24?.webhookUrl;
    if (!url) return null;
    return url.split('/rest/')[0];
  }, [companySettings]);
  const [activeFilter, setActiveFilter] = useState<
    "all" | "draft" | "sent" | "transferred" | "completed" | "sets" | "ai_vk" | "trash"
  >("all");
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<string>>(
    new Set(),
  );
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [deletedProjects, setDeletedProjects] = useState<Set<string>>(new Set());
  const [selectedBitrixProject, setSelectedBitrixProject] = useState<Project | null>(null);
  const [selectedAnalyticsProject, setSelectedAnalyticsProject] = useState<Project | null>(null);
  const [selectedTransferProject, setSelectedTransferProject] = useState<Project | null>(null);
  const [returnOrderModal, setReturnOrderModal] = useState<{ item: any; isSet: boolean } | null>(null);
  const [returnReasonInput, setReturnReasonInput] = useState("");
  const [isReturning, setIsReturning] = useState(false);
  const [productionNotesModal, setProductionNotesModal] = useState<{ item: any; isSet: boolean } | null>(null);
  const [productionNotesInput, setProductionNotesInput] = useState("");
  const [isSavingProductionNotes, setIsSavingProductionNotes] = useState(false);
  const [companyEmployees, setCompanyEmployees] = useState<any[]>([]);
  const [selectedManagerId, setSelectedManagerId] = useState<string>("");
  const [renamingSet, setRenamingSet] = useState<any | null>(null);
  const [newSetNameInput, setNewSetNameInput] = useState("");
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [selectedSetForDealAnalysis, setSelectedSetForDealAnalysis] = useState<any | null>(null);
  const [duplicateVariantPickerModal, setDuplicateVariantPickerModal] = useState<{
    variants: Project[];
    groupTitle: string;
  } | null>(null);
  const [aiChatModal, setAiChatModal] = useState<{
    vkPeerId: string;
    vkGroupId: string;
    title: string;
    clientName?: string;
    clientPhone?: string;
  } | null>(null);
  const [aiChatLoading, setAiChatLoading] = useState(false);
  const [aiChatError, setAiChatError] = useState<string | null>(null);
  const [aiChatMessages, setAiChatMessages] = useState<
    Array<{ id: string; role: string; content: string; imageUrl?: string | null; createdAt: string }>
  >([]);
  const [aiChatMeta, setAiChatMeta] = useState<{
    vkDialogUrl?: string;
    clientName?: string | null;
    clientPhone?: string | null;
    leadTemperature?: string | null;
    isPaused?: boolean;
  } | null>(null);
  const [promotingGroupKey, setPromotingGroupKey] = useState<string | null>(null);

  const getJwtHeaders = (): Record<string, string> => {
    const token =
      localStorage.getItem("auth_token") ||
      localStorage.getItem("token") ||
      localStorage.getItem("meb_auth_token") ||
      "";
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    return headers;
  };

  const handleOpenAiChatHistory = async (project: Project, variants: Project[]) => {
    const vkPeerId =
      getVkPeerIdFromProject(project) ||
      variants.map(getVkPeerIdFromProject).find(Boolean) ||
      "";
    const vkGroupId =
      getVkGroupIdFromProject(project) ||
      variants.map(getVkGroupIdFromProject).find(Boolean) ||
      "";
    const title = (project as any).aiGroupTitle || project.name || "Диалог ВКонтакте";
    const clientName = project.clientInfo?.name || project.data?.clientName || "";
    const clientPhone = project.clientInfo?.phone || project.data?.clientPhone || "";

    if (!vkPeerId) {
      showAlert?.("История чата недоступна", "Для этого расчета не найден идентификатор диалога ВКонтакте.");
      return;
    }

    setAiChatModal({ vkPeerId, vkGroupId, title, clientName, clientPhone });
    setAiChatLoading(true);
    setAiChatError(null);
    setAiChatMessages([]);
    setAiChatMeta(null);

    try {
      const res = await fetch(`/api/vk-bot/dialogs/${encodeURIComponent(vkPeerId)}/messages`, {
        headers: getJwtHeaders(),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Не удалось загрузить историю переписки");
      }
      setAiChatMessages(Array.isArray(json.messages) ? json.messages : []);
      setAiChatMeta(json.dialog || null);
    } catch (err: any) {
      setAiChatError(err?.message || "Ошибка загрузки истории чата");
    } finally {
      setAiChatLoading(false);
    }
  };

  const handlePromoteAiGroup = async (groupKey: string, variants: Project[]) => {
    if (promotingGroupKey) return;
    const variantGroupId =
      variants.map((v) => (v as any).variantGroupId || v.data?.variantGroupId).find(Boolean) || "";
    const projectIds = variants.map((v) => v.id).filter(Boolean);

    setPromotingGroupKey(groupKey);
    try {
      const res = await fetch("/api/vk-bot/projects/promote", {
        method: "POST",
        headers: getJwtHeaders(),
        body: JSON.stringify({
          variantGroupId: variantGroupId || undefined,
          projectIds,
          companyId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Не удалось перенести расчет в Проекты");
      }
      const idSet = new Set(
        Array.isArray(json.updatedIds) && json.updatedIds.length > 0 ? json.updatedIds : projectIds,
      );
      setLocalProjects((prev) =>
        prev.map((p) =>
          idSet.has(p.id) || (variantGroupId && (p as any).variantGroupId === variantGroupId)
            ? {
                ...p,
                source: "manual",
                data: p.data ? { ...p.data, source: "manual" } : p.data,
              }
            : p,
        ),
      );
      showAlert?.(
        "Перенесено в Проекты",
        "Расчет и все его варианты перенесены в основной раздел «Проекты».",
      );
    } catch (err: any) {
      showAlert?.("Ошибка переноса", err?.message || "Не удалось перенести расчет в Проекты");
    } finally {
      setPromotingGroupKey(null);
    }
  };

  const [localProjects, setLocalProjects] = useState<Project[]>(() => {
    if (Array.isArray(projects) && projects.length > 0) return projects;
    if (companyId) {
      try {
        const cached = localStorage.getItem(`meb_cache:/api/db/col/companies/${companyId}/projects`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((d: any) => ({ id: d.id, ...(d.data || d) }));
          }
        }
      } catch (_) {}
    }
    return projects;
  });
  const [localSets, setLocalSets] = useState<any[]>(() => {
    if (Array.isArray(sets) && sets.length > 0) return sets;
    if (companyId) {
      try {
        const cached = localStorage.getItem(`meb_cache:/api/db/col/companies/${companyId}/sets`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((d: any) => ({ id: d.id, ...(d.data || d) }));
          }
        }
      } catch (_) {}
    }
    return sets;
  });

  useEffect(() => {
    setLocalProjects((prev) => {
      if (!Array.isArray(projects) || projects.length === 0) return prev;
      if (prev.length === 0) return projects;
      const byId = new Map<string, Project>();
      for (const p of prev) {
        if (p?.id) byId.set(String(p.id), p);
      }
      for (const p of projects) {
        if (p?.id) byId.set(String(p.id), { ...(byId.get(String(p.id)) || {}), ...p });
      }
      return Array.from(byId.values());
    });
    if (Array.isArray(projects) && projects.length > 0) {
      setLoading(false);
    }
  }, [projects]);

  useEffect(() => {
    setLocalSets((prev) => {
      if (!Array.isArray(sets) || sets.length === 0) return prev;
      if (prev.length === 0) return sets;
      const byId = new Map<string, any>();
      for (const s of prev) {
        if (s?.id) byId.set(String(s.id), s);
      }
      for (const s of sets) {
        if (s?.id) byId.set(String(s.id), { ...(byId.get(String(s.id)) || {}), ...s });
      }
      return Array.from(byId.values());
    });
    if (Array.isArray(sets) && sets.length > 0) {
      setLoadingSets(false);
    }
  }, [sets]);

  useEffect(() => {
    if (!companyId) return;
    let isMounted = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let emptyAttempts = 0;

    const normalizeProjectDoc = (d: any): Project => {
      const base = { id: d.id, ...(d.data || d) };
      const idMatch = typeof base.id === "string" ? base.id.match(/^b24_(?:deal_)?(\d+)/) : null;
      const explicitlyUnlinked = base.bitrix24DealId === null && base.b24DealId === null && !idMatch;
      let extractedDealId = explicitlyUnlinked
        ? null
        : (base.bitrix24DealId || base.b24DealId || base.dealId || base.data?.bitrix24DealId || base.data?.b24DealId || base.data?.dealId);
      if (!extractedDealId && idMatch) {
        extractedDealId = idMatch[1];
      }
      if (!extractedDealId && !explicitlyUnlinked && typeof base.setId === "string" && base.setId.startsWith("b24_deal_")) {
        extractedDealId = base.setId.replace("b24_deal_", "");
      }
      return { ...base, ...(extractedDealId ? { bitrix24DealId: String(extractedDealId) } : { bitrix24DealId: undefined }) } as Project;
    };

    const normalizeSetDoc = (d: any): any => ({
      id: d.id,
      ...(d.data || d),
    });

    // Immediately hydrate from cache if local state is empty (prevents flashing "Проектов нет")
    try {
      const cachedP = localStorage.getItem(`meb_cache:/api/db/col/companies/${companyId}/projects`);
      if (cachedP) {
        const parsedP = JSON.parse(cachedP);
        if (Array.isArray(parsedP) && parsedP.length > 0) {
          const normCachedP = parsedP.map(normalizeProjectDoc);
          setLocalProjects((prev) => (prev.length === 0 ? normCachedP : prev));
          setLoading(false);
        }
      }
      const cachedS = localStorage.getItem(`meb_cache:/api/db/col/companies/${companyId}/sets`);
      if (cachedS) {
        const parsedS = JSON.parse(cachedS);
        if (Array.isArray(parsedS) && parsedS.length > 0) {
          const normCachedS = parsedS.map(normalizeSetDoc);
          setLocalSets((prev) => (prev.length === 0 ? normCachedS : prev));
          setLoadingSets(false);
        }
      }
    } catch (_) {}

    let lastProjSig: string | null = null;
    let lastSetsSig: string | null = null;
    let isFetching = false;
    const projPrefix = `companies/${companyId}/projects`;
    const setsPrefix = `companies/${companyId}/sets`;

    const syncProjectsAndSetsFromServer = async () => {
      if (!isMounted || isFetching || document.hidden) return;
      isFetching = true;
      let shouldQuickRetry = false;
      try {
        const [projRes, setsRes] = await Promise.all([
          fetch(`/api/db/col/${projPrefix}`, { cache: "no-store" }).catch(() => null),
          fetch(`/api/db/col/${setsPrefix}`, { cache: "no-store" }).catch(() => null),
        ]);

        if (!isMounted) return;

        if (projRes && projRes.ok) {
          const projText = await projRes.text().catch(() => "");
          const projSig = quickPayloadSig(projText);
          if (projText && isMounted) {
            const rawProjs = JSON.parse(projText);
            if (Array.isArray(rawProjs)) {
              if (rawProjs.length > 0) {
                lastProjSig = projSig;
                emptyAttempts = 0;
                const normalizedProjs = rawProjs.map(normalizeProjectDoc);
                setLocalProjects((prev) => {
                  const byId = new Map<string, Project>();
                  for (const p of prev) {
                    if (p?.id) byId.set(String(p.id), p);
                  }
                  for (const p of normalizedProjs) {
                    if (p?.id) byId.set(String(p.id), { ...(byId.get(String(p.id)) || {}), ...p });
                  }
                  return Array.from(byId.values());
                });
                setLoading(false);
                try {
                  localStorage.setItem(`meb_cache:/api/db/col/${projPrefix}`, JSON.stringify(rawProjs));
                } catch (_) {}
              } else {
                // Guard against transient empty server response
                emptyAttempts += 1;
                if (emptyAttempts < 3) {
                  shouldQuickRetry = true;
                } else {
                  setLoading(false);
                }
              }
            }
          }
        } else {
          shouldQuickRetry = true;
          if (!projRes) emptyAttempts += 1;
          if (emptyAttempts >= 3) setLoading(false);
        }

        if (setsRes && setsRes.ok) {
          const setsText = await setsRes.text().catch(() => "");
          const setsSig = quickPayloadSig(setsText);
          if (setsText && setsSig !== lastSetsSig && isMounted) {
            const rawSets = JSON.parse(setsText);
            if (Array.isArray(rawSets)) {
              if (rawSets.length > 0) {
                lastSetsSig = setsSig;
                const normalizedSets = rawSets.map(normalizeSetDoc);
                setLocalSets((prev) => {
                  const byId = new Map<string, any>();
                  for (const s of prev) {
                    if (s?.id) byId.set(String(s.id), s);
                  }
                  for (const s of normalizedSets) {
                    if (s?.id) byId.set(String(s.id), { ...(byId.get(String(s.id)) || {}), ...s });
                  }
                  return Array.from(byId.values());
                });
                try {
                  localStorage.setItem(`meb_cache:/api/db/col/${setsPrefix}`, JSON.stringify(rawSets));
                } catch (_) {}
              }
              setLoadingSets(false);
            }
          }
        } else if (emptyAttempts >= 3) {
          setLoadingSets(false);
        }
      } catch (_) {
        shouldQuickRetry = true;
      } finally {
        isFetching = false;
        if (isMounted && shouldQuickRetry && emptyAttempts < 4) {
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = setTimeout(() => {
            syncProjectsAndSetsFromServer();
          }, 2000 * Math.max(1, emptyAttempts));
        }
      }
    };

    syncProjectsAndSetsFromServer();

    const intervalId = setInterval(syncProjectsAndSetsFromServer, 30000);
    const handleFocusOrSync = () => {
      if (document.visibilityState === "visible") {
        syncProjectsAndSetsFromServer();
      }
    };
    const handleSyncEvent = (ev: Event) => {
      const detailPath: string | null | undefined = (ev as CustomEvent)?.detail?.path;
      if (detailPath && !detailPath.startsWith(projPrefix) && !detailPath.startsWith(setsPrefix)) {
        return;
      }
      syncProjectsAndSetsFromServer();
    };
    window.addEventListener("focus", handleFocusOrSync);
    window.addEventListener("meb_sync_completed", handleSyncEvent);
    document.addEventListener("visibilitychange", handleFocusOrSync);

    return () => {
      isMounted = false;
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(intervalId);
      window.removeEventListener("focus", handleFocusOrSync);
      window.removeEventListener("meb_sync_completed", handleSyncEvent);
      document.removeEventListener("visibilitychange", handleFocusOrSync);
    };
  }, [companyId]);

  const [isSetsGroupCollapsed, setIsSetsGroupCollapsed] = useState(false);
  const [isStandaloneGroupCollapsed, setIsStandaloneGroupCollapsed] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"date-desc" | "date-asc" | "price-desc" | "price-asc">("date-desc");
  const [isCreatingSet, setIsCreatingSet] = useState(false);
  const [selectedOrderForChat, setSelectedOrderForChat] = useState<any | null>(null);
  const [activeVariantByGroup, setActiveVariantByGroup] = useState<Record<string, string>>({});
  const [checkedVariantsByGroup, setCheckedVariantsByGroup] = useState<Record<string, string[]>>({});

  const handleTransfer = async (e: React.MouseEvent, project: Project) => {
    e.stopPropagation();
    if (!companyId) return;

    showConfirm(
      "Передача проекта",
      `Вы действительно хотите передать проект "${project.name}" руководителю? После передачи он появится во вкладке "Переданные".`,
      async () => {
        try {
          await updateDoc(
            doc(db, "companies", companyId, "projects", project.id),
            {
              status: "transferred",
              transferredAt: new Date().toISOString(),
            },
          );
          
          // Also transfer the set if it exists
          if (project.data?.setId) {
             await updateDoc(
              doc(db, "companies", companyId, "sets", project.data.setId),
              {
                status: "transferred",
                transferredAt: new Date().toISOString(),
              },
            );
          }
        } catch (error) {
          handleDbError(
            error,
            OperationType.UPDATE,
            `companies/${companyId}/projects/${project.id}`,
          );
        }
      },
    );
  };

  const handleTransferSet = async (e: React.MouseEvent, set: any) => {
    e.stopPropagation();
    if (!companyId) return;

    showConfirm(
      "Передача комплекта",
      `Вы действительно хотите передать комплект "${set.name}" руководителю?`,
      async () => {
        try {
          const batch = writeBatch(db);
          
          batch.update(doc(db, "companies", companyId, "sets", set.id), {
            status: "transferred",
            transferredAt: new Date().toISOString(),
          });
          
          // Also transfer all projects in the set
          if (set.projectIds && set.projectIds.length > 0) {
            for (const pId of set.projectIds) {
              batch.update(doc(db, "companies", companyId, "projects", pId), {
                status: "transferred",
                transferredAt: new Date().toISOString(),
              });
            }
          }
          
          await batch.commit();
        } catch (error) {
          handleDbError(
            error,
            OperationType.UPDATE,
            `companies/${companyId}/sets/${set.id}`,
          );
        }
      },
    );
  };
  const handleRenameSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingProjectId || !companyId || !editingName.trim()) {
      setEditingProjectId(null);
      return;
    }

    try {
      await updateDoc(
        doc(db, "companies", companyId, "projects", editingProjectId),
        {
          name: editingName.trim(),
        },
      );
      setEditingProjectId(null);
    } catch (error) {
      handleDbError(
        error,
        OperationType.UPDATE,
        `companies/${companyId}/projects/${editingProjectId}`,
      );
    }
  };

  const qProjects = useMemo(() => {
    if (!companyId) return null;
    if (userRole === "admin") {
      return query(
        collection(db, "companies", companyId, "projects"),
        orderBy("createdAt", "desc"),
        limit(40),
      );
    } else if (userRole === "supervisor") {
      return query(
        collection(db, "companies", companyId, "projects"),
        or(where("createdBy", "==", userId), where("status", "==", "transferred")),
        orderBy("createdAt", "desc"),
        limit(40),
      );
    } else {
      return query(
        collection(db, "companies", companyId, "projects"),
        where("createdBy", "==", userId),
        orderBy("createdAt", "desc"),
        limit(40),
      );
    }
  }, [companyId, userRole, userId]);

  const qSets = useMemo(() => {
    if (!companyId) return null;
    if (userRole === "admin") {
      return query(
        collection(db, "companies", companyId, "sets"),
        orderBy("createdAt", "desc"),
        limit(40),
      );
    } else if (userRole === "supervisor") {
      return query(
        collection(db, "companies", companyId, "sets"),
        or(where("createdBy", "==", userId), where("status", "==", "transferred")),
        orderBy("createdAt", "desc"),
        limit(40),
      );
    } else {
      return query(
        collection(db, "companies", companyId, "sets"),
        where("createdBy", "==", userId),
        orderBy("createdAt", "desc"),
        limit(40),
      );
    }
  }, [companyId, userRole, userId]);

  useEffect(() => {
    setLoading(isProjectsLoading);
  }, [isProjectsLoading]);

  useEffect(() => {
    setLoadingSets(isSetsLoading);
  }, [isSetsLoading]);

  useEffect(() => {
    if (projects.length > 0) setLoading(false);
    if (sets.length > 0) setLoadingSets(false);

    // Safety timer
    const timer = setTimeout(() => {
      setLoading(false);
      setLoadingSets(false);
    }, 5000);
    return () => clearTimeout(timer);
  }, [projects, sets]);

  useEffect(() => {
    if (!companyId) return;
    const fetchEmployees = async () => {
      try {
        let employees: any[] = [];
        const res = await fetch(`/api/db/col/companies/${companyId}/employees`);
        if (res.ok) {
          const data = await res.json();
          // Transform to expected format
          employees = data.map((item: any) => ({
            uid: item.id,
            ...item.data
          }));
        }
        // Also merge employees from companyData if present
        if (Array.isArray(companyData?.employees)) {
          companyData.employees.forEach((emp: any) => {
            const uid = emp.uid || emp.id;
            if (uid && !employees.some(e => e.uid === uid)) {
              employees.push({ uid, ...emp });
            }
          });
        }
        // Update currentUser photo only if currentUser is already an employee of THIS company
        if (currentUser && (currentUser.uid || currentUser.id)) {
          const cUid = currentUser.uid || currentUser.id;
          const existingIdx = employees.findIndex(e => e.uid === cUid || (currentUser.email && e.email === currentUser.email));
          const cAvatar = currentUser.photoURL || currentUser.avatarUrl || currentUser.photoUrl || currentUser.photo || currentUser.avatar || "";
          const cName = currentUser.displayName || currentUser.name || currentUser.email || "Пользователь";
          if (existingIdx >= 0) {
            employees[existingIdx] = {
              ...employees[existingIdx],
              photoURL: employees[existingIdx].photoURL || cAvatar,
              avatarUrl: employees[existingIdx].avatarUrl || cAvatar,
              name: employees[existingIdx].name || cName,
            };
          }
        }
        setCompanyEmployees(employees);
      } catch (e) {
        console.error("Error fetching employees:", e);
      }
    };
    fetchEmployees();
  }, [companyId, companyData?.employees, currentUser]);

  const toggleProjectSelection = (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    const newSelection = new Set(selectedProjectIds);
    if (newSelection.has(projectId)) {
      newSelection.delete(projectId);
    } else {
      newSelection.add(projectId);
    }
    setSelectedProjectIds(newSelection);
    if (newSelection.size > 0) {
      setIsSelectionMode(true);
    } else {
      setIsSelectionMode(false);
    }
  };

  const handleCreateSet = async () => {
    if (!companyId) return;
    const selectedProjects = localProjects.filter((p) =>
      selectedProjectIds.has(p.id),
    );
    if (selectedProjects.length === 0) return;

    try {
      setIsCreatingSet(true);
      const setId = `set-${Date.now()}`;
      const setDocRef = doc(db, "companies", companyId, "sets", setId);

      const totalPrice = selectedProjects.reduce((sum: number, p: any) => {
        const pPrice = Number(p.totalPrice || (p.data?.results ? Object.values(p.data.results).reduce((acc: number, r: any) => acc + Number(r.totalPrice || 0), 0) : 0));
        return sum + pPrice;
      }, 0);

      const defaultName = `Комплект от ${new Date().toLocaleDateString('ru-RU')}`;
      
      const setRecord: any = {
        id: setId,
        name: defaultName,
        projectIds: selectedProjects.map(p => p.id),
        totalPrice: totalPrice,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        createdBy: userId || "",
        createdByName: "Менеджер",
        createdByPhoto: "",
        status: "draft",
        summary: {
          totalMaterialsPrice: 0,
          totalHardwarePrice: 0,
          totalServicesPrice: 0,
          materials: [],
          hardware: [],
          services: [],
          totalDeliveryPrice: 0,
          totalAssemblyPrice: 0,
        }
      };

      const employee = companyEmployees.find(emp => emp.uid === userId);
      if (employee) {
        setRecord.createdByName = employee.name || employee.displayName || employee.email || setRecord.createdByName;
        setRecord.createdByPhoto = employee.avatarUrl || employee.photoURL || setRecord.createdByPhoto;
      }

      // Optimistic update
      setLocalSets(prev => [setRecord, ...prev]);
      setLocalProjects(prev => prev.map(p => {
        if (selectedProjectIds.has(p.id)) {
          return { ...p, setId: setId, data: { ...(p.data || {}), setId: setId } };
        }
        return p;
      }));

      const batch = writeBatch(db);
      
      batch.set(setDocRef, setRecord);

      for (const p of selectedProjects) {
        const projectDocRef = doc(db, "companies", companyId, "projects", p.id);
        batch.update(projectDocRef, {
          setId: setId,
        });
      }

      await batch.commit();

      // Trigger immediate sync
      if (typeof window !== "undefined" && (window as any).triggerSync) {
        (window as any).triggerSync();
      }

      if (showAlert) {
        showAlert("Успешно", `Комплект "${defaultName}" успешно создан`);
      }
    } catch (err) {
      console.error("Error creating set:", err);
      if (showAlert) {
        showAlert("Ошибка", "Не удалось создать комплект");
      }
    } finally {
      setIsCreatingSet(false);
    }

    // Reset selection
    setSelectedProjectIds(new Set());
    setIsSelectionMode(false);
  };

  const getProjectTimestamp = (item: any): number => {
    if (!item) return 0;
    const candidates = [
      item.updatedAt,
      item.createdAt,
      item.data?.updatedAt,
      item.data?.createdAt,
      item.data?.savedAt,
      item.savedAt,
      item.transferredAt,
      item.data?.transferredAt
    ];
    for (const c of candidates) {
      if (c) {
        if (typeof c === "number" && !isNaN(c) && c > 0) return c;
        if (typeof c === "string") {
          const parsed = new Date(c).getTime();
          if (!isNaN(parsed) && parsed > 0) return parsed;
          const match = c.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
          if (match) {
            const d = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])).getTime();
            if (!isNaN(d) && d > 0) return d;
          }
        }
        if (typeof c === "object") {
          if (typeof c.toMillis === "function") return c.toMillis();
          if (typeof c.toDate === "function") return c.toDate().getTime();
          if (typeof c.seconds === "number") return c.seconds * 1000;
          if (typeof c._seconds === "number") return c._seconds * 1000;
          if (c instanceof Date) return c.getTime();
        }
      }
    }
    if (typeof item.id === "string") {
      const num = Number(item.id.replace(/\D/g, ""));
      if (num > 1500000000000 && num < 2500000000000) return num;
    }
    return 0;
  };

  const handleSingleProjectDelete = async (projectId: string) => {
    if (!companyId) return;
    const now = new Date().toISOString();
    
    // Optimistic update - move to trash
    setLocalProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        return { ...p, isDeleted: true, status: "deleted", deletedAt: now };
      }
      return p;
    }));

    try {
      await updateDoc(
        doc(db, "companies", companyId, "projects", projectId),
        {
          isDeleted: true,
          status: "deleted",
          deletedAt: now
        }
      );
      if (showAlert) {
        showAlert("Корзина", "Проект перемещен в корзину. Он будет окончательно удален через 30 дней.");
      }
    } catch (error) {
      handleDbError(
        error,
        OperationType.UPDATE,
        `companies/${companyId}/projects/${projectId}`,
      );
    }
  };

  const handlePermanentProjectDelete = async (projectId: string) => {
    if (!companyId) return;
    setDeletedProjects(prev => new Set(prev).add(projectId));
    setLocalProjects(prev => prev.filter(p => p.id !== projectId));
    try {
      await deleteDoc(
        doc(db, "companies", companyId, "projects", projectId),
      );
      onDeleteProject?.(projectId);
      if (showAlert) showAlert("Успешно", "Проект навсегда удален из базы данных");
    } catch (error) {
      setDeletedProjects(prev => {
        const next = new Set(prev);
        next.delete(projectId);
        return next;
      });
      handleDbError(
        error,
        OperationType.DELETE,
        `companies/${companyId}/projects/${projectId}`,
      );
    }
  };

  const handleRestoreProject = async (projectId: string) => {
    if (!companyId) return;
    setLocalProjects(prev => prev.map(p => {
      if (p.id === projectId) {
        const copy = { ...p, isDeleted: false, status: "draft" };
        delete (copy as any).deletedAt;
        return copy;
      }
      return p;
    }));
    try {
      await updateDoc(
        doc(db, "companies", companyId, "projects", projectId),
        {
          isDeleted: false,
          status: "draft",
          deletedAt: null
        }
      );
      if (showAlert) showAlert("Успешно", "Проект успешно восстановлен из корзины");
    } catch (error) {
      handleDbError(
        error,
        OperationType.UPDATE,
        `companies/${companyId}/projects/${projectId}`,
      );
    }
  };

  const handleEmptyTrash = async () => {
    if (!companyId) return;
    const trashItems = localProjects.filter(p => p.isDeleted || p.status === "deleted");
    if (trashItems.length === 0) return;

    showConfirm(
      "Очистка корзины",
      `Вы действительно хотите безвозвратно удалить все (${trashItems.length}) проекты из корзины? Данные будут стерты навсегда из всех хранилищ.`,
      async () => {
        const idsToDelete = trashItems.map(p => p.id);
        setDeletedProjects(prev => {
          const next = new Set(prev);
          idsToDelete.forEach(id => next.add(id));
          return next;
        });
        setLocalProjects(prev => prev.filter(p => !p.isDeleted && p.status !== "deleted"));

        const batch = writeBatch(db);
        for (const p of trashItems) {
          batch.delete(doc(db, "companies", companyId, "projects", p.id));
          if (onDeleteProject) onDeleteProject(p.id);
        }
        try {
          await batch.commit();
          if (showAlert) showAlert("Успешно", "Корзина полностью очищена");
        } catch (err) {
          console.error("Error emptying trash:", err);
        }
      }
    );
  };

  const handleDelete = async (e: React.MouseEvent, projectId: string) => {
    e.stopPropagation();
    if (!companyId) return;

    showConfirm(
      "Удаление проекта в корзину",
      "Переместить проект в корзину? Вы сможете восстановить его в течение 30 дней.",
      () => handleSingleProjectDelete(projectId)
    );
  };

  const COMPLETED_ORDER_STATUSES = useMemo(
    () => new Set(["completed", "finished", "done", "closed", "installed", "shipped"]),
    [],
  );

  const isItemCompletedStatus = (status: any): boolean => {
    const raw = String(status || "").trim().toLowerCase();
    if (!raw) return false;
    if (COMPLETED_ORDER_STATUSES.has(raw)) return true;
    return /(сдан|заверш|выполн|отгруж|смонтир|закрыт)/i.test(raw);
  };

  const isSetCompleted = (s: any, subProjs: Project[] = []): boolean => {
    if (!s) return false;
    if (isItemCompletedStatus(s.status)) return true;
    if (subProjs.length > 0 && subProjs.every((p) => isItemCompletedStatus(p.status))) {
      return true;
    }
    return false;
  };

  const resolvePartnerDisplayName = (item: any, subProjs: Project[] = []): string | null => {
    if (!item) return null;
    const sources = [item, ...(subProjs || [])];
    for (const src of sources) {
      if (!src) continue;
      const isExternalOrder = Boolean(
        src.isPartnerOrder ||
        src.data?.isPartnerOrder ||
        (src.originalSalonId && src.originalSalonId !== companyId) ||
        src.targetManufacturerId ||
        src.manufacturerId ||
        src.productionCompanyName ||
        src.targetManufacturerName
      );
      if (!isExternalOrder && !src.originalSalonName && !src.targetManufacturerName && !src.manufacturerName) {
        continue;
      }

      if (src.isPartnerOrder || src.data?.isPartnerOrder || (src.originalSalonId && src.originalSalonId !== companyId)) {
        const directName = String(
          src.originalSalonName ||
          src.salonName ||
          src.sourceCompanyName ||
          src.data?.originalSalonName ||
          ""
        ).trim();
        const salonId = String(src.originalSalonId || src.sourceCompanyId || src.data?.originalSalonId || "").trim();
        if (directName && directName !== "Салон-партнер" && directName !== "Салон") {
          return directName;
        }
        if (salonId) {
          const comp = allCompanies.find((c: any) => String(c.id) === salonId);
          if (comp?.name) return String(comp.name);
        }
        if (directName) return directName;
      } else {
        const prodName = String(
          src.targetManufacturerName ||
          src.manufacturerName ||
          src.productionCompanyName ||
          src.data?.targetManufacturerName ||
          ""
        ).trim();
        const prodId = String(src.targetManufacturerId || src.manufacturerId || src.data?.targetManufacturerId || "").trim();
        if (prodName) return prodName;
        if (prodId) {
          const comp = allCompanies.find((c: any) => String(c.id) === prodId);
          if (comp?.name) return String(comp.name);
        }
      }
    }
    return null;
  };

  const formatStatusLabelRu = (status: any): string => {
    const raw = String(status || "draft");
    if (raw === "sent" || raw === "formalized") return "Оформлен";
    if (raw === "transferred") return "Передан руководителю";
    if (raw === "production_transferred") return "Передан в работу";
    if (raw === "in_production") return "В производстве";
    if (raw === "shipped") return "Отгружен";
    if (raw === "installed") return "Смонтирован";
    if (raw === "returned") return "На доработке";
    if (raw === "accepted" || raw === "accepted_with_revisions") return "Принят производством";
    if (raw === "cancelled") return "Отменен";
    if (raw === "completed" || raw === "finished" || raw === "done") return "Завершен";
    if (raw === "draft") return "Черновик";
    return raw;
  };

  const handleToggleCompletion = async (item: any, isSet: boolean, subProjs: Project[] = []) => {
    if (!companyId || !item?.id) return;
    const currentlyCompleted = isSet ? isSetCompleted(item, subProjs) : isItemCompletedStatus(item.status);
    const nextStatus = currentlyCompleted ? (item.prevActiveStatus || "sent") : "completed";
    const timestamp = new Date().toISOString();

    try {
      const batch = writeBatch(db);
      if (isSet) {
        const updateSetPayload: Record<string, any> = {
          status: nextStatus,
          ...(currentlyCompleted
            ? { completedAt: null, prevActiveStatus: null }
            : { completedAt: timestamp, prevActiveStatus: item.status || "sent" }),
        };
        batch.update(doc(db, "companies", companyId, "sets", item.id), updateSetPayload);
        for (const sp of subProjs) {
          batch.update(doc(db, "companies", companyId, "projects", sp.id), {
            status: nextStatus,
            ...(currentlyCompleted
              ? { completedAt: null, prevActiveStatus: null }
              : { completedAt: timestamp, prevActiveStatus: sp.status || "sent" }),
          });
        }
        await batch.commit();
        setLocalSets((prev) =>
          prev.map((s) => (s.id === item.id ? { ...s, ...updateSetPayload } : s)),
        );
        const subIds = new Set(subProjs.map((p) => p.id));
        setLocalProjects((prev) =>
          prev.map((p) =>
            subIds.has(p.id)
              ? {
                  ...p,
                  status: nextStatus,
                  completedAt: currentlyCompleted ? undefined : timestamp,
                  prevActiveStatus: currentlyCompleted ? undefined : p.status || "sent",
                }
              : p,
          ),
        );
      } else {
        const targets = subProjs.length > 0 ? subProjs : [item];
        for (const p of targets) {
          batch.update(doc(db, "companies", companyId, "projects", p.id), {
            status: nextStatus,
            ...(currentlyCompleted
              ? { completedAt: null, prevActiveStatus: null }
              : { completedAt: timestamp, prevActiveStatus: p.status || "sent" }),
          });
        }
        await batch.commit();
        const targetIds = new Set(targets.map((p) => p.id));
        setLocalProjects((prev) =>
          prev.map((p) =>
            targetIds.has(p.id)
              ? {
                  ...p,
                  status: nextStatus,
                  completedAt: currentlyCompleted ? undefined : timestamp,
                  prevActiveStatus: currentlyCompleted ? undefined : p.status || "sent",
                }
              : p,
          ),
        );
      }

      if (showAlert) {
        showAlert(
          currentlyCompleted ? "Возвращено в работу" : "Заказ завершен",
          currentlyCompleted
            ? "Проект возвращен в активные заказы."
            : "Проект перемещен во вкладку «Завершенные».",
        );
      }
    } catch (err) {
      console.error("Failed to toggle completion status:", err);
      if (showAlert) showAlert("Ошибка", "Не удалось обновить статус заказа");
    }
  };

  const [collapsedSetIds, setCollapsedSetIds] = useState<Set<string>>(new Set());
  const [addProjectToSetModal, setAddProjectToSetModal] = useState<any | null>(null);
  const [addingProjects, setAddingProjects] = useState<Record<string, boolean>>({});

  // Execute actual database and state updates for dissolving a set
  const executeDissolveSet = async (set: any) => {
    if (!companyId) return;
    try {
      const subProjs = userProjects.filter(p => p.setId === set.id || p.data?.setId === set.id || set.projectIds?.includes(p.id));
      const subProjIds = new Set(subProjs.map(p => p.id));

      // Optimistic local update
      setLocalSets(prev => prev.filter(s => s.id !== set.id));
      setLocalProjects(prev => prev.map(p => {
        if (subProjIds.has(p.id) || p.setId === set.id || p.data?.setId === set.id) {
          const updatedData = p.data ? { ...p.data } : {};
          delete updatedData.setId;
          return { ...p, setId: undefined, status: "draft", data: updatedData };
        }
        return p;
      }));

      const batch = writeBatch(db);
      for (const sp of subProjs) {
        batch.update(doc(db, "companies", companyId, "projects", sp.id), { setId: null, status: "draft" });
      }
      batch.delete(doc(db, "companies", companyId, "sets", set.id));
      await batch.commit();
      if (showAlert) showAlert("Успешно", "Комплект расформирован. Проекты переведены в черновики и доступны по отдельности.");
    } catch (err) {
      console.error("Error dissolving set:", err);
      if (showAlert) showAlert("Ошибка", "Не удалось расформировать комплект");
    }
  };

  // Unlink a single project from a set
  const handleUnlinkProject = async (project: Project, set: any) => {
    if (!companyId) return;
    const currentSubProjects = (setSubProjectsMap[set.id] || []).filter((p: any) => p.id !== project.id);
    const remainingCount = currentSubProjects.length;

    if (remainingCount === 0) {
      showConfirm(
        "Расформирование комплекта",
        `Вы исключаете единственный проект из комплекта "${set.name || 'без названия'}". В комплекте больше не останется проектов, поэтому он будет полностью расформирован, а проекты станут самостоятельными черновиками. Вы действительно хотите продолжить?`,
        () => executeDissolveSet(set)
      );
      return;
    }

    try {
      // Optimistic update
      setLocalProjects(prev => prev.map(p => {
        if (p.id === project.id) {
          const updatedData = p.data ? { ...p.data } : {};
          delete updatedData.setId;
          return { ...p, setId: undefined, data: updatedData };
        }
        return p;
      }));
      setLocalSets(prev => prev.map(s => {
        if (s.id === set.id) {
          return { ...s, projectIds: (s.projectIds || []).filter((id: string) => id !== project.id) };
        }
        return s;
      }));

      const batch = writeBatch(db);
      batch.update(doc(db, "companies", companyId, "projects", project.id), {
        setId: null,
      });
      const updatedProjectIds = (set.projectIds || []).filter((id: string) => id !== project.id);
      batch.update(doc(db, "companies", companyId, "sets", set.id), {
        projectIds: updatedProjectIds,
      });
      await batch.commit();
      if (showAlert) showAlert("Успешно", `Проект "${project.name}" исключен из комплекта`);
    } catch (err) {
      console.error("Error unlinking project from set:", err);
      if (showAlert) showAlert("Ошибка", "Не удалось исключить проект из комплекта");
    }
  };

  // Dissolve set (keeps projects as standalone)
  const handleDissolveSet = async (set: any) => {
    if (!companyId) return;
    const isIssued = set.status === "sent" || set.status === "formalized" || set.status === "ordered" || set.status === "submitted" || set.status === "transferred";
    const confirmMessage = isIssued
      ? `Внимание! Комплект "${set.name || 'без названия'}" находится в статусе «Оформлен / Передан». При расформировании комплект перейдет из статуса «Оформлен» в обычные проекты, где необходимо будет заново собрать комплект или оформить проекты по отдельности. Продолжить?`
      : `Вы хотите расформировать комплект "${set.name || 'без названия'}"? Все входящие в него проекты сохранятся как отдельные проекты.`;

    showConfirm(
      "Расформировать комплект",
      confirmMessage,
      () => executeDissolveSet(set)
    );
  };

  // Delete set AND all its projects
  const handleDeleteSetWithProjects = async (set: any, subProjs: Project[]) => {
    if (!companyId) return;
    showConfirm(
      "Удаление комплекта и всех проектов",
      `Внимание! Это действие удалит комплект "${set.name || 'без названия'}" и ВСЕ (${subProjs.length}) входящие в него проекты. Продолжить?`,
      async () => {
        try {
          const subProjIds = new Set(subProjs.map(p => p.id));

          // Optimistic local update
          setLocalSets(prev => prev.filter(s => s.id !== set.id));
          setLocalProjects(prev => prev.filter(p => !subProjIds.has(p.id) && p.setId !== set.id && p.data?.setId !== set.id));

          const batch = writeBatch(db);
          for (const sp of subProjs) {
            batch.delete(doc(db, "companies", companyId, "projects", sp.id));
            if (onDeleteProject) onDeleteProject(sp.id);
          }
          batch.delete(doc(db, "companies", companyId, "sets", set.id));
          await batch.commit();
          if (showAlert) showAlert("Успешно", "Комплект и все входящие в него проекты удалены");
        } catch (err) {
          console.error("Error deleting set with projects:", err);
          if (showAlert) showAlert("Ошибка", "Не удалось удалить комплект");
        }
      }
    );
  };

  // Rename set
  const handleRenameSet = (set: any) => {
    setRenamingSet(set);
    setNewSetNameInput(set.name || `Заказ №${set.contractNumber || set.id?.slice(0, 6)}`);
  };

  const handleSaveRenameSet = async () => {
    if (!companyId || !renamingSet || !newSetNameInput.trim()) return;
    const trimmedName = newSetNameInput.trim();
    setIsSavingRename(true);

    // Optimistic local update
    setLocalSets(prev => prev.map(s => s.id === renamingSet.id ? { ...s, name: trimmedName } : s));

    try {
      await updateDoc(doc(db, "companies", companyId, "sets", renamingSet.id), {
        name: trimmedName,
      });
      if (showAlert) showAlert("Успешно", "Название комплекта обновлено");
      setRenamingSet(null);
      setNewSetNameInput("");
    } catch (err) {
      console.error("Error renaming set:", err);
      if (showAlert) showAlert("Ошибка", "Не удалось переименовать комплект");
    } finally {
      setIsSavingRename(false);
    }
  };

  const handleConfirmTransferToProduction = async (set: any, subProjs: Project[]) => {
    if (!companyId) return;

    const targetManufacturerId = manufacturerId || companyData?.manufacturerId || 'e5om9lzxh';
    if (!targetManufacturerId) {
      if (showAlert) showAlert("Ошибка", "Не настроено производство-партнер в настройках компании. Пожалуйста, укажите производство-партнера в профиле или настройках компании.");
      return;
    }

    if (targetManufacturerId === companyId) {
      if (showAlert) showAlert("Ошибка", "Невозможно передать заказ самому себе. Укажите ID производства-партнера в настройках компании.");
      return;
    }

    try {
      const batch = writeBatch(db);
      const timestamp = new Date().toISOString();

      const isActualSet = Boolean(
        localSets.some(s => s.id === set.id) ||
        (Array.isArray(set.projectIds) && set.projectIds.length > 0)
      );

      const effectiveSubProjs: any[] = (subProjs && subProjs.length > 0)
        ? subProjs
        : (set.projects?.length ? set.projects : (set.subProjects?.length ? set.subProjects : (setSubProjectsMap[set.id]?.length ? setSubProjectsMap[set.id] : [set])));

      const salonDisplayName =
        companyData?.companyInfo?.name ||
        companyData?.name ||
        (set as any)?.companyName ||
        "Салон-партнер";

      // 1. Update status in Salon's database (ONLY update sets collection if it is an actual set!)
      if (isActualSet) {
        batch.update(doc(db, "companies", companyId, "sets", set.id), {
          status: "production_transferred",
          transferredToProductionAt: timestamp,
          targetManufacturerId,
        });
      }

      for (const sp of effectiveSubProjs) {
        batch.update(doc(db, "companies", companyId, "projects", sp.id), {
          status: "production_transferred",
          transferredToProductionAt: timestamp,
          targetManufacturerId,
        });
      }

      // 2. Create the partner order in the partner manufacturer's partner_sets and partner_projects
      const partnerSetId = isActualSet ? set.id : (set.setId || set.data?.setId || `set_${set.id}`);
      const firstProj = effectiveSubProjs[0] || set;
      const computedTotalPrice =
        Number(set.totalPrice) ||
        effectiveSubProjs.reduce((sum: number, p: any) => {
          const pPrice = Number(
            p.totalPrice ||
            (p.data?.results
              ? Object.values(p.data.results).reduce((acc: number, r: any) => acc + Number((r as any).totalPrice || 0), 0)
              : 0)
          );
          return sum + pPrice;
        }, 0);

      const partnerSetRef = doc(db, "companies", targetManufacturerId, "partner_sets", partnerSetId);
      const partnerSetData = {
        ...(isActualSet ? set : {}),
        id: partnerSetId,
        name: set.name || firstProj?.name || `Заказ от ${salonDisplayName}`,
        contractNumber: set.contractNumber || set.data?.contractNumber || firstProj?.contractNumber || firstProj?.data?.contractNumber || String(set.id).slice(0, 6),
        contractDate: set.contractDate || set.data?.contractDate || firstProj?.contractDate || firstProj?.data?.contractDate || timestamp,
        readyDate: set.readyDate || set.data?.readyDate || firstProj?.readyDate || firstProj?.data?.readyDate || null,
        leadTimeDays: set.leadTimeDays || set.data?.leadTimeDays || firstProj?.leadTimeDays || firstProj?.data?.leadTimeDays || null,
        projectIds: effectiveSubProjs.map((p: any) => p.id),
        totalPrice: computedTotalPrice,
        status: "pending",
        isPartnerOrder: true,
        sourceSetId: set.id,
        originalSalonId: companyId,
        originalSalonName: salonDisplayName,
        targetManufacturerId,
        createdAt: timestamp,
      };
      batch.set(partnerSetRef, partnerSetData);

      for (const sp of effectiveSubProjs) {
        const partnerProjRef = doc(db, "companies", targetManufacturerId, "partner_projects", sp.id);
        const partnerProjData = {
          ...sp,
          setId: partnerSetId,
          status: "pending",
          isPartnerOrder: true,
          originalSalonId: companyId,
          originalSalonName: salonDisplayName,
          targetManufacturerId,
          createdAt: timestamp,
          data: {
            ...(sp.data || {}),
            setId: partnerSetId,
          },
        };
        batch.set(partnerProjRef, partnerProjData);
      }

      await batch.commit();

      // 3. Automatically register into target manufacturer's ERP orders queue
      try {
        const erpOrderId = partnerSetId.startsWith("set_") ? partnerSetId : `set_${partnerSetId}`;
        await fetch(`/api/companies/${targetManufacturerId}/erp_orders/${erpOrderId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: erpOrderId,
            orderNumber: partnerSetData.contractNumber,
            clientName: set.clientName || salonDisplayName,
            projectName: partnerSetData.name,
            salonName: salonDisplayName,
            originalSalonId: companyId,
            sourceSetId: partnerSetId,
            createdAt: timestamp.substring(0, 10),
            deadlineDate: set.deadlineDate || new Date(Date.now() + 10 * 86400000).toISOString().substring(0, 10),
            currentStage: 'queue',
            priority: 'high',
            status: 'in_progress',
            priceTotal: computedTotalPrice || 0,
            subProjectsCount: effectiveSubProjs.length
          })
        });
      } catch (_) {}

      // 4. Dispatch standard Bitrix24 system notification to the manufacturer portal
      fetch("/api/bitrix24/notify-partner-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          manufacturerId: targetManufacturerId,
          salonId: companyId,
          salonName: salonDisplayName,
          orderId: partnerSetId,
          orderName: partnerSetData.name,
          contractNumber: partnerSetData.contractNumber,
          totalPrice: computedTotalPrice || 0,
          itemsCount: effectiveSubProjs.length,
        }),
      }).catch(() => {});

      // Optimistic local state updates
      if (isActualSet) {
        setLocalSets(prev => prev.map(s => s.id === set.id ? { ...s, status: "production_transferred", targetManufacturerId } : s));
      }
      const subProjIds = new Set(effectiveSubProjs.map((p: any) => p.id));
      setLocalProjects(prev => prev.map(p => subProjIds.has(p.id) ? { ...p, status: "production_transferred", targetManufacturerId } : p));

      if (showAlert) showAlert("Успешно", "Заказ успешно передан в производство партнера!");
      setSelectedSetForDealAnalysis(null);
    } catch (err) {
      console.error("Error transferring to production:", err);
      if (showAlert) showAlert("Ошибка", "Не удалось передать заказ в производство");
    }
  };

  const handleReturnOrder = async () => {
    if (!returnOrderModal || !companyId) return;
    const { item, isSet } = returnOrderModal;
    if (!returnReasonInput.trim()) {
      if (showAlert) showAlert("Предупреждение", "Пожалуйста, введите причину возврата на доработку");
      return;
    }

    setIsReturning(true);
    try {
      const batch = writeBatch(db);
      const timestamp = new Date().toISOString();

      if (isSet) {
        batch.update(doc(db, "companies", companyId, "sets", item.id), {
          status: "returned",
          revisionComment: returnReasonInput,
          returnedAt: timestamp,
        });

        const subProjs = setSubProjectsMap[item.id] || [];
        for (const sp of subProjs) {
          batch.update(doc(db, "companies", companyId, "projects", sp.id), {
            status: "returned",
            revisionComment: returnReasonInput,
            returnedAt: timestamp,
          });
        }
      } else {
        batch.update(doc(db, "companies", companyId, "projects", item.id), {
          status: "returned",
          revisionComment: returnReasonInput,
          returnedAt: timestamp,
        });
      }

      await batch.commit();
      
      if (isSet) {
        setLocalSets(prev => prev.map(s => s.id === item.id ? { ...s, status: "returned", revisionComment: returnReasonInput } : s));
        const subProjs = setSubProjectsMap[item.id] || [];
        const subProjIds = new Set(subProjs.map(p => p.id));
        setLocalProjects(prev => prev.map(p => subProjIds.has(p.id) ? { ...p, status: "returned", revisionComment: returnReasonInput } : p));
      } else {
        setLocalProjects(prev => prev.map(p => p.id === item.id ? { ...p, status: "returned", revisionComment: returnReasonInput } : p));
      }

      if (showAlert) showAlert("Успешно", "Заказ возвращен менеджеру на доработку");
      setReturnOrderModal(null);
      setReturnReasonInput("");
    } catch (err) {
      console.error("Error returning order to revision:", err);
      if (showAlert) showAlert("Ошибка", "Не удалось вернуть заказ на доработку");
    } finally {
      setIsReturning(false);
    }
  };

  // Add standalone project to set
  const handleAddProjectToSet = async (projectId: string, set: any) => {
    if (!companyId) return;
    try {
      setAddingProjects(prev => ({ ...prev, [projectId]: true }));

      // Optimistic update
      setLocalProjects(prev => prev.map(p => {
        if (p.id === projectId) {
          return { ...p, setId: set.id, data: { ...(p.data || {}), setId: set.id } };
        }
        return p;
      }));
      setLocalSets(prev => prev.map(s => {
        if (s.id === set.id) {
          const updatedProjectIds = Array.from(new Set([...(s.projectIds || []), projectId]));
          return { ...s, projectIds: updatedProjectIds };
        }
        return s;
      }));

      const batch = writeBatch(db);
      batch.update(doc(db, "companies", companyId, "projects", projectId), {
        setId: set.id,
      });
      const updatedProjectIds = Array.from(new Set([...(set.projectIds || []), projectId]));
      batch.update(doc(db, "companies", companyId, "sets", set.id), {
        projectIds: updatedProjectIds,
      });
      await batch.commit();
      if (showAlert) showAlert("Успешно", "Проект добавлен в комплект");
    } catch (err) {
      console.error("Error adding project to set:", err);
      if (showAlert) showAlert("Ошибка", "Не удалось добавить проект в комплект");
    } finally {
      setAddingProjects(prev => ({ ...prev, [projectId]: false }));
    }
  };

  const currentEmployeeIdsAndNames = useMemo(() => {
    const ids = new Set<string>();
    const emails = new Set<string>();
    const names = new Set<string>();

    if (userId) ids.add(String(userId));
    if (currentUser?.uid) ids.add(String(currentUser.uid));
    if (currentUser?.id) ids.add(String(currentUser.id));
    if (currentUser?.email) emails.add(String(currentUser.email).toLowerCase().trim());
    if (currentUser?.displayName) names.add(String(currentUser.displayName).toLowerCase().trim());
    if (currentUser?.name) names.add(String(currentUser.name).toLowerCase().trim());

    let hasElevatedEmployeeRole = false;
    for (const emp of companyEmployees) {
      const empEmail = String(emp.email || "").toLowerCase().trim();
      const empId = String(emp.id || "");
      const empUid = String(emp.uid || "");
      const isCurrentEmp =
        (empId && ids.has(empId)) ||
        (empUid && ids.has(empUid)) ||
        (empEmail && emails.has(empEmail));
      if (isCurrentEmp) {
        if (empId) ids.add(empId);
        if (empUid) ids.add(empUid);
        if (empEmail) emails.add(empEmail);
        if (emp.name) names.add(String(emp.name).toLowerCase().trim());
        if (emp.displayName) names.add(String(emp.displayName).toLowerCase().trim());
        const empRole = String(emp.role || emp.accessLevel || "").toLowerCase().trim();
        if (
          empRole === "admin" ||
          empRole === "supervisor" ||
          empRole === "owner" ||
          empRole === "director" ||
          empRole === "rop" ||
          empRole === "technologist" ||
          empRole === "procurement" ||
          empRole === "supply"
        ) {
          hasElevatedEmployeeRole = true;
        }
      }
    }

    const normalizedUserRole = String(userRole || currentUser?.role || currentUser?.accessLevel || "").toLowerCase().trim();
    const isAdminOrSupervisor =
      !normalizedUserRole ||
      normalizedUserRole === "admin" ||
      normalizedUserRole === "supervisor" ||
      normalizedUserRole === "owner" ||
      normalizedUserRole === "director" ||
      normalizedUserRole === "rop" ||
      normalizedUserRole === "technologist" ||
      normalizedUserRole === "procurement" ||
      normalizedUserRole === "supply" ||
      hasElevatedEmployeeRole ||
      Boolean(currentUser?.isOwner) ||
      Boolean(userId && companyData?.ownerUid === userId) ||
      Boolean(
        currentUser?.email &&
          companyData?.ownerEmail &&
          String(currentUser.email).toLowerCase().trim() === String(companyData.ownerEmail).toLowerCase().trim(),
      );

    const matchesEmployee = (item: any) => {
      if (!item) return false;
      const candidateIds = [
        item.createdBy,
        item.data?.createdBy,
        item.assignedTo,
        item.data?.assignedTo,
        item.managerId,
        item.data?.managerId,
        item.responsibleId,
        item.responsibleEmployeeId,
        item.userId,
      ]
        .filter(Boolean)
        .map((v) => String(v));

      if (candidateIds.some((cid) => ids.has(cid))) return true;

      const candidateEmails = [
        item.createdByEmail,
        item.data?.createdByEmail,
        item.managerEmail,
        item.data?.managerEmail,
        item.assignedToEmail,
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase().trim());

      if (candidateEmails.some((em) => emails.has(em))) return true;

      const candidateNames = [
        item.createdByName,
        item.data?.createdByName,
        item.managerName,
        item.data?.managerName,
        item.manager,
        item.data?.manager,
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase().trim());

      if (candidateNames.some((nm) => names.has(nm))) return true;

      // Include unassigned projects or Bitrix24-synced projects without explicit creator ID
      if (!item.createdBy && !item.data?.createdBy && !item.assignedTo && !item.managerId) return true;

      return false;
    };

    return { isAdminOrSupervisor, matchesEmployee };
  }, [userId, userRole, currentUser, companyEmployees, companyData?.ownerUid, companyData?.ownerEmail]);

  const userSets = useMemo(() => {
    const { isAdminOrSupervisor, matchesEmployee } = currentEmployeeIdsAndNames;

    const baseSets = isAdminOrSupervisor
      ? localSets
      : localSets.filter((s) => {
          if (matchesEmployee(s)) return true;
          // Also include a set if any of its sub-projects belong to this employee
          const hasMySubProject = localProjects.some(
            (p) =>
              (p.setId === s.id || p.data?.setId === s.id || (Array.isArray(s.projectIds) && s.projectIds.includes(p.id))) &&
              matchesEmployee(p),
          );
          return hasMySubProject;
        });

    return baseSets.filter((s: any) => {
      if (s.isDeleted || s.status === "deleted") return false;
      // Exclude ghost sets or Bitrix24 procurement deals that are not actual project bundles
      const hasProjectIds = Array.isArray(s.projectIds) && s.projectIds.length > 0;
      const hasLinkedProjects = localProjects.some((p) => p.setId === s.id || p.data?.setId === s.id);
      if (!s.name && !hasProjectIds && !hasLinkedProjects) return false;
      if ((s.b24DealStageId || s.procurementStatus) && !hasProjectIds && !hasLinkedProjects) return false;
      // Partner orders from other salons belong in PartnerOrdersView
      if (s.isPartnerOrder && s.originalSalonId && s.originalSalonId !== companyId) return false;
      return true;
    });
  }, [localSets, localProjects, currentEmployeeIdsAndNames, companyId]);

  const userProjects = useMemo(() => {
    const { isAdminOrSupervisor, matchesEmployee } = currentEmployeeIdsAndNames;
    const accessibleSetIds = new Set(userSets.map((s) => String(s.id)));
    const accessibleSetProjectIds = new Set<string>();
    for (const s of userSets) {
      if (Array.isArray(s.projectIds)) {
        for (const pid of s.projectIds) accessibleSetProjectIds.add(String(pid));
      }
    }

    const baseProjects = isAdminOrSupervisor
      ? localProjects
      : localProjects.filter((p) => {
          if (matchesEmployee(p)) return true;
          if (isAiVkProject(p) || p.createdBy === "vk_ai_bot") return true;
          const pSetId = p.setId || p.data?.setId;
          if (pSetId && accessibleSetIds.has(String(pSetId))) return true;
          if (p.id && accessibleSetProjectIds.has(String(p.id))) return true;
          return false;
        });

    return baseProjects.filter((p) => {
      if (deletedProjects.has(p.id) || p.isDeleted || p.status === "deleted") return false;
      // Partner orders from other salons belong in PartnerOrdersView, not own retail projects
      if ((p as any).isPartnerOrder && (p as any).originalSalonId && (p as any).originalSalonId !== companyId) return false;
      return true;
    });
  }, [localProjects, userSets, currentEmployeeIdsAndNames, deletedProjects, companyId]);

  // Map set.id -> subProjects
  const setSubProjectsMap = useMemo(() => {
    const map: Record<string, Project[]> = {};
    userSets.forEach(s => { map[s.id] = []; });

    userProjects.forEach(p => {
      const pSetId = p.setId || p.data?.setId;
      if (pSetId && map[pSetId]) {
        map[pSetId].push(p);
      } else {
        const foundSet = userSets.find(s => s.projectIds?.includes(p.id));
        if (foundSet) {
          map[foundSet.id].push(p);
        }
      }
    });
    return map;
  }, [userSets, userProjects]);

  // Set of all project IDs assigned to sets
  const assignedProjectIds = useMemo(() => {
    const ids = new Set<string>();
    Object.values(setSubProjectsMap).forEach(list => {
      list.forEach(p => ids.add(p.id));
    });
    return ids;
  }, [setSubProjectsMap]);

  // Standalone projects (not part of any set)
  const standaloneProjects = useMemo(() => {
    return userProjects.filter(p => !assignedProjectIds.has(p.id));
  }, [userProjects, assignedProjectIds]);

  // Search and manager filter helper
  const matchesSearchAndManager = (item: any, isSet: boolean, subProjs: Project[] = []) => {
    if (selectedManagerId) {
      if (isSet) {
        const setManager = item.createdBy;
        const subMatch = subProjs.some(sp => sp.createdBy === selectedManagerId);
        if (setManager !== selectedManagerId && !subMatch) return false;
      } else {
        if (item.createdBy !== selectedManagerId) return false;
      }
    }

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();

    if (isSet) {
      const nameMatch = item.name?.toLowerCase().includes(q);
      const contractMatch = (item.contractNumber || "").toLowerCase().includes(q);
      const subMatch = subProjs.some(sp => sp.name?.toLowerCase().includes(q) || (sp as any).contractNumber?.toLowerCase().includes(q));
      return nameMatch || contractMatch || subMatch;
    } else {
      const employee = companyEmployees.find(emp => emp.uid === item.createdBy);
      const displayManagerName = employee ? (employee.name || employee.displayName || employee.email) : (item.createdByName || "Пользователь");
      const contractMatch = ((item as any).contractNumber || item.data?.contractNumber || "").toLowerCase().includes(q);
      const aiTitleMatch = String((item as any).aiGroupTitle || "").toLowerCase().includes(q);
      const clientNameMatch = String(item.clientInfo?.name || item.data?.clientName || "").toLowerCase().includes(q);
      const clientPhoneMatch = String(item.clientInfo?.phone || item.data?.clientPhone || "").toLowerCase().includes(q);
      return (
        item.name?.toLowerCase().includes(q) ||
        displayManagerName.toLowerCase().includes(q) ||
        contractMatch ||
        aiTitleMatch ||
        clientNameMatch ||
        clientPhoneMatch
      );
    }
  };

  const uniqueMonths = useMemo(() => {
    const monthsSet = new Set<string>();

    userProjects.forEach((p) => {
      const raw = p.createdAt || (p as any).updatedAt || (p as any).savedAt;
      if (raw) {
        const d = new Date(raw);
        if (!isNaN(d.getTime()) && d.getFullYear() > 1970) {
          const monthStr = d.toISOString().slice(0, 7); // "YYYY-MM"
          monthsSet.add(monthStr);
        }
      }
    });

    userSets.forEach((s) => {
      if (s.createdAt) {
        const d = new Date(s.createdAt);
        if (!isNaN(d.getTime()) && d.getFullYear() > 1970) {
          const monthStr = d.toISOString().slice(0, 7); // "YYYY-MM"
          monthsSet.add(monthStr);
        }
      }
    });

    return Array.from(monthsSet).sort().reverse();
  }, [userProjects, userSets]);

  const formatMonth = (monthStr: string) => {
    if (!monthStr || !monthStr.includes("-")) return monthStr || "";
    const [year, month] = monthStr.split("-");
    const date = new Date(Number(year), Number(month) - 1, 1);
    const formatted = date.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
    if (!formatted) return "";
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  };

  const filteredDisplaySets = useMemo(() => {
    return userSets.filter(s => {
      const subProjs = setSubProjectsMap[s.id] || [];
      if (!matchesSearchAndManager(s, true, subProjs)) return false;

      if (selectedMonth !== "all") {
        const sMonth = s.createdAt ? s.createdAt.slice(0, 7) : "";
        if (sMonth !== selectedMonth) return false;
      }

      if (activeFilter === "ai_vk") return false;
      if (activeFilter === "completed") {
        return isSetCompleted(s, subProjs);
      }
      if (activeFilter === "all" || activeFilter === "sets") return true;

      const setStatus = s.status || (subProjs.length > 0 && subProjs.every(p => p.status === "sent") ? "sent" : "draft");
      if (activeFilter === "draft") {
        return setStatus === "draft" || setStatus === "returned";
      }
      if (activeFilter === "transferred") {
        return setStatus === "transferred" || setStatus === "production_transferred" || setStatus === "accepted" || setStatus === "accepted_with_revisions";
      }
      return setStatus === activeFilter;
    });
  }, [userSets, setSubProjectsMap, searchQuery, selectedManagerId, activeFilter, selectedMonth, companyEmployees]);

  // Count distinct AI calculation groups (cards) for the "Расчеты ИИ (N)" tab badge
  const aiVkGroupCount = useMemo(() => {
    const groups = new Set<string>();
    for (const p of standaloneProjects) {
      if (!isAiVkProject(p)) continue;
      const vg = (p as any).variantGroupId || p.data?.variantGroupId;
      const peer = getVkPeerIdFromProject(p);
      const key = vg ? `vg:${vg}` : peer ? `peer:${peer}` : `id:${p.id}`;
      groups.add(key);
    }
    return groups.size;
  }, [standaloneProjects]);

  const completedItemsCount = useMemo(() => {
    const setsDone = userSets.filter((s) => isSetCompleted(s, setSubProjectsMap[s.id] || [])).length;
    const standaloneDone = standaloneProjects.filter((p) => !isAiVkProject(p) && isItemCompletedStatus(p.status)).length;
    return setsDone + standaloneDone;
  }, [userSets, setSubProjectsMap, standaloneProjects]);

  const filteredStandaloneProjects = useMemo(() => {
    return standaloneProjects.filter(p => {
      const isAi = isAiVkProject(p);
      if (activeFilter === "ai_vk") {
        if (!isAi) return false;
      } else {
        // Keep AI estimates completely out of main manual "Проекты" tabs
        if (isAi) return false;
      }

      if (!matchesSearchAndManager(p, false)) return false;

      if (selectedMonth !== "all") {
        const raw = p.createdAt || (p as any).updatedAt || (p as any).savedAt;
        const pMonth = raw ? new Date(raw).toISOString().slice(0, 7) : "";
        if (pMonth !== selectedMonth) return false;
      }

      if (activeFilter === "ai_vk") return true;
      if (activeFilter === "completed") {
        return isItemCompletedStatus(p.status);
      }
      if (activeFilter === "all") return true;
      if (activeFilter === "sets") return false;
      
      const pStatus = p.status || "draft";
      if (activeFilter === "draft") {
        return pStatus === "draft" || pStatus === "returned";
      }
      if (activeFilter === "transferred") {
        return pStatus === "transferred" || pStatus === "production_transferred" || pStatus === "accepted" || pStatus === "accepted_with_revisions";
      }
      return pStatus === activeFilter;
    });
  }, [standaloneProjects, searchQuery, selectedManagerId, activeFilter, selectedMonth, companyEmployees]);

  // Auto-purge projects in trash older than 30 days
  useEffect(() => {
    if (!companyId || localProjects.length === 0) return;
    const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    const expired = localProjects.filter(p => {
      if (!p.isDeleted && p.status !== "deleted") return false;
      const delTime = p.deletedAt ? new Date(p.deletedAt).getTime() : 0;
      return delTime > 0 && (now - delTime) > THIRTY_DAYS_MS;
    });

    if (expired.length > 0) {
      const batch = writeBatch(db);
      expired.forEach(p => {
        batch.delete(doc(db, "companies", companyId, "projects", p.id));
        if (onDeleteProject) onDeleteProject(p.id);
      });
      batch.commit().catch(() => {});
      setLocalProjects(prev => prev.filter(p => !expired.some(e => e.id === p.id)));
    }
  }, [companyId, localProjects]);

  const trashProjects = useMemo(() => {
    return localProjects.filter(p => (p.isDeleted || p.status === "deleted") && !deletedProjects.has(p.id));
  }, [localProjects, deletedProjects]);

  const sortedTrashProjects = useMemo(() => {
    const result = [...trashProjects];
    result.sort((a, b) => {
      const timeA = getProjectTimestamp(a);
      const timeB = getProjectTimestamp(b);
      return timeB - timeA;
    });
    return result;
  }, [trashProjects]);

  const sortedDisplaySets = useMemo(() => {
    const result = [...filteredDisplaySets];
    result.sort((a, b) => {
      const timeA = getProjectTimestamp(a);
      const timeB = getProjectTimestamp(b);

      const subA = setSubProjectsMap[a.id] || [];
      const totalA = subA.length > 0 
        ? subA.reduce((sum: number, p: any) => sum + Number(p.totalPrice || (p.data?.results ? Object.values(p.data.results).reduce((acc: number, r: any) => acc + Number(r.totalPrice || 0), 0) : 0)), 0)
        : Number(a.totalPrice || 0);

      const subB = setSubProjectsMap[b.id] || [];
      const totalB = subB.length > 0 
        ? subB.reduce((sum: number, p: any) => sum + Number(p.totalPrice || (p.data?.results ? Object.values(p.data.results).reduce((acc: number, r: any) => acc + Number(r.totalPrice || 0), 0) : 0)), 0)
        : Number(b.totalPrice || 0);

      if (sortBy === "date-desc") {
        return timeB - timeA;
      } else if (sortBy === "date-asc") {
        return timeA - timeB;
      } else if (sortBy === "price-desc") {
        return totalB - totalA;
      } else if (sortBy === "price-asc") {
        return totalA - totalB;
      }
      return 0;
    });
    return result;
  }, [filteredDisplaySets, sortBy, setSubProjectsMap]);

  const sortedStandaloneProjects = useMemo(() => {
    const result = [...filteredStandaloneProjects];
    result.sort((a, b) => {
      const timeA = getProjectTimestamp(a);
      const timeB = getProjectTimestamp(b);

      const priceA = Number(a.totalPrice || (a.data?.results ? Object.values(a.data.results).reduce((acc: number, r: any) => acc + Number(r.totalPrice || 0), 0) : 0));
      const priceB = Number(b.totalPrice || (b.data?.results ? Object.values(b.data.results).reduce((acc: number, r: any) => acc + Number(r.totalPrice || 0), 0) : 0));

      if (sortBy === "date-desc") {
        return timeB - timeA;
      } else if (sortBy === "date-asc") {
        return timeA - timeB;
      } else if (sortBy === "price-desc") {
        return priceB - priceA;
      } else if (sortBy === "price-asc") {
        return priceA - priceB;
      }
      return 0;
    });
    return result;
  }, [filteredStandaloneProjects, sortBy]);

  const computeProjectPrice = (p: any): number => {
    if (!p) return 0;
    const direct = Number(p.totalPrice || p.data?.totalPrice || 0);
    if (direct > 0) return direct;
    if (p.data?.results && typeof p.data.results === "object") {
      return Number(
        (Object.values(p.data.results) as any[]).reduce(
          (acc: number, r: any) => acc + Number(r?.totalPrice || 0),
          0
        )
      );
    }
    return 0;
  };

  const extractProjectDealId = (p: any): string | null => {
    if (!p) return null;
    const idMatch = typeof p.id === "string" ? p.id.match(/^b24_(?:deal_)?(\d+)/) : null;
    const explicitlyUnlinked = p.bitrix24DealId === null && p.b24DealId === null && !idMatch;
    if (explicitlyUnlinked) return null;
    const raw =
      p.bitrix24DealId ||
      p.b24DealId ||
      p.dealId ||
      p.data?.bitrix24DealId ||
      p.data?.b24DealId ||
      p.data?.dealId ||
      (idMatch ? idMatch[1] : null) ||
      (typeof p.setId === "string" && p.setId.startsWith("b24_deal_") ? p.setId.replace("b24_deal_", "") : null);
    return raw ? String(raw).trim() : null;
  };

  const groupedStandaloneCards = useMemo(() => {
    const byId = new Map<string, Project>();
    for (const p of projects) {
      if (p?.id) byId.set(String(p.id), p);
    }

    const resolveRootGroupKey = (proj: Project): { groupKey: string; dealId: string | null } => {
      const directDealId = extractProjectDealId(proj);
      if (directDealId) {
        return { groupKey: `deal_${directDealId}`, dealId: directDealId };
      }

      const visited = new Set<string>();
      let curr: any = proj;
      let foundDealId: string | null = null;
      let foundGroupId: string | null = null;
      let rootId = String(proj.id);

      while (curr && !visited.has(String(curr.id))) {
        visited.add(String(curr.id));
        rootId = String(curr.id);

        const dId = extractProjectDealId(curr);
        if (dId) {
          foundDealId = dId;
          break;
        }
        const vg = curr.variantGroupId || curr.data?.variantGroupId;
        if (vg && !foundGroupId) {
          foundGroupId = String(vg);
        }

        const parentId =
          curr.originalProjectId ||
          curr.parentProjectId ||
          curr.data?.originalProjectId ||
          curr.data?.parentProjectId;
        if (parentId && byId.has(String(parentId))) {
          curr = byId.get(String(parentId));
        } else {
          if (parentId && !foundGroupId) {
            // Preserve link even if parent project was deleted
            foundGroupId = `vg_${String(parentId)}`;
          }
          break;
        }
      }

      if (foundDealId) {
        return { groupKey: `deal_${foundDealId}`, dealId: foundDealId };
      }
      if (foundGroupId) {
        return { groupKey: `vgroup_${foundGroupId}`, dealId: null };
      }
      return { groupKey: `single_${rootId}`, dealId: null };
    };

    // Pass 1: link projects sharing variantGroupId or originalProjectId via Union-Find
    const parentMap = new Map<string, string>();
    const find = (x: string): string => {
      if (!parentMap.has(x)) parentMap.set(x, x);
      let root = x;
      while (parentMap.get(root) !== root) root = parentMap.get(root)!;
      let cur = x;
      while (parentMap.get(cur) !== root) {
        const next = parentMap.get(cur)!;
        parentMap.set(cur, root);
        cur = next;
      }
      return root;
    };
    const union = (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parentMap.set(ra, rb);
    };

    const metaById = new Map<string, { dealId: string | null; key: string }>();
    for (const p of sortedStandaloneProjects) {
      const id = String(p.id);
      const resolved = resolveRootGroupKey(p);
      metaById.set(id, { dealId: resolved.dealId, key: resolved.groupKey });
      find(id);
      union(id, `KEY::${resolved.groupKey}`);

      const vg = (p as any).variantGroupId || p.data?.variantGroupId;
      if (vg) union(id, `VG::${String(vg)}`);

      const origId = (p as any).originalProjectId || p.data?.originalProjectId;
      if (origId) union(id, `ID::${String(origId)}`);
      union(id, `ID::${id}`);
    }

    const groupsMap = new Map<string, { groupKey: string; dealId: string | null; variants: Project[] }>();
    for (const p of sortedStandaloneProjects) {
      const id = String(p.id);
      const ufRoot = find(id);
      const meta = metaById.get(id)!;
      if (!groupsMap.has(ufRoot)) {
        groupsMap.set(ufRoot, { groupKey: meta.key, dealId: meta.dealId, variants: [] });
      }
      const g = groupsMap.get(ufRoot)!;
      if (!g.dealId && meta.dealId) g.dealId = meta.dealId;
      g.variants.push(p);
    }

    const result: Array<{ groupKey: string; dealId: string | null; variants: Project[] }> = [];

    for (const group of groupsMap.values()) {
      let cleanedVariants = group.variants;

      if (group.dealId && cleanedVariants.length > 1) {
        const hasRealVariant = cleanedVariants.some((v: any) => {
          const price = computeProjectPrice(v);
          const hasRes = Boolean(v.data?.results && Object.keys(v.data.results).length > 0);
          const hasScene = Boolean(v.constructorScene || v.data?.constructorScene);
          return (price > 0 || hasRes || hasScene) && String(v.id) !== `b24_deal_${group.dealId}`;
        });

        if (hasRealVariant) {
          cleanedVariants = cleanedVariants.filter((v: any) => {
            const isDefaultPlaceholder = String(v.id) === `b24_deal_${group.dealId}`;
            const price = computeProjectPrice(v);
            const hasRes = Boolean(v.data?.results && Object.keys(v.data.results).length > 0);
            const hasScene = Boolean(v.constructorScene || v.data?.constructorScene);
            if (isDefaultPlaceholder && price === 0 && !hasRes && !hasScene) {
              return false;
            }
            return true;
          });
        }
      }

      if (cleanedVariants.length > 1) {
        cleanedVariants = [...cleanedVariants].sort((a, b) => getProjectTimestamp(a) - getProjectTimestamp(b));
      }

      if (cleanedVariants.length > 0) {
        result.push({
          ...group,
          variants: cleanedVariants,
        });
      }
    }

    return result;
  }, [sortedStandaloneProjects]);

  const totalItemsCount = sortedDisplaySets.length + groupedStandaloneCards.length;

  return (
    <div className="p-4 md:p-8" onClick={() => setOpenMenuId(null)}>
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <FolderOpen className="w-8 h-8 text-blue-600" />
            <h1 className="text-3xl font-bold text-gray-900">
              Проекты и Комплекты
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSelectionMode && (
              <button
                onClick={handleCreateSet}
                disabled={isCreatingSet}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-indigo-100 animate-in zoom-in duration-300 disabled:opacity-50"
              >
                {isCreatingSet ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Combine className="w-4 h-4" />
                )}
                {isCreatingSet ? "Создание..." : `Создать комплект (${selectedProjectIds.size})`}
              </button>
            )}

            <div className="relative w-full md:w-64">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="block w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                placeholder="Поиск по названию, менеджеру, договору..."
              />
            </div>

            {userRole === "admin" && (
              <div className="relative w-full md:w-56">
                <select
                  value={selectedManagerId}
                  onChange={(e) => setSelectedManagerId(e.target.value)}
                  className="block w-full px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold text-gray-700"
                >
                  <option value="">Все менеджеры</option>
                  {companyEmployees.map((emp) => (
                    <option key={emp.uid} value={emp.uid}>
                      {emp.name || emp.displayName || emp.email || "Без имени"}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative w-full md:w-48">
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="block w-full px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold text-gray-700"
              >
                <option value="all">Все месяцы</option>
                {uniqueMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatMonth(m)}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative w-full md:w-52">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="block w-full px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all font-bold text-gray-700"
              >
                <option value="date-desc">Сначала новые (дата ↓)</option>
                <option value="date-asc">Сначала старые (дата ↑)</option>
                <option value="price-desc">Сначала дорогие (сумма ↓)</option>
                <option value="price-asc">Сначала дешевые (сумма ↑)</option>
              </select>
            </div>

            <div className="flex bg-gray-100 p-1 rounded-xl overflow-x-auto">
              {(["all", "draft", "sent", "transferred", "completed", "sets", "ai_vk", "trash"] as const).map(
                (filter) => (
                  <button
                    key={filter}
                    onClick={() => {
                      setActiveFilter(filter);
                      setIsSelectionMode(false);
                      setSelectedProjectIds(new Set());
                    }}
                    className={cn(
                      "px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5",
                      activeFilter === filter
                        ? filter === "trash"
                          ? "bg-red-600 text-white shadow-xs"
                          : filter === "ai_vk"
                            ? "bg-violet-600 text-white shadow-xs"
                            : filter === "completed"
                              ? "bg-emerald-600 text-white shadow-xs"
                              : "bg-white text-blue-600 shadow-xs"
                        : filter === "trash"
                          ? "text-red-500 hover:text-red-700 hover:bg-red-50"
                          : filter === "ai_vk"
                            ? "text-violet-700 hover:text-violet-900 hover:bg-violet-50"
                            : filter === "completed"
                              ? "text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50"
                              : "text-gray-500 hover:text-gray-700",
                    )}
                  >
                    {filter === "all" && "Все"}
                    {filter === "draft" && "Черновики"}
                    {filter === "sent" && "Оформленные"}
                    {filter === "sets" && "Комплекты"}
                    {filter === "transferred" && "Переданные"}
                    {filter === "completed" && (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Завершенные ({completedItemsCount})</span>
                      </>
                    )}
                    {filter === "ai_vk" && (
                      <>
                        <Bot className="w-3.5 h-3.5" />
                        <span>Расчеты ИИ ({aiVkGroupCount})</span>
                      </>
                    )}
                    {filter === "trash" && (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Корзина ({trashProjects.length})</span>
                      </>
                    )}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>

        {activeFilter === "trash" ? (
          <div className="space-y-6">
            <div className="bg-red-50/70 border border-red-200 rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-red-950">Корзина удаленных проектов</h2>
                  <p className="text-xs text-red-700 mt-0.5">
                    Удаленные проекты хранятся 30 дней, после чего автоматически и безвозвратно стираются из всех баз данных.
                  </p>
                </div>
              </div>

              {sortedTrashProjects.length > 0 && (
                <button
                  onClick={handleEmptyTrash}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black shadow-md shadow-red-500/20 transition-all cursor-pointer flex items-center gap-2 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Очистить корзину ({sortedTrashProjects.length})</span>
                </button>
              )}
            </div>

            {sortedTrashProjects.length === 0 ? (
              <div className="bg-white p-12 rounded-3xl border border-gray-100 text-center shadow-sm">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
                <h3 className="text-base font-bold text-gray-800">Корзина пуста</h3>
                <p className="text-xs text-gray-400 mt-1">Здесь нет удаленных проектов</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in duration-200">
                {sortedTrashProjects.map((p) => {
                  const now = Date.now();
                  const delTime = p.deletedAt ? new Date(p.deletedAt).getTime() : now;
                  const daysLeft = Math.max(0, 30 - Math.floor((now - delTime) / (1000 * 60 * 60 * 24)));
                  const price = Number(p.totalPrice || (p.data?.results ? Object.values(p.data.results).reduce((acc: number, r: any) => acc + Number(r.totalPrice || 0), 0) : 0));

                  return (
                    <div key={p.id} className="bg-white p-5 rounded-3xl border border-red-200 shadow-xs flex flex-col justify-between space-y-4 relative">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-1 bg-red-50 text-red-700 rounded-xl text-[10px] font-black uppercase tracking-wider border border-red-100">
                            В корзине • Очистится через {daysLeft} дн.
                          </span>
                          <span className="text-[11px] text-gray-400">
                            {p.deletedAt ? new Date(p.deletedAt).toLocaleDateString("ru-RU") : "Недавно"}
                          </span>
                        </div>

                        <h3 className="text-base font-black text-gray-900 line-clamp-2">{p.name || "Без названия"}</h3>
                        
                        <div className="flex items-center justify-between text-xs text-gray-500 pt-1">
                          <span>Сумма проекта:</span>
                          <strong className="text-sm font-black text-gray-900">{price.toLocaleString("ru-RU")} ₽</strong>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                        <button
                          onClick={() => handleRestoreProject(p.id)}
                          className="flex-1 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-xs font-extrabold transition-all cursor-pointer text-center"
                        >
                          Восстановить
                        </button>
                        <button
                          onClick={() => {
                            showConfirm(
                              "Безвозвратное удаление",
                              `Вы уверены, что хотите навсегда стереть проект "${p.name}"? Это действие невозможно отменить.`,
                              () => handlePermanentProjectDelete(p.id)
                            );
                          }}
                          className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl text-xs font-bold transition-all cursor-pointer text-center"
                          title="Удалить навсегда"
                        >
                          Удалить навсегда
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : loading || loadingSets ? (
          <div className="flex items-center justify-center h-64">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : totalItemsCount === 0 ? (
          <div className="bg-white p-12 rounded-3xl border border-gray-100 text-center shadow-sm">
            {activeFilter === "ai_vk" ? (
              <>
                <Bot className="w-16 h-16 text-violet-200 mx-auto mb-4" />
                <h2 className="text-xl font-bold text-gray-900 mb-2">
                  Пока нет расчетов ИИ
                </h2>
                <p className="text-gray-500">
                  Когда ИИ-менеджер ВКонтакте рассчитает мебель для покупателя, проект с вариантами появится здесь
                </p>
              </>
            ) : activeFilter === "completed" ? (
              <>
                <CheckCircle2 className="w-16 h-16 text-emerald-200 mx-auto mb-4" />
                <h2 className="text-xl font-bold text-gray-900 mb-2">
                  Нет завершенных заказов
                </h2>
                <p className="text-gray-500">
                  Отмечайте выполненные проекты как «Завершенные» через меню карточки — они отобразятся здесь списком
                </p>
              </>
            ) : (
              <>
                <FileText className="w-16 h-16 text-gray-200 mx-auto mb-4" />
                <h2 className="text-xl font-bold text-gray-900 mb-2">
                  Ничего не найдено
                </h2>
                <p className="text-gray-500">В этой категории пока нет проектов или комплектов</p>
              </>
            )}
          </div>
        ) : activeFilter === "completed" ? (
          (() => {
            type CompletedRow = {
              id: string;
              isSet: boolean;
              rawItem: any;
              subProjs: Project[];
              title: string;
              contractNumber: string;
              partnerName: string | null;
              clientLabel: string | null;
              managerName: string;
              dealId: string | null;
              dateTs: number;
              statusLabel: string;
              totalPrice: number;
            };

            const rows: CompletedRow[] = [];

            for (const setItem of sortedDisplaySets) {
              const subProjs = setSubProjectsMap[setItem.id] || [];
              const setTotal = subProjs.length > 0
                ? subProjs.reduce((sum: number, p: any) => sum + computeProjectPrice(p), 0)
                : Number(setItem.totalPrice || 0);
              const employee = companyEmployees.find(
                (emp) => emp.uid === setItem.createdBy || emp.id === setItem.createdBy,
              );
              const managerName = employee
                ? employee.name || employee.displayName || employee.email
                : setItem.createdByName || "Пользователь";
              const partnerName = resolvePartnerDisplayName(setItem, subProjs);
              const clientLabel =
                String(
                  setItem.clientInfo?.name ||
                  setItem.clientName ||
                  setItem.clientInfo?.phone ||
                  subProjs.map((p: any) => p.clientInfo?.name || p.clientInfo?.phone).find(Boolean) ||
                  ""
                ).trim() || null;

              rows.push({
                id: `set:${setItem.id}`,
                isSet: true,
                rawItem: setItem,
                subProjs,
                title: setItem.name || `Комплект №${setItem.contractNumber || String(setItem.id).slice(0, 6)}`,
                contractNumber: String(setItem.contractNumber || setItem.data?.contractNumber || ""),
                partnerName,
                clientLabel,
                managerName,
                dealId: extractProjectDealId(setItem) || subProjs.map(extractProjectDealId).find(Boolean) || null,
                dateTs: getProjectTimestamp(setItem),
                statusLabel: formatStatusLabelRu(setItem.status || (isSetCompleted(setItem, subProjs) ? "completed" : "sent")),
                totalPrice: setTotal,
              });
            }

            for (const cardGroup of groupedStandaloneCards) {
              const primary = cardGroup.variants.find((v) => computeProjectPrice(v) > 0) || cardGroup.variants[0];
              const pPrice = computeProjectPrice(primary);
              const employee = companyEmployees.find(
                (emp) =>
                  emp.uid === primary.createdBy ||
                  emp.id === primary.createdBy ||
                  (primary.createdByName &&
                    (emp.name === primary.createdByName || emp.displayName === primary.createdByName)),
              );
              const managerName = employee
                ? employee.name || employee.displayName || employee.email
                : primary.createdByName || "Пользователь";
              const partnerName = resolvePartnerDisplayName(primary, cardGroup.variants);
              const clientLabel =
                String(
                  primary.clientInfo?.name ||
                  primary.data?.clientName ||
                  primary.clientInfo?.phone ||
                  primary.data?.clientPhone ||
                  ""
                ).trim() || null;

              rows.push({
                id: `proj:${cardGroup.groupKey}`,
                isSet: false,
                rawItem: primary,
                subProjs: cardGroup.variants,
                title: primary.name || `Проект #${String(primary.id).slice(0, 6)}`,
                contractNumber: String((primary as any).contractNumber || primary.data?.contractNumber || ""),
                partnerName,
                clientLabel,
                managerName,
                dealId: cardGroup.dealId || extractProjectDealId(primary) || null,
                dateTs: getProjectTimestamp(primary),
                statusLabel: formatStatusLabelRu(primary.status),
                totalPrice: pPrice,
              });
            }

            rows.sort((a, b) => {
              if (sortBy === "date-desc") return b.dateTs - a.dateTs;
              if (sortBy === "date-asc") return a.dateTs - b.dateTs;
              if (sortBy === "price-desc") return b.totalPrice - a.totalPrice;
              if (sortBy === "price-asc") return a.totalPrice - b.totalPrice;
              return 0;
            });

            return (
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
                <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Завершенные заказы ({rows.length})</span>
                  </div>
                  <div className="text-xs font-semibold text-slate-500 tabular-nums">
                    Итого: {rows.reduce((s, r) => s + (r.totalPrice || 0), 0).toLocaleString("ru-RU")} ₽
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/40 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-3.5">Проект / Комплект</th>
                        <th className="py-2.5 px-3">Партнёр / Клиент</th>
                        <th className="py-2.5 px-3">Менеджер</th>
                        <th className="py-2.5 px-3">CRM</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Дата</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Статус</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Сумма</th>
                        <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Действия</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {rows.map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => {
                            if (row.isSet) {
                              if (onCreateSet && row.subProjs.length > 0) {
                                onCreateSet(row.subProjs, row.rawItem);
                              } else if (row.subProjs[0]) {
                                onLoadProject(row.subProjs[0]);
                              }
                            } else {
                              onLoadProject(row.rawItem);
                            }
                          }}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                        >
                          <td className="py-2.5 px-3.5 max-w-[260px]">
                            <div className="font-bold text-slate-900 truncate" title={row.title}>
                              {row.title}
                            </div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                              <span>{row.isSet ? `Комплект (${row.subProjs.length})` : row.subProjs.length > 1 ? `Проект (${row.subProjs.length} вар.)` : "Проект"}</span>
                              {row.contractNumber && <span>№ {row.contractNumber}</span>}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 max-w-[190px]">
                            {row.partnerName ? (
                              <div className="font-semibold text-indigo-700 truncate" title={row.partnerName}>
                                Партнёр: {row.partnerName}
                              </div>
                            ) : row.clientLabel ? (
                              <div className="text-slate-700 truncate" title={row.clientLabel}>
                                {row.clientLabel}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 font-medium max-w-[150px] truncate" title={row.managerName}>
                            {row.managerName}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-600">
                            {row.dealId ? `#${row.dealId}` : "—"}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap tabular-nums text-slate-600">
                            {row.dateTs > 0 ? new Date(row.dateTs).toLocaleDateString("ru-RU") : "—"}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap font-semibold text-emerald-700">
                            {row.statusLabel}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums font-bold text-slate-900">
                            {(row.totalPrice || 0).toLocaleString("ru-RU")} ₽
                          </td>
                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  if (row.isSet) {
                                    if (onCreateSet && row.subProjs.length > 0) {
                                      onCreateSet(row.subProjs, row.rawItem);
                                    } else if (row.subProjs[0]) {
                                      onLoadProject(row.subProjs[0]);
                                    }
                                  } else {
                                    onLoadProject(row.rawItem);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Открыть
                              </button>
                              {!row.isSet && (
                                <button
                                  type="button"
                                  onClick={() => onOpenSpecification(row.rawItem)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Спецификация
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleToggleCompletion(row.rawItem, row.isSet, row.subProjs)}
                                title="Вернуть в активные заказы"
                                className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-50 transition-colors shrink-0 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                              {!row.isSet && (userRole === "admin" || userRole === "supervisor") && (
                                <button
                                  type="button"
                                  onClick={(e) => handleDelete(e, row.rawItem.id)}
                                  title="Удалить проект в корзину"
                                  className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()
        ) : (
          <div className="space-y-8">
            {/* 1. SET CARDS LIST */}
            {sortedDisplaySets.length > 0 && (
              <div className="space-y-6">
                <div 
                  onClick={() => setIsSetsGroupCollapsed(!isSetsGroupCollapsed)}
                  className="flex items-center justify-between cursor-pointer hover:bg-indigo-50/50 p-3 rounded-2xl transition-colors border border-transparent hover:border-indigo-100 bg-indigo-50/20"
                >
                  <h2 className="text-sm font-bold text-indigo-950 uppercase tracking-wider flex items-center gap-2 select-none">
                    <Combine className="w-4 h-4 text-indigo-600" />
                    Комплекты проектов ({sortedDisplaySets.length})
                  </h2>
                  <div className="flex items-center gap-1.5 text-xs text-indigo-600 font-bold">
                    <span>{isSetsGroupCollapsed ? "Развернуть группу" : "Свернуть группу"}</span>
                    {isSetsGroupCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </div>
                </div>

                {!isSetsGroupCollapsed && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-6 animate-in fade-in duration-200">
                    {sortedDisplaySets.map((set) => {
                    const subProjects = setSubProjectsMap[set.id] || [];
                    const setTotal = subProjects.length > 0 
                      ? subProjects.reduce((sum: number, p: any) => sum + Number(p.totalPrice || (p.data?.results ? Object.values(p.data.results).reduce((acc: number, r: any) => acc + Number(r.totalPrice || 0), 0) : 0)), 0)
                      : Number(set.totalPrice || 0);

                    const employee = companyEmployees.find(emp => emp.uid === set.createdBy);
                    const displayManagerName = employee ? (employee.name || employee.displayName || employee.email) : (set.createdByName || "Пользователь");
                    const setStatus = set.status || (subProjects.length > 0 && subProjects.every((p: any) => p.status === "sent" || p.status === "formalized") ? "formalized" : "draft");
                    const isSetSent = setStatus === "sent" || setStatus === "formalized";
                    return (
                      <div 
                        key={set.id}
                        className="bg-white rounded-3xl border-2 border-indigo-100 hover:border-indigo-300 shadow-sm hover:shadow-xl transition-all overflow-visible relative flex flex-col justify-between"
                      >
                        {/* Beautifully Integrated Top Gradient Stripe */}
                        <div className="absolute -top-[2px] -left-[2px] -right-[2px] h-2 bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-600 rounded-t-2xl" />
                        
                        <div className="p-3.5 md:p-4 pt-5 md:pt-5 flex-1 flex flex-col justify-between">
                          <div>
                            {/* Header Row */}
                            <div className="flex items-start justify-between gap-3 mb-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0 font-bold shadow-inner">
                                  <Combine className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                                    <h3 className="font-bold text-gray-900 text-sm md:text-base truncate">
                                      {set.name || `Заказ №${set.contractNumber || set.id.slice(0, 6)}`}
                                    </h3>
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-100 text-indigo-700 flex items-center gap-1 flex-shrink-0">
                                      <Layers className="w-2.5 h-2.5" /> Комплект ({subProjects.length})
                                    </span>
                                    {set.contractNumber && (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-gray-100 text-gray-700 flex-shrink-0">
                                        № {set.contractNumber}
                                      </span>
                                    )}
                                    {(setStatus === "sent" || setStatus === "formalized") && (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 flex-shrink-0">
                                        Оформлен
                                      </span>
                                    )}
                                    {setStatus === "transferred" && (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-700 flex-shrink-0">
                                        Передан руководителю
                                      </span>
                                    )}
                                    {setStatus === "production_transferred" && (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-green-100 text-green-700 flex-shrink-0">
                                        Передан в производство
                                      </span>
                                    )}
                                    {setStatus === "returned" && (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-red-100 text-red-700 flex-shrink-0">
                                        Возвращен на доработку
                                      </span>
                                    )}
                                    {(setStatus === "accepted" || setStatus === "accepted_with_revisions") && (
                                      <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-700 flex-shrink-0">
                                        Принят производством
                                      </span>
                                    )}
                                    {(() => {
                                      const partnerLabel = resolvePartnerDisplayName(set, subProjects);
                                      if (!partnerLabel) return null;
                                      return (
                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70 flex items-center gap-1 flex-shrink-0">
                                          <Building2 className="w-3 h-3 text-indigo-500" />
                                          Партнёр: {partnerLabel}
                                        </span>
                                      );
                                    })()}
                                    {(setStatus === "production_transferred" || setStatus === "accepted" || setStatus === "accepted_with_revisions" || set.isPartnerOrder || set.originalSalonId) && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedOrderForChat({
                                            id: set.id,
                                            name: set.name || `Заказ №${set.contractNumber || set.id.slice(0, 6)}`,
                                            partnerCompanyId: set.isPartnerOrder ? set.originalSalonId : (set.targetManufacturerId || set.manufacturerId || (set as any).sourceCompanyId || ''),
                                            partnerCompanyName: resolvePartnerDisplayName(set, subProjects) || (set.isPartnerOrder ? "Салон-партнер" : "Производство"),
                                            partnerDealId: set.bitrix24DealId || null
                                          });
                                        }}
                                        className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                                      >
                                        <MessageSquare className="w-3 h-3 text-blue-600" />
                                        <span>Чат {set.isPartnerOrder ? "с салоном" : "с производством"}</span>
                                      </button>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-3 text-[11px] text-gray-500 flex-wrap">
                                    <span className="flex items-center gap-1">
                                      <Calendar className="w-3 h-3 text-gray-400" />
                                      {new Date(set.createdAt).toLocaleDateString("ru-RU")}
                                    </span>
                                    {(() => {
                                      const isCurrentUser = set.createdBy === userId || (currentUser && (set.createdBy === currentUser.uid || set.createdBy === currentUser.id));
                                      const setAvatarLetter = (displayManagerName?.charAt(0) || "U").toUpperCase();
                                      const employeeAvatar = employee?.avatarUrl || employee?.photoURL || employee?.photoUrl || employee?.avatar || employee?.photo;
                                      const rawSetPhoto = set.data?.createdByPhoto || set.createdByPhoto;
                                      const isStaleOwnerPhoto = rawSetPhoto && String(rawSetPhoto).includes("5a5a9e3f1a7d2d03790ce321d13c2591") && !String(displayManagerName || "").toLowerCase().includes("бобкин");
                                      const safeSetPhoto = (!employee || employeeAvatar) && !isStaleOwnerPhoto ? rawSetPhoto : null;
                                      const setAvatarUrl = (isCurrentUser ? (currentUser?.photoURL || currentUser?.avatarUrl || currentUser?.photoUrl || currentUser?.photo) : null) || employeeAvatar || safeSetPhoto;
                                      return (
                                        <span className="flex items-center gap-1.5">
                                          <div className="w-4.5 h-4.5 rounded-full overflow-hidden bg-gray-200 flex items-center justify-center text-[9px] font-bold text-gray-600 shrink-0 ring-1 ring-gray-300/60">
                                            {setAvatarUrl ? (
                                              <img src={setAvatarUrl} alt={displayManagerName} className="w-full h-full object-cover" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }} />
                                            ) : (
                                              setAvatarLetter
                                            )}
                                          </div>
                                          <span className="font-semibold text-gray-700">{displayManagerName}</span>
                                        </span>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 flex-shrink-0">
                                <div className="text-right">
                                  <div className="text-[10px] text-gray-400 font-bold uppercase">Сумма комплекта</div>
                                  <div className="text-lg md:text-xl font-extrabold text-indigo-700">
                                    {(setTotal || 0).toLocaleString()} ₽
                                  </div>
                                </div>

                                {/* Menu */}
                                <div className="relative">
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenMenuId(openMenuId === set.id ? null : set.id);
                                    }}
                                    className="p-2 hover:bg-gray-100 rounded-xl transition-colors text-gray-500"
                                  >
                                    <MoreVertical className="w-5 h-5" />
                                  </button>

                                  {openMenuId === set.id && (
                                    <div className="absolute right-0 top-full mt-1 w-56 bg-white rounded-2xl shadow-xl border border-gray-100 py-2 z-50 animate-in fade-in zoom-in-95 duration-100">
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenMenuId(null);
                                          if (onCreateSet && subProjects.length > 0) {
                                            onCreateSet(subProjects, set);
                                          }
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-xs font-semibold text-gray-700 hover:bg-indigo-50 hover:text-indigo-600 flex items-center gap-2"
                                      >
                                        <ClipboardList className="w-4 h-4 text-indigo-500" />
                                        {isSetSent ? "Внести изменения в спецификацию" : "Оформить комплект"}
                                      </button>

                                      {!isSetSent && onOpenSetProposal && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(null);
                                            onOpenSetProposal(set, subProjects);
                                          }}
                                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-gray-700 hover:bg-indigo-50 hover:text-indigo-600 flex items-center gap-2"
                                        >
                                          <FileText className="w-4 h-4 text-emerald-500" />
                                          Комм. предложение (КП)
                                        </button>
                                      )}

                                      {(userRole === "admin" || userRole === "supervisor") && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(null);
                                            setSelectedSetForDealAnalysis({ ...set, projects: subProjects });
                                          }}
                                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 flex items-center gap-2"
                                        >
                                          <TrendingUp className="w-4 h-4 text-indigo-500" />
                                          Анализ сделки
                                        </button>
                                      )}

                                      {setStatus === "sent" && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(null);
                                            handleConfirmTransferToProduction(set, subProjects);
                                          }}
                                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 flex items-center gap-2"
                                        >
                                          <Send className="w-4 h-4 text-emerald-500" />
                                          Передать комплект в работу
                                        </button>
                                      )}

                                      {(userRole === "admin" || userRole === "supervisor") && (setStatus === "sent" || setStatus === "production_transferred") && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(null);
                                            setReturnOrderModal({ item: set, isSet: true });
                                          }}
                                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                                        >
                                          <AlertTriangle className="w-4 h-4 text-rose-500" />
                                          Вернуть на доработку
                                        </button>
                                      )}

                                      {(setStatus === "production_transferred" || setStatus === "accepted" || setStatus === "accepted_with_revisions" || set.isPartnerOrder || set.originalSalonId) && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(null);
                                            setSelectedOrderForChat({
                                              id: set.id,
                                              name: set.name || `Заказ №${set.contractNumber || set.id.slice(0, 6)}`,
                                              partnerCompanyId: set.isPartnerOrder ? set.originalSalonId : (set.targetManufacturerId || set.manufacturerId || (set as any).sourceCompanyId || ''),
                                              partnerCompanyName: set.isPartnerOrder ? (set.originalSalonName || "Салон-партнер") : "Производство",
                                              partnerDealId: set.bitrix24DealId || null
                                            });
                                          }}
                                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-2"
                                        >
                                          <MessageSquare className="w-4 h-4 text-blue-500" />
                                          Чат {set.isPartnerOrder ? "с салоном" : "с производством"}
                                        </button>
                                      )}

                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenMenuId(null);
                                          handleRenameSet(set);
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-2"
                                      >
                                        <Edit2 className="w-4 h-4 text-gray-500" />
                                        Переименовать
                                      </button>

                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenMenuId(null);
                                          setAddProjectToSetModal(set);
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 flex items-center gap-2"
                                      >
                                        <FolderPlus className="w-4 h-4 text-blue-500" />
                                        Добавить проект в комплект
                                      </button>

                                      {(userRole === "manager" || userRole === "admin") && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedBitrixProject(set);
                                            setOpenMenuId(null);
                                          }}
                                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-orange-600 hover:bg-orange-50 flex items-center gap-2"
                                        >
                                          <Send className="w-4 h-4" />
                                          Bitrix24
                                        </button>
                                      )}

                                      {!isSetSent && (userRole === "manager" || userRole === "admin") && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedTransferProject(set);
                                            setOpenMenuId(null);
                                          }}
                                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-2"
                                        >
                                          <Send className="w-4 h-4" />
                                          Отдать комплект
                                        </button>
                                      )}

                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenMenuId(null);
                                          handleToggleCompletion(set, true, subProjects);
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-2"
                                      >
                                        {isSetCompleted(set, subProjects) ? (
                                          <>
                                            <RotateCcw className="w-4 h-4" />
                                            Вернуть в работу
                                          </>
                                        ) : (
                                          <>
                                            <CheckCircle2 className="w-4 h-4" />
                                            Отметить завершенным
                                          </>
                                        )}
                                      </button>

                                      <div className="my-1 border-t border-gray-100" />

                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setOpenMenuId(null);
                                          handleDissolveSet(set);
                                        }}
                                        className="w-full text-left px-4 py-2.5 text-xs font-semibold text-amber-600 hover:bg-amber-50 flex items-center gap-2"
                                      >
                                        <Unlink className="w-4 h-4" />
                                        Расформировать комплект
                                      </button>

                                      {(!isSetSent || userRole === "admin" || userRole === "supervisor") && (
                                        <button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setOpenMenuId(null);
                                            handleDeleteSetWithProjects(set, subProjects);
                                          }}
                                          className="w-full text-left px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-2"
                                        >
                                          <Trash2 className="w-4 h-4" />
                                          Удалить комплект и все проекты
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Nested Sub-Projects List */}
                            <div className="mt-4 pt-3 border-t border-indigo-100/60">
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-[11px] font-bold text-indigo-900/80 uppercase tracking-wider flex items-center gap-1.5">
                                  <Layers className="w-3.5 h-3.5 text-indigo-500" /> Входящие проекты ({subProjects.length}):
                                </span>
                                <button
                                  onClick={() => {
                                    setCollapsedSetIds(prev => {
                                      const next = new Set(prev);
                                      if (next.has(set.id)) next.delete(set.id);
                                      else next.add(set.id);
                                      return next;
                                    });
                                  }}
                                  className="text-xs text-indigo-600 font-bold hover:underline flex items-center gap-1"
                                >
                                  {collapsedSetIds.has(set.id) ? (
                                    <>Показать ({subProjects.length}) <ChevronDown className="w-3.5 h-3.5" /></>
                                  ) : (
                                    <>Свернуть <ChevronUp className="w-3.5 h-3.5" /></>
                                  )}
                                </button>
                              </div>

                              {!collapsedSetIds.has(set.id) && (
                                <div className="space-y-2 mt-2">
                                  {subProjects.length === 0 ? (
                                    <div className="text-xs text-gray-400 italic p-3 bg-gray-50 rounded-2xl text-center">
                                      В этом комплекте нет активных проектов
                                    </div>
                                  ) : (
                                    subProjects.map((subProject) => {
                                      const projPrice = subProject.totalPrice || (subProject.data?.results ? Object.values(subProject.data.results).reduce((acc: number, r: any) => acc + (r.totalPrice || 0), 0) : 0);
                                      return (
                                        <div
                                          key={subProject.id}
                                          className="group/item flex items-center justify-between gap-3 p-3 bg-slate-50 hover:bg-indigo-50/60 rounded-2xl border border-slate-100 hover:border-indigo-200 transition-all"
                                        >
                                          <div className="flex items-center gap-3 min-w-0">
                                            <div className="w-8 h-8 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-indigo-600 flex-shrink-0 group-hover/item:border-indigo-300 shadow-2xs">
                                              <FileText className="w-4 h-4" />
                                            </div>
                                            <div className="min-w-0">
                                              <div className="font-bold text-gray-900 text-sm truncate">
                                                {subProject.name || "Без названия"}
                                              </div>
                                              <div className="text-xs text-indigo-600 font-extrabold">
                                                {(projPrice || 0).toLocaleString()} ₽
                                              </div>
                                            </div>
                                          </div>

                                          <div className="flex items-center gap-2 flex-shrink-0">
                                            <button
                                              onClick={() => onLoadProject(subProject)}
                                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
                                              title="Открыть проект для редактирования"
                                            >
                                              <span>Открыть</span>
                                              <ArrowRight className="w-3.5 h-3.5" />
                                            </button>

                                            <button
                                              onClick={() => handleUnlinkProject(subProject, set)}
                                              className="p-1.5 hover:bg-amber-100 text-amber-700 rounded-xl transition-colors text-xs font-medium"
                                              title="Исключить из комплекта"
                                            >
                                              <Unlink className="w-3.5 h-3.5" />
                                            </button>

                                            {onDeleteProject && (
                                              <button
                                                onClick={() => {
                                                  showConfirm(
                                                    "Удаление проекта",
                                                    `Вы уверены, что хотите удалить проект "${subProject.name}"?`,
                                                    () => handleSingleProjectDelete(subProject.id)
                                                  );
                                                }}
                                                className="p-1.5 hover:bg-red-100 text-red-600 rounded-xl transition-colors"
                                                title="Удалить проект"
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Revision warning banner */}
                          {setStatus === "returned" && set.revisionComment && (
                            <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 shadow-2xs">
                              <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5 animate-bounce" />
                              <div className="space-y-1">
                                <div className="text-xs font-black text-red-950 uppercase tracking-wider">Возвращен на доработку</div>
                                <div className="text-xs text-red-800 font-semibold">{set.revisionComment}</div>
                                <div className="text-[10px] text-red-500 font-medium">Пожалуйста, внесите необходимые правки и оформите спецификацию заново.</div>
                              </div>
                            </div>
                          )}

                          {/* Action Buttons Row for Set Card */}
                          {(setStatus === "draft" || setStatus === "returned" || setStatus === "sent") && (userRole === "manager" || userRole === "admin") && (
                            <div className="mt-5 pt-4 border-t border-indigo-50/80 flex items-center justify-end gap-3" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onCreateSet && subProjects.length > 0) {
                                    onCreateSet(subProjects, set);
                                  }
                                }}
                                className="h-10 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-100 shrink-0"
                              >
                                <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                                <span>{setStatus === "sent" ? "Внести изменения" : "Оформить комплект"}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            )}

            {/* 2. STANDALONE PROJECTS LIST */}
            {groupedStandaloneCards.length > 0 && (
              <div className="space-y-6">
                <div 
                  onClick={() => setIsStandaloneGroupCollapsed(!isStandaloneGroupCollapsed)}
                  className="flex items-center justify-between cursor-pointer hover:bg-gray-50 p-3 rounded-2xl transition-colors border border-transparent hover:border-gray-100 bg-gray-50/20"
                >
                  <h2 className="text-sm font-bold text-gray-700 uppercase tracking-wider flex items-center gap-2 select-none">
                    {activeFilter === "ai_vk" ? (
                      <>
                        <Bot className="w-4 h-4 text-violet-600" />
                        Расчеты ИИ ВКонтакте ({groupedStandaloneCards.length})
                      </>
                    ) : (
                      <>
                        <FileText className="w-4 h-4 text-blue-600" />
                        Отдельные проекты ({groupedStandaloneCards.length})
                      </>
                    )}
                  </h2>
                  <div className="flex items-center gap-1.5 text-xs text-gray-500 font-bold">
                    <span>{isStandaloneGroupCollapsed ? "Развернуть группу" : "Свернуть группу"}</span>
                    {isStandaloneGroupCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </div>
                </div>

                {!isStandaloneGroupCollapsed && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in duration-200">
                    {groupedStandaloneCards.map((cardGroup) => {
                      const { groupKey, dealId, variants } = cardGroup;
                      const hasMultipleVariants = variants.length > 1;
                      const savedActiveId = activeVariantByGroup[groupKey];
                      const defaultActiveVariant =
                        variants.find((v) => computeProjectPrice(v) > 0) || variants[0];
                      const project =
                        (savedActiveId && variants.find((v) => v.id === savedActiveId)) ||
                        defaultActiveVariant;

                      const checkedIds = (checkedVariantsByGroup[groupKey] || []).filter((id) =>
                        variants.some((v) => v.id === id)
                      );
                      const checkedVariants = variants.filter((v) => checkedIds.includes(v.id));
                      const checkedTotalPrice = checkedVariants.reduce(
                        (sum, v) => sum + computeProjectPrice(v),
                        0
                      );

                      const toggleVariantCheck = (e: React.MouseEvent, variantId: string) => {
                        e.stopPropagation();
                        setCheckedVariantsByGroup((prev) => {
                          const curr = prev[groupKey] || [];
                          const next = curr.includes(variantId)
                            ? curr.filter((id) => id !== variantId)
                            : [...curr, variantId];
                          return { ...prev, [groupKey]: next };
                        });
                      };

                      const toggleAllVariantsInCard = (e: React.MouseEvent) => {
                        e.stopPropagation();
                        setCheckedVariantsByGroup((prev) => {
                          const curr = (prev[groupKey] || []).filter((id) =>
                            variants.some((v) => v.id === id)
                          );
                          const next =
                            curr.length === variants.length ? [] : variants.map((v) => v.id);
                          return { ...prev, [groupKey]: next };
                        });
                      };

                      const isAiCard = activeFilter === "ai_vk" || isAiVkProject(project);
                      const cardVkPeerId =
                        getVkPeerIdFromProject(project) ||
                        variants.map(getVkPeerIdFromProject).find(Boolean) ||
                        "";
                      const cardClientPhone =
                        project.clientInfo?.phone ||
                        project.data?.clientPhone ||
                        variants.map((v) => v.clientInfo?.phone || v.data?.clientPhone).find(Boolean) ||
                        "";
                      const cardLeadTemp =
                        project.clientInfo?.leadTemperature ||
                        variants.map((v) => v.clientInfo?.leadTemperature).find(Boolean) ||
                        "";
                      const cardDisplayTitle = isAiCard
                        ? (project as any).aiGroupTitle || project.name
                        : project.name;
                      const variantPrices = variants
                        .map((v) => computeProjectPrice(v))
                        .filter((pr) => pr > 0);
                      const minVariantPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : 0;
                      const maxVariantPrice = variantPrices.length > 0 ? Math.max(...variantPrices) : 0;

                      return (
                    <div
                      key={groupKey}
                      onClick={() =>
                        isSelectionMode
                          ? toggleProjectSelection({} as any, project.id)
                          : onLoadProject(project)
                      }
                      className={cn(
                        "group bg-white p-3 sm:p-3.5 rounded-2xl border transition-all cursor-pointer relative flex flex-col justify-between",
                        selectedProjectIds.has(project.id)
                          ? "border-indigo-500 ring-2 ring-indigo-500/20 shadow-md"
                          : isAiCard
                          ? "border-violet-200/90 shadow-xs hover:shadow-lg hover:border-violet-400"
                          : hasMultipleVariants
                          ? "border-blue-200/90 shadow-xs hover:shadow-lg hover:border-blue-400"
                          : "border-gray-200/80 shadow-xs hover:shadow-lg hover:border-blue-300",
                      )}
                    >
                      {/* Row 1: Header */}
                      <div>
                        <div className="flex items-start gap-3 mb-2.5">
                          <div className={cn(
                            "w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-all",
                            isAiCard
                              ? "bg-violet-50 text-violet-600"
                              : project.status === "sent"
                                ? "bg-orange-50 text-orange-600"
                                : project.status === "transferred"
                                  ? "bg-blue-50 text-blue-600"
                                  : "bg-blue-50 text-blue-600"
                          )}>
                            {isAiCard ? (
                              <Bot className="w-5 h-5" />
                            ) : hasMultipleVariants ? (
                              <Layers className="w-5 h-5" />
                            ) : (
                              <FileText className="w-5 h-5" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="font-bold text-gray-900 truncate text-sm mb-0.5" title={cardDisplayTitle}>
                                {cardDisplayTitle}
                              </h3>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-gray-400 flex-wrap">
                              {isAiCard ? <Clock className="w-3 h-3 text-violet-400" /> : <Calendar className="w-3 h-3" />}
                              {(() => {
                                const raw = isAiCard
                                  ? (project as any).lastMessageAt || project.updatedAt || project.createdAt
                                  : project.createdAt || (project as any).updatedAt || (project as any).savedAt;
                                if (!raw) return "Нет даты";
                                const d = typeof raw === "object" && (raw as any)?.seconds 
                                  ? new Date((raw as any).seconds * 1000) 
                                  : new Date(raw);
                                if (isNaN(d.getTime()) || d.getFullYear() <= 1970) {
                                  return "Нет даты";
                                }
                                return isAiCard
                                  ? d.toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
                                  : d.toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
                              })()}
                              {dealId && (
                                <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 font-extrabold text-[10px] border border-blue-200/60">
                                  Сделка #{dealId}
                                </span>
                              )}
                            </div>
                            {isAiCard && (cardClientPhone || cardLeadTemp || (hasMultipleVariants && minVariantPrice > 0)) && (
                              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                                {cardClientPhone && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200/70 px-1.5 py-0.5 rounded-md">
                                    <Phone className="w-2.5 h-2.5 text-emerald-600" />
                                    {cardClientPhone}
                                  </span>
                                )}
                                {cardLeadTemp && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200/70 px-1.5 py-0.5 rounded-md">
                                    <Flame className="w-2.5 h-2.5 text-amber-600" />
                                    {cardLeadTemp}
                                  </span>
                                )}
                                {hasMultipleVariants && minVariantPrice > 0 && maxVariantPrice > minVariantPrice && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-violet-800 bg-violet-50 border border-violet-200/70 px-1.5 py-0.5 rounded-md">
                                    от {minVariantPrice.toLocaleString("ru-RU")} до {maxVariantPrice.toLocaleString("ru-RU")} ₽
                                  </span>
                                )}
                              </div>
                            )}
                            {((project as any).contractNumber || project.data?.contractNumber) && (
                              <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-md w-fit">
                                <span>Договор № {((project as any).contractNumber || project.data?.contractNumber)}</span>
                              </div>
                            )}
                            {((project as any).constructorScene || project.data?.constructorScene) && (
                              <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-100 px-1.5 py-0.5 rounded-md w-fit">
                                <Box className="w-3 h-3 text-amber-600" />
                                <span>3D Конструктор</span>
                              </div>
                            )}
                            {(() => {
                              const partnerLabel = resolvePartnerDisplayName(project, variants);
                              if (!partnerLabel) return null;
                              return (
                                <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200/60 px-1.5 py-0.5 rounded-md w-fit max-w-full">
                                  <Building2 className="w-3 h-3 text-indigo-500 shrink-0" />
                                  <span className="truncate">Партнёр: {partnerLabel}</span>
                                </div>
                              );
                            })()}
                          </div>
                          {/* Actions Row */}
                          <div className="flex items-center gap-1">
                            <button
                              onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === project.id ? null : project.id); }}
                              className="p-1 text-gray-400 hover:text-gray-900 rounded-lg transition-colors"
                            >
                              <MoreVertical className="w-4.5 h-4.5" />
                            </button>
                            <div 
                              onClick={(e) => toggleProjectSelection(e, project.id)}
                              className={cn(
                                "w-5 h-5 rounded-md border flex items-center justify-center transition-all",
                                selectedProjectIds.has(project.id) ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-gray-300"
                              )}>
                              {selectedProjectIds.has(project.id) && <CheckCircle2 className="w-3.5 h-3.5" />}
                            </div>
                          </div>
                        </div>

                        {/* Variants Panel on the Project Card when multiple calculations belong to the same project/deal */}
                        {hasMultipleVariants && (
                          <div
                            className="mt-2.5 mb-2 p-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80 space-y-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-200/60">
                              <span className="text-[10px] font-extrabold text-slate-600 uppercase tracking-wider flex items-center gap-1">
                                <Layers className="w-3 h-3 text-blue-600" />
                                Варианты расчёта ({variants.length})
                              </span>
                              <button
                                type="button"
                                onClick={toggleAllVariantsInCard}
                                className="text-[10px] font-bold text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
                              >
                                {checkedIds.length === variants.length ? "Снять все" : "В комплект все"}
                              </button>
                            </div>
                            <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                              {variants.map((v, vIdx) => {
                                const isActiveVariant = v.id === project.id;
                                const isChecked = checkedIds.includes(v.id);
                                const vPrice = computeProjectPrice(v);
                                const isFormalizedVariant =
                                  v.status === "sent" ||
                                  v.status === "formalized" ||
                                  (v as any).isFormalized ||
                                  v.data?.isFormalized;

                                return (
                                  <div
                                    key={v.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActiveVariantByGroup((prev) => ({
                                        ...prev,
                                        [groupKey]: v.id,
                                      }));
                                    }}
                                    className={cn(
                                      "flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border text-xs transition-all cursor-pointer",
                                      isActiveVariant
                                        ? "bg-blue-50/90 border-blue-400 text-blue-950 shadow-2xs ring-1 ring-blue-400/20"
                                        : "bg-white hover:bg-gray-50 border-gray-200/80 text-gray-700"
                                    )}
                                  >
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        onChange={() => {}}
                                        onClick={(e) => toggleVariantCheck(e, v.id)}
                                        className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer shrink-0"
                                        title="Отметить вариант для оформления комплекта"
                                      />
                                      <span
                                        className={cn(
                                          "truncate text-[11px]",
                                          isActiveVariant ? "font-extrabold text-blue-950" : "font-semibold text-gray-800"
                                        )}
                                        title={v.name || `Вариант ${vIdx + 1}`}
                                      >
                                        {v.name || `Вариант ${vIdx + 1}`}
                                      </span>
                                      {isFormalizedVariant ? (
                                        <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 text-[9px] font-black rounded uppercase shrink-0">
                                          Оформлен
                                        </span>
                                      ) : isActiveVariant ? (
                                        <span className="px-1.5 py-0.2 bg-blue-600 text-white text-[9px] font-black rounded uppercase shrink-0">
                                          Активный
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span
                                        className={cn(
                                          "text-[11px] font-extrabold whitespace-nowrap",
                                          isActiveVariant ? "text-blue-700" : "text-slate-700"
                                        )}
                                      >
                                        {vPrice.toLocaleString("ru-RU")} ₽
                                      </span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onLoadProject(v);
                                        }}
                                        className="p-1 rounded-md hover:bg-blue-100 text-blue-600 transition-colors cursor-pointer"
                                        title="Открыть этот вариант в калькуляторе"
                                      >
                                        <ArrowRight className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Menu */}
                        {openMenuId === project.id && (
                          <div className="absolute top-12 right-3 w-52 bg-white rounded-2xl shadow-2xl border border-gray-100 py-2 z-[100]" onClick={(e) => e.stopPropagation()}>
                            {isSelectionMode && (
                              <button onClick={(e) => { handleCreateSet(); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-bold text-indigo-600 flex items-center gap-2 border-b border-gray-50">
                                <Combine className="w-4 h-4" /> Собрать комплект
                              </button>
                            )}
                            <button onClick={(e) => { e.stopPropagation(); onLoadProject(project); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 bg-blue-50 text-blue-600 text-xs font-bold flex items-center gap-2">
                              <ArrowRight className="w-4 h-4" /> Открыть
                            </button>
                            {isAiCard && cardVkPeerId && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(null);
                                  handleOpenAiChatHistory(project, variants);
                                }}
                                className="w-full text-left px-4 py-2 hover:bg-violet-50 text-xs font-bold text-violet-700 flex items-center gap-2"
                              >
                                <MessageSquare className="w-4 h-4" /> История чата
                              </button>
                            )}
                            {isAiCard && (
                              <button
                                disabled={promotingGroupKey === groupKey}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(null);
                                  handlePromoteAiGroup(groupKey, variants);
                                }}
                                className="w-full text-left px-4 py-2 hover:bg-emerald-50 text-xs font-bold text-emerald-700 flex items-center gap-2 border-b border-gray-100 disabled:opacity-50"
                              >
                                <FolderInput className="w-4 h-4" /> Перенести в Проекты
                              </button>
                            )}
                            {onDuplicateProject && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(null);
                                  if (hasMultipleVariants) {
                                    setDuplicateVariantPickerModal({
                                      variants,
                                      groupTitle: project.name || "Проект",
                                    });
                                  } else {
                                    onDuplicateProject(project);
                                  }
                                }}
                                className="w-full text-left px-4 py-2 hover:bg-teal-50 text-xs font-bold text-teal-700 flex items-center gap-2"
                              >
                                <Copy className="w-4 h-4" /> Создать на основании
                              </button>
                            )}
                            {(userRole === "manager" || userRole === "admin") && (
                              <button onClick={(e) => { onOpenSpecification(project); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-medium text-blue-600 flex items-center gap-2">
                                <ClipboardList className="w-4 h-4" /> {project.status === "sent" || project.status === "transferred" || project.status === "formalized" ? "Спецификация" : "Оформить"}
                              </button>
                            )}
                            {project.status !== "sent" && project.status !== "transferred" && project.status !== "formalized" && (userRole === "manager" || userRole === "admin") && onOpenProposal && (
                              <button onClick={(e) => { e.stopPropagation(); onOpenProposal(project); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-medium text-indigo-600 flex items-center gap-2">
                                <FileText className="w-4 h-4" /> Комм. предложение (КП)
                              </button>
                            )}
                            {(userRole === "admin" || userRole === "supervisor") && (
                              <button onClick={(e) => { e.stopPropagation(); setSelectedSetForDealAnalysis({ ...project, projects: [project] }); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-indigo-50 text-xs font-semibold text-indigo-600 flex items-center gap-2">
                                <TrendingUp className="w-4 h-4 text-indigo-500" /> Анализ сделки
                              </button>
                            )}
                            {(project.status === "sent" || project.status === "formalized") && (
                              <button onClick={(e) => { e.stopPropagation(); handleConfirmTransferToProduction(project, [project]); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-emerald-50 text-xs font-semibold text-emerald-600 flex items-center gap-2">
                                <Send className="w-4 h-4 text-emerald-500" /> Передать в работу
                              </button>
                            )}
                            {(userRole === "admin" || userRole === "supervisor") && (project.status === "sent" || project.status === "production_transferred") && (
                              <button onClick={(e) => { e.stopPropagation(); setReturnOrderModal({ item: project, isSet: false }); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-rose-50 text-xs font-semibold text-rose-600 flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 text-rose-500" /> Вернуть на доработку
                              </button>
                            )}
                            {((project as any).status === "production_transferred" || (project as any).status === "accepted" || (project as any).status === "accepted_with_revisions" || (project as any).isPartnerOrder || (project as any).originalSalonId) && (
                              <button onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(null);
                                setSelectedOrderForChat({
                                  id: project.id,
                                  name: project.name || `Проект #${project.id.slice(0, 6)}`,
                                  partnerCompanyId: (project as any).isPartnerOrder ? (project as any).originalSalonId : ((project as any).targetManufacturerId || (project as any).manufacturerId || ''),
                                  partnerCompanyName: (project as any).isPartnerOrder ? ((project as any).originalSalonName || "Салон-партнер") : "Производство",
                                  partnerDealId: dealId || (project as any).bitrix24DealId || null
                                });
                              }} className="w-full text-left px-4 py-2 hover:bg-blue-50 text-xs font-semibold text-blue-600 flex items-center gap-2">
                                <MessageSquare className="w-4 h-4 text-blue-500" /> Чат {(project as any).isPartnerOrder ? "с салоном" : "с производством"}
                              </button>
                            )}
                            {project.status === "sent" && (
                              <button onClick={(e) => { handleTransfer(e, project); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-medium text-blue-600 flex items-center gap-2">
                                <Send className="w-4 h-4" /> Передать руководителю
                              </button>
                            )}
                            {(userRole === "manager" || userRole === "admin") && (
                              <button onClick={(e) => { setSelectedBitrixProject(project); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-medium text-orange-600 flex items-center gap-2">
                                <Send className="w-4 h-4" /> Bitrix24
                              </button>
                            )}
                            {project.status !== "sent" && project.status !== "transferred" && (userRole === "manager" || userRole === "admin") && (
                              <button onClick={(e) => { e.stopPropagation(); setSelectedTransferProject(project); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-medium text-blue-600 flex items-center gap-2">
                                <Send className="w-4 h-4" /> Отдать проект
                              </button>
                            )}
                            {(userRole === "manager" || userRole === "admin") && (
                              <button onClick={(e) => { setSelectedAnalyticsProject(project); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-medium text-indigo-600 flex items-center gap-2">
                                <TrendingUp className="w-4 h-4" /> Анализ
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(null);
                                handleToggleCompletion(project, false, variants);
                              }}
                              className="w-full text-left px-4 py-2 hover:bg-emerald-50 text-xs font-semibold text-emerald-700 flex items-center gap-2"
                            >
                              {isItemCompletedStatus(project.status) ? (
                                <>
                                  <RotateCcw className="w-4 h-4" /> Вернуть в работу
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="w-4 h-4" /> Отметить завершенным
                                </>
                              )}
                            </button>
                            {(project.status !== "sent" && project.status !== "transferred" && project.status !== "production_transferred" && project.status !== "accepted" && project.status !== "accepted_with_revisions" || userRole === "admin" || userRole === "supervisor") && (
                              <button onClick={(e) => { handleDelete(e, project.id); setOpenMenuId(null); }} className="w-full text-left px-4 py-2 hover:bg-gray-50 text-xs font-medium text-red-600 flex items-center gap-2">
                                <Trash2 className="w-4 h-4" /> Удалить
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Row 2: Bottom Summary */}
                      <div className="flex items-center justify-between pt-2 border-t border-gray-100 mt-2">
                        {(() => {
                          const isCurrentUser = project.createdBy === userId || (currentUser && (project.createdBy === currentUser.uid || project.createdBy === currentUser.id));
                          const employee = companyEmployees.find(emp => 
                            emp.uid === project.createdBy || 
                            emp.id === project.createdBy ||
                            (project.createdByName && (emp.name === project.createdByName || emp.displayName === project.createdByName))
                          );
                          const displayManagerName = employee ? (employee.name || employee.displayName || employee.email) : isCurrentUser ? (currentUser?.displayName || currentUser?.name || currentUser?.email || project.createdByName || "Пользователь") : (project.createdByName || "Пользователь");
                          const avatarLetter = (displayManagerName?.charAt(0) || "U").toUpperCase();
                          const employeePhoto = employee?.photoURL || employee?.avatarUrl || employee?.photoUrl || employee?.avatar || employee?.photo;
                          const rawProjectPhoto = project.data?.createdByPhoto || project.createdByPhoto;
                          const isStaleIvanPhoto =
                            typeof rawProjectPhoto === "string" &&
                            rawProjectPhoto.includes("5a5a9e3f1a7d2d03790ce321d13c2591") &&
                            !String(displayManagerName || "").toLowerCase().includes("бобкин");
                          const safeProjectPhoto = isStaleIvanPhoto ? null : rawProjectPhoto;
                          const avatarUrl = employee
                            ? (employeePhoto || safeProjectPhoto)
                            : ((isCurrentUser ? (currentUser?.photoURL || currentUser?.avatarUrl || currentUser?.photoUrl || currentUser?.photo) : null) || safeProjectPhoto);
                          return (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <div className="w-6.5 h-6.5 bg-gray-100 rounded-full flex-shrink-0 flex items-center justify-center text-[10px] font-bold text-gray-600 overflow-hidden ring-1 ring-gray-200 shadow-2xs">
                                {avatarUrl ? (
                                  <img 
                                    src={avatarUrl} 
                                    alt={displayManagerName} 
                                    className="w-full h-full object-cover" 
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      (e.currentTarget as HTMLElement).style.display = 'none';
                                      if (e.currentTarget.parentElement) {
                                        e.currentTarget.parentElement.innerText = avatarLetter;
                                      }
                                    }}
                                  />
                                ) : (
                                  avatarLetter
                                )}
                              </div>
                              <div className="flex flex-col min-w-0">
                                <span className="text-[8px] text-gray-400 font-bold uppercase tracking-tight">Менеджер</span>
                                <span className="text-[10px] text-gray-900 font-bold truncate max-w-[100px]" title={displayManagerName}>
                                  {displayManagerName}
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                        
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <div className="flex items-center gap-1">
                            {project.status && (
                              <span className={cn(
                                "px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider",
                                (project.status === "sent" || project.status === "formalized") ? "bg-emerald-100 text-emerald-800 border border-emerald-200" :
                                project.status === "transferred" ? "bg-blue-100 text-blue-700" :
                                project.status === "production_transferred" ? "bg-indigo-100 text-indigo-700" :
                                project.status === "in_production" ? "bg-purple-100 text-purple-700" :
                                project.status === "shipped" ? "bg-cyan-100 text-cyan-700" :
                                project.status === "installed" ? "bg-teal-100 text-teal-700" :
                                project.status === "returned" ? "bg-red-100 text-red-700" :
                                (project.status === "accepted" || project.status === "accepted_with_revisions") ? "bg-emerald-100 text-emerald-700" :
                                project.status === "cancelled" ? "bg-rose-100 text-rose-700" :
                                project.status === "completed" ? "bg-slate-100 text-slate-700" : "bg-gray-100 text-gray-700"
                              )}>
                                {(project.status === "sent" || project.status === "formalized") ? "Оформлен" :
                                 project.status === "transferred" ? "Передан руководителю" :
                                 project.status === "production_transferred" ? "Передан в работу" :
                                 project.status === "in_production" ? "В производстве" :
                                 project.status === "shipped" ? "Отгружен" :
                                 project.status === "installed" ? "Смонтирован" :
                                 project.status === "returned" ? "Возвращен на доработку" :
                                 (project.status === "accepted" || project.status === "accepted_with_revisions") ? "Принят производством" :
                                 project.status === "cancelled" ? "Отменен" :
                                 project.status === "completed" ? "Завершен" :
                                 project.status === "draft" ? "Черновик" : project.status}
                              </span>
                            )}
                            {dealId && (
                              <div className="px-2 py-1 rounded-lg text-[10px] bg-blue-100 text-blue-700 font-black flex items-center gap-1">
                                CRM
                              </div>
                            )}
                            {(() => {
                              const isFrozenPartnerOrTransferred =
                                Boolean((project as any).isPartnerOrder || project.data?.isPartnerOrder) ||
                                ["production_transferred", "accepted", "accepted_with_revisions", "in_production", "shipped", "installed", "completed"].includes(String(project.status || ""));
                              if (isFrozenPartnerOrTransferred) return null;
                              const savedCoeffs = project.data?.coefficientsSnapshot?.resolvedCoefficients || project.data?.coefficients;
                              const projectRows = project.data?.summaryRows || project.specification?.summaryRows;
                              const usedKeys = extractUsedCoefficientKeys(projectRows);
                              const hasDiffs =
                                savedCoeffs &&
                                currentCoefficients &&
                                getCoefficientDifferences(
                                  savedCoeffs,
                                  currentCoefficients,
                                  project.data?.coefficientsSnapshot?.customerType || 'retail',
                                  usedKeys
                                ).length > 0;
                              if (!hasDiffs) return null;
                              return (
                                <div className="px-2 py-1 rounded-lg text-[10px] bg-amber-100 border border-amber-300 text-amber-900 font-extrabold flex items-center gap-1 shadow-2xs" title="Коэффициенты наценок компании изменились с момента расчета">
                                  ⚠️ Коэф. изменились
                                </div>
                              );
                            })()}
                          </div>
                          <span className="text-xl font-extrabold text-slate-800 tracking-tight">
                            {computeProjectPrice(project).toLocaleString("ru-RU")} ₽
                          </span>
                        </div>
                      </div>

                      {/* Revision warning banner */}
                      {project.status === "returned" && project.revisionComment && (
                        <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-2xl flex items-start gap-3 shadow-2xs" onClick={(e) => e.stopPropagation()}>
                          <AlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5 animate-bounce" />
                          <div className="space-y-1">
                            <div className="text-xs font-black text-red-950 uppercase tracking-wider">Возвращен на доработку</div>
                            <div className="text-xs text-red-800 font-semibold">{project.revisionComment}</div>
                            <div className="text-[10px] text-red-500 font-medium">Пожалуйста, внесите необходимые правки и оформите заново.</div>
                          </div>
                        </div>
                      )}

                      {/* Action Buttons Row for Standalone Project Card */}
                      {(project.status === "draft" || project.status === "returned" || project.status === "sent" || project.status === "formalized" || !project.status) && (userRole === "manager" || userRole === "admin") && (
                        <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-end gap-2 flex-wrap" onClick={(e) => e.stopPropagation()}>
                          {isAiCard && cardVkPeerId && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenAiChatHistory(project, variants);
                              }}
                              className="h-10 px-3.5 bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                              <span>История чата</span>
                            </button>
                          )}
                          {checkedVariants.length >= 2 ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onCheckoutProjects) {
                                  onCheckoutProjects(checkedVariants);
                                } else {
                                  onOpenSpecification(checkedVariants[0]);
                                }
                              }}
                              className="h-10 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 shadow-md shadow-emerald-100 shrink-0 cursor-pointer"
                            >
                              <Combine className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Собрать комплект ({checkedVariants.length}) • {checkedTotalPrice.toLocaleString("ru-RU")} ₽
                              </span>
                            </button>
                          ) : (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                const targetProj = checkedVariants.length === 1 ? checkedVariants[0] : project;
                                if (onCheckoutProjects) {
                                  onCheckoutProjects([targetProj]);
                                } else {
                                  onOpenSpecification(targetProj);
                                }
                              }}
                              className="h-10 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-md shadow-indigo-100 shrink-0 cursor-pointer"
                            >
                              <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate max-w-[200px]">
                                {(() => {
                                  const targetProj = checkedVariants.length === 1 ? checkedVariants[0] : project;
                                  if (targetProj.status === "sent" || targetProj.status === "formalized") {
                                    return "Внести изменения";
                                  }
                                  return hasMultipleVariants
                                    ? `Оформить «${targetProj.name}»`
                                    : "Оформить";
                                })()}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                      );
                    })}
                </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal: Pick Variant for "Создать на основании" */}
      {duplicateVariantPickerModal && onDuplicateProject && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setDuplicateVariantPickerModal(null)}
        >
          <div
            className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-gray-100 flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3 pb-3 border-b border-gray-100">
              <h3 className="font-bold text-gray-900 text-lg flex items-center gap-2">
                <Copy className="w-5 h-5 text-teal-600" />
                Создать на основании
              </h3>
              <button
                type="button"
                onClick={() => setDuplicateVariantPickerModal(null)}
                className="p-1 hover:bg-gray-100 rounded-full text-gray-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-4">
              У проекта <strong className="text-gray-900">{duplicateVariantPickerModal.groupTitle}</strong> несколько вариантов расчёта. Выберите, на основании какого варианта создать копию:
            </p>
            <div className="overflow-y-auto space-y-2 pr-1 flex-1">
              {duplicateVariantPickerModal.variants.map((variant, idx) => {
                const vPrice = computeProjectPrice(variant);
                const statusLabel =
                  variant.status === "sent" || variant.status === "formalized"
                    ? "Оформлен"
                    : variant.status === "transferred" || variant.status === "production_transferred"
                      ? "В работе"
                      : "Черновик";
                const updatedDate = variant.updatedAt || variant.createdAt;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => {
                      setDuplicateVariantPickerModal(null);
                      onDuplicateProject(variant);
                    }}
                    className="w-full text-left flex items-center justify-between gap-3 p-3.5 bg-gray-50 hover:bg-teal-50 rounded-2xl border border-gray-200 hover:border-teal-300 transition-all cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black text-gray-400 uppercase">
                          Вариант {idx + 1}
                        </span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                          {statusLabel}
                        </span>
                      </div>
                      <div className="font-bold text-sm text-gray-900 truncate mt-0.5 group-hover:text-teal-800">
                        {variant.name || "Без названия"}
                      </div>
                      {updatedDate && (
                        <div className="text-[11px] text-gray-400 mt-0.5">
                          {new Date(updatedDate).toLocaleDateString("ru-RU")}
                        </div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-black text-sm text-gray-900 whitespace-nowrap">
                        {vPrice.toLocaleString("ru-RU")} ₽
                      </div>
                      <div className="text-[11px] font-bold text-teal-600 mt-0.5">
                        Выбрать →
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="pt-4 mt-3 border-t border-gray-100 flex justify-end">
              <button
                type="button"
                onClick={() => setDuplicateVariantPickerModal(null)}
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer"
              >
                Отмена
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Standalone Project to Set */}
      {addProjectToSetModal && (() => {
        const activeSet = localSets.find(s => s.id === addProjectToSetModal.id) || addProjectToSetModal;
        return (
          <div className="fixed inset-0 z-[999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setAddProjectToSetModal(null)}>
            <div className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-gray-100 flex flex-col max-h-[85vh]" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-100">
                <h3 className="font-bold text-gray-900 text-lg flex items-center gap-2">
                  <FolderPlus className="w-5 h-5 text-indigo-600" />
                  Добавить проекты в комплект
                </h3>
                <button onClick={() => setAddProjectToSetModal(null)} className="p-1 hover:bg-gray-100 rounded-full text-gray-400">
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <p className="text-xs text-gray-500 mb-4">
                Выберите отдельный проект для добавления в комплект <strong className="text-gray-900 font-bold">"{activeSet.name || 'Без названия'}"</strong>. Проекты добавляются мгновенно, вы можете добавить несколько подряд:
              </p>

              <div className="overflow-y-auto space-y-2 pr-1 flex-1">
                {standaloneProjects.length === 0 ? (
                  <div className="text-xs text-gray-400 italic p-6 text-center bg-gray-50 rounded-2xl">
                    Нет свободных отдельных проектов для добавления
                  </div>
                ) : (
                  standaloneProjects.map(sp => {
                    const isAdding = !!addingProjects[sp.id];
                    return (
                      <div key={sp.id} className="flex items-center justify-between p-3 bg-gray-50 hover:bg-indigo-50/50 rounded-2xl transition-all border border-gray-100/60 hover:border-indigo-100">
                        <div className="min-w-0 pr-2">
                          <div className="font-bold text-gray-900 text-sm truncate">{sp.name}</div>
                          <div className="text-xs text-indigo-600 font-extrabold">
                            {(sp.totalPrice || (sp.data?.results ? Object.values(sp.data.results).reduce((acc: number, r: any) => acc + (r.totalPrice || 0), 0) : 0)).toLocaleString()} ₽
                          </div>
                        </div>
                        <button
                          onClick={() => handleAddProjectToSet(sp.id, activeSet)}
                          disabled={isAdding}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-all shadow-xs flex items-center gap-1.5 disabled:opacity-50 flex-shrink-0"
                        >
                          {isAdding && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                          <span>Добавить</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 flex justify-end">
                <button
                  onClick={() => setAddProjectToSetModal(null)}
                  className="px-6 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-black rounded-xl transition-all"
                >
                  Готово
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {selectedBitrixProject && (
        <Bitrix24Modal
          project={selectedBitrixProject}
          companyId={companyId || ""}
          userId={userId}
          onClose={() => setSelectedBitrixProject(null)}
          showAlert={showAlert}
          onOpenBitrixSettings={onOpenBitrixSettings}
          onDealUpdated={(projId, newDealId) => {
            setLocalProjects((prev) =>
              prev.map((p) =>
                p.id === projId
                  ? {
                      ...p,
                      bitrix24DealId: newDealId || undefined,
                      b24DealId: newDealId ? (Number(newDealId) || newDealId) : null,
                      data: p.data
                        ? {
                            ...p.data,
                            bitrix24DealId: newDealId || null,
                            b24DealId: newDealId ? (Number(newDealId) || newDealId) : null,
                          }
                        : p.data,
                    }
                  : p
              )
            );
            onProjectDealUpdated?.(projId, newDealId || null);
          }}
        />
      )}
      {selectedAnalyticsProject && (
        <ProjectAnalyticsModal
          project={selectedAnalyticsProject}
          companyType={companyType}
          companyId={companyId}
          manufacturerId={manufacturerId}
          onClose={() => setSelectedAnalyticsProject(null)}
        />
      )}
      {selectedTransferProject && (
        <TransferProjectModal
          project={selectedTransferProject}
          companyId={companyId || ""}
          companyEmployees={companyEmployees}
          onClose={() => setSelectedTransferProject(null)}
          showAlert={showAlert}
          onConfirm={async (targetUserId) => {
            try {
              const targetEmp = companyEmployees.find(e => e.uid === targetUserId);
              const targetName = targetEmp ? (targetEmp.name || targetEmp.displayName || targetEmp.email) : "Пользователь";
              const isSet = selectedTransferProject.id.startsWith("set-") || (selectedTransferProject as any).projectIds !== undefined;
              
              if (isSet) {
                const batch = writeBatch(db);
                batch.update(
                  doc(db, "companies", companyId!, "sets", selectedTransferProject.id),
                  {
                    createdBy: targetUserId,
                    createdByName: targetName,
                  }
                );
                const subProjs = projects.filter(p => p.setId === selectedTransferProject.id || (selectedTransferProject as any).projectIds?.includes(p.id));
                for (const p of subProjs) {
                  batch.update(
                    doc(db, "companies", companyId!, "projects", p.id),
                    {
                      createdBy: targetUserId,
                      createdByName: targetName,
                    }
                  );
                }
                await batch.commit();
                if (showAlert) showAlert("Успешно", "Комплект и входящие в него проекты переданы");
              } else {
                await updateDoc(
                  doc(db, "companies", companyId!, "projects", selectedTransferProject.id),
                  {
                    createdBy: targetUserId,
                    createdByName: targetName,
                    status: "draft"
                  }
                );
                if (showAlert) showAlert("Успешно", "Проект передан");
              }
              setSelectedTransferProject(null);
            } catch (e) {
              console.error(e);
              if (showAlert) showAlert("Ошибка", "Не удалось передать");
            }
          }}
        />
      )}

      {/* Sticky Bottom Action Bar for Selection Mode */}
      {isSelectionMode && selectedProjectIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-6 py-3.5 rounded-2xl shadow-2xl flex items-center gap-6 border border-slate-700 animate-in slide-in-from-bottom duration-300">
          <div className="flex items-center gap-2 text-sm font-bold">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs">
              {selectedProjectIds.size}
            </span>
            <span>Выбрано проектов</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setIsSelectionMode(false);
                setSelectedProjectIds(new Set());
              }}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all"
            >
              Отмена
            </button>
            <button
              onClick={handleCreateSet}
              disabled={isCreatingSet}
              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-lg shadow-indigo-500/30 transition-all flex items-center gap-2 disabled:opacity-50"
            >
              {isCreatingSet ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Combine className="w-4 h-4" />
              )}
              <span>{isCreatingSet ? "Создание..." : `Создать комплект (${selectedProjectIds.size})`}</span>
            </button>
          </div>
        </div>
      )}

      {/* Rename Set Modal */}
      {renamingSet && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Edit2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 text-base">Переименовать комплект</h3>
                  <p className="text-xs text-gray-500">Укажите новое название для комплекта</p>
                </div>
              </div>
              <button 
                onClick={() => setRenamingSet(null)}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-gray-700">Название комплекта / Заказа</label>
              <input
                type="text"
                value={newSetNameInput}
                onChange={(e) => setNewSetNameInput(e.target.value)}
                className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-gray-900"
                placeholder="Например: Кухня и шкаф (Заказ №123)"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveRenameSet();
                }}
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRenamingSet(null)}
                disabled={isSavingRename}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleSaveRenameSet}
                disabled={isSavingRename || !newSetNameInput.trim()}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-200 transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {isSavingRename ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Сохранение...</span>
                  </>
                ) : (
                  <span>Сохранить</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedSetForDealAnalysis && (
        <DealAnalysisModal
          project={selectedSetForDealAnalysis}
          companyType={companyType}
          manufacturerId={manufacturerId || companyData?.manufacturerId || 'e5om9lzxh'}
          onClose={() => setSelectedSetForDealAnalysis(null)}
          onConfirmTransfer={() =>
            handleConfirmTransferToProduction(
              selectedSetForDealAnalysis,
              selectedSetForDealAnalysis.projects?.length
                ? selectedSetForDealAnalysis.projects
                : selectedSetForDealAnalysis.subProjects?.length
                ? selectedSetForDealAnalysis.subProjects
                : setSubProjectsMap[selectedSetForDealAnalysis.id]?.length
                ? setSubProjectsMap[selectedSetForDealAnalysis.id]
                : [selectedSetForDealAnalysis]
            )
          }
        />
      )}

      {returnOrderModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 text-base">Вернуть на доработку</h3>
                  <p className="text-xs text-gray-500">Укажите причину возврата заказа менеджеру</p>
                </div>
              </div>
              <button 
                onClick={() => setReturnOrderModal(null)}
                className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <textarea
                value={returnReasonInput}
                onChange={(e) => setReturnReasonInput(e.target.value)}
                rows={4}
                className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-red-500 outline-none transition-all text-gray-900"
                placeholder="Например: Не прикреплены эскизы, отсутствует спецификация материалов..."
                autoFocus
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setReturnOrderModal(null)}
                disabled={isReturning}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleReturnOrder}
                disabled={isReturning || !returnReasonInput.trim()}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold shadow-md shadow-red-200 transition-all flex items-center gap-2 disabled:opacity-50"
              >
                {isReturning ? "Возврат..." : "Вернуть"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedOrderForChat && (
        <B2BOrderChatModal
          orderId={selectedOrderForChat.id}
          orderName={selectedOrderForChat.name}
          currentCompanyId={companyId}
          currentCompanyName={companyData?.name || "Моя компания"}
          currentCompanyType={companyType || "Салон"}
          partnerCompanyId={selectedOrderForChat.partnerCompanyId}
          partnerCompanyName={selectedOrderForChat.partnerCompanyName}
          partnerDealId={selectedOrderForChat.partnerDealId}
          onClose={() => setSelectedOrderForChat(null)}
          showAlert={showAlert}
        />
      )}

      {/* Modal: VK AI Bot Chat History ("История чата") */}
      {aiChatModal && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-end bg-black/45 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setAiChatModal(null)}
        >
          <div
            className="bg-white w-full max-w-xl h-full shadow-2xl border-l border-gray-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-3 bg-gradient-to-r from-violet-50/80 to-white">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-gray-900 text-base truncate" title={aiChatModal.title}>
                    {aiChatModal.title}
                  </h3>
                </div>
                <div className="mt-2 flex items-center gap-2 flex-wrap text-xs">
                  {(aiChatMeta?.clientName || aiChatModal.clientName) && (
                    <span className="inline-flex items-center gap-1 text-gray-700 font-semibold">
                      <User className="w-3.5 h-3.5 text-gray-400" />
                      {aiChatMeta?.clientName || aiChatModal.clientName}
                    </span>
                  )}
                  {(aiChatMeta?.clientPhone || aiChatModal.clientPhone) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-bold border border-emerald-200/70">
                      <Phone className="w-3 h-3 text-emerald-600" />
                      {aiChatMeta?.clientPhone || aiChatModal.clientPhone}
                    </span>
                  )}
                  {aiChatMeta?.leadTemperature && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-bold border border-amber-200/70">
                      <Flame className="w-3 h-3 text-amber-600" />
                      {aiChatMeta.leadTemperature}
                    </span>
                  )}
                  {aiChatMeta?.isPaused && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-bold">
                      Бот на паузе (подключился менеджер)
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiChatModal(null)}
                className="p-2 hover:bg-gray-100 rounded-full text-gray-400 hover:text-gray-700 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body: Messages */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/70">
              {aiChatLoading ? (
                <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-3">
                  <div className="w-7 h-7 border-3 border-violet-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs font-semibold">Загрузка истории переписки...</span>
                </div>
              ) : aiChatError ? (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">
                  {aiChatError}
                </div>
              ) : aiChatMessages.length === 0 ? (
                <div className="text-center py-16 text-gray-400 text-sm">
                  Сообщений в этом диалоге пока нет.
                </div>
              ) : (
                aiChatMessages.map((msg) => {
                  const isBot = msg.role === "assistant";
                  return (
                    <div
                      key={msg.id}
                      className={cn("flex flex-col", isBot ? "items-end" : "items-start")}
                    >
                      <div
                        className={cn(
                          "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-2xs whitespace-pre-wrap break-words",
                          isBot
                            ? "bg-violet-600 text-white rounded-br-md"
                            : "bg-white text-gray-800 border border-gray-200/80 rounded-bl-md",
                        )}
                      >
                        <div className={cn("text-[10px] font-bold mb-1", isBot ? "text-violet-200" : "text-gray-400")}>
                          {isBot ? "ИИ-менеджер" : "Покупатель"}
                        </div>
                        {msg.imageUrl && (
                          <a
                            href={msg.imageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block mb-2 overflow-hidden rounded-xl border border-black/10"
                          >
                            <img
                              src={msg.imageUrl}
                              alt="Фото от клиента"
                              className="max-h-56 w-auto object-cover rounded-xl"
                            />
                          </a>
                        )}
                        <div className="leading-relaxed">{msg.content}</div>
                      </div>
                      <span className="text-[10px] text-gray-400 mt-1 px-1">
                        {msg.createdAt
                          ? new Date(msg.createdAt).toLocaleString("ru-RU", {
                              day: "2-digit",
                              month: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : ""}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-gray-100 bg-white flex items-center justify-between gap-3">
              {(aiChatMeta?.vkDialogUrl || (aiChatModal.vkGroupId && aiChatModal.vkPeerId)) ? (
                <a
                  href={
                    aiChatMeta?.vkDialogUrl ||
                    `https://vk.com/gim${aiChatModal.vkGroupId}?sel=${aiChatModal.vkPeerId}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Открыть диалог во ВКонтакте</span>
                </a>
              ) : (
                <span className="text-xs text-gray-400">ID диалога: {aiChatModal.vkPeerId}</span>
              )}
              <button
                type="button"
                onClick={() => setAiChatModal(null)}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
