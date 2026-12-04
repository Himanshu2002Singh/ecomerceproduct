import type { Prisma } from '@prisma/client';

export function logAdminActivity(tx:Prisma.TransactionClient,input:{adminId:string;action:string;targetType:string;targetId?:string|null;description:string}){
  return tx.adminActivityLog.create({data:{adminId:input.adminId,action:input.action,targetType:input.targetType,targetId:input.targetId||null,description:input.description.slice(0,500)}});
}
