import { useState, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/shared/hooks/useLanguage";
import { useFleetOrders } from "@/shared/hooks/useFleetOrders";
import { apiClient } from "@/lib/api-client";
import { ENDPOINTS } from "@/config/api";
import { formatCurrency, getRelativeTime } from "@shared/utils/formatters";
import { cn } from "@shared/utils/cn";
import type {
  SupervisorOrderDto,
  DriverSupervisionDto,
  PagedResult,
} from "@shared/types";

interface OrderHandlingProfile {
  temperatureClass?: string | null;
  preparationType?: string | null;
  maximumHoldingDurationMinutes?: number | null;
  maximumTransitDurationMinutes?: number | null;
  requiredStorage?: string | null;
  handlingInstructions?: string | null;
  compatibilityGroup?: string | null;
}

interface OrderProductItem {
  id?: string;
  productId?: string;
  productName?: string | null;
  productNameAr?: string | null;
  productNameEn?: string | null;
  quantity: number;
  unitPrice?: number | null;
  subtotal?: number | null;
  specialInstructions?: string | null;
  options?: string[] | null;
  temperatureClass?: string | null;
  handlingInstructions?: string | null;
  handlingProfile?: OrderHandlingProfile | null;
}

interface OrderLocationParty {
  id?: string;
  name?: string | null;
  nameAr?: string | null;
  nameEn?: string | null;
  fullName?: string | null;
  phoneNumber?: string | null;
  phone?: string | null;
  address?: string | null;
  fullAddress?: string | null;
  street?: string | null;
  streetAr?: string | null;
  streetEn?: string | null;
  district?: string | null;
  city?: string | null;
  cityAr?: string | null;
  cityEn?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  additionalInstructions?: string | null;
}

function unwrapApiPayload<T = unknown>(value: unknown): T | null {
  let payload: any = value;
  for (let depth = 0; depth < 6; depth += 1) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      break;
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
        payload.errors !== undefined)
    ) {
      payload = payload.data;
      continue;
    }

    break;
  }
  return (payload ?? null) as T | null;
}

interface SupervisorOrderExpandedDto
  extends Omit<
    SupervisorOrderDto,
    "subtotal" | "deliveryFee" | "discount" | "items"
  > {
  storeId?: string | null;
  store?: OrderLocationParty | null;
  customer?: OrderLocationParty | null;
  deliveryAddressDetails?: OrderLocationParty | null;

  paymentMethod?: string | null;
  subtotal?: number | null;
  deliveryFee?: number | null;
  discount?: number | null;
  notes?: string | null;
  items?: OrderProductItem[] | null;
}

// ============================================
// Translations
// ============================================

const t = {
  title: { ar: "إدارة الطلبات", en: "Orders Management" },
  subtitle: {
    ar: "تعيين وإدارة طلبات التوصيل",
    en: "Assign and manage delivery orders",
  },

  // Tabs
  tabPending: { ar: "طلبات غير مسندة", en: "Unassigned Orders" },
  tabActive: { ar: "طلبات نشطة", en: "Active Orders" },

  // Table
  orderNumber: { ar: "رقم الطلب", en: "Order #" },
  customer: { ar: "العميل", en: "Customer" },
  store: { ar: "المتجر", en: "Store" },
  driver: { ar: "السائق", en: "Driver" },
  amount: { ar: "المبلغ", en: "Amount" },
  status: { ar: "الحالة", en: "Status" },
  time: { ar: "الوقت", en: "Time" },
  actions: { ar: "إجراءات", en: "Actions" },

  // Expanded details
  storeInfoAndLocation: {
    ar: "بيانات وموقع المتجر",
    en: "Store Info & Location",
  },
  customerInfoAndLocation: {
    ar: "بيانات وموقع العميل",
    en: "Customer Info & Location",
  },
  productsAndHandling: {
    ar: "المنتجات وتعليمات المناولة",
    en: "Products & Handling Info",
  },
  openInMaps: { ar: "فتح في الخرائط", en: "Open in Maps" },
  noLocationCoords: {
    ar: "لا توجد إحداثيات موقع",
    en: "No coordinates available",
  },
  noItemsData: {
    ar: "لا توجد تفاصيل منتجات متاحة لهذا الطلب",
    en: "No item details available for this order",
  },
  loadingDetails: {
    ar: "جاري تحميل التفاصيل...",
    en: "Loading order details...",
  },
  specialInstructions: {
    ar: "ملاحظات العميل",
    en: "Special Instructions",
  },
  paymentMethod: { ar: "طريقة الدفع", en: "Payment" },
  subtotal: { ar: "المجموع الفرعي", en: "Subtotal" },
  deliveryFee: { ar: "التوصيل", en: "Delivery Fee" },
  discount: { ar: "الخصم", en: "Discount" },
  total: { ar: "الإجمالي", en: "Total" },
  temperatureClass: { ar: "الحرارة / التصنيف", en: "Temperature" },
  maxHolding: { ar: "أقصى حفظ", en: "Max Hold" },
  maxTransit: { ar: "أقصى توصيل", en: "Max Transit" },
  requiredStorage: { ar: "التخزين", en: "Storage" },
  prepType: { ar: "التحضير", en: "Prep" },
  compatibilityGroup: { ar: "التوافق", en: "Group" },
  handlingInstructions: { ar: "تعليمات المناولة", en: "Handling" },
  minutes: { ar: "دقيقة", en: "min" },

  // Real API order statuses
  statusAssigned: { ar: "تم الإسناد", en: "Assigned" },
  statusAccepted: { ar: "مقبول", en: "Accepted" },
  statusPreparing: { ar: "قيد التحضير", en: "Preparing" },
  statusArrivedAtStore: { ar: "وصل للمتجر", en: "Arrived at Store" },
  statusReadyForPickup: { ar: "جاهز للاستلام", en: "Ready for Pickup" },
  statusAssignedToTrip: { ar: "مضاف لرحلة", en: "Assigned to Trip" },
  statusPickedUp: { ar: "تم الاستلام", en: "Picked Up" },
  statusInTransit: { ar: "في الطريق", en: "In Transit" },
  statusDelivered: { ar: "تم التوصيل", en: "Delivered" },
  statusCancelled: { ar: "ملغي", en: "Cancelled" },
  statusRejected: { ar: "مرفوض", en: "Rejected" },
  statusAcceptanceTimeout: {
    ar: "انتهت مهلة القبول",
    en: "Acceptance Timeout",
  },
  statusFailed: { ar: "فشل", en: "Failed" },

  // Actions
  assign: { ar: "تعيين", en: "Assign" },
  reassign: { ar: "إعادة تعيين", en: "Reassign" },
  unassign: { ar: "إلغاء التعيين", en: "Unassign" },

  // Assign modal
  assignTitle: { ar: "تعيين طلب لسائق", en: "Assign Order to Driver" },
  selectDriver: { ar: "اختر السائق", en: "Select Driver" },
  notes: { ar: "ملاحظات (اختياري)", en: "Notes (optional)" },
  notesPlaceholder: {
    ar: "أي ملاحظات إضافية...",
    en: "Any additional notes...",
  },
  confirmAssign: { ar: "تأكيد التعيين", en: "Confirm Assign" },
  assigning: { ar: "جاري التعيين...", en: "Assigning..." },
  reassignTitle: { ar: "إعادة تعيين الطلب", en: "Reassign Order" },
  confirmReassign: { ar: "تأكيد إعادة التعيين", en: "Confirm Reassign" },
  reassigning: { ar: "جاري إعادة التعيين...", en: "Reassigning..." },
  cancel: { ar: "إلغاء", en: "Cancel" },
  noDrivers: { ar: "لا يوجد سائقين متاحين", en: "No available drivers" },
  dismiss: { ar: "إغلاق", en: "Dismiss" },
  loadingDrivers: { ar: "جاري تحميل السائقين...", en: "Loading drivers..." },

  // Empty
  noPending: { ar: "لا توجد طلبات غير مسندة", en: "No unassigned orders" },
  noActive: { ar: "لا توجد طلبات نشطة", en: "No active orders" },
  noPendingDesc: {
    ar: "جميع الطلبات تم إسنادها لسائقين",
    en: "All orders have been assigned to drivers",
  },
  noActiveDesc: {
    ar: "لا توجد طلبات قيد التوصيل حالياً",
    en: "No orders are currently being delivered",
  },

  // Stats
  pendingCount: { ar: "غير مسندة", en: "unassigned" },
  activeCount: { ar: "نشطة", en: "active" },
  refresh: { ar: "تحديث", en: "Refresh" },
  retry: { ar: "إعادة المحاولة", en: "Retry" },
} as const;

const TEMPERATURE_META: Record<
  string,
  { ar: string; en: string; badgeClass: string }
> = {
  Ambient: {
    ar: "عادي",
    en: "Ambient",
    badgeClass:
      "bg-surface-100 text-surface-700 border-surface-200 dark:bg-surface-800 dark:text-surface-300 dark:border-surface-700",
  },
  Hot: {
    ar: "ساخن",
    en: "Hot",
    badgeClass:
      "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
  },
  Chilled: {
    ar: "مبرد",
    en: "Chilled",
    badgeClass:
      "bg-info-50 text-info-700 border-info-200 dark:bg-info-500/10 dark:text-info-400 dark:border-info-500/20",
  },
  Frozen: {
    ar: "مجمد",
    en: "Frozen",
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-400 dark:border-blue-500/20",
  },
  Fragile: {
    ar: "قابل للكسر",
    en: "Fragile",
    badgeClass:
      "bg-warning-50 text-warning-700 border-warning-200 dark:bg-warning-500/10 dark:text-warning-400 dark:border-warning-500/20",
  },
  SpecialHandling: {
    ar: "عناية خاصة",
    en: "Special Handling",
    badgeClass:
      "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20",
  },
};

// ============================================
// Status Config
// ============================================

const getOrderStatusConfig = (isAr: boolean) => {
  const tr = (key: keyof typeof t) => (isAr ? t[key].ar : t[key].en);
  return {
    Assigned: {
      label: tr("statusAssigned"),
      className:
        "bg-info-50 text-info-700 border-info-200 dark:bg-info-500/10 dark:text-info-400 dark:border-info-500/20",
      dot: "bg-info-500",
    },
    Accepted: {
      label: tr("statusAccepted"),
      className:
        "bg-info-50 text-info-700 border-info-200 dark:bg-info-500/10 dark:text-info-400 dark:border-info-500/20",
      dot: "bg-info-500",
    },
    Preparing: {
      label: tr("statusPreparing"),
      className:
        "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20",
      dot: "bg-purple-500",
    },
    ArrivedAtStore: {
      label: tr("statusArrivedAtStore"),
      className:
        "bg-warning-50 text-warning-700 border-warning-200 dark:bg-warning-500/10 dark:text-warning-400 dark:border-warning-500/20",
      dot: "bg-warning-500",
    },
    ReadyForPickup: {
      label: tr("statusReadyForPickup"),
      className:
        "bg-warning-50 text-warning-700 border-warning-200 dark:bg-warning-500/10 dark:text-warning-400 dark:border-warning-500/20",
      dot: "bg-warning-500",
    },
    AssignedToTrip: {
      label: tr("statusAssignedToTrip"),
      className:
        "bg-warning-50 text-warning-700 border-warning-200 dark:bg-warning-500/10 dark:text-warning-400 dark:border-warning-500/20",
      dot: "bg-warning-500",
    },
    PickedUp: {
      label: tr("statusPickedUp"),
      className:
        "bg-primary-50 text-primary-700 border-primary-200 dark:bg-primary-500/10 dark:text-primary-400 dark:border-primary-500/20",
      dot: "bg-primary-500",
    },
    InTransit: {
      label: tr("statusInTransit"),
      className:
        "bg-primary-50 text-primary-700 border-primary-200 dark:bg-primary-500/10 dark:text-primary-400 dark:border-primary-500/20",
      dot: "bg-primary-500",
    },
    Delivered: {
      label: tr("statusDelivered"),
      className:
        "bg-success-50 text-success-700 border-success-200 dark:bg-success-500/10 dark:text-success-400 dark:border-success-500/20",
      dot: "bg-success-500",
    },
    Cancelled: {
      label: tr("statusCancelled"),
      className:
        "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
      dot: "bg-error-500",
    },
    Rejected: {
      label: tr("statusRejected"),
      className:
        "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
      dot: "bg-error-500",
    },
    AcceptanceTimeout: {
      label: tr("statusAcceptanceTimeout"),
      className:
        "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
      dot: "bg-error-500",
    },
    Failed: {
      label: tr("statusFailed"),
      className:
        "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
      dot: "bg-error-500",
    },
    DeliveryFailed: {
      label: tr("statusFailed"),
      className:
        "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
      dot: "bg-error-500",
    },
  } as Record<string, { label: string; className: string; dot: string }>;
};

// ============================================
// Helpers
// ============================================

function buildMapsUrl(
  lat?: number | null,
  lng?: number | null,
): string | null {
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    (lat === 0 && lng === 0)
  ) {
    return null;
  }
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

// ============================================
// Expanded Order Panel (mounts ONLY when expanded)
// ============================================

const OrderExpandedDetails: React.FC<{
  order: SupervisorOrderExpandedDto;
  isAr: boolean;
  lang: (obj: { ar: string; en: string }) => string;
}> = ({ order, isAr, lang }) => {
  const hasInlineDetails =
    (order.items?.length ?? 0) > 0 ||
    typeof order.storeLatitude === "number" ||
    typeof order.deliveryLatitude === "number";

  const { data: detailData, isLoading: detailLoading } =
    useQuery<SupervisorOrderExpandedDto | null>({
      queryKey: ["fleet-order-detail", order.storeOrderId],
      queryFn: async () => {
        try {
          const response = await apiClient.get<unknown>(
            `${ENDPOINTS.SUPERVISOR.ORDERS}/${encodeURIComponent(order.storeOrderId)}`,
          );
          return unwrapApiPayload<SupervisorOrderExpandedDto>(response);
        } catch {
          return null;
        }
      },
      enabled: !hasInlineDetails,
      staleTime: 30_000,
      retry: false,
    });

  const d: SupervisorOrderExpandedDto = detailData
    ? { ...order, ...detailData }
    : order;

  // Lazy-fetch store address & coordinates from public stores endpoint ONLY when expanded
  const resolvedStoreId = d.storeId ?? d.store?.id ?? null;
  const searchStoreName = (d.storeName || d.storeNameAr || "").trim();
  const hasStoreAddressAlready = Boolean(
    d.store?.fullAddress ||
      d.store?.address ||
      d.storeAddress ||
      (typeof d.storeLatitude === "number" && d.storeLatitude !== 0),
  );

  const publicStoreLookupKey = resolvedStoreId || searchStoreName;
  const { data: publicStore, isLoading: storeLoading } =
    useQuery<OrderLocationParty | null>({
      // This component is mounted only while the order row is expanded, so
      // this query cannot run for collapsed orders.
      queryKey: ["public-store-detail", publicStoreLookupKey],
      queryFn: async () => {
        if (!publicStoreLookupKey) return null;

        try {
          if (resolvedStoreId) {
            const response = await apiClient.get<unknown>(
              `/api/browse/stores/${encodeURIComponent(resolvedStoreId)}`,
            );
            return unwrapApiPayload<OrderLocationParty>(response);
          }

          const response = await apiClient.get<unknown>(
            "/api/browse/stores/search",
            { Search: searchStoreName, PageSize: 5 },
          );
          const payload = unwrapApiPayload<
            PagedResult<OrderLocationParty> | OrderLocationParty[]
          >(response);
          const list = Array.isArray(payload)
            ? payload
            : Array.isArray(payload?.items)
              ? payload.items
              : [];
          const lower = searchStoreName.toLocaleLowerCase();

          return (
            list.find((store) => {
              const names = [store.nameEn, store.nameAr, store.name]
                .filter((name): name is string => Boolean(name))
                .map((name) => name.trim().toLocaleLowerCase());
              return names.includes(lower);
            }) ?? list[0] ?? null
          );
        } catch {
          return null;
        }
      },
      enabled:
        !hasStoreAddressAlready && Boolean(publicStoreLookupKey),
      staleTime: 5 * 60_000,
      retry: false,
    });

  // Store info & coordinates
  const storeName =
    (isAr
      ? d.storeNameAr ||
        d.store?.nameAr ||
        publicStore?.nameAr ||
        d.storeName ||
        publicStore?.nameEn
      : d.storeName ||
        d.store?.nameEn ||
        publicStore?.nameEn ||
        d.storeNameAr ||
        publicStore?.nameAr) ||
    d.store?.name ||
    publicStore?.name ||
    "—";

  const storePhone =
    d.store?.phoneNumber ||
    d.store?.phone ||
    d.storePhone ||
    publicStore?.phoneNumber ||
    publicStore?.phone;

  const publicStoreStreet = isAr
    ? publicStore?.streetAr || publicStore?.streetEn || publicStore?.street
    : publicStore?.streetEn || publicStore?.streetAr || publicStore?.street;
  const publicStoreCity = isAr
    ? publicStore?.cityAr || publicStore?.cityEn || publicStore?.city
    : publicStore?.cityEn || publicStore?.cityAr || publicStore?.city;

  const storeAddress =
    d.store?.fullAddress ||
    d.store?.address ||
    [d.store?.street, d.store?.district, d.store?.city]
      .filter(Boolean)
      .join(", ") ||
    d.storeAddress ||
    publicStore?.fullAddress ||
    publicStore?.address ||
    [publicStoreStreet, publicStore?.district, publicStoreCity]
      .filter(Boolean)
      .join(", ") ||
    null;

  const storeLat =
    d.store?.latitude ?? d.storeLatitude ?? publicStore?.latitude ?? null;
  const storeLng =
    d.store?.longitude ?? d.storeLongitude ?? publicStore?.longitude ?? null;
  const storeMapsUrl = buildMapsUrl(storeLat, storeLng);

  // Customer info & coordinates
  const customerName =
    d.customer?.fullName || d.customer?.name || d.customerName || "—";
  const customerPhone =
    d.customer?.phoneNumber || d.customer?.phone || d.customerPhone;
  const customerAddress =
    d.deliveryAddressDetails?.fullAddress ||
    d.deliveryAddressDetails?.address ||
    d.customer?.fullAddress ||
    d.customer?.address ||
    d.deliveryAddress ||
    null;
  const customerLat =
    d.deliveryAddressDetails?.latitude ??
    d.deliveryLatitude ??
    d.customer?.latitude ??
    null;
  const customerLng =
    d.deliveryAddressDetails?.longitude ??
    d.deliveryLongitude ??
    d.customer?.longitude ??
    null;
  const customerMapsUrl = buildMapsUrl(customerLat, customerLng);
  const addressInstructions = d.deliveryAddressDetails?.additionalInstructions;

  const items = d.items ?? [];
  const orderNotes = d.specialInstructions || d.notes;

  return (
    <div className="border-t border-surface-100 dark:border-surface-800 bg-surface-50/70 dark:bg-surface-800/20 p-5 space-y-4">
      {(detailLoading || storeLoading) && (
        <div className="flex items-center gap-2 text-xs text-surface-400">
          <svg
            className="w-3.5 h-3.5 animate-spin text-primary-500"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
            />
          </svg>
          <span>{lang(t.loadingDetails)}</span>
        </div>
      )}

      {/* Store & Customer Location Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Store Info & Location */}
        <div className="rounded-2xl bg-white dark:bg-surface-900 border border-surface-200/80 dark:border-surface-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-surface-100 dark:border-surface-800">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <svg
                  className="w-4 h-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.7}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M13.5 21v-7.5a.75.75 0 0 1 .75-.75h3a.75.75 0 0 1 .75.75V21m-4.5 0H2.36m11.14 0H18m0 0h3.64m-1.39 0V9.349M3.75 21V9.349m0 0a3.001 3.001 0 0 0 3.75-.615A2.993 2.993 0 0 0 9.75 9.75c.896 0 1.7-.393 2.25-1.016a2.993 2.993 0 0 0 2.25 1.016c.896 0 1.7-.393 2.25-1.015a3.001 3.001 0 0 0 3.75.614"
                  />
                </svg>
              </span>
              <h4 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
                {lang(t.storeInfoAndLocation)}
              </h4>
            </div>
            {storeMapsUrl && (
              <a
                href={storeMapsUrl}
                target="_blank"
                rel="noreferrer noopener"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 dark:bg-primary-500/10 dark:text-primary-400 dark:hover:bg-primary-500/20 transition-colors"
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.8}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z"
                  />
                </svg>
                {lang(t.openInMaps)}
              </a>
            )}
          </div>

          <p className="text-sm font-semibold text-surface-900 dark:text-white">
            {storeName}
          </p>

          {storePhone && (
            <a
              href={`tel:${storePhone}`}
              onClick={(e) => e.stopPropagation()}
              dir="ltr"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-primary-600 dark:text-primary-400 hover:underline"
            >
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.7}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z"
                />
              </svg>
              {storePhone}
            </a>
          )}

          {storeAddress && (
            <p className="text-xs text-surface-600 dark:text-surface-400 leading-relaxed">
              {storeAddress}
            </p>
          )}

          {storeMapsUrl ? (
            <p
              className="text-[11px] font-mono text-surface-400 dark:text-surface-500"
              dir="ltr"
            >
              {storeLat?.toFixed(5)}, {storeLng?.toFixed(5)}
            </p>
          ) : (
            !storeAddress &&
            !storeLoading && (
              <p className="text-xs text-surface-400 italic">
                {lang(t.noLocationCoords)}
              </p>
            )
          )}
        </div>

        {/* Customer Info & Location */}
        <div className="rounded-2xl bg-white dark:bg-surface-900 border border-surface-200/80 dark:border-surface-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-surface-100 dark:border-surface-800">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-info-50 dark:bg-info-500/10 text-info-600 dark:text-info-400 flex items-center justify-center">
                <svg
                  className="w-4 h-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.7}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z"
                  />
                </svg>
              </span>
              <h4 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
                {lang(t.customerInfoAndLocation)}
              </h4>
            </div>
            {customerMapsUrl && (
              <a
                href={customerMapsUrl}
                target="_blank"
                rel="noreferrer noopener"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 dark:bg-primary-500/10 dark:text-primary-400 dark:hover:bg-primary-500/20 transition-colors"
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.8}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z"
                  />
                </svg>
                {lang(t.openInMaps)}
              </a>
            )}
          </div>

          <p className="text-sm font-semibold text-surface-900 dark:text-white">
            {customerName}
          </p>

          {customerPhone && (
            <a
              href={`tel:${customerPhone}`}
              onClick={(e) => e.stopPropagation()}
              dir="ltr"
              className="inline-flex items-center gap-1.5 text-xs font-mono text-primary-600 dark:text-primary-400 hover:underline"
            >
              <svg
                className="w-3.5 h-3.5"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.7}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z"
                />
              </svg>
              {customerPhone}
            </a>
          )}

          {customerAddress && (
            <p className="text-xs text-surface-600 dark:text-surface-400 leading-relaxed">
              {customerAddress}
            </p>
          )}

          {addressInstructions && (
            <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 px-2.5 py-1.5 rounded-lg">
              {addressInstructions}
            </p>
          )}

          {customerMapsUrl ? (
            <p
              className="text-[11px] font-mono text-surface-400 dark:text-surface-500"
              dir="ltr"
            >
              {customerLat?.toFixed(5)}, {customerLng?.toFixed(5)}
            </p>
          ) : (
            !customerAddress && (
              <p className="text-xs text-surface-400 italic">
                {lang(t.noLocationCoords)}
              </p>
            )
          )}
        </div>
      </div>

      {/* Special Instructions */}
      {orderNotes && (
        <div className="rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/20 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <span className="font-semibold me-1.5">
            {lang(t.specialInstructions)}:
          </span>
          {orderNotes}
        </div>
      )}

      {/* Products & Handling Profile Info */}
      <div className="rounded-2xl bg-white dark:bg-surface-900 border border-surface-200/80 dark:border-surface-800 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-surface-100 dark:border-surface-800">
          <h4 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
            {lang(t.productsAndHandling)}
          </h4>
          {d.paymentMethod && (
            <span className="text-xs text-surface-500 dark:text-surface-400">
              {lang(t.paymentMethod)}: <strong>{d.paymentMethod}</strong>
            </span>
          )}
        </div>

        {items.length === 0 ? (
          <p className="text-xs text-surface-400 dark:text-surface-500 py-2">
            {lang(t.noItemsData)}
          </p>
        ) : (
          <div className="divide-y divide-surface-100 dark:divide-surface-800">
            {items.map((item, idx) => {
              const name =
                (isAr
                  ? item.productNameAr || item.productNameEn
                  : item.productNameEn || item.productNameAr) ||
                item.productName ||
                "—";
              const lineTotal =
                item.subtotal ??
                (typeof item.unitPrice === "number"
                  ? item.unitPrice * item.quantity
                  : null);
              const hp = item.handlingProfile;
              const tempClass = hp?.temperatureClass || item.temperatureClass;
              const tempMeta = tempClass
                ? TEMPERATURE_META[tempClass]
                : undefined;
              const instructions =
                hp?.handlingInstructions || item.handlingInstructions;

              return (
                <div
                  key={item.id ?? item.productId ?? idx}
                  className="py-3 first:pt-1 last:pb-1 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-md bg-surface-100 dark:bg-surface-800 text-xs font-bold text-surface-700 dark:text-surface-300">
                          {item.quantity}×
                        </span>
                        <span className="text-sm font-medium text-surface-900 dark:text-white">
                          {name}
                        </span>
                        {tempClass && (
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-md text-[10px] font-semibold border",
                              tempMeta?.badgeClass ??
                                TEMPERATURE_META.Ambient.badgeClass,
                            )}
                          >
                            {tempMeta ? lang(tempMeta) : tempClass}
                          </span>
                        )}
                      </div>

                      {item.options && item.options.length > 0 && (
                        <p className="text-xs text-surface-500 dark:text-surface-400 mt-1 ps-8">
                          {item.options.join(" | ")}
                        </p>
                      )}

                      {item.specialInstructions && (
                        <p className="text-xs text-amber-600 dark:text-amber-400 italic mt-1 ps-8">
                          {item.specialInstructions}
                        </p>
                      )}
                    </div>

                    {lineTotal !== null && (
                      <span className="text-xs font-semibold text-surface-700 dark:text-surface-300 tabular-nums flex-shrink-0">
                        {formatCurrency(lineTotal)}
                      </span>
                    )}
                  </div>

                  {/* Handling Profile Specs */}
                  {(hp || instructions) && (
                    <div className="ps-8 flex flex-wrap items-center gap-2 text-[11px] text-surface-600 dark:text-surface-400">
                      {hp?.maximumHoldingDurationMinutes ? (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.maxHolding)}:{" "}
                          <strong>
                            {hp.maximumHoldingDurationMinutes}{" "}
                            {lang(t.minutes)}
                          </strong>
                        </span>
                      ) : null}
                      {hp?.maximumTransitDurationMinutes ? (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.maxTransit)}:{" "}
                          <strong>
                            {hp.maximumTransitDurationMinutes}{" "}
                            {lang(t.minutes)}
                          </strong>
                        </span>
                      ) : null}
                      {hp?.requiredStorage && (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.requiredStorage)}: {hp.requiredStorage}
                        </span>
                      )}
                      {hp?.preparationType && (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.prepType)}: {hp.preparationType}
                        </span>
                      )}
                      {hp?.compatibilityGroup && (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.compatibilityGroup)}: {hp.compatibilityGroup}
                        </span>
                      )}
                      {instructions && (
                        <span className="w-full text-info-700 dark:text-info-300 bg-info-50 dark:bg-info-500/10 px-2.5 py-1 rounded-lg">
                          {lang(t.handlingInstructions)}: {instructions}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Financial breakdown if present */}
        {(d.subtotal !== undefined && d.subtotal !== null) ||
        (d.deliveryFee !== undefined && d.deliveryFee !== null) ? (
          <div className="pt-3 border-t border-surface-100 dark:border-surface-800 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 text-xs">
            {d.subtotal !== undefined && d.subtotal !== null && (
              <span className="text-surface-500">
                {lang(t.subtotal)}:{" "}
                <strong className="text-surface-800 dark:text-surface-200 tabular-nums">
                  {formatCurrency(d.subtotal)}
                </strong>
              </span>
            )}
            {d.deliveryFee !== undefined && d.deliveryFee !== null && (
              <span className="text-surface-500">
                {lang(t.deliveryFee)}:{" "}
                <strong className="text-surface-800 dark:text-surface-200 tabular-nums">
                  {formatCurrency(d.deliveryFee)}
                </strong>
              </span>
            )}
            {d.discount !== undefined &&
              d.discount !== null &&
              d.discount > 0 && (
                <span className="text-success-600">
                  {lang(t.discount)}: -
                  <strong className="tabular-nums">
                    {formatCurrency(d.discount)}
                  </strong>
                </span>
              )}
            <span className="text-surface-900 dark:text-white font-semibold">
              {lang(t.total)}:{" "}
              <strong className="tabular-nums">
                {formatCurrency(d.totalAmount)}
              </strong>
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
};

// ============================================
// Assign/Reassign Modal
// ============================================

interface DriverSelectModalProps {
  order: SupervisorOrderDto;
  drivers: DriverSupervisionDto[];
  selectedDriverId: string;
  notes: string;
  isSubmitting: boolean;
  isLoadingDrivers?: boolean;
  isReassign?: boolean;
  onSelectDriver: (id: string) => void;
  onNotesChange: (notes: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  lang: (obj: { ar: string; en: string }) => string;
}

const DriverSelectModal: React.FC<DriverSelectModalProps> = ({
  order,
  drivers,
  selectedDriverId,
  notes,
  isSubmitting,
  isLoadingDrivers = false,
  isReassign = false,
  onSelectDriver,
  onNotesChange,
  onConfirm,
  onCancel,
  lang,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSubmitting, onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
      onClick={() => !isSubmitting && onCancel()}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-2xl overflow-hidden animate-fade-in-scale bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-surface-200 dark:border-surface-800 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-surface-900 dark:text-white">
              {isReassign ? lang(t.reassignTitle) : lang(t.assignTitle)}
            </h3>
            <p className="text-xs text-surface-500 dark:text-surface-400 mt-0.5">
              {order.orderNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="p-2 rounded-xl text-surface-400 hover:text-surface-600 dark:hover:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
            aria-label={lang(t.dismiss)}
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18 18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>
        <div className="p-6 space-y-4">
          {/* Order Info */}
          <div className="p-4 rounded-xl bg-surface-50 dark:bg-surface-800/50 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-surface-500 dark:text-surface-400">
                {lang(t.customer)}
              </span>
              <span className="text-sm font-medium text-surface-900 dark:text-surface-100">
                {order.customerName || "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-surface-500 dark:text-surface-400">
                {lang(t.store)}
              </span>
              <span className="text-sm font-medium text-surface-900 dark:text-surface-100">
                {order.storeName || "—"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-surface-500 dark:text-surface-400">
                {lang(t.amount)}
              </span>
              <span className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                {formatCurrency(order.totalAmount)}
              </span>
            </div>
            {isReassign && order.driverName && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-surface-500 dark:text-surface-400">
                  {lang(t.driver)}
                </span>
                <span className="text-sm font-medium text-surface-900 dark:text-surface-100">
                  {order.driverName}
                </span>
              </div>
            )}
          </div>

          {/* Driver Select */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-surface-600 dark:text-surface-400">
              {lang(t.selectDriver)}
            </label>
            {isLoadingDrivers ? (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-surface-100 dark:bg-surface-800 text-surface-500 dark:text-surface-400 text-sm">
                <svg
                  className="w-4 h-4 animate-spin"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                  />
                </svg>
                {lang(t.loadingDrivers)}
              </div>
            ) : drivers.length === 0 ? (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-warning-50 dark:bg-warning-500/10 border border-warning-200 dark:border-warning-500/20 text-warning-700 dark:text-warning-400 text-sm">
                <svg
                  className="w-4 h-4 flex-shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"
                  />
                </svg>
                {lang(t.noDrivers)}
              </div>
            ) : (
              <select
                value={selectedDriverId}
                onChange={(e) => onSelectDriver(e.target.value)}
                className="w-full rounded-xl py-3 px-4 bg-surface-100 dark:bg-surface-800 text-surface-900 dark:text-white border-2 border-transparent focus:outline-none focus:border-primary-500/50 transition-all text-sm cursor-pointer"
              >
                <option value="">{lang(t.selectDriver)}</option>
                {drivers.map((d) => (
                  <option key={d.driverId} value={d.driverId}>
                    {d.fullName}
                    {d.phoneNumber ? ` — ${d.phoneNumber}` : ""}
                    {d.vehicleType ? ` (${d.vehicleType})` : ""}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-surface-600 dark:text-surface-400">
              {lang(t.notes)}
            </label>
            <textarea
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              rows={2}
              className="w-full rounded-xl py-2.5 px-4 bg-surface-100 dark:bg-surface-800 text-surface-900 dark:text-white placeholder:text-surface-400 border-2 border-transparent focus:outline-none focus:border-primary-500/50 transition-all text-sm resize-none"
              placeholder={lang(t.notesPlaceholder)}
            />
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onConfirm}
              disabled={isSubmitting || !selectedDriverId}
              className={cn(
                "flex-1 px-4 py-3 rounded-xl text-sm font-semibold transition-all duration-200",
                "bg-primary-600 text-white hover:bg-primary-700 active:scale-[0.98]",
                "dark:bg-primary-500 dark:hover:bg-primary-600",
                "shadow-sm hover:shadow-md",
                "disabled:opacity-50 disabled:cursor-not-allowed",
                "flex items-center justify-center gap-2",
              )}
            >
              {isSubmitting ? (
                <>
                  <svg
                    className="w-4 h-4 animate-spin"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                    />
                  </svg>
                  {isReassign ? lang(t.reassigning) : lang(t.assigning)}
                </>
              ) : isReassign ? (
                lang(t.confirmReassign)
              ) : (
                lang(t.confirmAssign)
              )}
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="flex-1 px-4 py-3 rounded-xl text-sm font-semibold bg-surface-100 dark:bg-surface-800 text-surface-700 dark:text-surface-300 hover:bg-surface-200 dark:hover:bg-surface-700 active:scale-[0.98] transition-all duration-200"
            >
              {lang(t.cancel)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================
// OrdersPage — Main Component
// ============================================

export const OrdersPage: React.FC = () => {
  const { currentLanguage } = useLanguage();
  const isAr = currentLanguage === "ar";
  const lang = (obj: { ar: string; en: string }) => (isAr ? obj.ar : obj.en);

  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());

  const toggleExpanded = useCallback((orderId: string) => {
    setExpandedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  }, []);

  const {
    pendingOrders,
    activeOrders,
    availableDrivers,
    pendingLoading,
    activeLoading,
    pendingError,
    activeError,
    pendingErr,
    activeErr,
    refetchPending,
    refetchActive,
    activeTab,
    setActiveTab,
    assignTarget,
    selectedDriverId,
    setSelectedDriverId,
    assignNotes,
    setAssignNotes,
    assignOrder,
    handleOpenAssign,
    handleCloseAssign,
    handleConfirmAssign,
    reassignTarget,
    reassignDriverId,
    setReassignDriverId,
    reassignNotes,
    setReassignNotes,
    reassignOrder,
    handleOpenReassign,
    handleCloseReassign,
    handleConfirmReassign,
    handleUnassign,
    driversLoading,
    unassignOrder,
  } = useFleetOrders();

  const unassignPending = unassignOrder.isPending;
  const orderStatusConfig = getOrderStatusConfig(isAr);
  const orders = activeTab === "pending" ? pendingOrders : activeOrders;
  const isLoading = activeTab === "pending" ? pendingLoading : activeLoading;
  const isError = activeTab === "pending" ? pendingError : activeError;
  const error = activeTab === "pending" ? pendingErr : activeErr;
  const refetch = activeTab === "pending" ? refetchPending : refetchActive;

  return (
    <div
      className={cn(
        "space-y-6 animate-fade-in",
        isAr ? "text-right" : "text-left",
      )}
      dir={isAr ? "rtl" : "ltr"}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100">
            {lang(t.title)}
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            {lang(t.subtitle)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="btn btn-ghost btn-sm"
        >
          <svg
            className={cn("w-4 h-4", isLoading && "animate-spin")}
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182"
            />
          </svg>
          {lang(t.refresh)}
        </button>
      </div>

      {/* Stats + Tabs Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex gap-1 border-b border-surface-200 dark:border-surface-800">
          <button
            type="button"
            onClick={() => setActiveTab("pending")}
            className={cn(
              "px-4 py-3 text-sm font-medium border-b-2 transition-all",
              activeTab === "pending"
                ? "border-primary-600 text-primary-600 dark:border-primary-400 dark:text-primary-400"
                : "border-transparent text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300",
            )}
          >
            {lang(t.tabPending)} ({pendingOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("active")}
            className={cn(
              "px-4 py-3 text-sm font-medium border-b-2 transition-all",
              activeTab === "active"
                ? "border-primary-600 text-primary-600 dark:border-primary-400 dark:text-primary-400"
                : "border-transparent text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300",
            )}
          >
            {lang(t.tabActive)} ({activeOrders.length})
          </button>
        </div>
        <div className="flex items-center gap-4 text-xs text-surface-500 dark:text-surface-400">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-warning-500" />
            {pendingOrders.length} {lang(t.pendingCount)}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-primary-500" />
            {activeOrders.length} {lang(t.activeCount)}
          </span>
        </div>
      </div>

      {/* Error */}
      {isError && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-error-50 dark:bg-error-950/30 border border-error-200 dark:border-error-800/50 flex items-center gap-3"
        >
          <svg
            className="w-5 h-5 text-error-500 flex-shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"
            />
          </svg>
          <p className="text-sm text-error-700 dark:text-error-400 flex-1">
            {error?.message}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="text-sm font-medium text-error-600 dark:text-error-400 hover:underline"
          >
            {lang(t.retry)}
          </button>
        </div>
      )}

      {/* Orders List */}
      <div className="space-y-3">
        {isLoading ? (
          Array.from({ length: 4 }, (_, i) => (
            <div
              key={i}
              className="bg-white dark:bg-surface-900 rounded-2xl border border-surface-200 dark:border-surface-800 p-5 animate-pulse"
            >
              <div className="flex items-center gap-4">
                <div className="skeleton h-10 w-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="skeleton h-5 w-32 rounded-lg" />
                  <div className="skeleton h-4 w-48 rounded-lg" />
                </div>
                <div className="skeleton h-8 w-20 rounded-full" />
                <div className="flex gap-2">
                  <div className="skeleton h-9 w-20 rounded-xl" />
                  <div className="skeleton h-9 w-20 rounded-xl" />
                </div>
              </div>
            </div>
          ))
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center bg-white dark:bg-surface-900 rounded-3xl border border-surface-200 dark:border-surface-800">
            <div className="w-20 h-20 rounded-2xl bg-surface-100 dark:bg-surface-800 flex items-center justify-center mb-5">
              <svg
                className="w-10 h-10 text-surface-300 dark:text-surface-600"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.75 10.5V6a3.75 3.75 0 1 0-7.5 0v4.5m11.356-1.993 1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 0 1-1.12-1.243l1.264-12A1.125 1.125 0 0 1 5.513 7.5h12.974c.576 0 1.059.435 1.119 1.007Z"
                />
              </svg>
            </div>
            <p className="text-base font-semibold text-surface-500 dark:text-surface-400 mb-1">
              {activeTab === "pending" ? lang(t.noPending) : lang(t.noActive)}
            </p>
            <p className="text-sm text-surface-400 dark:text-surface-500 max-w-sm">
              {activeTab === "pending"
                ? lang(t.noPendingDesc)
                : lang(t.noActiveDesc)}
            </p>
          </div>
        ) : (
          orders.map((order) => {
            const sConfig =
              orderStatusConfig[order.status ?? ""] ??
              orderStatusConfig.Assigned;
            const isExpanded = expandedOrders.has(order.storeOrderId);
            const displayStoreName =
              (isAr
                ? order.storeNameAr || order.storeName
                : order.storeName || order.storeNameAr) ?? "—";

            return (
              <div
                key={order.storeOrderId}
                className="bg-white dark:bg-surface-900 rounded-2xl border border-surface-200 dark:border-surface-800 transition-all duration-200 hover:border-surface-300 dark:hover:border-surface-700 hover:shadow-md overflow-hidden"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleExpanded(order.storeOrderId)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleExpanded(order.storeOrderId);
                    }
                  }}
                  aria-expanded={isExpanded}
                  className="p-5 cursor-pointer"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                    {/* Left: Order Info */}
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-500/10 flex items-center justify-center flex-shrink-0">
                        <svg
                          className="w-5 h-5 text-primary-600 dark:text-primary-400"
                          fill="none"
                          viewBox="0 0 24 24"
                          strokeWidth={1.5}
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M15.75 10.5V6a3.75 3.75 0 1 0-7.5 0v4.5m11.356-1.993 1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 0 1-1.12-1.243l1.264-12A1.125 1.125 0 0 1 5.513 7.5h12.974c.576 0 1.059.435 1.119 1.007Z"
                          />
                        </svg>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <span className="font-mono text-sm font-bold text-surface-900 dark:text-surface-100">
                            {order.orderNumber ?? "—"}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border",
                              sConfig.className,
                            )}
                          >
                            <span
                              className={cn(
                                "w-1 h-1 rounded-full",
                                sConfig.dot,
                              )}
                            />
                            {sConfig.label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-surface-500 dark:text-surface-400">
                          <span>{order.customerName ?? "—"}</span>
                          <span className="text-surface-300 dark:text-surface-600">
                            •
                          </span>
                          <span>{displayStoreName}</span>
                          {order.deliveryAddress && (
                            <>
                              <span className="text-surface-300 dark:text-surface-600">
                                •
                              </span>
                              <span className="truncate max-w-[220px]">
                                {order.deliveryAddress}
                              </span>
                            </>
                          )}
                          {order.driverName && (
                            <>
                              <span className="text-surface-300 dark:text-surface-600">
                                •
                              </span>
                              <span className="flex items-center gap-1">
                                <svg
                                  className="w-3 h-3"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  strokeWidth={1.5}
                                  stroke="currentColor"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z"
                                  />
                                </svg>
                                {order.driverName}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Amount + Actions + Expand Chevron */}
                    <div
                      className="flex items-center gap-3 lg:gap-5 flex-shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className={cn(isAr ? "text-left" : "text-right")}>
                        <p className="text-sm font-bold text-surface-900 dark:text-surface-100 tabular-nums">
                          {formatCurrency(order.totalAmount)}
                        </p>
                        <p className="text-[10px] text-surface-400 dark:text-surface-500">
                          {getRelativeTime(order.createdAt)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {activeTab === "pending" && (
                          <button
                            type="button"
                            onClick={() => handleOpenAssign(order)}
                            disabled={assignOrder.isPending}
                            className={cn(
                              "px-4 py-2 rounded-xl text-xs font-semibold transition-all duration-200",
                              "bg-primary-600 text-white hover:bg-primary-700 active:scale-[0.98]",
                              "dark:bg-primary-500 dark:hover:bg-primary-600",
                              "shadow-sm hover:shadow-md",
                              "disabled:opacity-50 disabled:cursor-not-allowed",
                            )}
                          >
                            {lang(t.assign)}
                          </button>
                        )}
                        {activeTab === "active" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenReassign(order)}
                              disabled={reassignOrder.isPending}
                              className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface-100 text-surface-700 hover:bg-surface-200 dark:bg-surface-800 dark:text-surface-300 dark:hover:bg-surface-700 active:scale-[0.98] transition-all duration-200"
                            >
                              {lang(t.reassign)}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUnassign(
                                  order.deliveryTripId ?? order.storeOrderId,
                                )
                              }
                              disabled={unassignPending}
                              className="px-4 py-2 rounded-xl text-xs font-semibold text-error-600 hover:bg-error-50 dark:text-error-400 dark:hover:bg-error-500/10 active:scale-[0.98] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {lang(t.unassign)}
                            </button>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleExpanded(order.storeOrderId)}
                        aria-label={isExpanded ? "Collapse" : "Expand"}
                        className="p-2 rounded-xl text-surface-400 hover:text-surface-700 dark:hover:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors"
                      >
                        <svg
                          className={cn(
                            "w-4 h-4 transition-transform duration-200",
                            isExpanded && "rotate-180",
                          )}
                          fill="none"
                          viewBox="0 0 24 24"
                          strokeWidth={2}
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="m19.5 8.25-7.5 7.5-7.5-7.5"
                          />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Expanded Panel */}
                {isExpanded && (
                  <OrderExpandedDetails
                    order={order as SupervisorOrderExpandedDto}
                    isAr={isAr}
                    lang={lang}
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Assign Modal */}
      {assignTarget && (
        <DriverSelectModal
          order={assignTarget}
          drivers={availableDrivers}
          selectedDriverId={selectedDriverId}
          notes={assignNotes}
          isSubmitting={assignOrder.isPending}
          isLoadingDrivers={driversLoading}
          onSelectDriver={setSelectedDriverId}
          onNotesChange={setAssignNotes}
          onConfirm={handleConfirmAssign}
          onCancel={handleCloseAssign}
          lang={lang}
        />
      )}

      {/* Reassign Modal */}
      {reassignTarget && (
        <DriverSelectModal
          order={reassignTarget}
          drivers={availableDrivers}
          selectedDriverId={reassignDriverId}
          notes={reassignNotes}
          isSubmitting={reassignOrder.isPending}
          isLoadingDrivers={driversLoading}
          isReassign
          onSelectDriver={setReassignDriverId}
          onNotesChange={setReassignNotes}
          onConfirm={handleConfirmReassign}
          onCancel={handleCloseReassign}
          lang={lang}
        />
      )}
    </div>
  );
};

export default OrdersPage;