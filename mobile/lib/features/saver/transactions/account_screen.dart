import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/utils/dates.dart';
import '../../../core/utils/paged.dart';
import '../saver_api.dart';
import '../saver_shell.dart';

/// One of the saver's accounts: its balance and every entry, newest first.
class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key, required this.accountId});

  final String accountId;

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  late final Paged<Txn> _history;

  @override
  void initState() {
    super.initState();
    final api = ref.read(saverApiProvider);
    _history = Paged((cursor) => api.history(widget.accountId, cursor))..load();
  }

  @override
  void dispose() {
    _history.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final accounts = ref.watch(myAccountsProvider).value ?? const [];
    final account = accounts.where((a) => a.id == widget.accountId).firstOrNull;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: Text(
          account == null ? 'Account' : '${account.currency} savings',
        ),
      ),
      body: PagedListView<Txn>(
        list: _history,
        empty: 'Nothing has gone in or out of this account yet.',
        header: [
          if (account != null) ...[
            Text(
              account.accountNumber,
              style: TextStyle(color: theme.colorScheme.onSurfaceVariant),
            ),
            Text(
              '${account.currency} ${account.balanceFormatted}',
              style: theme.textTheme.headlineMedium,
            ),
            const SizedBox(height: 12),
          ],
          OutlinedButton.icon(
            onPressed: () =>
                context.go('/saver/accounts/${widget.accountId}/statement'),
            icon: const Icon(Icons.description_outlined),
            label: const Text('Monthly statement'),
          ),
          const SizedBox(height: 8),
          ListenableBuilder(
            listenable: _history,
            builder: (context, _) => _history.items.any((t) => t.pending)
                ? Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      'An amount waiting for approval isn\'t in your balance '
                      'yet.',
                      style: theme.textTheme.bodySmall,
                    ),
                  )
                : const SizedBox.shrink(),
          ),
        ],
        itemBuilder: (context, t) => _TxnTile(t, currency: account?.currency),
      ),
    );
  }
}

class _TxnTile extends StatelessWidget {
  const _TxnTile(this.t, {required this.currency});

  final Txn t;
  final String? currency;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final amount =
        '${t.credit ? '+' : '−'}${currency == null ? '' : '$currency '}'
        '${t.amountFormatted}';
    final details = [
      formatDateTime(t.occurredAt),
      ?t.receiptNumber,
      if (t.pending) 'Waiting for approval',
      ?t.description,
    ];
    return MergeSemantics(
      child: ListTile(
        contentPadding: EdgeInsets.zero,
        title: Text(t.label),
        subtitle: Text(details.join('\n')),
        isThreeLine: details.length > 2,
        trailing: Text(
          amount,
          semanticsLabel:
              '${t.credit ? 'In' : 'Out'}: ${currency ?? ''} ${t.amountFormatted}',
          style: TextStyle(
            fontWeight: FontWeight.w600,
            color: t.pending
                ? scheme.onSurfaceVariant
                : t.credit
                ? scheme.primary
                : null,
          ),
        ),
      ),
    );
  }
}
