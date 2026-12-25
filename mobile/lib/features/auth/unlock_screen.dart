import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth/models.dart';
import '../../core/auth/session.dart';
import 'auth_layout.dart';

/// A linked staff device whose session locked: unlock with the PIN, or
/// sign in with the password instead.
class UnlockScreen extends ConsumerStatefulWidget {
  const UnlockScreen({super.key});

  @override
  ConsumerState<UnlockScreen> createState() => _UnlockScreenState();
}

class _UnlockScreenState extends ConsumerState<UnlockScreen> {
  final _pin = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _pin.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_pin.text.length != 6) {
      setState(() => _error = 'Enter your 6-digit PIN');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sessionProvider.notifier).unlockWithPin(_pin.text);
    } on SignInProblem catch (e) {
      if (!mounted) return;
      _pin.clear();
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final locked = session is Locked ? session : const Locked();
    final notice = _error ?? locked.message;

    return AuthLayout(
      title: locked.name == null ? 'Unlock' : 'Welcome back, ${locked.name}',
      subtitle: 'Enter your PIN to carry on.',
      children: [
        TextField(
          controller: _pin,
          autofocus: true,
          obscureText: true,
          keyboardType: TextInputType.number,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 24, letterSpacing: 12),
          decoration: const InputDecoration(labelText: 'PIN'),
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            LengthLimitingTextInputFormatter(6),
          ],
          onChanged: (v) {
            if (v.length == 6 && !_busy) _submit();
          },
          onSubmitted: (_) => _submit(),
        ),
        if (notice != null) ...[const SizedBox(height: 16), FormError(notice)],
        const SizedBox(height: 24),
        FilledButton(
          onPressed: _busy ? null : _submit,
          child: Text(_busy ? 'Unlocking…' : 'Unlock'),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: _busy
              ? null
              : () => ref.read(sessionProvider.notifier).usePassword(),
          child: const Text('Use my password instead'),
        ),
      ],
    );
  }
}
