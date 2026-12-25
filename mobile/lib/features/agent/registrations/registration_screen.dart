import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_client.dart';
import '../../../core/storage/local_db.dart';
import '../../../core/utils/dates.dart';
import '../../auth/auth_layout.dart' show FormError;
import '../collections/field_sync.dart';
import 'registrations_repo.dart';

/// One registration made on this device: waiting, registered (with the
/// customer number and the phone check) or refused.
class RegistrationScreen extends ConsumerWidget {
  const RegistrationScreen({super.key, required this.registrationKey});

  final String registrationKey;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final r = ref.watch(registrationProvider(registrationKey));
    return Scaffold(
      appBar: AppBar(
        title: const Text('New saver'),
        leading: IconButton(
          tooltip: 'Home',
          icon: const Icon(Icons.close),
          onPressed: () => context.go('/agent'),
        ),
      ),
      body: switch (r) {
        AsyncData(value: final reg?) => _Body(reg),
        AsyncData() => const Center(
          child: Text('This registration is no longer on this phone.'),
        ),
        AsyncError() => const Center(
          child: Text("Couldn't read this registration."),
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}

class _Body extends ConsumerWidget {
  const _Body(this.r);

  final LocalRegistration r;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final firstName = r.fullName.split(RegExp(r'\s+')).first;
    final refused = r.state == RegistrationState.refused;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(r.fullName, style: theme.textTheme.headlineSmall),
        Text(
          '${r.phone} · registered ${formatDateTime(r.registeredAt)}',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 16),
        switch (r.state) {
          RegistrationState.waiting => _StatusCard(
            icon: Icons.cloud_upload_outlined,
            title: 'Saved on this phone',
            text:
                'It is sent as soon as there is signal. You can take '
                "$firstName's first deposit now; it goes after the "
                'registration.${r.error == null ? '' : '\nLast try: ${r.error}'}',
            action: const _SendNow(),
          ),
          RegistrationState.refused => _StatusCard(
            icon: Icons.error_outline,
            error: true,
            title: 'Refused',
            text:
                '${r.error ?? 'The server refused this registration.'}\n'
                'Any cash recorded for $firstName before this is refused '
                'too: record it again once the saver is registered.',
          ),
          _ => _StatusCard(
            icon: Icons.check_circle_outline,
            title: 'Registered',
            text: _registeredText(r),
          ),
        },
        if (r.state == RegistrationState.sent) ...[
          const SizedBox(height: 16),
          _PhoneCheck(r),
        ],
        if (r.photosWaiting && !refused) ...[
          const SizedBox(height: 12),
          Text(
            r.state == RegistrationState.sent
                ? 'Photos are waiting to be uploaded.'
                : 'Photos go up once the saver is registered.',
            style: theme.textTheme.bodySmall,
          ),
        ],
        if (r.photoError != null) ...[
          const SizedBox(height: 12),
          FormError('A photo was not kept: ${r.photoError}'),
        ],
        const SizedBox(height: 24),
        if (refused) ...[
          FilledButton(
            onPressed: () => context.go(
              '/agent/register?again=${Uri.encodeComponent(r.key)}',
            ),
            child: const Text('Correct and send again'),
          ),
          const SizedBox(height: 8),
          OutlinedButton(
            onPressed: () async {
              await ref.read(registrationsRepoProvider).dismiss(r.key);
              if (context.mounted) context.go('/agent');
            },
            child: const Text('Remove it'),
          ),
        ] else ...[
          FilledButton.icon(
            onPressed: () => context.go('/agent/collect/${r.collectId}'),
            icon: const Icon(Icons.payments_outlined),
            label: Text('Collect cash from $firstName'),
          ),
          const SizedBox(height: 8),
          OutlinedButton(
            onPressed: () => context.go('/agent'),
            child: const Text('Done'),
          ),
        ],
        const SizedBox(height: 16),
        if (!refused)
          Text(
            '$firstName signs in to the LUAW app with "Forgot password", '
            'using this phone number, to choose a password.',
            style: theme.textTheme.bodySmall,
          ),
      ],
    );
  }

  static String _registeredText(LocalRegistration r) {
    final accounts = (r.saver?['accounts'] as List?)
        ?.cast<Map<String, dynamic>>()
        .map((a) => a['accountNumber'] as String)
        .join(', ');
    return [
      if (r.customerNumber != null) 'Customer number ${r.customerNumber}',
      if (accounts != null && accounts.isNotEmpty) 'Accounts: $accounts',
    ].join('\n');
  }
}

class _StatusCard extends StatelessWidget {
  const _StatusCard({
    required this.icon,
    required this.title,
    required this.text,
    this.error = false,
    this.action,
  });

  final IconData icon;
  final String title;
  final String text;
  final bool error;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final bg = error ? scheme.errorContainer : scheme.secondaryContainer;
    final fg = error ? scheme.onErrorContainer : scheme.onSecondaryContainer;
    return Card(
      color: bg,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, color: fg),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: Theme.of(context).textTheme.titleMedium
                        ?.copyWith(color: fg),
                  ),
                  if (text.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(text, style: TextStyle(color: fg)),
                  ],
                  ?action,
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SendNow extends ConsumerWidget {
  const _SendNow();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final busy = ref.watch(fieldSyncProvider).busy;
    return Align(
      alignment: Alignment.centerLeft,
      child: TextButton(
        onPressed: busy
            ? null
            : () => ref.read(fieldSyncProvider.notifier).refresh(),
        child: Text(busy ? 'Sending…' : 'Send now'),
      ),
    );
  }
}

/// Confirms the saver's phone on the spot: the server texts a code and the
/// saver reads it out. Optional: they confirm it anyway when they first
/// choose a password.
class _PhoneCheck extends ConsumerStatefulWidget {
  const _PhoneCheck(this.r);

  final LocalRegistration r;

  @override
  ConsumerState<_PhoneCheck> createState() => _PhoneCheckState();
}

class _PhoneCheckState extends ConsumerState<_PhoneCheck> {
  final _code = TextEditingController();
  String? _sentTo;
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final repo = ref.read(registrationsRepoProvider);
    try {
      final sent = await repo.sendPhoneCode(widget.r.key);
      if (mounted) setState(() => _sentTo = sent.sentTo);
    } on DioException catch (e) {
      if (e.response?.statusCode == 409) {
        // Already confirmed (by the saver, say).
        await repo.markPhoneVerified(widget.r.key);
      } else if (mounted) {
        setState(
          () => _error = apiErrorMessage(
            e,
            fallback: "Couldn't send the code. Try again when you have signal.",
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirm() async {
    final code = _code.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _error = 'Enter the 6-digit code from the SMS');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(registrationsRepoProvider)
          .confirmPhone(widget.r.key, code);
    } on DioException catch (e) {
      if (mounted) {
        setState(
          () =>
              _error = apiErrorMessage(e, fallback: 'That code didn\'t work.'),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (widget.r.phoneVerified) {
      return Row(
        children: [
          Icon(Icons.verified_outlined, color: theme.colorScheme.primary),
          const SizedBox(width: 8),
          const Text('Phone confirmed'),
        ],
      );
    }
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Confirm the phone number', style: theme.textTheme.titleSmall),
            const SizedBox(height: 4),
            Text(
              _sentTo == null
                  ? 'We text a code to ${widget.r.phone}. The saver reads it '
                        'out to you.'
                  : 'Code sent to $_sentTo. Ask the saver to read it out.',
            ),
            if (_sentTo != null) ...[
              const SizedBox(height: 12),
              TextField(
                controller: _code,
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(6),
                ],
                decoration: const InputDecoration(labelText: 'Code'),
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 8),
              FormError(_error!),
            ],
            const SizedBox(height: 12),
            if (_sentTo == null)
              OutlinedButton(
                onPressed: _busy ? null : _send,
                child: Text(_busy ? 'Sending…' : 'Text a code'),
              )
            else
              Row(
                children: [
                  TextButton(
                    onPressed: _busy ? null : _send,
                    child: const Text('Send another'),
                  ),
                  const SizedBox(width: 8),
                  // Filled buttons are full width in this app's theme.
                  Expanded(
                    child: FilledButton(
                      onPressed: _busy ? null : _confirm,
                      child: Text(_busy ? 'Checking…' : 'Confirm'),
                    ),
                  ),
                ],
              ),
          ],
        ),
      ),
    );
  }
}
