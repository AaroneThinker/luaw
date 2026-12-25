import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth/models.dart';
import '../../core/auth/session.dart';
import 'auth_layout.dart';

/// The API's limits (backend `patterns.ts`).
const passwordMin = 8;
const passwordMax = 128;

/// Someone on a temporary password chooses their own before anything else.
/// With [backTo], someone signed in changes theirs by choice, and can go
/// back there.
class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key, this.backTo});

  final String? backTo;

  @override
  ConsumerState<ChangePasswordScreen> createState() =>
      _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _form = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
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
          .changePassword(_current.text, _next.text);
      final back = widget.backTo;
      if (back != null && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Password changed. Other phones and browsers are signed out.',
            ),
          ),
        );
        context.go(back);
      }
    } on SignInProblem catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final voluntary = widget.backTo != null;
    final current = voluntary ? 'Current password' : 'Temporary password';
    return AuthLayout(
      title: voluntary ? 'Change your password' : 'Choose your own password',
      subtitle: voluntary
          ? 'Every other phone and browser signed in to your account is '
                'signed out.'
          : 'You signed in with a temporary password. Choose one only you '
                'know.',
      children: [
        Form(
          key: _form,
          child: AutofillGroup(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  controller: _current,
                  obscureText: true,
                  decoration: InputDecoration(labelText: current),
                  autofillHints: const [AutofillHints.password],
                  validator: (v) => (v ?? '').isEmpty
                      ? 'Enter the ${current.toLowerCase()}'
                      : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _next,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'New password',
                    helperText: 'At least $passwordMin characters',
                  ),
                  autofillHints: const [AutofillHints.newPassword],
                  validator: (v) {
                    final value = v ?? '';
                    if (value.length < passwordMin) {
                      return 'Use at least $passwordMin characters';
                    }
                    if (value.length > passwordMax) {
                      return 'Use at most $passwordMax characters';
                    }
                    if (value == _current.text) {
                      return voluntary
                          ? 'Choose a password different from the current one'
                          : 'Choose a password different from the temporary one';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _confirm,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'New password again',
                  ),
                  autofillHints: const [AutofillHints.newPassword],
                  onFieldSubmitted: (_) => _submit(),
                  validator: (v) => v == _next.text
                      ? null
                      : 'The two passwords are different',
                ),
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  FormError(_error!),
                ],
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _busy ? null : _submit,
                  child: Text(_busy ? 'Saving…' : 'Save password'),
                ),
                const SizedBox(height: 8),
                if (voluntary)
                  TextButton(
                    onPressed: _busy ? null : () => context.go(widget.backTo!),
                    child: const Text('Cancel'),
                  )
                else
                  TextButton(
                    onPressed: _busy
                        ? null
                        : () => ref.read(sessionProvider.notifier).signOut(),
                    child: const Text('Sign out'),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
