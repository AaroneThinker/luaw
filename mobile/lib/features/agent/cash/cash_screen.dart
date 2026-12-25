import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_client.dart';
import '../../../core/auth/models.dart';
import '../../../core/auth/session.dart';
import '../../../core/utils/dates.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/money.dart';
import '../../auth/auth_layout.dart';
import '../collections/collections_repo.dart';
import 'cash_api.dart';

/// Whether the signed-in person declares a day end: Admins do, the Super
/// Admin doesn't.
bool declaresDayEnd(SessionState session) =>
    session is SignedIn && session.me.role == Role.admin;

/// Sends waiting collections first, so the server's figures include them,
/// then loads cash in hand, recent handovers and today's day end.
final cashOverviewProvider = FutureProvider.autoDispose<CashOverview>((
  ref,
) async {
  final declares = declaresDayEnd(ref.watch(sessionProvider));
  await ref.read(collectionsRepoProvider).sendWaiting();
  return ref.read(cashRepoProvider).overview(declaresDayEnd: declares);
});

const handoverStatusLabels = {
  'SUBMITTED': 'Waiting for confirmation',
  'CONFIRMED': 'Confirmed',
  'FLAGGED': 'Flagged',
};

/// The cash the Admin holds, handovers, and the end-of-day count.
class CashScreen extends ConsumerWidget {
  const CashScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final overview = ref.watch(cashOverviewProvider);
    final declares = declaresDayEnd(ref.watch(sessionProvider));

    Future<void> reload() => ref.refresh(cashOverviewProvider.future);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Cash in hand'),
        leading: BackButton(onPressed: () => context.go('/agent')),
      ),
      body: RefreshIndicator(
        onRefresh: reload,
        child: switch (overview) {
          AsyncValue(:final value?) => _Body(value, declares: declares),
          AsyncError(:final error) => ListView(
            padding: const EdgeInsets.all(16),
            children: [
              FormError(
                apiErrorMessage(
                  error,
                  fallback: "Couldn't load your cash. Pull down to try again.",
                ),
              ),
              const SizedBox(height: 16),
              OutlinedButton(onPressed: reload, child: const Text('Try again')),
            ],
          ),
          _ => const Center(child: CircularProgressIndicator()),
        },
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body(this.o, {required this.declares});

  final CashOverview o;
  final bool declares;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final holding = o.rows.any((r) => !isZeroAmount(r.cashInHand));
    final onlyOnPhone = o.waitingOnPhone.keys.where(
      (c) => !o.rows.any((r) => r.currency == c),
    );

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (o.rows.isEmpty && o.waitingOnPhone.isEmpty)
          const Text('You hold no cash from collections.'),
        for (final row in o.rows)
          _CashCard(row, waiting: o.waitingOnPhone[row.currency]),
        for (final c in onlyOnPhone) _WaitingOnly(c, o.waitingOnPhone[c]!),
        const SizedBox(height: 8),
        FilledButton.icon(
          onPressed: holding ? () => context.go('/agent/cash/handover') : null,
          icon: const Icon(Icons.payments_outlined),
          label: const Text('Hand over cash'),
        ),
        if (declares) ...[
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: o.dayEnd == null || o.dayEnd!.reconciled
                ? null
                : () => context.go('/agent/cash/day-end'),
            icon: const Icon(Icons.fact_check_outlined),
            label: const Text('End of day'),
          ),
          const SizedBox(height: 16),
          if (o.dayEnd != null) DayEndStatus(o.dayEnd!),
        ],
        const SizedBox(height: 24),
        Text('Recent handovers', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        if (o.handovers.isEmpty)
          const Text('No handovers yet.')
        else
          for (final h in o.handovers) _HandoverTile(h),
      ],
    );
  }
}

class _CashCard extends StatelessWidget {
  const _CashCard(this.row, {this.waiting});

  final CashRow row;

  /// Collections still on the phone in this currency.
  final String? waiting;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = TextStyle(color: theme.colorScheme.onSurfaceVariant);
    final lines = [
      ('Collected', row.collectedFormatted),
      ('Handed over', row.handedOverFormatted),
      if (!isZeroAmount(row.awaitingConfirmation))
        ('Of which not yet confirmed', row.awaitingConfirmationFormatted),
      if (!isZeroAmount(row.collectionsReversed))
        ('Collections reversed', row.collectionsReversedFormatted),
    ];
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${row.currency} cash in hand', style: muted),
            Text(
              '${row.currency} ${row.cashInHandFormatted}',
              style: theme.textTheme.headlineMedium,
            ),
            const SizedBox(height: 8),
            for (final (label, value) in lines)
              Text('$label: ${row.currency} $value', style: muted),
            if (waiting != null) ...[
              const SizedBox(height: 8),
              _WaitingNote(row.currency, waiting!),
            ],
          ],
        ),
      ),
    );
  }
}

/// Cash from collections the server hasn't received yet.
class _WaitingNote extends StatelessWidget {
  const _WaitingNote(this.currency, this.amount);

  final String currency;
  final String amount;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(Icons.cloud_upload_outlined, size: 18, color: scheme.tertiary),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            'Plus ${formatAmount(amount, currency)} in collections still on '
            'this phone. They count once they are sent.',
          ),
        ),
      ],
    );
  }
}

class _WaitingOnly extends StatelessWidget {
  const _WaitingOnly(this.currency, this.amount);

  final String currency;
  final String amount;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: _WaitingNote(currency, amount),
    ),
  );
}

/// Where today's count stands, per currency.
class DayEndStatus extends StatelessWidget {
  const DayEndStatus(this.day, {super.key});

  final DayEnd day;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('End of day ${day.date}', style: theme.textTheme.titleMedium),
            const SizedBox(height: 8),
            if (day.rows.isEmpty)
              const Text('Nothing to declare today: you held no cash.'),
            for (final r in day.rows) ...[
              Text(
                switch (r) {
                  _ when r.reconciled =>
                    '${r.currency}: reconciled. Declared '
                        '${r.declaredFormatted}, '
                        '${differenceText(r.difference, r.differenceFormatted).toLowerCase()}.',
                  _ when r.declaredYet =>
                    '${r.currency}: declared ${r.declaredFormatted}, '
                        '${differenceText(r.difference, r.differenceFormatted).toLowerCase()}.',
                  _ =>
                    '${r.currency}: not declared yet. Expected '
                        '${r.expectedFormatted}.',
                },
                style: TextStyle(
                  color: (r.difference ?? '').startsWith('-')
                      ? scheme.error
                      : null,
                ),
              ),
              if (r.flagged)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: FormError(
                    'The Super Admin flagged this count'
                    '${r.reviewNote == null ? '' : ': ${r.reviewNote}'}. '
                    'Count again and declare.',
                  ),
                ),
              if (r.changedSinceSubmitted && !r.reconciled)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    'Your records changed after you declared (now expected '
                    '${r.expectedFormatted}). Declare again.',
                    style: TextStyle(color: scheme.tertiary),
                  ),
                ),
              const SizedBox(height: 4),
            ],
          ],
        ),
      ),
    );
  }
}

class _HandoverTile extends StatelessWidget {
  const _HandoverTile(this.h);

  final Handover h;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final (IconData icon, Color color) = switch (h.status) {
      'CONFIRMED' => (Icons.check_circle_outline, scheme.primary),
      'FLAGGED' => (Icons.flag_outlined, scheme.error),
      _ => (Icons.hourglass_top, scheme.tertiary),
    };
    final how = h.method == 'BANK'
        ? 'Banked${h.bankName == null ? '' : ' at ${h.bankName}'}'
              '${h.reference == null ? '' : ', slip ${h.reference}'}'
        : 'At the office';
    final status = handoverStatusLabels[h.status] ?? h.status;
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 4),
      child: ListTile(
        leading: Icon(icon, color: color),
        title: Text('${h.currency} ${h.amountFormatted}'),
        subtitle: Text(
          '$how · ${formatDateTime(h.handedOverAt)}\n$status'
          '${h.note == null ? '' : ': ${h.note}'}',
        ),
        isThreeLine: true,
      ),
    );
  }
}
