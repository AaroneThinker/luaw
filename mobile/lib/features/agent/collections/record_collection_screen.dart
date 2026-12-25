import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/storage/local_db.dart';
import '../../../core/utils/amount_input.dart';
import '../../../core/utils/format.dart';
import '../../auth/auth_layout.dart';
import '../savers/saver_directory.dart';
import 'collections_repo.dart';

final _saverProvider = FutureProvider.autoDispose
    .family<SaverWithAccounts?, String>(
      (ref, id) => ref.watch(saverDirectoryProvider).withAccounts(id),
    );

/// Step 2 of a collection: the account and the amount, checked with the
/// Admin before it is saved.
class RecordCollectionScreen extends ConsumerWidget {
  const RecordCollectionScreen({super.key, required this.saverId});

  final String saverId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final saver = ref.watch(_saverProvider(saverId));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Record collection'),
        leading: BackButton(onPressed: () => context.go('/agent/collect')),
      ),
      body: switch (saver) {
        AsyncData(value: final s?) => _Form(s),
        AsyncData() => const Center(
          child: Text('This saver is not on the phone any more.'),
        ),
        AsyncError() => const Center(child: Text("Couldn't open this saver.")),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}

class _Form extends ConsumerStatefulWidget {
  const _Form(this.saver);

  final SaverWithAccounts saver;

  @override
  ConsumerState<_Form> createState() => _FormState();
}

class _FormState extends ConsumerState<_Form> {
  final _form = GlobalKey<FormState>();
  final _amount = TextEditingController();
  LocalAccount? _account;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final open = widget.saver.openAccounts;
    if (open.isNotEmpty) _account = open.first;
  }

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  int _decimals(Map<String, LocalCurrency> currencies) =>
      currencies[_account?.currency]?.decimalPlaces ?? 0;

  Future<void> _submit(int decimals) async {
    if (!_form.currentState!.validate()) return;
    final account = _account!;
    final amount = parseAmountInput(_amount.text, decimals)!;
    final shown = formatAmount(amount, account.currency);

    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Collect $shown?'),
        content: Text(
          'From ${widget.saver.saver.fullName}, into account '
          '${account.accountNumber}. Count the cash before you confirm.',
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
      final key = await ref
          .read(collectionsRepoProvider)
          .record(saver: widget.saver, account: account, amount: amount);
      if (mounted) context.go('/agent/receipts/$key');
    } on CollectionRefused catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final currencies = ref.watch(currenciesProvider).value ?? const {};
    final decimals = _decimals(currencies);
    final saver = widget.saver.saver;
    final open = widget.saver.openAccounts;
    final details = [
      saver.customerNumber,
      saver.phone,
    ].whereType<String>().join(' · ');

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(saver.fullName, style: theme.textTheme.headlineSmall),
        if (details.isNotEmpty)
          Text(
            details,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        const SizedBox(height: 24),
        if (open.isEmpty)
          const FormError(
            'This saver has no open account to collect into. Their accounts '
            'may be frozen or closed: ask the office.',
          )
        else
          Form(
            key: _form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (open.length > 1) ...[
                  Text('Account', style: theme.textTheme.titleSmall),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    children: [
                      for (final a in open)
                        ChoiceChip(
                          label: Text(a.currency),
                          selected: _account?.id == a.id,
                          onSelected: _busy
                              ? null
                              : (_) => setState(() {
                                  _account = a;
                                  _amount.clear();
                                }),
                        ),
                    ],
                  ),
                  const SizedBox(height: 8),
                ],
                Text(
                  'Account ${_account!.accountNumber}',
                  style: theme.textTheme.bodyMedium,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  key: ValueKey(_account!.currency),
                  controller: _amount,
                  autofocus: true,
                  enabled: !_busy,
                  keyboardType: TextInputType.numberWithOptions(
                    decimal: decimals > 0,
                  ),
                  style: theme.textTheme.headlineSmall,
                  decoration: InputDecoration(
                    labelText: 'Amount',
                    prefixText: '${_account!.currency} ',
                  ),
                  inputFormatters: [AmountInputFormatter(decimals)],
                  validator: (v) => parseAmountInput(v ?? '', decimals) == null
                      ? 'Enter the amount collected'
                      : null,
                  onFieldSubmitted: (_) => _submit(decimals),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  FormError(_error!),
                ],
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _busy ? null : () => _submit(decimals),
                  child: Text(_busy ? 'Saving…' : 'Record collection'),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
