import assert from 'node:assert/strict';
import test from 'node:test';
import { loginSchema, profileSchema, registrationSchema, resetPasswordSchema } from '../../backend/dist/validators/account.js';

test('registration normalizes email and records required terms acceptance', () => {
  const parsed = registrationSchema.parse({ firstName:'  Mira ',lastName:'Shah',email:'MIRA@example.com',phone:'+91 98765 43210',password:'Garden!2026',acceptedTerms:true });
  assert.equal(parsed.email,'mira@example.com');
  assert.equal(parsed.firstName,'Mira');
  assert.equal(parsed.rememberMe,true);
});

test('registration rejects missing terms, invalid email, and short passwords', () => {
  assert.equal(registrationSchema.safeParse({firstName:'Mira',lastName:'Shah',email:'bad',phone:'123',password:'short',acceptedTerms:false}).success,false);
  assert.equal(registrationSchema.safeParse({firstName:'Mira',lastName:'Shah',email:'mira@example.com',phone:'--------',password:'Garden!2026',acceptedTerms:true}).success,false);
});

test('profile updates accept a customer name and phone without allowing an email field', () => {
  const parsed=profileSchema.parse({firstName:'Mira',lastName:'Shah',phone:'+91 98765 43210',email:'ignored@example.com'});
  assert.deepEqual(parsed,{firstName:'Mira',lastName:'Shah',phone:'+91 98765 43210'});
});

test('login remember-me is optional and defaults on', () => {
  assert.equal(loginSchema.parse({email:'mira@example.com',password:'Garden!2026'}).rememberMe,true);
  assert.equal(loginSchema.parse({email:'mira@example.com',password:'Garden!2026',rememberMe:false}).rememberMe,false);
});

test('password reset requires a bounded opaque token and a valid password', () => {
  assert.equal(resetPasswordSchema.safeParse({token:'short',password:'Garden!2026'}).success,false);
  assert.equal(resetPasswordSchema.safeParse({token:'a'.repeat(48),password:'Garden!2026'}).success,true);
});
