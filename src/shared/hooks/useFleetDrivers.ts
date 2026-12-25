import { useState, useCallback, useMemo, useDeferredValue } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/config/api";
import type {
  SupervisorCreateDriverDto,
  SupervisorUpdateDriverDto,
  SupervisorDriverFilterDto,
  DriverSupervisionDto,
  PagedResult,
  SupervisorProfileDto,
} from "@shared/types";
import { useToast } from "@shared/components/Toaster";
import { useLanguage } from "@/shared/hooks/useLanguage";
import { useAuth } from "@app/providers/AuthProvider";

// ============================================
// Keys
// ============================================

export const DRIVERS_KEY = "fleet-supervisor-drivers";
export const DRIVER_DETAIL_KEY = "fleet-supervisor-driver-detail";

// ============================================
// UI-facing types
// ============================================

export type DriverStatus = "available" | "on_trip" | "off_duty";

export interface DriverDto {
  id: string;
  fullName: string;
  phoneNumber: string;
  email?: string;
  isOnline: boolean;
  isVerified: boolean;
  status: DriverStatus;

  // V2 Insurance & Wallet fields
  hasActiveInsurance: boolean;
  insuranceValidUntil: string | null;
  walletBalance: number;
  isBlockedForCashOrders: boolean;

  vehicleType?: string;
  vehiclePlateNumber?: string;
  cityId?: string | null;
  cityAr?: string | null;
  cityEn?: string | null;
  rating: number;
  totalTrips: number;
  completedTrips: number;
  onTimePercentage: number;
  activeOrderId: string | null;
  activeOrderStatus: string | null;
  lastActiveDate?: string;
  lastLocationUpdateAt: string | null;
  currentLatitude: number;
  currentLongitude: number;
}

export interface DriverFilterParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  status?: DriverStatus;
}

// ============================================
// Helpers
// ============================================

const TERMINAL_TRIP_STATUSES = new Set([
  "delivered",
  "cancelled",
  "completed",
  "partiallycompleted",
  "failed",
]);

function deriveStatus(d: DriverSupervisionDto): DriverStatus {
  if (d.activeOrderId) {
    const s = (d.activeOrderStatus ?? "").toLowerCase();
    if (!TERMINAL_TRIP_STATUSES.has(s)) return "on_trip";
  }
  if (d.isOnline) return "available";
  return "off_duty";
}

/** Map backend DriverSupervisionDto -> UI DriverDto */
function mapDriver(d: DriverSupervisionDto): DriverDto {
  return {
    id: d.driverId,
    fullName: d.fullName,
    phoneNumber: d.phoneNumber,
    isOnline: d.isOnline,
    isVerified: d.isVerified,
    status: deriveStatus(d),

    hasActiveInsurance: Boolean(d.hasActiveInsurance),
    insuranceValidUntil: d.insuranceValidUntil ?? null,
    walletBalance: typeof d.walletBalance === "number" ? d.walletBalance : 0,
    isBlockedForCashOrders: Boolean(d.isBlockedForCashOrders),

    vehicleType: d.vehicleType ?? undefined,
    vehiclePlateNumber: d.vehiclePlateNumber ?? undefined,
    cityId: d.cityId,
    cityAr: d.cityAr,
    cityEn: d.cityEn,
    rating: d.rating,
    totalTrips: d.totalDeliveries,
    completedTrips: d.todayDeliveries,
    onTimePercentage: 0,
    activeOrderId: d.activeOrderId,
    activeOrderStatus: d.activeOrderStatus,
    lastLocationUpdateAt: d.lastLocationUpdateAt,
    currentLatitude: d.currentLatitude,
    currentLongitude: d.currentLongitude,
  };
}

function unwrapPayload(raw: unknown): unknown {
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
  return payload;
}

function extractPage(raw: unknown): {
  items: DriverSupervisionDto[];
  totalCount: number;
  totalPages: number;
} {
  const unwrapped = unwrapPayload(raw);
  if (Array.isArray(unwrapped)) {
    return {
      items: unwrapped as DriverSupervisionDto[],
      totalCount: unwrapped.length,
      totalPages: 1,
    };
  }
  if (unwrapped && typeof unwrapped === "object") {
    const obj = unwrapped as Partial<PagedResult<DriverSupervisionDto>> &
      Record<string, unknown>;
    const items = Array.isArray(obj.items)
      ? (obj.items as DriverSupervisionDto[])
      : [];
    return {
      items,
      totalCount:
        typeof obj.totalCount === "number" ? obj.totalCount : items.length,
      totalPages: typeof obj.totalPages === "number" ? obj.totalPages : 1,
    };
  }
  return { items: [], totalCount: 0, totalPages: 1 };
}

// ============================================
// Mutations
// ============================================

export function useCreateDriver() {
  const toast = useToast();
  const navigate = useNavigate();
  const { currentLanguage } = useLanguage();
  const { user, refreshProfile } = useAuth();
  const isAr = currentLanguage === "ar";
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (dto: SupervisorCreateDriverDto) => {
      const payload: SupervisorCreateDriverDto = { ...dto };

      // Resolve cityId from supervisor profile if omitted
      if (!payload.cityId) {
        let supervisorCityId = user?.cityId ?? null;

        if (!supervisorCityId) {
          try {
            const profileRes = await apiClient.get<SupervisorProfileDto>(
              ENDPOINTS.SUPERVISOR.PROFILE,
            );
            const profile = unwrapPayload(profileRes) as SupervisorProfileDto | null;
            supervisorCityId = profile?.cityId ?? null;

            if (supervisorCityId) void refreshProfile();
          } catch (err) {
            if (import.meta.env.DEV) {
              console.error(
                "[useCreateDriver] profile fetch failed while resolving cityId:",
                err,
              );
            }
          }
        }

        if (!supervisorCityId) {
          throw new Error(
            isAr
              ? "لا توجد مدينة معيّنة لحساب المشرف. يرجى التواصل مع المسؤول لتعيين مدينتك أولاً."
              : "No city is assigned to your supervisor account. Please contact an administrator to assign your city first.",
          );
        }

        payload.cityId = supervisorCityId;
      }

      const response = await apiClient.post<DriverSupervisionDto>(
        ENDPOINTS.SUPERVISOR.CREATE_DRIVER,
        payload,
      );
      return unwrapPayload(response) as DriverSupervisionDto;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [DRIVERS_KEY] });
      toast.success(
        isAr ? "تم إضافة السائق بنجاح" : "Driver created successfully",
      );
      navigate("/dashboard/drivers");
    },
    onError: (err: Error) => {
      toast.error(isAr ? "فشل إضافة السائق" : "Failed to create driver", {
        description: err.message,
      });
    },
  });
}

export function useUpdateDriver() {
  const toast = useToast();
  const navigate = useNavigate();
  const { currentLanguage } = useLanguage();
  const isAr = currentLanguage === "ar";
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      driverId,
      dto,
    }: {
      driverId: string;
      dto: SupervisorUpdateDriverDto;
    }) => {
      const response = await apiClient.put<DriverSupervisionDto>(
        ENDPOINTS.SUPERVISOR.UPDATE_DRIVER(driverId),
        dto,
      );
      return unwrapPayload(response) as DriverSupervisionDto;
    },
    onSuccess: (_, { driverId }) => {
      queryClient.invalidateQueries({ queryKey: [DRIVERS_KEY] });
      queryClient.invalidateQueries({
        queryKey: [DRIVER_DETAIL_KEY, driverId],
      });
      toast.success(
        isAr ? "تم حفظ بيانات السائق بنجاح" : "Driver updated successfully",
      );
      navigate("/dashboard/drivers");
    },
    onError: (err: Error) => {
      toast.error(isAr ? "فشل حفظ بيانات السائق" : "Failed to update driver", {
        description: err.message,
      });
    },
  });
}

// ============================================
// Page hook
// ============================================

const MAX_PAGE_SIZE = 100; // Matches SupervisorService.MaxPageSize

export function useDriversPage() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState<DriverFilterParams>({
    page: 1,
    pageSize: 10,
    sortBy: "fullName",
    sortOrder: "asc",
  });
  const [search, setSearch] = useState("");

  const {
    data: allDrivers,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<DriverDto[]>({
    queryKey: [DRIVERS_KEY],
    queryFn: async () => {
      const params: SupervisorDriverFilterDto = {
        PageIndex: 1,
        PageSize: MAX_PAGE_SIZE,
      };
      const response = await apiClient.get<unknown>(
        ENDPOINTS.SUPERVISOR.DRIVERS,
        params as unknown as Record<string, string | number | boolean>,
      );
      const page = extractPage(response);
      return page.items.map(mapDriver);
    },
    staleTime: 30_000,
  });

  const deferredSearch = useDeferredValue(search);

  // Client-side filter + sort
  const filteredDrivers = useMemo(() => {
    if (!allDrivers) return [];
    let result = [...allDrivers];

    if (deferredSearch.trim()) {
      const term = deferredSearch.trim().toLowerCase();
      result = result.filter(
        (d) =>
          d.fullName.toLowerCase().includes(term) ||
          d.phoneNumber.includes(term) ||
          (d.email && d.email.toLowerCase().includes(term)),
      );
    }

    if (filters.status) {
      result = result.filter((d) => d.status === filters.status);
    }

    const sortBy = (filters.sortBy || "fullName") as keyof DriverDto;
    const sortOrder = filters.sortOrder || "asc";
    result.sort((a, b) => {
      const aRaw = a[sortBy];
      const bRaw = b[sortBy];
      if (typeof aRaw === "number" && typeof bRaw === "number") {
        return sortOrder === "asc" ? aRaw - bRaw : bRaw - aRaw;
      }
      const aVal = String(aRaw ?? "").toLowerCase();
      const bVal = String(bRaw ?? "").toLowerCase();
      if (aVal < bVal) return sortOrder === "asc" ? -1 : 1;
      if (aVal > bVal) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });

    return result;
  }, [
    allDrivers,
    deferredSearch,
    filters.status,
    filters.sortBy,
    filters.sortOrder,
  ]);

  const totalCount = filteredDrivers.length;
  const totalPages = Math.max(
    1,
    Math.ceil(totalCount / (filters.pageSize || 10)),
  );
  const startIndex = ((filters.page || 1) - 1) * (filters.pageSize || 10);
  const drivers = filteredDrivers.slice(
    startIndex,
    startIndex + (filters.pageSize || 10),
  );

  const createDriver = useCreateDriver();

  const handleSearch = useCallback((value: string) => {
    setSearch(value);
    setFilters((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
  }, []);

  const handlePageChange = useCallback((page: number) => {
    setFilters((prev) => ({ ...prev, page }));
  }, []);

  const handleSort = useCallback((column: string) => {
    setFilters((prev) => ({
      ...prev,
      sortBy: column,
      sortOrder:
        prev.sortBy === column && prev.sortOrder === "asc" ? "desc" : "asc",
    }));
  }, []);

  const handleStatusFilter = useCallback((status: string | undefined) => {
    setFilters((prev) => ({
      ...prev,
      status: (status || undefined) as DriverStatus | undefined,
      page: 1,
    }));
  }, []);

  const handleOpenCreate = useCallback(() => {
    navigate("/dashboard/drivers/new");
  }, [navigate]);

  const handleOpenEdit = useCallback(
    (driver: DriverDto) => {
      navigate(`/dashboard/drivers/${driver.id}/edit`);
    },
    [navigate],
  );

  return {
    drivers,
    allFilteredDrivers: filteredDrivers,
    totalCount,
    totalPages,
    isLoading,
    isError,
    error,
    refetch,
    filters,
    search,
    createDriver,
    handleSearch,
    handlePageChange,
    handleSort,
    handleStatusFilter,
    handleOpenCreate,
    handleOpenEdit,
  };
}

// ============================================
// Detail
// ============================================

export function useDriverDetail(driverId: string | undefined) {
  return useQuery<DriverDto>({
    queryKey: [DRIVER_DETAIL_KEY, driverId],
    queryFn: async () => {
      const response = await apiClient.get<DriverSupervisionDto>(
        ENDPOINTS.SUPERVISOR.DRIVER_BY_ID(driverId!),
      );
      return mapDriver(unwrapPayload(response) as DriverSupervisionDto);
    },
    enabled: !!driverId,
    staleTime: 30_000,
  });
}