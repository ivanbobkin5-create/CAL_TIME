export interface SupplierXmlFeedConfig {
  enabled?: boolean;
  xmlUrl?: string;
  autoSync?: boolean;
  intervalMinutes?: number;
  purchasePriceSource?: string; // e.g. "param:Цена ОПТ, RUR" or "price_tag"
  purchaseDiscountPercent?: number;
  sellingPriceMode?: "company_coefficients" | "supplier_rrc";
  nameSource?: "name" | "model";
  cleanBrandCountry?: boolean;
  onlyUpdatePricesOnSync?: boolean;
  defaultCategory?: string;
  enabledCategoryIds?: string[];
  categoryMapping?: Record<string, string>;
  lastSyncAt?: string | null;
  lastSyncStatus?: "success" | "error" | "syncing" | null;
  lastSyncError?: string | null;
  lastSyncStats?: {
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    totalOffers: number;
  };
}

export interface Supplier {
  id: string;
  name: string;
  categories: string[];
  email?: string;
  xmlFeedConfig?: SupplierXmlFeedConfig;
}

export interface ProcurementSettings {
  enabled: boolean;
  crmPipelineId?: string;
  crmStageId?: string;
}

export interface ProcurementOrder {
  id: string;
  orderId: string;
  orderName: string;
  readyDate: string;
  categories: {
    [key: string]: {
      sum: number;
      status: 'pending' | 'ordered' | 'received';
      supplierId?: string;
      invoiceNumber?: string;
    };
  };
}
