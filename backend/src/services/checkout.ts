import { CartStatus, Prisma, ProductStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';
import type { z } from 'zod';
import { checkoutAddressSelectionSchema } from '../validators/schemas.js';
import { calculatePromotion } from './promotions.js';
import { getShippingOption } from './shipping.js';
import { readStoreSetting } from './store-settings.js';
import { calculateTaxBreakdown } from './tax.js';

export type CheckoutInput=z.infer<typeof checkoutAddressSelectionSchema>;
export type DeliveryAddress={id?:string;fullName:string;phone:string;addressLine1:string;addressLine2?:string|null;city:string;state:string;postalCode:string;country:string;addressType?:'HOME'|'OFFICE'|'OTHER';isDefault?:boolean};
const MAX_INT=2147483647;
function cents(amount:bigint){if(amount>BigInt(Number.MAX_SAFE_INTEGER)||amount>BigInt(MAX_INT))throw new HttpError(422,'The order total exceeds the supported range. Contact FGE.');return Number(amount)}
export function addressSnapshot(a:DeliveryAddress){return {fullName:a.fullName,phone:a.phone,addressLine1:a.addressLine1,addressLine2:a.addressLine2||null,city:a.city,state:a.state,postalCode:a.postalCode,country:a.country}}

export async function calculateCheckout(tx:Prisma.TransactionClient,userId:string,input:CheckoutInput,lockRows=false){
  const [taxSettings,orderSettings,paymentSettings]=await Promise.all([readStoreSetting('tax',tx),readStoreSetting('orders',tx),readStoreSetting('payments',tx)]);
  if(orderSettings.maintenanceMode)throw new HttpError(503,orderSettings.maintenanceMessage||'Checkout is temporarily unavailable.');
  if(lockRows)await tx.$queryRaw(Prisma.sql`SELECT id FROM Cart WHERE userId = ${userId} AND status = ${CartStatus.ACTIVE} FOR UPDATE`);
  const address:DeliveryAddress|undefined=input.addressId?await tx.address.findFirst({where:{id:input.addressId,userId}}).then(row=>row||undefined):input.address;
  if(!address)throw new HttpError(input.addressId?404:400,input.addressId?'Delivery address not found.':'Delivery address is required.');
  const cart=await tx.cart.findFirst({where:{userId,status:CartStatus.ACTIVE},include:{items:{include:{variant:{include:{product:{include:{category:true,images:{orderBy:[{isPrimary:'desc'},{sortOrder:'asc'}]}}},inventory:true}}}}}});
  if(!cart?.items.length)throw new HttpError(422,'Your cart is empty. Add products before checkout.');
  const variantIds=cart.items.map(i=>i.variantId);
  if(lockRows)await tx.$queryRaw(Prisma.sql`SELECT variantId FROM Inventory WHERE variantId IN (${Prisma.join(variantIds)}) FOR UPDATE`);
  const lines=cart.items.map(item=>{
    const variant=item.variant,product=variant.product,stock=Math.max(0,(variant.inventory?.quantity||0)-(variant.inventory?.reservedQuantity||0));
    if(product.status!==ProductStatus.PUBLISHED||!product.category.isActive)throw new HttpError(409,`${product.name} is no longer available.`);
    if(!variant.isActive||variant.priceCents===null)throw new HttpError(409,`${product.name} is not available for purchase in this pack.`);
    if(stock<item.quantity)throw new HttpError(409,stock?`Only ${stock} units of ${product.name} are available.`:`${product.name} is out of stock.`);
    const unitPrice=variant.priceCents;const original=variant.originalPriceCents;
    return {variantId:variant.id,productId:product.id,categoryId:product.categoryId,productName:product.name,productSlug:product.slug,variantLabel:variant.packLabel,sku:variant.sku,imageUrl:product.images[0]?.imageUrl||null,quantity:item.quantity,weightGrams:variant.weightGrams,unitPriceCents:unitPrice,originalUnitPriceCents:original,discountCents:original===null?0:Math.max(0,original-unitPrice)*item.quantity,lineTotalCents:unitPrice*item.quantity};
  });
  const subtotal=cents(lines.reduce((total,line)=>total+BigInt(line.lineTotalCents),0n));
  const productDiscount=cents(lines.reduce((total,line)=>total+BigInt(line.discountCents),0n));
  const weightGrams=lines.every(line=>line.weightGrams!==null)?lines.reduce((sum,line)=>sum+line.weightGrams!*line.quantity,0):null;
  const shippingSettings=await readStoreSetting('shipping',tx);const {options:availableShippingMethods,selected:method}=await getShippingOption(tx,{address:{country:address.country,state:address.state,city:address.city,postalCode:address.postalCode},subtotalCents:subtotal,weightGrams,shippingMethod:input.shippingMethod,defaultShippingMethod:shippingSettings.defaultMethodId||undefined});
  const shippingCents=method.shippingCents+shippingSettings.handlingChargeCents;const state=address.state.trim().toLowerCase();
  const taxRows=await tx.taxRate.findMany({where:{isActive:true,country:{equals:address.country.trim()}}});
  const taxRate=taxRows.find(t=>t.state?.trim().toLowerCase()===state)||taxRows.find(t=>!t.state);
  if(taxSettings.enabled&&!taxRate)throw new HttpError(422,'Tax settings are not configured for this address yet.');
  const promotion=await calculatePromotion(tx,{code:input.couponCode,lines,subtotalCents:subtotal,shippingCents,userId,lock:lockRows});
  const couponDiscountCents=promotion.discountCents;const shippingDiscountCents=promotion.shippingDiscountCents;const payableShippingCents=Math.max(0,shippingCents-shippingDiscountCents);
  const taxBase=Math.max(0,subtotal-couponDiscountCents);const interstate=address.country.trim().toLowerCase()!==taxSettings.originCountry.trim().toLowerCase()||address.state.trim().toLowerCase()!==taxSettings.originState.trim().toLowerCase();const tax=calculateTaxBreakdown({taxableCents:taxBase,rateBasisPoints:taxRate?.rateBasisPoints||0,enabled:taxSettings.enabled,pricesIncludeTax:taxSettings.pricesIncludeTax,interstate});const taxCents=tax.taxCents;const totalCents=cents(BigInt(taxBase)+BigInt(payableShippingCents)+(taxSettings.pricesIncludeTax?0n:BigInt(taxCents)));
  if(orderSettings.minimumOrderCents&&totalCents<orderSettings.minimumOrderCents)throw new HttpError(422,`Orders must be at least ₹${(orderSettings.minimumOrderCents/100).toFixed(2)}.`);if(orderSettings.maximumOrderCents&&totalCents>orderSettings.maximumOrderCents)throw new HttpError(422,`Orders cannot exceed ₹${(orderSettings.maximumOrderCents/100).toFixed(2)}.`);
  const paymentMethods=[...(paymentSettings.razorpayEnabled&&env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET?[{id:'RAZORPAY' as const,label:paymentSettings.onlineDisplayName,description:'Razorpay will show the payment options enabled for this account.'}]:[]),...(paymentSettings.codEnabled&&method.codEnabled?[{id:'COD' as const,label:paymentSettings.codDisplayName,description:paymentSettings.codInstructions||'Pay on delivery for this destination.'}]:[])];
  const shippingMethods=availableShippingMethods.map(option=>({...option,shippingCents:promotion.promotion?.discountType==='FREE_SHIPPING'?0:option.shippingCents}));
  return {address,lines:lines.map((line,index)=>({...line,promotionDiscountCents:promotion.lineDiscounts[index]||0})),shippingMethod:method,couponCode:promotion.couponCode,promotion,taxBreakdown:tax.snapshot,summary:{itemCount:lines.reduce((n,l)=>n+l.quantity,0),subtotalCents:subtotal,productDiscountCents:productDiscount,couponDiscountCents,shippingDiscountCents,totalDiscountCents:productDiscount+couponDiscountCents+shippingDiscountCents,shippingCents:payableShippingCents,taxCents,totalCents,currency:'INR' as const},shippingMethods,paymentMethods};
}
