import { InventoryReservationStatus, OrderStatus, PaymentStatus, Prisma, PromotionDiscountType, PromotionRedemptionStatus, PromotionStatus, PromotionType } from '@prisma/client';
import { HttpError } from '../utils/http.js';

type Tx=Prisma.TransactionClient;
export type DiscountLine={variantId:string;productId:string;categoryId:string;productName:string;variantLabel:string;sku:string;imageUrl:string|null;quantity:number;unitPriceCents:number;originalUnitPriceCents:number|null;discountCents:number;lineTotalCents:number;promotionDiscountCents?:number};
const promoInclude={coupons:true,productRules:true,categoryRules:true} satisfies Prisma.PromotionInclude;
export type PromotionQuote={promotion:Prisma.PromotionGetPayload<{include:typeof promoInclude}>|null;couponId:string|null;couponCode:string|null;discountCents:number;shippingDiscountCents:number;lineDiscounts:number[];label:string|null};

export function calculateDiscountAmounts(type:PromotionDiscountType,value:number,maximumDiscountCents:number|null,eligibleSubtotalCents:number,shippingCents:number){
 if(type===PromotionDiscountType.FREE_SHIPPING)return {discountCents:0,shippingDiscountCents:Math.max(0,shippingCents)};
 if(type===PromotionDiscountType.FIXED)return {discountCents:Math.min(Math.max(0,value),Math.max(0,eligibleSubtotalCents)),shippingDiscountCents:0};
 let discountCents=Number((BigInt(Math.max(0,eligibleSubtotalCents))*BigInt(Math.max(0,value))+50n)/100n);
 if(maximumDiscountCents!==null)discountCents=Math.min(discountCents,maximumDiscountCents);
 return {discountCents:Math.min(discountCents,Math.max(0,eligibleSubtotalCents)),shippingDiscountCents:0};
}
export function allocateDiscountAcrossLines(lines:DiscountLine[],eligibleLines:DiscountLine[],discountCents:number){
 const eligibleSubtotal=eligibleLines.reduce((sum,line)=>sum+line.lineTotalCents,0),lineDiscounts=lines.map(()=>0);
 let remaining=discountCents;const eligibleIndexes=lines.map((line,index)=>eligibleLines.includes(line)?index:-1).filter(index=>index>=0);
 for(const [position,index] of eligibleIndexes.entries()){
  const share=position===eligibleIndexes.length-1?remaining:Number((BigInt(discountCents)*BigInt(lines[index].lineTotalCents))/BigInt(Math.max(eligibleSubtotal,1)));
  const applied=Math.min(lines[index].lineTotalCents,share,remaining);lineDiscounts[index]=applied;remaining-=applied;
 }
 return lineDiscounts;
}

function effectiveStatus(p:{status:PromotionStatus;startsAt:Date|null;expiresAt:Date|null},now:Date){if(p.expiresAt&&p.expiresAt<=now)return PromotionStatus.EXPIRED;if(p.startsAt&&p.startsAt>now)return PromotionStatus.SCHEDULED;if(p.status===PromotionStatus.SCHEDULED||p.status===PromotionStatus.ACTIVE)return PromotionStatus.ACTIVE;return p.status}
function validateAudience(p:PromotionQuote['promotion'],coupon:{isActive:boolean;maximumUses:number|null;usesCount:number}|null,lines:DiscountLine[],subtotal:number,userId:string,now:Date){
 if(!p)throw new HttpError(422,'That coupon code is not recognized.');
 const status=effectiveStatus(p,now);if(status===PromotionStatus.SCHEDULED)throw new HttpError(422,'This promotion is not active yet.');if(status===PromotionStatus.EXPIRED)throw new HttpError(422,'This promotion has expired.');if(status===PromotionStatus.PAUSED||status===PromotionStatus.DRAFT)throw new HttpError(422,'This promotion is currently unavailable.');
 if(coupon&&!coupon.isActive)throw new HttpError(422,'This coupon code is currently unavailable.');
 if(coupon?.maximumUses!==null&&coupon&&coupon.usesCount>=coupon.maximumUses)throw new HttpError(422,'This coupon has reached its redemption limit.');
 if(p.maximumRedemptions!==null&&p.usageCount>=p.maximumRedemptions)throw new HttpError(422,'This promotion has reached its redemption limit.');
 if(subtotal<p.minimumOrderCents)throw new HttpError(422,`Your cart must be at least ₹${(p.minimumOrderCents/100).toFixed(2)} to use this offer.`);
 const quantity=lines.reduce((sum,line)=>sum+line.quantity,0);if(quantity<p.minimumQuantity)throw new HttpError(422,`Add at least ${p.minimumQuantity} eligible items to use this offer.`);
 const excludedProducts=new Set(p.productRules.filter(r=>r.kind==='EXCLUDE').map(r=>r.productId));const excludedCategories=new Set(p.categoryRules.filter(r=>r.kind==='EXCLUDE').map(r=>r.categoryId));
 const includedProducts=new Set(p.productRules.filter(r=>r.kind==='INCLUDE').map(r=>r.productId));const includedCategories=new Set(p.categoryRules.filter(r=>r.kind==='INCLUDE').map(r=>r.categoryId));
 const hasInclusions=includedProducts.size>0||includedCategories.size>0;
 const eligible=lines.filter(line=>!excludedProducts.has(line.productId)&&!excludedCategories.has(line.categoryId)&&(!hasInclusions||includedProducts.has(line.productId)||includedCategories.has(line.categoryId)));
 if(!eligible.length)throw new HttpError(422,'This offer does not apply to the products in your cart.');
 void userId;return eligible;
}

async function isFirstOrder(tx:Tx,userId:string){const count=await tx.order.count({where:{userId,status:{not:OrderStatus.CANCELLED},OR:[{paymentStatus:{in:[PaymentStatus.PAID,PaymentStatus.PARTIALLY_REFUNDED,PaymentStatus.REFUNDED]}},{paymentMethod:'COD'}]}});return count===0}
async function appliedPromotion(tx:Tx,p:PromotionQuote['promotion'],coupon:{id:string;code:string;isActive:boolean;maximumUses:number|null;usesCount:number}|null,lines:DiscountLine[],subtotal:number,shippingCents:number,userId:string,lock:boolean):Promise<PromotionQuote>{
 const now=new Date();const eligible=validateAudience(p,coupon,lines,subtotal,userId,now);
 if(p!.firstOrderOnly&&!await isFirstOrder(tx,userId))throw new HttpError(422,'This offer is available on your first order only.');
 if(p!.maximumPerCustomer!==null){const count=await tx.couponRedemption.count({where:{promotionId:p!.id,customerId:userId,status:{in:[PromotionRedemptionStatus.RESERVED,PromotionRedemptionStatus.REDEEMED]}}});if(count>=p!.maximumPerCustomer)throw new HttpError(422,'You have already used this offer the maximum number of times.')}
 const eligibleSubtotal=eligible.reduce((sum,line)=>sum+line.lineTotalCents,0);const eligibleQuantity=eligible.reduce((sum,line)=>sum+line.quantity,0);
 if(eligibleQuantity<p!.minimumQuantity)throw new HttpError(422,`Add at least ${p!.minimumQuantity} eligible items to use this offer.`);
 if(p!.type===PromotionType.COUPON&&!coupon)throw new HttpError(422,'Enter a coupon code to apply this offer.');
 const {discountCents:productDiscount,shippingDiscountCents:shippingDiscount}=calculateDiscountAmounts(p!.discountType,p!.value,p!.maximumDiscountCents,eligibleSubtotal,shippingCents);
 const lineDiscounts=allocateDiscountAcrossLines(lines,eligible,productDiscount);
 if(lock){await tx.$queryRaw(Prisma.sql`SELECT id FROM Promotion WHERE id = ${p!.id} FOR UPDATE`);const fresh=await tx.promotion.findUniqueOrThrow({where:{id:p!.id}});if(fresh.maximumRedemptions!==null&&fresh.usageCount>=fresh.maximumRedemptions)throw new HttpError(409,'This promotion has reached its redemption limit.');
  if(p!.maximumPerCustomer!==null){const customerUses=await tx.couponRedemption.count({where:{promotionId:p!.id,customerId:userId,status:{in:[PromotionRedemptionStatus.RESERVED,PromotionRedemptionStatus.REDEEMED]}}});if(customerUses>=p!.maximumPerCustomer)throw new HttpError(409,'You have already used this offer the maximum number of times.')}
  await tx.promotion.update({where:{id:p!.id},data:{usageCount:{increment:1}}});if(coupon){const updated=await tx.coupon.updateMany({where:{id:coupon.id,isActive:true,...(coupon.maximumUses!==null?{usesCount:{lt:coupon.maximumUses}}:{})},data:{usesCount:{increment:1}}});if(updated.count!==1)throw new HttpError(409,'This coupon has reached its redemption limit.')}
 }
 return {promotion:p,couponId:coupon?.id||null,couponCode:coupon?.code||null,discountCents:productDiscount,shippingDiscountCents:shippingDiscount,lineDiscounts,label:p!.name};
}

export async function calculatePromotion(tx:Tx,input:{code?:string;lines:DiscountLine[];subtotalCents:number;shippingCents:number;userId:string;lock?:boolean}):Promise<PromotionQuote>{
 if(input.code){const code=input.code.trim().toUpperCase();const coupon=await tx.coupon.findUnique({where:{code},include:{promotion:{include:promoInclude}}});if(!coupon)throw new HttpError(422,'That coupon code is not recognized.');return appliedPromotion(tx,coupon.promotion,coupon,input.lines,input.subtotalCents,input.shippingCents,input.userId,input.lock===true)}
 const candidates=await tx.promotion.findMany({where:{type:PromotionType.AUTOMATIC,status:{in:[PromotionStatus.ACTIVE,PromotionStatus.SCHEDULED]},OR:[{startsAt:null},{startsAt:{lte:new Date()}}],AND:[{OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]}]},include:promoInclude,orderBy:{createdAt:'asc'}});
 let best:PromotionQuote|null=null;for(const promo of candidates){try{const quote=await appliedPromotion(tx,promo,null,input.lines,input.subtotalCents,input.shippingCents,input.userId,false);if(!best||quote.discountCents+quote.shippingDiscountCents>best.discountCents+best.shippingDiscountCents)best=quote}catch{/* Ineligible automatic campaigns are simply not applied. */}}
  if(best&&input.lock){
    const promo=best.promotion!;
    await tx.$queryRaw(Prisma.sql`SELECT id FROM Promotion WHERE id = ${promo.id} FOR UPDATE`);
    const fresh=await tx.promotion.findUniqueOrThrow({where:{id:promo.id}});
    if(fresh.maximumRedemptions!==null&&fresh.usageCount>=fresh.maximumRedemptions)throw new HttpError(409,'This promotion has reached its redemption limit.');
    if(promo.maximumPerCustomer!==null){const used=await tx.couponRedemption.count({where:{promotionId:promo.id,customerId:input.userId,status:{in:[PromotionRedemptionStatus.RESERVED,PromotionRedemptionStatus.REDEEMED]}}});if(used>=promo.maximumPerCustomer)throw new HttpError(409,'You have already used this offer the maximum number of times.')}
    await tx.promotion.update({where:{id:promo.id},data:{usageCount:{increment:1}}});
  }
 return best||{promotion:null,couponId:null,couponCode:null,discountCents:0,shippingDiscountCents:0,lineDiscounts:input.lines.map(()=>0),label:null};
}

export async function recordPromotionRedemption(tx:Tx,orderId:string,userId:string,quote:PromotionQuote,status:PromotionRedemptionStatus){if(!quote.promotion)return;await tx.couponRedemption.create({data:{promotionId:quote.promotion.id,couponId:quote.couponId,customerId:userId,orderId,discountCents:quote.discountCents+quote.shippingDiscountCents,status,...(status===PromotionRedemptionStatus.REDEEMED?{redeemedAt:new Date()}:{})}})}
export async function completePromotionRedemption(tx:Tx,orderId:string){await tx.couponRedemption.updateMany({where:{orderId,status:PromotionRedemptionStatus.RESERVED},data:{status:PromotionRedemptionStatus.REDEEMED,redeemedAt:new Date()}})}
export async function reversePromotionRedemption(tx:Tx,orderId:string){const redemption=await tx.couponRedemption.findUnique({where:{orderId}});if(!redemption||redemption.status===PromotionRedemptionStatus.REVERSED)return;await tx.couponRedemption.update({where:{id:redemption.id},data:{status:PromotionRedemptionStatus.REVERSED,reversedAt:new Date()}});await tx.promotion.updateMany({where:{id:redemption.promotionId,usageCount:{gt:0}},data:{usageCount:{decrement:1}}});if(redemption.couponId)await tx.coupon.updateMany({where:{id:redemption.couponId,usesCount:{gt:0}},data:{usesCount:{decrement:1}}})}
