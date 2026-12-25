import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_client.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/paged.dart';
import '../../auth/auth_layout.dart';
import '../saver_api.dart';
import '../saver_shell.dart';

/// What happens next, for each state.
String? nextStep(MyWithdrawal w) => switch (w.status) {
  'PENDING' => 'Waiting for the office to approve it.',
  'APPROVED' =>
    'Approved. Collect the cash at the office: staff send a code to your '
        'phone, and you give it to them when they hand you the money.',
  'PAID' =>
    'Paid out'
        '${w.paidOutAt == null ? '' : ' ${formatDateTime(w.paidOutAt!)}'}'
        '${w.receiptNumber == null ? '' : '. Receipt ${w.receiptNumber}'}.',
  'REJECTED' =>
    w.rejectionReason == null ? null : 'Not approved: ${w.rejectionReason}',
  'CANCELLED' => 'You called it off.',
  _ => null,
};

/// The saver's withdrawal requests, newest first; open ones can be called
/// off.
class WithdrawalsScreen extends ConsumerStatefulWidget {
  const WithdrawalsScreen({super.key});

  @override
  ConsumerState<WithdrawalsScreen> createState() => _WithdrawalsScreenState();
}

class _WithdrawalsScreenState extends ConsumerState<WithdrawalsScreen> {
  late final Paged<MyWithdrawal> _list;

  @override
  void initState() {
    super.initState();
    final api = ref.read(saverApiProvider);
    _list = Paged(api.withdrawals)..load();
  }

  @override
  void dispose() {
    _list.dispose();
    super.dispose();
  }

  Future<void> _cancel(MyWithdrawal w) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (_) => _CancelDialog(w),
    );
    if (yes != true || !mounted) return;
    ref
      ..invalidate(myAccountsProvider)
      ..invalidate(myRecentWithdrawalsProvider);
    await _list.load();
    if (mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Request called off.')));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Withdraw')),
    body: PagedListView<MyWithdrawal>(
      list: _list,
      empty: "You haven't asked to withdraw yet.",
      header: [
        const Text(
          'Ask here, then collect the cash at the office once it is approved.',
        ),
        const SizedBox(height: 12),
        FilledButton.icon(
          onPressed: () => context.go('/saver/withdrawals/new'),
          icon: const Icon(Icons.add),
          label: const Text('Ask to withdraw'),
        ),
        const SizedBox(height: 16),
      ],
      itemBuilder: (context, w) => _WithdrawalCard(w, onCancel: _cancel),
    ),
  );
}

class _WithdrawalCard extends StatelessWidget {
  const _WithdrawalCard(this.w, {required this.onCancel});

  final MyWithdrawal w;
  final ValueChanged<MyWithdrawal> onCancel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final step = nextStep(w);
    final color = switch (w.status) {
      'APPROVED' || 'PAID' => scheme.primary,
      'REJECTED' => scheme.error,
      'PENDING' => scheme.tertiary,
      _ => scheme.onSurfaceVariant,
    };
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    '${w.currency} ${w.amountFormatted}',
                    style: theme.textTheme.titleMedium,
                  ),
                ),
                Text(
                  withdrawalStatusLabels[w.status] ?? w.status,
                  style: TextStyle(color: color, fontWeight: FontWeight.w600),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              'Asked ${formatDateTime(w.createdAt)} from ${w.accountNumber}'
              '${w.requestedBy == null ? '' : ' by ${w.requestedBy} for you'}'
              '${w.note == null ? '' : ' · “${w.note}”'}',
              style: TextStyle(color: scheme.onSurfaceVariant),
            ),
            if (step != null) ...[const SizedBox(height: 4), Text(step)],
            if (w.open)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => onCancel(w),
                  child: Text(
                    'Call it off',
                    semanticsLabel:
                        'Call off the request for ${w.currency} '
                        '${w.amountFormatted}',
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Asks before calling a request off, and calls it off. Pops true once
/// done.
class _CancelDialog extends ConsumerStatefulWidget {
  const _CancelDialog(this.w);

  final MyWithdrawal w;

  @override
  ConsumerState<_CancelDialog> createState() => _CancelDialogState();
}

class _CancelDialogState extends ConsumerState<_CancelDialog> {
  bool _busy = false;
  String? _error;

  Future<void> _go() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(saverApiProvider).cancelWithdrawal(widget.w.id);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) setState(() => _error = apiErrorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final w = widget.w;
    return AlertDialog(
      title: Text(
        'Call off your request for ${w.currency} ${w.amountFormatted}?',
      ),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text(
            'Nothing is taken from your savings. You can ask again at any '
            'time.',
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            FormError(_error!),
          ],
        ],
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(false),
          child: const Text('Keep it'),
        ),
        TextButton(
          onPressed: _busy ? null : _go,
          child: Text(_busy ? 'Calling off…' : 'Call it off'),
        ),
      ],
    );
  }
}
