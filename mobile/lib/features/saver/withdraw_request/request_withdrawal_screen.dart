import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_client.dart';
import '../../../core/utils/amount_input.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/money.dart';
import '../../auth/auth_layout.dart';
import '../saver_api.dart';
import '../saver_shell.dart';

/// The saver asks to withdraw. It can't be more than what is available;
/// once approved, they collect the cash at the office.
class RequestWithdrawalScreen extends ConsumerStatefulWidget {
  const RequestWithdrawalScreen({super.key, this.accountId});

  /// The account to start with, from the home screen's Withdraw button.
  final String? accountId;

  @override
  ConsumerState<RequestWithdrawalScreen> createState() =>
      _RequestWithdrawalScreenState();
}

class _RequestWithdrawalScreenState
    extends ConsumerState<RequestWithdrawalScreen> {
  final _form = GlobalKey<FormState>();
  final _amount = TextEditingController();
  final _note = TextEditingController();
  late String? _picked = widget.accountId;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  /// Decimals of [currency]: from the server's list, otherwise from the
  /// available amount's own.
  int _decimals(MyAccount a) {
    final known = ref.read(decimalPlacesProvider).value?[a.currency];
    if (known != null) return known;
    final point = a.available.indexOf('.');
    return point < 0 ? 0 : a.available.length - point - 1;
  }

  String? _checkAmount(MyAccount a, String? input) {
    final decimals = _decimals(a);
    final plain = parseAmountInput(input ?? '', decimals);
    if (plain == null) return 'Enter how much you want to withdraw';
    if (toMinorUnits(plain, decimals) > toMinorUnits(a.available, decimals)) {
      return 'You can withdraw at most ${a.currency} ${a.availableFormatted}';
    }
    return null;
  }

  Future<void> _submit(MyAccount a) async {
    if (!_form.currentState!.validate()) return;
    final plain = parseAmountInput(_amount.text, _decimals(a))!;
    final shown = formatAmount(plain, a.currency);
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Ask to withdraw $shown?'),
        content: Text(
          'From ${a.accountNumber}. The office approves it, then you collect '
          'the cash there.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Change it'),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Send request'),
          ),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(saverApiProvider)
          .requestWithdrawal(accountId: a.id, amount: plain, note: _note.text);
      if (!mounted) return;
      ref
        ..invalidate(myAccountsProvider)
        ..invalidate(myRecentWithdrawalsProvider);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            "Request sent. We'll let you know when it is approved.",
          ),
        ),
      );
      context.go('/saver/withdrawals');
    } catch (e) {
      if (mounted) setState(() => _error = apiErrorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final accounts = ref.watch(myAccountsProvider);
    ref.watch(decimalPlacesProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Ask to withdraw')),
      body: switch (accounts) {
        AsyncValue(:final value?) => _body(
          value.where((a) => a.canWithdraw).toList(),
        ),
        AsyncError(:final error) => Padding(
          padding: const EdgeInsets.all(16),
          child: LoadFailed(
            error,
            onRetry: () => ref.invalidate(myAccountsProvider),
          ),
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }

  Widget _body(List<MyAccount> usable) {
    if (usable.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Text(
          "There is nothing to withdraw right now. Money held for requests "
          "not yet paid out can't be asked for again.",
        ),
      );
    }
    final account =
        usable.where((a) => a.id == _picked).firstOrNull ?? usable.first;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Form(
        key: _form,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'The office approves it, then you collect the cash there. '
              'Nothing leaves your savings until you are paid.',
            ),
            const SizedBox(height: 16),
            if (usable.length > 1) ...[
              DropdownButtonFormField<String>(
                initialValue: account.id,
                decoration: const InputDecoration(labelText: 'From'),
                items: [
                  for (final a in usable)
                    DropdownMenuItem(
                      value: a.id,
                      child: Text('${a.currency} savings · ${a.accountNumber}'),
                    ),
                ],
                onChanged: _busy
                    ? null
                    : (id) => setState(() {
                        _picked = id;
                        _amount.clear();
                      }),
              ),
              const SizedBox(height: 16),
            ],
            Text(
              'You can withdraw up to ${account.currency} '
              '${account.availableFormatted}'
              '${usable.length == 1 ? ' from ${account.accountNumber}' : ''}.',
            ),
            const SizedBox(height: 16),
            TextFormField(
              key: ValueKey('amount-${account.id}'),
              controller: _amount,
              decoration: InputDecoration(
                labelText: 'Amount (${account.currency})',
              ),
              keyboardType: TextInputType.numberWithOptions(
                decimal: _decimals(account) > 0,
              ),
              inputFormatters: [AmountInputFormatter(_decimals(account))],
              style: Theme.of(context).textTheme.titleLarge,
              validator: (v) => _checkAmount(account, v),
            ),
            const SizedBox(height: 16),
            TextFormField(
              controller: _note,
              decoration: const InputDecoration(
                labelText: 'What it is for (optional)',
                hintText: 'For example: school fees',
              ),
              inputFormatters: [LengthLimitingTextInputFormatter(255)],
              maxLines: 2,
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              FormError(_error!),
            ],
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _busy ? null : () => _submit(account),
              child: Text(_busy ? 'Sending…' : 'Send request'),
            ),
          ],
        ),
      ),
    );
  }
}
