import type { Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { verifyWebhookSignature } from '../services/payment-gateway.js';
import { applyCapturedPayment, applyFailedPayment, applyRefundEvent, recordAuthorization } from '../services/payment-state.js';
import { HttpError } from '../utils/http.js';

type WebhookRequest=Request & {rawBody?:Buffer};
type Payload=Record<string,unknown> & {event?:string;payload?:Record<string,{entity?:Record<string,unknown>}>};
const asString=(value:unknown)=>typeof value==='string'?value:null;
function paymentEntity(payload:Payload){return payload.payload?.payment?.entity as {id:string;order_id?:string|null;amount:number;currency:string;status?:string;method?:string;created_at?:number}|undefined}
function refundEntity(payload:Payload){return payload.payload?.refund?.entity as {id:string;payment_id:string;amount:number;currency:string;status:string;created_at?:number;notes?:Record<string,string>}|undefined}

export async function razorpayWebhook(req:Request,res:Response){
  const request=req as WebhookRequest;const signature=req.get('x-razorpay-signature')||'';const eventId=req.get('x-razorpay-event-id')||'';
  if(!env.RAZORPAY_WEBHOOK_SECRET)throw new HttpError(503,'Razorpay webhook verification is not configured.');
  if(!request.rawBody||!verifyWebhookSignature(request.rawBody,signature))throw new HttpError(400,'Webhook signature is invalid.');
  if(!eventId||eventId.length>191)throw new HttpError(400,'Webhook event identifier is missing or invalid.');
  let payload:Payload;try{payload=JSON.parse(request.rawBody.toString('utf8')) as Payload}catch{throw new HttpError(400,'Webhook payload is invalid.')}
  const eventType=asString(payload.event);if(!eventType)throw new HttpError(400,'Webhook event type is missing.');
  const payment=paymentEntity(payload);const refund=refundEntity(payload);
  let event;
  try{event=await prisma.webhookEvent.create({data:{eventId,eventType,processingStatus:'PROCESSING',gatewayOrderId:asString(payment?.order_id),gatewayPaymentId:asString(payment?.id)||asString(refund?.payment_id),gatewayRefundId:asString(refund?.id)}})}
  catch(error){
    if(!(typeof error==='object'&&error&&'code'in error&&error.code==='P2002'))throw error;
    event=await prisma.webhookEvent.findUnique({where:{eventId}});if(!event)throw error;
    if(event.processingStatus==='PROCESSED'){res.json({received:true,duplicate:true});return}
    if(event.processingStatus==='PROCESSING'){
      const staleBefore=new Date(Date.now()-60_000);const claimed=await prisma.webhookEvent.updateMany({where:{eventId,processingStatus:'PROCESSING',processingStartedAt:{lt:staleBefore}},data:{processingStartedAt:new Date(),lastError:null}});if(!claimed.count){res.json({received:true,duplicate:true});return}
    }else{const claimed=await prisma.webhookEvent.updateMany({where:{eventId,processingStatus:'FAILED'},data:{processingStatus:'PROCESSING',processingStartedAt:new Date(),lastError:null}});if(!claimed.count){res.json({received:true,duplicate:true});return}}
  }
  try{
    if(eventType==='payment.captured'&&payment)await applyCapturedPayment(payment);
    else if(eventType==='payment.authorized'&&payment)await recordAuthorization(payment);
    else if(eventType==='payment.failed'&&payment)await applyFailedPayment(payment);
    else if((eventType==='refund.created'||eventType==='refund.processed'||eventType==='refund.failed')&&refund)await applyRefundEvent(refund,eventId);
    await prisma.webhookEvent.update({where:{eventId},data:{processingStatus:'PROCESSED',processedAt:new Date(),lastError:null}});
    res.json({received:true});
  }catch(error){
    const message=error instanceof HttpError?error.message:'Gateway event processing failed.';
    await prisma.webhookEvent.update({where:{eventId},data:{processingStatus:'FAILED',lastError:message.slice(0,500)}});
    throw error;
  }
}
