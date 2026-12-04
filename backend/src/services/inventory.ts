import { InventoryAlertCondition, InventoryAlertStatus, InventoryMovementType, InventoryReservationStatus, OrderStatus, PaymentStatus, Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { HttpError } from '../utils/http.js';
import { reversePromotionRedemption } from './promotions.js';

type Tx=Prisma.TransactionClient;
type InventoryWithProduct=Prisma.InventoryGetPayload<{include:{variant:{include:{product:true}}}}>
type StockLine={variantId:string;quantity:number;productName:string};

export const reservationExpiry=()=>new Date(Date.now()+env.INVENTORY_RESERVATION_MINUTES*60_000);
export const availableQuantity=(inventory:{quantity:number;reservedQuantity:number})=>Math.max(0,inventory.quantity-inventory.reservedQuantity);
export function stockStatus(inventory:{quantity:number;reservedQuantity:number;lowStockThreshold:number}){
  const available=availableQuantity(inventory);
  return available===0?'OUT_OF_STOCK':available<=inventory.lowStockThreshold?'LOW_STOCK':'IN_STOCK';
}

async function lockInventoryRows(tx:Tx,variantIds:string[]){
  const ids=[...new Set(variantIds)].sort();
  if(ids.length)await tx.$queryRaw(Prisma.sql`SELECT variantId FROM Inventory WHERE variantId IN (${Prisma.join(ids)}) ORDER BY variantId FOR UPDATE`);
  return ids;
}

async function inventoryWithProduct(tx:Tx,variantId:string):Promise<InventoryWithProduct>{
  const inventory=await tx.inventory.findUnique({where:{variantId},include:{variant:{include:{product:true}}}});
  if(!inventory)throw new HttpError(404,'Inventory record not found for this product pack.');
  return inventory;
}

async function movement(tx:Tx,inventory:InventoryWithProduct,input:{type:InventoryMovementType;quantityChange:number;previousQuantity:number;updatedQuantity:number;previousReservedQuantity:number;updatedReservedQuantity:number;reason:string;notes?:string|null;referenceType?:string|null;referenceId?:string|null;performedById?:string|null}){
  return tx.inventoryMovement.create({data:{inventoryId:inventory.id,type:input.type,productName:inventory.variant.product.name,sku:inventory.variant.sku,quantityChange:input.quantityChange,previousQuantity:input.previousQuantity,updatedQuantity:input.updatedQuantity,previousReservedQuantity:input.previousReservedQuantity,updatedReservedQuantity:input.updatedReservedQuantity,reason:input.reason,notes:input.notes||null,referenceType:input.referenceType||null,referenceId:input.referenceId||null,performedById:input.performedById||null}});
}

export async function syncInventoryAlerts(tx:Tx,variantId:string){
  const inventory=await inventoryWithProduct(tx,variantId);const available=availableQuantity(inventory);
  const conditions=[
    {condition:InventoryAlertCondition.OUT_OF_STOCK,active:available===0},
    {condition:InventoryAlertCondition.LOW_STOCK,active:available>0&&available<=inventory.lowStockThreshold},
  ];
  for(const {condition,active} of conditions){
    const current=await tx.inventoryAlert.findUnique({where:{variantId_condition:{variantId,condition}}});
    if(active){
      if(!current)await tx.inventoryAlert.create({data:{variantId,condition,status:InventoryAlertStatus.ACTIVE}});
      else if(current.status===InventoryAlertStatus.RESOLVED)await tx.inventoryAlert.update({where:{id:current.id},data:{status:InventoryAlertStatus.ACTIVE,acknowledgedAt:null,resolvedAt:null}});
    }else if(current&&current.status!==InventoryAlertStatus.RESOLVED){
      await tx.inventoryAlert.update({where:{id:current.id},data:{status:InventoryAlertStatus.RESOLVED,resolvedAt:new Date()}});
    }
  }
}

export async function reserveOrderInventory(tx:Tx,orderId:string,lines:StockLine[],expiresAt:Date|null,performedById:string){
  const variantIds=await lockInventoryRows(tx,lines.map(line=>line.variantId));
  for(const variantId of variantIds){
    const line=lines.find(item=>item.variantId===variantId)!;const inventory=await inventoryWithProduct(tx,variantId);const available=availableQuantity(inventory);
    if(line.quantity<1||available<line.quantity)throw new HttpError(409,available?`Only ${available} units of ${line.productName} are available.`:`${line.productName} is out of stock.`);
    const updated=await tx.inventory.update({where:{id:inventory.id},data:{reservedQuantity:{increment:line.quantity}}});
    await tx.inventoryReservation.create({data:{variantId,orderId,quantity:line.quantity,status:InventoryReservationStatus.ACTIVE,expiresAt}});
    await movement(tx,inventory,{type:InventoryMovementType.ORDER_RESERVATION,quantityChange:0,previousQuantity:inventory.quantity,updatedQuantity:updated.quantity,previousReservedQuantity:inventory.reservedQuantity,updatedReservedQuantity:updated.reservedQuantity,reason:'Order stock reserved',referenceType:'ORDER',referenceId:orderId,performedById});
    await syncInventoryAlerts(tx,variantId);
  }
}

export async function confirmOrderReservations(tx:Tx,orderId:string,performedById?:string|null){
  const reservations=await tx.inventoryReservation.findMany({where:{orderId,status:InventoryReservationStatus.ACTIVE},orderBy:{variantId:'asc'}});
  const variantIds=await lockInventoryRows(tx,reservations.map(item=>item.variantId));
  let confirmed=0;
  for(const variantId of variantIds){
    const reservation=reservations.find(item=>item.variantId===variantId)!;const inventory=await inventoryWithProduct(tx,variantId);
    if(inventory.quantity<reservation.quantity||inventory.reservedQuantity<reservation.quantity)throw new HttpError(409,'Reserved stock is inconsistent. Contact the store administrator before confirming this order.');
    const updated=await tx.inventory.update({where:{id:inventory.id},data:{quantity:{decrement:reservation.quantity},reservedQuantity:{decrement:reservation.quantity}}});
    await tx.inventoryReservation.update({where:{id:reservation.id},data:{status:InventoryReservationStatus.CONFIRMED,expiresAt:null}});
    await movement(tx,inventory,{type:InventoryMovementType.ORDER_DEDUCTION,quantityChange:-reservation.quantity,previousQuantity:inventory.quantity,updatedQuantity:updated.quantity,previousReservedQuantity:inventory.reservedQuantity,updatedReservedQuantity:updated.reservedQuantity,reason:'Reserved stock deducted after order confirmation',referenceType:'ORDER',referenceId:orderId,performedById});
    await syncInventoryAlerts(tx,variantId);confirmed+=1;
  }
  return confirmed;
}

export async function releaseOrderReservations(tx:Tx,orderId:string,options:{reason:string;performedById?:string|null;status?:'RELEASED'|'EXPIRED'|'CANCELLED';expired?:boolean}){
  const reservations=await tx.inventoryReservation.findMany({where:{orderId,status:options.expired?InventoryReservationStatus.ACTIVE:{in:[InventoryReservationStatus.ACTIVE,InventoryReservationStatus.CONFIRMED]}},orderBy:{variantId:'asc'}});
  const variantIds=await lockInventoryRows(tx,reservations.map(item=>item.variantId));
  for(const variantId of variantIds){
    const reservation=reservations.find(item=>item.variantId===variantId)!;const inventory=await inventoryWithProduct(tx,variantId);
    if(reservation.status===InventoryReservationStatus.ACTIVE){
      if(inventory.reservedQuantity<reservation.quantity)throw new HttpError(409,'Reserved stock is inconsistent. Contact the store administrator before cancelling this order.');
      const updated=await tx.inventory.update({where:{id:inventory.id},data:{reservedQuantity:{decrement:reservation.quantity}}});
      await tx.inventoryReservation.update({where:{id:reservation.id},data:{status:options.status||InventoryReservationStatus.RELEASED,expiresAt:null}});
      await movement(tx,inventory,{type:options.expired?InventoryMovementType.RESERVATION_EXPIRED:InventoryMovementType.ORDER_CANCELLATION_RELEASE,quantityChange:0,previousQuantity:inventory.quantity,updatedQuantity:updated.quantity,previousReservedQuantity:inventory.reservedQuantity,updatedReservedQuantity:updated.reservedQuantity,reason:options.reason,referenceType:'ORDER',referenceId:orderId,performedById:options.performedById});
      await syncInventoryAlerts(tx,variantId);
    }else{
      const updated=await tx.inventory.update({where:{id:inventory.id},data:{quantity:{increment:reservation.quantity}}});
      await tx.inventoryReservation.update({where:{id:reservation.id},data:{status:InventoryReservationStatus.CANCELLED,expiresAt:null}});
      await movement(tx,inventory,{type:InventoryMovementType.RETURN_RESTOCK,quantityChange:reservation.quantity,previousQuantity:inventory.quantity,updatedQuantity:updated.quantity,previousReservedQuantity:inventory.reservedQuantity,updatedReservedQuantity:updated.reservedQuantity,reason:options.reason,referenceType:'ORDER',referenceId:orderId,performedById:options.performedById});
      await syncInventoryAlerts(tx,variantId);
    }
  }
}

export async function expirePendingInventoryReservations(){
  await prisma.$transaction(async tx=>{
    const expired=await tx.inventoryReservation.findMany({where:{status:InventoryReservationStatus.ACTIVE,expiresAt:{lte:new Date()},order:{status:OrderStatus.PENDING,paymentStatus:{in:[PaymentStatus.PENDING,PaymentStatus.AUTHORIZED,PaymentStatus.FAILED]}}},distinct:['orderId'],select:{orderId:true},take:100});
    for(const {orderId} of expired){
      await tx.$queryRaw(Prisma.sql`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`);
      const order=await tx.order.findUnique({where:{id:orderId},include:{payment:true}});
      if(!order||order.status!==OrderStatus.PENDING||!([PaymentStatus.PENDING,PaymentStatus.AUTHORIZED,PaymentStatus.FAILED] as PaymentStatus[]).includes(order.paymentStatus))continue;
      await releaseOrderReservations(tx,orderId,{reason:'Payment reservation expired',status:InventoryReservationStatus.EXPIRED,expired:true});
      await reversePromotionRedemption(tx,orderId);
      await tx.order.update({where:{id:orderId},data:{status:OrderStatus.CANCELLED,paymentStatus:PaymentStatus.FAILED}});
      await tx.payment.updateMany({where:{orderId,status:{in:[PaymentStatus.PENDING,PaymentStatus.AUTHORIZED,PaymentStatus.FAILED]}},data:{status:PaymentStatus.FAILED}});
      await tx.orderStatusHistory.create({data:{orderId,previousStatus:order.status,status:OrderStatus.CANCELLED,note:'Payment window expired; reserved stock was released.',changedBy:null}});
    }
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
}

let sweeper:NodeJS.Timeout|undefined;
export function startInventoryReservationSweeper(){
  if(sweeper)return;
  void expirePendingInventoryReservations().catch(()=>undefined);
  sweeper=setInterval(()=>void expirePendingInventoryReservations().catch(()=>undefined),60_000);
  sweeper.unref();
}
