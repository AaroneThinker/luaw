import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/auth/models.dart';
import '../../../core/auth/session.dart';
import '../../../core/location/location.dart';
import '../../../core/utils/dates.dart';
import '../saver_api.dart';
import '../saver_shell.dart';

/// The saver's home: each account's balance, and requests still open.
class SaverHomeScreen extends ConsumerWidget {
  const SaverHomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final name = session is SignedIn ? session.me.firstName : '';
    final accounts = ref.watch(myAccountsProvider);
    final open = (ref.watch(myRecentWithdrawalsProvider).value ?? const [])
        .where((w) => w.open)
        .toList();

    Future<void> reload() async {
      ref
        ..invalidate(myRecentWithdrawalsProvider)
        ..invalidate(unreadCountProvider);
      try {
        ref.invalidate(myAccountsProvider);
        await ref.read(myAccountsProvider.future);
      } catch (_) {
        // Shown on the screen.
      }
    }

    return Scaffold(
      appBar: AppBar(title: const Text('LUAW Savings')),
      body: RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              'Hello, $name',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 16),
            switch (accounts) {
              AsyncValue(:final value?) when value.isEmpty => const Text(
                'You have no savings account yet. Ask at the office to open '
                'one.',
              ),
              AsyncValue(:final value?) => Column(
                children: [for (final a in value) _AccountCard(a)],
              ),
              AsyncError(:final error) => LoadFailed(
                error,
                onRetry: reload,
                fallback: "Couldn't load your savings. Check your connection.",
              ),
              _ => const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator()),
              ),
            },
            if (open.isNotEmpty) ...[
              const SizedBox(height: 16),
              _OpenRequests(open),
            ],
            const SizedBox(height: 8),
            Card(
              child: ListTile(
                leading: const Icon(Icons.qr_code_2),
                title: const Text('My card'),
                subtitle: const Text(
                  'Show it to your collector to record your savings',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.go('/saver/card'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AccountCard extends StatelessWidget {
  const _AccountCard(this.a);

  final MyAccount a;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = TextStyle(color: theme.colorScheme.onSurfaceVariant);
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${a.currency} savings · ${a.accountNumber}', style: muted),
            const SizedBox(height: 4),
            Text(
              '${a.currency} ${a.balanceFormatted}',
              style: theme.textTheme.headlineMedium,
            ),
            if (!a.active) ...[
              const SizedBox(height: 4),
              Text(
                'This account is '
                '${a.status == 'FROZEN' ? 'frozen' : 'closed'}. '
                'Ask at the office.',
                style: muted,
              ),
            ] else if (a.available != a.balance) ...[
              const SizedBox(height: 4),
              Text(
                '${a.currency} ${a.availableFormatted} can be withdrawn; the '
                'rest is held for requests not yet paid out.',
                style: muted,
              ),
            ],
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => context.go('/saver/accounts/${a.id}'),
                    child: Text(
                      'History',
                      semanticsLabel: 'History of ${a.accountNumber}',
                    ),
                  ),
                ),
                if (a.canWithdraw) ...[
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton(
                      onPressed: () =>
                          context.go('/saver/withdrawals/new?account=${a.id}'),
                      child: Text(
                        'Withdraw',
                        semanticsLabel: 'Withdraw from ${a.accountNumber}',
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _OpenRequests extends ConsumerWidget {
  const _OpenRequests(this.open);

  final List<MyWithdrawal> open;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final now = ref.watch(clockProvider)();
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Your withdrawal requests',
              style: theme.textTheme.titleMedium,
            ),
            const SizedBox(height: 4),
            Text(
              'Once approved, collect the cash at the office. Staff send a '
              'code to your phone; give it to them only when they hand you '
              'the money.',
              style: TextStyle(color: theme.colorScheme.onSurfaceVariant),
            ),
            for (final w in open)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('${w.currency} ${w.amountFormatted}'),
                subtitle: Text(
                  '${withdrawalStatusLabels[w.status] ?? w.status} · asked '
                  '${timeAgo(w.createdAt.toLocal(), now)}',
                ),
              ),
            TextButton(
              onPressed: () => context.go('/saver/withdrawals'),
              child: const Text('All your requests'),
            ),
          ],
        ),
      ),
    );
  }
}
