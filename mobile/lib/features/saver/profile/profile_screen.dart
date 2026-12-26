import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/api/api_client.dart';
import '../../../core/auth/models.dart';
import '../../../core/auth/session.dart';
import '../../auth/auth_layout.dart';
import '../saver_api.dart';

/// The saver's own details, the phone check, their password, and signing
/// out.
class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session is! SignedIn) return const SizedBox.shrink();
    final me = session.me;
    final muted = TextStyle(
      color: Theme.of(context).colorScheme.onSurfaceVariant,
    );
    final details = [
      ('Name', me.fullName),
      if (me.username != null) ('Username', me.username!),
      if (me.phone != null) ('Phone', me.phone!),
      if (me.email != null) ('Email', me.email!),
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('You')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          for (final (label, value) in details)
            MergeSemantics(
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(label, style: muted),
                subtitle: Text(
                  value,
                  style: Theme.of(context).textTheme.bodyLarge,
                ),
              ),
            ),
          Text('To change these, ask at the office.', style: muted),
          const SizedBox(height: 16),
          if (me.phone != null) _PhoneCheck(confirmed: me.phoneVerified),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: () => context.go('/saver/card'),
            icon: const Icon(Icons.qr_code_2),
            label: const Text('My card'),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () => context.go('/saver/profile/password'),
            icon: const Icon(Icons.lock_outline),
            label: const Text('Change password'),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: () => ref.read(sessionProvider.notifier).signOut(),
            icon: const Icon(Icons.logout),
            label: const Text('Sign out'),
          ),
        ],
      ),
    );
  }
}

/// Confirms the saver's phone with a code sent to it. It doesn't block
/// anything; the office sees it when approving withdrawals.
class _PhoneCheck extends ConsumerStatefulWidget {
  const _PhoneCheck({required this.confirmed});

  final bool confirmed;

  @override
  ConsumerState<_PhoneCheck> createState() => _PhoneCheckState();
}

class _PhoneCheckState extends ConsumerState<_PhoneCheck> {
  final _code = TextEditingController();
  CodeSent? _sent;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } catch (e) {
      if (mounted) {
        setState(() => _error = e is _Problem ? e.message : apiErrorMessage(e));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() => _run(() async {
    final sent = await ref.read(saverApiProvider).sendPhoneCode();
    if (mounted) setState(() => _sent = sent);
  });

  Future<void> _confirm() => _run(() async {
    final code = _code.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      throw const _Problem('Enter the 6 digits from the SMS');
    }
    await ref.read(saverApiProvider).confirmPhone(code);
    await ref.read(sessionProvider.notifier).reloadMe();
  });

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    if (widget.confirmed) {
      return Row(
        children: [
          Icon(Icons.verified_outlined, color: scheme.primary),
          const SizedBox(width: 8),
          const Expanded(child: Text('Your phone number is confirmed.')),
        ],
      );
    }
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Your phone number is not confirmed yet. We text you a code '
              'to check it is yours.',
            ),
            const SizedBox(height: 12),
            if (_sent == null)
              FilledButton(
                onPressed: _busy ? null : _send,
                child: Text(_busy ? 'Sending…' : 'Text me a code'),
              )
            else ...[
              Text(
                'Code sent${_sent!.sentTo == null ? '' : ' to ${_sent!.sentTo}'}. '
                'It works for 10 minutes.',
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _code,
                decoration: const InputDecoration(labelText: 'Code'),
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(6),
                ],
                onSubmitted: (_) => _busy ? null : _confirm(),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  TextButton(
                    onPressed: _busy ? null : _send,
                    child: const Text('Send another'),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: FilledButton(
                      onPressed: _busy ? null : _confirm,
                      child: const Text('Confirm'),
                    ),
                  ),
                ],
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 12),
              FormError(_error!),
            ],
          ],
        ),
      ),
    );
  }
}

/// A problem found before anything is sent.
class _Problem implements Exception {
  const _Problem(this.message);

  final String message;
}
