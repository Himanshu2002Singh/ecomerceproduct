import { z } from 'zod';

export const emailSchema = z.string().trim().email().max(254).transform(v => v.toLowerCase());
export const passwordSchema = z.string().min(10).max(128);
export const addressSchema = z.object({
  fullName: z.string().trim().min(2).max(160), phone: z.string().trim().min(7).max(30).regex(/^\+?[0-9()\s.-]+$/).refine(v=>v.replace(/\D/g,'').length>=7),
  addressLine1: z.string().trim().min(3).max(255), addressLine2: z.string().trim().max(255).optional().nullable(),
  city: z.string().trim().min(2).max(120), state: z.string().trim().min(2).max(120),
  postalCode: z.string().trim().min(3).max(24), country: z.string().trim().min(2).max(100),
  addressType: z.enum(['HOME','OFFICE','OTHER']).default('OTHER'), isDefault: z.boolean().optional(),
});
export const checkoutSchema = z.object({
  addressId: z.string().optional(), address: addressSchema.optional(), paymentMethod: z.enum(['RAZORPAY', 'COD']),
  items: z.array(z.object({ variantId: z.string().min(1), quantity: z.number().int().min(1).max(50) })).min(1).max(50),
  couponCode: z.string().trim().max(80).optional(), idempotencyKey: z.string().min(12).max(120),
}).refine(v => v.addressId || v.address, { message: 'A delivery address is required.' });
export const checkoutAddressSelectionSchema=z.object({addressId:z.string().min(1).max(191).optional(),address:addressSchema.optional(),shippingMethod:z.string().trim().min(1).max(191).optional(),couponCode:z.string().trim().max(80).optional()}).strict().refine(v=>Boolean(v.addressId)!==Boolean(v.address),{message:'Select a saved address or enter a new delivery address.'});
export const orderPlacementSchema=checkoutAddressSelectionSchema.extend({paymentMethod:z.enum(['RAZORPAY','COD']),saveAddress:z.boolean().default(false),idempotencyKey:z.string().trim().min(12).max(120)}).strict();
export const productSchema = z.object({
  name: z.string().trim().min(2).max(180), sku: z.string().trim().min(2).max(80), slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(200),
  categoryId: z.string().min(1), shortDescription: z.string().max(500).optional().nullable(), description: z.string().max(20000).optional().nullable(),
  ingredients: z.array(z.string().max(160)).max(50).optional(), benefits: z.array(z.string().max(300)).max(50).optional(), applications: z.array(z.string().max(300)).max(50).optional(),
  searchKeywords: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  specifications: z.record(z.string().trim().min(1).max(80),z.union([z.string().max(500),z.number(),z.boolean(),z.array(z.string().max(250))])).nullable().optional(),
  seoTitle: z.string().trim().max(180).nullable().optional(), seoDescription: z.string().trim().max(320).nullable().optional(),
  isFeatured: z.boolean().optional(), isBestseller: z.boolean().optional(), status: z.enum(['DRAFT','PUBLISHED','ARCHIVED']).optional(),
});

export const categorySchema=z.object({
  name:z.string().trim().min(2).max(120),slug:z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(140),
  description:z.string().trim().max(2000).nullable().optional(),imageUrl:z.string().url().max(1000).nullable().optional(),
  parentId:z.string().min(1).max(191).nullable().optional(),sortOrder:z.number().int().min(0).optional(),isActive:z.boolean().optional(),
});
