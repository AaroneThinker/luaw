// Gives a user a temporary password from the server's command line, for a
// Super Admin who has forgotten theirs (they can't reset it by SMS):
//
//   npm run user:reset-password -- <username>
//
// Prints the temporary password once. The user must choose their own at the
// next login; their sessions end and any lockout is lifted.
import { existsSync } from 'node:fs';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import * as bcrypt from 'bcrypt';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { newTemporaryPassword } from '../src/common/security/temporary-password.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const username = process.argv[2]?.trim().toLowerCase();
if (!username) {
  console.error('Usage: npm run user:reset-password -- <username>');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb(process.env.DATABASE_URL!),
});

async function main() {
  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true, role: true, status: true },
  });
  if (!user) {
    console.error(`No user "${username}".`);
    process.exitCode = 1;
    return;
  }

  const temporaryPassword = newTemporaryPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    await tx.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        action: 'user.reset_password_server',
        entityType: 'user',
        entityId: user.id,
        after: { via: 'npm run user:reset-password' },
      },
    });
  });

  console.log(`Temporary password for "${username}" (${user.role}):`);
  console.log(`  ${temporaryPassword}`);
  console.log('They must choose their own password when they next log in.');
  if (user.status !== 'ACTIVE') {
    console.log(`Note: the account is ${user.status} and can't log in yet.`);
  }
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
