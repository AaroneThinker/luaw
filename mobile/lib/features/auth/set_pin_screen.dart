import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth/models.dart';
import '../../core/auth/session.dart';
import 'auth_layout.dart';
import 'pin_rules.dart';

/// Staff on a linked device choose a 6-digit PIN before anything else.
class SetPinScreen extends ConsumerStatefulWidget {
  const SetPinScreen({super.key});

  @override
  ConsumerState<SetPinScreen> createState() => _SetPinScreenState();
}

class _SetPinScreenState extends ConsumerState<SetPinScreen> {
  final _form = GlobalKey<FormState>();
  final _password = TextEditingController();
  final _pin = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    _pin.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(sessionProvider.notifier)
          .setPin(_password.text, _pin.text);
    } on SignInProblem catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  List<TextInputFormatter> get _digits => [
    FilteringTextInputFormatter.digitsOnly,
    LengthLimitingTextInputFormatter(6),
  ];

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final phone = session is SignedIn ? session.me.phone : null;

    return AuthLayout(
      title: 'Choose a PIN',
      subtitle:
          'You will unlock this device with it. Pick 6 digits that are hard '
          'to guess.',
      children: [
        Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextFormField(
                controller: _password,
                obscureText: true,
                decoration: const InputDecoration(labelText: 'Your password'),
                autofillHints: const [AutofillHints.password],
                validator: (v) =>
                    (v ?? '').isEmpty ? 'Enter your password' : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _pin,
                obscureText: true,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'New PIN'),
                inputFormatters: _digits,
                validator: (v) {
                  final pin = v ?? '';
                  if (!pinPattern.hasMatch(pin)) return 'Enter 6 digits';
                  final weak = weakPinReason(pin, phone: phone);
                  return weak == null
                      ? null
                      : 'Too easy to guess: $weak. Choose another.';
                },
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _confirm,
                obscureText: true,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'PIN again'),
                inputFormatters: _digits,
                onFieldSubmitted: (_) => _submit(),
                validator: (v) =>
                    v == _pin.text ? null : 'The two PINs are different',
              ),
              if (_error != null) ...[
                const SizedBox(height: 16),
                FormError(_error!),
              ],
              const SizedBox(height: 24),
              FilledButton(
                onPressed: _busy ? null : _submit,
                child: Text(_busy ? 'Saving…' : 'Save PIN'),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: _busy
                    ? null
                    : () => ref.read(sessionProvider.notifier).signOut(),
                child: const Text('Sign out'),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
