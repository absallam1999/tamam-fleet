import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/config/api";
import type {
  SupervisorDashboardDto,
  SupervisorOrderDto,
  DriverSupervisionDto,
  AreaSummaryDto,
  PagedResult,
} from "@shared/types";

// ============================================
// Constants
// ============================================

const MAX_PAGE_SIZE = 100;

const TERMINAL_TRIP_STATUSES = new Set([
  "delivered",
  "cancelled",
  "completed",
  "partiallycompleted",
  "failed",
]);

// ============================================
// Query keys
// ============================================

export const REPORTS_KEYS = {
  all: ["fleet-reports"] as const,
  dashboard: () => [...REPORTS_KEYS.all, "dashboard"] as const,
  orders: (filters?: ReportOrderFilters) =>
    filters
      ? ([...REPORTS_KEYS.all, "orders", filters] as const)
      : ([...REPORTS_KEYS.all, "orders"] as const),
  unassignedOrders: () =>
    [...REPORTS_KEYS.all, "orders", "unassigned"] as const,
  drivers: () => [...REPORTS_KEYS.all, "drivers"] as const,
  areas: () => [...REPORTS_KEYS.all, "areas"] as const,
};

// Legacy aliases
export const REPORTS_DASHBOARD_KEY = "fleet-reports-dashboard";
export const REPORTS_ORDERS_KEY = "fleet-reports-orders";
export const REPORTS_DRIVERS_KEY = "fleet-reports-drivers";

// ============================================
// Filters
// ============================================

export interface ReportOrderFilters {
  status?: string;
  driverId?: string;
  areaId?: string;
  from?: string;
  to?: string;
  pageIndex?: number;
  pageSize?: number;
}

// ============================================
// UI-facing derived types
// ============================================

export interface DriverPerformanceSummary {
  id: string;
  fullName: string;
  phoneNumber: string;
  isOnline: boolean;
  isVerified: boolean;
  status: "available" | "on_trip" | "off_duty";

  // V2 Insurance & Wallet fields
  hasActiveInsurance: boolean;
  insuranceValidUntil: string | null;
  walletBalance: number;
  isBlockedForCashOrders: boolean;

  rating: number;
  totalDeliveries: number;
  todayDeliveries: number;
  activeOrderId: string | null;
  activeOrderStatus: string | null;
  vehicleType: string | null;
  vehiclePlateNumber: string | null;
}

export interface OrderSummary {
  id: string;
  customerOrderId: string;
  deliveryTripId: string | null;
  orderNumber: string;
  deliveryMode: string | null;
  customerName: string;
  storeName: string;
  storeNameAr: string | null;
  driverName?: string;
  status: string;
  paymentMethod: string;
  cashToCollect: number;
  totalAmount: number;
  createdAt: string;
}

// ============================================
// Helpers
// ============================================

function unwrapPayload<T = unknown>(raw: unknown): T | null {
  let payload: any = raw;
  for (let depth = 0; depth < 4; depth += 1) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      break;
    }
    if (Array.isArray(payload.items)) {
      break;
    }
    if (payload.data !== undefined) {
      payload = payload.data;
      continue;
    }
    break;
  }
  return (payload ?? null) as T | null;
}

function extractItems<T>(raw: unknown): T[] {
  const payload = unwrapPayload<PagedResult<T> | T[]>(raw);
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  return Array.isArray(payload.items) ? payload.items : [];
}

function deriveDriverStatus(
  d: DriverSupervisionDto,
): "available" | "on_trip" | "off_duty" {
  if (d.activeOrderId) {
    const s = (d.activeOrderStatus ?? "").toLowerCase();
    if (!TERMINAL_TRIP_STATUSES.has(s)) {
      return "on_trip";
    }
  }
  if (d.isOnline) return "available";
  return "off_duty";
}

function mapDriver(d: DriverSupervisionDto): DriverPerformanceSummary {
  return {
    id: d.driverId,
    fullName: d.fullName,
    phoneNumber: d.phoneNumber,
    isOnline: d.isOnline,
    isVerified: d.isVerified,
    status: deriveDriverStatus(d),
    hasActiveInsurance: Boolean(d.hasActiveInsurance),
    insuranceValidUntil: d.insuranceValidUntil ?? null,
    walletBalance: typeof d.walletBalance === "number" ? d.walletBalance : 0,
    isBlockedForCashOrders: Boolean(d.isBlockedForCashOrders),
    rating: d.rating,
    totalDeliveries: d.totalDeliveries,
    todayDeliveries: d.todayDeliveries,
    activeOrderId: d.activeOrderId,
    activeOrderStatus: d.activeOrderStatus,
    vehicleType: d.vehicleType,
    vehiclePlateNumber: d.vehiclePlateNumber,
  };
}

function mapOrder(o: SupervisorOrderDto): OrderSummary {
  return {
    id: o.storeOrderId,
    customerOrderId: o.customerOrderId,
    deliveryTripId: o.deliveryTripId ?? null,
    orderNumber: o.orderNumber ?? `#${o.storeOrderId.slice(0, 8)}`,
    deliveryMode: o.deliveryMode ?? null,
    customerName: o.customerName ?? "",
    storeName: o.storeName ?? o.storeNameAr ?? "",
    storeNameAr: o.storeNameAr ?? null,
    driverName: o.driverName ?? undefined,
    status: o.status ?? "",
    paymentMethod: o.paymentMethod ?? "",
    cashToCollect: typeof o.cashToCollect === "number" ? o.cashToCollect : 0,
    totalAmount: o.totalAmount,
    createdAt: o.createdAt,
  };
}

// ============================================
// Hook
// ============================================

export function useReports(filters: ReportOrderFilters = {}) {
  // ── Dashboard ──
  const dashboardQ = useQuery<SupervisorDashboardDto | null>({
    queryKey: REPORTS_KEYS.dashboard(),
    queryFn: async () => {
      const res = await apiClient.get<SupervisorDashboardDto>(
        ENDPOINTS.SUPERVISOR.DASHBOARD,
      );
      return unwrapPayload<SupervisorDashboardDto>(res);
    },
    staleTime: 60_000,
  });

  // ── Orders ──
  const ordersQ = useQuery<SupervisorOrderDto[]>({
    queryKey: REPORTS_KEYS.orders(filters),
    queryFn: async () => {
      const requestedSize = filters.pageSize ?? MAX_PAGE_SIZE;
      const params: Record<string, string | number> = {
        PageIndex: filters.pageIndex ?? 1,
        PageSize: Math.min(Math.max(1, requestedSize), MAX_PAGE_SIZE),
      };
      if (filters.status) params.Status = filters.status;
      if (filters.driverId) params.DriverId = filters.driverId;
      if (filters.areaId) params.AreaId = filters.areaId;
      if (filters.from) params.From = filters.from;
      if (filters.to) params.To = filters.to;

      const res = await apiClient.get<PagedResult<SupervisorOrderDto>>(
        ENDPOINTS.SUPERVISOR.ORDERS,
        params,
      );
      return extractItems<SupervisorOrderDto>(res);
    },
    staleTime: 30_000,
  });

  // ── Unassigned orders ──
  const unassignedQ = useQuery<SupervisorOrderDto[]>({
    queryKey: REPORTS_KEYS.unassignedOrders(),
    queryFn: async () => {
      const res = await apiClient.get<PagedResult<SupervisorOrderDto>>(
        ENDPOINTS.SUPERVISOR.ORDERS_UNASSIGNED,
        { PageIndex: 1, PageSize: MAX_PAGE_SIZE },
      );
      return extractItems<SupervisorOrderDto>(res);
    },
    staleTime: 30_000,
  });

  // ── Drivers ──
  const driversQ = useQuery<DriverSupervisionDto[]>({
    queryKey: REPORTS_KEYS.drivers(),
    queryFn: async () => {
      const res = await apiClient.get<PagedResult<DriverSupervisionDto>>(
        ENDPOINTS.SUPERVISOR.DRIVERS,
        { PageIndex: 1, PageSize: MAX_PAGE_SIZE },
      );
      return extractItems<DriverSupervisionDto>(res);
    },
    staleTime: 60_000,
  });

  // ── Areas ──
  const areasQ = useQuery<AreaSummaryDto[]>({
    queryKey: REPORTS_KEYS.areas(),
    queryFn: async () => {
      const res = await apiClient.get<AreaSummaryDto[]>(
        ENDPOINTS.SUPERVISOR.AREAS,
      );
      return extractItems<AreaSummaryDto>(res);
    },
    staleTime: 60_000,
  });

  // ── Derived values ──

  const orderSummaries = useMemo<OrderSummary[]>(
    () => (ordersQ.data ?? []).map(mapOrder),
    [ordersQ.data],
  );

  const driverPerformance = useMemo<DriverPerformanceSummary[]>(
    () => (driversQ.data ?? []).map(mapDriver),
    [driversQ.data],
  );

  const orderStatusBreakdown = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const o of ordersQ.data ?? []) {
      const key = o.status ?? "Unknown";
      map[key] = (map[key] ?? 0) + 1;
    }
    return map;
  }, [ordersQ.data]);

  const paymentMethodBreakdown = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const o of ordersQ.data ?? []) {
      const key = o.paymentMethod || "Unknown";
      map[key] = (map[key] ?? 0) + 1;
    }
    return map;
  }, [ordersQ.data]);

  const totalOrderValue = useMemo(
    () =>
      (ordersQ.data ?? []).reduce(
        (sum, o) => sum + (Number.isFinite(o.totalAmount) ? o.totalAmount : 0),
        0,
      ),
    [ordersQ.data],
  );

  const cashToCollectTotal = useMemo(
    () =>
      (ordersQ.data ?? []).reduce(
        (sum, o) =>
          sum + (Number.isFinite(o.cashToCollect) ? o.cashToCollect : 0),
        0,
      ),
    [ordersQ.data],
  );

  const averageOrderValue = useMemo(() => {
    const list = ordersQ.data ?? [];
    return list.length === 0 ? 0 : totalOrderValue / list.length;
  }, [ordersQ.data, totalOrderValue]);

  const areas: AreaSummaryDto[] = useMemo(
    () => dashboardQ.data?.areas ?? areasQ.data ?? [],
    [dashboardQ.data, areasQ.data],
  );

  const unassignedOrderCount = unassignedQ.data?.length ?? 0;

  const isLoading =
    dashboardQ.isLoading || ordersQ.isLoading || driversQ.isLoading;

  const isError = dashboardQ.isError;
  const error = dashboardQ.error as Error | null;

  const refetch = () => {
    void dashboardQ.refetch();
    void ordersQ.refetch();
    void unassignedQ.refetch();
    void driversQ.refetch();
    if (!dashboardQ.data?.areas) void areasQ.refetch();
  };

  return {
    // Raw
    dashboard: dashboardQ.data ?? null,
    areas,
    driverPerformance,
    orderSummaries,
    unassignedOrderCount,

    // Analytics
    orderStatusBreakdown,
    paymentMethodBreakdown,
    totalOrderValue,
    cashToCollectTotal,
    averageOrderValue,

    // Status
    isLoading,
    isError,
    error,
    refetch,

    // Granular states
    isDashboardLoading: dashboardQ.isLoading,
    isOrdersLoading: ordersQ.isLoading,
    isDriversLoading: driversQ.isLoading,
  };
}
