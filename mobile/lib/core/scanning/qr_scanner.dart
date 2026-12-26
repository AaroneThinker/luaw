import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

/// Opens the camera and gives back the first QR code read, or null if the
/// person went back. Tests swap it for one that answers at once.
typedef QrScan = Future<String?> Function(BuildContext context);

final qrScanProvider = Provider<QrScan>(
  (ref) =>
      (context) => Navigator.of(
        context,
        rootNavigator: true,
      ).push(MaterialPageRoute<String>(builder: (_) => const QrScanScreen())),
);

/// The camera, reading QR codes only. Pops with the first one it reads.
class QrScanScreen extends StatefulWidget {
  const QrScanScreen({super.key});

  @override
  State<QrScanScreen> createState() => _QrScanScreenState();
}

class _QrScanScreenState extends State<QrScanScreen> {
  final _camera = MobileScannerController(formats: [BarcodeFormat.qrCode]);
  bool _done = false;

  @override
  void dispose() {
    _camera.dispose();
    super.dispose();
  }

  void _onDetect(BarcodeCapture capture) {
    if (_done) return;
    for (final b in capture.barcodes) {
      final value = b.rawValue?.trim();
      if (value != null && value.isNotEmpty) {
        _done = true;
        Navigator.of(context).pop(value);
        return;
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Scan the saver\'s card'),
      actions: [
        IconButton(
          tooltip: 'Light',
          icon: const Icon(Icons.flashlight_on_outlined),
          onPressed: _camera.toggleTorch,
        ),
      ],
    ),
    body: Stack(
      fit: StackFit.expand,
      children: [
        MobileScanner(
          controller: _camera,
          onDetect: _onDetect,
          errorBuilder: (context, error) => _CameraProblem(error),
        ),
        IgnorePointer(
          child: Center(
            child: Container(
              width: 240,
              height: 240,
              decoration: BoxDecoration(
                border: Border.all(color: Colors.white, width: 3),
                borderRadius: BorderRadius.circular(16),
              ),
            ),
          ),
        ),
        const Positioned(
          left: 24,
          right: 24,
          bottom: 48,
          child: Text(
            'Point the camera at the QR code on the saver\'s phone.',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: Colors.white,
              fontSize: 16,
              shadows: [Shadow(blurRadius: 4)],
            ),
          ),
        ),
      ],
    ),
  );
}

class _CameraProblem extends StatelessWidget {
  const _CameraProblem(this.error);

  final MobileScannerException error;

  @override
  Widget build(BuildContext context) {
    final denied = error.errorCode == MobileScannerErrorCode.permissionDenied;
    return ColoredBox(
      color: Theme.of(context).colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.no_photography_outlined, size: 48),
            const SizedBox(height: 16),
            Text(
              denied
                  ? 'LUAW isn\'t allowed to use the camera. Allow it in the '
                        'phone\'s settings, or search for the saver by name.'
                  : 'The camera isn\'t working. Search for the saver by name '
                        'instead.',
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Search instead'),
            ),
          ],
        ),
      ),
    );
  }
}
