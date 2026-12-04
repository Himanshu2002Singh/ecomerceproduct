import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { prisma } from '../config/prisma.js';

function hiddenPassword():Promise<string>{
  return new Promise((resolve,reject)=>{
    if(!stdin.isTTY||!stdin.setRawMode){reject(new Error('Run this command in an interactive terminal so the password can be entered without echo.'));return;}
    stdout.write('Admin password (10+ characters, hidden): ');stdin.setRawMode(true);stdin.resume();let value='';
    const done=(error?:Error)=>{stdin.setRawMode(false);stdin.pause();stdin.removeListener('data',onData);stdout.write('\n');if(error)reject(error);else resolve(value);};
    const onData=(chunk:Buffer)=>{for(const key of chunk.toString('utf8')){if(key==='\u0003'){done(new Error('Cancelled.'));return;}if(key==='\r'||key==='\n'){done();return;}if(key==='\u007f'||key==='\b'){value=value.slice(0,-1);continue;}if(key>=' '&&key<='~')value+=key;}};
    stdin.on('data',onData);
  });
}

async function main(){
  const rl=createInterface({input:stdin,output:stdout});const email=(await rl.question('Admin email: ')).trim().toLowerCase();rl.close();
  if(!/^\S+@\S+\.\S+$/.test(email))throw new Error('Enter a valid email address.');
  const password=await hiddenPassword();if(password.length<10)throw new Error('Password must be at least 10 characters.');
  const passwordHash=await bcrypt.hash(password,12);
  await prisma.$transaction(async tx=>{
    const user=await tx.user.upsert({where:{email},create:{email,passwordHash,fullName:'FGE Administrator',roles:{create:{role:Role.CUSTOMER}}},update:{passwordHash}});
    await tx.userRole.upsert({where:{userId_role:{userId:user.id,role:Role.ADMIN}},create:{userId:user.id,role:Role.ADMIN},update:{}});
    await tx.cart.upsert({where:{userId:user.id},create:{userId:user.id},update:{}});await tx.wishlist.upsert({where:{userId:user.id},create:{userId:user.id},update:{}});
  });
  console.log(`Administrator account ready for ${email}.`);
}
main().catch(error=>{console.error(error instanceof Error?error.message:'Admin setup failed.');process.exitCode=1}).finally(()=>prisma.$disconnect());
