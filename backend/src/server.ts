import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { startInventoryReservationSweeper } from './services/inventory.js';

const server=app.listen(env.PORT,()=>console.log(`FGE API listening on http://localhost:${env.PORT}`));
startInventoryReservationSweeper();
async function shutdown(){server.close(async()=>{await prisma.$disconnect();process.exit(0);});}
process.on('SIGINT',()=>void shutdown());process.on('SIGTERM',()=>void shutdown());
