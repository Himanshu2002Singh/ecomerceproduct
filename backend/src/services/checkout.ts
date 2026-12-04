import { CartStatus, Prisma, ProductStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';
import type { z } from 'zod';
import { checkoutAddressSelectionSchema } from '../validators/schemas.js';
import { calculatePromotion } from './promotions.js';

export type CheckoutInput=z.infer<typeof checkoutAddressSelectionSchema>;
export type DeliveryAddress={id?:string;fullName:string;phone:string;addressLine1:string;addressLine2?:string|null;city:string;state:string;postalCode:string;country:string;addressType?:'HOME'|'OFFICE'|'OTHER';isDefault?:boolean};
const MAX_INT=2147483647;
function cents(amount:bigint){if(amount>BigInt(Number.MAX_SAFE_INTEGER)||amount>BigInt(MAX_INT))throw new HttpError(422,'The order total exceeds the supported range. Contact FGE.');return Number(amount)}
export function addressSnapshot(a:DeliveryAddress){return {fullName:a.fullName,phone:a.phone,addressLine1:a.addressLine1,addressLine2:a.addressLine2||null,city:a.city,state:a.state,postalCode:a.postalCode,country:a.country}}

export async function calculateCheckout(tx:Prisma.TransactionClient,userId:string,input:CheckoutInput,lockRows=false){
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
    return {variantId:variant.id,productId:product.id,categoryId:product.categoryId,productName:product.name,productSlug:product.slug,variantLabel:variant.packLabel,sku:variant.sku,imageUrl:product.images[0]?.imageUrl||null,quantity:item.quantity,unitPriceCents:unitPrice,originalUnitPriceCents:original,discountCents:original===null?0:Math.max(0,original-unitPrice)*item.quantity,lineTotalCents:unitPrice*item.quantity};
  });
  const subtotal=cents(lines.reduce((total,line)=>total+BigInt(line.lineTotalCents),0n));
  const productDiscount=cents(lines.reduce((total,line)=>total+BigInt(line.discountCents),0n));
  const zones=await tx.shippingZone.findMany({where:{isActive:true,country:{equals:address.country.trim()}},orderBy:[{postalPrefix:'desc'},{state:'desc'}]});
  const state=address.state.trim().toLowerCase(),postal=address.postalCode.trim();
  const zone=zones.filter(z=>(!z.state||z.state.trim().toLowerCase()===state)&&(!z.postalPrefix||postal.startsWith(z.postalPrefix))).sort((a,b)=>(b.postalPrefix?.length||0)-(a.postalPrefix?.length||0)||Number(Boolean(b.state))-Number(Boolean(a.state)))[0];
  if(!zone)throw new HttpError(422,'Shipping is not configured for this address yet. Contact Fab Green Enterprises.');
  const shippingCents=zone.freeShippingOverCents!==null&&subtotal>=zone.freeShippingOverCents?0:zone.shippingCents;
  const taxRows=await tx.taxRate.findMany({where:{isActive:true,country:{equals:address.country.trim()}}});
  const taxRate=taxRows.find(t=>t.state?.trim().toLowerCase()===state)||taxRows.find(t=>!t.state);
  if(!taxRate)throw new HttpError(422,'Tax settings are not configured for this address yet.');
  const promotion=await calculatePromotion(tx,{code:input.couponCode,lines,subtotalCents:subtotal,shippingCents,userId,lock:lockRows});
  const couponDiscountCents=promotion.discountCents;const shippingDiscountCents=promotion.shippingDiscountCents;const payableShippingCents=Math.max(0,shippingCents-shippingDiscountCents);
  const taxBase=Math.max(0,subtotal-couponDiscountCents);const taxCents=Number((BigInt(taxBase)*BigInt(taxRate.rateBasisPoints)+5000n)/10000n);const totalCents=cents(BigInt(taxBase)+BigInt(payableShippingCents)+BigInt(taxCents));
  const paymentMethods=[...(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET?[{id:'RAZORPAY' as const,label:'Razorpay secure checkout',description:'Razorpay will show the payment options enabled for this account.'}]:[]),...(zone.codEnabled?[{id:'COD' as const,label:'Cash on delivery',description:'Pay on delivery for this destination.'}]:[])];
  const method={id:'STANDARD',label:'Standard shipping',shippingCents,description:shippingCents===0?'No shipping charge for this configured order value.':'Standard shipping rate configured for this destination.',estimatedDelivery:null as string|null};
  return {address,lines:lines.map((line,index)=>({...line,promotionDiscountCents:promotion.lineDiscounts[index]||0})),zone,couponCode:promotion.couponCode,promotion,summary:{itemCount:lines.reduce((n,l)=>n+l.quantity,0),subtotalCents:subtotal,productDiscountCents:productDiscount,couponDiscountCents,shippingDiscountCents,totalDiscountCents:productDiscount+couponDiscountCents+shippingDiscountCents,shippingCents:payableShippingCents,taxCents,totalCents,currency:'INR' as const},shippingMethods:[{...method,shippingCents:payableShippingCents}],paymentMethods};
}
