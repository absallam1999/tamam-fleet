import { useState, useMemo, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/config/api";
import type {
  SupervisorOrderDto,
  AssignOrderDto,
  ReassignOrderDto,
  DriverSupervisionDto,
  PagedResult,
} from "@shared/types";
import { useToast } from "@shared/components/Toaster";
import { useLanguage } from "@/shared/hooks/useLanguage";

// ============================================
// Keys
// ============================================

export const PENDING_ORDERS_KEY = "fleet-supervisor-pending-orders";
export const ACTIVE_ORDERS_KEY = "fleet-supervisor-active-orders";
export const AVAILABLE_DRIVERS_KEY = "fleet-supervisor-available-drivers";

// ============================================
// Helpers
// ============================================

const MAX_PAGE_SIZE = 100;

const TERMINAL_STATUSES = new Set<string>([
  "Delivered",
  "Cancelled",
  "Failed",
  "DeliveryFailed",
  "Rejected",
  "AcceptanceTimeout",
]);

const isTerminalStatus = (status: string | null | undefined): boolean =>
  Boolean(status && TERMINAL_STATUSES.has(status));

export function isCashOrder(
  order:
    | Pick<SupervisorOrderDto, "paymentMethod" | "cashToCollect">
    | null
    | undefined,
): boolean {
  if (!order) return false;
  return (
    order.paymentMethod?.toLowerCase() === "cash" ||
    (order.cashToCollect ?? 0) > 0
  );
}

export function isDriverBlockedForOrder(
  order:
    | Pick<SupervisorOrderDto, "paymentMethod" | "cashToCollect">
    | null
    | undefined,
  driver:
    | Pick<DriverSupervisionDto, "isBlockedForCashOrders">
    | null
    | undefined,
): boolean {
  return isCashOrder(order) && Boolean(driver?.isBlockedForCashOrders);
}

function extractItems<T>(raw: unknown): T[] {
  let payload: any = raw;
  for (let depth = 0; depth < 6; depth += 1) {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload as T[];
    if (typeof payload !== "object") return [];

    if (Array.isArray(payload.items)) {
      return payload.items as T[];
    }

    const isAxiosResponse =
      payload.data !== undefined &&
      (payload.status !== undefined ||
        payload.headers !== undefined ||
        payload.config !== undefined);
    if (isAxiosResponse) {
      payload = payload.data;
      continue;
    }

    if (
      Object.prototype.hasOwnProperty.call(payload, "data") &&
      (payload.success !== undefined ||
        payload.message !== undefined ||
        payload.errors !== undefined ||
        payload.data !== undefined)
    ) {
      payload = payload.data;
      continue;
    }

    break;
  }
  return [];
}

// ============================================
// Hook
// ============================================

export function useFleetOrders() {
  const toast = useToast();
  const { currentLanguage } = useLanguage();
  const queryClient = useQueryClient();
  const isAr = currentLanguage === "ar";

  const [activeTab, setActiveTab] = useState<"pending" | "active">("pending");

  // Assign modal
  const [assignTarget, setAssignTarget] = useState<SupervisorOrderDto | null>(
    null,
  );
  const [selectedDriverId, setSelectedDriverId] = useState<string>("");
  const [assignNotes, setAssignNotes] = useState("");

  // Reassign modal
  const [reassignTarget, setReassignTarget] =
    useState<SupervisorOrderDto | null>(null);
  const [reassignDriverId, setReassignDriverId] = useState<string>("");
  const [reassignNotes, setReassignNotes] = useState("");

  // ── PENDING ──
  const {
    data: pendingOrdersData,
    isLoading: pendingLoading,
    isError: pendingError,
    error: pendingErr,
    refetch: refetchPending,
  } = useQuery<SupervisorOrderDto[]>({
    queryKey: [PENDING_ORDERS_KEY],
    queryFn: async () => {
      const response = await apiClient.get<
        PagedResult<SupervisorOrderDto> | SupervisorOrderDto[]
      >(ENDPOINTS.SUPERVISOR.ORDERS_UNASSIGNED, {
        PageIndex: 1,
        PageSize: MAX_PAGE_SIZE,
      });
      return extractItems<SupervisorOrderDto>(response);
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  // ── ALL SCOPED ORDERS ──
  const {
    data: allOrdersData,
    isLoading: allOrdersLoading,
    isError: allOrdersError,
    error: allOrdersErr,
    refetch: refetchAllOrders,
  } = useQuery<SupervisorOrderDto[]>({
    queryKey: [ACTIVE_ORDERS_KEY],
    queryFn: async () => {
      const response = await apiClient.get<
        PagedResult<SupervisorOrderDto> | SupervisorOrderDto[]
      >(ENDPOINTS.SUPERVISOR.ORDERS, {
        PageIndex: 1,
        PageSize: MAX_PAGE_SIZE,
      });
      return extractItems<SupervisorOrderDto>(response);
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  // ── ACTIVE (ASSIGNED) ──
  const activeOrders: SupervisorOrderDto[] = useMemo(
    () =>
      (allOrdersData ?? []).filter(
        (o) => o.driverId != null && !isTerminalStatus(o.status),
      ),
    [allOrdersData],
  );

  // ── AVAILABLE DRIVERS ──
  const {
    data: availableDriversData,
    isLoading: driversLoading,
    isFetching: driversFetching,
    refetch: refetchAvailableDriversQuery,
  } = useQuery<DriverSupervisionDto[]>({
    queryKey: [AVAILABLE_DRIVERS_KEY],
    queryFn: async () => {
      const response = await apiClient.get<
        DriverSupervisionDto[] | PagedResult<DriverSupervisionDto>
      >(ENDPOINTS.SUPERVISOR.DRIVERS_AVAILABLE);
      return extractItems<DriverSupervisionDto>(response);
    },
    staleTime: 15_000,
  });

  const pendingOrders = pendingOrdersData ?? [];
  const allOrders = allOrdersData ?? [];
  const availableDrivers = availableDriversData ?? [];

  const invalidateOrderRelatedQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: [PENDING_ORDERS_KEY] });
    queryClient.invalidateQueries({ queryKey: [ACTIVE_ORDERS_KEY] });
    queryClient.invalidateQueries({ queryKey: [AVAILABLE_DRIVERS_KEY] });
    queryClient.invalidateQueries({ queryKey: ["navbar-drivers-full-list"] });
    queryClient.invalidateQueries({ queryKey: ["supervisor-dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["fleet-dashboard"] });
  }, [queryClient]);

  // ============================================
  // Mutations
  // ============================================

  const assignOrder = useMutation<
    SupervisorOrderDto | null,
    Error,
    AssignOrderDto
  >({
    mutationFn: async (dto) => {
      const response = await apiClient.post<SupervisorOrderDto>(
        ENDPOINTS.SUPERVISOR.ASSIGN_ORDER,
        dto,
      );
      return (response as any)?.data ?? (response as any) ?? null;
    },
    onSuccess: () => {
      invalidateOrderRelatedQueries();
      toast.success(
        isAr ? "تم تعيين الطلب بنجاح" : "Order assigned successfully",
      );
      setAssignTarget(null);
      setSelectedDriverId("");
      setAssignNotes("");
    },
    onError: (err: Error) => {
      toast.error(isAr ? "فشل تعيين الطلب" : "Failed to assign order", {
        description: err.message,
      });
    },
  });

  const reassignOrder = useMutation<
    SupervisorOrderDto | null,
    Error,
    { orderId: string; dto: ReassignOrderDto }
  >({
    mutationFn: async ({ orderId, dto }) => {
      const response = await apiClient.post<SupervisorOrderDto>(
        ENDPOINTS.SUPERVISOR.REASSIGN_ORDER(orderId),
        dto,
      );
      return (response as any)?.data ?? (response as any) ?? null;
    },
    onSuccess: () => {
      invalidateOrderRelatedQueries();
      toast.success(
        isAr ? "تم إعادة تعيين الطلب بنجاح" : "Order reassigned successfully",
      );
      setReassignTarget(null);
      setReassignDriverId("");
      setReassignNotes("");
    },
    onError: (err: Error) => {
      toast.error(isAr ? "فشل إعادة تعيين الطلب" : "Failed to reassign order", {
        description: err.message,
      });
    },
  });

  const unassignOrder = useMutation<void, Error, string>({
    mutationFn: async (tripOrStoreOrderId) => {
      await apiClient.delete<void>(
        ENDPOINTS.SUPERVISOR.UNASSIGN_ORDER(tripOrStoreOrderId),
      );
    },
    onSuccess: () => {
      invalidateOrderRelatedQueries();
      toast.success(
        isAr ? "تم إلغاء تعيين الطلب بنجاح" : "Order unassigned successfully",
      );
    },
    onError: (err: Error) => {
      toast.error(isAr ? "فشل إلغاء تعيين الطلب" : "Failed to unassign order", {
        description: err.message,
      });
    },
  });

  // ============================================
  // Handlers
  // ============================================

  const handleOpenAssign = useCallback(
    (order: SupervisorOrderDto) => {
      setAssignTarget(order);
      setSelectedDriverId("");
      setAssignNotes("");
      void queryClient.invalidateQueries({
        queryKey: [AVAILABLE_DRIVERS_KEY],
      });
    },
    [queryClient],
  );

  const handleCloseAssign = useCallback(() => {
    setAssignTarget(null);
    setSelectedDriverId("");
    setAssignNotes("");
  }, []);

  const handleConfirmAssign = useCallback(() => {
    if (!assignTarget || !selectedDriverId) return;

    const chosenDriver = availableDrivers.find(
      (d) => d.driverId === selectedDriverId,
    );
    if (isDriverBlockedForOrder(assignTarget, chosenDriver)) {
      toast.error(
        isAr
          ? "محفظة السائق تتجاوز حد المديونية للطلبات النقدية"
          : "Driver wallet debt exceeds the limit for cash orders",
      );
      return;
    }

    assignOrder.mutate({
      storeOrderId: assignTarget.storeOrderId,
      deliveryTripId: assignTarget.deliveryTripId ?? null,
      driverId: selectedDriverId,
      notes: assignNotes.trim() || null,
    });
  }, [
    assignTarget,
    selectedDriverId,
    assignNotes,
    availableDrivers,
    assignOrder,
    toast,
    isAr,
  ]);

  const handleOpenReassign = useCallback(
    (order: SupervisorOrderDto) => {
      setReassignTarget(order);
      setReassignDriverId("");
      setReassignNotes("");
      void queryClient.invalidateQueries({
        queryKey: [AVAILABLE_DRIVERS_KEY],
      });
    },
    [queryClient],
  );

  const handleCloseReassign = useCallback(() => {
    setReassignTarget(null);
    setReassignDriverId("");
    setReassignNotes("");
  }, []);

  const handleConfirmReassign = useCallback(() => {
    if (!reassignTarget || !reassignDriverId) return;

    const chosenDriver = availableDrivers.find(
      (d) => d.driverId === reassignDriverId,
    );
    if (isDriverBlockedForOrder(reassignTarget, chosenDriver)) {
      toast.error(
        isAr
          ? "محفظة السائق تتجاوز حد المديونية للطلبات النقدية"
          : "Driver wallet debt exceeds the limit for cash orders",
      );
      return;
    }

    reassignOrder.mutate({
      orderId: reassignTarget.deliveryTripId ?? reassignTarget.storeOrderId,
      dto: {
        driverId: reassignDriverId,
        notes: reassignNotes.trim() || null,
      },
    });
  }, [
    reassignTarget,
    reassignDriverId,
    reassignNotes,
    availableDrivers,
    reassignOrder,
    toast,
    isAr,
  ]);

  const handleUnassign = useCallback(
    (tripOrStoreOrderId: string) => {
      if (
        window.confirm(
          isAr
            ? "هل أنت متأكد من إلغاء تعيين هذا الطلب؟"
            : "Are you sure you want to unassign this order?",
        )
      ) {
        unassignOrder.mutate(tripOrStoreOrderId);
      }
    },
    [unassignOrder, isAr],
  );

  const refetchAvailableDrivers = useCallback(
    () => refetchAvailableDriversQuery(),
    [refetchAvailableDriversQuery],
  );

  return {
    // Lists
    pendingOrders,
    activeOrders,
    allOrders,
    availableDrivers,

    // Loading / error
    pendingLoading,
    activeLoading: allOrdersLoading,
    pendingError,
    activeError: allOrdersError,
    pendingErr,
    activeErr: allOrdersErr,

    // Refetch
    refetchPending,
    refetchActive: refetchAllOrders,
    refetchAvailableDrivers,

    // Tab
    activeTab,
    setActiveTab,

    // Assign
    assignTarget,
    selectedDriverId,
    setSelectedDriverId,
    assignNotes,
    setAssignNotes,
    assignOrder,
    handleOpenAssign,
    handleCloseAssign,
    handleConfirmAssign,

    // Reassign
    reassignTarget,
    reassignDriverId,
    setReassignDriverId,
    reassignNotes,
    setReassignNotes,
    reassignOrder,
    handleOpenReassign,
    handleCloseReassign,
    handleConfirmReassign,

    // Unassign
    unassignOrder,
    handleUnassign,

    // Meta
    driversLoading: driversLoading || driversFetching,
  };
}
