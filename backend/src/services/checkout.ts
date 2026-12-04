import { CartStatus, Prisma, ProductStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';
import type { z } from 'zod';
import { checkoutAddressSelectionSchema } from '../validators/schemas.js';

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
  const now=new Date();const lines=cart.items.map(item=>{
    const variant=item.variant,product=variant.product,stock=Math.max(0,(variant.inventory?.quantity||0)-(variant.inventory?.reservedQuantity||0));
    if(product.status!==ProductStatus.PUBLISHED||!product.category.isActive)throw new HttpError(409,`${product.name} is no longer available.`);
    if(!variant.isActive||variant.priceCents===null)throw new HttpError(409,`${product.name} is not available for purchase in this pack.`);
    if(stock<item.quantity)throw new HttpError(409,stock?`Only ${stock} units of ${product.name} are available.`:`${product.name} is out of stock.`);
    const unitPrice=variant.priceCents;const original=variant.originalPriceCents;
    return {variantId:variant.id,productId:product.id,productName:product.name,productSlug:product.slug,variantLabel:variant.packLabel,sku:variant.sku,imageUrl:product.images[0]?.imageUrl||null,quantity:item.quantity,unitPriceCents:unitPrice,originalUnitPriceCents:original,discountCents:original===null?0:Math.max(0,original-unitPrice)*item.quantity,lineTotalCents:unitPrice*item.quantity};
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
  let couponDiscountCents=0;let couponCode:string|undefined;
  if(input.couponCode){const coupon=await tx.coupon.findUnique({where:{code:input.couponCode.trim().toUpperCase()}});if(!coupon||!coupon.isActive||(coupon.startsAt&&coupon.startsAt>now)||(coupon.expiresAt&&coupon.expiresAt<now)||(coupon.maximumUses!==null&&coupon.usesCount>=coupon.maximumUses)||subtotal<coupon.minimumOrderCents)throw new HttpError(422,'This discount code is not valid for this order.');couponCode=coupon.code;couponDiscountCents=Math.min(coupon.discountType==='FIXED'?coupon.value:Number((BigInt(subtotal)*BigInt(coupon.value)+50n)/100n),subtotal);
    if(lockRows&&coupon.maximumUses!==null){const updated=await tx.coupon.updateMany({where:{id:coupon.id,usesCount:{lt:coupon.maximumUses},isActive:true},data:{usesCount:{increment:1}}});if(updated.count!==1)throw new HttpError(409,'This discount code has reached its usage limit.')}
    else if(lockRows)await tx.coupon.update({where:{id:coupon.id},data:{usesCount:{increment:1}}});
  }
  const taxBase=Math.max(0,subtotal-couponDiscountCents);const taxCents=Number((BigInt(taxBase)*BigInt(taxRate.rateBasisPoints)+5000n)/10000n);const totalCents=cents(BigInt(taxBase)+BigInt(shippingCents)+BigInt(taxCents));
  const paymentMethods=[...(env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET?[{id:'RAZORPAY' as const,label:'Razorpay secure checkout',description:'Razorpay will show the payment options enabled for this account.'}]:[]),...(zone.codEnabled?[{id:'COD' as const,label:'Cash on delivery',description:'Pay on delivery for this destination.'}]:[])];
  const method={id:'STANDARD',label:'Standard shipping',shippingCents,description:shippingCents===0?'No shipping charge for this configured order value.':'Standard shipping rate configured for this destination.',estimatedDelivery:null as string|null};
  return {address,lines,zone,couponCode,summary:{itemCount:lines.reduce((n,l)=>n+l.quantity,0),subtotalCents:subtotal,productDiscountCents:productDiscount,couponDiscountCents,totalDiscountCents:productDiscount+couponDiscountCents,shippingCents,taxCents,totalCents,currency:'INR' as const},shippingMethods:[method],paymentMethods};
}
