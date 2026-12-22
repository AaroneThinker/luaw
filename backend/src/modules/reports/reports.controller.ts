import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  AgentRangeQueryDto,
  CollectionMapQueryDto,
  DateRangeQueryDto,
  ReconciliationQueryDto,
  SavingsTotalsQueryDto,
  StatementQueryDto,
} from './dto/report.dto.js';
import { ReportsService } from './reports.service.js';
import { StatementsService } from './statements.service.js';

/** PDFs take a moment to draw; this keeps one person from queueing many. */
const PDF_THROTTLE = { default: { limit: 20, ttl: 60_000 } };

const pdfFile = ({ file, filename }: { file: Buffer; filename: string }) =>
  new StreamableFile(file, {
    type: 'application/pdf',
    disposition: `attachment; filename="${filename}"`,
    length: file.length,
  });

/**
 * Reports for staff. Admins get their own figures (the cash they collected
 * and paid out, their end-of-day differences); the Super Admin gets
 * everyone's, or one Admin's with `agentId`.
 */
@ApiTags('reports')
@ApiBearerAuth()
@Roles('SUPER_ADMIN', 'ADMIN')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly statements: StatementsService,
  ) {}

  /** Super Admin: total savings, accounts and cash with Admins, per currency. */
  @Roles('SUPER_ADMIN')
  @Get('savings-totals')
  savingsTotals(@Query() query: SavingsTotalsQueryDto) {
    return this.reports.savingsTotals(query);
  }

  /** What is waiting for approval or review, with the oldest item's date. */
  @Get('pending-approvals')
  pendingApprovals(@CurrentUser() actor: AuthUser) {
    return this.reports.pendingApprovals(actor);
  }

  /** Collections and withdrawals paid out per currency and day. */
  @Get('activity')
  activity(@Query() query: AgentRangeQueryDto, @CurrentUser() actor: AuthUser) {
    return this.reports.activity(query, actor);
  }

  /** Super Admin: collections, payouts and cash in hand per Admin. */
  @Roles('SUPER_ADMIN')
  @Get('agents')
  agents(@Query() query: DateRangeQueryDto) {
    return this.reports.agents(query);
  }

  /** End-of-day shortages and overages, and flagged handovers. */
  @Get('reconciliation')
  reconciliation(
    @Query() query: ReconciliationQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.reports.reconciliation(query, actor);
  }

  /** Where collections were made, for a map. */
  @Get('collection-map')
  collectionMap(
    @Query() query: CollectionMapQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.reports.collectionMap(query, actor);
  }

  /** Any saver's monthly statement for one account. */
  @Get('accounts/:accountId/statement')
  statement(
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
    @Query() query: StatementQueryDto,
  ) {
    return this.statements.build(accountId, query.month);
  }

  /** The same statement as a PDF download. */
  @Throttle(PDF_THROTTLE)
  @ApiProduces('application/pdf')
  @Get('accounts/:accountId/statement/pdf')
  async statementPdf(
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
    @Query() query: StatementQueryDto,
  ) {
    return pdfFile(await this.statements.pdf(accountId, query.month));
  }
}

/**
 * A saver's own statements (mobile app and web saver portal). The owner
 * comes from the token: another person's account is "not found".
 */
@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports/me')
export class MyStatementsController {
  constructor(private readonly statements: StatementsService) {}

  /** Own monthly statement for one account. */
  @Get('accounts/:accountId/statement')
  statement(
    @CurrentUser() user: AuthUser,
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
    @Query() query: StatementQueryDto,
  ) {
    return this.statements.build(accountId, query.month, user.id);
  }

  /** Own monthly statement as a PDF download. */
  @Throttle(PDF_THROTTLE)
  @ApiProduces('application/pdf')
  @Get('accounts/:accountId/statement/pdf')
  async statementPdf(
    @CurrentUser() user: AuthUser,
    @Param('accountId', new ParseUUIDPipe()) accountId: string,
    @Query() query: StatementQueryDto,
  ) {
    return pdfFile(await this.statements.pdf(accountId, query.month, user.id));
  }
}
