import { OrderStatus, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { HttpError } from '../utils/http.js';
import { orderPlacementSchema, checkoutAddressSelectionSchema } from '../validators/schemas.js';
import { addressSnapshot, calculateCheckout } from '../services/checkout.js';
import type { DeliveryAddress } from '../services/checkout.js';
import { createGatewayOrder, fetchGatewayPayment, razorpayClient, verifyCheckoutSignature, PAYMENT_GATEWAY } from '../services/payment-gateway.js';
import { confirmOrderReservations, releaseOrderReservations, reservationExpiry, reserveOrderInventory } from '../services/inventory.js';

type OrderLike={id:string;orderNumber:string;status:OrderStatus;paymentStatus:PaymentStatus;paymentMethod:PaymentMethod;shippingMethod:string;subtotalCents:number;shippingCents:number;taxCents:number;discountCents:number;totalCents:number;createdAt:Date;customerName:string;customerEmail:string;customerPhone:string;shippingAddress:Prisma.JsonValue;billingAddress:Prisma.JsonValue|null;trackingNumber:string|null;carrier:string|null;items?:Array<{id:string;productName:string;variantLabel:string;sku:string;imageUrl:string|null;quantity:number;unitPriceCents:number;originalUnitPriceCents:number|null;discountCents:number;lineTotalCents:number}>;statusHistory?:Array<{id:string;previousStatus:OrderStatus|null;status:OrderStatus;note:string|null;createdAt:Date}>};
const orderView=(o:OrderLike)=>({id:o.id,order_number:o.orderNumber,status:o.status.toLowerCase(),payment_status:o.paymentStatus.toLowerCase(),payment_method:o.paymentMethod.toLowerCase(),shipping_method:o.shippingMethod,subtotal_cents:o.subtotalCents,shipping_cents:o.shippingCents,tax_cents:o.taxCents,discount_cents:o.discountCents,total_cents:o.totalCents,created_at:o.createdAt,customer_name:o.customerName,customer_email:o.customerEmail,customer_phone:o.customerPhone,shipping_address:o.shippingAddress,billing_address:o.billingAddress,tracking_number:o.trackingNumber,carrier:o.carrier,items:o.items?.map(i=>({id:i.id,product_name:i.productName,variant_label:i.variantLabel,sku:i.sku,image_url:i.imageUrl,quantity:i.quantity,unit_price_cents:i.unitPriceCents,original_unit_price_cents:i.originalUnitPriceCents,discount_cents:i.discountCents,line_total_cents:i.lineTotalCents})),order_status_history:o.statusHistory?.map(h=>({id:h.id,previous_status:h.previousStatus?.toLowerCase()||null,status:h.status.toLowerCase(),note:h.note,created_at:h.createdAt}))});

export async function getCart(req:import('express').Request,res:import('express').Response){const cart=await prisma.cart.findUnique({where:{userId:req.user!.id},include:{items:{include:{variant:{include:{product:{include:{images:{orderBy:{sortOrder:'asc'}}}},inventory:true}}}}}});res.json({items:(cart?.items||[]).map(i=>({variantId:i.variantId,quantity:i.quantity,productName:i.variant.product.name,packLabel:i.variant.packLabel,priceCents:i.variant.priceCents,available:i.variant.inventory?.quantity||0,imageUrl:i.variant.product.images[0]?.imageUrl||null}))});}
export async function updateCartItem(req:import('express').Request,res:import('express').Response){const {quantity}=z.object({quantity:z.number().int().min(1).max(50)}).parse(req.body);const variantId=z.string().min(1).parse(req.params.variantId);const variant=await prisma.productVariant.findFirst({where:{id:variantId,isActive:true,product:{status:'PUBLISHED'},inventory:{quantity:{gte:quantity}}}});if(!variant)throw new HttpError(409,'That packaging option is unavailable or out of stock.');const cart=await prisma.cart.upsert({where:{userId:req.user!.id},create:{userId:req.user!.id},update:{}});const item=await prisma.cartItem.upsert({where:{cartId_variantId:{cartId:cart.id,variantId}},create:{cartId:cart.id,variantId,quantity},update:{quantity}});res.json({item:{variantId:item.variantId,quantity:item.quantity}});}
export async function removeCartItem(req:import('express').Request,res:import('express').Response){const cart=await prisma.cart.findUnique({where:{userId:req.user!.id}});if(cart)await prisma.cartItem.deleteMany({where:{cartId:cart.id,variantId:z.string().min(1).parse(req.params.variantId)}});res.status(204).end();}
export async function getWishlist(req:import('express').Request,res:import('express').Response){const wish=await prisma.wishlist.findUnique({where:{userId:req.user!.id},include:{items:true}});res.json({productIds:wish?.items.map(i=>i.productId)||[]});}
export async function saveWishlist(req:import('express').Request,res:import('express').Response){const productId=z.string().min(1).parse(req.params.productId);const {saved}=z.object({saved:z.boolean()}).parse(req.body);const wishlist=await prisma.wishlist.upsert({where:{userId:req.user!.id},create:{userId:req.user!.id},update:{}});if(saved)await prisma.wishlistItem.upsert({where:{wishlistId_productId:{wishlistId:wishlist.id,productId}},create:{wishlistId:wishlist.id,productId},update:{}});else await prisma.wishlistItem.deleteMany({where:{wishlistId:wishlist.id,productId}});res.json({saved});}

function orderNumber(){return `FGE-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2,8).toUpperCase()}`;}
type CheckoutOrder=Prisma.OrderGetPayload<{include:{items:true;statusHistory:true}}>;


const checkoutAddressData=(a:DeliveryAddress)=>({fullName:a.fullName,phone:a.phone,addressLine1:a.addressLine1,addressLine2:a.addressLine2||null,city:a.city,state:a.state,postalCode:a.postalCode,country:a.country,addressType:a.addressType||'OTHER'});
function toCheckoutPayload(quote:Awaited<ReturnType<typeof calculateCheckout>>){
  return {address:addressSnapshot(quote.address),items:quote.lines.map(line=>({variant_id:line.variantId,product_id:line.productId,product_name:line.productName,product_slug:line.productSlug,variant_label:line.variantLabel,sku:line.sku,image_url:line.imageUrl,quantity:line.quantity,unit_price_cents:line.unitPriceCents,original_unit_price_cents:line.originalUnitPriceCents,product_discount_cents:line.discountCents,line_subtotal_cents:line.lineTotalCents})),summary:quote.summary,shippingMethods:quote.shippingMethods,paymentMethods:quote.paymentMethods,couponCode:quote.couponCode||null};
}
async function findIdempotentOrder(idempotencyKey:string,userId:string){const payment=await prisma.payment.findUnique({where:{idempotencyKey},include:{order:{include:{items:true,statusHistory:true}}}});if(payment&&payment.order.userId!==userId)throw new HttpError(409,'Checkout request key is already in use.');return payment}
function sendExistingOrder(existing:Awaited<ReturnType<typeof findIdempotentOrder>>,res:import('express').Response){if(!existing)return false;if(existing.order.status===OrderStatus.CANCELLED)throw new HttpError(409,'This checkout has expired. Start checkout again.');if(existing.order.paymentMethod==='COD'||existing.status===PaymentStatus.PAID||existing.status===PaymentStatus.PARTIALLY_REFUNDED||existing.status===PaymentStatus.REFUNDED){res.json({next:'confirmation',order:orderView(existing.order)});return true}if(existing.status===PaymentStatus.FAILED)throw new HttpError(409,'This payment attempt failed. Retry it from the order details page.');if(!existing.providerOrderId)throw new HttpError(409,'Your payment session is being prepared. Retry this checkout in a moment.');res.json({next:'razorpay',order:orderView(existing.order),checkout:{key:env.RAZORPAY_KEY_ID,order_id:existing.providerOrderId,amount:existing.amountCents,currency:existing.currency,name:'Fab Green Enterprises',description:existing.order.orderNumber}});return true}

export async function getCheckoutInitialize(req:import('express').Request,res:import('express').Response){
  res.setHeader('Cache-Control','private, no-store');
  const [addresses,cart]=await Promise.all([
    prisma.address.findMany({where:{userId:req.user!.id},orderBy:[{isDefault:'desc'},{createdAt:'desc'}]}),
    prisma.cart.findFirst({where:{userId:req.user!.id,status:'ACTIVE'},include:{items:{include:{variant:{include:{product:{include:{images:{orderBy:[{isPrimary:'desc'},{sortOrder:'asc'}]}}},inventory:true}}}}}}),
  ]);
  const items=(cart?.items||[]).map(i=>({variant_id:i.variantId,product_name:i.variant.product.name,variant_label:i.variant.packLabel,sku:i.variant.sku,quantity:i.quantity,unit_price_cents:i.variant.priceCents,available_quantity:Math.max(0,(i.variant.inventory?.quantity||0)-(i.variant.inventory?.reservedQuantity||0)),image_url:i.variant.product.images[0]?.imageUrl||null}));
  res.json({addresses:addresses.map(a=>({id:a.id,full_name:a.fullName,phone:a.phone,address_line_1:a.addressLine1,address_line_2:a.addressLine2,city:a.city,state:a.state,postal_code:a.postalCode,country:a.country,address_type:a.addressType.toLowerCase(),is_default:a.isDefault})),cart:{items,itemCount:items.reduce((n,i)=>n+i.quantity,0)},paymentMethods:env.RAZORPAY_KEY_ID&&env.RAZORPAY_KEY_SECRET?[{id:'RAZORPAY',label:'Online payment'}]:[],shippingMethods:[]});
}
export async function getCheckoutSummary(req:import('express').Request,res:import('express').Response){const input=checkoutAddressSelectionSchema.parse(req.body);const quote=await prisma.$transaction(tx=>calculateCheckout(tx,req.user!.id,input));res.setHeader('Cache-Control','private, no-store');res.json(toCheckoutPayload(quote))}
export async function getCheckoutShippingMethods(req:import('express').Request,res:import('express').Response){const input=checkoutAddressSelectionSchema.parse(req.body);const quote=await prisma.$transaction(tx=>calculateCheckout(tx,req.user!.id,input));res.json({shippingMethods:quote.shippingMethods})}
export async function getCheckoutPaymentMethods(req:import('express').Request,res:import('express').Response){const input=checkoutAddressSelectionSchema.parse(req.body);const quote=await prisma.$transaction(tx=>calculateCheckout(tx,req.user!.id,input));res.json({paymentMethods:quote.paymentMethods})}

async function restoreCartAfterGatewayFailure(orderId:string,userId:string,actorId:string){
  await prisma.$transaction(async tx=>{
    const order=await tx.order.findUnique({where:{id:orderId},include:{items:true}});if(!order)return;
    await releaseOrderReservations(tx,orderId,{reason:'Payment session could not be initialized; reserved stock was released',performedById:actorId,status:'CANCELLED'});
    const cart=await tx.cart.upsert({where:{userId},create:{userId,status:'ACTIVE'},update:{status:'ACTIVE'}});
    for(const item of order.items){if(!item.variantId)continue;const current=await tx.cartItem.findUnique({where:{cartId_variantId:{cartId:cart.id,variantId:item.variantId}}});await tx.cartItem.upsert({where:{cartId_variantId:{cartId:cart.id,variantId:item.variantId}},create:{cartId:cart.id,variantId:item.variantId,quantity:Math.min(50,item.quantity)},update:{quantity:Math.min(50,(current?.quantity||0)+item.quantity)}})}
    await tx.payment.update({where:{orderId},data:{status:PaymentStatus.FAILED}});
    await tx.order.update({where:{id:orderId},data:{status:OrderStatus.CANCELLED,paymentStatus:PaymentStatus.FAILED}});
    await tx.orderStatusHistory.create({data:{orderId,previousStatus:order.status,status:OrderStatus.CANCELLED,note:'Payment session could not be initialized; stock and cart were restored',changedBy:actorId}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}

export async function checkout(req:import('express').Request,res:import('express').Response){
  const input=orderPlacementSchema.parse(req.body);const userId=req.user!.id;const initial=await findIdempotentOrder(input.idempotencyKey,userId);
  if(sendExistingOrder(initial,res))return;
  let order:CheckoutOrder;
  try{
    order=await prisma.$transaction(async tx=>{
      const quote=await calculateCheckout(tx,userId,input,true);
      if(!quote.paymentMethods.some(method=>method.id===input.paymentMethod))throw new HttpError(422,'That payment method is not available for this destination.');
      if(input.paymentMethod==='RAZORPAY')razorpayClient();
      let delivery=quote.address;
      if(input.address&&!input.addressId&&input.saveAddress){if(input.address.isDefault)await tx.address.updateMany({where:{userId,isDefault:true},data:{isDefault:false}});delivery=await tx.address.create({data:{userId,...checkoutAddressData(input.address),isDefault:input.address.isDefault??false}})}
      const snapshot=addressSnapshot(delivery);const status=OrderStatus.PENDING;const total=quote.summary.totalCents;
      const created=await tx.order.create({data:{
        orderNumber:orderNumber(),userId,customerName:delivery.fullName,customerEmail:req.user!.email,customerPhone:delivery.phone,
        shippingAddress:snapshot as Prisma.InputJsonValue,billingAddress:snapshot as Prisma.InputJsonValue,
        status,paymentMethod:input.paymentMethod as PaymentMethod,shippingMethod:input.shippingMethod,paymentStatus:PaymentStatus.PENDING,
        subtotalCents:quote.summary.subtotalCents,shippingCents:quote.summary.shippingCents,taxCents:quote.summary.taxCents,discountCents:quote.summary.totalDiscountCents,totalCents:total,couponCode:quote.couponCode,
        items:{create:quote.lines.map(line=>({productId:line.productId,variantId:line.variantId,productName:line.productName,variantLabel:line.variantLabel,sku:line.sku,imageUrl:line.imageUrl,quantity:line.quantity,unitPriceCents:line.unitPriceCents,originalUnitPriceCents:line.originalUnitPriceCents,discountCents:line.discountCents,lineTotalCents:line.lineTotalCents}))},
        payment:{create:{gateway:input.paymentMethod==='COD'?'COD':PAYMENT_GATEWAY,idempotencyKey:input.idempotencyKey,amountCents:total,currency:env.PAYMENT_CURRENCY,method:input.paymentMethod,transactions:input.paymentMethod==='COD'?{create:{gateway:'COD',type:'COD_DUE',status:'PENDING',amountCents:total,currency:env.PAYMENT_CURRENCY}}:undefined}},
        statusHistory:{create:{previousStatus:null,status,note:'Order placed; awaiting payment or fulfilment',changedBy:userId}},
      },include:{items:true,statusHistory:true}});
      await reserveOrderInventory(tx,created.id,quote.lines.map(line=>({variantId:line.variantId,quantity:line.quantity,productName:line.productName})),input.paymentMethod==='COD'?null:reservationExpiry(),userId);
      const cart=await tx.cart.findUnique({where:{userId},select:{id:true}});if(cart)await tx.cartItem.deleteMany({where:{cartId:cart.id}});
      return created;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  }catch(error){
    if(typeof error==='object'&&error&&'code'in error&&error.code==='P2002'){const existing=await findIdempotentOrder(input.idempotencyKey,userId);if(existing){sendExistingOrder(existing,res);return}}
    throw error;
  }
  if(input.paymentMethod==='COD'){res.status(201).json({next:'confirmation',order:orderView(order)});return}
  let gatewayOrder;
  try{gatewayOrder=await createGatewayOrder(order.totalCents,order.orderNumber,{fge_order_id:order.id})}
  catch{await restoreCartAfterGatewayFailure(order.id,userId,userId);throw new HttpError(502,'Payment could not be started. No payment was taken; your cart and stock were restored. Please try again.')}
  await prisma.$transaction(async tx=>{await tx.payment.update({where:{orderId:order.id},data:{providerOrderId:gatewayOrder.id}});await tx.paymentTransaction.create({data:{paymentId:order.id? (await tx.payment.findUniqueOrThrow({where:{orderId:order.id},select:{id:true}})).id:'',gateway:PAYMENT_GATEWAY,type:'INITIATED',status:'PENDING',amountCents:order.totalCents,currency:env.PAYMENT_CURRENCY,gatewayOrderId:gatewayOrder.id,idempotencyKey:`init_${order.id}_${gatewayOrder.id}`.slice(0,120)}})});
  res.status(201).json({next:'razorpay',order:orderView(order),checkout:{key:env.RAZORPAY_KEY_ID,order_id:gatewayOrder.id,amount:gatewayOrder.amount,currency:gatewayOrder.currency,name:'Fab Green Enterprises',description:order.orderNumber,prefill:{name:order.customerName,email:order.customerEmail,contact:order.customerPhone}}});
}
export async function verifyPayment(req:import('express').Request,res:import('express').Response){
  const input=z.object({razorpay_order_id:z.string(),razorpay_payment_id:z.string(),razorpay_signature:z.string()}).parse(req.body);
  const payment=await prisma.payment.findUnique({where:{providerOrderId:input.razorpay_order_id},include:{order:true}});if(!payment||payment.order.userId!==req.user!.id)throw new HttpError(404,'Payment session not found.');
  if(!env.RAZORPAY_KEY_SECRET||!verifyCheckoutSignature(input.razorpay_order_id,input.razorpay_payment_id,input.razorpay_signature))throw new HttpError(400,'Payment signature is invalid.');
  const providerPayment=await fetchGatewayPayment(input.razorpay_payment_id);if(providerPayment.order_id!==input.razorpay_order_id||providerPayment.amount!==payment.amountCents||providerPayment.currency!==payment.currency||providerPayment.status!=='captured')throw new HttpError(409,'The provider has not confirmed a captured payment.');
  const order=await prisma.$transaction(async tx=>{const p=await tx.payment.findUniqueOrThrow({where:{id:payment.id}});const o=await tx.order.findUniqueOrThrow({where:{id:payment.orderId}});if(p.status!==PaymentStatus.PAID){await tx.payment.update({where:{id:p.id},data:{providerPaymentId:input.razorpay_payment_id,status:PaymentStatus.PAID,verifiedAt:new Date(),method:providerPayment.method||p.method}});await tx.order.update({where:{id:o.id},data:{paymentStatus:PaymentStatus.PAID,...(o.status===OrderStatus.PENDING?{status:OrderStatus.CONFIRMED}:{})}});await confirmOrderReservations(tx,o.id,req.user!.id);if(o.status===OrderStatus.PENDING)await tx.orderStatusHistory.create({data:{orderId:o.id,previousStatus:o.status,status:OrderStatus.CONFIRMED,note:'Razorpay payment verified; reserved inventory deducted',changedBy:req.user!.id}});}await tx.paymentTransaction.upsert({where:{idempotencyKey:`capture_${input.razorpay_payment_id}`.slice(0,120)},create:{paymentId:p.id,gateway:PAYMENT_GATEWAY,type:'CAPTURED',status:'SUCCESS',amountCents:providerPayment.amount,currency:providerPayment.currency,gatewayOrderId:input.razorpay_order_id,gatewayPaymentId:input.razorpay_payment_id,idempotencyKey:`capture_${input.razorpay_payment_id}`.slice(0,120)},update:{status:'SUCCESS'}});return tx.order.findUniqueOrThrow({where:{id:o.id},include:{items:true}});});res.json({verified:true,order:orderView(order),order_number:order.orderNumber,payment:{transaction_id:input.razorpay_payment_id,amount_cents:providerPayment.amount,currency:providerPayment.currency,status:'paid',paid_at:providerPayment.created_at?new Date(providerPayment.created_at*1000):new Date(),method:providerPayment.method||null}});
}

export async function listOrders(req:import('express').Request,res:import('express').Response){const rows=await prisma.order.findMany({where:{userId:req.user!.id},orderBy:{createdAt:'desc'},include:{items:true}});res.json({orders:rows.map(orderView)});}
export async function getOrder(req:import('express').Request,res:import('express').Response){const row=await prisma.order.findFirst({where:{id:z.string().min(1).parse(req.params.id),userId:req.user!.id},include:{items:true,statusHistory:{orderBy:{createdAt:'asc'}}}});if(!row)throw new HttpError(404,'Order not found.');res.json({order:orderView(row)});}
export async function getOrderTracking(req:import('express').Request,res:import('express').Response){const row=await prisma.order.findFirst({where:{id:z.string().min(1).parse(req.params.id),userId:req.user!.id},select:{id:true,orderNumber:true,status:true,trackingNumber:true,carrier:true,statusHistory:{orderBy:{createdAt:'asc'},select:{id:true,status:true,note:true,createdAt:true}}}});if(!row)throw new HttpError(404,'Order not found.');res.json({tracking:{order_number:row.orderNumber,status:row.status.toLowerCase(),tracking_number:row.trackingNumber,carrier:row.carrier,events:row.statusHistory.map(h=>({id:h.id,status:h.status.toLowerCase(),note:h.note,created_at:h.createdAt}))}});}
