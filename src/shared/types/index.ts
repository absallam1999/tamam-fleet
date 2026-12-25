// ============================================================
// Tamam Fleet Dashboard — Types
// ============================================================

// ---------- Envelope + pagination ----------

export interface ApiEnvelope<T> {
  success: boolean;
  message: string | null;
  data: T;
  errors: string[];
}

export interface PagedResult<T> {
  items: T[] | null;
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

// ---------- Roles ----------

export type UserRole =
  | "Customer"
  | "Driver"
  | "StoreOwner"
  | "Admin"
  | "Supervisor";

// ============================================================
// Auth & Onboarding
// ============================================================

export interface LoginDto {
  phoneNumber: string;
  password: string;
  role: UserRole;
}

export interface SendOtpDto {
  phoneNumber: string;
  role: UserRole;
}

export interface VerifyOtpDto {
  phoneNumber: string;
  code: string;
  role: UserRole;
}

export interface OtpSentResponseDto {
  message: string | null;
  expiresInSeconds: number;
  code: string | null;
}

export interface AuthResponseDto {
  userId: string;
  phoneNumber: string | null;
  fullName: string | null;
  role: string | null;
  token: string | null;
  expiresAt: string;
  refreshToken: string | null;
  refreshTokenExpiresAt: string;
  isActive: boolean;
}

export interface RefreshTokenDto {
  token: string | null;
  refreshToken: string | null;
}

export interface ChangePasswordDto {
  newPassword: string | null;
}

export interface SubmitSupervisorOnboardingDto {
  fullName: string;
  phoneNumber: string;
  email: string;
  areaIds?: string[];
  notes?: string;
}

export interface OnboardingSubmissionResultDto {
  requestId: string;
  status: string;
  message: string;
}

// ============================================================
// Supervisor Profile
// ============================================================

export interface SupervisorProfileDto {
  id: string;
  fullName: string | null;
  phoneNumber: string | null;
  email: string | null;
  profilePictureUrl: string | null;
  isVerified: boolean;
  verifiedAt: string | null;
  cityId: string | null;
  cityAr: string | null;
  cityEn: string | null;
  areas: AreaSummaryDto[] | null;
  createdAt: string;
}

// ============================================================
// Areas & Dashboard
// ============================================================

export interface AreaSummaryDto {
  areaId: string;
  areaName: string | null;
  driverCount: number;
  pendingOrders: number;
  activeOrders: number;
}

export interface SupervisorDashboardDto {
  totalDrivers: number;
  onlineDrivers: number;
  pendingOrders: number;
  activeDeliveries: number;
  completedToday: number;
  areas: AreaSummaryDto[] | null;
}

// ============================================================
// Driver Supervision
// ============================================================

export interface DriverSupervisionDto {
  driverId: string;
  fullName: string;
  phoneNumber: string;

  isOnline: boolean;
  isVerified: boolean;

  hasActiveInsurance: boolean;
  insuranceValidUntil: string | null;

  walletBalance: number;
  isBlockedForCashOrders: boolean;

  currentLatitude: number;
  currentLongitude: number;
  rating: number;
  totalDeliveries: number;
  todayDeliveries: number;

  activeOrderId: string | null;
  activeOrderStatus: string | null;
  lastLocationUpdateAt: string | null;

  vehicleType: string | null;
  vehiclePlateNumber: string | null;

  cityId: string | null;
  cityAr: string | null;
  cityEn: string | null;
}

export interface SupervisorDriverFilterDto {
  IsOnline?: boolean;
  IsAvailable?: boolean;
  AreaId?: string;
  Search?: string;
  PageIndex?: number;
  PageSize?: number;
}

export interface SupervisorCreateDriverDto {
  fullName: string;
  phoneNumber: string;
  password: string;

  email?: string | null;
  profilePictureUrl?: string | null;

  vehicleType: string;
  vehiclePlateNumber: string;

  cityId?: string | null;
}

export interface SupervisorUpdateDriverDto {
  fullName?: string | null;
  email?: string | null;
  profilePictureUrl?: string | null;
  vehicleType?: string | null;
  vehiclePlateNumber?: string | null;
  cityId?: string | null;
}

export type DriverLiveStatus = "on_trip" | "available" | "offline";

export function deriveDriverStatus(d: DriverSupervisionDto): DriverLiveStatus {
  if (d.activeOrderId) return "on_trip";
  if (d.isOnline) return "available";
  return "offline";
}

// ============================================================
// Orders
// ============================================================

export const SUPERVISOR_ORDER_STATUS = {
  PendingAcceptance: "PendingAcceptance",
  AcceptanceTimeout: "AcceptanceTimeout",
  Rejected: "Rejected",
  Accepted: "Accepted",
  PreparationScheduled: "PreparationScheduled",
  Preparing: "Preparing",
  ReadyForPickup: "ReadyForPickup",
  AssignedToTrip: "AssignedToTrip",
  PickedUp: "PickedUp",
  InTransit: "InTransit",
  StoreDeliveryPending: "StoreDeliveryPending",
  StorePreparingDispatch: "StorePreparingDispatch",
  StoreOutForDelivery: "StoreOutForDelivery",
  Delivered: "Delivered",
  DeliveryFailed: "DeliveryFailed",
  Cancelled: "Cancelled",
  // Legacy / alias statuses kept for safety
  Assigned: "Assigned",
  ArrivedAtStore: "ArrivedAtStore",
  Failed: "Failed",
} as const;

export type SupervisorOrderStatus =
  (typeof SUPERVISOR_ORDER_STATUS)[keyof typeof SUPERVISOR_ORDER_STATUS];

export interface SupervisorOrderHandlingProfileDto {
  temperatureClass: string;
  preparationType?: string | null;
  maximumHoldingDurationMinutes: number;
  maximumTransitDurationMinutes: number;
  requiredStorage?: string | null;
  handlingInstructions?: string | null;
  compatibilityGroup?: string | null;
}

export interface SupervisorOrderItemDto {
  id: string;
  productId: string;
  productName: string;
  productNameAr?: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  specialInstructions?: string | null;
  options?: string[] | null;
  handlingProfile?: SupervisorOrderHandlingProfileDto | null;
}

export interface SupervisorOrderDto {
  storeOrderId: string;
  customerOrderId: string;
  deliveryTripId?: string | null;
  orderNumber: string | null;
  deliveryMode?: string | null;
  status: string | null;

  storeName: string | null;
  storeNameAr?: string | null;
  storePhone?: string | null;
  storeAddress?: string | null;
  storeLatitude?: number | null;
  storeLongitude?: number | null;

  customerName: string | null;
  customerPhone?: string | null;
  deliveryAddress: string | null;
  deliveryLatitude?: number | null;
  deliveryLongitude?: number | null;

  subtotal?: number;
  deliveryFee?: number;
  discount?: number;
  totalAmount: number;
  specialInstructions?: string | null;

  paymentMethod: string;
  cashToCollect: number;

  driverId: string | null;
  driverName: string | null;
  areaId: string | null;
  supervisorId: string | null;
  readyForPickupAt?: string | null;
  createdAt: string;

  items?: SupervisorOrderItemDto[];
}

export interface AssignOrderDto {
  storeOrderId: string;
  deliveryTripId?: string | null;
  driverId: string;
  notes: string | null;
}

export interface ReassignOrderDto {
  driverId: string;
  notes: string | null;
}

export interface SupervisorOrderListQuery {
  Status?: string;
  DriverId?: string;
  AreaId?: string;
  From?: string;
  To?: string;
  PageIndex?: number;
  PageSize?: number;
}

// ============================================================
// Wallet
// ============================================================

export interface WalletSummaryDto {
  walletId: string;
  balance: number;
  totalIn: number;
  totalOut: number;
  currency: string | null;
  minimumWithdrawalAmount: number;
  canRequestWithdrawal: boolean;
  pendingWithdrawalCount: number;
  pendingWithdrawalAmount: number;
  recentTransactions: WalletTransactionDto[] | null;
}

export interface WalletTransactionDto {
  id: string;
  type: string | null;
  amount: number;
  balanceAfter: number;
  description: string | null;
  orderId?: string | null;
  customerOrderId?: string | null;
  storeOrderId?: string | null;
  deliveryTripId?: string | null;
  orderNumber: string | null;
  tripNumber?: string | null;
  referenceNumber: string | null;
  createdAt: string;
}

export interface WithdrawalDto {
  id: string;
  amount: number;
  status: string | null;
  notes: string | null;
  rejectionReason: string | null;
  paymentReference: string | null;
  processedAt: string | null;
  createdAt: string;
}

export interface RequestWithdrawalDto {
  amount: number;
}

export interface WalletTransactionListQuery {
  Type?: string;
  OrderId?: string;
  CustomerOrderId?: string;
  StoreOrderId?: string;
  DeliveryTripId?: string;
  From?: string;
  To?: string;
  PageIndex?: number;
  PageSize?: number;
}

// ============================================================
// Notifications
// ============================================================

export interface NotificationPayloadDto {
  action: string | null;
  targetPage: string | null;
  targetId: string | null;
  extra: Record<string, string> | null;
}

export interface NotificationSummaryDto {
  id: string;
  type: string | null;

  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;

  payload: NotificationPayloadDto;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationDto {
  id: string;
  recipientId: string;
  recipientType: string | null;
  type: string | null;

  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;

  payload: NotificationPayloadDto;
  isRead: boolean;
  readAt: string | null;
  isSent: boolean;
  sentAt: string | null;
  isDelivered: boolean;
  deliveredAt: string | null;
  createdAt: string;
}

export interface UnreadCountDto {
  total: number;
  byType: Record<string, number> | null;
}

export interface NotificationPreferencesDto {
  pushEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  orderUpdates: boolean;
  promotions: boolean;
  chatMessages: boolean;
  systemAlerts: boolean;
  quietHoursEnabled: boolean;
  quietHoursFrom: string | null;
  quietHoursTo: string | null;
}

export interface MarkAllAsReadResultDto {
  countMarkedAsRead: number;
  markedAt: string;
}

export interface NotificationListQuery {
  Type?: string;
  IsRead?: boolean;
  From?: string;
  To?: string;
  pageIndex?: number;
  pageSize?: number;
}

// ============================================================
// Chat
// ============================================================

export type SenderType = "Customer" | "Store" | "Fleet" | "Driver" | "Admin";
export type MessageType = "Text" | "Image" | "File" | "Voice";
export type ChatStatus = "Open" | "Closed";

export interface ConversationDto {
  id: string;
  participantId: string;
  participantType?: SenderType;
  participantName?: string;
  participantProfilePictureUrl?: string;
  adminId?: string;
  adminName?: string;
  orderId?: string;
  orderNumber?: string;
  status?: ChatStatus;
  subject?: string;
  createdAt: string;
  lastMessageAt?: string;
  messageCount: number;
  unreadCount: number;
  lastMessagePreview?: string;
  lastMessageFrom?: string;
}

export interface ConversationListItemDto {
  id: string;
  participantId: string;
  participantType?: SenderType;
  participantName?: string;
  participantProfilePictureUrl?: string;
  adminId?: string;
  adminName?: string;
  orderId?: string;
  orderNumber?: string;
  status?: ChatStatus;
  subject?: string;
  unreadCount: number;
  lastMessagePreview?: string;
  lastMessageAt?: string;
  createdAt: string;
}

export interface ConversationCreatedDto {
  id: string;
  participantId: string;
  participantType?: string;
  status?: string;
  createdAt: string;
  firstMessage?: MessageDto;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  senderType?: SenderType;
  messageType?: MessageType;
  senderName?: string;
  senderProfilePictureUrl?: string;
  content?: string;
  attachmentUrl?: string;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

export interface SendMessageDto {
  content?: string;
  attachmentUrl?: string;
  messageType?: MessageType;
}

export interface CreateConversationDto {
  subject?: string;
  orderId?: string;
  firstMessage?: string;
}

export interface CloseConversationDto {
  reason?: string;
}

export interface ChatUnreadCountDto {
  totalUnread: number;
  conversationsWithUnread: number;
  byConversation?: Record<string, number>;
}

export interface AttachmentUploadResultDto {
  url: string;
  fileName: string;
  sizeInBytes: number;
  contentType: string;
  messageType?: MessageType | string;
}

// ============================================================
// Media / Files
// ============================================================

export type MediaPurpose =
  | "StoreLogo"
  | "StoreCover"
  | "StoreMenuCover"
  | "Category"
  | "Product"
  | "Banner"
  | "CustomerAvatar"
  | "DriverAvatar"
  | "ReviewPhoto"
  | "ChatAttachment"
  | "PaymentProof"
  | "DriverDocument"
  | "StoreDocument"
  | "ComplaintEvidence"
  | "General";

export interface MediaUploadResultDto {
  id: string;
  url?: string | null;
  thumbnailUrl?: string | null;
  fileName?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  isPrivate: boolean;
  purpose?: MediaPurpose | string | null;
  createdAtUtc: string;
}

export interface MediaBulkResultDto {
  files?: MediaUploadResultDto[] | null;
  errors?: string[] | null;
  successCount: number;
  failureCount: number;
}

export interface FileUploadResultDto {
  url: string | null;
  relativePath: string | null;
  fileName: string | null;
  sizeInBytes: number;
  contentType: string | null;
}

// ============================================================
// Cities
// ============================================================

export interface CityListDto {
  id: string;
  nameAr: string | null;
  nameEn: string | null;
  isActive: boolean;
}
