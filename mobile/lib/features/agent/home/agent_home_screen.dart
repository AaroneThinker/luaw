import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/auth/models.dart';
import '../../../core/auth/session.dart';
import '../../../core/location/location.dart';
import '../../../core/storage/local_db.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/money.dart';
import '../../saver/saver_api.dart' show unreadCountProvider;
import '../collections/collections_repo.dart';
import '../collections/field_sync.dart';
import '../registrations/register_saver_screen.dart' show registrationStatus;
import '../registrations/registrations_repo.dart';

/// The field Admin's home: today's collections and registrations, what is
/// waiting to be sent, and the button to record the next collection.
class AgentHomeScreen extends ConsumerStatefulWidget {
  const AgentHomeScreen({super.key});

  @override
  ConsumerState<AgentHomeScreen> createState() => _AgentHomeScreenState();
}

class _AgentHomeScreenState extends ConsumerState<AgentHomeScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(() {
      final sync = ref.read(fieldSyncProvider.notifier);
      sync.startTimer();
      sync.refresh();
    });
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final name = session is SignedIn ? session.me.firstName : '';
    final today = ref.watch(todaysCollectionsProvider);
    final currencies = ref.watch(currenciesProvider).value ?? const {};
    final sync = ref.watch(fieldSyncProvider);
    final rows = today.value ?? const <LocalCollection>[];
    final waiting = rows
        .where((c) => c.state == CollectionState.waiting)
        .length;
    final registrations =
        ref.watch(recentRegistrationsProvider).value ??
        const <LocalRegistration>[];
    final registrationsWaiting = registrations
        .where((r) => r.state == RegistrationState.waiting)
        .length;
    final unread = ref.watch(unreadCountProvider).value ?? 0;

    return Scaffold(
      appBar: AppBar(
        title: const Text('LUAW Field'),
        actions: [
          IconButton(
            tooltip: unread > 0 ? 'Messages, $unread unread' : 'Messages',
            icon: unread > 0
                ? Badge(
                    label: Text('$unread'),
                    child: const Icon(Icons.notifications_outlined),
                  )
                : const Icon(Icons.notifications_outlined),
            onPressed: () => context.go('/agent/messages'),
          ),
          IconButton(
            tooltip: 'Cash in hand',
            icon: const Icon(Icons.account_balance_wallet_outlined),
            onPressed: () => context.go('/agent/cash'),
          ),
          IconButton(
            tooltip: 'Sign out',
            icon: const Icon(Icons.logout),
            onPressed: () => ref.read(sessionProvider.notifier).signOut(),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.go('/agent/collect'),
        icon: const Icon(Icons.add),
        label: const Text('New collection'),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.read(fieldSyncProvider.notifier).refresh(),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
          children: [
            Text(
              'Hello, $name',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 12),
            _SaverListStatus(sync: sync),
            if (waiting > 0 || registrationsWaiting > 0) ...[
              const SizedBox(height: 12),
              _WaitingBanner(
                collections: waiting,
                registrations: registrationsWaiting,
                busy: sync.busy,
              ),
            ],
            const SizedBox(height: 16),
            _Totals(
              rows: rows,
              currencies: currencies,
              now: ref.watch(clockProvider)(),
            ),
            Card(
              child: ListTile(
                leading: const Icon(Icons.person_add_alt_outlined),
                title: const Text('Register a saver'),
                subtitle: const Text('Works without signal'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.go('/agent/register'),
              ),
            ),
            Card(
              child: ListTile(
                leading: const Icon(Icons.account_balance_wallet_outlined),
                title: const Text('Cash in hand'),
                subtitle: const Text('Hand over cash · End of day'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.go('/agent/cash'),
              ),
            ),
            if (registrations.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text('New savers', style: Theme.of(context).textTheme.titleSmall),
              for (final r in registrations) _RegistrationTile(r),
              const SizedBox(height: 8),
              Text(
                'Collections',
                style: Theme.of(context).textTheme.titleSmall,
              ),
            ],
            const SizedBox(height: 8),
            if (today.isLoading && rows.isEmpty)
              const Center(child: CircularProgressIndicator())
            else if (rows.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 32),
                child: Text(
                  'No collections yet today. Tap New collection to record '
                  'cash from a saver.',
                  textAlign: TextAlign.center,
                ),
              )
            else
              for (final c in rows) _CollectionTile(c),
          ],
        ),
      ),
    );
  }
}

class _SaverListStatus extends ConsumerWidget {
  const _SaverListStatus({required this.sync});

  final FieldSyncState sync;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final now = ref.watch(clockProvider)();
    final String text;
    if (sync.busy) {
      text = 'Updating the saver list…';
    } else if (sync.lastUpdated == null) {
      text = sync.problem == null
          ? 'The saver list is not on this phone yet.'
          : 'The saver list is not on this phone yet. ${sync.problem}';
    } else {
      final count = formatNumber(sync.saverCount);
      final when = timeAgo(sync.lastUpdated!, now);
      text = sync.problem == null
          ? '$count savers on this phone · updated $when'
          : '$count savers on this phone · updated $when. '
                "Couldn't update now: ${sync.problem}";
    }
    return Row(
      children: [
        Icon(
          sync.problem == null ? Icons.people_outline : Icons.cloud_off,
          size: 20,
          color: theme.colorScheme.onSurfaceVariant,
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ),
      ],
    );
  }
}

class _WaitingBanner extends ConsumerWidget {
  const _WaitingBanner({
    required this.collections,
    required this.registrations,
    required this.busy,
  });

  final int collections;
  final int registrations;
  final bool busy;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      color: scheme.tertiaryContainer,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
        child: Row(
          children: [
            Icon(
              Icons.cloud_upload_outlined,
              color: scheme.onTertiaryContainer,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                waitingText(collections, registrations),
                style: TextStyle(color: scheme.onTertiaryContainer),
              ),
            ),
            TextButton(
              onPressed: busy
                  ? null
                  : () => ref.read(fieldSyncProvider.notifier).refresh(),
              child: Text(busy ? 'Sending…' : 'Send now'),
            ),
          ],
        ),
      ),
    );
  }
}

/// Cash collected today per currency: everything not refused, sent or not.
class _Totals extends StatelessWidget {
  const _Totals({
    required this.rows,
    required this.currencies,
    required this.now,
  });

  final List<LocalCollection> rows;
  final Map<String, LocalCurrency> currencies;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final midnight = DateTime(now.year, now.month, now.day);
    final byCurrency = <String, List<String>>{};
    for (final c in rows) {
      if (c.state == CollectionState.refused) continue;
      if (c.collectedAt.isBefore(midnight)) continue;
      if (c.parsedReceipt?.status == 'REJECTED') continue;
      byCurrency.putIfAbsent(c.currency, () => []).add(c.amount);
    }
    if (byCurrency.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Collected today', style: theme.textTheme.titleSmall),
            const SizedBox(height: 8),
            for (final e in byCurrency.entries)
              Text(
                formatAmount(
                  sumAmounts(e.value, currencies[e.key]?.decimalPlaces ?? 0),
                  e.key,
                ),
                style: theme.textTheme.headlineSmall,
              ),
          ],
        ),
      ),
    );
  }
}

class _CollectionTile extends StatelessWidget {
  const _CollectionTile(this.c);

  final LocalCollection c;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final receipt = c.parsedReceipt;
    final (IconData icon, Color color, String status) = switch (c.state) {
      CollectionState.waiting => (
        Icons.cloud_upload_outlined,
        scheme.tertiary,
        'Waiting to be sent',
      ),
      CollectionState.refused => (
        Icons.error_outline,
        scheme.error,
        'Refused: tap to see why',
      ),
      _ when receipt?.awaitingApproval == true => (
        Icons.hourglass_top,
        scheme.tertiary,
        '${receipt!.receiptNumber} · waiting for approval',
      ),
      _ => (
        Icons.check_circle_outline,
        scheme.primary,
        receipt?.receiptNumber ?? 'Sent',
      ),
    };
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 4),
      child: ListTile(
        leading: Icon(icon, color: color),
        title: Text(c.saverName),
        subtitle: Text('${formatTime(c.collectedAt)} · $status'),
        trailing: Text(
          formatAmount(c.amount, c.currency),
          style: Theme.of(context).textTheme.titleMedium,
        ),
        onTap: () => context.go('/agent/receipts/${c.key}'),
      ),
    );
  }
}

/// "2 collections and 1 registration are waiting to be sent".
String waitingText(int collections, int registrations) {
  String count(int n, String one) =>
      n == 1 ? '1 $one' : '${formatNumber(n)} ${one}s';
  final parts = [
    if (collections > 0) count(collections, 'collection'),
    if (registrations > 0) count(registrations, 'registration'),
  ];
  final verb = collections + registrations == 1 ? 'is' : 'are';
  return '${parts.join(' and ')} $verb waiting to be sent';
}

class _RegistrationTile extends StatelessWidget {
  const _RegistrationTile(this.r);

  final LocalRegistration r;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final (IconData icon, Color color) = switch (r.state) {
      RegistrationState.waiting => (
        Icons.cloud_upload_outlined,
        scheme.tertiary,
      ),
      RegistrationState.refused => (Icons.error_outline, scheme.error),
      _ => (Icons.how_to_reg_outlined, scheme.primary),
    };
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 4),
      child: ListTile(
        leading: Icon(icon, color: color),
        title: Text(r.fullName),
        subtitle: Text(
          '${formatTime(r.registeredAt)} · ${registrationStatus(r)}',
        ),
        trailing: const Icon(Icons.chevron_right),
        onTap: () => context.go('/agent/registrations/${r.key}'),
      ),
    );
  }
}
