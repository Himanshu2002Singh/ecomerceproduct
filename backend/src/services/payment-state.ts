import { OrderStatus, PaymentStatus, Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { PAYMENT_GATEWAY, type GatewayPayment } from './payment-gateway.js';
import { confirmOrderReservations } from './inventory.js';
import { completePromotionRedemption } from './promotions.js';
import { reversePromotionRedemption } from './promotions.js';

type RazorpayPaymentEvent={id:string;order_id?:string|null;amount:number;currency:string;status?:string;method?:string;created_at?:number};
type RazorpayRefundEvent={id:string;payment_id:string;amount:number;currency:string;status:string;created_at?:number;notes?:Record<string,string>};
const jsonReference=(value:Record<string,unknown>):Prisma.InputJsonValue=>value as Prisma.InputJsonValue;

async function locatePayment(gatewayOrderId:string){return prisma.payment.findFirst({where:{gateway:PAYMENT_GATEWAY,OR:[{providerOrderId:gatewayOrderId},{transactions:{some:{gatewayOrderId}}}]},include:{order:true}})}

export async function applyCapturedPayment(paymentEvent:RazorpayPaymentEvent){
  if(!paymentEvent.order_id||paymentEvent.currency!==env.PAYMENT_CURRENCY||paymentEvent.status!=='captured')return false;
  const payment=await locatePayment(paymentEvent.order_id);if(!payment||payment.amountCents!==paymentEvent.amount||payment.currency!==paymentEvent.currency)return false;
  await prisma.$transaction(async tx=>{
    const current=await tx.payment.findUniqueOrThrow({where:{id:payment.id}});const order=await tx.order.findUniqueOrThrow({where:{id:payment.orderId}});
    if(current.status!==PaymentStatus.PAID&&current.status!==PaymentStatus.REFUNDED&&current.status!==PaymentStatus.PARTIALLY_REFUNDED){await tx.payment.update({where:{id:current.id},data:{providerPaymentId:paymentEvent.id,status:PaymentStatus.PAID,verifiedAt:new Date(),method:paymentEvent.method||current.method}});await tx.order.update({where:{id:order.id},data:{paymentStatus:PaymentStatus.PAID,...(order.status===OrderStatus.PENDING?{status:OrderStatus.CONFIRMED}:{})}});await confirmOrderReservations(tx,order.id,null);await completePromotionRedemption(tx,order.id);if(order.status===OrderStatus.PENDING)await tx.orderStatusHistory.create({data:{orderId:order.id,previousStatus:order.status,status:OrderStatus.CONFIRMED,note:'Razorpay payment captured and reserved inventory deducted',changedBy:null}})}
    const retryKey=`capture_${paymentEvent.id}`.slice(0,120);await tx.paymentTransaction.upsert({where:{gatewayPaymentId_type:{gatewayPaymentId:paymentEvent.id,type:'CAPTURED'}},create:{paymentId:current.id,gateway:PAYMENT_GATEWAY,type:'CAPTURED',status:'SUCCESS',amountCents:paymentEvent.amount,currency:paymentEvent.currency,gatewayOrderId:paymentEvent.order_id,gatewayPaymentId:paymentEvent.id,idempotencyKey:retryKey,responseReference:jsonReference({provider:'razorpay',paymentId:paymentEvent.id,orderId:paymentEvent.order_id})},update:{status:'SUCCESS',amountCents:paymentEvent.amount}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  return true;
}

export async function applyFailedPayment(paymentEvent:RazorpayPaymentEvent){
  if(!paymentEvent.order_id||paymentEvent.currency!==env.PAYMENT_CURRENCY)return false;
  const payment=await locatePayment(paymentEvent.order_id);if(!payment||payment.amountCents!==paymentEvent.amount||payment.currency!==paymentEvent.currency)return false;
  await prisma.$transaction(async tx=>{
    const current=await tx.payment.findUniqueOrThrow({where:{id:payment.id}});if(current.status!==PaymentStatus.PAID&&current.status!==PaymentStatus.REFUNDED&&current.status!==PaymentStatus.PARTIALLY_REFUNDED){await tx.payment.update({where:{id:current.id},data:{status:PaymentStatus.FAILED,method:paymentEvent.method||current.method}});await tx.order.updateMany({where:{id:payment.orderId,paymentStatus:{not:PaymentStatus.PAID}},data:{paymentStatus:PaymentStatus.FAILED}})}
    const retryKey=`failed_${paymentEvent.id}`.slice(0,120);await tx.paymentTransaction.upsert({where:{gatewayPaymentId_type:{gatewayPaymentId:paymentEvent.id,type:'FAILED'}},create:{paymentId:current.id,gateway:PAYMENT_GATEWAY,type:'FAILED',status:'FAILED',amountCents:paymentEvent.amount,currency:paymentEvent.currency,gatewayOrderId:paymentEvent.order_id,gatewayPaymentId:paymentEvent.id,idempotencyKey:retryKey,responseReference:jsonReference({provider:'razorpay',paymentId:paymentEvent.id,reason:'gateway_payment_failed'})},update:{status:'FAILED'}});
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  return true;
}

export async function applyRefundEvent(refundEvent:RazorpayRefundEvent,sourceEventId:string){
  const refund=await prisma.refundRecord.findFirst({where:{OR:[{gatewayRefundId:refundEvent.id},{id:refundEvent.notes?.fge_refund_id||'__missing__'}]},include:{payment:true}});
  if(!refund||refund.gatewayPaymentId!==refundEvent.payment_id||refund.amountCents!==refundEvent.amount||refund.currency!==refundEvent.currency)return false;
  const incomingStatus=refundEvent.status==='processed'?'PROCESSED':refundEvent.status==='failed'?'FAILED':'PENDING';
  await prisma.$transaction(async tx=>{
    const currentRefund=await tx.refundRecord.findUniqueOrThrow({where:{id:refund.id}});const status=currentRefund.status==='PROCESSED'?'PROCESSED':currentRefund.status==='FAILED'&&incomingStatus==='PENDING'?'FAILED':incomingStatus;
    await tx.refundRecord.update({where:{id:refund.id},data:{gatewayRefundId:refundEvent.id,status,processedAt:status==='PROCESSED'?(currentRefund.processedAt||new Date()):null}});
    await tx.paymentTransaction.upsert({where:{sourceEventId},create:{paymentId:refund.paymentId,gateway:PAYMENT_GATEWAY,type:status==='PROCESSED'?'REFUND_PROCESSED':status==='FAILED'?'REFUND_FAILED':'REFUND_PENDING',status,amountCents:refundEvent.amount,currency:refundEvent.currency,gatewayPaymentId:refundEvent.payment_id,gatewayRefundId:refundEvent.id,sourceEventId,responseReference:jsonReference({provider:'razorpay',refundId:refundEvent.id,paymentId:refundEvent.payment_id})},update:{status,type:status==='PROCESSED'?'REFUND_PROCESSED':status==='FAILED'?'REFUND_FAILED':'REFUND_PENDING'}});
    const rows=await tx.refundRecord.findMany({where:{paymentId:refund.paymentId,status:'PROCESSED'},select:{amountCents:true}});const refundedCents=rows.reduce((sum,row)=>sum+row.amountCents,0);const captures=await tx.paymentTransaction.findMany({where:{paymentId:refund.paymentId,type:'CAPTURED',status:'SUCCESS'},select:{amountCents:true}});const capturedCents=captures.reduce((sum,row)=>sum+row.amountCents,0);const paymentStatus=refundedCents>=capturedCents?PaymentStatus.REFUNDED:refundedCents>0?PaymentStatus.PARTIALLY_REFUNDED:PaymentStatus.PAID;
    await tx.payment.update({where:{id:refund.paymentId},data:{refundedCents,status:paymentStatus}});await tx.order.update({where:{id:refund.orderId},data:{paymentStatus}});if(paymentStatus===PaymentStatus.REFUNDED)await reversePromotionRedemption(tx,refund.orderId);
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  return true;
}

export async function recordAuthorization(paymentEvent:RazorpayPaymentEvent){
  if(!paymentEvent.order_id||paymentEvent.currency!==env.PAYMENT_CURRENCY)return false;const payment=await locatePayment(paymentEvent.order_id);if(!payment||payment.amountCents!==paymentEvent.amount)return false;
  await prisma.$transaction(async tx=>{const current=await tx.payment.findUniqueOrThrow({where:{id:payment.id}});if(current.status===PaymentStatus.PENDING)await tx.payment.update({where:{id:current.id},data:{status:PaymentStatus.AUTHORIZED,method:paymentEvent.method||current.method}});await tx.paymentTransaction.upsert({where:{gatewayPaymentId_type:{gatewayPaymentId:paymentEvent.id,type:'AUTHORIZED'}},create:{paymentId:current.id,gateway:PAYMENT_GATEWAY,type:'AUTHORIZED',status:'SUCCESS',amountCents:paymentEvent.amount,currency:paymentEvent.currency,gatewayOrderId:paymentEvent.order_id,gatewayPaymentId:paymentEvent.id,idempotencyKey:`auth_${paymentEvent.id}`.slice(0,120),responseReference:jsonReference({provider:'razorpay',paymentId:paymentEvent.id,orderId:paymentEvent.order_id})},update:{status:'SUCCESS'}})},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});return true;
}

export async function syncCapturedFromGateway(gatewayPayment:GatewayPayment){return applyCapturedPayment(gatewayPayment)}
