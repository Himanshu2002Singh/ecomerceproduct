export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  sort_order: number;
  parent_id?: string | null;
  is_active?: boolean;
}

export interface ProductVariant {
  id: string;
  sku: string;
  pack_label: string;
  net_weight: string | null;
  price_cents: number | null;
  original_price_cents: number | null;
  inventory_quantity: number;
  is_active: boolean;
}

export interface ProductImage {
  id: string;
  image_url: string;
  alt_text: string | null;
  sort_order: number;
  is_primary?: boolean;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  slug: string;
  category_id: string;
  category: Category;
  short_description: string | null;
  description: string | null;
  ingredients: string[];
  benefits: string[];
  applications: string[];
  search_keywords?: string[];
  specifications?: Record<string, string | number | boolean | string[]> | null;
  is_featured: boolean;
  is_bestseller: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  status: 'draft' | 'published' | 'archived';
  images: ProductImage[];
  variants: ProductVariant[];
}

export interface StorefrontAbout {
  introduction?: string;
  story?: string[];
  mission?: string;
  vision?: string;
  values?: Array<{title:string;body:string}>;
  qualityCommitment?: string;
}

export interface CartItem {
  variantId: string;
  quantity: number;
}

export interface Address {
  id?: string;
  full_name: string;
  phone: string;
  address_line_1: string;
  address_line_2?: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  address_type?: 'home' | 'office' | 'other';
  is_default?: boolean;
}

export interface OrderSummary {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_status: 'pending' | 'authorized' | 'paid' | 'failed' | 'partially_refunded' | 'refunded';
  payment_method: 'razorpay' | 'cod';
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  discount_cents: number;
  total_cents: number;
  created_at: string;
}

export interface OrderItem {
  id: string;
  product_name: string;
  variant_label: string;
  sku: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface OrderDetail extends OrderSummary {
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  shipping_address: Address;
  items: OrderItem[];
  tracking_number: string | null;
  carrier: string | null;
}

export interface WholesaleEnquiry {
  company_name: string;
  contact_name: string;
  email: string;
  phone: string;
  business_type: string;
  country: string;
  products_of_interest: string[];
  required_quantity: string;
  preferred_packaging: string;
  requirements: string;
}
