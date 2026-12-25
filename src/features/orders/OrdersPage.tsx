import { useState, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/shared/hooks/useLanguage";
import {
  useFleetOrders,
  isCashOrder,
  isDriverBlockedForOrder,
} from "@/shared/hooks/useFleetOrders";
import { apiClient } from "@/lib/api-client";
import { formatCurrency, getRelativeTime } from "@shared/utils/formatters";
import { cn } from "@shared/utils/cn";
import type {
  SupervisorOrderDto,
  DriverSupervisionDto,
  PagedResult,
} from "@shared/types";

// ============================================
// Local helper types
// ============================================

interface PublicStoreLookup {
  id?: string;
  name?: string | null;
  nameAr?: string | null;
  nameEn?: string | null;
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

  // Labels
  customer: { ar: "العميل", en: "Customer" },
  store: { ar: "المتجر", en: "Store" },
  driver: { ar: "السائق", en: "Driver" },
  amount: { ar: "المبلغ", en: "Amount" },
  paymentMethod: { ar: "طريقة الدفع", en: "Payment" },
  cashToCollect: { ar: "المطلوب تحصيله", en: "Cash to Collect" },
  cashLabel: { ar: "نقدي (Cash)", en: "Cash" },
  walletLabel: { ar: "محفظة (Wallet)", en: "Wallet" },
  tamamDelivery: { ar: "توصيل تمام", en: "Tamam Delivery" },
  storeDelivery: { ar: "توصيل المتجر", en: "Store Delivery" },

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
  loadingStore: {
    ar: "جاري تحميل بيانات المتجر...",
    en: "Loading store location...",
  },
  specialInstructions: {
    ar: "ملاحظات العميل",
    en: "Special Instructions",
  },
  subtotal: { ar: "المجموع الفرعي", en: "Subtotal" },
  deliveryFee: { ar: "التوصيل", en: "Delivery Fee" },
  discount: { ar: "الخصم", en: "Discount" },
  total: { ar: "الإجمالي", en: "Total" },
  maxHolding: { ar: "أقصى حفظ", en: "Max Hold" },
  maxTransit: { ar: "أقصى توصيل", en: "Max Transit" },
  requiredStorage: { ar: "التخزين", en: "Storage" },
  prepType: { ar: "التحضير", en: "Prep" },
  compatibilityGroup: { ar: "التوافق", en: "Group" },
  handlingInstructions: { ar: "تعليمات المناولة", en: "Handling" },
  minutes: { ar: "دقيقة", en: "min" },
  readyAt: { ar: "جاهز منذ", en: "Ready" },

  // Real API order statuses
  statusPendingAcceptance: {
    ar: "بانتظار قبول المتجر",
    en: "Pending Acceptance",
  },
  statusAcceptanceTimeout: {
    ar: "انتهت مهلة القبول",
    en: "Acceptance Timeout",
  },
  statusRejected: { ar: "مرفوض", en: "Rejected" },
  statusAccepted: { ar: "مقبول", en: "Accepted" },
  statusPreparationScheduled: {
    ar: "تحضير مجدول",
    en: "Prep Scheduled",
  },
  statusPreparing: { ar: "قيد التحضير", en: "Preparing" },
  statusReadyForPickup: { ar: "جاهز للاستلام", en: "Ready for Pickup" },
  statusAssignedToTrip: { ar: "مضاف لرحلة", en: "Assigned to Trip" },
  statusPickedUp: { ar: "تم الاستلام", en: "Picked Up" },
  statusInTransit: { ar: "في الطريق", en: "In Transit" },
  statusStoreDeliveryPending: {
    ar: "توصيل متجر (معلق)",
    en: "Store Delivery Pending",
  },
  statusStorePreparingDispatch: {
    ar: "تجهيز إرسال المتجر",
    en: "Store Dispatch Prep",
  },
  statusStoreOutForDelivery: {
    ar: "خارج للتوصيل (المتجر)",
    en: "Store Out for Delivery",
  },
  statusDelivered: { ar: "تم التوصيل", en: "Delivered" },
  statusCancelled: { ar: "ملغي", en: "Cancelled" },
  statusFailed: { ar: "فشل", en: "Failed" },
  statusAssigned: { ar: "تم الإسناد", en: "Assigned" },
  statusArrivedAtStore: { ar: "وصل للمتجر", en: "Arrived at Store" },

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
  driverCashBlockedTag: { ar: "موقوف كاش", en: "Cash blocked" },
  driverNoInsuranceTag: { ar: "بدون تأمين", en: "No insurance" },
  driverCashBlockedWarning: {
    ar: "محفظة السائق تتجاوز حد المديونية المسموح للطلبات النقدية.",
    en: "This driver's wallet debt exceeds the cash-order limit.",
  },
  driverNoInsuranceWarning: {
    ar: "تنبيه: السائق ليس لديه تأمين نشط حالياً.",
    en: "Note: This driver does not currently have active insurance.",
  },
  allDriversCashBlocked: {
    ar: "جميع السائقين المتاحين موقوفون عن الطلبات النقدية بسبب مديونية المحفظة.",
    en: "All available drivers are currently blocked from cash orders due to wallet debt.",
  },

  // Empty
  noPending: { ar: "لا توجد طلبات غير مسندة", en: "No unassigned orders" },
  noActive: { ar: "لا توجد طلبات نشطة", en: "No active orders" },
  noPendingDesc: {
    ar: "جميع الطلبات تم إسنادها لسائقين أو لم تتجاوز مهلة القبول",
    en: "All orders are assigned or within the driver acceptance grace period",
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

const getOrderStatusConfig = (
  isAr: boolean,
): Record<string, { label: string; className: string; dot: string }> => {
  const tr = (key: keyof typeof t) => (isAr ? t[key].ar : t[key].en);
  return {
    PendingAcceptance: {
      label: tr("statusPendingAcceptance"),
      className:
        "bg-warning-50 text-warning-700 border-warning-200 dark:bg-warning-500/10 dark:text-warning-400 dark:border-warning-500/20",
      dot: "bg-warning-500",
    },
    AcceptanceTimeout: {
      label: tr("statusAcceptanceTimeout"),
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
    Accepted: {
      label: tr("statusAccepted"),
      className:
        "bg-info-50 text-info-700 border-info-200 dark:bg-info-500/10 dark:text-info-400 dark:border-info-500/20",
      dot: "bg-info-500",
    },
    PreparationScheduled: {
      label: tr("statusPreparationScheduled"),
      className:
        "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20",
      dot: "bg-purple-500",
    },
    Preparing: {
      label: tr("statusPreparing"),
      className:
        "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20",
      dot: "bg-purple-500",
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
    StoreDeliveryPending: {
      label: tr("statusStoreDeliveryPending"),
      className:
        "bg-info-50 text-info-700 border-info-200 dark:bg-info-500/10 dark:text-info-400 dark:border-info-500/20",
      dot: "bg-info-500",
    },
    StorePreparingDispatch: {
      label: tr("statusStorePreparingDispatch"),
      className:
        "bg-warning-50 text-warning-700 border-warning-200 dark:bg-warning-500/10 dark:text-warning-400 dark:border-warning-500/20",
      dot: "bg-warning-500",
    },
    StoreOutForDelivery: {
      label: tr("statusStoreOutForDelivery"),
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
    DeliveryFailed: {
      label: tr("statusFailed"),
      className:
        "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
      dot: "bg-error-500",
    },
    Cancelled: {
      label: tr("statusCancelled"),
      className:
        "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
      dot: "bg-error-500",
    },
    Assigned: {
      label: tr("statusAssigned"),
      className:
        "bg-info-50 text-info-700 border-info-200 dark:bg-info-500/10 dark:text-info-400 dark:border-info-500/20",
      dot: "bg-info-500",
    },
    ArrivedAtStore: {
      label: tr("statusArrivedAtStore"),
      className:
        "bg-warning-50 text-warning-700 border-warning-200 dark:bg-warning-500/10 dark:text-warning-400 dark:border-warning-500/20",
      dot: "bg-warning-500",
    },
    Failed: {
      label: tr("statusFailed"),
      className:
        "bg-error-50 text-error-700 border-error-200 dark:bg-error-500/10 dark:text-error-400 dark:border-error-500/20",
      dot: "bg-error-500",
    },
  };
};

// ============================================
// Expanded Order Panel
// ============================================

const OrderExpandedDetails: React.FC<{
  order: SupervisorOrderDto;
  isAr: boolean;
  lang: (obj: { ar: string; en: string }) => string;
}> = ({ order, isAr, lang }) => {
  const searchStoreName = (order.storeName || order.storeNameAr || "").trim();
  const hasStoreLocationAlready = Boolean(
    order.storeAddress &&
      typeof order.storeLatitude === "number" &&
      typeof order.storeLongitude === "number" &&
      (order.storeLatitude !== 0 || order.storeLongitude !== 0),
  );

  // Lazy fallback lookup ONLY if backend didn't populate store coords/address
  const { data: publicStore, isLoading: storeLoading } =
    useQuery<PublicStoreLookup | null>({
      queryKey: ["public-store-lookup", searchStoreName],
      queryFn: async () => {
        if (!searchStoreName) return null;
        try {
          const response = await apiClient.get<unknown>(
            "/api/browse/stores/search",
            { Search: searchStoreName, PageSize: 5 },
          );
          const payload = unwrapApiPayload<
            PagedResult<PublicStoreLookup> | PublicStoreLookup[]
          >(response);
          const list = Array.isArray(payload)
            ? payload
            : Array.isArray(payload?.items)
              ? payload.items
              : [];
          const lower = searchStoreName.toLocaleLowerCase();
          return (
            list.find((s) =>
              [s.nameEn, s.nameAr, s.name]
                .filter((n): n is string => Boolean(n))
                .some((n) => n.trim().toLocaleLowerCase() === lower),
            ) ??
            list[0] ??
            null
          );
        } catch {
          return null;
        }
      },
      enabled: !hasStoreLocationAlready && Boolean(searchStoreName),
      staleTime: 5 * 60_000,
      retry: false,
    });

  const storeName =
    (isAr
      ? order.storeNameAr || order.storeName || publicStore?.nameAr
      : order.storeName || order.storeNameAr || publicStore?.nameEn) || "—";

  const storePhone =
    order.storePhone || publicStore?.phoneNumber || publicStore?.phone;

  const fallbackStreet = isAr
    ? publicStore?.streetAr || publicStore?.streetEn || publicStore?.street
    : publicStore?.streetEn || publicStore?.streetAr || publicStore?.street;
  const fallbackCity = isAr
    ? publicStore?.cityAr || publicStore?.cityEn || publicStore?.city
    : publicStore?.cityEn || publicStore?.cityAr || publicStore?.city;

  const storeAddress =
    order.storeAddress ||
    publicStore?.fullAddress ||
    publicStore?.address ||
    [fallbackStreet, publicStore?.district, fallbackCity]
      .filter(Boolean)
      .join(", ") ||
    null;

  const storeLat = order.storeLatitude ?? publicStore?.latitude ?? null;
  const storeLng = order.storeLongitude ?? publicStore?.longitude ?? null;
  const storeMapsUrl = buildMapsUrl(storeLat, storeLng);

  const customerName = order.customerName || "—";
  const customerPhone = order.customerPhone;
  const customerAddress = order.deliveryAddress || null;
  const customerLat = order.deliveryLatitude ?? null;
  const customerLng = order.deliveryLongitude ?? null;
  const customerMapsUrl = buildMapsUrl(customerLat, customerLng);

  const items = order.items ?? [];
  const cash = isCashOrder(order);

  return (
    <div className="border-t border-surface-100 dark:border-surface-800 bg-surface-50/70 dark:bg-surface-800/20 p-5 space-y-4">
      {storeLoading && (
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
          <span>{lang(t.loadingStore)}</span>
        </div>
      )}

      {/* Store & Customer Location Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Store Info & Location */}
        <div className="rounded-2xl bg-white dark:bg-surface-900 border border-surface-200/80 dark:border-surface-800 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-surface-100 dark:border-surface-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
              {lang(t.storeInfoAndLocation)}
            </h4>
            {storeMapsUrl && (
              <a
                href={storeMapsUrl}
                target="_blank"
                rel="noreferrer noopener"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 dark:bg-primary-500/10 dark:text-primary-400 dark:hover:bg-primary-500/20 transition-colors"
              >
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
            <h4 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
              {lang(t.customerInfoAndLocation)}
            </h4>
            {customerMapsUrl && (
              <a
                href={customerMapsUrl}
                target="_blank"
                rel="noreferrer noopener"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary-50 text-primary-700 hover:bg-primary-100 dark:bg-primary-500/10 dark:text-primary-400 dark:hover:bg-primary-500/20 transition-colors"
              >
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
              {customerPhone}
            </a>
          )}

          {customerAddress && (
            <p className="text-xs text-surface-600 dark:text-surface-400 leading-relaxed">
              {customerAddress}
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
      {order.specialInstructions && (
        <div className="rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/20 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <span className="font-semibold me-1.5">
            {lang(t.specialInstructions)}:
          </span>
          {order.specialInstructions}
        </div>
      )}

      {/* Products & Handling Profile Info */}
      <div className="rounded-2xl bg-white dark:bg-surface-900 border border-surface-200/80 dark:border-surface-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-surface-100 dark:border-surface-800">
          <h4 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">
            {lang(t.productsAndHandling)}
          </h4>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {order.paymentMethod && (
              <span
                className={cn(
                  "px-2.5 py-0.5 rounded-full font-semibold",
                  cash
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                    : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
                )}
              >
                {lang(t.paymentMethod)}:{" "}
                {cash ? lang(t.cashLabel) : lang(t.walletLabel)}
              </span>
            )}
            {cash && (order.cashToCollect ?? 0) > 0 && (
              <span className="font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                {lang(t.cashToCollect)}: {formatCurrency(order.cashToCollect)}
              </span>
            )}
          </div>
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
                  ? item.productNameAr || item.productName
                  : item.productName || item.productNameAr) || "—";
              const hp = item.handlingProfile;
              const tempClass = hp?.temperatureClass;
              const tempMeta = tempClass
                ? TEMPERATURE_META[tempClass]
                : undefined;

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

                    <span className="text-xs font-semibold text-surface-700 dark:text-surface-300 tabular-nums flex-shrink-0">
                      {formatCurrency(item.subtotal)}
                    </span>
                  </div>

                  {hp && (
                    <div className="ps-8 flex flex-wrap items-center gap-2 text-[11px] text-surface-600 dark:text-surface-400">
                      {hp.maximumHoldingDurationMinutes > 0 && (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.maxHolding)}:{" "}
                          <strong>
                            {hp.maximumHoldingDurationMinutes}{" "}
                            {lang(t.minutes)}
                          </strong>
                        </span>
                      )}
                      {hp.maximumTransitDurationMinutes > 0 && (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.maxTransit)}:{" "}
                          <strong>
                            {hp.maximumTransitDurationMinutes}{" "}
                            {lang(t.minutes)}
                          </strong>
                        </span>
                      )}
                      {hp.requiredStorage && (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.requiredStorage)}: {hp.requiredStorage}
                        </span>
                      )}
                      {hp.preparationType && (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.prepType)}: {hp.preparationType}
                        </span>
                      )}
                      {hp.compatibilityGroup && (
                        <span className="px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800">
                          {lang(t.compatibilityGroup)}: {hp.compatibilityGroup}
                        </span>
                      )}
                      {hp.handlingInstructions && (
                        <span className="w-full text-info-700 dark:text-info-300 bg-info-50 dark:bg-info-500/10 px-2.5 py-1 rounded-lg">
                          {lang(t.handlingInstructions)}:{" "}
                          {hp.handlingInstructions}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Financials */}
        <div className="pt-3 border-t border-surface-100 dark:border-surface-800 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 text-xs">
          {typeof order.subtotal === "number" && (
            <span className="text-surface-500">
              {lang(t.subtotal)}:{" "}
              <strong className="text-surface-800 dark:text-surface-200 tabular-nums">
                {formatCurrency(order.subtotal)}
              </strong>
            </span>
          )}
          {typeof order.deliveryFee === "number" && (
            <span className="text-surface-500">
              {lang(t.deliveryFee)}:{" "}
              <strong className="text-surface-800 dark:text-surface-200 tabular-nums">
                {formatCurrency(order.deliveryFee)}
              </strong>
            </span>
          )}
          {typeof order.discount === "number" && order.discount > 0 && (
            <span className="text-success-600">
              {lang(t.discount)}: -
              <strong className="tabular-nums">
                {formatCurrency(order.discount)}
              </strong>
            </span>
          )}
          <span className="text-surface-900 dark:text-white font-semibold">
            {lang(t.total)}:{" "}
            <strong className="tabular-nums">
              {formatCurrency(order.totalAmount)}
            </strong>
          </span>
        </div>
      </div>
    </div>
  );
};

// ============================================
// Assign / Reassign Modal (with Cash-Block Guard)
// ============================================

interface DriverSelectModalProps {
  order: SupervisorOrderDto;
  drivers: DriverSupervisionDto[];
  selectedDriverId: string;
  notes: string;
  isSubmitting: boolean;
  isLoadingDrivers?: boolean;
  isReassign?: boolean;
  isAr: boolean;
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
  isAr,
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

  const cash = isCashOrder(order);
  const selectedDriver =
    drivers.find((d) => d.driverId === selectedDriverId) ?? null;
  const selectedBlocked = isDriverBlockedForOrder(order, selectedDriver);
  const allBlockedForCash =
    cash && drivers.length > 0 && drivers.every((d) => d.isBlockedForCashOrders);

  const displayStoreName =
    (isAr
      ? order.storeNameAr || order.storeName
      : order.storeName || order.storeNameAr) ?? "—";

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
            <p className="text-xs text-surface-500 dark:text-surface-400 mt-0.5 font-mono">
              {order.orderNumber || `#${order.storeOrderId.slice(0, 8)}`}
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
                {displayStoreName}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-surface-500 dark:text-surface-400">
                {lang(t.amount)}
              </span>
              <span className="text-sm font-semibold text-surface-900 dark:text-surface-100 tabular-nums">
                {formatCurrency(order.totalAmount)}
              </span>
            </div>
            {order.paymentMethod && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-surface-500 dark:text-surface-400">
                  {lang(t.paymentMethod)}
                </span>
                <span
                  className={cn(
                    "text-xs font-semibold px-2 py-0.5 rounded-full",
                    cash
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                      : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
                  )}
                >
                  {cash ? lang(t.cashLabel) : lang(t.walletLabel)}
                  {cash && (order.cashToCollect ?? 0) > 0
                    ? ` · ${formatCurrency(order.cashToCollect)}`
                    : ""}
                </span>
              </div>
            )}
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

          {/* All drivers cash-blocked banner */}
          {allBlockedForCash && (
            <div className="p-3 rounded-xl bg-error-50 dark:bg-error-500/10 border border-error-200 dark:border-error-500/20 text-error-700 dark:text-error-400 text-xs">
              {lang(t.allDriversCashBlocked)}
            </div>
          )}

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
                {lang(t.noDrivers)}
              </div>
            ) : (
              <select
                value={selectedDriverId}
                onChange={(e) => onSelectDriver(e.target.value)}
                className="w-full rounded-xl py-3 px-4 bg-surface-100 dark:bg-surface-800 text-surface-900 dark:text-white border-2 border-transparent focus:outline-none focus:border-primary-500/50 transition-all text-sm cursor-pointer"
              >
                <option value="">{lang(t.selectDriver)}</option>
                {drivers.map((d) => {
                  const blocked = isDriverBlockedForOrder(order, d);
                  const balanceLabel =
                    typeof d.walletBalance === "number"
                      ? ` [${formatCurrency(d.walletBalance)}]`
                      : "";
                  return (
                    <option
                      key={d.driverId}
                      value={d.driverId}
                      disabled={blocked}
                    >
                      {d.fullName}
                      {d.vehicleType ? ` (${d.vehicleType})` : ""}
                      {balanceLabel}
                      {blocked ? ` — ${lang(t.driverCashBlockedTag)}` : ""}
                      {d.hasActiveInsurance === false
                        ? ` — ${lang(t.driverNoInsuranceTag)}`
                        : ""}
                    </option>
                  );
                })}
              </select>
            )}

            {/* Selected driver warnings */}
            {selectedBlocked && (
              <p className="text-xs text-error-600 dark:text-error-400">
                {lang(t.driverCashBlockedWarning)}
              </p>
            )}
            {selectedDriver && selectedDriver.hasActiveInsurance === false && (
              <p className="text-xs text-warning-700 dark:text-warning-400">
                {lang(t.driverNoInsuranceWarning)}
              </p>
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
              disabled={isSubmitting || !selectedDriverId || selectedBlocked}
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
            const cash = isCashOrder(order);
            const isStoreDelivery = order.deliveryMode === "StoreDelivery";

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
                            {order.orderNumber ||
                              `#${order.storeOrderId.slice(0, 8)}`}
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
                          {order.paymentMethod && (
                            <span
                              className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold",
                                cash
                                  ? "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20"
                                  : "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20",
                              )}
                            >
                              {cash
                                ? `${lang(t.cashLabel)}${(order.cashToCollect ?? 0) > 0 ? ` · ${formatCurrency(order.cashToCollect)}` : ""}`
                                : lang(t.walletLabel)}
                            </span>
                          )}
                          {order.deliveryMode && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-300">
                              {isStoreDelivery
                                ? lang(t.storeDelivery)
                                : lang(t.tamamDelivery)}
                            </span>
                          )}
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
                              <span>{order.driverName}</span>
                            </>
                          )}
                          {order.readyForPickupAt && (
                            <>
                              <span className="text-surface-300 dark:text-surface-600">
                                •
                              </span>
                              <span className="text-warning-600 dark:text-warning-400">
                                {lang(t.readyAt)}:{" "}
                                {getRelativeTime(order.readyForPickupAt)}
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

                      {!isStoreDelivery && (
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
                      )}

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

                {isExpanded && (
                  <OrderExpandedDetails order={order} isAr={isAr} lang={lang} />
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
          isAr={isAr}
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
          isAr={isAr}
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