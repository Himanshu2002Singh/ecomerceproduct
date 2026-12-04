import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().positive().default(5000),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  RAZORPAY_ENVIRONMENT: z.enum(['test','live']).default('test'),
  PAYMENT_CURRENCY: z.literal('INR').default('INR'),
  LOW_STOCK_THRESHOLD: z.coerce.number().int().nonnegative().default(10),
  INVENTORY_RESERVATION_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  RESEND_API_KEY: z.string().optional().default(''),
  ORDER_EMAIL_FROM: z.string().optional().default(''),
  AUTH_EMAIL_FROM: z.string().optional().default(''),
});

export const env = schema.parse(process.env);
if(env.RAZORPAY_ENVIRONMENT==='live'&&(!env.RAZORPAY_KEY_ID.startsWith('rzp_live_')||!env.RAZORPAY_KEY_SECRET))throw new Error('Live Razorpay mode requires explicitly configured live API credentials.');
if(env.RAZORPAY_ENVIRONMENT==='test'&&env.RAZORPAY_KEY_ID.startsWith('rzp_live_'))throw new Error('Live Razorpay credentials require RAZORPAY_ENVIRONMENT=live.');
