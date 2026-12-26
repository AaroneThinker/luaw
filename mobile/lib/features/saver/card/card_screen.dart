import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/display/brightness.dart';
import '../saver_api.dart';
import '../saver_shell.dart';

/// The saver's card: a QR code the collector scans to find them, with
/// their name and customer number for typing in if the camera can't read
/// it. The screen is turned up to full brightness while it shows.
class CardScreen extends ConsumerStatefulWidget {
  const CardScreen({super.key});

  @override
  ConsumerState<CardScreen> createState() => _CardScreenState();
}

class _CardScreenState extends ConsumerState<CardScreen> {
  late final ScreenLight _light;

  @override
  void initState() {
    super.initState();
    _light = ref.read(screenLightProvider);
    _light.raise();
  }

  @override
  void dispose() {
    _light.restore();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final card = ref.watch(myCardProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('My card')),
      body: switch (card) {
        AsyncData(:final value) => _Card(value),
        AsyncError(:final error) => LoadFailed(
          error,
          onRetry: () => ref.invalidate(myCardProvider),
          fallback:
              "Couldn't load your card. Connect to the internet once, and "
              'it will show without signal after that.',
        ),
        _ => const Center(child: CircularProgressIndicator()),
      },
    );
  }
}

/// The QR code itself: dark squares on white, in dark mode too, because
/// cameras need it.
class CardQr extends StatelessWidget {
  const CardQr(this.code, {super.key});

  final String code;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'QR code for your savings card',
    image: true,
    child: Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
      ),
      child: QrImageView(
        data: code,
        size: 240,
        backgroundColor: Colors.white,
        eyeStyle: const QrEyeStyle(
          eyeShape: QrEyeShape.square,
          color: Colors.black,
        ),
        dataModuleStyle: const QrDataModuleStyle(
          dataModuleShape: QrDataModuleShape.square,
          color: Colors.black,
        ),
      ),
    ),
  );
}

class _Card extends StatelessWidget {
  const _Card(this.card);

  final MyCard card;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = TextStyle(color: theme.colorScheme.onSurfaceVariant);
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        children: [
          Text(
            'Show this to your collector to record your savings.',
            textAlign: TextAlign.center,
            style: theme.textTheme.titleMedium,
          ),
          const SizedBox(height: 24),
          CardQr(card.qrCode),
          const SizedBox(height: 24),
          Text(card.fullName, style: theme.textTheme.headlineSmall),
          if (card.customerNumber != null) ...[
            const SizedBox(height: 4),
            Text('Customer number', style: muted),
            SelectableText(
              card.customerNumber!,
              style: theme.textTheme.titleLarge?.copyWith(letterSpacing: 2),
            ),
          ],
          const SizedBox(height: 24),
          if (card.saved)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(
                'No connection: showing the card saved on this phone. It '
                'still works.',
                textAlign: TextAlign.center,
                style: muted,
              ),
            ),
          Text(
            'The card only finds your account. It can\'t be used to take '
            'money out: withdrawals are paid at the office with a code sent '
            'to your phone.',
            textAlign: TextAlign.center,
            style: muted,
          ),
        ],
      ),
    );
  }
}
