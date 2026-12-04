import { InventoryReservationStatus, OrderStatus, PaymentStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { HttpError } from '../utils/http.js';
import { applyCapturedPayment } from '../services/payment-state.js';
import { createGatewayOrder, createGatewayRefund, fetchGatewayOrderPayments, fetchGatewayRefund, PAYMENT_GATEWAY, razorpayClient } from '../services/payment-gateway.js';
import { logAdminActivity } from '../services/admin-audit.js';
import { confirmOrderReservations, expirePendingInventoryReservations, reservationExpiry } from '../services/inventory.js';
import { reversePromotionRedemption } from '../services/promotions.js';

const idSchema=z.string().trim().min(1).max(191);
const placement=(order:{id:string;orderNumber:string;totalCents:number;customerName:string;customerEmail:string;customerPhone:string},gatewayOrderId:string)=>({key:env.RAZORPAY_KEY_ID,order_id:gatewayOrderId,amount:order.totalCents,currency:env.PAYMENT_CURRENCY,name:'Fab Green Enterprises',description:order.orderNumber,prefill:{name:order.customerName,email:order.customerEmail,contact:order.customerPhone}});
const refundView=(refund:{id:string;gatewayRefundId:string|null;gatewayPaymentId:string;amountCents:number;currency:string;reason:string;status:string;createdAt:Date;processedAt:Date|null})=>({id:refund.id,gateway_refund_id:refund.gatewayRefundId,gateway_payment_id:refund.gatewayPaymentId,amount_cents:refund.amountCents,currency:refund.currency,reason:refund.reason,status:refund.status.toLowerCase(),created_at:refund.createdAt,processed_at:refund.processedAt});

export async function getPaymentStatus(req:Request,res:Response){
  const orderId=idSchema.parse(req.params.orderId);
  let order=await prisma.order.findFirst({where:{id:orderId,userId:req.user!.id},include:{payment:{include:{transactions:{orderBy:{createdAt:'desc'}},refunds:{orderBy:{createdAt:'desc'}}}}}});
  if(!order)throw new HttpError(404,'Order not found.');
  if(order.payment?.gateway===PAYMENT_GATEWAY&&order.payment.providerOrderId&&(order.payment.status===PaymentStatus.PENDING||order.payment.status===PaymentStatus.AUTHORIZED||order.payment.status===PaymentStatus.FAILED)){
    try{const response=await fetchGatewayOrderPayments(order.payment.providerOrderId);const captured=response.items.find(item=>item.status==='captured');if(captured)await applyCapturedPayment({...captured,amount:Number(captured.amount)})}catch{/* Keep the last durable state visible when Razorpay is temporarily unavailable. */}
    order=await prisma.order.findFirst({where:{id:orderId,userId:req.user!.id},include:{payment:{include:{transactions:{orderBy:{createdAt:'desc'}},refunds:{orderBy:{createdAt:'desc'}}}}}});
    if(!order)throw new HttpError(404,'Order not found.');
  }
  const payment=order.payment;
  res.setHeader('Cache-Control','private, no-store');
  res.json({order:{id:order.id,order_number:order.orderNumber,status:order.status.toLowerCase(),payment_status:order.paymentStatus.toLowerCase(),total_cents:order.totalCents},payment:payment?{id:payment.id,gateway:payment.gateway.toLowerCase(),status:payment.status.toLowerCase(),amount_cents:payment.amountCents,currency:payment.currency,method:payment.method?.toLowerCase()||null,transaction_id:payment.providerPaymentId,paid_at:payment.verifiedAt,refunded_cents:payment.refundedCents,transactions:payment.transactions.map(t=>({id:t.id,type:t.type.toLowerCase(),status:t.status.toLowerCase(),amount_cents:t.amountCents,currency:t.currency,gateway_order_id:t.gatewayOrderId,gateway_payment_id:t.gatewayPaymentId,gateway_refund_id:t.gatewayRefundId,created_at:t.createdAt})),refunds:payment.refunds.map(refundView)}:null,can_retry:Boolean(payment?.gateway===PAYMENT_GATEWAY&&payment.status!==PaymentStatus.PAID&&payment.status!==PaymentStatus.REFUNDED&&payment.status!==PaymentStatus.PARTIALLY_REFUNDED&&order.status!==OrderStatus.CANCELLED)});
}

export async function retryPayment(req:Request,res:Response){
  await expirePendingInventoryReservations();
  const orderId=idSchema.parse(req.params.orderId);const {idempotencyKey}=z.object({idempotencyKey:z.string().trim().min(12).max(120)}).strict().parse(req.body);
  const order=await prisma.order.findFirst({where:{id:orderId,userId:req.user!.id},include:{payment:true}});
  if(!order||!order.payment)throw new HttpError(404,'Payment order not found.');
  const payment=order.payment;
  if(order.paymentMethod!=='RAZORPAY'||payment.gateway!==PAYMENT_GATEWAY)throw new HttpError(409,'This order does not use an online payment gateway.');
  if(order.status===OrderStatus.CANCELLED||payment.status===PaymentStatus.PAID||payment.status===PaymentStatus.PARTIALLY_REFUNDED||payment.status===PaymentStatus.REFUNDED)throw new HttpError(409,'This payment cannot be retried.');
  const oldAttempt=await prisma.paymentTransaction.findUnique({where:{idempotencyKey}});
  if(oldAttempt?.paymentId===payment.id&&oldAttempt.gatewayOrderId){res.json({next:'razorpay',order:{id:order.id,order_number:order.orderNumber},checkout:placement(order,oldAttempt.gatewayOrderId)});return}
  razorpayClient();
  if(payment.providerOrderId){try{const existing=await fetchGatewayOrderPayments(payment.providerOrderId);const captured=existing.items.find(item=>item.status==='captured');if(captured){await applyCapturedPayment({...captured,amount:Number(captured.amount)});res.status(409).json({error:'A payment has already been captured. Refresh the order payment status.'});return}}catch(error){if(error instanceof HttpError)throw error}}
  const attempts=await prisma.paymentTransaction.count({where:{paymentId:payment.id,type:{in:['INITIATED','RETRY_INITIATED']}}});
  const gatewayOrder=await createGatewayOrder(payment.amountCents,`${order.orderNumber}-R${attempts+1}`.slice(0,40),{fge_order_id:order.id,fge_payment_retry:String(attempts+1)});
  try{await prisma.$transaction(async tx=>{await tx.payment.update({where:{id:payment.id},data:{providerOrderId:gatewayOrder.id,status:PaymentStatus.PENDING,verifiedAt:null}});await tx.inventoryReservation.updateMany({where:{orderId:order.id,status:InventoryReservationStatus.ACTIVE},data:{expiresAt:reservationExpiry()}});await tx.paymentTransaction.create({data:{paymentId:payment.id,gateway:PAYMENT_GATEWAY,type:'RETRY_INITIATED',status:'PENDING',amountCents:payment.amountCents,currency:payment.currency,gatewayOrderId:gatewayOrder.id,idempotencyKey}})},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable})}
  catch(error){if(typeof error==='object'&&error&&'code'in error&&error.code==='P2002'){const existing=await prisma.paymentTransaction.findUnique({where:{idempotencyKey}});if(existing?.paymentId===payment.id&&existing.gatewayOrderId){res.json({next:'razorpay',order:{id:order.id,order_number:order.orderNumber},checkout:placement(order,existing.gatewayOrderId)});return}}throw error}
  res.status(201).json({next:'razorpay',order:{id:order.id,order_number:order.orderNumber},checkout:placement(order,gatewayOrder.id)});
}

export async function adminPayments(req:Request,res:Response){
  const query=z.object({status:z.nativeEnum(PaymentStatus).optional(),limit:z.coerce.number().int().min(1).max(200).default(100)}).parse(req.query);
  const payments=await prisma.payment.findMany({where:query.status?{status:query.status}:undefined,include:{order:{include:{user:{select:{id:true,email:true,fullName:true}}}},transactions:{orderBy:{createdAt:'desc'}},refunds:{orderBy:{createdAt:'desc'}}},orderBy:{createdAt:'desc'},take:query.limit});
  res.json({payments});
}

export async function adminPaymentDetail(req:Request,res:Response){
  const id=idSchema.parse(req.params.id);const payment=await prisma.payment.findUnique({where:{id},include:{order:{include:{user:{select:{id:true,email:true,fullName:true}}}},transactions:{orderBy:{createdAt:'desc'}},refunds:{orderBy:{createdAt:'desc'}}}});
  if(!payment)throw new HttpError(404,'Payment not found.');res.json({payment});
}

export async function markCodCollected(req:Request,res:Response){
  const paymentId=idSchema.parse(req.params.id);const {idempotencyKey}=z.object({idempotencyKey:z.string().trim().min(12).max(120)}).strict().parse(req.body);
  const result=await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM Payment WHERE id = ${paymentId} FOR UPDATE`);
    const payment=await tx.payment.findUnique({where:{id:paymentId},include:{order:true}});if(!payment)throw new HttpError(404,'Payment not found.');
    if(payment.gateway!=='COD'||payment.order.paymentMethod!=='COD')throw new HttpError(409,'Only cash-on-delivery payments can be collected here.');
    const existing=await tx.paymentTransaction.findUnique({where:{idempotencyKey}});if(existing?.paymentId===payment.id)return payment;
    if(payment.status===PaymentStatus.PAID)throw new HttpError(409,'COD has already been recorded as collected.');if(payment.status!==PaymentStatus.PENDING)throw new HttpError(409,'This COD payment cannot be collected.');
    await confirmOrderReservations(tx,payment.orderId,req.user!.id);await tx.payment.update({where:{id:payment.id},data:{status:PaymentStatus.PAID,verifiedAt:new Date()}});await tx.order.update({where:{id:payment.orderId},data:{paymentStatus:PaymentStatus.PAID}});
    await tx.paymentTransaction.create({data:{paymentId:payment.id,gateway:'COD',type:'COD_COLLECTED',status:'SUCCESS',amountCents:payment.amountCents,currency:payment.currency,idempotencyKey}});
    await logAdminActivity(tx,{adminId:req.user!.id,action:'COD_COLLECTED',targetType:'PAYMENT',targetId:payment.id,description:`Recorded COD collection for order ${payment.order.orderNumber}.`});
    return payment;
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  res.json({collected:true,paymentId:result.id,status:'paid'});
}

export async function createAdminRefund(req:Request,res:Response){
  const paymentId=idSchema.parse(req.params.id);const input=z.object({gatewayPaymentId:z.string().trim().min(5).max(120),amountCents:z.number().int().positive().optional(),reason:z.string().trim().min(3).max(500),idempotencyKey:z.string().trim().min(12).max(110)}).strict().parse(req.body);
  const prior=await prisma.refundRecord.findUnique({where:{idempotencyKey:input.idempotencyKey}});if(prior){if(prior.paymentId!==paymentId)throw new HttpError(409,'Refund request key is already in use.');res.json({refund:refundView(prior)});return}
  const reservation=await prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT id FROM Payment WHERE id = ${paymentId} FOR UPDATE`);
    const payment=await tx.payment.findUnique({where:{id:paymentId},include:{order:true}});if(!payment)throw new HttpError(404,'Payment not found.');if(payment.gateway!==PAYMENT_GATEWAY||payment.order.paymentMethod!=='RAZORPAY')throw new HttpError(409,'Only Razorpay payments can be refunded through this endpoint.');
    const capture=await tx.paymentTransaction.findFirst({where:{paymentId,gatewayPaymentId:input.gatewayPaymentId,type:'CAPTURED',status:'SUCCESS'}});if(!capture)throw new HttpError(404,'Captured gateway transaction not found.');
    const refundableRows=await tx.paymentTransaction.findMany({where:{paymentId,gatewayPaymentId:input.gatewayPaymentId,type:'CAPTURED',status:'SUCCESS'},select:{amountCents:true}});const captured=refundableRows.reduce((sum,row)=>sum+row.amountCents,0);
    const reserved=await tx.refundRecord.aggregate({where:{paymentId,gatewayPaymentId:input.gatewayPaymentId,status:{in:['PENDING','PROCESSED']}},_sum:{amountCents:true}});const remaining=captured-(reserved._sum.amountCents||0);const amount=input.amountCents??remaining;if(amount<1||amount>remaining)throw new HttpError(409,`Refund exceeds the remaining refundable amount (${remaining} paise).`);
    const record=await tx.refundRecord.create({data:{paymentId,orderId:payment.orderId,gatewayPaymentId:input.gatewayPaymentId,amountCents:amount,currency:payment.currency,reason:input.reason,status:'PENDING',idempotencyKey:input.idempotencyKey}});
    await tx.paymentTransaction.create({data:{paymentId,gateway:PAYMENT_GATEWAY,type:'REFUND_INITIATED',status:'PENDING',amountCents:amount,currency:payment.currency,gatewayPaymentId:input.gatewayPaymentId,idempotencyKey:`refund_${input.idempotencyKey}`.slice(0,120)}});
    await logAdminActivity(tx,{adminId:req.user!.id,action:'REFUND_INITIATED',targetType:'PAYMENT',targetId:payment.id,description:`Initiated a ${amount}-paise refund for order ${payment.order.orderNumber}.`});
    return {record,payment};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  try{
    const gatewayRefund=await createGatewayRefund(input.gatewayPaymentId,reservation.record.amountCents,`FGE-${reservation.record.id}`.slice(0,40),{fge_refund_id:reservation.record.id,fge_order_id:reservation.record.orderId});
    const verified=await fetchGatewayRefund(input.gatewayPaymentId,gatewayRefund.id);
    const refund=await prisma.$transaction(async tx=>{
      const current=await tx.refundRecord.findUniqueOrThrow({where:{id:reservation.record.id}});const incoming=verified.status.toUpperCase();const status=current.status==='PROCESSED'?'PROCESSED':current.status==='FAILED'&&incoming==='PENDING'?'FAILED':incoming;const updated=await tx.refundRecord.update({where:{id:reservation.record.id},data:{gatewayRefundId:verified.id,status,processedAt:status==='PROCESSED'?(current.processedAt||new Date(verified.created_at*1000)):null}});
      await tx.paymentTransaction.updateMany({where:{paymentId, idempotencyKey:`refund_${input.idempotencyKey}`.slice(0,120)},data:{status,type:status==='PROCESSED'?'REFUND_PROCESSED':status==='FAILED'?'REFUND_FAILED':'REFUND_PENDING',gatewayRefundId:verified.id}});
      if(status==='PROCESSED'){const refunds=await tx.refundRecord.findMany({where:{paymentId,status:'PROCESSED'},select:{amountCents:true}});const refundedCents=refunds.reduce((sum,row)=>sum+row.amountCents,0);const captures=await tx.paymentTransaction.findMany({where:{paymentId,type:'CAPTURED',status:'SUCCESS'},select:{amountCents:true}});const capturedCents=captures.reduce((sum,row)=>sum+row.amountCents,0);const paymentStatus=refundedCents>=capturedCents?PaymentStatus.REFUNDED:PaymentStatus.PARTIALLY_REFUNDED;await tx.payment.update({where:{id:paymentId},data:{refundedCents,status:paymentStatus}});await tx.order.update({where:{id:reservation.payment.orderId},data:{paymentStatus}});if(paymentStatus===PaymentStatus.REFUNDED)await reversePromotionRedemption(tx,reservation.payment.orderId)}
      return updated;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    res.status(201).json({refund:refundView(refund)});
  }catch(error){
    // Preserve pending when the gateway response is ambiguous; a retry must not create a second refund.
    if(error instanceof HttpError)throw error;
    res.status(202).json({refund:refundView(reservation.record),message:'Refund was submitted and is awaiting verified gateway status.'});
  }
}
