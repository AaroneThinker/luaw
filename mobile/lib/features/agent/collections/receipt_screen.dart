import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/storage/local_db.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/format.dart';
import '../../auth/auth_layout.dart';
import 'collections_repo.dart';
import 'field_sync.dart';

/// A collection's receipt; or, while it waits on the phone, what was saved
/// and that the receipt number comes once it is sent.
class ReceiptScreen extends ConsumerWidget {
  const ReceiptScreen({super.key, required this.collectionKey});

  final String collectionKey;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final row = ref.watch(collectionProvider(collectionKey));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Receipt'),
        leading: BackButton(onPressed: () => context.go('/agent')),
      ),
      body: switch (row) {
        AsyncData(value: final c?) => _Body(c),
        AsyncData() => const Center(child: Text('This collection is gone.')),
        AsyncError() => const Center(child: Text("Couldn't open it.")),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}

class _Body extends ConsumerWidget {
  const _Body(this.c);

  final LocalCollection c;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final receipt = c.parsedReceipt;
    final busy = ref.watch(fieldSyncProvider).busy;

    final (
      IconData icon,
      Color color,
      String headline,
      String? message,
    ) = switch (c.state) {
      CollectionState.waiting => (
        Icons.cloud_upload_outlined,
        scheme.tertiary,
        'Saved on this phone',
        'It will be sent when there is signal. The receipt number and '
            'the new balance come then.',
      ),
      CollectionState.refused => (
        Icons.error_outline,
        scheme.error,
        'Refused by the server',
        c.error ?? 'No reason was given.',
      ),
      _ when receipt?.awaitingApproval == true => (
        Icons.hourglass_top,
        scheme.tertiary,
        'Recorded, waiting for approval',
        receipt!.note ??
            'It is above your limit. It counts in the balance once the '
                'Super Admin approves it.',
      ),
      _ => (Icons.check_circle, scheme.primary, 'Collection recorded', null),
    };

    final lines = <(String, String)>[
      if (receipt?.receiptNumber != null)
        ('Receipt no.', receipt!.receiptNumber!),
      ('Saver', c.saverName),
      if (c.customerNumber != null) ('Customer no.', c.customerNumber!),
      ('Account', c.accountNumber),
      ('Amount', formatAmount(c.amount, c.currency)),
      if (receipt != null && !receipt.awaitingApproval)
        ('New balance', '${receipt.currency} ${receipt.balanceAfterFormatted}'),
      if (receipt != null) ('Collected by', receipt.agentName),
      ('Time', formatDateTime(c.collectedAt)),
    ];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Icon(icon, size: 56, color: color),
        const SizedBox(height: 8),
        Text(
          headline,
          textAlign: TextAlign.center,
          style: theme.textTheme.titleLarge,
        ),
        if (message != null) ...[
          const SizedBox(height: 8),
          if (c.state == CollectionState.refused)
            FormError(message)
          else
            Text(message, textAlign: TextAlign.center),
        ],
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Column(
              children: [
                for (final (label, value) in lines)
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 6,
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        SizedBox(
                          width: 120,
                          child: Text(
                            label,
                            style: TextStyle(color: scheme.onSurfaceVariant),
                          ),
                        ),
                        Expanded(
                          child: Text(
                            value,
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),
        if (c.state == CollectionState.waiting)
          OutlinedButton(
            onPressed: busy
                ? null
                : () => ref.read(fieldSyncProvider.notifier).refresh(),
            child: Text(busy ? 'Sending…' : 'Send now'),
          ),
        if (c.state == CollectionState.refused)
          OutlinedButton(
            onPressed: () async {
              await ref.read(collectionsRepoProvider).dismiss(c.key);
              if (context.mounted) context.go('/agent');
            },
            child: const Text('Remove from the list'),
          ),
        const SizedBox(height: 8),
        FilledButton(
          onPressed: () => context.go('/agent/collect'),
          child: const Text('New collection'),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: () => context.go('/agent'),
          child: const Text('Done'),
        ),
      ],
    );
  }
}
