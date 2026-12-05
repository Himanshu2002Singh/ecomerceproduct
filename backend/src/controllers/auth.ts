import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../config/prisma.js';
import { setSessionCookie } from '../middleware/auth.js';
import { HttpError } from '../utils/http.js';
import { forgotPasswordSchema, loginSchema, registrationSchema, resetPasswordSchema } from '../validators/account.js';
import { isAuthEmailConfigured, sendPasswordResetEmail } from '../services/email.js';
import { readStoreSetting } from '../services/store-settings.js';

const genericRecoveryMessage = 'If an account matches that address, password recovery instructions will be sent when email delivery is available.';
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
const safeUser = (user: {id:string;email:string;fullName:string;roles:Array<{role:Role}>}) => ({ id:user.id,email:user.email,fullName:user.fullName,roles:user.roles.map(r=>r.role) });

export async function register(req: import('express').Request, res: import('express').Response) {
  const orderSettings=await readStoreSetting('orders');if(!orderSettings.customerRegistrationEnabled)throw new HttpError(403,'Customer registration is temporarily unavailable.');
  const input = registrationSchema.parse(req.body);
  const fullName = `${input.firstName} ${input.lastName}`.trim().slice(0,160);
  if (await prisma.user.findUnique({where:{email:input.email},select:{id:true}})) throw new HttpError(409,'An account with this email already exists. Sign in or reset your password.');
  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = await prisma.user.create({ data: {
    email: input.email, passwordHash, fullName, phone: input.phone, termsAcceptedAt: new Date(),
    roles: { create: { role: Role.CUSTOMER } }, cart: { create: {} }, wishlist: { create: {} },
  }, include: { roles: true } });
  const safe = safeUser(user);
  setSessionCookie(res, safe, input.rememberMe, user.sessionVersion); res.status(201).json({ user: safe });
}

export async function login(req: import('express').Request, res: import('express').Response) {
  const input = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: input.email }, include: { roles: true } });
  if (!user || !user.isActive || !(await bcrypt.compare(input.password, user.passwordHash))) throw new HttpError(401, 'Email or password is incorrect.');
  const safe = safeUser(user);
  setSessionCookie(res, safe, input.rememberMe, user.sessionVersion); res.json({ user: safe });
}

export async function adminLogin(req:import('express').Request,res:import('express').Response){
  const input=loginSchema.parse(req.body);const user=await prisma.user.findUnique({where:{email:input.email},include:{roles:true}});
  if(!user||!user.isActive||!user.roles.some(role=>role.role===Role.ADMIN)||!(await bcrypt.compare(input.password,user.passwordHash)))throw new HttpError(401,'Administrator email or password is incorrect.');
  const safe=safeUser(user);setSessionCookie(res,safe,input.rememberMe,user.sessionVersion);res.json({user:safe});
}

export async function forgotPassword(req: import('express').Request, res: import('express').Response) {
  const {email}=forgotPasswordSchema.parse(req.body);
  if(!isAuthEmailConfigured()) throw new HttpError(503,'Password recovery is unavailable right now. Please contact Fab Green Enterprises.');
  const user=await prisma.user.findUnique({where:{email},select:{id:true,email:true}});
  if(user){
    const raw=randomBytes(32).toString('base64url');const expiresAt=new Date(Date.now()+30*60*1000);
    await prisma.$transaction(async tx=>{
      await tx.passwordResetToken.updateMany({where:{userId:user.id,usedAt:null},data:{usedAt:new Date()}});
      await tx.passwordResetToken.create({data:{userId:user.id,tokenHash:tokenHash(raw),expiresAt}});
    });
    const resetUrl=new URL('/reset-password',process.env.FRONTEND_URL||'http://localhost:5173');resetUrl.searchParams.set('token',raw);
    try{await sendPasswordResetEmail(user.email,resetUrl.toString())}catch(error){
      console.error('Password recovery email delivery failed.',error instanceof Error?error.message:'Unknown provider error.');
      await prisma.passwordResetToken.updateMany({where:{tokenHash:tokenHash(raw),usedAt:null},data:{usedAt:new Date()}});
    }
  }
  res.json({message:genericRecoveryMessage});
}

export async function resetPassword(req: import('express').Request, res: import('express').Response) {
  const input=resetPasswordSchema.parse(req.body);
  const hash=tokenHash(input.token);const passwordHash=await bcrypt.hash(input.password,12);const now=new Date();
  await prisma.$transaction(async tx=>{
    const token=await tx.passwordResetToken.findUnique({where:{tokenHash:hash}});
    if(!token||token.usedAt||token.expiresAt<=now)throw new HttpError(400,'This password reset link is invalid or expired. Request a new one.');
    const claimed=await tx.passwordResetToken.updateMany({where:{id:token.id,usedAt:null,expiresAt:{gt:now}},data:{usedAt:now}});
    if(claimed.count!==1)throw new HttpError(400,'This password reset link is invalid or expired. Request a new one.');
    await tx.user.update({where:{id:token.userId},data:{passwordHash,sessionVersion:{increment:1}}});
    await tx.passwordResetToken.updateMany({where:{userId:token.userId,usedAt:null},data:{usedAt:now}});
  });
  res.json({message:'Password updated. Sign in with your new password.'});
}

export function logout(_req: import('express').Request, res: import('express').Response) {
  res.clearCookie('fge_session', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });
  res.status(204).end();
}

export function me(req: import('express').Request, res: import('express').Response) { res.json({ user: req.user }); }
