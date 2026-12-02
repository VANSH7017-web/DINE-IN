export type Restaurant = {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  currency: string;
  is_active: boolean;
  // GST & legal
  gst_registered: boolean;
  gstin: string | null;
  fssai_no: string | null;
  pan_no: string | null;
  state_code: string | null;
  invoice_prefix: string;
  invoice_footer: string | null;
};

export type RestaurantTable = {
  id: string;
  restaurant_id: string;
  table_number: string;
  seats: number;
  qr_token: string;
  is_active: boolean;
};

export type MenuCategory = {
  id: string;
  restaurant_id: string;
  name: string;
  sort_order: number;
};

export type MenuItemVariant = {
  id: string;
  menu_item_id: string;
  restaurant_id: string;
  name: string;
  price: number;
  sort_order: number;
};

export type FoodType = "veg" | "non_veg" | "egg" | "none";

export type MenuItem = {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  food_type: FoodType;
  is_available: boolean;
  sort_order: number;
  hsn_sac_code: string | null;
  menu_item_variants?: MenuItemVariant[];
};

export type DiningSession = {
  id: string;
  restaurant_id: string;
  table_id: string;
  customer_id: string | null;
  status: "open" | "bill_requested" | "closed";
  coupon_code: string | null;
  discount_amount: number;
  created_at: string;
};

export type OrderStatus = "new" | "preparing" | "ready" | "served" | "cancelled";

export type OrderItem = {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  variant_id: string | null;
  variant_name: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
  is_billed?: boolean;
  bill_id?: string | null;
};

export type Order = {
  id: string;
  restaurant_id: string;
  table_id: string;
  session_id: string;
  customer_id: string | null;
  status: OrderStatus;
  notes: string | null;
  total: number;
  created_at: string;
  order_items?: OrderItem[];
  tables?: { table_number: string };
};

export type WaiterCall = {
  id: string;
  restaurant_id: string;
  table_id: string;
  session_id: string | null;
  status: "pending" | "acknowledged";
  created_at: string;
  tables?: { table_number: string };
};

export type CartLine = {
  menu_item_id: string;
  variant_id: string | null;
  variant_name: string | null;
  name: string;
  price: number;
  quantity: number;
  image_url: string | null;
};

export type Coupon = {
  id: string;
  restaurant_id: string;
  code: string;
  title: string;
  discount_type: "percentage" | "flat";
  discount_value: number;
  min_order_value: number;
  applies_to: string; // 'whole_order' or a category id
  max_discount: number | null;
  is_active: boolean;
  valid_from: string;
  valid_until: string | null;
  created_at: string;
};

export type BillStatus = "draft" | "finalized" | "cancelled" | "refunded" | "partially_refunded";
export type PaymentStatus = "unpaid" | "partially_paid" | "paid";
export type SupplyType = "intra_state" | "inter_state";

export type Bill = {
  id: string;
  restaurant_id: string;
  session_id: string;
  invoice_number: string | null;
  status: BillStatus;
  payment_status: PaymentStatus;
  // Totals
  subtotal: number;
  discount_amount: number;
  taxable_amount: number;
  tax_amount: number;
  rounding_amount: number;
  grand_total: number;
  // Tax breakdown snapshot
  cgst_rate: number;
  cgst_amount: number;
  sgst_rate: number;
  sgst_amount: number;
  igst_rate: number;
  igst_amount: number;
  // Restaurant snapshot (read from here — not from restaurants table)
  business_name: string | null;
  business_address: string | null;
  business_phone: string | null;
  business_email: string | null;
  gstin: string | null;
  fssai_no: string | null;
  pan_no: string | null;
  supplier_state_code: string | null;
  place_of_supply_state_code: string | null;
  supply_type: SupplyType | null;
  reverse_charge: boolean;
  // Timestamps
  created_at: string;
  created_by: string | null;
  finalized_at: string | null;
  finalized_by: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  // Relations
  bill_items?: BillItem[];
  dining_sessions?: { tables?: { table_number: string } };
};

export type BillItem = {
  id: string;
  bill_id: string;
  order_item_id: string;
  item_name: string;
  variant_name: string | null;
  hsn_sac_code: string | null;
  quantity: number;
  unit_price: number;
  gross_amount: number;
  discount_amount: number;
  taxable_amount: number;
  cgst_rate: number;
  cgst_amount: number;
  sgst_rate: number;
  sgst_amount: number;
  igst_rate: number;
  igst_amount: number;
  tax_amount_item: number;
  line_total: number;
};

export type Payment = {
  id: string;
  restaurant_id: string;
  bill_id: string;
  payment_method: "cash" | "upi" | "card" | "other";
  amount: number;
  status: "completed" | "refunded";
  reference: string | null;
  created_at: string;
  created_by: string | null;
};

