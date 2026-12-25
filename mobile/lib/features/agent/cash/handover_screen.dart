import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_client.dart';
import '../../../core/utils/amount_input.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/money.dart';
import '../../auth/auth_layout.dart';
import '../collections/collections_repo.dart';
import 'cash_api.dart';
import 'cash_screen.dart';

final _bankAccountsProvider = FutureProvider.autoDispose
    .family<List<BankAccount>, String>(
      (ref, currency) => ref.read(cashRepoProvider).bankAccounts(currency),
    );

/// Hands collected cash over at the office, or records banking it. It
/// comes off the Admin's cash in hand at once; the Super Admin confirms it.
class HandoverScreen extends ConsumerWidget {
  const HandoverScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overview = ref.watch(cashOverviewProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Hand over cash'),
        leading: BackButton(onPressed: () => context.go('/agent/cash')),
      ),
      body: switch (overview) {
        AsyncValue(:final value?) => _Form(
          value.rows.where((r) => !isZeroAmount(r.cashInHand)).toList(),
        ),
        AsyncError(:final error) => Padding(
          padding: const EdgeInsets.all(16),
          child: FormError(apiErrorMessage(error)),
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}

class _Form extends ConsumerStatefulWidget {
  const _Form(this.rows);

  /// Currencies the Admin holds cash in.
  final List<CashRow> rows;

  @override
  ConsumerState<_Form> createState() => _FormState();
}

class _FormState extends ConsumerState<_Form> {
  final _form = GlobalKey<FormState>();
  final _amount = TextEditingController();
  final _reference = TextEditingController();
  late final String _key = ref.read(cashRepoProvider).newKey();
  CashRow? _row;
  String _method = 'CASH';
  String? _bankAccountId;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.rows.isNotEmpty) _row = widget.rows.first;
  }

  @override
  void dispose() {
    _amount.dispose();
    _reference.dispose();
    super.dispose();
  }

  int get _decimals {
    final currencies = ref.read(currenciesProvider).value ?? const {};
    return currencies[_row?.currency]?.decimalPlaces ?? 0;
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    final row = _row!;
    final amount = parseAmountInput(_amount.text, _decimals)!;
    final shown = formatAmount(amount, row.currency);
    final where = _method == 'BANK' ? 'banked' : 'handed over at the office';

    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Hand over $shown?'),
        content: Text(
          'Record $shown as $where. It comes off your cash in hand now, and '
          'the Super Admin confirms it once the cash arrives.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Go back'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Confirm'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;

    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final h = await ref
          .read(cashRepoProvider)
          .handOver(
            key: _key,
            currency: row.currency,
            amount: amount,
            method: _method,
            bankAccountId: _method == 'BANK' ? _bankAccountId : null,
            reference: _method == 'BANK' ? _reference.text.trim() : null,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            '${h.currency} ${h.amountFormatted} handed over. It waits for '
            'the Super Admin to confirm.',
          ),
        ),
      );
      ref.invalidate(cashOverviewProvider);
      context.go('/agent/cash');
    } on DioException catch (e) {
      if (!mounted) return;
      setState(
        () => _error = e.response == null
            ? "${apiErrorMessage(e)} Nothing was lost: try again when you "
                  'have signal.'
            : apiErrorMessage(e),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final row = _row;
    if (row == null) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Text('You hold no cash to hand over.'),
      );
    }
    final decimals = _decimals;
    final banks = _method == 'BANK'
        ? ref.watch(_bankAccountsProvider(row.currency))
        : null;

    // A scroll view, not a ListView: a ListView drops fields scrolled out
    // of sight, and the form only checks fields that are built.
    return Form(
      key: _form,
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (widget.rows.length > 1) ...[
              Text('Currency', style: theme.textTheme.titleSmall),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: [
                  for (final r in widget.rows)
                    ChoiceChip(
                      label: Text(r.currency),
                      selected: r.currency == row.currency,
                      onSelected: _busy
                          ? null
                          : (_) => setState(() {
                              _row = r;
                              _amount.clear();
                              _bankAccountId = null;
                            }),
                    ),
                ],
              ),
              const SizedBox(height: 16),
            ],
            Text(
              'You hold ${row.currency} ${row.cashInHandFormatted}',
              style: theme.textTheme.titleMedium,
            ),
            const SizedBox(height: 16),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(
                  value: 'CASH',
                  label: Text('At the office'),
                  icon: Icon(Icons.storefront_outlined),
                ),
                ButtonSegment(
                  value: 'BANK',
                  label: Text('Banked'),
                  icon: Icon(Icons.account_balance_outlined),
                ),
              ],
              selected: {_method},
              onSelectionChanged: _busy
                  ? null
                  : (s) => setState(() => _method = s.first),
            ),
            const SizedBox(height: 16),
            TextFormField(
              key: ValueKey('amount-${row.currency}'),
              controller: _amount,
              enabled: !_busy,
              keyboardType: TextInputType.numberWithOptions(
                decimal: decimals > 0,
              ),
              style: theme.textTheme.headlineSmall,
              decoration: InputDecoration(
                labelText: 'Amount',
                prefixText: '${row.currency} ',
              ),
              inputFormatters: [AmountInputFormatter(decimals)],
              validator: (v) {
                final amount = parseAmountInput(v ?? '', decimals);
                if (amount == null) return 'Enter the amount handed over';
                if (toMinorUnits(amount, decimals) >
                    toMinorUnits(row.cashInHand, decimals)) {
                  return 'More than you hold (${row.currency} '
                      '${row.cashInHandFormatted})';
                }
                return null;
              },
            ),
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton(
                onPressed: _busy
                    ? null
                    : () => _amount.text = formatAmountInput(
                        row.cashInHand,
                        decimals,
                      ),
                child: Text(
                  'All of it: ${row.currency} ${row.cashInHandFormatted}',
                ),
              ),
            ),
            if (_method == 'BANK') ...[
              const SizedBox(height: 8),
              switch (banks!) {
                AsyncData(value: final list) when list.isEmpty => FormError(
                  'There is no ${row.currency} bank account to bank into. '
                  'Ask the Super Admin to add one, or hand the cash over at '
                  'the office.',
                ),
                AsyncData(value: final list) => DropdownButtonFormField<String>(
                  initialValue: _bankAccountId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Bank account'),
                  items: [
                    for (final b in list)
                      DropdownMenuItem(
                        value: b.id,
                        child: Text(b.label, overflow: TextOverflow.ellipsis),
                      ),
                  ],
                  onChanged: _busy
                      ? null
                      : (v) => setState(() => _bankAccountId = v),
                  validator: (v) =>
                      v == null ? 'Choose the bank account' : null,
                ),
                AsyncError(:final error) => FormError(
                  apiErrorMessage(
                    error,
                    fallback: "Couldn't load the bank accounts.",
                  ),
                ),
                _ => const LinearProgressIndicator(),
              },
              const SizedBox(height: 16),
              TextFormField(
                controller: _reference,
                enabled: !_busy,
                decoration: const InputDecoration(
                  labelText: 'Deposit slip number',
                ),
                validator: (v) => (v ?? '').trim().isEmpty
                    ? 'Enter the number on the deposit slip'
                    : null,
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 16),
              FormError(_error!),
            ],
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _busy ? null : _submit,
              child: Text(_busy ? 'Saving…' : 'Hand over'),
            ),
          ],
        ),
      ),
    );
  }
}
