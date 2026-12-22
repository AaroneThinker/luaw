import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { StorageModule } from './common/storage/storage.module.js';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { validateEnv } from './config/env.validation.js';
import { AccountsModule } from './modules/accounts/accounts.module.js';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CashHandoversModule } from './modules/cash-handovers/cash-handovers.module.js';
import { CollectionsModule } from './modules/collections/collections.module.js';
import { CurrenciesModule } from './modules/currencies/currencies.module.js';
import { DevicesModule } from './modules/devices/devices.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { OtpModule } from './modules/otp/otp.module.js';
import { PinLoginModule } from './modules/pin-login/pin-login.module.js';
import { ReversalsModule } from './modules/reversals/reversals.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SaversModule } from './modules/savers/savers.module.js';
import { SyncModule } from './modules/sync/sync.module.js';
import { TransactionsModule } from './modules/transactions/transactions.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { WithdrawalsModule } from './modules/withdrawals/withdrawals.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { expiresIn: config.get('JWT_ACCESS_TTL', '15m') },
      }),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    // Timed jobs, e.g. sending the push and SMS outbox.
    ScheduleModule.forRoot(),
    StorageModule,
    PrismaModule,
    AuditLogsModule,
    TransactionsModule,

    // Feature modules, one per business area.
    HealthModule,
    AuthModule,
    UsersModule,
    SaversModule,
    CurrenciesModule,
    AccountsModule,
    CollectionsModule,
    CashHandoversModule,
    WithdrawalsModule,
    DevicesModule,
    SyncModule,
    NotificationsModule,
    OtpModule,
    PinLoginModule,
    ReversalsModule,
    ReportsModule,
  ],
  providers: [
    // Order matters: rate limit, then authenticate, then check the role.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
