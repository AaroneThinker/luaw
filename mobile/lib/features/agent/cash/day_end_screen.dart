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

/// The Admin counts the cash they hold and declares it per currency. The
/// server compares it with what the records say. It can be declared again
/// until the Super Admin reconciles the day.
class DayEndScreen extends ConsumerWidget {
  const DayEndScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overview = ref.watch(cashOverviewProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('End of day'),
        leading: BackButton(onPressed: () => context.go('/agent/cash')),
      ),
      body: switch (overview) {
        AsyncValue(:final value?) when value.dayEnd != null => _Form(value),
        AsyncValue(:final value?) when value.dayEnd == null => const Padding(
          padding: EdgeInsets.all(16),
          child: Text('Only Admins declare the end of the day.'),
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
  const _Form(this.overview);

  final CashOverview overview;

  @override
  ConsumerState<_Form> createState() => _FormState();
}

class _FormState extends ConsumerState<_Form> {
  final _form = GlobalKey<FormState>();
  final _note = TextEditingController();
  late final Map<String, TextEditingController> _counted = {
    for (final r in widget.overview.dayEnd!.rows)
      r.currency: TextEditingController(),
  };
  bool _busy = false;
  String? _error;
  DayEnd? _result;

  @override
  void initState() {
    super.initState();
    final rows = widget.overview.dayEnd!.rows;
    _note.text =
        rows.map((r) => r.agentNote).whereType<String>().firstOrNull ?? '';
  }

  @override
  void dispose() {
    _note.dispose();
    for (final c in _counted.values) {
      c.dispose();
    }
    super.dispose();
  }

  int _decimals(String currency) =>
      (ref.read(currenciesProvider).value ?? const {})[currency]
          ?.decimalPlaces ??
      0;

  /// The plain amount typed, allowing 0 (an Admin may hold nothing).
  String? _parse(String text, String currency) {
    if (isZeroAmount(text.replaceAll(RegExp(r'[,\s]'), ''))) return '0';
    return parseAmountInput(text, _decimals(currency));
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final day = await ref
          .read(cashRepoProvider)
          .declareDayEnd(
            date: widget.overview.dayEnd!.date,
            declared: {
              for (final e in _counted.entries)
                e.key: _parse(e.value.text, e.key)!,
            },
            note: _note.text,
          );
      if (!mounted) return;
      setState(() => _result = day);
      ref.invalidate(cashOverviewProvider);
    } on DioException catch (e) {
      if (mounted) setState(() => _error = apiErrorMessage(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final day = widget.overview.dayEnd!;
    final waiting = widget.overview.waitingOnPhone;

    if (_result != null) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Icon(Icons.check_circle, size: 56, color: theme.colorScheme.primary),
          const SizedBox(height: 8),
          Text(
            'Day declared',
            textAlign: TextAlign.center,
            style: theme.textTheme.titleLarge,
          ),
          const SizedBox(height: 16),
          DayEndStatus(_result!),
          const SizedBox(height: 8),
          const Text(
            'The Super Admin reviews it. You can declare again until they do.',
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: () => context.go('/agent/cash'),
            child: const Text('Done'),
          ),
        ],
      );
    }

    if (day.rows.isEmpty) {
      return const Padding(
        padding: EdgeInsets.all(16),
        child: Text('Nothing to declare today: you held no cash.'),
      );
    }

    // A scroll view, not a ListView: a ListView drops fields scrolled out
    // of sight, and the form only checks fields that are built.
    return Form(
      key: _form,
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Count the cash you hold now.',
              style: theme.textTheme.titleMedium,
            ),
            const SizedBox(height: 4),
            Text('Business day ${day.date}'),
            if (waiting.isNotEmpty) ...[
              const SizedBox(height: 16),
              FormError(
                'Collections of '
                '${waiting.entries.map((e) => formatAmount(e.value, e.key)).join(' and ')} '
                'are still on this phone, so your records are short by that '
                'much. Send them first (pull down on the home screen), or '
                'declare now and again once they are sent.',
              ),
            ],
            const SizedBox(height: 16),
            for (final r in day.rows) ...[
              TextFormField(
                controller: _counted[r.currency],
                enabled: !_busy && !r.reconciled,
                keyboardType: TextInputType.numberWithOptions(
                  decimal: _decimals(r.currency) > 0,
                ),
                style: theme.textTheme.headlineSmall,
                decoration: InputDecoration(
                  labelText: '${r.currency} counted',
                  prefixText: '${r.currency} ',
                  helperText:
                      'Your records say ${r.currency} ${r.expectedFormatted}'
                      '${r.declaredYet ? ' · you declared ${r.declaredFormatted}' : ''}',
                ),
                inputFormatters: [AmountInputFormatter(_decimals(r.currency))],
                validator: (v) => _parse(v ?? '', r.currency) == null
                    ? 'Enter the ${r.currency} you counted (0 if none)'
                    : null,
              ),
              const SizedBox(height: 16),
            ],
            TextFormField(
              controller: _note,
              enabled: !_busy,
              maxLength: 255,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Note (optional)',
                helperText: 'Explain any difference, e.g. change given.',
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 16),
              FormError(_error!),
            ],
            const SizedBox(height: 16),
            FilledButton(
              onPressed: _busy ? null : _submit,
              child: Text(_busy ? 'Sending…' : 'Declare'),
            ),
          ],
        ),
      ),
    );
  }
}
