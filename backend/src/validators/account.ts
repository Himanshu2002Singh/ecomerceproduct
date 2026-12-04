import { z } from 'zod';
import { emailSchema, passwordSchema } from './schemas.js';

const phoneSchema=z.string().trim().min(7).max(30).regex(/^\+?[0-9()\s.-]+$/,'Enter a valid mobile number.').refine(v=>v.replace(/\D/g,'').length>=7,'Enter a valid mobile number.');
export const registrationSchema=z.object({
  email:emailSchema,password:passwordSchema,firstName:z.string().trim().min(1).max(80),lastName:z.string().trim().min(1).max(80),
  phone:phoneSchema,acceptedTerms:z.literal(true),rememberMe:z.boolean().default(true),
}).refine(v=>`${v.firstName} ${v.lastName}`.length<=160,{path:['lastName'],message:'Your full name is too long.'});
export const loginSchema=z.object({email:emailSchema,password:passwordSchema,rememberMe:z.boolean().default(true)});
export const profileSchema=z.object({firstName:z.string().trim().min(1).max(80),lastName:z.string().trim().min(1).max(80),phone:phoneSchema}).refine(v=>`${v.firstName} ${v.lastName}`.length<=160,{path:['lastName'],message:'Your full name is too long.'});
export const forgotPasswordSchema=z.object({email:emailSchema});
export const resetPasswordSchema=z.object({token:z.string().min(30).max(200),password:passwordSchema});
