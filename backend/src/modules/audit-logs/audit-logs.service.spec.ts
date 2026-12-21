import { AuditLogsService } from './audit-logs.service.js';

const log = (id: bigint) => ({
  id,
  createdAt: new Date('2026-12-20T09:00:00Z'),
  actor: { id: 'super-1', fullName: 'Boss Mukasa', role: 'SUPER_ADMIN' },
  actorId: 'super-1',
  action: 'withdrawal.pay',
  entityType: 'withdrawal_request',
  entityId: 'w-1',
  before: { status: 'APPROVED' },
  after: { status: 'PAID' },
  ipAddress: null,
  deviceId: null,
  latitude: null,
  longitude: null,
});

describe('AuditLogsService.list', () => {
  const prisma = { auditLog: { findMany: vi.fn() } } as any;
  const service = new AuditLogsService(prisma);

  beforeEach(() => vi.clearAllMocks());

  it('pages newest first with the id as a string cursor', async () => {
    prisma.auditLog.findMany.mockResolvedValue([log(30n), log(29n), log(28n)]);
    const r = await service.list({ limit: 2 });

    expect(r.items.map((i) => i.id)).toEqual(['30', '29']);
    expect(r.nextCursor).toBe('29');
    expect(prisma.auditLog.findMany.mock.calls[0][0]).toMatchObject({
      orderBy: { id: 'desc' },
      take: 3,
    });
  });

  it('filters by action prefix, record, period and cursor', async () => {
    prisma.auditLog.findMany.mockResolvedValue([log(5n)]);
    const r = await service.list({
      limit: 50,
      action: 'withdrawal.',
      entityType: 'withdrawal_request',
      entityId: 'w-1',
      from: '2026-12-01T00:00:00Z',
      cursor: '9007199254740993',
    });

    expect(r.nextCursor).toBeNull();
    expect(prisma.auditLog.findMany.mock.calls[0][0].where).toEqual({
      actorId: undefined,
      action: { startsWith: 'withdrawal.' },
      entityType: 'withdrawal_request',
      entityId: 'w-1',
      createdAt: { gte: new Date('2026-12-01T00:00:00Z') },
      // Bigger than a JS number holds exactly.
      id: { lt: 9007199254740993n },
    });
  });

  it('matches a whole action exactly', async () => {
    prisma.auditLog.findMany.mockResolvedValue([]);
    await service.list({ limit: 50, action: 'user.suspend' });
    expect(prisma.auditLog.findMany.mock.calls[0][0].where.action).toBe(
      'user.suspend',
    );
  });
});
