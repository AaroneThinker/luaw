import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_client.dart';
import '../../../core/files/file_sharer.dart';
import '../saver_api.dart';
import '../saver_shell.dart';

/// One account's monthly statement, month by month, with the PDF to save
/// or send on.
class StatementScreen extends ConsumerStatefulWidget {
  const StatementScreen({super.key, required this.accountId, this.month});

  final String accountId;

  /// YYYY-MM to open at; this month when null.
  final String? month;

  @override
  ConsumerState<StatementScreen> createState() => _StatementScreenState();
}

class _StatementScreenState extends ConsumerState<StatementScreen> {
  late String? _month = widget.month;
  bool _sharing = false;

  Future<void> _sharePdf(Statement s) async {
    setState(() => _sharing = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final bytes = await ref
          .read(saverApiProvider)
          .statementPdf(widget.accountId, s.month);
      await ref
          .read(fileSharerProvider)
          .share(
            bytes,
            'statement-${s.accountNumber}-${s.month}.pdf',
            subject: 'Statement for ${monthName(s.month)}',
          );
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            apiErrorMessage(e, fallback: "Couldn't get the PDF. Try again."),
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _sharing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final key = (widget.accountId, _month);
    final statement = ref.watch(statementProvider(key));
    final shown = statement.value;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Statement'),
        actions: [
          IconButton(
            tooltip: 'Share PDF',
            icon: const Icon(Icons.share_outlined),
            onPressed: shown == null || _sharing
                ? null
                : () => _sharePdf(shown),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          try {
            ref.invalidate(statementProvider(key));
            await ref.read(statementProvider(key).future);
          } catch (_) {
            // Shown on the screen.
          }
        },
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (shown != null)
              _MonthPicker(
                month: shown.month,
                canGoForward: !shown.partial,
                onChange: (m) => setState(() => _month = m),
              ),
            switch (statement) {
              AsyncValue(:final value?, isLoading: false) => _Body(
                value,
                sharing: _sharing,
                onShare: () => _sharePdf(value),
              ),
              AsyncError(:final error) => LoadFailed(
                error,
                onRetry: () => ref.invalidate(statementProvider(key)),
                fallback: "Couldn't load the statement.",
              ),
              _ => const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator()),
              ),
            },
          ],
        ),
      ),
    );
  }
}

class _MonthPicker extends StatelessWidget {
  const _MonthPicker({
    required this.month,
    required this.canGoForward,
    required this.onChange,
  });

  final String month;
  final bool canGoForward;
  final ValueChanged<String> onChange;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      IconButton(
        tooltip: 'Month before',
        icon: const Icon(Icons.chevron_left),
        onPressed: () => onChange(shiftMonth(month, -1)),
      ),
      Expanded(
        child: Text(
          monthName(month),
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.titleLarge,
        ),
      ),
      IconButton(
        tooltip: 'Month after',
        icon: const Icon(Icons.chevron_right),
        onPressed: canGoForward ? () => onChange(shiftMonth(month, 1)) : null,
      ),
    ],
  );
}

class _Body extends StatelessWidget {
  const _Body(this.s, {required this.sharing, required this.onShare});

  final Statement s;
  final bool sharing;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = TextStyle(color: theme.colorScheme.onSurfaceVariant);
    final c = s.currency;
    final figures = [
      ('Opening balance', s.openingFormatted),
      ('Money in', s.moneyInFormatted),
      ('Money out', s.moneyOutFormatted),
      (s.partial ? 'Balance so far' : 'Closing balance', s.closingFormatted),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '${s.organisation} · ${s.saverName}'
          '${s.customerNumber == null ? '' : ' · ${s.customerNumber}'}\n'
          'Account ${s.accountNumber}',
          style: muted,
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: 12),
        if (s.partial) ...[
          const Text(
            "This month isn't over: the closing balance is the balance so "
            'far.',
          ),
          const SizedBox(height: 12),
        ],
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                for (final (label, value) in figures)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Row(
                      children: [
                        Expanded(child: Text(label)),
                        Text(
                          '$c $value',
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),
        if (s.lines.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Text(
              'Nothing went in or out of this account in '
              '${monthName(s.month)}.',
              textAlign: TextAlign.center,
            ),
          )
        else
          for (final l in s.lines)
            MergeSemantics(
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l.description),
                subtitle: Text(
                  '${_day(l.date)} ${l.time} · ${l.receiptNumber}\n'
                  'Balance $c ${l.balanceFormatted}',
                ),
                isThreeLine: true,
                trailing: Text(
                  l.moneyInFormatted != null
                      ? '+${l.moneyInFormatted}'
                      : '−${l.moneyOutFormatted ?? ''}',
                  semanticsLabel: l.moneyInFormatted != null
                      ? 'In: $c ${l.moneyInFormatted}'
                      : 'Out: $c ${l.moneyOutFormatted}',
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: l.moneyInFormatted != null
                        ? theme.colorScheme.primary
                        : null,
                  ),
                ),
              ),
            ),
        const SizedBox(height: 8),
        Text(
          'Only approved entries are on a statement.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 16),
        FilledButton.icon(
          onPressed: sharing ? null : onShare,
          icon: const Icon(Icons.picture_as_pdf_outlined),
          label: Text(sharing ? 'Getting the PDF…' : 'Save or send as PDF'),
        ),
      ],
    );
  }
}

/// "2026-12-05" -> "5 Dec".
String _day(String date) {
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', //
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  final parts = date.split('-').map(int.parse).toList();
  return '${parts[2]} ${months[parts[1] - 1]}';
}
